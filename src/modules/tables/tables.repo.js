'use strict';

/*
 * The Static Tables' SQL, one set of functions for every table. Table and column names come only
 * from tables.config.js (never from a request); every value is a placeholder. Each function takes
 * a connection (`conn`, the transaction's, or null for the pool).
 */
const db = require('../../db');
const { stem, nounFor } = require('./tables.config');

const q = (identifier) => `\`${identifier}\``;
const own = (cfg) => cfg.columns.filter((c) => c.type !== 'multi' && c.type !== 'virtual');
const refs = (cfg) => cfg.columns.filter((c) => c.type === 'ref');
const multis = (cfg) => cfg.columns.filter((c) => c.type === 'multi');

/** SELECT list and joins for a table's rows: its columns, sort_order, is_active, is_system and each ref's name. */
function shape(cfg) {
  const select = ['t.id', ...own(cfg).map((c) => `t.${q(c.key)}`), 't.sort_order', 't.is_active', 't.is_system'];
  const joins = [];
  refs(cfg).forEach((c) => {
    select.push(`j_${c.key}.name AS ${q(`${stem(c.key)}_name`)}`);
    joins.push(`LEFT JOIN ${q(c.ref)} j_${c.key} ON j_${c.key}.id = t.${q(c.key)}`);
  });
  return { select: select.join(', '), joins: joins.join(' ') };
}

/** WHERE for the list: the search words over the text columns and each ref's name, and the status. */
function filter(cfg, { search = '', status = '' }) {
  const where = [];
  const params = [];
  if (search) {
    const like = `%${search.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const fields = ['t.name'];
    own(cfg).forEach((c) => { if (c.key !== 'name' && c.type !== 'number' && c.type !== 'bool' && c.type !== 'ref') fields.push(`t.${q(c.key)}`); });
    refs(cfg).forEach((c) => fields.push(`j_${c.key}.name`));
    where.push(`(${fields.map((f) => `${f} LIKE ?`).join(' OR ')})`);
    fields.forEach(() => params.push(like));
  }
  if (status === 'active') where.push('t.is_active = 1');
  if (status === 'inactive') where.push('t.is_active = 0');
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

async function list(cfg, { search, status, limit, offset }, conn = null) {
  const { select, joins } = shape(cfg);
  const { sql, params } = filter(cfg, { search, status });
  const order = cfg.order || 't.sort_order ASC, t.name ASC';
  return db.query(
    `SELECT ${select} FROM ${q(cfg.table)} t ${joins} ${sql} ORDER BY ${order}, t.id ASC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    conn
  );
}

async function count(cfg, { search, status }, conn = null) {
  const { joins } = shape(cfg);
  const { sql, params } = filter(cfg, { search, status });
  const rows = await db.query(`SELECT COUNT(*) AS total FROM ${q(cfg.table)} t ${joins} ${sql}`, params, conn);
  return Number(rows[0].total);
}

async function ratesOf(cfg, column, ids, conn = null) {
  const j = column.junction;
  if (!ids.length) return new Map();
  const rows = await db.query(
    `SELECT l.${q(j.owner)} AS owner_id, r.id, r.name
       FROM ${q(j.table)} l JOIN ${q(j.ref)} r ON r.id = l.${q(j.value)}
      WHERE l.${q(j.owner)} IN (?) ORDER BY r.sort_order ASC, r.name ASC`,
    [ids],
    conn
  );
  const map = new Map();
  rows.forEach((r) => {
    if (!map.has(r.owner_id)) map.set(r.owner_id, []);
    map.get(r.owner_id).push({ id: r.id, name: r.name });
  });
  return map;
}

/** One row as the screens read it (with each multi's picks), or null. */
async function findById(cfg, id, conn = null, { lock = false } = {}) {
  const { select, joins } = shape(cfg);
  const rows = await db.query(
    `SELECT ${select} FROM ${q(cfg.table)} t ${joins} WHERE t.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  const row = rows[0];
  if (!row) return null;
  for (const c of multis(cfg)) {
    const picks = (await ratesOf(cfg, c, [row.id], conn)).get(row.id) || [];
    row[c.key] = picks.map((p) => p.id);
    row[`${stem(c.key)}_names`] = picks.map((p) => p.name);
  }
  return row;
}

/** The row as stored, for the audit trail: every column, and each multi's ids as "1,2,3". */
async function rawRow(cfg, id, conn = null) {
  const extra = multis(cfg).map((c) => `(SELECT GROUP_CONCAT(l.${q(c.junction.value)} ORDER BY l.${q(c.junction.value)}) FROM ${q(c.junction.table)} l WHERE l.${q(c.junction.owner)} = t.id) AS ${q(c.key)}`);
  const rows = await db.query(`SELECT t.*${extra.length ? `, ${extra.join(', ')}` : ''} FROM ${q(cfg.table)} t WHERE t.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

async function nextSortOrder(cfg, conn = null) {
  const rows = await db.query(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM ${q(cfg.table)}`, [], conn);
  return Number(rows[0].next);
}

/** A new row; sortOrder null puts it last. Never a system row (only seeds make those). */
async function insert(cfg, values, isActive, sortOrder, createdBy, conn = null) {
  const keys = own(cfg).map((c) => c.key);
  if (sortOrder === null || sortOrder === undefined) sortOrder = await nextSortOrder(cfg, conn);
  const res = await db.query(
    `INSERT INTO ${q(cfg.table)} (${keys.map(q).join(', ')}, sort_order, is_active, created_by) VALUES (${keys.map(() => '?').join(', ')}, ?, ?, ?)`,
    [...keys.map((k) => values[k]), sortOrder, isActive ? 1 : 0, createdBy || null],
    conn
  );
  return res.insertId;
}

/** Changes a row's columns and status, and its sort order when one is given (is_system never changes here). */
async function update(cfg, id, values, isActive, sortOrder, updatedBy, conn = null) {
  const keys = own(cfg).map((c) => c.key);
  const sets = [...keys.map((k) => `${q(k)} = ?`), 'is_active = ?', 'updated_by = ?'];
  const params = [...keys.map((k) => values[k]), isActive ? 1 : 0, updatedBy || null];
  if (sortOrder !== null && sortOrder !== undefined) { sets.push('sort_order = ?'); params.push(sortOrder); }
  await db.query(`UPDATE ${q(cfg.table)} SET ${sets.join(', ')} WHERE id = ?`, [...params, id], conn);
}

async function setMulti(column, ownerId, ids, conn = null) {
  const j = column.junction;
  await db.query(`DELETE FROM ${q(j.table)} WHERE ${q(j.owner)} = ?`, [ownerId], conn);
  for (const id of ids) {
    await db.query(`INSERT INTO ${q(j.table)} (${q(j.owner)}, ${q(j.value)}) VALUES (?, ?)`, [ownerId, id], conn);
  }
}

async function remove(cfg, id, conn = null) {
  await db.query(`DELETE FROM ${q(cfg.table)} WHERE id = ?`, [id], conn);
}

/** The other row with the same value (within the same scope), if any. */
async function findDuplicate(cfg, column, value, values, exceptId, conn = null) {
  const scope = column.scope || [];
  const where = [`${q(column.key)} = ?`, ...scope.map((k) => `${q(k)} = ?`)];
  const params = [value, ...scope.map((k) => values[k])];
  if (exceptId) { where.push('id <> ?'); params.push(exceptId); }
  const rows = await db.query(`SELECT id FROM ${q(cfg.table)} WHERE ${where.join(' AND ')} LIMIT 1`, params, conn);
  return rows[0] || null;
}

/**
 * The places that refer to a row: every declared foreign key that points at this table, read from
 * information_schema (a cascading link, such as a course's rates, does not count: it goes with the row).
 */
async function referrers(cfg, conn = null) {
  return db.query(
    `SELECT k.TABLE_NAME AS tableName, k.COLUMN_NAME AS columnName
       FROM information_schema.KEY_COLUMN_USAGE k
       JOIN information_schema.REFERENTIAL_CONSTRAINTS rc
         ON rc.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND rc.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND rc.TABLE_NAME = k.TABLE_NAME
      WHERE k.TABLE_SCHEMA = DATABASE() AND k.REFERENCED_TABLE_NAME = ? AND k.REFERENCED_COLUMN_NAME = 'id'
        AND rc.DELETE_RULE <> 'CASCADE'
      ORDER BY k.TABLE_NAME, k.COLUMN_NAME`,
    [cfg.table],
    conn
  );
}

/** How many rows of each referring table hold this row. */
async function usageCounts(cfg, id, conn = null) {
  const out = [];
  const byTable = new Map();
  for (const r of await referrers(cfg, conn)) {
    const rows = await db.query(`SELECT COUNT(*) AS c FROM ${q(r.tableName)} WHERE ${q(r.columnName)} = ?`, [id], conn);
    byTable.set(r.tableName, (byTable.get(r.tableName) || 0) + Number(rows[0].c));
  }
  byTable.forEach((count, table) => { if (count > 0) out.push({ table, count, noun: nounFor(table) }); });
  return out;
}

/** Every row of a table a 'ref' or 'multi' column picks from. */
async function refOptions(table, conn = null) {
  return db.query(`SELECT id, name, is_active FROM ${q(table)} ORDER BY sort_order ASC, name ASC`, [], conn);
}

async function refExists(table, id, conn = null) {
  const rows = await db.query(`SELECT id FROM ${q(table)} WHERE id = ? LIMIT 1`, [id], conn);
  return rows.length > 0;
}

module.exports = {
  list,
  count,
  findById,
  rawRow,
  insert,
  update,
  setMulti,
  remove,
  findDuplicate,
  usageCounts,
  refOptions,
  refExists,
};
