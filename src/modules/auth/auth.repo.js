'use strict';

const db = require('../../db');

// the account as sign-in needs it; the TOTP secret's columns are read only where a code is checked (findTotp)
const USER_COLUMNS = `u.id, u.username, u.full_name, u.email, u.password_hash, u.is_active, u.last_login_at,
       u.role_id, u.must_change_password, u.totp_enabled_at, u.failed_attempts, u.locked_until,
       u.locked_until > NOW() AS is_locked_out, TIMESTAMPDIFF(SECOND, NOW(), u.locked_until) AS locked_seconds, u.photo_file, u.photo_updated_at,
       r.name AS role_name, r.full_access`;

async function findByUsername(username, conn = null) {
  const rows = await db.query(
    `SELECT ${USER_COLUMNS}
       FROM users u
       JOIN roles r ON r.id = u.role_id
      WHERE u.username = ?
      LIMIT 1`,
    [username],
    conn
  );
  return rows[0] || null;
}

async function findById(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT ${USER_COLUMNS}
       FROM users u
       JOIN roles r ON r.id = u.role_id
      WHERE u.id = ?
      LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  return rows[0] || null;
}

/** A new password the person chose: the hash, and no more forced change. */
async function setPassword(id, passwordHash, conn = null) {
  await db.query(
    'UPDATE users SET password_hash = ?, must_change_password = 0, password_changed_at = NOW() WHERE id = ?',
    [passwordHash, id],
    conn
  );
}

/** Ends the user's sessions other than `exceptSessionId`; how many ended. */
async function endOtherSessions(userId, exceptSessionId, conn = null) {
  const res = await db.query(
    'UPDATE user_sessions SET ended_at = NOW() WHERE user_id = ? AND id <> ? AND ended_at IS NULL',
    [userId, exceptSessionId],
    conn
  );
  return res.affectedRows || 0;
}

/** Ends every session of the user; how many ended. */
async function endAllSessions(userId, conn = null) {
  const res = await db.query(
    'UPDATE user_sessions SET ended_at = NOW() WHERE user_id = ? AND ended_at IS NULL',
    [userId],
    conn
  );
  return res.affectedRows || 0;
}

async function touchLastLogin(id, conn = null) {
  await db.query('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [id], conn);
}

/** Locks the account's row for the rest of the transaction, so two requests for one account queue. */
async function lockUser(userId, conn) {
  await db.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [userId], conn);
}

// ---- the lockout ----

/**
 * One more failed sign-in. At `limit` failures in a row the account locks for `minutes` (and the count starts
 * again). Resolves the row's failed_attempts, locked_until, is_locked_out and locked_seconds after the change.
 */
async function recordFailure(userId, limit, minutes, conn) {
  await db.query(
    `UPDATE users
        SET locked_until = IF(failed_attempts + 1 >= ?, NOW() + INTERVAL ? MINUTE, locked_until),
            failed_attempts = IF(failed_attempts + 1 >= ?, 0, failed_attempts + 1)
      WHERE id = ?`,
    [limit, minutes, limit, userId],
    conn
  );
  const rows = await db.query(
    `SELECT failed_attempts, locked_until, locked_until > NOW() AS is_locked_out,
            TIMESTAMPDIFF(SECOND, NOW(), locked_until) AS locked_seconds
       FROM users WHERE id = ?`,
    [userId],
    conn
  );
  return rows[0] || null;
}

/** A sign-in that worked: no failures counted, and an expired lock forgotten. */
async function clearFailures(userId, conn) {
  await db.query('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', [userId], conn);
}

// ---- two-step sign-in (TOTP) ----

/** The encrypted TOTP secret and the last time step a code was accepted for. */
async function findTotp(userId, conn = null) {
  const rows = await db.query(
    `SELECT totp_key_version, totp_iv, totp_tag, totp_ciphertext, totp_enabled_at, totp_last_step
       FROM users WHERE id = ? LIMIT 1`,
    [userId],
    conn
  );
  return rows[0] || null;
}

/** Keeps a new secret while the person enrols (not on until the first code is confirmed). */
async function setPendingTotp(userId, box, conn) {
  await db.query(
    `UPDATE users
        SET totp_key_version = ?, totp_iv = ?, totp_tag = ?, totp_ciphertext = ?, totp_enabled_at = NULL, totp_last_step = NULL
      WHERE id = ?`,
    [box.keyVersion, box.iv, box.tag, box.ciphertext, userId],
    conn
  );
}

/** Turns two-step sign-in on, with the time step the confirming code used. */
async function enableTotp(userId, step, conn) {
  await db.query('UPDATE users SET totp_enabled_at = NOW(), totp_last_step = ? WHERE id = ?', [step, userId], conn);
}

/** A code was accepted for this time step: no code of it or before is accepted again. */
async function setTotpLastStep(userId, step, conn) {
  await db.query(
    'UPDATE users SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)',
    [step, userId, step],
    conn
  );
}

/** Reset 2FA: no secret, no codes; the person enrols again at their next sign-in. */
async function clearTotp(userId, conn) {
  await db.query(
    `UPDATE users
        SET totp_key_version = NULL, totp_iv = NULL, totp_tag = NULL, totp_ciphertext = NULL,
            totp_enabled_at = NULL, totp_last_step = NULL
      WHERE id = ?`,
    [userId],
    conn
  );
  await db.query('DELETE FROM user_recovery_codes WHERE user_id = ?', [userId], conn);
}

// ---- recovery codes ----

async function replaceRecoveryCodes(userId, hashes, conn) {
  await db.query('DELETE FROM user_recovery_codes WHERE user_id = ?', [userId], conn);
  for (const hash of hashes) {
    await db.query(
      'INSERT INTO user_recovery_codes (user_id, code_hash, created_by, updated_by) VALUES (?, ?, ?, ?)',
      [userId, hash, userId, userId],
      conn
    );
  }
}

/** The account's unused codes, locked for the rest of the transaction. */
async function listUnusedRecoveryCodes(userId, conn) {
  return db.query(
    'SELECT id, code_hash FROM user_recovery_codes WHERE user_id = ? AND used_at IS NULL ORDER BY id FOR UPDATE',
    [userId],
    conn
  );
}

/** Marks a code used; false when it had been used already (another request got there first). */
async function useRecoveryCode(codeId, conn) {
  const res = await db.query(
    'UPDATE user_recovery_codes SET used_at = NOW(), updated_by = user_id WHERE id = ? AND used_at IS NULL',
    [codeId],
    conn
  );
  return res.affectedRows > 0;
}

async function countUnusedRecoveryCodes(userId, conn = null) {
  const rows = await db.query(
    'SELECT COUNT(*) AS n FROM user_recovery_codes WHERE user_id = ? AND used_at IS NULL',
    [userId],
    conn
  );
  return Number(rows[0].n) || 0;
}

// ---- Forgot Password: the e-mailed codes (password_reset_codes), from CIRERMS ----

async function findForReset(username, conn = null) {
  const rows = await db.query(
    'SELECT id, username, full_name, email, is_active FROM users WHERE username = ? LIMIT 1',
    [username],
    conn
  );
  return rows[0] || null;
}

/** Codes made for the account in the last hour (replaced and dead ones included). */
async function countRecentCodes(userId, conn) {
  const rows = await db.query(
    'SELECT COUNT(*) AS n FROM password_reset_codes WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 HOUR',
    [userId],
    conn
  );
  return Number(rows[0].n);
}

/** A new code replaces every earlier one: their hashes are cleared (the rows stay for the hourly count). */
async function replaceCodes(userId, codeHash, minutes, conn) {
  await db.query('UPDATE password_reset_codes SET code_hash = NULL WHERE user_id = ? AND code_hash IS NOT NULL', [userId], conn);
  await db.query(
    'INSERT INTO password_reset_codes (user_id, code_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL ? MINUTE)',
    [userId, codeHash, minutes],
    conn
  );
}

/** Rows older than an hour no longer count for anything. */
async function pruneCodes(conn) {
  await db.query('DELETE FROM password_reset_codes WHERE created_at < NOW() - INTERVAL 1 HOUR', [], conn);
}

/** The account's live code (hash still set), locked; expired is true once its time is up. */
async function findLiveCode(userId, conn) {
  const rows = await db.query(
    `SELECT id, code_hash, wrong_tries, expires_at <= NOW() AS expired
       FROM password_reset_codes
      WHERE user_id = ? AND code_hash IS NOT NULL
      ORDER BY id DESC
      LIMIT 1
      FOR UPDATE`,
    [userId],
    conn
  );
  return rows[0] || null;
}

/** One wrong try; the code is dead (hash cleared) at `maxTries`. */
async function countWrongTry(codeId, maxTries, conn) {
  await db.query(
    `UPDATE password_reset_codes
        SET wrong_tries = wrong_tries + 1,
            code_hash = IF(wrong_tries + 1 >= ?, NULL, code_hash)
      WHERE id = ?`,
    [maxTries, codeId],
    conn
  );
}

async function killCode(codeId, conn) {
  await db.query('UPDATE password_reset_codes SET code_hash = NULL WHERE id = ?', [codeId], conn);
}

async function deleteCode(codeId, conn) {
  await db.query('DELETE FROM password_reset_codes WHERE id = ?', [codeId], conn);
}

// ---- sessions ----

async function insertSession({ id, userId, ip, userAgent }, conn = null) {
  await db.query(
    'INSERT INTO user_sessions (id, user_id, ip_address, user_agent) VALUES (?, ?, ?, ?)',
    [id, userId, ip, userAgent],
    conn
  );
}

/**
 * The session with its user and role, how long it has been idle and how long ago the person last confirmed who
 * they are (seconds, by the database clock; null when never).
 */
async function findSession(sessionId, conn = null) {
  const rows = await db.query(
    `SELECT s.id AS session_id, s.user_id, s.locked_at, s.lock_reason, s.ended_at,
            TIMESTAMPDIFF(SECOND, s.last_seen_at, NOW()) AS idle_seconds,
            TIMESTAMPDIFF(SECOND, s.confirmed_at, NOW()) AS confirmed_seconds,
            ${USER_COLUMNS}
       FROM user_sessions s
       JOIN users u ON u.id = s.user_id
       JOIN roles r ON r.id = u.role_id
      WHERE s.id = ?
      LIMIT 1`,
    [sessionId],
    conn
  );
  return rows[0] || null;
}

async function touchSession(sessionId, conn = null) {
  await db.query(
    'UPDATE user_sessions SET last_seen_at = NOW() WHERE id = ? AND ended_at IS NULL AND locked_at IS NULL',
    [sessionId],
    conn
  );
}

/** Re-authentication: the person confirmed who they are, now. */
async function confirmSession(sessionId, conn) {
  await db.query(
    'UPDATE user_sessions SET confirmed_at = NOW(), last_seen_at = NOW() WHERE id = ? AND ended_at IS NULL',
    [sessionId],
    conn
  );
}

/** Locks an open session; false when it was already locked or has ended. */
async function lockSession(sessionId, reason, conn = null) {
  const res = await db.query(
    `UPDATE user_sessions SET locked_at = NOW(), lock_reason = ?
      WHERE id = ? AND locked_at IS NULL AND ended_at IS NULL`,
    [reason, sessionId],
    conn
  );
  return res.affectedRows > 0;
}

async function unlockSession(sessionId, conn = null) {
  const res = await db.query(
    `UPDATE user_sessions SET locked_at = NULL, lock_reason = NULL, last_seen_at = NOW()
      WHERE id = ? AND locked_at IS NOT NULL AND ended_at IS NULL`,
    [sessionId],
    conn
  );
  return res.affectedRows > 0;
}

async function endSession(sessionId, conn = null) {
  const res = await db.query(
    'UPDATE user_sessions SET ended_at = NOW() WHERE id = ? AND ended_at IS NULL',
    [sessionId],
    conn
  );
  return res.affectedRows > 0;
}

// ---- privileges ----

async function listRolePrivileges(roleId, conn = null) {
  return db.query(
    `SELECT p.screen, p.action
       FROM role_privileges rp
       JOIN privileges p ON p.id = rp.privilege_id
      WHERE rp.role_id = ?
      ORDER BY p.sort_order, p.screen, p.action`,
    [roleId],
    conn
  );
}

/** The sign-ins refused from an address in the last minutes, since the last one it completed (the audit trail). */
async function countRefusedFrom(ip, minutes) {
  const [r] = await db.query(
    `SELECT COUNT(*) AS n FROM audit_trail
      WHERE action = 'SIGN IN FAILED' AND ip_address = ? AND created_at > NOW(3) - INTERVAL ? MINUTE
        AND id > (SELECT COALESCE(MAX(s.id), 0) FROM audit_trail s
                   WHERE s.action = 'SIGN IN' AND s.ip_address = ? AND s.created_at > NOW(3) - INTERVAL ? MINUTE)`,
    [ip, minutes, ip, minutes]
  );
  return Number(r.n) || 0;
}

module.exports = {
  countRefusedFrom,
  findByUsername,
  findById,
  touchLastLogin,
  setPassword,
  endOtherSessions,
  endAllSessions,
  lockUser,
  recordFailure,
  clearFailures,
  findTotp,
  setPendingTotp,
  enableTotp,
  setTotpLastStep,
  clearTotp,
  replaceRecoveryCodes,
  listUnusedRecoveryCodes,
  useRecoveryCode,
  countUnusedRecoveryCodes,
  findForReset,
  countRecentCodes,
  replaceCodes,
  pruneCodes,
  findLiveCode,
  countWrongTry,
  killCode,
  deleteCode,
  insertSession,
  findSession,
  touchSession,
  confirmSession,
  lockSession,
  unlockSession,
  endSession,
  listRolePrivileges,
};
