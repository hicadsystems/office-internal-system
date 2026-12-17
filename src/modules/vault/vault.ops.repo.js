'use strict';

/*
 * All SQL of the vault's operations (WP7): the password import's lookups, the restore drills and the key custodians.
 * Parameterised with `?` only. A secret is written by vault.repo.insertSecret, never here: the payload columns are
 * never selected here.
 *
 *   importScopes(conn)                 every place a secret can go, by name: projects, environments, servers
 *   labelsInScopes(conn)               the label of every secret not wiped, with its scope (for duplicates)
 *   lastDrill(conn), listDrills(paging), insertDrill(f, by, conn), findDrill(id, conn)
 *   activeAdministrators(conn)         Done By's choices and the drill reminder's recipients
 *   listCustodians(conn), findCustodian(id, conn, { lock }), checkCustodian(id, day, by, conn), insertCustodian,
 *   replaceCustodian, findUserByUsername
 *   canaries(prefix, conn)             the restore drill's canary secrets (company, not wiped), newest first: no payload
 *   pictures(conn)                     the stored photos and logos the records name (the drill checks they display)
 *   appliedMigrations(conn)            the migrations table's names (the drill checks the restored schema)
 */
const db = require('../../db');

const page = ({ page: n, pageSize }) => [pageSize, (n - 1) * pageSize];
const personAs = (alias, prefix) => `${alias}.id AS ${prefix}id, ${alias}.username AS ${prefix}username, ${alias}.full_name AS ${prefix}full_name,
       ${alias}.photo_file AS ${prefix}photo_file, ${alias}.photo_updated_at AS ${prefix}photo_updated_at`;

// ---------------------------------------------------------------------------------------------------- the import

/** Where a secret can go, by name: { projects, environments, servers } (soft-deleted projects left out). */
async function importScopes(conn = null) {
  const [projects, environments, servers] = await Promise.all([
    db.query('SELECT id, name FROM projects WHERE deleted_at IS NULL', [], conn),
    db.query(
      `SELECT e.id, e.project_id, p.name AS project_name, t.code AS type_code, t.name AS type_name, t.is_production
         FROM environments e
         JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
         JOIN ref_environment_type t ON t.id = e.environment_type_id`,
      [],
      conn
    ),
    db.query('SELECT id, name FROM servers', [], conn),
  ]);
  return { projects, environments, servers };
}

/** Every secret's label that is not wiped, with the column that holds its scope. */
async function labelsInScopes(conn = null) {
  return db.query('SELECT label, scope_type, project_id, environment_id, server_id FROM secrets WHERE wiped_at IS NULL', [], conn);
}

// ---------------------------------------------------------------------------------------------------- restore drills

const DRILL_COLUMNS = `d.id, d.drilled_on, d.result, d.notes, d.created_at, ${personAs('u', 'by_')}`;

async function lastDrill(conn = null) {
  const rows = await db.query(
    `SELECT ${DRILL_COLUMNS} FROM restore_drills d JOIN users u ON u.id = d.done_by
      ORDER BY d.drilled_on DESC, d.id DESC LIMIT 1`,
    [],
    conn
  );
  return rows[0] || null;
}

async function listDrills(paging) {
  const [count] = await db.query('SELECT COUNT(*) AS total FROM restore_drills');
  const items = await db.query(
    `SELECT ${DRILL_COLUMNS} FROM restore_drills d JOIN users u ON u.id = d.done_by
      ORDER BY d.drilled_on DESC, d.id DESC LIMIT ? OFFSET ?`,
    page(paging)
  );
  return { items, total: Number(count.total) || 0 };
}

async function findDrill(id, conn = null) {
  const rows = await db.query(`SELECT ${DRILL_COLUMNS} FROM restore_drills d JOIN users u ON u.id = d.done_by WHERE d.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

async function insertDrill({ drilledOn, doneBy, result, notes }, by, conn) {
  const res = await db.query(
    `INSERT INTO restore_drills (drilled_on, done_by, result, notes, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [drilledOn, doneBy, result, notes, by, by],
    conn
  );
  return res.insertId;
}

/** The active administrators (a role with full access), by name. */
async function activeAdministrators(conn = null) {
  return db.query(
    `SELECT u.id, u.username, u.full_name, u.email, u.photo_file, u.photo_updated_at
       FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.full_access = 1 AND u.is_active = 1
      ORDER BY u.full_name, u.id`,
    [],
    conn
  );
}

// ---------------------------------------------------------------------------------------------------- key custodians

const CUSTODIAN_COLUMNS = `k.id, k.copy_code, k.holds_since, k.last_checked_on, u.is_active AS user_active, r.full_access AS user_full_access,
       ${personAs('u', 'user_')}`;
const CUSTODIAN_FROM = 'FROM key_custodians k JOIN users u ON u.id = k.user_id JOIN roles r ON r.id = u.role_id';

async function listCustodians(conn = null) {
  return db.query(`SELECT ${CUSTODIAN_COLUMNS} ${CUSTODIAN_FROM} ORDER BY k.copy_code`, [], conn);
}

async function findCustodian(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT ${CUSTODIAN_COLUMNS} ${CUSTODIAN_FROM} WHERE k.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  return rows[0] || null;
}

async function findCustodianByCopy(copy, conn = null) {
  const rows = await db.query(`SELECT ${CUSTODIAN_COLUMNS} ${CUSTODIAN_FROM} WHERE k.copy_code = ? LIMIT 1`, [copy], conn);
  return rows[0] || null;
}

async function checkCustodian(id, day, by, conn) {
  await db.query('UPDATE key_custodians SET last_checked_on = ?, updated_by = ? WHERE id = ?', [day, by, id], conn);
}

async function insertCustodian({ copy, userId, since }, by, conn) {
  const res = await db.query(
    'INSERT INTO key_custodians (copy_code, user_id, holds_since, last_checked_on, created_by, updated_by) VALUES (?, ?, ?, NULL, ?, ?)',
    [copy, userId, since, by, by],
    conn
  );
  return res.insertId;
}

async function replaceCustodian(id, { userId, since }, by, conn) {
  await db.query('UPDATE key_custodians SET user_id = ?, holds_since = ?, last_checked_on = NULL, updated_by = ? WHERE id = ?', [userId, since, by, id], conn);
}

async function findUser(id, conn = null) {
  const rows = await db.query(
    `SELECT u.id, u.username, u.full_name, u.is_active, r.full_access
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1`,
    [id],
    conn
  );
  return rows[0] || null;
}

async function findUserByUsername(username, conn = null) {
  const rows = await db.query(
    `SELECT u.id, u.username, u.full_name, u.is_active, r.full_access
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.username = ? LIMIT 1`,
    [username],
    conn
  );
  return rows[0] || null;
}

// ---------------------------------------------------------------------------------------------------- the restore drill

async function canaries(prefix, conn = null) {
  return db.query(
    `SELECT id, label, key_version FROM secrets
      WHERE scope_type = 'company' AND template = 'GENERIC' AND wiped_at IS NULL AND label LIKE CONCAT(?, '%')
      ORDER BY id DESC`,
    [prefix],
    conn
  );
}

async function pictures(conn = null) {
  const [photos, logos] = await Promise.all([
    db.query('SELECT id, full_name AS name, photo_file AS file FROM users WHERE photo_file IS NOT NULL ORDER BY id', [], conn),
    db.query('SELECT id, name, logo_file AS file FROM projects WHERE logo_file IS NOT NULL AND deleted_at IS NULL ORDER BY id', [], conn),
  ]);
  return { photos, logos };
}

async function appliedMigrations(conn = null) {
  return (await db.query('SELECT name FROM migrations', [], conn)).map((r) => String(r.name));
}

module.exports = {
  canaries,
  pictures,
  appliedMigrations,
  importScopes,
  labelsInScopes,
  lastDrill,
  listDrills,
  findDrill,
  insertDrill,
  activeAdministrators,
  listCustodians,
  findCustodian,
  findCustodianByCopy,
  checkCustodian,
  insertCustodian,
  replaceCustodian,
  findUser,
  findUserByUsername,
};
