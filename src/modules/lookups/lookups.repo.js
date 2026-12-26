'use strict';

const db = require('../../db');

/*
 * The dropdown lists: { bundleKey: { table, extra } } (WP2). Every ref_ table has id, code, name, color,
 * sort_order, is_active and is_system; `extra` names the columns of its own the screens need too (a status's
 * category, an environment type's is_production). Table and column names come only from here.
 */
const TABLES = Object.freeze({
  projectStatuses: { table: 'ref_project_status', extra: ['category'] },
  projectTypes: { table: 'ref_project_type', extra: [] },
  engagementTypes: { table: 'ref_engagement_type', extra: [] },
  environmentTypes: { table: 'ref_environment_type', extra: ['is_production'] },
  deploymentStatuses: { table: 'ref_deployment_status', extra: [] },
  techStack: { table: 'ref_tech_stack', extra: ['category'] },
  taskStatuses: { table: 'ref_task_status', extra: ['category'] },
  taskTypes: { table: 'ref_task_type', extra: [] },
  taskPriorities: { table: 'ref_task_priority', extra: [] },
  paymentMethods: { table: 'ref_payment_method', extra: [] }, // WP11
  repoProviders: { table: 'ref_repo_provider', extra: [] },
  serverProviders: { table: 'ref_server_provider', extra: [] },
  registrars: { table: 'ref_registrar', extra: [] },
});

// Every row of a table in dropdown order, flagged active or not: the active ones fill the
// dropdowns, the inactive ones are kept apart so a record that still holds one can show it.
async function fetchTable({ table, extra }) {
  const cols = ['id', 'code', 'name', 'color', ...extra].join(', ');
  return db.query(`SELECT ${cols}, is_active AS isActive FROM ${table} ORDER BY sort_order ASC, name ASC`);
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
