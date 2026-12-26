'use strict';

/*
 * The SQL the imports read (WP5): what a file's rows are checked against. Each list is small (the clients, servers,
 * task prefixes, users and four lookup tables), so a review reads each once and checks every row against it in
 * memory. `?` placeholders only. The rows themselves are written by the owning modules' repos (projects.repo.js,
 * hosting.repo.js), inside the import's one transaction, so an imported record is the same row New Client, New Project
 * and New Server write.
 *
 * Pass `conn` inside the import's transaction, so the check and the writes see the same data.
 */
const db = require('../../db');

/** Every client's id and name. */
async function clients(conn = null) {
  return db.query('SELECT id, name FROM clients ORDER BY id', [], conn);
}

/** Every server's name. */
async function serverNames(conn = null) {
  return db.query('SELECT id, name FROM servers ORDER BY id', [], conn);
}

/** Every task prefix in use, with its project (a deleted project's prefix stays taken: the key is unique). */
async function taskPrefixes(conn = null) {
  return db.query('SELECT id, name, task_prefix FROM projects WHERE task_prefix IS NOT NULL', [], conn);
}

/** Every account: a lead is matched by username and must be active. */
async function users(conn = null) {
  return db.query('SELECT id, username, full_name, is_active FROM users ORDER BY id', [], conn);
}

/** Project statuses, with their category (the code reads the category, never the name). */
async function projectStatuses(conn = null) {
  return db.query('SELECT id, code, name, category, is_active FROM ref_project_status ORDER BY sort_order, id', [], conn);
}

/** Project types. */
async function projectTypes(conn = null) {
  return db.query('SELECT id, code, name, is_active FROM ref_project_type ORDER BY sort_order, id', [], conn);
}

/** Engagement types. */
async function engagementTypes(conn = null) {
  return db.query('SELECT id, code, name, is_active FROM ref_engagement_type ORDER BY sort_order, id', [], conn);
}

/** Server providers. */
async function serverProviders(conn = null) {
  return db.query('SELECT id, code, name, is_active FROM ref_server_provider ORDER BY sort_order, id', [], conn);
}

module.exports = { clients, serverNames, serverProviders, taskPrefixes, users, projectStatuses, projectTypes, engagementTypes };
