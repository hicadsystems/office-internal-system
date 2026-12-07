'use strict';

const db = require('../../db');

/*
 * The dropdown lists: { bundleKey: 'ref_table' }. Empty in S0: WP2 adds the project, environment, deployment,
 * tech-stack and task tables here as it creates them. Every ref_ table has id, code, name, color, sort_order,
 * is_active and is_system.
 */
const TABLES = Object.freeze({});

// Every row of a table in dropdown order, flagged active or not: the active ones fill the
// dropdowns, the inactive ones are kept apart so a record that still holds one can show it.
async function fetchTable(tableName) {
  return db.query(
    `SELECT id, code, name, color, is_active AS isActive FROM ${tableName} ORDER BY sort_order ASC, name ASC`
  );
}

const strip = ({ isActive, ...rest }) => rest;

/** { key: [active rows], inactive: { key: [inactive rows] } } for every table. */
async function fetchAllLookups() {
  const out = { inactive: {} };
  for (const [key, table] of Object.entries(TABLES)) {
    const rows = await fetchTable(table);
    out[key] = rows.filter((r) => r.isActive).map(strip);
    out.inactive[key] = rows.filter((r) => !r.isActive).map(strip);
  }
  return out;
}

module.exports = { TABLES, fetchAllLookups };
