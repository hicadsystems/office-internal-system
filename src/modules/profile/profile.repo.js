'use strict';

const db = require('../../db');

/** The account's photo columns (and its username, for the audit trail). */
async function findPhoto(userId, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT id, username, full_name, photo_file, photo_updated_at FROM users WHERE id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [userId],
    conn
  );
  return rows[0] || null;
}

/** Sets (a file name) or clears (null) the account's photo; the version moves on either way. */
async function setPhoto(userId, photoFile, by, conn) {
  await db.query(
    `UPDATE users SET photo_file = ?, photo_updated_at = IF(? IS NULL, NULL, NOW(3)), updated_by = ? WHERE id = ?`,
    [photoFile, photoFile, by, userId],
    conn
  );
}

module.exports = { findPhoto, setPhoto };
