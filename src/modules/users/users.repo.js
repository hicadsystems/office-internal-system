'use strict';

const db = require('../../db');

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);

// never the hash, the TOTP secret or the photo's bytes
const COLUMNS = `u.id, u.username, u.full_name, u.email, u.role_id, r.name AS role_name, r.full_access,
       u.is_active, u.must_change_password, u.last_login_at, u.password_changed_at,
       u.totp_enabled_at, u.locked_until > NOW() AS is_locked_out,
       TIMESTAMPDIFF(SECOND, NOW(), u.locked_until) AS locked_seconds,
       u.photo_file, u.photo_updated_at, u.created_at, u.updated_at`;
const FROM = `FROM users u
       JOIN roles r ON r.id = u.role_id`;

function whereClause({ q, roleId, active }) {
  const where = [];
  const params = [];
  if (q) {
    const like = escapeLike(q);
    where.push(`(u.username LIKE CONCAT('%', ?, '%') OR u.full_name LIKE CONCAT('%', ?, '%')
                 OR u.email LIKE CONCAT('%', ?, '%'))`);
    params.push(like, like, like);
  }
  if (roleId) { where.push('u.role_id = ?'); params.push(roleId); }
  if (active !== null && active !== undefined) { where.push('u.is_active = ?'); params.push(active ? 1 : 0); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

async function list(filters, { page, pageSize }, conn = null) {
  const { sql, params } = whereClause(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total FROM users u ${sql}`, params, conn);
  const items = await db.query(
    `SELECT ${COLUMNS} ${FROM} ${sql} ORDER BY u.full_name, u.username LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize],
    conn
  );
  return { items, total: Number(count.total) || 0 };
}

async function findById(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(`SELECT ${COLUMNS} ${FROM} WHERE u.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`, [id], conn);
  return rows[0] || null;
}

async function findByUsername(username, conn = null) {
  const rows = await db.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username], conn);
  return rows[0] || null;
}

async function findRole(id, conn = null) {
  const rows = await db.query('SELECT id, name, full_access FROM roles WHERE id = ? LIMIT 1', [id], conn);
  return rows[0] || null;
}

async function listRoles(conn = null) {
  return db.query('SELECT id, name, full_access FROM roles ORDER BY full_access DESC, name', [], conn);
}

async function insert(f, conn) {
  const res = await db.query(
    `INSERT INTO users (username, full_name, email, password_hash, role_id, is_active, must_change_password, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    [f.username, f.fullName, f.email, f.passwordHash, f.roleId, f.createdBy, f.createdBy],
    conn
  );
  return res.insertId;
}

async function update(id, f, by, conn) {
  await db.query(
    'UPDATE users SET full_name = ?, email = ?, role_id = ?, updated_by = ? WHERE id = ?',
    [f.fullName, f.email, f.roleId, by, id],
    conn
  );
}

async function setActive(id, active, by, conn) {
  await db.query('UPDATE users SET is_active = ?, updated_by = ? WHERE id = ?', [active ? 1 : 0, by, id], conn);
}

/** A reset: the new hash, and the person must choose their own at next sign-in. */
async function setOneTimePassword(id, passwordHash, by, conn) {
  await db.query(
    'UPDATE users SET password_hash = ?, must_change_password = 1, password_changed_at = NULL, updated_by = ? WHERE id = ?',
    [passwordHash, by, id],
    conn
  );
}

/** Reset 2FA: no secret and no recovery codes; the person enrols again at their next sign-in. */
async function clearTwoFactor(id, by, conn) {
  await db.query(
    `UPDATE users
        SET totp_key_version = NULL, totp_iv = NULL, totp_tag = NULL, totp_ciphertext = NULL,
            totp_enabled_at = NULL, totp_last_step = NULL, updated_by = ?
      WHERE id = ?`,
    [by, id],
    conn
  );
  await db.query('DELETE FROM user_recovery_codes WHERE user_id = ?', [id], conn);
}

/** The account's sign-in lock ends now: no failures counted. */
async function unlock(id, by, conn) {
  await db.query('UPDATE users SET failed_attempts = 0, locked_until = NULL, updated_by = ? WHERE id = ?', [by, id], conn);
}

/** Active administrators (full-access roles) with two-step sign-in on. */
async function countAdministratorsWithTwoFactor(conn = null) {
  const rows = await db.query(
    `SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.full_access = 1 AND u.is_active = 1 AND u.totp_enabled_at IS NOT NULL`,
    [],
    conn
  );
  return Number(rows[0].n) || 0;
}

/** Ends every open or locked session of the account (all of them, or all but `exceptSessionId`). */
async function endSessions(userId, conn, exceptSessionId = null) {
  const res = await db.query(
    `UPDATE user_sessions SET ended_at = NOW()
      WHERE user_id = ? AND ended_at IS NULL${exceptSessionId ? ' AND id <> ?' : ''}`,
    exceptSessionId ? [userId, exceptSessionId] : [userId],
    conn
  );
  return res.affectedRows || 0;
}

/** Active accounts of full-access roles other than `exceptUserId`, locked for the rest of the transaction. */
async function countOtherActiveAdministrators(exceptUserId, conn) {
  const rows = await db.query(
    `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.full_access = 1 AND u.is_active = 1 AND u.id <> ? FOR UPDATE`,
    [exceptUserId],
    conn
  );
  return rows.length;
}

module.exports = {
  list,
  findById,
  findByUsername,
  findRole,
  listRoles,
  insert,
  update,
  setActive,
  setOneTimePassword,
  unlock,
  clearTwoFactor,
  countAdministratorsWithTwoFactor,
  endSessions,
  countOtherActiveAdministrators,
};
