'use strict';

/*
 * All SQL of the hosting module (WP4): servers, environments, the deployment history, domains and their environments,
 * the renewals and the reminders already sent. Parameterised with `?` only; a sort or a column name never comes from
 * a request. An environment of a soft-deleted project is left out of every list and lookup here.
 *
 * Deployments are append-only: there is an insert and nothing that updates or deletes one.
 */
const db = require('../../db');

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);
const page = ({ page: n, pageSize }) => [pageSize, (n - 1) * pageSize];

// a project as projectDto reads it, under the prefix project_
const PROJECT_AS = `p.id AS project_id, p.name AS project_name, p.task_prefix AS project_task_prefix,
       p.logo_file AS project_logo_file, p.logo_updated_at AS project_logo_updated_at`;
// a person as personDto reads it, under the prefix by_
const PERSON_AS = `u.id AS by_id, u.username AS by_username, u.full_name AS by_full_name, u.photo_file AS by_photo_file,
       u.photo_updated_at AS by_photo_updated_at`;

// ---------------------------------------------------------------------------------------------------- servers

const SERVER_COLUMNS = `s.id, s.name, s.provider_id, sp.name AS provider, s.address, s.os, s.renewal_date, s.notes, s.created_at, s.updated_at,
       (SELECT COUNT(*) FROM environments e JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
         WHERE e.server_id = s.id AND e.lifecycle = 'active') AS active_count,
       (SELECT GROUP_CONCAT(DISTINCT p.name ORDER BY p.name SEPARATOR '\n') FROM environments e
          JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
         WHERE e.server_id = s.id AND e.lifecycle = 'active') AS project_names`;
const SERVER_FROM = 'FROM servers s JOIN ref_server_provider sp ON sp.id = s.provider_id';

// `dueBy` (WP12): the servers whose renewal date is on or before that day, expired ones included
function serverWhere({ q, dueBy }) {
  const where = [];
  const params = [];
  if (q) {
    const like = escapeLike(q);
    where.push(`(s.name LIKE CONCAT('%', ?, '%') OR sp.name LIKE CONCAT('%', ?, '%') OR s.address LIKE CONCAT('%', ?, '%')
                 OR s.os LIKE CONCAT('%', ?, '%'))`);
    params.push(like, like, like, like);
  }
  if (dueBy) { where.push('s.renewal_date <= ?'); params.push(dueBy); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

/** Servers by name: paged when `paging` is given, else every row (the export). */
async function listServers(filters, paging = null) {
  const { sql, params } = serverWhere(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total ${SERVER_FROM} ${sql}`, params);
  const items = await db.query(`SELECT ${SERVER_COLUMNS} ${SERVER_FROM} ${sql} ORDER BY s.name, s.id${paging ? ' LIMIT ? OFFSET ?' : ''}`, paging ? [...params, ...page(paging)] : params);
  return { items, total: Number(count.total) || 0 };
}

async function findServer(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(`SELECT ${SERVER_COLUMNS} ${SERVER_FROM} WHERE s.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id], conn);
  return rows[0] || null;
}

async function findServerByName(name, conn = null) {
  const rows = await db.query('SELECT id, name FROM servers WHERE name = ? LIMIT 1', [name], conn);
  return rows[0] || null;
}

/** Every server, for the environment dialog. */
async function allServers(conn = null) {
  return db.query('SELECT id, name, address FROM servers ORDER BY name', [], conn);
}

/** A server's provider or a domain's registrar (`list`: 'provider' or 'registrar'), active or not, or null. */
async function findSupplier(list, id, conn = null) {
  const table = { provider: 'ref_server_provider', registrar: 'ref_registrar' }[list];
  const rows = await db.query(`SELECT id, code, name, is_active FROM ${table} WHERE id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

async function insertServer(f, by, conn) {
  const res = await db.query(
    `INSERT INTO servers (name, provider_id, address, os, renewal_date, notes, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [f.name, f.providerId, f.address, f.os, f.renewalDate, f.notes, by, by],
    conn
  );
  return res.insertId;
}

async function updateServer(id, f, by, conn) {
  await db.query(
    'UPDATE servers SET name = ?, provider_id = ?, address = ?, os = ?, renewal_date = ?, notes = ?, updated_by = ? WHERE id = ?',
    [f.name, f.providerId, f.address, f.os, f.renewalDate, f.notes, by, id],
    conn
  );
}

async function deleteServer(id, conn) {
  await db.query('DELETE FROM servers WHERE id = ?', [id], conn);
}

/** How many environments name the server: { active, total } (a deleted project's environments count too). */
async function serverUse(id, conn = null) {
  const [r] = await db.query(
    "SELECT COUNT(*) AS total, COALESCE(SUM(lifecycle = 'active'), 0) AS active FROM environments WHERE server_id = ?",
    [id],
    conn
  );
  return { total: Number(r.total) || 0, active: Number(r.active) || 0 };
}

// ---------------------------------------------------------------------------------------------------- environments

/** The project an environment belongs to (not deleted), with its status's category. */
async function findProject(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT p.id, p.name, s.category AS status_category FROM projects p JOIN ref_project_status s ON s.id = p.status_id
      WHERE p.id = ? AND p.deleted_at IS NULL LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  return rows[0] || null;
}

const ENV_COLUMNS = `e.id, e.project_id, e.environment_type_id, e.url, e.server_id, e.lifecycle, e.notes, e.created_at,
       t.code AS type_code, t.name AS type_name, t.color AS type_color, t.is_production, t.sort_order AS type_order,
       sv.name AS server_name, sv.address AS server_address, ${PROJECT_AS}`;
const ENV_FROM = `FROM environments e
       JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
       JOIN ref_environment_type t ON t.id = e.environment_type_id
       JOIN servers sv ON sv.id = e.server_id`;
// active first, then by type (Live before Staging), then oldest first
const ENV_ORDER = "ORDER BY e.lifecycle = 'decommissioned', t.sort_order, t.name, e.id";

/** A project's environments, paged (or every one when `paging` is null). */
async function listEnvironments(projectId, paging = null, conn = null) {
  const [count] = await db.query(`SELECT COUNT(*) AS total ${ENV_FROM} WHERE e.project_id = ?`, [projectId], conn);
  const limit = paging ? ' LIMIT ? OFFSET ?' : '';
  const items = await db.query(
    `SELECT ${ENV_COLUMNS} ${ENV_FROM} WHERE e.project_id = ? ${ENV_ORDER}${limit}`,
    paging ? [projectId, ...page(paging)] : [projectId],
    conn
  );
  return { items, total: Number(count.total) || 0 };
}

async function findEnvironment(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(`SELECT ${ENV_COLUMNS} ${ENV_FROM} WHERE e.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id], conn);
  return rows[0] || null;
}

/** Every environment on a server (decommissioned ones too), with its project. */
async function serverEnvironments(serverId, conn = null) {
  return db.query(`SELECT ${ENV_COLUMNS} ${ENV_FROM} WHERE e.server_id = ? ORDER BY e.lifecycle = 'decommissioned', p.name, t.sort_order, e.id`, [serverId], conn);
}

/** Every environment of a project that is not deleted, for linking a domain: the project and the type. */
async function environmentChoices(conn = null) {
  return db.query(`SELECT ${ENV_COLUMNS} ${ENV_FROM} ORDER BY p.name, e.lifecycle = 'decommissioned', t.sort_order, e.id`, [], conn);
}

async function findType(id, conn = null) {
  const rows = await db.query('SELECT id, code, name, color, is_production, is_active FROM ref_environment_type WHERE id = ? LIMIT 1', [id], conn);
  return rows[0] || null;
}

async function insertEnvironment(projectId, f, by, conn) {
  const res = await db.query(
    `INSERT INTO environments (project_id, environment_type_id, url, server_id, lifecycle, notes, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [projectId, f.typeId, f.url, f.serverId, f.lifecycle, f.notes, by, by],
    conn
  );
  return res.insertId;
}

async function updateEnvironment(id, f, by, conn) {
  await db.query(
    'UPDATE environments SET environment_type_id = ?, url = ?, server_id = ?, lifecycle = ?, notes = ?, updated_by = ? WHERE id = ?',
    [f.typeId, f.url, f.serverId, f.lifecycle, f.notes, by, id],
    conn
  );
}

// ---------------------------------------------------------------------------------------------------- deployments

const DEPLOY_COLUMNS = `d.id, d.environment_id, d.version, d.deployed_at, d.notes, d.deployment_status_id,
       ds.code AS status_code, ds.name AS status_name, ds.color AS status_color, ${PERSON_AS}`;
const DEPLOY_FROM = `FROM deployments d
       JOIN ref_deployment_status ds ON ds.id = d.deployment_status_id
       JOIN users u ON u.id = d.deployed_by`;

/** The newest deployment of each environment named (the last deployment is read, never stored). */
async function lastDeployments(envIds, conn = null) {
  if (!envIds.length) return [];
  return db.query(
    `SELECT ${DEPLOY_COLUMNS} ${DEPLOY_FROM}
      WHERE d.id IN (SELECT MAX(x.id) FROM deployments x
                      JOIN (SELECT environment_id, MAX(deployed_at) AS at FROM deployments WHERE environment_id IN (?) GROUP BY environment_id) m
                        ON m.environment_id = x.environment_id AND m.at = x.deployed_at
                     GROUP BY x.environment_id)`,
    [envIds],
    conn
  );
}

/** An environment's history, newest first, 10 a page. */
async function listDeployments(envId, paging, conn = null) {
  const [count] = await db.query('SELECT COUNT(*) AS total FROM deployments WHERE environment_id = ?', [envId], conn);
  const items = await db.query(
    `SELECT ${DEPLOY_COLUMNS} ${DEPLOY_FROM} WHERE d.environment_id = ? ORDER BY d.deployed_at DESC, d.id DESC LIMIT ? OFFSET ?`,
    [envId, ...page(paging)],
    conn
  );
  return { items, total: Number(count.total) || 0 };
}

// WP12: the dashboard's deployments, whatever their status, of projects that are not deleted
const RECENT_FROM = `${DEPLOY_FROM} JOIN environments e ON e.id = d.environment_id
       JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
       JOIN ref_environment_type t ON t.id = e.environment_type_id`;

async function countDeploymentsSince(since) {
  const [r] = await db.query(`SELECT COUNT(*) AS total ${RECENT_FROM} WHERE d.deployed_at >= ?`, [since]);
  return Number(r.total) || 0;
}

/** The newest deployments of every project, each with its project and environment type. */
async function recentDeployments(limit) {
  return db.query(`SELECT ${DEPLOY_COLUMNS}, t.name AS type_name, ${PROJECT_AS} ${RECENT_FROM} ORDER BY d.deployed_at DESC, d.id DESC LIMIT ?`, [limit]);
}

async function findDeployment(id, conn = null) {
  const rows = await db.query(`SELECT ${DEPLOY_COLUMNS} ${DEPLOY_FROM} WHERE d.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

async function findDeploymentStatus(id, conn = null) {
  const rows = await db.query('SELECT id, code, name, color, is_active FROM ref_deployment_status WHERE id = ? LIMIT 1', [id], conn);
  return rows[0] || null;
}

async function insertDeployment(envId, f, by, conn) {
  const res = await db.query(
    `INSERT INTO deployments (environment_id, version, deployed_at, deployed_by, deployment_status_id, notes, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [envId, f.version, f.deployedAt, by, f.statusId, f.notes, by, by],
    conn
  );
  return res.insertId;
}

// ---------------------------------------------------------------------------------------------------- domains

const DOMAIN_COLUMNS = `d.id, d.name, d.registrar_id, rg.name AS registrar, d.expiry_date, d.auto_renew, d.ssl_expiry_date, d.created_at, d.updated_at,
       (SELECT COUNT(*) FROM domain_environments de JOIN environments e ON e.id = de.environment_id
          JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
         WHERE de.domain_id = d.id) AS env_count`;
const DOMAIN_FROM = 'FROM domains d JOIN ref_registrar rg ON rg.id = d.registrar_id';

// `due`: '7' or '30' (the domain or its hand-renewed SSL due from today to that many days ahead) or 'past' (expired)
// `dueBy` (WP12): the domain or its hand-renewed SSL due on or before that day, expired ones included
function domainWhere({ q, due, dueBy }, today) {
  const where = [];
  const params = [];
  if (q) {
    where.push("(d.name LIKE CONCAT('%', ?, '%') OR rg.name LIKE CONCAT('%', ?, '%'))");
    params.push(escapeLike(q), escapeLike(q));
  }
  if (due === '7' || due === '30') {
    where.push(`((d.expiry_date BETWEEN ? AND DATE_ADD(?, INTERVAL ? DAY))
                 OR (d.ssl_expiry_date BETWEEN ? AND DATE_ADD(?, INTERVAL ? DAY)))`);
    params.push(today, today, Number(due), today, today, Number(due));
  } else if (due === 'past') {
    where.push('(d.expiry_date < ? OR d.ssl_expiry_date < ?)');
    params.push(today, today);
  }
  if (dueBy) { where.push('(d.expiry_date <= ? OR d.ssl_expiry_date <= ?)'); params.push(dueBy, dueBy); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

/** Domains, soonest first: paged when `paging` is given, else every row (the export). */
async function listDomains(filters, paging, today) {
  const { sql, params } = domainWhere(filters, today);
  const [count] = await db.query(`SELECT COUNT(*) AS total ${DOMAIN_FROM} ${sql}`, params);
  const items = await db.query(`SELECT ${DOMAIN_COLUMNS} ${DOMAIN_FROM} ${sql} ORDER BY d.expiry_date, d.name${paging ? ' LIMIT ? OFFSET ?' : ''}`, paging ? [...params, ...page(paging)] : params);
  return { items, total: Number(count.total) || 0 };
}

async function findDomain(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(`SELECT ${DOMAIN_COLUMNS} ${DOMAIN_FROM} WHERE d.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id], conn);
  return rows[0] || null;
}

async function findDomainByName(name, conn = null) {
  const rows = await db.query('SELECT id, name FROM domains WHERE name = ? LIMIT 1', [name], conn);
  return rows[0] || null;
}

/** The environments a domain serves (of projects that are not deleted). */
async function domainEnvironments(domainId, conn = null) {
  return db.query(
    `SELECT ${ENV_COLUMNS} ${ENV_FROM} JOIN domain_environments de ON de.environment_id = e.id
      WHERE de.domain_id = ? ORDER BY p.name, t.sort_order, e.id`,
    [domainId],
    conn
  );
}

/** The environments each of some domains serves, as [{ domain_id, project_name, type_name }] (the export). */
async function environmentsOfDomains(domainIds) {
  if (!domainIds.length) return [];
  return db.query(
    `SELECT de.domain_id, p.name AS project_name, t.name AS type_name ${ENV_FROM} JOIN domain_environments de ON de.environment_id = e.id
      WHERE de.domain_id IN (?) ORDER BY p.name, t.sort_order, e.id`,
    [domainIds]
  );
}

/** The domains that serve any environment on a server. */
async function serverDomains(serverId, conn = null) {
  return db.query(
    `SELECT DISTINCT d.id, d.name, rg.name AS registrar, d.expiry_date, d.auto_renew, d.ssl_expiry_date ${DOMAIN_FROM}
       JOIN domain_environments de ON de.domain_id = d.id
       JOIN environments e ON e.id = de.environment_id
       JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
      WHERE e.server_id = ? ORDER BY d.name`,
    [serverId],
    conn
  );
}

async function insertDomain(f, by, conn) {
  const res = await db.query(
    `INSERT INTO domains (name, registrar_id, expiry_date, auto_renew, ssl_expiry_date, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [f.name, f.registrarId, f.expiryDate, f.autoRenew ? 1 : 0, f.sslExpiryDate, by, by],
    conn
  );
  return res.insertId;
}

async function updateDomain(id, f, by, conn) {
  await db.query(
    'UPDATE domains SET name = ?, registrar_id = ?, expiry_date = ?, auto_renew = ?, ssl_expiry_date = ?, updated_by = ? WHERE id = ?',
    [f.name, f.registrarId, f.expiryDate, f.autoRenew ? 1 : 0, f.sslExpiryDate, by, id],
    conn
  );
}

/** Deletes a domain; its environment links and reminders go with it (ON DELETE CASCADE). */
async function deleteDomain(id, conn) {
  await db.query('DELETE FROM domains WHERE id = ?', [id], conn);
}

async function setDomainExpiry(id, expiryDate, by, conn) {
  await db.query('UPDATE domains SET expiry_date = ?, updated_by = ? WHERE id = ?', [expiryDate, by, id], conn);
}

/** The environments named, of projects that are not deleted (ids only). */
async function existingEnvironments(ids, conn = null) {
  if (!ids.length) return [];
  const rows = await db.query(
    'SELECT e.id FROM environments e JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL WHERE e.id IN (?)',
    [ids],
    conn
  );
  return rows.map((r) => Number(r.id));
}

async function replaceDomainEnvironments(domainId, envIds, by, conn) {
  await db.query('DELETE FROM domain_environments WHERE domain_id = ?', [domainId], conn);
  for (const envId of envIds) {
    await db.query(
      'INSERT INTO domain_environments (domain_id, environment_id, created_by, updated_by) VALUES (?, ?, ?, ?)',
      [domainId, envId, by, by],
      conn
    );
  }
}

// ---------------------------------------------------------------------------------------------------- renewals

/**
 * Everything that renews on or before `upTo` (expired ones included): domains, hand-renewed SSL and servers, with
 * how many active environments use each. Soonest first.
 */
async function renewals(upTo, conn = null) {
  return db.query(
    `SELECT * FROM (
       SELECT 'domain' AS kind, d.id, d.name, rg.name AS who, d.expiry_date AS due_date, d.auto_renew,
              (SELECT COUNT(*) FROM domain_environments de JOIN environments e ON e.id = de.environment_id AND e.lifecycle = 'active'
                 JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL WHERE de.domain_id = d.id) AS used
         ${DOMAIN_FROM} WHERE d.expiry_date <= ?
       UNION ALL
       SELECT 'ssl', d.id, d.name, rg.name, d.ssl_expiry_date, NULL,
              (SELECT COUNT(*) FROM domain_environments de JOIN environments e ON e.id = de.environment_id AND e.lifecycle = 'active'
                 JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL WHERE de.domain_id = d.id)
         ${DOMAIN_FROM} WHERE d.ssl_expiry_date IS NOT NULL AND d.ssl_expiry_date <= ?
       UNION ALL
       SELECT 'server', s.id, s.name, sp.name, s.renewal_date, NULL,
              (SELECT COUNT(*) FROM environments e JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
                WHERE e.server_id = s.id AND e.lifecycle = 'active')
         ${SERVER_FROM} WHERE s.renewal_date IS NOT NULL AND s.renewal_date <= ?
     ) r ORDER BY r.due_date, r.kind, r.name`,
    [upTo, upTo, upTo],
    conn
  );
}

/** How many renewals are due on or before `upTo` (for the printout's line limit). */
async function countRenewals(upTo, conn = null) {
  const [r] = await db.query(
    `SELECT (SELECT COUNT(*) FROM domains WHERE expiry_date <= ?)
          + (SELECT COUNT(*) FROM domains WHERE ssl_expiry_date IS NOT NULL AND ssl_expiry_date <= ?)
          + (SELECT COUNT(*) FROM servers WHERE renewal_date IS NOT NULL AND renewal_date <= ?) AS total`,
    [upTo, upTo, upTo],
    conn
  );
  return Number(r.total) || 0;
}

/**
 * The projects an item serves (names) and their leads who can be e-mailed: a domain's (or its SSL's) through the
 * environments it serves, a server's through its active environments. Active leads with an e-mail address only.
 */
async function itemProjects(kind, id, conn = null) {
  const sql = kind === 'server'
    ? `SELECT DISTINCT p.id, p.name FROM environments e JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
        WHERE e.server_id = ? AND e.lifecycle = 'active' ORDER BY p.name`
    : `SELECT DISTINCT p.id, p.name FROM domain_environments de JOIN environments e ON e.id = de.environment_id AND e.lifecycle = 'active'
         JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
        WHERE de.domain_id = ? ORDER BY p.name`;
  return db.query(sql, [id], conn);
}

async function leadsOf(projectIds, conn = null) {
  if (!projectIds.length) return [];
  return db.query(
    `SELECT DISTINCT u.id, u.username, u.full_name, u.email FROM project_members m JOIN users u ON u.id = m.user_id
      WHERE m.project_id IN (?) AND m.role = 'lead' AND u.is_active = 1 AND u.email IS NOT NULL AND u.email <> ''`,
    [projectIds],
    conn
  );
}

/** The active administrators with an e-mail address. */
async function administrators(conn = null) {
  return db.query(
    `SELECT u.id, u.username, u.full_name, u.email FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.full_access = 1 AND u.is_active = 1 AND u.email IS NOT NULL AND u.email <> ''`,
    [],
    conn
  );
}

/** The reminders already sent for these items and due dates, as 'item_key|yyyy-mm-dd|threshold' strings. */
async function remindersSent(conn = null) {
  const rows = await db.query(
    "SELECT item_key, DATE_FORMAT(due_date, '%Y-%m-%d') AS due, threshold_days FROM reminders_sent",
    [],
    conn
  );
  return new Set(rows.map((r) => `${r.item_key}|${r.due}|${r.threshold_days}`));
}

/** Records a reminder; false when it was already recorded (another run got there first). */
async function insertReminder(r, conn) {
  const res = await db.query(
    `INSERT IGNORE INTO reminders_sent (item_key, domain_id, server_id, due_date, threshold_days, sent_on, recipients)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [r.itemKey, r.domainId, r.serverId, r.dueDate, r.threshold, r.sentOn, r.recipients],
    conn
  );
  return res.affectedRows === 1;
}

module.exports = {
  findSupplier,
  listServers,
  findServer,
  findServerByName,
  allServers,
  insertServer,
  updateServer,
  deleteServer,
  serverUse,
  findProject,
  listEnvironments,
  findEnvironment,
  serverEnvironments,
  environmentChoices,
  findType,
  insertEnvironment,
  updateEnvironment,
  lastDeployments,
  listDeployments,
  countDeploymentsSince,
  recentDeployments,
  findDeployment,
  findDeploymentStatus,
  insertDeployment,
  listDomains,
  findDomain,
  findDomainByName,
  domainEnvironments,
  environmentsOfDomains,
  serverDomains,
  insertDomain,
  updateDomain,
  setDomainExpiry,
  deleteDomain,
  existingEnvironments,
  replaceDomainEnvironments,
  renewals,
  countRenewals,
  itemProjects,
  leadsOf,
  administrators,
  remindersSent,
  insertReminder,
};
