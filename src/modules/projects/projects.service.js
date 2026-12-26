'use strict';

/*
 * Projects (WP3): the rules. Privileges open the screens (projects.list, projects.works-done); the records are decided
 * here, never only by hiding a button (CONVENTIONS.md, Access):
 *
 *   roleOf(userId, projectId)   'lead' | 'member' | null: the ONE place membership is read. WP4 (who logs a
 *                               deployment), WP6 (the vault's access rules) and WP8 (who edits a task) call it.
 *   - everyone with projects.list view sees every project (Developers included);
 *   - an Administrator, a lead or a member edits the project, its repos and its stack (projects.list edit);
 *   - only an Administrator or a lead manages its members, its links and its logo, and reopens it;
 *   - only an Administrator deletes it (projects.list delete; a soft delete);
 *   - a project that is not completed, cancelled or Legacy keeps at least one lead.
 *
 * Completion: entering the completed category sets completed_at, leaving it clears it (the audit trail keeps the
 * first). The task prefix is 2 to 6 capital letters, unique, and fixed once a task exists (task_counter > 0). A Legacy
 * stub needs only a name (and, optionally, a client); lists leave it out unless the status filter asks for it.
 *
 * Every write runs in one transaction with its audit row. Record ids in the trail (the Activity tab reads them back):
 * projects '<id>'; members, repos and the stack '<projectId>/<child>'; links '<from>><to>'.
 *
 * `ctx` in every write is { actor: req.actor, userId, fullAccess } (projectContext(req) in the routes).
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const printouts = require('../../shared/printouts');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { validationError, notFound, conflict, forbidden } = require('../../shared/errors');
const repo = require('./projects.repo');

const PREFIX = /^[A-Z]{2,6}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const URL_RE = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const LINK_TYPES = ['replaces', 'extends', 'migrated_from'];
const ROLES = ['lead', 'member'];
// statuses whose project must keep a lead
const NEEDS_LEAD = new Set(['planned', 'active', 'on_hold']);

const LINK_WORDS = {
  replaces: { out: 'Replaces', in: 'Replaced by' },
  extends: { out: 'Extends', in: 'Extended by' },
  migrated_from: { out: 'Migrated from', in: 'Migrated to' },
};
const CATEGORY_LABEL = { planned: 'Planned', active: 'Active', on_hold: 'On Hold', completed: 'Completed', cancelled: 'Cancelled', legacy: 'Legacy' };

// ---------------------------------------------------------------------------------------------------- helpers

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};
function isoDate(v, field, errors) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  const d = new Date(`${s}T00:00:00Z`);
  if (!ISO_DATE.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    errors[field] = 'Enter a real date (dd/mm/yyyy).';
    return null;
  }
  return s;
}
const plainDate = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);

/** The person asking: { actor, userId, fullAccess }. */
function contextOf(req) {
  return { actor: req.actor, userId: req.user.id, fullAccess: !!req.user.fullAccess };
}

async function roleOf(userId, projectId, conn = null) {
  const u = idOf(userId);
  const p = idOf(projectId);
  if (!u || !p) return null;
  return repo.roleOf(u, p, conn);
}

const canEdit = (ctx, role) => ctx.fullAccess || role === 'lead' || role === 'member';
const canManage = (ctx, role) => ctx.fullAccess || role === 'lead';

function requireEdit(ctx, role) {
  if (!canEdit(ctx, role)) throw forbidden('Only the project\'s members, its leads and administrators can change this project.', 'NOT_A_MEMBER');
}
function requireManage(ctx, role, what = 'do this') {
  if (!canManage(ctx, role)) throw forbidden(`Only an administrator or one of the project's leads can ${what}.`, 'NOT_A_LEAD');
}

/** The project, locked, and the person's role on it; 404 when it does not exist (or was deleted). */
async function lockProject(tx, ctx, idRaw) {
  const id = idOf(idRaw);
  const p = id ? await repo.findProject(id, tx.connection, { lock: true }) : null;
  if (!p) throw notFound('Project not found.');
  const role = await repo.roleOf(ctx.userId, id, tx.connection);
  return { p, role };
}

// ---------------------------------------------------------------------------------------------------- DTOs

function statusOf(r) {
  return { id: r.status_id, code: r.status_code || null, name: r.status_name, color: r.status_color, category: r.status_category };
}

function listItem(r, leads = []) {
  return {
    ...projectDto(r),
    client: r.client_id ? { id: r.client_id, name: r.client_name } : null,
    type: r.project_type_id ? { id: r.project_type_id, name: r.type_name } : null,
    engagement: r.engagement_type_id ? { id: r.engagement_type_id, name: r.engagement_name } : null,
    status: statusOf(r),
    description: r.description || null,
    startDate: plainDate(r.start_date),
    endDate: plainDate(r.end_date),
    completedOn: r.completed_on || null,
    leads,
  };
}

function memberDto(r) {
  return {
    ...personDto(r),
    username: r.username,
    accountRole: r.account_role,
    isActive: !!r.is_active,
    role: r.role,
  };
}

function repoDto(r) {
  return {
    id: r.id,
    url: r.url,
    provider: r.provider,
    providerId: r.provider_id,
    label: r.label,
    defaultBranch: r.default_branch || null,
    isPrimary: !!r.is_primary,
  };
}

function stackDto(r) {
  return { id: r.id, code: r.code, name: r.name, category: r.category, color: r.color };
}

function linkDto(r, projectId) {
  const outgoing = Number(r.from_project_id) === Number(projectId);
  return {
    id: r.id,
    type: r.link_type,
    direction: outgoing ? 'out' : 'in',
    label: LINK_WORDS[r.link_type][outgoing ? 'out' : 'in'],
    notes: r.notes || null,
    project: {
      ...projectDto(r, { prefix: 'other_' }),
      status: { name: r.other_status_name, color: r.other_status_color, category: r.other_status_category },
    },
  };
}

/** The project as the audit trail keeps it: readable names, never ids or the logo's file. */
function auditRow(r) {
  return {
    name: r.name,
    client: r.client_name,
    project_type: r.type_name,
    engagement_type: r.engagement_name,
    status: r.status_name,
    description: r.description,
    start_date: plainDate(r.start_date),
    end_date: plainDate(r.end_date),
    completed_on: r.completed_on,
    task_prefix: r.task_prefix,
  };
}

async function leadsByProject(rows) {
  const leads = await repo.leadsOf(rows.map((r) => r.id));
  const map = new Map();
  for (const l of leads) {
    const list = map.get(Number(l.project_id)) || [];
    list.push(personDto(l));
    map.set(Number(l.project_id), list);
  }
  return map;
}

// ---------------------------------------------------------------------------------------------------- lists

// the Deployments tile and the list it opens count the same days
const DEPLOYED_DAYS = 7;
const deployedSince = () => new Date(Date.now() - DEPLOYED_DAYS * 86400000);

/** The list's filters. `filter` is the dashboard's link (WP12): active, or deployed7. */
function listFilters(query = {}) {
  return {
    q: text(query.q, 100),
    statusId: idOf(query.statusId),
    clientId: idOf(query.clientId),
    typeId: idOf(query.typeId),
    leadId: idOf(query.leadId),
    category: query.filter === 'active' ? 'active' : null,
    deployedSince: query.filter === 'deployed7' ? deployedSince() : null,
  };
}

/** How many projects the list would hold (the dashboard's tiles). */
async function count(query = {}) {
  return repo.countProjects(listFilters(query));
}

/** How many completed projects Works Done would hold (the dashboard's tile). */
async function worksDoneCount(query = {}) {
  return (await repo.worksDone(worksDoneFilters(query), { page: 1, pageSize: 1 })).total;
}

async function withLeads(items) {
  const leads = await leadsByProject(items);
  return items.map((r) => listItem(r, leads.get(Number(r.id)) || []));
}

/** Every project the list's filters match (the export; not paged). */
async function exportList(query = {}) {
  return withLeads((await repo.listProjects(listFilters(query))).items);
}

/** Every completed project Works Done's filters match (the export; not paged). */
async function exportWorksDone(query = {}) {
  return withLeads((await repo.worksDone(worksDoneFilters(query))).items);
}

/** Projects: ?q=&statusId=&clientId=&typeId=&leadId=&filter=&page=. Legacy stubs only when a status filter asks for one. */
async function list(query = {}) {
  const { page, pageSize } = pageOf(query);
  const filters = listFilters(query);
  const { items, total } = await repo.listProjects(filters, { page, pageSize });
  const leads = await leadsByProject(items);
  return {
    items: items.map((r) => listItem(r, leads.get(Number(r.id)) || [])),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

function worksDoneFilters(query = {}) {
  const year = Number.parseInt(query.year, 10);
  return {
    q: text(query.q, 100),
    year: Number.isInteger(year) && year > 1900 && year < 3000 ? year : null,
    clientId: idOf(query.clientId),
    typeId: idOf(query.typeId),
  };
}

/** Works Done: the completed category, newest completion first: ?q=&year=&clientId=&typeId=&page=. */
async function worksDone(query = {}) {
  const { page, pageSize } = pageOf(query);
  const { items, total } = await repo.worksDone(worksDoneFilters(query), { page, pageSize });
  const leads = await leadsByProject(items);
  return {
    items: items.map((r) => listItem(r, leads.get(Number(r.id)) || [])),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** The choices the screens' filters and dialogs need: clients, active people, the years Works Done holds. */
async function meta() {
  const [clients, users, years] = await Promise.all([repo.allClients(), repo.activeUsers(), repo.worksDoneYears()]);
  return {
    clients: clients.map((c) => ({ id: c.id, name: c.name })),
    people: users.map((u) => ({ ...personDto(u), username: u.username })),
    years,
  };
}

// ---------------------------------------------------------------------------------------------------- the record

async function get(idRaw, ctx) {
  const id = idOf(idRaw);
  const r = id ? await repo.findProject(id) : null;
  if (!r) throw notFound('Project not found.');
  const [members, repos, stack, links, counts, role] = await Promise.all([
    repo.listMembers(id), repo.listRepos(id), repo.listStack(id), repo.listLinks(id), repo.counts(id), repo.roleOf(ctx.userId, id),
  ]);
  const leads = members.filter((m) => m.role === 'lead').map(personDto);
  return {
    ...listItem(r, leads),
    taskCounter: Number(r.task_counter) || 0,
    prefixLocked: Number(r.task_counter) > 0,
    statusCategoryLabel: CATEGORY_LABEL[r.status_category],
    members: members.map(memberDto),
    repos: repos.map(repoDto),
    stack: stack.map(stackDto),
    links: links.map((l) => linkDto(l, id)),
    counts,
    me: { role, canEdit: canEdit(ctx, role), canManage: canManage(ctx, role) },
  };
}

/** The projects a link may point to (every other project, Legacy stubs included). */
async function linkChoices(idRaw) {
  const id = idOf(idRaw);
  if (!id || !(await repo.findProject(id))) throw notFound('Project not found.');
  const rows = await repo.linkChoices(id);
  return rows.map((r) => ({ id: r.id, name: r.name, taskPrefix: r.task_prefix, legacy: r.category === 'legacy' }));
}

// ---------------------------------------------------------------------------------------------------- add and edit

/**
 * Checks and cleans a project's fields. The status decides what is required: a Legacy stub needs only its name;
 * every other project its client, task prefix, type and engagement. `current` is the row being edited (an inactive
 * lookup it already holds stays allowed).
 */
async function parseProject(body, { current = null, conn }) {
  const errors = {};
  const f = {
    name: text(body.name, 150),
    clientId: idOf(body.clientId),
    typeId: idOf(body.projectTypeId),
    engagementId: idOf(body.engagementTypeId),
    statusId: idOf(body.statusId),
    description: text(body.description, 5000),
    taskPrefix: text(body.taskPrefix, 10),
    startDate: isoDate(body.startDate, 'startDate', errors),
    endDate: isoDate(body.endDate, 'endDate', errors),
  };
  if (f.taskPrefix) f.taskPrefix = f.taskPrefix.toUpperCase();
  if (!f.name) errors.name = 'Enter the project\'s name.';
  const status = f.statusId ? await repo.findStatus(f.statusId, conn) : null;
  if (!f.statusId) errors.statusId = 'Choose a status.';
  else if (!status || (!status.is_active && !(current && current.status_id === f.statusId))) errors.statusId = 'Choose a status from the list.';
  const legacy = status && status.category === 'legacy';
  if (!legacy) {
    if (!f.clientId) errors.clientId = 'Choose the client.';
    if (!f.taskPrefix) errors.taskPrefix = 'Enter a task key prefix: 2 to 6 capital letters.';
    if (!f.typeId) errors.projectTypeId = 'Choose the project type.';
    if (!f.engagementId) errors.engagementTypeId = 'Choose the engagement type.';
  }
  if (f.taskPrefix && !PREFIX.test(f.taskPrefix)) errors.taskPrefix = 'Use 2 to 6 capital letters (A to Z), e.g. FLT.';
  if (f.clientId && !(await repo.findClient(f.clientId, conn))) errors.clientId = 'That client does not exist.';
  if (f.typeId) {
    const t = await repo.findRef('type', f.typeId, conn);
    if (!t || (!t.is_active && !(current && current.project_type_id === f.typeId))) errors.projectTypeId = 'Choose a project type from the list.';
  }
  if (f.engagementId) {
    const e = await repo.findRef('engagement', f.engagementId, conn);
    if (!e || (!e.is_active && !(current && current.engagement_type_id === f.engagementId))) errors.engagementTypeId = 'Choose an engagement type from the list.';
  }
  if (f.startDate && f.endDate && f.endDate < f.startDate) errors.endDate = 'The end date is on or after the start date.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return { f, status };
}

async function checkPrefixFree(prefix, exceptId, conn) {
  if (!prefix) return;
  const other = await repo.findByPrefix(prefix, conn);
  if (other && other.id !== exceptId) {
    const msg = `${prefix} is already used by ${other.name}.`;
    throw conflict(msg, 'DUPLICATE_TASK_PREFIX', { taskPrefix: msg });
  }
}

async function lockedProjectRow(id, conn) {
  return repo.findProject(id, conn);
}

/** New Project: the project and its lead, in one transaction. */
async function create(body, ctx) {
  const id = await db.transaction(async (tx) => {
    const { f, status } = await parseProject(body, { conn: tx.connection });
    const leadId = idOf(body.leadId);
    const legacy = status.category === 'legacy';
    let lead = null;
    if (!legacy || leadId) {
      lead = leadId ? await repo.findUser(leadId, tx.connection) : null;
      if (!lead || !lead.is_active) throw validationError('Check the highlighted fields.', { leadId: leadId ? 'Choose an active person.' : 'Choose the lead.' });
    }
    await checkPrefixFree(f.taskPrefix, null, tx.connection);
    const newId = await repo.insertProject({ ...f, completed: status.category === 'completed' }, ctx.userId, tx.connection);
    const after = await lockedProjectRow(newId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'projects', recordId: newId, after: auditRow(after) });
    if (lead) {
      const memberId = await repo.insertMember(newId, lead.id, 'lead', ctx.userId, tx.connection);
      await audit.record(tx, ctx.actor, {
        action: 'INSERT', table: 'project_members', recordId: `${newId}/${memberId}`,
        changes: [{ field: 'member', from: null, to: lead.full_name }, { field: 'role', from: null, to: 'Lead' }],
      });
    }
    return newId;
  });
  return get(id, ctx);
}

/** New Legacy Project: a name and, optionally, a client; it takes the Legacy status. */
async function createLegacy(body, ctx) {
  const legacy = await repo.systemStatus('legacy');
  if (!legacy) throw conflict('The Legacy status is missing from Project Statuses.', 'NO_LEGACY_STATUS');
  return create({ name: body.name, clientId: body.clientId, statusId: legacy.id, description: body.description }, ctx);
}

async function update(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const { p: before, role } = await lockProject(tx, ctx, id);
    requireEdit(ctx, role);
    const { f, status } = await parseProject(body, { current: before, conn: tx.connection });
    if (before.task_counter > 0 && f.taskPrefix !== before.task_prefix) {
      const msg = `The prefix stays ${before.task_prefix}: this project already has tasks.`;
      throw conflict(msg, 'PREFIX_LOCKED', { taskPrefix: msg });
    }
    if (f.taskPrefix !== before.task_prefix) await checkPrefixFree(f.taskPrefix, id, tx.connection);
    const wasDone = before.status_category === 'completed';
    const isDone = status.category === 'completed';
    if (wasDone && !isDone) requireManage(ctx, role, 'reopen a completed project');
    if (NEEDS_LEAD.has(status.category) && !NEEDS_LEAD.has(before.status_category)) {
      // e.g. a Legacy stub brought back into work: it needs a lead first
      const leads = await repo.lockLeads(id, tx.connection);
      if (!leads.length) {
        throw conflict('Add a lead on the Members tab before giving this project that status.', 'LEAD_REQUIRED', { statusId: 'This status needs a lead: add one on the Members tab first.' });
      }
    }
    let completion = 'keep';
    if (!wasDone && isDone) completion = 'set';
    if (wasDone && !isDone) completion = 'clear';
    await repo.updateProject(id, f, completion, ctx.userId, tx.connection);
    const after = await lockedProjectRow(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'projects', recordId: id, before: auditRow(before), after: auditRow(after) });
  });
  return get(id, ctx);
}

/** Reopen: a completed project goes back to the active system status; its completion date is cleared. */
async function reopen(idRaw, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const { p: before, role } = await lockProject(tx, ctx, id);
    requireManage(ctx, role, 'reopen a completed project');
    if (before.status_category !== 'completed') throw conflict('Only a completed project can be reopened.', 'NOT_COMPLETED');
    const active = await repo.systemStatus('active', tx.connection);
    if (!active) throw conflict('The active status is missing from Project Statuses.', 'NO_ACTIVE_STATUS');
    const f = {
      name: before.name, clientId: before.client_id, typeId: before.project_type_id, engagementId: before.engagement_type_id,
      statusId: active.id, description: before.description, startDate: plainDate(before.start_date), endDate: plainDate(before.end_date),
      taskPrefix: before.task_prefix,
    };
    await repo.updateProject(id, f, 'clear', ctx.userId, tx.connection);
    const after = await lockedProjectRow(id, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'projects', recordId: id, before: auditRow(before), after: auditRow(after) });
  });
  return get(id, ctx);
}

/** Soft delete (administrators: projects.list delete). The row stays for the trail; every list leaves it out. */
async function remove(idRaw, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const { p: before } = await lockProject(tx, ctx, id);
    if (!ctx.fullAccess) throw forbidden('Only an administrator can delete a project.', 'ADMIN_ONLY');
    await repo.softDelete(id, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'projects', recordId: id, before: auditRow(before) });
  });
  return { id, deleted: true };
}

// ---------------------------------------------------------------------------------------------------- members

async function addMember(idRaw, body, ctx) {
  const id = idOf(idRaw);
  const userId = idOf(body.userId);
  const role = ROLES.includes(body.role) ? body.role : 'member';
  await db.transaction(async (tx) => {
    const { role: mine } = await lockProject(tx, ctx, id);
    requireManage(ctx, mine, 'manage the members');
    const user = userId ? await repo.findUser(userId, tx.connection) : null;
    if (!user || !user.is_active) throw validationError('Check the highlighted fields.', { userId: userId ? 'Choose an active person.' : 'Choose a person.' });
    if (await repo.findMember(id, userId, tx.connection)) {
      const msg = `${user.full_name} is already on this project.`;
      throw conflict(msg, 'ALREADY_MEMBER', { userId: msg });
    }
    const memberId = await repo.insertMember(id, userId, role, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'project_members', recordId: `${id}/${memberId}`,
      changes: [{ field: 'member', from: null, to: user.full_name }, { field: 'role', from: null, to: role === 'lead' ? 'Lead' : 'Member' }],
    });
  });
  return get(id, ctx);
}

/** A project that needs a lead keeps one: is `userId` its last? */
async function isLastLead(project, userId, conn) {
  if (!NEEDS_LEAD.has(project.status_category)) return false;
  const leads = await repo.lockLeads(project.id, conn);
  return leads.length === 1 && Number(leads[0].user_id) === Number(userId);
}

async function setMemberRole(idRaw, userIdRaw, body, ctx) {
  const id = idOf(idRaw);
  const userId = idOf(userIdRaw);
  const role = body.role;
  if (!ROLES.includes(role)) throw validationError('Check the highlighted fields.', { role: 'Choose Lead or Member.' });
  await db.transaction(async (tx) => {
    const { p, role: mine } = await lockProject(tx, ctx, id);
    requireManage(ctx, mine, 'manage the members');
    const m = userId ? await repo.findMember(id, userId, tx.connection, { lock: true }) : null;
    if (!m) throw notFound('That person is not on this project.');
    if (m.role === role) return;
    if (m.role === 'lead' && await isLastLead(p, userId, tx.connection)) {
      throw conflict(`${m.full_name} is the project's only lead. Make someone else a lead first.`, 'LAST_LEAD');
    }
    await repo.updateMemberRole(id, userId, role, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'project_members', recordId: `${id}/${m.member_id}`,
      changes: [{ field: 'member', from: m.full_name, to: m.full_name }, { field: 'role', from: m.role === 'lead' ? 'Lead' : 'Member', to: role === 'lead' ? 'Lead' : 'Member' }],
    });
  });
  return get(id, ctx);
}

async function removeMember(idRaw, userIdRaw, ctx) {
  const id = idOf(idRaw);
  const userId = idOf(userIdRaw);
  let removed = null;
  await db.transaction(async (tx) => {
    const { p, role: mine } = await lockProject(tx, ctx, id);
    requireManage(ctx, mine, 'manage the members');
    const m = userId ? await repo.findMember(id, userId, tx.connection, { lock: true }) : null;
    if (!m) throw notFound('That person is not on this project.');
    if (m.role === 'lead' && await isLastLead(p, userId, tx.connection)) {
      throw conflict(`${m.full_name} is the project's only lead. Make someone else a lead first.`, 'LAST_LEAD');
    }
    await repo.deleteMember(id, userId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'DELETE', table: 'project_members', recordId: `${id}/${m.member_id}`,
      changes: [{ field: 'member', from: m.full_name, to: null }, { field: 'role', from: m.role === 'lead' ? 'Lead' : 'Member', to: null }],
    });
    removed = personDto(m);
  });
  return { project: await get(id, ctx), removed };
}

// ---------------------------------------------------------------------------------------------------- repos

async function parseRepo(body, before, conn) {
  const errors = {};
  const f = {
    url: text(body.url, 500),
    providerId: idOf(body.providerId),
    label: text(body.label, 100),
    defaultBranch: text(body.defaultBranch, 100),
    isPrimary: body.isPrimary === true || body.isPrimary === 'true' || body.isPrimary === 1 || body.isPrimary === '1',
  };
  if (!f.url) errors.url = 'Enter the repository\'s URL.';
  else if (!URL_RE.test(f.url)) errors.url = 'The URL starts with http:// or https://.';
  if (!f.label) errors.label = 'Enter a label, e.g. Web app.';
  // an active provider, or the one the repo already holds
  const provider = f.providerId ? await repo.findRef('repoProvider', f.providerId, conn) : null;
  if (!provider) errors.providerId = body.providerId ? 'Choose a provider from the list.' : 'Choose the provider.';
  else if (!provider.is_active && !(before && Number(before.provider_id) === Number(provider.id))) errors.providerId = `${provider.name} is no longer in use: choose another provider.`;
  if (f.defaultBranch && /\s/.test(f.defaultBranch)) errors.defaultBranch = 'A branch name has no spaces.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return f;
}

const repoAudit = (r) => ({ url: r.url, provider: r.provider, label: r.label, default_branch: r.default_branch, primary: r.is_primary ? 'Yes' : 'No' });

async function saveRepo(idRaw, repoIdRaw, body, ctx) {
  const id = idOf(idRaw);
  const repoId = repoIdRaw === null ? null : idOf(repoIdRaw);
  await db.transaction(async (tx) => {
    const { role } = await lockProject(tx, ctx, id);
    requireEdit(ctx, role);
    const before = repoId ? await repo.findRepo(id, repoId, tx.connection) : null;
    if (repoIdRaw !== null && !before) throw notFound('Repo not found.');
    const f = await parseRepo(body, before, tx.connection);
    const existing = await repo.listRepos(id, tx.connection);
    // the first repo is the primary one; a project always has one primary while it has repos
    if (!existing.length || (repoIdRaw === null && !existing.some((r) => r.is_primary))) f.isPrimary = true;
    if (repoIdRaw === null) {
      const newId = await repo.insertRepo(id, f, ctx.userId, tx.connection);
      if (f.isPrimary) await repo.clearPrimary(id, newId, ctx.userId, tx.connection);
      const after = await repo.findRepo(id, newId, tx.connection);
      await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'project_repos', recordId: `${id}/${newId}`, after: repoAudit(after) });
    } else {
      if (before.is_primary && !f.isPrimary) f.isPrimary = true; // choose another primary instead of leaving none
      await repo.updateRepo(repoId, f, ctx.userId, tx.connection);
      if (f.isPrimary) await repo.clearPrimary(id, repoId, ctx.userId, tx.connection);
      const after = await repo.findRepo(id, repoId, tx.connection);
      await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'project_repos', recordId: `${id}/${repoId}`, before: repoAudit(before), after: repoAudit(after) });
    }
  });
  return get(id, ctx);
}

async function removeRepo(idRaw, repoIdRaw, ctx) {
  const id = idOf(idRaw);
  const repoId = idOf(repoIdRaw);
  await db.transaction(async (tx) => {
    const { role } = await lockProject(tx, ctx, id);
    requireEdit(ctx, role);
    const before = repoId ? await repo.findRepo(id, repoId, tx.connection) : null;
    if (!before) throw notFound('Repo not found.');
    await repo.deleteRepo(repoId, tx.connection);
    if (before.is_primary) {
      // the next repo becomes the primary one
      const rest = await repo.listRepos(id, tx.connection);
      if (rest.length) {
        await repo.updateRepo(rest[0].id, { url: rest[0].url, providerId: rest[0].provider_id, label: rest[0].label, defaultBranch: rest[0].default_branch, isPrimary: true }, ctx.userId, tx.connection);
      }
    }
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'project_repos', recordId: `${id}/${repoId}`, before: repoAudit(before) });
  });
  return get(id, ctx);
}

// ---------------------------------------------------------------------------------------------------- stack

async function setStack(idRaw, body, ctx) {
  const id = idOf(idRaw);
  const wanted = [...new Set((Array.isArray(body.techIds) ? body.techIds : []).map(idOf).filter(Boolean))];
  await db.transaction(async (tx) => {
    const { role } = await lockProject(tx, ctx, id);
    requireEdit(ctx, role);
    const before = await repo.listStack(id, tx.connection);
    const rows = await repo.techRows(wanted, tx.connection);
    const held = new Set(before.map((r) => r.id));
    const bad = wanted.filter((w) => { const r = rows.find((x) => x.id === w); return !r || (!r.is_active && !held.has(w)); });
    if (bad.length) throw validationError('Choose technologies from the list.', { techIds: 'Choose technologies from the list.' });
    await repo.replaceStack(id, wanted, ctx.userId, tx.connection);
    const after = await repo.listStack(id, tx.connection);
    const names = (list) => list.map((r) => r.name).join(', ') || null;
    if (names(before) !== names(after)) {
      await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'project_stack', recordId: `${id}/stack`, changes: [{ field: 'stack', from: names(before), to: names(after) }] });
    }
  });
  return get(id, ctx);
}

// ---------------------------------------------------------------------------------------------------- links

/** Add Link, from this project's side: { type, direction: 'out' (this project <type> the other) | 'in', otherId, notes }. */
async function addLink(idRaw, body, ctx) {
  const id = idOf(idRaw);
  const otherId = idOf(body.otherId);
  const type = body.type;
  const direction = body.direction === 'in' ? 'in' : 'out';
  await db.transaction(async (tx) => {
    const { p, role } = await lockProject(tx, ctx, id);
    requireManage(ctx, role, 'manage the links');
    const errors = {};
    if (!LINK_TYPES.includes(type)) errors.type = 'Choose Replaces, Extends or Migrated from.';
    if (!otherId) errors.otherId = 'Choose the other project.';
    else if (otherId === id) errors.otherId = 'A project cannot link to itself.';
    const other = otherId && otherId !== id ? await repo.findProject(otherId, tx.connection) : null;
    if (otherId && otherId !== id && !other) errors.otherId = 'That project does not exist.';
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
    const fromId = direction === 'out' ? id : otherId;
    const toId = direction === 'out' ? otherId : id;
    if (await repo.findLinkBetween(fromId, toId, type, tx.connection)) {
      const msg = 'These two projects are already linked that way.';
      throw conflict(msg, 'DUPLICATE_LINK', { otherId: msg });
    }
    const notes = text(body.notes, 500);
    await repo.insertLink({ fromId, toId, type, notes }, ctx.userId, tx.connection);
    const fromName = direction === 'out' ? p.name : other.name;
    const toName = direction === 'out' ? other.name : p.name;
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'project_links', recordId: `${fromId}>${toId}`,
      changes: [{ field: 'from_project', from: null, to: fromName }, { field: 'link_type', from: null, to: LINK_WORDS[type].out }, { field: 'to_project', from: null, to: toName }, { field: 'notes', from: null, to: notes }],
    });
  });
  return get(id, ctx);
}

/** Remove Link: from either side, by an administrator or a lead of the project it is removed from. */
async function removeLink(idRaw, linkIdRaw, ctx) {
  const id = idOf(idRaw);
  const linkId = idOf(linkIdRaw);
  await db.transaction(async (tx) => {
    const { role } = await lockProject(tx, ctx, id);
    requireManage(ctx, role, 'manage the links');
    const l = linkId ? await repo.findLink(linkId, tx.connection) : null;
    if (!l || (l.from_project_id !== id && l.to_project_id !== id)) throw notFound('Link not found.');
    const names = await repo.namesOf([l.from_project_id, l.to_project_id], tx.connection);
    await repo.deleteLink(linkId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'DELETE', table: 'project_links', recordId: `${l.from_project_id}>${l.to_project_id}`,
      changes: [{ field: 'from_project', from: names.get(l.from_project_id), to: null }, { field: 'link_type', from: LINK_WORDS[l.link_type].out, to: null }, { field: 'to_project', from: names.get(l.to_project_id), to: null }, { field: 'notes', from: l.notes, to: null }],
    });
  });
  return get(id, ctx);
}

// ---------------------------------------------------------------------------------------------------- activity

const FIELD_LABEL = {
  name: 'name', client: 'client', project_type: 'project type', engagement_type: 'engagement type', status: 'status',
  description: 'description', start_date: 'start date', end_date: 'end date', task_prefix: 'task key prefix',
};
const dmy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
const shown = (field, v) => (/date|completed_on/.test(field) ? dmy(v) : v);

/** One audit row of the project, in plain words ("changed the status from In Progress to In QA"). */
function describe(row, projectId) {
  let changes = row.changes;
  if (typeof changes === 'string') { try { changes = JSON.parse(changes); } catch (_) { changes = []; } }
  changes = Array.isArray(changes) ? changes : [];
  const c = (field) => changes.find((x) => x.field === field) || {};
  const table = row.table_name;
  if (table === 'projects') {
    if (row.action === 'INSERT') return c('status').to === 'Legacy' ? 'created the project as a Legacy stub' : 'created the project';
    if (row.action === 'DELETE') return 'deleted the project';
    if (row.action === 'LOGO_SET') return 'changed the logo';
    if (row.action === 'LOGO_REMOVE') return 'removed the logo';
    const parts = changes.map((x) => {
      if (x.field === 'completed_on') return x.to ? `marked it completed on ${dmy(x.to)}` : `cleared its completion date (${dmy(x.from)})`;
      if (x.field === 'description') return x.to ? 'changed the description' : 'cleared the description';
      const label = FIELD_LABEL[x.field] || x.field.replace(/_/g, ' ');
      if (x.from === null) return `set the ${label} to ${shown(x.field, x.to)}`;
      if (x.to === null) return `cleared the ${label} (was ${shown(x.field, x.from)})`;
      return `changed the ${label} from ${shown(x.field, x.from)} to ${shown(x.field, x.to)}`;
    });
    return parts.join('; ') || 'changed the project';
  }
  if (table === 'project_members') {
    const who = c('member').to || c('member').from || 'someone';
    if (row.action === 'INSERT') return `added ${who} as ${c('role').to === 'Lead' ? 'a lead' : 'a member'}`;
    if (row.action === 'DELETE') return `removed ${who} from the project`;
    return `made ${who} ${c('role').to === 'Lead' ? 'a lead' : 'a member'}`;
  }
  if (table === 'project_repos') {
    const url = c('url').to || c('url').from || 'a repo';
    if (row.action === 'INSERT') return `added the repo ${url}`;
    if (row.action === 'DELETE') return `removed the repo ${url}`;
    return `changed the repo ${url}`;
  }
  if (table === 'project_stack') {
    const to = c('stack').to;
    return to ? `changed the stack to ${to}` : 'cleared the stack';
  }
  if (table === 'project_links') {
    const [from] = String(row.record_id).split('>');
    const outgoing = Number(from) === Number(projectId);
    const type = c('link_type').to || c('link_type').from;
    const key = Object.keys(LINK_WORDS).find((k) => LINK_WORDS[k].out === type) || 'extends';
    const other = outgoing ? (c('to_project').to || c('to_project').from) : (c('from_project').to || c('from_project').from);
    const words = `${LINK_WORDS[key][outgoing ? 'out' : 'in']} ${other}`;
    return row.action === 'DELETE' ? `removed the link: ${words}` : `linked it: ${words}`;
  }
  // WP4: the project's environments and their deployments (src/modules/hosting)
  if (table === 'environments') {
    const env = c('environment').to || c('environment').from || 'an environment';
    const url = c('url').to || c('url').from;
    const named = url ? `${env} (${url})` : env;
    const life = c('lifecycle');
    if (row.action === 'INSERT') return `added the environment ${named}`;
    if (life.to === 'Decommissioned' && life.from !== life.to) return `decommissioned the environment ${named}`;
    if (life.to === 'Active' && life.from === 'Decommissioned') return `made the environment ${named} active again`;
    return `changed the environment ${named}`;
  }
  if (table === 'deployments') {
    const status = c('status').to;
    return `logged a deployment to ${c('environment').to || 'an environment'}: ${c('version').to || 'a version'}${status ? ` (${status})` : ''}`;
  }
  return 'changed the project';
}

async function activity(idRaw, query = {}) {
  const id = idOf(idRaw);
  if (!id || !(await repo.findProject(id))) throw notFound('Project not found.');
  const { page, pageSize } = pageOf(query);
  const { items, total } = await repo.activity(id, { page, pageSize });
  return {
    items: items.map((r) => ({
      id: Number(r.id),
      time: r.created_at,
      performedBy: r.user_id ? personDto({ id: r.user_id, full_name: r.user_full_name, username: r.username, photo_file: r.user_photo_file, photo_updated_at: r.user_photo_updated_at }) : null,
      username: r.username,
      text: describe(r, id),
    })),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// ---------------------------------------------------------------------------------------------------- printouts' data

/** The project sheet's data: the record, whole (members, repos, stack and links are never paged). */
async function sheetData(idRaw, ctx) {
  return get(idRaw, ctx);
}

/** Works Done for the report: every row the filters match, not paged, after the line limit (counted first). */
async function worksDoneRows(query = {}) {
  const filters = worksDoneFilters(query);
  const { total } = await repo.worksDone(filters, { page: 1, pageSize: 1 });
  printouts.checkLines(total);
  const { items } = await repo.worksDone(filters);
  const leads = await leadsByProject(items);
  const client = filters.clientId ? await repo.findClient(filters.clientId) : null;
  const type = filters.typeId ? await repo.findRef('type', filters.typeId) : null;
  return {
    filters,
    names: { client: client ? client.name : '', type: type ? type.name : '' },
    items: items.map((r) => listItem(r, leads.get(Number(r.id)) || [])),
  };
}

module.exports = {
  contextOf,
  roleOf,
  list,
  count,
  worksDoneCount,
  exportList,
  exportWorksDone,
  deployedSince,
  worksDone,
  meta,
  get,
  linkChoices,
  create,
  createLegacy,
  update,
  reopen,
  remove,
  addMember,
  setMemberRole,
  removeMember,
  saveRepo,
  removeRepo,
  setStack,
  addLink,
  removeLink,
  activity,
  sheetData,
  worksDoneRows,
  // for the logo service and later packages
  canManage,
  canEdit,
  LINK_WORDS,
};
