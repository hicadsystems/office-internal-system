'use strict';

/*
 * All SQL of the search (WP5). One query per kind of record, each with MySQL LIKE on the fields the plan names, `?`
 * placeholders only, at most `limit` rows. Every kind is ordered the same way: an exact match first, then a match at
 * the start, then by name. A soft-deleted project, and everything hanging off one, is never found. Nothing here reads
 * the vault.
 *
 * `term` is the search as typed (trimmed); `like` is the same with LIKE's own characters (\ % _) escaped.
 */
const db = require('../../db');

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);

// a project as projectDto reads it, under the prefix project_
const PROJECT_AS = `p.id AS project_id, p.name AS project_name, p.task_prefix AS project_task_prefix,
       p.logo_file AS project_logo_file, p.logo_updated_at AS project_logo_updated_at`;

const contains = (column) => `${column} LIKE CONCAT('%', ?, '%')`;
const ranked = (column) => `(${column} = ?) DESC, (${column} LIKE CONCAT(?, '%')) DESC`;

/** Projects by name or task prefix. A Legacy stub is left out, as every list leaves it out. */
async function projects(term, limit) {
  const like = escapeLike(term);
  return db.query(
    `SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at, c.name AS client_name,
            s.name AS status_name, s.category AS status_category
       FROM projects p
       JOIN ref_project_status s ON s.id = p.status_id
       LEFT JOIN clients c ON c.id = p.client_id
      WHERE p.deleted_at IS NULL AND s.category <> 'legacy'
        AND (${contains('p.name')} OR ${contains('p.task_prefix')})
      ORDER BY (p.task_prefix = ?) DESC, ${ranked('p.name')}, p.name, p.id
      LIMIT ?`,
    [like, like, term, term, like, limit]
  );
}

/** Clients by name. */
async function clients(term, limit) {
  const like = escapeLike(term);
  return db.query(
    `SELECT c.id, c.name FROM clients c
      WHERE ${contains('c.name')}
      ORDER BY ${ranked('c.name')}, c.name, c.id
      LIMIT ?`,
    [like, term, like, limit]
  );
}

/**
 * Servers by name or by IP or panel URL, each with the projects that run on it: the projects of its active
 * environments (as the Servers page's What Runs Here).
 */
async function servers(term, limit) {
  const like = escapeLike(term);
  return db.query(
    `SELECT s.id, s.name, s.address,
            (SELECT GROUP_CONCAT(DISTINCT p.name ORDER BY p.name SEPARATOR '\n') FROM environments e
               JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
              WHERE e.server_id = s.id AND e.lifecycle = 'active') AS project_names
       FROM servers s
      WHERE ${contains('s.name')} OR ${contains('s.address')}
      ORDER BY (s.address = ?) DESC, ${ranked('s.name')}, s.name, s.id
      LIMIT ?`,
    [like, like, term, term, like, limit]
  );
}

/** Environments by URL, active ones first, each with its project, type and server. */
async function environments(term, limit) {
  const like = escapeLike(term);
  return db.query(
    `SELECT e.id, e.url, e.lifecycle, t.name AS type_name, sv.id AS server_id, sv.name AS server_name, ${PROJECT_AS}
       FROM environments e
       JOIN projects p ON p.id = e.project_id AND p.deleted_at IS NULL
       JOIN ref_environment_type t ON t.id = e.environment_type_id
       JOIN servers sv ON sv.id = e.server_id
      WHERE ${contains('e.url')}
      ORDER BY e.lifecycle = 'decommissioned', ${ranked('e.url')}, e.url, e.id
      LIMIT ?`,
    [like, term, like, limit]
  );
}

/** Domains by name, with their expiry date. */
async function domains(term, limit) {
  const like = escapeLike(term);
  return db.query(
    `SELECT d.id, d.name, d.expiry_date FROM domains d
      WHERE ${contains('d.name')}
      ORDER BY ${ranked('d.name')}, d.name, d.id
      LIMIT ?`,
    [like, term, like, limit]
  );
}

/** Code repositories by URL, each with its project. */
async function repos(term, limit) {
  const like = escapeLike(term);
  return db.query(
    `SELECT r.id, r.url, rp.name AS provider, r.label, ${PROJECT_AS}
       FROM project_repos r
       JOIN ref_repo_provider rp ON rp.id = r.provider_id
       JOIN projects p ON p.id = r.project_id AND p.deleted_at IS NULL
      WHERE ${contains('r.url')}
      ORDER BY ${ranked('r.url')}, r.is_primary DESC, r.url, r.id
      LIMIT ?`,
    [like, term, like, limit]
  );
}

/**
 * Tasks (WP8) by key (FLT-42, or its start) and title, each with its project. A deleted task, and every task of a
 * deleted project, is never found. Ordered: the key exactly, then a key or title starting with the term, then newest.
 */
async function tasks(term, limit) {
  const like = escapeLike(term);
  return db.query(
    `SELECT t.id, t.number, t.title, st.name AS status_name, st.category AS status_category, ${PROJECT_AS}
       FROM tasks t
       JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
       JOIN ref_task_status st ON st.id = t.status_id
      WHERE t.deleted_at IS NULL
        AND (CONCAT(p.task_prefix, '-', t.number) LIKE CONCAT(?, '%') OR ${contains('t.title')})
      ORDER BY (CONCAT(p.task_prefix, '-', t.number) = ?) DESC, (t.title LIKE CONCAT(?, '%')) DESC, t.id DESC
      LIMIT ?`,
    [like, like, term, like, limit]
  );
}

module.exports = { projects, clients, servers, environments, domains, repos, tasks };
