'use strict';

/*
 * All SQL of the vault (WP6): secrets, their encrypted payloads, grants and the offboarding report's reveals.
 * Parameterised with `?` only; a sort or a column name never comes from a request.
 *
 * The payload columns (key_version, iv, auth_tag, ciphertext) are selected ONLY by findPayload, payloadBatch and
 * totpBatch, for a reveal, an edit and the key rotation. Every other query selects SECRET_COLUMNS, which never hold
 * them, so a list can never carry a value. A secret of a soft-deleted project is left out of every list.
 */
const db = require('../../db');

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);
const page = ({ page: n, pageSize }) => [pageSize, (n - 1) * pageSize];

// a person as personDto reads it, under a prefix
const personAs = (alias, prefix) => `${alias}.id AS ${prefix}id, ${alias}.username AS ${prefix}username, ${alias}.full_name AS ${prefix}full_name,
       ${alias}.photo_file AS ${prefix}photo_file, ${alias}.photo_updated_at AS ${prefix}photo_updated_at`;

// a secret without its payload: what lists, the record and the access rules read
const SECRET_COLUMNS = `s.id, s.scope_type, s.project_id AS own_project_id, s.environment_id, s.server_id, s.template, s.label,
       s.key_version, s.last_rotated_at, s.wiped_at, s.created_at,
       p.id AS project_id, p.name AS project_name, p.task_prefix AS project_task_prefix, p.logo_file AS project_logo_file,
       p.logo_updated_at AS project_logo_updated_at, p.deleted_at AS project_deleted_at,
       e.url AS env_url, e.lifecycle AS env_lifecycle, t.code AS env_type_code, t.name AS env_type_name, t.color AS env_type_color,
       COALESCE(t.is_production, 0) AS is_production, sv.name AS server_name`;
const SECRET_FROM = `FROM secrets s
  LEFT JOIN environments e ON e.id = s.environment_id
  LEFT JOIN ref_environment_type t ON t.id = e.environment_type_id
  LEFT JOIN projects p ON p.id = COALESCE(s.project_id, e.project_id)
  LEFT JOIN servers sv ON sv.id = s.server_id`;

/**
 * filters: { scopes: ['project', ...] (the scope types to include), scopeType, scopeId, template, projectId, q,
 *            rotatedBefore (a UTC time: secrets not rotated since, wiped ones left out), includeWiped }
 */
function secretWhere(f = {}) {
  const where = ['(p.id IS NULL OR p.deleted_at IS NULL)'];
  const params = [];
  if (Array.isArray(f.scopes)) {
    if (!f.scopes.length) where.push('1 = 0');
    else { where.push(`s.scope_type IN (${f.scopes.map(() => '?').join(', ')})`); params.push(...f.scopes); }
  }
  if (f.scopeType) { where.push('s.scope_type = ?'); params.push(f.scopeType); }
  if (f.scopeType === 'project' && f.scopeId) { where.push('s.project_id = ?'); params.push(f.scopeId); }
  if (f.scopeType === 'environment' && f.scopeId) { where.push('s.environment_id = ?'); params.push(f.scopeId); }
  if (f.scopeType === 'server' && f.scopeId) { where.push('s.server_id = ?'); params.push(f.scopeId); }
  if (f.template) { where.push('s.template = ?'); params.push(f.template); }
  if (f.projectId) { where.push('p.id = ?'); params.push(f.projectId); }
  if (f.q) { where.push("s.label LIKE CONCAT('%', ?, '%')"); params.push(escapeLike(f.q)); }
  if (f.rotatedBefore) { where.push('s.wiped_at IS NULL AND s.last_rotated_at < ?'); params.push(f.rotatedBefore); }
  return { sql: `WHERE ${where.join(' AND ')}`, params };
}

async function listSecrets(filters, paging) {
  const { sql, params } = secretWhere(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total ${SECRET_FROM} ${sql}`, params);
  const items = await db.query(
    `SELECT ${SECRET_COLUMNS} ${SECRET_FROM} ${sql}
      ORDER BY s.wiped_at IS NOT NULL, s.label, s.id LIMIT ? OFFSET ?`,
    [...params, ...page(paging)]
  );
  return { items, total: Number(count.total) || 0 };
}

async function findSecret(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(`SELECT ${SECRET_COLUMNS} ${SECRET_FROM} WHERE s.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id], conn);
  return rows[0] || null;
}

/** The encrypted payload of one secret (NULLs once wiped): for a reveal and an edit only. */
async function findPayload(id, conn = null) {
  const rows = await db.query('SELECT id, key_version, iv, auth_tag, ciphertext, wiped_at FROM secrets WHERE id = ? LIMIT 1', [id], conn);
  return rows[0] || null;
}

async function insertSecret(f, box, by, conn) {
  const res = await db.query(
    `INSERT INTO secrets (scope_type, project_id, environment_id, server_id, template, label, key_version, iv, auth_tag, ciphertext,
                          last_rotated_at, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), ?, ?)`,
    [f.scopeType, f.projectId, f.environmentId, f.serverId, f.template, f.label, box.keyVersion, box.iv, box.tag, box.ciphertext, by, by],
    conn
  );
  return res.insertId;
}

async function updateSecret(id, { label, box, rotated }, by, conn) {
  await db.query(
    `UPDATE secrets SET label = ?, key_version = ?, iv = ?, auth_tag = ?, ciphertext = ?,
            last_rotated_at = IF(?, UTC_TIMESTAMP(), last_rotated_at), updated_by = ?
      WHERE id = ? AND wiped_at IS NULL`,
    [label, box.keyVersion, box.iv, box.tag, box.ciphertext, rotated ? 1 : 0, by, id],
    conn
  );
}

async function markRotated(id, by, conn) {
  await db.query('UPDATE secrets SET last_rotated_at = UTC_TIMESTAMP(), updated_by = ? WHERE id = ? AND wiped_at IS NULL', [by, id], conn);
}

/** Wipe: the payload is destroyed; the row stays for the Audit Trail. */
async function wipeSecret(id, by, conn) {
  await db.query(
    `UPDATE secrets SET key_version = NULL, iv = NULL, auth_tag = NULL, ciphertext = NULL,
            wiped_at = UTC_TIMESTAMP(), wiped_by = ?, updated_by = ?
      WHERE id = ? AND wiped_at IS NULL`,
    [by, by, id],
    conn
  );
}

// ---------------------------------------------------------------------------------------------------- scopes

async function findProject(id, conn = null) {
  const rows = await db.query('SELECT id, name, task_prefix, logo_file, logo_updated_at FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id], conn);
  return rows[0] || null;
}

async function findEnvironment(id, conn = null) {
  const rows = await db.query(
    `SELECT e.id, e.project_id, e.url, e.lifecycle, t.code AS type_code, t.name AS type_name, t.color AS type_color, t.is_production
       FROM environments e
       JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
       JOIN ref_environment_type t ON t.id = e.environment_type_id
      WHERE e.id = ? LIMIT 1`,
    [id],
    conn
  );
  return rows[0] || null;
}

async function findServer(id, conn = null) {
  const rows = await db.query('SELECT id, name FROM servers WHERE id = ? LIMIT 1', [id], conn);
  return rows[0] || null;
}

/** A project's environments for its Secrets tab: active first, then by type. */
async function projectEnvironments(projectId, conn = null) {
  return db.query(
    `SELECT e.id, e.project_id, e.url, e.lifecycle, t.code AS type_code, t.name AS type_name, t.color AS type_color, t.is_production
       FROM environments e JOIN ref_environment_type t ON t.id = e.environment_type_id
      WHERE e.project_id = ? ORDER BY e.lifecycle = 'decommissioned', t.sort_order, t.name, e.id`,
    [projectId],
    conn
  );
}

/** The projects with an ACTIVE environment on a server (their leads reach its secrets). */
async function serverProjectIds(serverId, conn = null) {
  const rows = await db.query(
    `SELECT DISTINCT e.project_id FROM environments e JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
      WHERE e.server_id = ? AND e.lifecycle = 'active' ORDER BY e.project_id`,
    [serverId],
    conn
  );
  return rows.map((r) => Number(r.project_id));
}

/** Projects for the Vault page's filter. */
async function projectChoices() {
  return db.query("SELECT p.id, p.name FROM projects p JOIN ref_project_status st ON st.id = p.status_id WHERE p.deleted_at IS NULL ORDER BY p.name");
}

// ---------------------------------------------------------------------------------------------------- grants

/** An open grant of this person to this secret or its environment, on `today` (YYYY-MM-DD). */
async function activeGrant(userId, s, today, conn = null) {
  const rows = await db.query(
    `SELECT id FROM secret_grants
      WHERE user_id = ? AND revoked_at IS NULL AND (expires_on IS NULL OR expires_on >= ?)
        AND (secret_id = ? OR (environment_id IS NOT NULL AND environment_id = ?))
      LIMIT 1`,
    [userId, today, s.id, s.environmentId || 0],
    conn
  );
  return rows[0] || null;
}

const GRANT_COLUMNS = `g.id, g.secret_id, g.environment_id, g.user_id, g.expires_on, g.revoked_at, g.created_at,
       ge.project_id, ge.url AS env_url, gt.name AS env_type_name, gs.label AS secret_label, gs.wiped_at AS secret_wiped_at,
       ${personAs('gu', 'user_')}, ${personAs('gb', 'by_')}`;
const GRANT_FROM = `FROM secret_grants g
  LEFT JOIN secrets gs ON gs.id = g.secret_id
  JOIN environments ge ON ge.id = COALESCE(g.environment_id, gs.environment_id)
  JOIN ref_environment_type gt ON gt.id = ge.environment_type_id
  JOIN users gu ON gu.id = g.user_id
  JOIN users gb ON gb.id = g.granted_by`;

/** A project's grants that are not revoked (expired ones too), newest first. */
async function listGrants(projectId, paging) {
  const [count] = await db.query(`SELECT COUNT(*) AS total ${GRANT_FROM} WHERE ge.project_id = ? AND g.revoked_at IS NULL`, [projectId]);
  const items = await db.query(
    `SELECT ${GRANT_COLUMNS} ${GRANT_FROM} WHERE ge.project_id = ? AND g.revoked_at IS NULL ORDER BY g.created_at DESC, g.id DESC LIMIT ? OFFSET ?`,
    [projectId, ...page(paging)]
  );
  return { items, total: Number(count.total) || 0 };
}

async function findGrant(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(`SELECT ${GRANT_COLUMNS} ${GRANT_FROM} WHERE g.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id], conn);
  return rows[0] || null;
}

async function insertGrant({ secretId, environmentId, userId, expiresOn }, by, conn) {
  const res = await db.query(
    `INSERT INTO secret_grants (secret_id, environment_id, user_id, granted_by, expires_on, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [secretId || null, environmentId || null, userId, by, expiresOn || null, by, by],
    conn
  );
  return res.insertId;
}

async function revokeGrant(id, by, conn) {
  await db.query('UPDATE secret_grants SET revoked_at = UTC_TIMESTAMP(), revoked_by = ?, updated_by = ? WHERE id = ? AND revoked_at IS NULL', [by, by, id], conn);
}

/** The project's members who are not leads (only they can be granted), for Grant Access. */
async function grantableMembers(projectId, conn = null) {
  return db.query(
    `SELECT ${personAs('u', '')} FROM project_members m JOIN users u ON u.id = m.user_id
      WHERE m.project_id = ? AND m.role = 'member' AND u.is_active = 1 ORDER BY u.full_name, u.id`,
    [projectId],
    conn
  );
}

/** The project's active production environments, and the secrets on them that are not wiped. */
async function productionTargets(projectId, conn = null) {
  const envs = await db.query(
    `SELECT e.id, e.url, t.name AS type_name FROM environments e JOIN ref_environment_type t ON t.id = e.environment_type_id
      WHERE e.project_id = ? AND t.is_production = 1 AND e.lifecycle = 'active' ORDER BY t.sort_order, e.id`,
    [projectId],
    conn
  );
  const secrets = await db.query(
    `SELECT s.id, s.label, s.environment_id FROM secrets s JOIN environments e ON e.id = s.environment_id
       JOIN ref_environment_type t ON t.id = e.environment_type_id
      WHERE e.project_id = ? AND t.is_production = 1 AND e.lifecycle = 'active' AND s.wiped_at IS NULL ORDER BY s.label, s.id`,
    [projectId],
    conn
  );
  return { envs, secrets };
}

// ---------------------------------------------------------------------------------------------------- offboarding

/** Everyone who has an account, for the report's picker. */
async function people() {
  return db.query(`SELECT ${personAs('u', '')}, u.is_active FROM users u ORDER BY u.is_active DESC, u.full_name, u.id`);
}

async function personFacts(userId) {
  const rows = await db.query(
    `SELECT ${personAs('u', '')}, u.is_active, r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1`,
    [userId]
  );
  if (!rows[0]) return null;
  const projects = await db.query(
    `SELECT p.name, m.role FROM project_members m JOIN projects p ON p.id = m.project_id AND p.deleted_at IS NULL
      WHERE m.user_id = ? ORDER BY p.name`,
    [userId]
  );
  return { user: rows[0], projects };
}

/** The person's grants that are open on `today` (not revoked, not expired). */
async function openGrantsOf(userId, today) {
  return db.query(
    `SELECT ${GRANT_COLUMNS} ${GRANT_FROM}
      WHERE g.user_id = ? AND g.revoked_at IS NULL AND (g.expires_on IS NULL OR g.expires_on >= ?) ORDER BY g.created_at`,
    [userId, today]
  );
}

async function lockUser(userId, conn) {
  await db.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId], conn);
}

/** How many times a person revealed a secret in the last hour (the trail is append-only; idx_audit_user serves it). */
async function countRecentReveals(userId, conn) {
  const [r] = await db.query(
    "SELECT COUNT(*) AS n FROM audit_trail WHERE user_id = ? AND action = 'REVEAL' AND created_at > NOW(3) - INTERVAL 1 HOUR",
    [userId], conn
  );
  return Number(r.n) || 0;
}

// every secret a person revealed: the audit trail's REVEAL rows, newest reveal first
const REVEALS = `SELECT a.record_id, MAX(a.created_at) AS last_revealed_at, COUNT(*) AS reveals
  FROM audit_trail a WHERE a.user_id = ? AND a.action = 'REVEAL' AND a.table_name = 'secrets' GROUP BY a.record_id`;

async function revealedBy(userId, paging = null) {
  const [count] = await db.query(`SELECT COUNT(*) AS total, COALESCE(SUM(s.last_rotated_at > r.last_revealed_at), 0) AS rotated
    FROM (${REVEALS}) r JOIN secrets s ON s.id = r.record_id`, [userId]);
  const limit = paging ? ' LIMIT ? OFFSET ?' : '';
  const items = await db.query(
    `SELECT r.last_revealed_at, r.reveals, ${SECRET_COLUMNS}
       FROM (${REVEALS}) r JOIN secrets s ON s.id = r.record_id
       LEFT JOIN environments e ON e.id = s.environment_id
       LEFT JOIN ref_environment_type t ON t.id = e.environment_type_id
       LEFT JOIN projects p ON p.id = COALESCE(s.project_id, e.project_id)
       LEFT JOIN servers sv ON sv.id = s.server_id
      ORDER BY r.last_revealed_at DESC, s.id${limit}`,
    paging ? [userId, ...page(paging)] : [userId]
  );
  return { items, total: Number(count.total) || 0, rotated: Number(count.rotated) || 0 };
}

// ---------------------------------------------------------------------------------------------------- key rotation

/** Up to `limit` secrets not yet on `version`, locked for the batch's transaction. */
async function payloadBatch(version, limit, conn) {
  return db.query(
    `SELECT id, label, key_version, iv, auth_tag, ciphertext FROM secrets
      WHERE ciphertext IS NOT NULL AND key_version <> ? ORDER BY id LIMIT ? FOR UPDATE`,
    [version, limit],
    conn
  );
}

async function setPayload(id, box, conn) {
  await db.query('UPDATE secrets SET key_version = ?, iv = ?, auth_tag = ?, ciphertext = ? WHERE id = ?', [box.keyVersion, box.iv, box.tag, box.ciphertext, id], conn);
}

async function totpBatch(version, limit, conn) {
  return db.query(
    `SELECT id, username, totp_key_version, totp_iv, totp_tag, totp_ciphertext FROM users
      WHERE totp_ciphertext IS NOT NULL AND totp_key_version <> ? ORDER BY id LIMIT ? FOR UPDATE`,
    [version, limit],
    conn
  );
}

async function setTotp(id, box, conn) {
  await db.query('UPDATE users SET totp_key_version = ?, totp_iv = ?, totp_tag = ?, totp_ciphertext = ? WHERE id = ?', [box.keyVersion, box.iv, box.tag, box.ciphertext, id], conn);
}

async function versionCounts() {
  const secrets = await db.query('SELECT key_version, COUNT(*) AS n FROM secrets WHERE ciphertext IS NOT NULL GROUP BY key_version');
  const totp = await db.query('SELECT totp_key_version AS key_version, COUNT(*) AS n FROM users WHERE totp_ciphertext IS NOT NULL GROUP BY totp_key_version');
  return { secrets, totp };
}

module.exports = {
  listSecrets,
  findSecret,
  findPayload,
  insertSecret,
  updateSecret,
  markRotated,
  wipeSecret,
  findProject,
  findEnvironment,
  findServer,
  projectEnvironments,
  serverProjectIds,
  projectChoices,
  activeGrant,
  listGrants,
  findGrant,
  insertGrant,
  revokeGrant,
  grantableMembers,
  productionTargets,
  people,
  personFacts,
  openGrantsOf,
  revealedBy,
  lockUser,
  countRecentReveals,
  payloadBatch,
  setPayload,
  totpBatch,
  setTotp,
  versionCounts,
};
