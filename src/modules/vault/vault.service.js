'use strict';

/*
 * The vault (WP6): the rules. Privileges open the screens (vault.secrets, vault.company, vault.offboarding); WHICH
 * secret a person reaches is decided by vault.access.js alone, and every function here asks it.
 *
 *   - Lists are masked: a label, a template, a scope and the last rotation, never a value. A secret the person does
 *     not reach is listed as "Not allowed" (its label, template and scope only); a company secret is listed only to
 *     those who may open Company Secrets.
 *   - A value leaves the server only through reveal(): canReveal, a fresh re-authentication and the hourly limit (both
 *     on the route), audited as REVEAL (who, which secret, when; never the value).
 *   - Add and Edit encrypt the whole payload (the template's fields and the notes, one JSON object) with the current
 *     key version. Changing a password field sets last_rotated_at; Mark Rotated sets it without a change.
 *   - Wipe destroys the payload (the columns become NULL), keeps the row, and is audited as WIPE.
 *   - Grants: an administrator or one of the project's leads grants a member production access to one secret or to
 *     every secret of one production environment, with an optional last day; Revoke ends it (GRANT, REVOKE).
 *   - The offboarding report reads the audit trail's REVEAL rows: labels and scopes only, never a value.
 *
 * Every write runs in one transaction with its audit row. Errors name fields, never a value. Nothing here logs.
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const aesGcm = require('../../shared/crypto/aes-gcm');
const printouts = require('../../shared/printouts');
const settings = require('../../shared/settings');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { AppError, validationError, notFound, conflict, forbidden } = require('../../shared/errors');
const projects = require('../projects/projects.service');
const access = require('./vault.access');
const templates = require('./vault.templates');
const repo = require('./vault.repo');

const SCOPES = ['project', 'environment', 'server', 'company'];
const SCOPE_FILTER = { Project: 'project', Environment: 'environment', Server: 'server', project: 'project', environment: 'environment', server: 'server' };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------------------------------- helpers

const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const iso = (v) => (v instanceof Date ? v.toISOString() : v || null);
const plainDate = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const noScheme = (url) => String(url || '').replace(/^https?:\/\//i, '');
const dmy = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');

function paged(items, total, p) {
  return { items, total, page: p.page, pageSize: p.pageSize, totalPages: Math.max(1, Math.ceil(total / p.pageSize)) };
}

/** The screen a secret's scope belongs to: company secrets have their own privileges. */
const screenOf = (scopeType) => (scopeType === 'company' ? 'vault.company' : 'vault.secrets');

function requirePrivilegeFor(ctx, scopeType, action) {
  if (!ctx.can(screenOf(scopeType), action)) throw forbidden('You do not have permission to do this.');
}

/** What vault.access.js reads about a secret. */
function accessShape(r) {
  return {
    id: Number(r.id),
    scopeType: r.scope_type,
    projectId: r.project_id ? Number(r.project_id) : null,
    environmentId: r.environment_id ? Number(r.environment_id) : null,
    serverId: r.server_id ? Number(r.server_id) : null,
    isProduction: !!Number(r.is_production),
    wiped: !!r.wiped_at,
  };
}

function scopeLabel(r) {
  if (r.scope_type === 'company') return 'Company';
  if (r.scope_type === 'server') return `Server · ${r.server_name}`;
  if (r.scope_type === 'project') return `Project · ${r.project_name}`;
  return `${r.project_name} · ${r.env_type_name}`;
}

function scopeDto(r) {
  return {
    type: r.scope_type,
    label: scopeLabel(r),
    project: r.project_id ? projectDto(r, { prefix: 'project_' }) : null,
    environment: r.environment_id ? {
      id: Number(r.environment_id),
      url: r.env_url,
      lifecycle: r.env_lifecycle,
      type: { code: r.env_type_code, name: r.env_type_name, color: r.env_type_color, isProduction: !!Number(r.is_production) },
    } : null,
    server: r.server_id ? { id: Number(r.server_id), name: r.server_name } : null,
  };
}

function templateDto(code) {
  const t = templates.templateOf(code);
  return t ? { code: t.code, label: t.label, icon: t.icon } : { code, label: code, icon: 'key-round' };
}

async function rotationLimit() {
  const days = await settings.number('vault.rotation_days');
  return { days, before: new Date(Date.now() - days * 86400000) };
}

/** A secret in a list or a record: never a value. The rotation shows only to someone who reaches it. */
function secretDto(r, { allowed, rotation }) {
  const rotated = r.last_rotated_at ? new Date(r.last_rotated_at) : null;
  return {
    id: Number(r.id),
    label: r.label,
    template: templateDto(r.template),
    scope: scopeDto(r),
    isProduction: r.scope_type === 'environment' && !!Number(r.is_production),
    allowed: !!allowed,
    wipedAt: iso(r.wiped_at),
    lastRotatedAt: allowed ? iso(r.last_rotated_at) : null,
    rotationDue: !!(allowed && !r.wiped_at && rotated && rotation && rotated < rotation.before),
  };
}

async function listDtos(rows, ctx) {
  const rotation = await rotationLimit();
  const out = [];
  for (const r of rows) out.push(secretDto(r, { allowed: await access.canSee(ctx.user, accessShape(r)), rotation }));
  return out;
}

const userOf = (ctx) => ({ id: ctx.userId, fullAccess: ctx.fullAccess });

// ---------------------------------------------------------------------------------------------------- lists

/**
 * The Vault page: every project, environment and server secret (company secrets are a tab of their own), each marked
 * allowed or not. Filters: q (label), scope, template, project; filter=rotation is the Dashboard's "not rotated"
 * (company secrets too, for those who may see them).
 */
async function listMine(query = {}, ctx) {
  const p = pageOf(query);
  const stale = query.filter === 'rotation';
  const scopes = ['project', 'environment', 'server'];
  if (stale && ctx.can('vault.company', 'view')) scopes.push('company');
  const template = templates.templateOf(query.template);
  const filters = {
    scopes,
    scopeType: SCOPE_FILTER[query.scope] || null,
    template: template ? template.code : null,
    projectId: idOf(query.project),
    q: String(query.q || '').trim().slice(0, 100) || null,
    rotatedBefore: stale ? (await rotationLimit()).before : null,
  };
  const { items, total } = await repo.listSecrets(filters, p);
  return paged(await listDtos(items, ctx), total, p);
}

/** How many secrets are older than vault.rotation_days: the count of the list ?filter=rotation opens (WP12). */
async function rotationCount() {
  const { days, before } = await rotationLimit();
  const { total } = await repo.listSecrets({ scopes: ['project', 'environment', 'server', 'company'], rotatedBefore: before }, { page: 1, pageSize: 1 });
  return { days, count: total };
}

/** Company Secrets (vault.company view, on the route). */
async function listCompany(query = {}, ctx) {
  const p = pageOf(query);
  const { items, total } = await repo.listSecrets({ scopeType: 'company', q: String(query.q || '').trim().slice(0, 100) || null }, p);
  const out = paged(await listDtos(items, ctx), total, p);
  out.canAdd = ctx.can('vault.company', 'add');
  return out;
}

/** Where a new secret would go: { scopeType, projectId, environmentId, serverId, isProduction, label }; 404 if missing. */
async function resolveScope(scopeType, scopeIdRaw, conn = null) {
  if (!SCOPES.includes(scopeType)) throw validationError('Pick where the secret belongs.', { scope: 'Pick where the secret belongs.' });
  if (scopeType === 'company') return { scopeType, projectId: null, environmentId: null, serverId: null, isProduction: false, label: 'Company' };
  const id = idOf(scopeIdRaw);
  if (scopeType === 'project') {
    const p = id ? await repo.findProject(id, conn) : null;
    if (!p) throw notFound('Project not found.');
    return { scopeType, projectId: p.id, environmentId: null, serverId: null, isProduction: false, label: `Project · ${p.name}` };
  }
  if (scopeType === 'environment') {
    const e = id ? await repo.findEnvironment(id, conn) : null;
    if (!e) throw notFound('Environment not found.');
    return { scopeType, projectId: Number(e.project_id), environmentId: e.id, serverId: null, isProduction: !!Number(e.is_production), label: e.type_name, env: e };
  }
  const s = id ? await repo.findServer(id, conn) : null;
  if (!s) throw notFound('Server not found.');
  return { scopeType, projectId: null, environmentId: null, serverId: s.id, isProduction: false, label: `Server · ${s.name}` };
}

/** One scope's secrets, 10 a page, and whether the person may add there. */
async function listScope(scopeType, scopeIdRaw, query = {}, ctx) {
  if (scopeType === 'company') return listCompany(query, ctx);
  const scope = await resolveScope(scopeType, scopeIdRaw);
  const p = pageOf(query);
  const scopeId = scope.projectId && scopeType === 'project' ? scope.projectId : scope.environmentId || scope.serverId;
  const { items, total } = await repo.listSecrets({ scopeType, scopeId }, p);
  const out = paged(await listDtos(items, ctx), total, p);
  out.canAdd = ctx.can('vault.secrets', 'add') && await access.canAddAt(userOf(ctx), scope);
  return out;
}

/**
 * A project's Secrets tab: its own secrets, then one card per environment (each with its first page and who reaches
 * it), and whether the person manages its grants. The grants come from listGrants.
 */
async function projectSecrets(projectIdRaw, ctx) {
  const projectId = idOf(projectIdRaw);
  const p = projectId ? await repo.findProject(projectId) : null;
  if (!p) throw notFound('Project not found.');
  const own = await listScope('project', p.id, {}, ctx);
  const envs = await repo.projectEnvironments(p.id);
  const environments = [];
  for (const e of envs) {
    environments.push({
      environment: {
        id: e.id,
        url: e.url,
        lifecycle: e.lifecycle,
        type: { code: e.type_code, name: e.type_name, color: e.type_color, isProduction: !!Number(e.is_production) },
      },
      secrets: await listScope('environment', e.id, {}, ctx),
    });
  }
  const blocked = [own, ...environments.map((x) => x.secrets)].some((l) => l.items.some((s) => !s.allowed));
  const grants = await repo.listGrants(p.id, { page: 1, pageSize: 1 });
  return {
    project: projectDto(p),
    own,
    environments,
    blocked,
    grantCount: grants.total,
    canManageGrants: ctx.can('vault.secrets', 'edit') && await access.canManageGrants(userOf(ctx), p.id),
  };
}

// ---------------------------------------------------------------------------------------------------- one secret

async function findListed(idRaw, ctx, conn = null, { lock = false } = {}) {
  const id = idOf(idRaw);
  const r = id ? await repo.findSecret(id, conn, { lock }) : null;
  if (!r || (r.project_id && r.project_deleted_at)) throw notFound('Secret not found.');
  const shape = accessShape(r);
  if (!access.isListed(userOf(ctx), shape) || !ctx.can(screenOf(r.scope_type), 'view')) throw notFound('Secret not found.');
  return { r, shape };
}

async function requireSeen(ctx, shape) {
  if (!(await access.canSee(userOf(ctx), shape))) {
    throw forbidden(shape.isProduction
      ? 'This is a production secret you are not granted. Ask the project\'s lead for a grant.'
      : 'You do not reach this secret.', 'NOT_ALLOWED');
  }
}

/** The secret's record (its dialog before a reveal): the template's field names, never a value. */
async function get(idRaw, ctx) {
  const { r, shape } = await findListed(idRaw, ctx);
  await requireSeen(ctx, shape);
  const t = templates.templateOf(r.template);
  const rotation = await rotationLimit();
  const scope = r.scope_type;
  return {
    ...secretDto(r, { allowed: true, rotation }),
    rotationDays: rotation.days,
    fields: t ? t.fields.map((x) => ({ key: x.key, label: x.label, password: x.password, required: x.required })) : [],
    pairs: t ? t.pairs : false,
    can: {
      reveal: !r.wiped_at,
      edit: !r.wiped_at && ctx.can(screenOf(scope), 'edit'),
      wipe: !r.wiped_at && ctx.can(screenOf(scope), 'delete'),
    },
  };
}

function decryptPayload(row) {
  if (!row || !row.ciphertext) throw conflict('This secret was wiped: its value is gone.', 'WIPED');
  const text = aesGcm.decrypt({ keyVersion: row.key_version, iv: row.iv, tag: row.auth_tag, ciphertext: row.ciphertext });
  return JSON.parse(text);
}

const encryptPayload = (payload) => aesGcm.encrypt(JSON.stringify(payload));

/**
 * Reveal: the one way a value leaves the server. The route has already checked the re-authentication and the hourly
 * limit; this checks canReveal, decrypts and records REVEAL (who, which secret, when; never the value).
 */
/** At most vault.reveals_per_hour a person in the last hour, counted from the audit trail, so a restart forgets none. */
async function requireRevealsLeft(userId, conn) {
  const most = await settings.number('vault.reveals_per_hour', conn);
  await repo.lockUser(userId, conn); // two reveals at once wait for each other, so the last one is counted
  if (await repo.countRecentReveals(userId, conn) >= most) throw limitError(most);
}

async function reveal(idRaw, ctx) {
  return db.transaction(async (tx) => {
    const { r, shape } = await findListed(idRaw, ctx, tx.connection);
    await requireSeen(ctx, shape);
    if (!(await access.canReveal(userOf(ctx), shape))) throw conflict('This secret was wiped: its value is gone.', 'WIPED');
    await requireRevealsLeft(ctx.userId, tx.connection);
    const payload = decryptPayload(await repo.findPayload(r.id, tx.connection));
    await audit.record(tx, ctx.actor, {
      action: 'REVEAL', table: 'secrets', recordId: r.id,
      changes: [{ field: 'label', from: null, to: r.label }, { field: 'scope', from: null, to: scopeLabel(r) }],
    });
    return { id: Number(r.id), label: r.label, template: templateDto(r.template), ...templates.revealShape(r.template, payload) };
  });
}

function parseLabel(body, errors) {
  const label = String(body.label ?? '').trim();
  if (!label) errors.label = 'Enter a label.';
  else if (label.length > 150) errors.label = 'At most 150 characters.';
  return label;
}

const secretAudit = (r) => ({
  label: r.label,
  template: r.template,
  scope: scopeLabel(r),
  scope_type: r.scope_type,
  project_id: r.own_project_id || null,
  environment_id: r.environment_id || null,
  server_id: r.server_id || null,
  key_version: r.key_version,
  last_rotated_at: r.last_rotated_at,
  wiped_at: r.wiped_at,
});

/** Add Secret: { scopeType, scopeId, template, label, fields, pairs, notes }. */
async function create(body = {}, ctx) {
  const scopeType = String(body.scopeType || '');
  requirePrivilegeFor(ctx, SCOPES.includes(scopeType) ? scopeType : 'project', 'add');
  const id = await db.transaction(async (tx) => {
    const scope = await resolveScope(scopeType, body.scopeId, tx.connection);
    if (!(await access.canAddAt(userOf(ctx), scope))) {
      throw forbidden(scope.scopeType === 'environment' && scope.isProduction
        ? 'Only an administrator or the project\'s lead adds a production secret.'
        : 'You may not add a secret here.', 'NOT_ALLOWED');
    }
    const errors = {};
    const label = parseLabel(body, errors);
    const t = templates.templateOf(body.template);
    const built = templates.buildPayload(t ? t.code : null, body, null);
    Object.assign(errors, built.errors);
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
    // the scope's id goes in the one column that matches it (an environment's project is read through the environment)
    const columns = {
      scopeType: scope.scopeType,
      projectId: scope.scopeType === 'project' ? scope.projectId : null,
      environmentId: scope.scopeType === 'environment' ? scope.environmentId : null,
      serverId: scope.scopeType === 'server' ? scope.serverId : null,
    };
    const newId = await repo.insertSecret({ ...columns, template: t.code, label }, encryptPayload(built.payload), ctx.userId, tx.connection);
    const after = await repo.findSecret(newId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'secrets', recordId: newId, after: secretAudit(after) });
    return newId;
  });
  return get(id, ctx);
}

/**
 * One imported secret (WP7, vault.import.js), inside the import's transaction: placed, encrypted and audited exactly as
 * Add Secret does it (INSERT, never a value), the audit row marked as imported. The import has checked the row with
 * buildPayload and canAddAt; canAddAt is asked again here, so nothing reaches the table around it.
 */
async function insertImported(tx, ctx, { place, template, label, payload }) {
  requirePrivilegeFor(ctx, place.scopeType, 'add');
  if (!(await access.canAddAt(userOf(ctx), place))) throw forbidden('You may not add a secret here.', 'NOT_ALLOWED');
  const t = templates.templateOf(template);
  const columns = {
    scopeType: place.scopeType,
    projectId: place.scopeType === 'project' ? place.projectId : null,
    environmentId: place.scopeType === 'environment' ? place.environmentId : null,
    serverId: place.scopeType === 'server' ? place.serverId : null,
  };
  const newId = await repo.insertSecret({ ...columns, template: t.code, label }, encryptPayload(payload), ctx.userId, tx.connection);
  const after = await repo.findSecret(newId, tx.connection);
  await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'secrets', recordId: newId, after: { ...secretAudit(after), source: 'Import Passwords' } });
  return Number(newId);
}

/** Edit: the label and the values, re-encrypted whole with the current key version. */
async function update(idRaw, body = {}, ctx) {
  const id = await db.transaction(async (tx) => {
    const { r, shape } = await findListed(idRaw, ctx, tx.connection, { lock: true });
    requirePrivilegeFor(ctx, r.scope_type, 'edit');
    await requireSeen(ctx, shape);
    const current = decryptPayload(await repo.findPayload(r.id, tx.connection));
    const errors = {};
    const label = parseLabel(body, errors);
    const built = templates.buildPayload(r.template, body, current);
    Object.assign(errors, built.errors);
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
    const changed = JSON.stringify(built.payload) !== JSON.stringify(current);
    await repo.updateSecret(r.id, { label, box: encryptPayload(built.payload), rotated: built.passwordChanged }, ctx.userId, tx.connection);
    const after = await repo.findSecret(r.id, tx.connection);
    const changes = audit.diff(secretAudit(r), secretAudit(after));
    if (changed) changes.push({ field: 'values', from: null, to: built.passwordChanged ? 'Changed (a password: rotated)' : 'Changed' });
    if (changes.length) {
      // the label always travels with the change, so the Audit Trail names the secret
      if (!changes.some((c) => c.field === 'label')) changes.unshift({ field: 'label', from: r.label, to: r.label });
      await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'secrets', recordId: r.id, changes });
    }
    return r.id;
  });
  return get(id, ctx);
}

/** Mark Rotated: changed where it is used; today becomes its last rotation. */
async function markRotated(idRaw, ctx) {
  const id = await db.transaction(async (tx) => {
    const { r, shape } = await findListed(idRaw, ctx, tx.connection, { lock: true });
    requirePrivilegeFor(ctx, r.scope_type, 'edit');
    await requireSeen(ctx, shape);
    if (r.wiped_at) throw conflict('This secret was wiped: its value is gone.', 'WIPED');
    await repo.markRotated(r.id, ctx.userId, tx.connection);
    const after = await repo.findSecret(r.id, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'secrets', recordId: r.id,
      changes: [{ field: 'label', from: r.label, to: r.label }, { field: 'last_rotated_at', from: r.last_rotated_at, to: after.last_rotated_at }],
    });
    return r.id;
  });
  return get(id, ctx);
}

/** Wipe (Delete): the value is destroyed and cannot be recovered; the row stays, marked wiped. */
async function wipe(idRaw, ctx) {
  return db.transaction(async (tx) => {
    const { r, shape } = await findListed(idRaw, ctx, tx.connection, { lock: true });
    requirePrivilegeFor(ctx, r.scope_type, 'delete');
    await requireSeen(ctx, shape);
    if (r.wiped_at) throw conflict('This secret is already wiped.', 'WIPED');
    await repo.wipeSecret(r.id, ctx.userId, tx.connection);
    const after = await repo.findSecret(r.id, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'WIPE', table: 'secrets', recordId: r.id,
      changes: [{ field: 'label', from: null, to: r.label }, { field: 'scope', from: null, to: scopeLabel(r) }, { field: 'wiped_at', from: null, to: after.wiped_at }],
    });
    return { id: Number(r.id), label: r.label, wipedAt: iso(after.wiped_at) };
  });
}

// ---------------------------------------------------------------------------------------------------- grants

async function grantDto(g, today, manage) {
  const expires = plainDate(g.expires_on);
  return {
    id: Number(g.id),
    person: personDto(g, { prefix: 'user_' }),
    grantedBy: personDto(g, { prefix: 'by_' }),
    grantedAt: iso(g.created_at),
    what: g.secret_id
      ? { kind: 'secret', id: Number(g.secret_id), label: g.secret_label }
      : { kind: 'environment', id: Number(g.environment_id), label: `Every secret of ${g.env_type_name} (${noScheme(g.env_url)})` },
    expiresOn: expires,
    expired: !!(expires && expires < today),
    canRevoke: !!manage,
  };
}

async function projectOf(projectIdRaw) {
  const projectId = idOf(projectIdRaw);
  const p = projectId ? await repo.findProject(projectId) : null;
  if (!p) throw notFound('Project not found.');
  return p;
}

/** A project's grants (not revoked; expired ones show as expired), 10 a page. */
async function listGrants(projectIdRaw, query = {}, ctx) {
  const p = await projectOf(projectIdRaw);
  const pg = pageOf(query);
  const today = await printouts.todayIso();
  const manage = ctx.can('vault.secrets', 'edit') && await access.canManageGrants(userOf(ctx), p.id);
  const { items, total } = await repo.listGrants(p.id, pg);
  const out = paged(await Promise.all(items.map((g) => grantDto(g, today, manage))), total, pg);
  out.canManage = manage;
  return out;
}

async function requireManageGrants(ctx, projectId) {
  if (!(await access.canManageGrants(userOf(ctx), projectId))) {
    throw forbidden('Only an administrator or the project\'s lead manages production grants.', 'NOT_A_LEAD');
  }
}

/** Grant Access's lists: the project's members (not leads), its production environments and their secrets. */
async function grantChoices(projectIdRaw, ctx) {
  const p = await projectOf(projectIdRaw);
  await requireManageGrants(ctx, p.id);
  const [members, targets] = await Promise.all([repo.grantableMembers(p.id), repo.productionTargets(p.id)]);
  return {
    members: members.map((m) => ({ ...personDto(m), username: m.username })),
    targets: [
      ...targets.envs.map((e) => ({ value: `env:${e.id}`, label: `Every secret of ${e.type_name} (${noScheme(e.url)})` })),
      ...targets.secrets.map((s) => ({ value: `secret:${s.id}`, label: s.label })),
    ],
  };
}

/** Grant Access: { userId, target: 'env:<id>' | 'secret:<id>', expiresOn: 'YYYY-MM-DD' | null }. */
async function createGrant(projectIdRaw, body = {}, ctx) {
  const p = await projectOf(projectIdRaw);
  const today = await printouts.todayIso();
  return db.transaction(async (tx) => {
    await requireManageGrants(ctx, p.id);
    const errors = {};
    const userId = idOf(body.userId);
    const role = userId ? await projects.roleOf(userId, p.id, tx.connection) : null;
    if (!userId) errors.userId = 'Pick a member.';
    else if (role === 'lead') errors.userId = 'A lead already reaches every secret of the project.';
    else if (role !== 'member') errors.userId = 'Only members of the project can be granted.';

    const [kind, rawId] = String(body.target || '').split(':');
    const targetId = idOf(rawId);
    const { envs, secrets } = await repo.productionTargets(p.id, tx.connection);
    let target = null;
    if (kind === 'env') {
      const e = envs.find((x) => Number(x.id) === targetId);
      if (e) target = { environmentId: e.id, label: `Every secret of ${e.type_name} (${noScheme(e.url)})` };
    } else if (kind === 'secret') {
      const s = secrets.find((x) => Number(x.id) === targetId);
      if (s) target = { secretId: s.id, label: s.label };
    }
    if (!target) errors.target = 'Pick one of the project\'s production environments or secrets.';

    let expiresOn = null;
    if (body.expiresOn !== undefined && body.expiresOn !== null && body.expiresOn !== '') {
      const s = String(body.expiresOn).trim();
      const d = new Date(`${s}T00:00:00Z`);
      if (!ISO_DATE.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) errors.expiresOn = 'Enter a real date (dd/mm/yyyy).';
      else if (s < today) errors.expiresOn = 'The last day cannot be in the past.';
      else expiresOn = s;
    }
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);

    const open = await repo.activeGrant(userId, { id: target.secretId || 0, environmentId: target.environmentId || 0 }, today, tx.connection);
    if (open) {
      const existing = await repo.findGrant(open.id, tx.connection);
      const same = existing && ((target.secretId && Number(existing.secret_id) === Number(target.secretId)) || (target.environmentId && Number(existing.environment_id) === Number(target.environmentId)));
      if (same) throw conflict('This member already has that grant. Revoke it first to change it.', 'DUPLICATE_GRANT');
    }
    const id = await repo.insertGrant({ ...target, userId, expiresOn }, ctx.userId, tx.connection);
    const g = await repo.findGrant(id, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'GRANT', table: 'secret_grants', recordId: id,
      changes: [
        { field: 'project', from: null, to: p.name },
        { field: 'member', from: null, to: g.user_username },
        { field: 'access_to', from: null, to: target.label },
        { field: 'expires_on', from: null, to: expiresOn ? dmy(expiresOn) : 'No expiry' },
      ],
    });
    return grantDto(g, today, true);
  });
}

/** Revoke: the grant ends now; what the member revealed before stays in the offboarding report. */
async function revokeGrant(grantIdRaw, ctx) {
  const id = idOf(grantIdRaw);
  return db.transaction(async (tx) => {
    const g = id ? await repo.findGrant(id, tx.connection, { lock: true }) : null;
    if (!g || g.revoked_at) throw notFound('Grant not found.');
    await requireManageGrants(ctx, g.project_id);
    await repo.revokeGrant(g.id, ctx.userId, tx.connection);
    const what = g.secret_id ? g.secret_label : `Every secret of ${g.env_type_name} (${noScheme(g.env_url)})`;
    await audit.record(tx, ctx.actor, {
      action: 'REVOKE', table: 'secret_grants', recordId: g.id,
      changes: [{ field: 'member', from: g.user_username, to: null }, { field: 'access_to', from: what, to: null }],
    });
    return { id: Number(g.id), revoked: true };
  });
}

// ---------------------------------------------------------------------------------------------------- offboarding

async function offboardingPeople() {
  return (await repo.people()).map((u) => ({ ...personDto(u), username: u.username, active: !!Number(u.is_active) }));
}

function revealDto(r) {
  const revealed = r.last_revealed_at ? new Date(r.last_revealed_at) : null;
  const rotated = r.last_rotated_at ? new Date(r.last_rotated_at) : null;
  return {
    secret: {
      id: Number(r.id),
      label: r.label,
      template: templateDto(r.template),
      scope: { type: r.scope_type, label: scopeLabel(r) },
      wipedAt: iso(r.wiped_at),
    },
    lastRevealedAt: iso(r.last_revealed_at),
    reveals: Number(r.reveals) || 0,
    lastRotatedAt: iso(r.last_rotated_at),
    rotatedSince: !!(revealed && rotated && rotated > revealed),
  };
}

async function personOf(userIdRaw) {
  const userId = idOf(userIdRaw);
  const facts = userId ? await repo.personFacts(userId) : null;
  if (!facts) throw notFound('Person not found.');
  const today = await printouts.todayIso();
  const grants = await repo.openGrantsOf(userId, today);
  return {
    id: userId,
    person: { ...personDto(facts.user), username: facts.user.username, active: !!Number(facts.user.is_active), role: facts.user.role_name },
    projects: facts.projects.map((x) => ({ name: x.name, role: x.role })),
    grants: grants.map((g) => (g.secret_id ? g.secret_label : `Every secret of ${g.env_type_name} (${noScheme(g.env_url)})`)),
  };
}

/** The offboarding report on screen: the person, the summary and the secrets they revealed, 10 a page. */
async function offboarding(userIdRaw, query = {}) {
  const who = await personOf(userIdRaw);
  const p = pageOf(query);
  const { items, total, rotated } = await repo.revealedBy(who.id, p);
  const out = paged(items.map(revealDto), total, p);
  out.person = { ...who.person, projects: who.projects, grants: who.grants };
  out.summary = { revealed: total, rotated, toChange: total - rotated };
  return out;
}

/** The whole report for the printout and the export: not paged (3,000 lines at most). */
async function offboardingAll(userIdRaw) {
  const who = await personOf(userIdRaw);
  const first = await repo.revealedBy(who.id, { page: 1, pageSize: 1 });
  printouts.checkLines(first.total);
  const { items, total, rotated } = await repo.revealedBy(who.id, null);
  return { who, rows: items.map(revealDto), summary: { revealed: total, rotated, toChange: total - rotated } };
}

// ---------------------------------------------------------------------------------------------------- the dialog's lists

async function meta(ctx) {
  return {
    templates: templates.publicTemplates(),
    rotationDays: await settings.number('vault.rotation_days'),
    reauthMinutes: await settings.number('vault.reauth_minutes'),
    revealsPerHour: await settings.number('vault.reveals_per_hour'),
    projects: (await repo.projectChoices()).map((x) => ({ value: x.id, label: x.name })),
    canCompany: ctx.can('vault.company', 'view'),
  };
}

/** 429 for the reveal route's limiter: never a value, never who else revealed. */
function limitError(n) {
  return new AppError(429, 'REVEAL_LIMIT', `You have revealed ${n} secrets in the last hour, the most allowed. Try again later.`);
}

module.exports = {
  accessShape,
  scopeLabel,
  listMine,
  rotationCount,
  listCompany,
  listScope,
  projectSecrets,
  get,
  reveal,
  create,
  insertImported,
  update,
  markRotated,
  wipe,
  listGrants,
  grantChoices,
  createGrant,
  revokeGrant,
  offboardingPeople,
  offboarding,
  offboardingAll,
  meta,
};
