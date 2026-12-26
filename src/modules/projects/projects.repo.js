'use strict';

/*
 * All SQL of the projects module (WP3): clients and contacts, projects, members, links, repos, the stack, Works Done
 * and the project's activity (read from the audit trail). Parameterised with `?` only; a sort or a column name never
 * comes from a request. Soft-deleted projects (deleted_at set) are left out of every list and lookup here.
 */
const db = require('../../db');
const { PERSON_COLUMNS } = require('../../shared/person');

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);

// ---------------------------------------------------------------------------------------------------- clients

function clientWhere({ q }) {
  const where = [];
  const params = [];
  if (q) {
    const like = escapeLike(q);
    where.push(`(c.name LIKE CONCAT('%', ?, '%') OR EXISTS (SELECT 1 FROM client_contacts x WHERE x.client_id = c.id
                 AND (x.name LIKE CONCAT('%', ?, '%') OR x.email LIKE CONCAT('%', ?, '%'))))`);
    params.push(like, like, like);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

const CLIENT_COLUMNS = `c.id, c.name, c.notes, c.created_at,
       (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id AND p.deleted_at IS NULL) AS project_count,
       (SELECT COUNT(*) FROM projects p JOIN ref_project_status s ON s.id = p.status_id
         WHERE p.client_id = c.id AND p.deleted_at IS NULL AND s.category = 'active') AS active_count,
       mc.name AS contact_name, mc.role AS contact_role`;
// the main contact: the first by its order, then by when it was added
const MAIN_CONTACT = `LEFT JOIN client_contacts mc ON mc.id = (
         SELECT x.id FROM client_contacts x WHERE x.client_id = c.id ORDER BY x.sort_order, x.id LIMIT 1)`;

/** Clients by name: paged when `paging` is given, else every row (the export). */
async function listClients(filters, paging = null) {
  const { sql, params } = clientWhere(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total FROM clients c ${sql}`, params);
  const items = await db.query(
    `SELECT ${CLIENT_COLUMNS} FROM clients c ${MAIN_CONTACT} ${sql} ORDER BY c.name${paging ? ' LIMIT ? OFFSET ?' : ''}`,
    paging ? [...params, paging.pageSize, (paging.page - 1) * paging.pageSize] : params
  );
  return { items, total: Number(count.total) || 0 };
}

async function findClient(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT ${CLIENT_COLUMNS} FROM clients c ${MAIN_CONTACT} WHERE c.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  return rows[0] || null;
}

async function findClientByName(name, conn = null) {
  const rows = await db.query('SELECT id FROM clients WHERE name = ? LIMIT 1', [name], conn);
  return rows[0] || null;
}

/** Every client, for the dropdowns. */
async function allClients(conn = null) {
  return db.query('SELECT id, name FROM clients ORDER BY name', [], conn);
}

async function insertClient(f, by, conn) {
  const res = await db.query('INSERT INTO clients (name, notes, created_by, updated_by) VALUES (?, ?, ?, ?)', [f.name, f.notes, by, by], conn);
  return res.insertId;
}

async function updateClient(id, f, by, conn) {
  await db.query('UPDATE clients SET name = ?, notes = ?, updated_by = ? WHERE id = ?', [f.name, f.notes, by, id], conn);
}

async function deleteClient(id, conn) {
  await db.query('DELETE FROM clients WHERE id = ?', [id], conn);
}

/** Every project that names the client, deleted ones too (the foreign key counts them all). */
async function countClientProjectsAll(clientId, conn = null) {
  const [r] = await db.query('SELECT COUNT(*) AS n FROM projects WHERE client_id = ?', [clientId], conn);
  return Number(r.n) || 0;
}

/** The client's projects (not deleted), for its dialog. */
async function clientProjects(clientId, conn = null) {
  return db.query(
    `SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at, s.name AS status_name, s.color AS status_color,
            s.category AS status_category
       FROM projects p JOIN ref_project_status s ON s.id = p.status_id
      WHERE p.client_id = ? AND p.deleted_at IS NULL
      ORDER BY p.name`,
    [clientId],
    conn
  );
}

async function listContacts(clientId, conn = null) {
  return db.query(
    'SELECT id, client_id, name, role, email, phone, sort_order FROM client_contacts WHERE client_id = ? ORDER BY sort_order, id',
    [clientId],
    conn
  );
}

async function findContact(clientId, id, conn = null) {
  const rows = await db.query(
    'SELECT id, client_id, name, role, email, phone, sort_order FROM client_contacts WHERE client_id = ? AND id = ? LIMIT 1',
    [clientId, id],
    conn
  );
  return rows[0] || null;
}

async function insertContact(clientId, f, by, conn) {
  const [r] = await db.query('SELECT COALESCE(MAX(sort_order), 0) + 10 AS next FROM client_contacts WHERE client_id = ?', [clientId], conn);
  const res = await db.query(
    `INSERT INTO client_contacts (client_id, name, role, email, phone, sort_order, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [clientId, f.name, f.role, f.email, f.phone, Number(r.next) || 10, by, by],
    conn
  );
  return res.insertId;
}

async function updateContact(id, f, by, conn) {
  await db.query('UPDATE client_contacts SET name = ?, role = ?, email = ?, phone = ?, updated_by = ? WHERE id = ?',
    [f.name, f.role, f.email, f.phone, by, id], conn);
}

async function deleteContact(id, conn) {
  await db.query('DELETE FROM client_contacts WHERE id = ?', [id], conn);
}

// ---------------------------------------------------------------------------------------------------- projects

// a project row with its lookups' names (and the status's category, which the code reads)
const PROJECT_COLUMNS = `p.id, p.name, p.client_id, c.name AS client_name, p.project_type_id, t.name AS type_name,
       p.engagement_type_id, e.name AS engagement_name, p.status_id, s.name AS status_name, s.code AS status_code,
       s.color AS status_color, s.category AS status_category, p.description, p.start_date, p.end_date, p.completed_at,
       DATE_FORMAT(p.completed_at, '%Y-%m-%d') AS completed_on, p.task_prefix, p.task_counter, p.logo_file,
       p.logo_updated_at, p.created_at, p.updated_at`;
const PROJECT_FROM = `FROM projects p
       JOIN ref_project_status s ON s.id = p.status_id
       LEFT JOIN clients c ON c.id = p.client_id
       LEFT JOIN ref_project_type t ON t.id = p.project_type_id
       LEFT JOIN ref_engagement_type e ON e.id = p.engagement_type_id`;

// WP12: `category` keeps one status category; `deployedSince` the projects with a deployment since that moment
function projectWhere({ q, statusId, clientId, typeId, leadId, category, deployedSince }) {
  const where = ['p.deleted_at IS NULL'];
  const params = [];
  if (q) {
    const like = escapeLike(q);
    where.push(`(p.name LIKE CONCAT('%', ?, '%') OR p.task_prefix LIKE CONCAT('%', ?, '%') OR c.name LIKE CONCAT('%', ?, '%'))`);
    params.push(like, like, like);
  }
  // Legacy stubs are left out unless the status filter asks for a status (Legacy included)
  if (statusId) { where.push('p.status_id = ?'); params.push(statusId); } else where.push("s.category <> 'legacy'");
  if (clientId) { where.push('p.client_id = ?'); params.push(clientId); }
  if (typeId) { where.push('p.project_type_id = ?'); params.push(typeId); }
  if (leadId) {
    where.push("EXISTS (SELECT 1 FROM project_members lm WHERE lm.project_id = p.id AND lm.user_id = ? AND lm.role = 'lead')");
    params.push(leadId);
  }
  if (category) { where.push('s.category = ?'); params.push(category); }
  if (deployedSince) {
    where.push(`EXISTS (SELECT 1 FROM deployments dp JOIN environments de ON de.id = dp.environment_id
                 WHERE de.project_id = p.id AND dp.deployed_at >= ?)`);
    params.push(deployedSince);
  }
  return { sql: `WHERE ${where.join(' AND ')}`, params };
}

async function countProjects(filters) {
  const { sql, params } = projectWhere(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total ${PROJECT_FROM} ${sql}`, params);
  return Number(count.total) || 0;
}

/** Projects by name: paged when `paging` is given, else every row (the export). */
async function listProjects(filters, paging = null) {
  const { sql, params } = projectWhere(filters);
  const total = await countProjects(filters);
  const items = await db.query(
    `SELECT ${PROJECT_COLUMNS} ${PROJECT_FROM} ${sql} ORDER BY p.name, p.id${paging ? ' LIMIT ? OFFSET ?' : ''}`,
    paging ? [...params, paging.pageSize, (paging.page - 1) * paging.pageSize] : params
  );
  return { items, total };
}

function worksDoneWhere({ q, year, clientId, typeId }) {
  const where = ['p.deleted_at IS NULL', "s.category = 'completed'"];
  const params = [];
  if (q) {
    const like = escapeLike(q);
    where.push(`(p.name LIKE CONCAT('%', ?, '%') OR c.name LIKE CONCAT('%', ?, '%') OR p.description LIKE CONCAT('%', ?, '%'))`);
    params.push(like, like, like);
  }
  if (year) { where.push('YEAR(p.completed_at) = ?'); params.push(year); }
  if (clientId) { where.push('p.client_id = ?'); params.push(clientId); }
  if (typeId) { where.push('p.project_type_id = ?'); params.push(typeId); }
  return { sql: `WHERE ${where.join(' AND ')}`, params };
}

/** Works Done: completed projects, newest completion first. Paged when `paging` is given, else every row. */
async function worksDone(filters, paging = null) {
  const { sql, params } = worksDoneWhere(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total ${PROJECT_FROM} ${sql}`, params);
  const limit = paging ? ' LIMIT ? OFFSET ?' : '';
  const items = await db.query(
    `SELECT ${PROJECT_COLUMNS} ${PROJECT_FROM} ${sql} ORDER BY p.completed_at DESC, p.id DESC${limit}`,
    paging ? [...params, paging.pageSize, (paging.page - 1) * paging.pageSize] : params
  );
  return { items, total: Number(count.total) || 0 };
}

async function worksDoneYears() {
  const rows = await db.query(
    `SELECT DISTINCT YEAR(p.completed_at) AS y FROM projects p JOIN ref_project_status s ON s.id = p.status_id
      WHERE p.deleted_at IS NULL AND s.category = 'completed' AND p.completed_at IS NOT NULL ORDER BY y DESC`
  );
  return rows.map((r) => Number(r.y));
}

async function findProject(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT ${PROJECT_COLUMNS} ${PROJECT_FROM} WHERE p.id = ? AND p.deleted_at IS NULL LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  return rows[0] || null;
}

async function findByPrefix(prefix, conn = null) {
  const rows = await db.query('SELECT id, name FROM projects WHERE task_prefix = ? LIMIT 1', [prefix], conn);
  return rows[0] || null;
}

async function insertProject(f, by, conn) {
  const res = await db.query(
    `INSERT INTO projects (name, client_id, project_type_id, engagement_type_id, status_id, description, start_date,
                           end_date, completed_at, task_prefix, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, IF(?, NOW(), NULL), ?, ?, ?)`,
    [f.name, f.clientId, f.typeId, f.engagementId, f.statusId, f.description, f.startDate, f.endDate, f.completed ? 1 : 0,
      f.taskPrefix, by, by],
    conn
  );
  return res.insertId;
}

/** `completion`: 'set' (now), 'clear' or 'keep'. */
async function updateProject(id, f, completion, by, conn) {
  await db.query(
    `UPDATE projects SET name = ?, client_id = ?, project_type_id = ?, engagement_type_id = ?, status_id = ?,
            description = ?, start_date = ?, end_date = ?, task_prefix = ?,
            completed_at = CASE ? WHEN 'set' THEN NOW() WHEN 'clear' THEN NULL ELSE completed_at END,
            updated_by = ?
      WHERE id = ?`,
    [f.name, f.clientId, f.typeId, f.engagementId, f.statusId, f.description, f.startDate, f.endDate, f.taskPrefix,
      completion, by, id],
    conn
  );
}

async function softDelete(id, by, conn) {
  await db.query('UPDATE projects SET deleted_at = NOW(), deleted_by = ?, updated_by = ? WHERE id = ?', [by, by, id], conn);
}

/** Sets (a file name) or clears (null) the project's logo; the version moves on either way. */
async function setLogo(id, logoFile, by, conn) {
  await db.query(
    'UPDATE projects SET logo_file = ?, logo_updated_at = IF(? IS NULL, NULL, NOW(3)), updated_by = ? WHERE id = ?',
    [logoFile, logoFile, by, id],
    conn
  );
}

/** The logo's columns of a project that is not deleted. */
async function findLogo(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT id, name, task_prefix, logo_file, logo_updated_at FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  return rows[0] || null;
}

/** The tab counts of a project. */
async function counts(id, conn = null) {
  const [r] = await db.query(
    `SELECT (SELECT COUNT(*) FROM project_members WHERE project_id = ?) AS members,
            (SELECT COUNT(*) FROM project_repos WHERE project_id = ?) AS repos,
            (SELECT COUNT(*) FROM project_stack WHERE project_id = ?) AS stack,
            (SELECT COUNT(*) FROM project_links l
               JOIN projects a ON a.id = l.from_project_id AND a.deleted_at IS NULL
               JOIN projects b ON b.id = l.to_project_id AND b.deleted_at IS NULL
              WHERE l.from_project_id = ? OR l.to_project_id = ?) AS links`,
    [id, id, id, id, id],
    conn
  );
  return { members: Number(r.members), repos: Number(r.repos), stack: Number(r.stack), links: Number(r.links) };
}

/** Projects to link to: every project but this one, not deleted (Legacy stubs included). */
async function linkChoices(exceptId) {
  return db.query(
    `SELECT p.id, p.name, p.task_prefix, s.category FROM projects p JOIN ref_project_status s ON s.id = p.status_id
      WHERE p.deleted_at IS NULL AND p.id <> ? ORDER BY p.name`,
    [exceptId]
  );
}

// ---------------------------------------------------------------------------------------------------- lookups

async function findStatus(id, conn = null) {
  const rows = await db.query('SELECT id, code, name, color, category, is_active FROM ref_project_status WHERE id = ? LIMIT 1', [id], conn);
  return rows[0] || null;
}

/** The system status of a category (Legacy for a stub, the active one a reopened project takes). */
async function systemStatus(category, conn = null) {
  const rows = await db.query(
    'SELECT id, code, name, color, category FROM ref_project_status WHERE category = ? AND is_system = 1 ORDER BY sort_order, id LIMIT 1',
    [category],
    conn
  );
  return rows[0] || null;
}

async function findRef(table, id, conn = null) {
  const allowed = { type: 'ref_project_type', engagement: 'ref_engagement_type', repoProvider: 'ref_repo_provider' };
  const rows = await db.query(`SELECT id, name, is_active FROM ${allowed[table]} WHERE id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

async function techRows(ids, conn = null) {
  if (!ids.length) return [];
  return db.query('SELECT id, code, name, category, color, is_active FROM ref_tech_stack WHERE id IN (?)', [ids], conn);
}

async function findUser(id, conn = null) {
  const rows = await db.query(`SELECT ${PERSON_COLUMNS}, u.is_active FROM users u WHERE u.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

/** Active accounts, for the lead and member pickers. */
async function activeUsers() {
  return db.query(`SELECT ${PERSON_COLUMNS} FROM users u WHERE u.is_active = 1 ORDER BY u.full_name, u.username`);
}

// ---------------------------------------------------------------------------------------------------- members

const MEMBER_COLUMNS = `m.id AS member_id, m.project_id, m.role, m.created_at AS member_since, ${PERSON_COLUMNS},
       u.is_active, r.name AS account_role`;

async function listMembers(projectId, conn = null) {
  return db.query(
    `SELECT ${MEMBER_COLUMNS} FROM project_members m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = u.role_id
      WHERE m.project_id = ? ORDER BY m.role = 'lead' DESC, u.full_name, u.username`,
    [projectId],
    conn
  );
}

/** The leads of several projects (the list's Lead column), in name order. */
async function leadsOf(projectIds, conn = null) {
  if (!projectIds.length) return [];
  return db.query(
    `SELECT m.project_id, ${PERSON_COLUMNS} FROM project_members m JOIN users u ON u.id = m.user_id
      WHERE m.project_id IN (?) AND m.role = 'lead' ORDER BY u.full_name, u.username`,
    [projectIds],
    conn
  );
}

async function findMember(projectId, userId, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT ${MEMBER_COLUMNS} FROM project_members m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = u.role_id
      WHERE m.project_id = ? AND m.user_id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [projectId, userId],
    conn
  );
  return rows[0] || null;
}

/** 'lead', 'member' or null: the one place membership is read. */
async function roleOf(userId, projectId, conn = null) {
  const rows = await db.query(
    `SELECT m.role FROM project_members m JOIN projects p ON p.id = m.project_id AND p.deleted_at IS NULL
      WHERE m.project_id = ? AND m.user_id = ? LIMIT 1`,
    [projectId, userId],
    conn
  );
  return rows[0] ? rows[0].role : null;
}

async function insertMember(projectId, userId, role, by, conn) {
  const res = await db.query(
    'INSERT INTO project_members (project_id, user_id, role, created_by, updated_by) VALUES (?, ?, ?, ?, ?)',
    [projectId, userId, role, by, by],
    conn
  );
  return res.insertId;
}

async function updateMemberRole(projectId, userId, role, by, conn) {
  await db.query('UPDATE project_members SET role = ?, updated_by = ? WHERE project_id = ? AND user_id = ?', [role, by, projectId, userId], conn);
}

async function deleteMember(projectId, userId, conn) {
  await db.query('DELETE FROM project_members WHERE project_id = ? AND user_id = ?', [projectId, userId], conn);
}

/** The project's leads, locked for the rest of the transaction (the last lead is never removed). */
async function lockLeads(projectId, conn) {
  return db.query("SELECT user_id FROM project_members WHERE project_id = ? AND role = 'lead' FOR UPDATE", [projectId], conn);
}

// ---------------------------------------------------------------------------------------------------- repos

const REPO_COLUMNS = 'r.id, r.project_id, r.url, r.provider_id, rp.name AS provider, r.label, r.default_branch, r.is_primary, r.created_at';
const REPO_FROM = 'FROM project_repos r JOIN ref_repo_provider rp ON rp.id = r.provider_id';

async function listRepos(projectId, conn = null) {
  return db.query(`SELECT ${REPO_COLUMNS} ${REPO_FROM} WHERE r.project_id = ? ORDER BY r.is_primary DESC, r.label, r.id`, [projectId], conn);
}

async function findRepo(projectId, id, conn = null) {
  const rows = await db.query(`SELECT ${REPO_COLUMNS} ${REPO_FROM} WHERE r.project_id = ? AND r.id = ? LIMIT 1`, [projectId, id], conn);
  return rows[0] || null;
}

async function insertRepo(projectId, f, by, conn) {
  const res = await db.query(
    `INSERT INTO project_repos (project_id, url, provider_id, label, default_branch, is_primary, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [projectId, f.url, f.providerId, f.label, f.defaultBranch, f.isPrimary ? 1 : 0, by, by],
    conn
  );
  return res.insertId;
}

async function updateRepo(id, f, by, conn) {
  await db.query(
    'UPDATE project_repos SET url = ?, provider_id = ?, label = ?, default_branch = ?, is_primary = ?, updated_by = ? WHERE id = ?',
    [f.url, f.providerId, f.label, f.defaultBranch, f.isPrimary ? 1 : 0, by, id],
    conn
  );
}

/** Every other repo of the project stops being the primary one. */
async function clearPrimary(projectId, exceptId, by, conn) {
  await db.query('UPDATE project_repos SET is_primary = 0, updated_by = ? WHERE project_id = ? AND id <> ? AND is_primary = 1',
    [by, projectId, exceptId || 0], conn);
}

async function deleteRepo(id, conn) {
  await db.query('DELETE FROM project_repos WHERE id = ?', [id], conn);
}

// ---------------------------------------------------------------------------------------------------- stack

async function listStack(projectId, conn = null) {
  return db.query(
    `SELECT t.id, t.code, t.name, t.category, t.color, t.is_active FROM project_stack ps JOIN ref_tech_stack t ON t.id = ps.tech_stack_id
      WHERE ps.project_id = ? ORDER BY t.sort_order, t.name`,
    [projectId],
    conn
  );
}

async function replaceStack(projectId, ids, by, conn) {
  if (ids.length) {
    await db.query('DELETE FROM project_stack WHERE project_id = ? AND tech_stack_id NOT IN (?)', [projectId, ids], conn);
    await db.query(
      'INSERT IGNORE INTO project_stack (project_id, tech_stack_id, created_by, updated_by) VALUES ?',
      [ids.map((id) => [projectId, id, by, by])],
      conn
    );
  } else {
    await db.query('DELETE FROM project_stack WHERE project_id = ?', [projectId], conn);
  }
}

// ---------------------------------------------------------------------------------------------------- links

const LINK_COLUMNS = `l.id, l.from_project_id, l.to_project_id, l.link_type, l.notes, l.created_at,
       o.id AS other_id, o.name AS other_name, o.task_prefix AS other_task_prefix, o.logo_file AS other_logo_file,
       o.logo_updated_at AS other_logo_updated_at, os.name AS other_status_name, os.color AS other_status_color,
       os.category AS other_status_category`;

/** The project's links, both ways: `other_*` is the project at the far end. */
async function listLinks(projectId, conn = null) {
  return db.query(
    `SELECT ${LINK_COLUMNS}
       FROM project_links l
       JOIN projects o ON o.id = IF(l.from_project_id = ?, l.to_project_id, l.from_project_id) AND o.deleted_at IS NULL
       JOIN ref_project_status os ON os.id = o.status_id
      WHERE l.from_project_id = ? OR l.to_project_id = ?
      ORDER BY l.created_at, l.id`,
    [projectId, projectId, projectId],
    conn
  );
}

async function findLink(id, conn = null) {
  const rows = await db.query('SELECT id, from_project_id, to_project_id, link_type, notes FROM project_links WHERE id = ? LIMIT 1', [id], conn);
  return rows[0] || null;
}

async function findLinkBetween(fromId, toId, type, conn = null) {
  const rows = await db.query(
    'SELECT id FROM project_links WHERE from_project_id = ? AND to_project_id = ? AND link_type = ? LIMIT 1',
    [fromId, toId, type],
    conn
  );
  return rows[0] || null;
}

async function insertLink(f, by, conn) {
  const res = await db.query(
    `INSERT INTO project_links (from_project_id, to_project_id, link_type, notes, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [f.fromId, f.toId, f.type, f.notes, by, by],
    conn
  );
  return res.insertId;
}

async function deleteLink(id, conn) {
  await db.query('DELETE FROM project_links WHERE id = ?', [id], conn);
}

/** Project names by id (for the audit trail's readable rows). */
async function namesOf(ids, conn = null) {
  if (!ids.length) return new Map();
  const rows = await db.query('SELECT id, name FROM projects WHERE id IN (?)', [ids], conn);
  return new Map(rows.map((r) => [Number(r.id), r.name]));
}

// ---------------------------------------------------------------------------------------------------- activity

// The audit rows of a project and its child rows (CONVENTIONS.md: the Activity tab). Record ids, as the service writes
// them: projects '<id>'; members, repos and the stack '<id>/<child>'; links '<from>><to>'; WP4's environments
// '<id>/<envId>' and deployments '<id>/<envId>/<deploymentId>'. Vault, sign-in and role rows are never in these
// tables, so they never show here.
function activityWhere(projectId) {
  const id = String(projectId);
  return {
    sql: `WHERE (a.table_name = 'projects' AND a.record_id = ?)
             OR (a.table_name IN ('project_members', 'project_repos', 'project_stack', 'environments', 'deployments') AND a.record_id LIKE CONCAT(?, '/%'))
             OR (a.table_name = 'project_links' AND (a.record_id LIKE CONCAT(?, '>%') OR a.record_id LIKE CONCAT('%>', ?)))`,
    params: [id, id, id, id],
  };
}

async function activity(projectId, { page, pageSize }) {
  const { sql, params } = activityWhere(projectId);
  const [count] = await db.query(`SELECT COUNT(*) AS total FROM audit_trail a ${sql}`, params);
  const items = await db.query(
    `SELECT a.id, a.created_at, a.user_id, a.username, a.action, a.table_name, a.record_id, a.changes,
            u.full_name AS user_full_name, u.photo_file AS user_photo_file, u.photo_updated_at AS user_photo_updated_at
       FROM audit_trail a LEFT JOIN users u ON u.id = a.user_id
       ${sql}
      ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize]
  );
  return { items, total: Number(count.total) || 0 };
}

module.exports = {
  listClients,
  findClient,
  findClientByName,
  allClients,
  insertClient,
  updateClient,
  deleteClient,
  countClientProjectsAll,
  clientProjects,
  listContacts,
  findContact,
  insertContact,
  updateContact,
  deleteContact,
  countProjects,
  listProjects,
  worksDone,
  worksDoneYears,
  findProject,
  findByPrefix,
  insertProject,
  updateProject,
  softDelete,
  setLogo,
  findLogo,
  counts,
  linkChoices,
  findStatus,
  systemStatus,
  findRef,
  techRows,
  findUser,
  activeUsers,
  listMembers,
  leadsOf,
  findMember,
  roleOf,
  insertMember,
  updateMemberRole,
  deleteMember,
  lockLeads,
  listRepos,
  findRepo,
  insertRepo,
  updateRepo,
  clearPrimary,
  deleteRepo,
  listStack,
  replaceStack,
  listLinks,
  findLink,
  findLinkBetween,
  insertLink,
  deleteLink,
  namesOf,
  activity,
};
