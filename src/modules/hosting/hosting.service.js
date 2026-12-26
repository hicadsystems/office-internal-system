'use strict';

/*
 * Hosting (WP4): the rules. Privileges open the screens (hosting.servers, hosting.domains, projects.environments,
 * hosting.deployments); the records are decided here, never only by hiding a button (CONVENTIONS.md, Access):
 *
 *   - everyone with the view privileges sees every server, domain and environment;
 *   - an environment is added, changed and decommissioned by an Administrator or one of the project's leads (as the
 *     demo's Add Environment); membership is read through projects.service.roleOf, nowhere else;
 *   - a deployment is logged by the project's members, its leads and administrators, on an active environment only,
 *     by the person signed in. The history is APPEND-ONLY: there is no edit and no delete;
 *   - a server that any environment names (an active one, or a decommissioned one whose history keeps it) is never
 *     deleted;
 *   - the last deployment of an environment is its newest deployments row, read, never stored.
 *
 * Every write runs in one transaction with its audit row. Record ids in the trail, so a project's Activity tab reads
 * them back (projects.repo.activity): environments '<projectId>/<envId>', deployments '<projectId>/<envId>/<id>';
 * servers and domains their own id.
 *
 * The renewals (the report and the daily job hosting.renewals, hosting.jobs.js) are worked out here too: a domain,
 * a hand-renewed SSL certificate or a server, due on a date; a reminder goes 30 and 7 days before (the settings
 * hosting.reminder_days and hosting.reminder_days_final), once per item, due date and threshold (reminders_sent).
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const printouts = require('../../shared/printouts');
const settings = require('../../shared/settings');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { validationError, notFound, conflict, forbidden } = require('../../shared/errors');
const projects = require('../projects/projects.service');
const repo = require('./hosting.repo');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const DOMAIN_RE = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const LIFECYCLES = ['active', 'decommissioned'];
const LIFECYCLE_LABEL = { active: 'Active', decommissioned: 'Decommissioned' };
const KINDS = ['domain', 'ssl', 'server'];
const KIND_LABEL = { domain: 'Domain', ssl: 'SSL (by hand)', server: 'Server' };
// a deployment may be logged a little ahead of the server's clock (a phone's clock), never later than this
const FUTURE_MS = 10 * 60 * 1000;

// ---------------------------------------------------------------------------------------------------- helpers

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const truthy = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
function isoDate(v, field, errors, { required = false, label = 'a date' } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) errors[field] = `Enter ${label} (dd/mm/yyyy).`;
    return null;
  }
  const s = String(v).trim();
  const d = new Date(`${s}T00:00:00Z`);
  if (!ISO_DATE.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    errors[field] = 'Enter a real date (dd/mm/yyyy).';
    return null;
  }
  return s;
}
const plainDate = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const iso = (v) => (v instanceof Date ? v.toISOString() : v || null);

/** Whole days from `from` to `to` (both YYYY-MM-DD): negative when `to` is earlier. */
function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** The same day a year later (29 February becomes 28 February). */
function nextYear(day) {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
const dmy = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');

/** "12 days", "Expired 3 days ago", "Today" and its tone, as the report and the e-mails say it. */
function timeLeft(days) {
  const n = Math.abs(days);
  const unit = `${n} ${n === 1 ? 'day' : 'days'}`;
  if (days < 0) return { text: `Expired ${unit} ago`, tone: 'bad' };
  if (days === 0) return { text: 'Today', tone: 'bad' };
  return { text: unit, tone: days <= 7 ? 'bad' : days <= 30 ? 'warn' : '' };
}

function paged(items, total, p) {
  return { items, total, page: p.page, pageSize: p.pageSize, totalPages: Math.max(1, Math.ceil(total / p.pageSize)) };
}

// ---------------------------------------------------------------------------------------------------- DTOs

function serverDto(r) {
  return {
    id: r.id,
    name: r.name,
    provider: r.provider,
    providerId: r.provider_id,
    address: r.address,
    os: r.os || null,
    renewalDate: plainDate(r.renewal_date),
    notes: r.notes || null,
    activeCount: Number(r.active_count) || 0,
    projectNames: r.project_names ? String(r.project_names).split('\n') : [],
  };
}

function deploymentDto(r) {
  return {
    id: r.id,
    environmentId: r.environment_id,
    version: r.version,
    deployedAt: iso(r.deployed_at),
    status: { id: r.deployment_status_id, code: r.status_code, name: r.status_name, color: r.status_color },
    notes: r.notes || null,
    deployedBy: personDto(r, { prefix: 'by_' }),
  };
}

function environmentDto(r, last = null) {
  return {
    id: r.id,
    project: projectDto(r, { prefix: 'project_' }),
    type: { id: r.environment_type_id, code: r.type_code, name: r.type_name, color: r.type_color, isProduction: !!r.is_production },
    url: r.url,
    server: { id: r.server_id, name: r.server_name, address: r.server_address },
    lifecycle: r.lifecycle,
    notes: r.notes || null,
    lastDeployment: last ? deploymentDto(last) : null,
  };
}

function domainDto(r) {
  return {
    id: r.id,
    name: r.name,
    registrar: r.registrar,
    registrarId: r.registrar_id,
    expiryDate: plainDate(r.expiry_date),
    autoRenew: !!r.auto_renew,
    sslExpiryDate: plainDate(r.ssl_expiry_date),
    envCount: Number(r.env_count) || 0,
  };
}

const envLabel = (e) => `${e.project_name} · ${e.type_name}`;

/** Environments with their last deployment. */
async function withLast(rows, conn = null) {
  const last = await repo.lastDeployments(rows.map((r) => r.id), conn);
  const byEnv = new Map(last.map((d) => [Number(d.environment_id), d]));
  return rows.map((r) => environmentDto(r, byEnv.get(Number(r.id)) || null));
}

// the rows as the audit trail keeps them: readable names, never ids
const serverAudit = (r) => ({ name: r.name, provider: r.provider, address: r.address, os: r.os, renewal_date: plainDate(r.renewal_date), notes: r.notes });
const envAudit = (r) => ({ environment: r.type_name, url: r.url, server: r.server_name, lifecycle: LIFECYCLE_LABEL[r.lifecycle], notes: r.notes });
const domainAudit = (r, envs) => ({
  name: r.name,
  registrar: r.registrar,
  expiry_date: plainDate(r.expiry_date),
  auto_renew: r.auto_renew ? 'Yes' : 'No',
  ssl_expiry_date: plainDate(r.ssl_expiry_date),
  environments: envs.map(envLabel).join(', ') || null,
});

// ---------------------------------------------------------------------------------------------------- servers

// the dashboard's Renewals Due (WP12) and the lists it opens (?filter=due30): due within 30 days or already expired
const DUE_DAYS = 30;
const dueBy = async (query) => (query.filter === 'due30' ? addDays(await printouts.todayIso(), DUE_DAYS) : null);

const serverFilters = async (query) => ({ q: text(query.q, 100), dueBy: await dueBy(query) });

async function listServers(query = {}) {
  const p = pageOf(query);
  const { items, total } = await repo.listServers(await serverFilters(query), p);
  return paged(items.map(serverDto), total, p);
}

/** Every server the list's filters match (the export; not paged). */
async function exportServerList(query = {}) {
  return (await repo.listServers(await serverFilters(query))).items.map(serverDto);
}

/** The servers, for the environment dialog's Server list. */
async function serverChoices() {
  return (await repo.allServers()).map((s) => ({ id: s.id, name: s.name, address: s.address }));
}

/** A server's record: its details, What Runs Here (every environment on it) and the domains pointing here. */
async function getServer(idRaw) {
  const id = idOf(idRaw);
  const r = id ? await repo.findServer(id) : null;
  if (!r) throw notFound('Server not found.');
  const [envs, domains] = await Promise.all([repo.serverEnvironments(id), repo.serverDomains(id)]);
  return {
    ...serverDto(r),
    runs: await withLast(envs),
    domains: domains.map((d) => ({ id: d.id, name: d.name, registrar: d.registrar, expiryDate: plainDate(d.expiry_date), autoRenew: !!d.auto_renew, sslExpiryDate: plainDate(d.ssl_expiry_date) })),
  };
}

/** The provider or registrar chosen: an active row, or the one the record already holds; null (with its error) otherwise. */
async function supplier(list, raw, heldId, errors, conn) {
  const id = idOf(raw);
  const r = id ? await repo.findSupplier(list, id, conn) : null;
  if (r && (r.is_active || Number(r.id) === Number(heldId))) return r.id;
  errors[`${list}Id`] = raw ? `Choose a ${list} from the list.` : `Choose the ${list}.`;
  return null;
}

async function parseServer(body, before, conn) {
  const exceptId = before ? before.id : null;
  const errors = {};
  const f = {
    name: text(body.name, 100),
    providerId: await supplier('provider', body.providerId, before && before.provider_id, errors, conn),
    address: text(body.address, 255),
    os: text(body.os, 100),
    renewalDate: isoDate(body.renewalDate, 'renewalDate', errors),
    notes: text(body.notes, 5000),
  };
  if (!f.name) errors.name = 'Enter the server\'s name, e.g. vps-lagos-03.';
  if (!f.address) errors.address = 'Enter its IP address or panel URL.';
  else if (/\s/.test(f.address)) errors.address = 'An IP address or URL has no spaces.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  const other = await repo.findServerByName(f.name, conn);
  if (other && other.id !== exceptId) {
    const msg = `There is already a server named ${f.name}.`;
    throw conflict(msg, 'DUPLICATE_SERVER', { name: msg });
  }
  return f;
}

async function createServer(body, ctx) {
  const id = await db.transaction(async (tx) => {
    const f = await parseServer(body, null, tx.connection);
    const newId = await repo.insertServer(f, ctx.userId, tx.connection);
    const after = await repo.findServer(newId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'servers', recordId: newId, after: serverAudit(after) });
    return newId;
  });
  return getServer(id);
}

async function updateServer(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findServer(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Server not found.');
    const f = await parseServer(body, before, tx.connection);
    await repo.updateServer(id, f, ctx.userId, tx.connection);
    const after = await repo.findServer(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'servers', recordId: id, before: serverAudit(before), after: serverAudit(after) });
  });
  return getServer(id);
}

/** Delete: refused while an environment names the server (an active one runs there; a decommissioned one's history keeps it). */
async function removeServer(idRaw, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findServer(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Server not found.');
    const use = await repo.serverUse(id, tx.connection);
    if (use.active) {
      throw conflict(`${before.name} cannot be deleted: ${use.active} active ${use.active === 1 ? 'environment runs' : 'environments run'} on it. Move or decommission ${use.active === 1 ? 'it' : 'them'} first.`, 'SERVER_IN_USE');
    }
    if (use.total) {
      throw conflict(`${before.name} cannot be deleted: ${use.total} decommissioned ${use.total === 1 ? 'environment names' : 'environments name'} it, and their history keeps the server.`, 'SERVER_HAS_HISTORY');
    }
    await repo.deleteServer(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'servers', recordId: id, before: serverAudit(before) });
  });
  return { id, deleted: true };
}

// ---------------------------------------------------------------------------------------------------- environments

/** The project (not deleted) and the person's role on it; 404 when it does not exist. */
async function projectAndRole(projectIdRaw, ctx, conn = null, { lock = false } = {}) {
  const projectId = idOf(projectIdRaw);
  const p = projectId ? await repo.findProject(projectId, conn, { lock }) : null;
  if (!p) throw notFound('Project not found.');
  const role = await projects.roleOf(ctx.userId, projectId, conn);
  return { p, role };
}

/** An environment's history, newest first, 10 a page. */
async function listDeployments(envIdRaw, query = {}) {
  const envId = idOf(envIdRaw);
  const e = envId ? await repo.findEnvironment(envId) : null;
  if (!e) throw notFound('Environment not found.');
  const p = pageOf(query);
  const { items, total } = await repo.listDeployments(envId, p);
  return paged(items.map(deploymentDto), total, p);
}

/**
 * A project's environments, 10 a page: each with its last deployment and the first page of its history
 * (history.items, 10 newest; history.total). The Environments and Deployments tab and Where It Runs draw from it.
 */
async function listEnvironments(projectIdRaw, query = {}, ctx) {
  const { p: project } = await projectAndRole(projectIdRaw, ctx);
  const p = pageOf(query);
  const { items, total } = await repo.listEnvironments(project.id, p);
  const envs = await withLast(items);
  const histories = await Promise.all(envs.map((e) => repo.listDeployments(e.id, { page: 1, pageSize: p.pageSize })));
  envs.forEach((e, i) => { e.history = { items: histories[i].items.map(deploymentDto), total: histories[i].total }; });
  return paged(envs, total, p);
}

/** Every environment of a project, with its last deployment (the export; not paged). */
async function exportEnvironmentList(projectIdRaw, ctx) {
  const { p: project } = await projectAndRole(projectIdRaw, ctx);
  return withLast((await repo.listEnvironments(project.id)).items);
}

async function parseEnvironment(body, { current = null, conn }) {
  const errors = {};
  const f = {
    typeId: idOf(body.environmentTypeId),
    serverId: idOf(body.serverId),
    url: text(body.url, 500),
    lifecycle: LIFECYCLES.includes(body.lifecycle) ? body.lifecycle : (body.lifecycle ? null : 'active'),
    notes: text(body.notes, 2000),
  };
  if (!f.typeId) errors.environmentTypeId = 'Choose the type.';
  else {
    const t = await repo.findType(f.typeId, conn);
    if (!t || (!t.is_active && !(current && current.environment_type_id === f.typeId))) errors.environmentTypeId = 'Choose a type from the list.';
  }
  if (!f.serverId) errors.serverId = 'Choose the server it runs on.';
  else if (!(await repo.findServer(f.serverId, conn))) errors.serverId = 'That server does not exist.';
  if (!f.url) errors.url = 'Enter the URL.';
  else if (!URL_RE.test(f.url)) errors.url = 'The URL starts with http:// or https://.';
  if (!f.lifecycle) errors.lifecycle = 'Choose Active or Decommissioned.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return f;
}

function requireManage(ctx, role) {
  if (!projects.canManage(ctx, role)) {
    throw forbidden('Only an administrator or one of the project\'s leads can add or change its environments.', 'NOT_A_LEAD');
  }
}

async function checkUrlFree(projectId, url, exceptId, conn) {
  const { items } = await repo.listEnvironments(projectId, null, conn);
  if (items.some((e) => e.id !== exceptId && e.url.toLowerCase() === url.toLowerCase())) {
    const msg = 'This project already has an environment at that URL.';
    throw conflict(msg, 'DUPLICATE_ENVIRONMENT', { url: msg });
  }
}

/** Add Environment (an administrator or a lead). */
async function createEnvironment(projectIdRaw, body, ctx) {
  const envId = await db.transaction(async (tx) => {
    const { p, role } = await projectAndRole(projectIdRaw, ctx, tx.connection, { lock: true });
    requireManage(ctx, role);
    const f = await parseEnvironment(body, { conn: tx.connection });
    await checkUrlFree(p.id, f.url, null, tx.connection);
    const id = await repo.insertEnvironment(p.id, f, ctx.userId, tx.connection);
    const after = await repo.findEnvironment(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'environments', recordId: `${p.id}/${id}`, after: envAudit(after) });
    return id;
  });
  return getEnvironment(envId);
}

async function getEnvironment(envIdRaw) {
  const id = idOf(envIdRaw);
  const r = id ? await repo.findEnvironment(id) : null;
  if (!r) throw notFound('Environment not found.');
  const [env] = await withLast([r]);
  return env;
}

/**
 * Edit Environment (an administrator or a lead): its type, server, URL, lifecycle and notes. Setting the lifecycle to
 * Decommissioned decommissions it (the screen confirms first); its history stays.
 */
async function updateEnvironment(envIdRaw, body, ctx) {
  const id = idOf(envIdRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findEnvironment(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Environment not found.');
    const { role } = await projectAndRole(before.project_id, ctx, tx.connection);
    requireManage(ctx, role);
    const f = await parseEnvironment(body, { current: before, conn: tx.connection });
    if (f.url.toLowerCase() !== before.url.toLowerCase()) await checkUrlFree(before.project_id, f.url, id, tx.connection);
    await repo.updateEnvironment(id, f, ctx.userId, tx.connection);
    const after = await repo.findEnvironment(id, tx.connection);
    const changes = audit.diff(envAudit(before), envAudit(after));
    if (!changes.length) return;
    // the environment's type and URL always travel with the change, so the Activity tab can name it
    const named = ['environment', 'url'].filter((k) => !changes.some((c) => c.field === k))
      .map((k) => ({ field: k, from: envAudit(after)[k], to: envAudit(after)[k] }));
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'environments', recordId: `${before.project_id}/${id}`, changes: [...named, ...changes] });
  });
  return getEnvironment(id);
}

/**
 * Log Deployment: the project's members, its leads and administrators, on an active environment; deployed by the
 * person signed in. Append-only: nothing changes or deletes a deployment afterwards.
 */
async function logDeployment(envIdRaw, body, ctx) {
  const envId = idOf(envIdRaw);
  await db.transaction(async (tx) => {
    const e = envId ? await repo.findEnvironment(envId, tx.connection, { lock: true }) : null;
    if (!e) throw notFound('Environment not found.');
    const { role } = await projectAndRole(e.project_id, ctx, tx.connection);
    if (!projects.canEdit(ctx, role)) {
      throw forbidden('Only the project\'s members, its leads and administrators can log a deployment.', 'NOT_A_MEMBER');
    }
    if (e.lifecycle !== 'active') throw conflict('This environment is decommissioned: deployments are logged on active environments only.', 'ENV_DECOMMISSIONED');

    const errors = {};
    const f = {
      version: text(body.version, 150),
      statusId: idOf(body.statusId),
      notes: text(body.notes, 2000),
      deployedAt: null,
    };
    if (!f.version) errors.version = 'Enter the commit or version, e.g. v2.15.0 or a1c9e3f.';
    const at = body.deployedAt ? new Date(String(body.deployedAt)) : null;
    if (!at || Number.isNaN(at.getTime())) errors.deployedAt = 'Enter when it was deployed (dd/mm/yyyy hh:mm).';
    else if (at.getTime() > Date.now() + FUTURE_MS) errors.deployedAt = 'A deployment is logged once it has happened: the time is in the future.';
    else if (at.getUTCFullYear() < 2000) errors.deployedAt = 'Enter a real date (dd/mm/yyyy hh:mm).';
    else f.deployedAt = at;
    if (!f.statusId) errors.statusId = 'Choose the status.';
    else {
      const st = await repo.findDeploymentStatus(f.statusId, tx.connection);
      if (!st || !st.is_active) errors.statusId = 'Choose a status from the list.';
    }
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);

    const id = await repo.insertDeployment(envId, f, ctx.userId, tx.connection);
    const d = await repo.findDeployment(id, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'deployments', recordId: `${e.project_id}/${envId}/${id}`,
      changes: [
        { field: 'environment', from: null, to: e.type_name },
        { field: 'url', from: null, to: e.url },
        { field: 'version', from: null, to: d.version },
        { field: 'status', from: null, to: d.status_name },
        { field: 'deployed_at', from: null, to: d.deployed_at },
        { field: 'notes', from: null, to: d.notes },
      ],
    });
  });
  return getEnvironment(envId);
}

/** The project sheet's environments section: every environment of the project with its last deployment. */
async function sheetEnvironments(projectId) {
  const { items } = await repo.listEnvironments(projectId, null);
  return withLast(items);
}

// ---------------------------------------------------------------------------------------------------- domains

const domainFilters = async (query) => ({
  q: text(query.q, 100),
  due: ['7', '30', 'past'].includes(query.due) ? query.due : null,
  dueBy: await dueBy(query),
});

async function listDomains(query = {}) {
  const p = pageOf(query);
  const { items, total } = await repo.listDomains(await domainFilters(query), p, await printouts.todayIso());
  return paged(items.map(domainDto), total, p);
}

/** Every domain the list's filters match, with the environments it serves (the export; not paged). */
async function exportDomainList(query = {}) {
  const { items } = await repo.listDomains(await domainFilters(query), null, await printouts.todayIso());
  const envs = await repo.environmentsOfDomains(items.map((d) => d.id));
  return items.map((d) => ({ ...domainDto(d), environments: envs.filter((e) => Number(e.domain_id) === Number(d.id)).map(envLabel) }));
}

async function getDomain(idRaw) {
  const id = idOf(idRaw);
  const r = id ? await repo.findDomain(id) : null;
  if (!r) throw notFound('Domain not found.');
  const envs = await repo.domainEnvironments(id);
  return { ...domainDto(r), environments: envs.map((e) => environmentDto(e)) };
}

/** The environments a domain may be linked to: every environment of a project that is not deleted. */
async function environmentChoices() {
  return (await repo.environmentChoices()).map((e) => ({
    id: e.id,
    label: envLabel(e),
    url: e.url,
    decommissioned: e.lifecycle === 'decommissioned',
  }));
}

async function parseDomain(body, before, conn) {
  const exceptId = before ? before.id : null;
  const errors = {};
  const f = {
    name: text(body.name, 253),
    registrarId: await supplier('registrar', body.registrarId, before && before.registrar_id, errors, conn),
    expiryDate: isoDate(body.expiryDate, 'expiryDate', errors, { required: true, label: 'the expiry date' }),
    autoRenew: truthy(body.autoRenew),
    sslExpiryDate: isoDate(body.sslExpiryDate, 'sslExpiryDate', errors),
  };
  if (f.name) f.name = f.name.toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
  if (!f.name) errors.name = 'Enter the domain, e.g. example.com.';
  else if (!DOMAIN_RE.test(f.name)) errors.name = 'Enter a domain name only, e.g. example.com (no https:// or path).';
  const wanted = [...new Set((Array.isArray(body.environmentIds) ? body.environmentIds : []).map(idOf).filter(Boolean))];
  const found = await repo.existingEnvironments(wanted, conn);
  if (found.length !== wanted.length) errors.environmentIds = 'Choose environments from the list.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  const other = await repo.findDomainByName(f.name, conn);
  if (other && other.id !== exceptId) {
    const msg = `${f.name} is already recorded.`;
    throw conflict(msg, 'DUPLICATE_DOMAIN', { name: msg });
  }
  return { f, envIds: wanted };
}

async function createDomain(body, ctx) {
  const id = await db.transaction(async (tx) => {
    const { f, envIds } = await parseDomain(body, null, tx.connection);
    const newId = await repo.insertDomain(f, ctx.userId, tx.connection);
    await repo.replaceDomainEnvironments(newId, envIds, ctx.userId, tx.connection);
    const after = await repo.findDomain(newId, tx.connection);
    const envs = await repo.domainEnvironments(newId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'domains', recordId: newId, after: domainAudit(after, envs) });
    return newId;
  });
  return getDomain(id);
}

async function updateDomain(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findDomain(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Domain not found.');
    const envsBefore = await repo.domainEnvironments(id, tx.connection);
    const { f, envIds } = await parseDomain(body, before, tx.connection);
    await repo.updateDomain(id, f, ctx.userId, tx.connection);
    await repo.replaceDomainEnvironments(id, envIds, ctx.userId, tx.connection);
    const after = await repo.findDomain(id, tx.connection);
    const envsAfter = await repo.domainEnvironments(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'domains', recordId: id, before: domainAudit(before, envsBefore), after: domainAudit(after, envsAfter) });
  });
  return getDomain(id);
}

/** Mark Renewed: the domain's expiry moves on one year (a shortcut; Edit sets any other date). */
async function renewDomain(idRaw, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findDomain(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Domain not found.');
    const next = nextYear(plainDate(before.expiry_date));
    await repo.setDomainExpiry(id, next, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'domains', recordId: id,
      changes: [{ field: 'name', from: before.name, to: before.name }, { field: 'expiry_date', from: plainDate(before.expiry_date), to: next }],
    });
  });
  return getDomain(id);
}

/**
 * Delete a domain's record (the domain itself, at its registrar, is not touched): for a domain given up or recorded by
 * mistake. Its environment links and reminders go with it; the audit trail keeps what it was.
 */
async function removeDomain(idRaw, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findDomain(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Domain not found.');
    const envs = await repo.domainEnvironments(id, tx.connection);
    await repo.deleteDomain(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'domains', recordId: id, before: domainAudit(before, envs) });
  });
  return { id, deleted: true };
}

// ---------------------------------------------------------------------------------------------------- renewals

/** The renewals report's rows: `within` days ahead (default 90; expired ones always), the kinds asked for. */
async function renewalRows(query = {}) {
  const n = Number.parseInt(query.within, 10);
  const within = Number.isInteger(n) && n >= 0 && n <= 3650 ? n : 90;
  const asked = String(query.kinds || '').split(',').map((k) => k.trim()).filter((k) => KINDS.includes(k));
  const kinds = asked.length ? asked : KINDS;
  const today = await printouts.todayIso();
  const upTo = addDays(today, within);
  printouts.checkLines(await repo.countRenewals(upTo));
  return { today, within, kinds, rows: await renewalsBy(upTo, kinds, today) };
}

async function renewalsBy(upTo, kinds, today) {
  return (await repo.renewals(upTo)).filter((r) => kinds.includes(r.kind)).map((r) => {
    const due = plainDate(r.due_date);
    const days = daysBetween(today, due);
    return {
      kind: r.kind,
      kindLabel: KIND_LABEL[r.kind],
      id: r.id,
      name: r.name,
      who: r.who,
      dueDate: due,
      days,
      left: timeLeft(days),
      autoRenew: r.kind === 'domain' ? !!r.auto_renew : null,
      used: Number(r.used) || 0,
    };
  });
}

/** Every renewal of some kinds due within 30 days or expired, soonest first (the dashboard, WP12). */
async function renewalsDue(kinds) {
  const today = await printouts.todayIso();
  return renewalsBy(addDays(today, DUE_DAYS), kinds, today);
}

/** The deployments since a moment (how many) and the newest few of all, each with its project (the dashboard, WP12). */
async function recentDeployments(since, limit) {
  const [count, rows] = await Promise.all([repo.countDeploymentsSince(since), repo.recentDeployments(limit)]);
  return { count, items: rows.map((r) => ({ ...deploymentDto(r), project: projectDto(r, { prefix: 'project_' }), type: r.type_name })) };
}

/** The two reminder thresholds, largest first: [30, 7] until the owner sets them. */
async function reminderDays(conn = null) {
  const first = await settings.number('hosting.reminder_days', conn);
  const final = await settings.number('hosting.reminder_days_final', conn);
  return [...new Set([first, final].filter((n) => n > 0))].sort((a, b) => b - a);
}

/**
 * What the daily job hosting.renewals e-mails today: each item due within the first threshold and not yet reminded at
 * the threshold it has reached (the smallest one at or above its days left), with who to tell (the active
 * administrators and the leads of the projects it serves, each with an e-mail address). Expired items are not reminded.
 *   [{ threshold, items: [{ itemKey, kind, kindLabel, id, name, who, dueDate, days, autoRenew, projects, recipients }] }]
 */
async function dueReminders(today, conn) {
  const thresholds = await reminderDays(conn);
  if (!thresholds.length) return [];
  const sent = await repo.remindersSent(conn);
  const admins = await repo.administrators(conn);
  const rows = await repo.renewals(addDays(today, thresholds[0]), conn);
  const groups = new Map();
  for (const r of rows) {
    const due = plainDate(r.due_date);
    const days = daysBetween(today, due);
    if (days < 0) continue;
    const threshold = [...thresholds].reverse().find((t) => days <= t);
    if (threshold === undefined) continue;
    const itemKey = `${r.kind}:${r.id}`;
    // already sent at this threshold, or at a smaller one (the item was reminded later already)
    if (thresholds.some((t) => t <= threshold && sent.has(`${itemKey}|${due}|${t}`))) continue;
    const served = await repo.itemProjects(r.kind, r.id, conn);
    const leads = await repo.leadsOf(served.map((p) => p.id), conn);
    const people = new Map();
    for (const u of [...admins, ...leads]) people.set(Number(u.id), u);
    const item = {
      itemKey, kind: r.kind, kindLabel: KIND_LABEL[r.kind], id: r.id, name: r.name, who: r.who, dueDate: due, days,
      autoRenew: r.kind === 'domain' ? !!r.auto_renew : null, projects: served.map((p) => p.name), recipients: [...people.values()],
    };
    if (!groups.has(threshold)) groups.set(threshold, []);
    groups.get(threshold).push(item);
  }
  return [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([threshold, items]) => ({ threshold, items }));
}

/** Records that an item's reminder went out (once per item, due date and threshold), with its audit row. */
async function recordReminder(tx, actor, item, threshold, today, recipients) {
  const [kind, id] = item.itemKey.split(':');
  const ok = await repo.insertReminder({
    itemKey: item.itemKey,
    domainId: kind === 'server' ? null : Number(id),
    serverId: kind === 'server' ? Number(id) : null,
    dueDate: item.dueDate,
    threshold,
    sentOn: today,
    recipients,
  }, tx.connection);
  if (ok) {
    await audit.record(tx, actor, {
      action: 'INSERT', table: 'reminders_sent', recordId: item.itemKey,
      changes: [
        { field: 'item', from: null, to: `${item.name} (${item.kindLabel})` },
        { field: 'due_date', from: null, to: item.dueDate },
        { field: 'threshold_days', from: null, to: threshold },
        { field: 'recipients', from: null, to: recipients },
      ],
    });
  }
  return ok;
}

module.exports = {
  // servers
  listServers,
  exportServerList,
  serverChoices,
  getServer,
  createServer,
  updateServer,
  removeServer,
  // environments and deployments
  listEnvironments,
  exportEnvironmentList,
  recentDeployments,
  getEnvironment,
  createEnvironment,
  updateEnvironment,
  listDeployments,
  logDeployment,
  sheetEnvironments,
  // domains
  listDomains,
  exportDomainList,
  getDomain,
  environmentChoices,
  createDomain,
  updateDomain,
  renewDomain,
  removeDomain,
  // renewals (the report and the daily job)
  renewalRows,
  renewalsDue,
  reminderDays,
  dueReminders,
  recordReminder,
  // for the printouts and the job
  timeLeft,
  daysBetween,
  dmy,
  KIND_LABEL,
  LIFECYCLE_LABEL,
};
