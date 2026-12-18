'use strict';

/*
 * Search (WP5): the rules. "What runs on this server?" in one search.
 *
 *   search(q, can)   q: 2 characters at least (422 otherwise), at most 100 kept; can(screen, action) the person's
 *                    privileges (req.can). Resolves { q, results } with the results in a fixed order of kinds, at most
 *                    SEARCH_LIMIT of each, and only the kinds the person may view:
 *
 *   kind          found by                      who may see it (view)                             opens
 *   project       name, task prefix             projects.list                                     #projects/:id
 *   client        name                          projects.clients                                  #clients?open=:id
 *   server        name, IP or panel URL         hosting.servers                                   #servers/:id
 *   environment   URL                           projects.environments and projects.list           #projects/:id/environments
 *   domain        name                          hosting.domains                                   #domains?open=:id
 *   repo          URL                           projects.list                                     #projects/:id/repos
 *   task          key (FLT-42), title           tasks.board or tasks.list (WP8)                   #tasks/list?open=:id
 *
 * A project travels as projectDto (its logo), on a project, an environment and a repo. A server's result names the
 * projects that run on it only for a person who may view projects. The vault is never searched.
 */
const repo = require('./search.repo');
const { projectDto } = require('../../shared/project');
const { validationError } = require('../../shared/errors');

const MIN_LENGTH = 2;
const MAX_LENGTH = 100;
const SEARCH_LIMIT = 5;

// the screens the search reads (the route is open to anyone who may view one of them)
const SCREENS = ['projects.list', 'projects.clients', 'hosting.servers', 'projects.environments', 'hosting.domains', 'tasks.board', 'tasks.list'];

const projectOf = (r) => projectDto(r, { prefix: 'project_' });

const KINDS = [
  {
    kind: 'project',
    may: (can) => can('projects.list', 'view'),
    find: repo.projects,
    dto: (r) => ({
      kind: 'project',
      id: r.id,
      label: r.name,
      project: projectDto(r),
      client: r.client_name || null,
      status: r.status_name,
    }),
  },
  {
    kind: 'client',
    may: (can) => can('projects.clients', 'view'),
    find: repo.clients,
    dto: (r) => ({ kind: 'client', id: r.id, label: r.name }),
  },
  {
    kind: 'server',
    may: (can) => can('hosting.servers', 'view'),
    find: repo.servers,
    dto: (r, can) => ({
      kind: 'server',
      id: r.id,
      label: r.name,
      address: r.address,
      // what runs on it, for a person who may view projects
      runs: can('projects.list', 'view') ? String(r.project_names || '').split('\n').filter(Boolean) : null,
    }),
  },
  {
    kind: 'environment',
    may: (can) => can('projects.environments', 'view') && can('projects.list', 'view'),
    find: repo.environments,
    dto: (r) => ({
      kind: 'environment',
      id: r.id,
      label: r.url,
      type: r.type_name,
      lifecycle: r.lifecycle,
      project: projectOf(r),
      server: { id: r.server_id, name: r.server_name },
    }),
  },
  {
    kind: 'domain',
    may: (can) => can('hosting.domains', 'view'),
    find: repo.domains,
    dto: (r) => ({ kind: 'domain', id: r.id, label: r.name, expiryDate: r.expiry_date || null }),
  },
  {
    kind: 'repo',
    may: (can) => can('projects.list', 'view'),
    find: repo.repos,
    dto: (r) => ({ kind: 'repo', id: r.id, label: r.url, provider: r.provider, project: projectOf(r) }),
  },
  {
    // WP8: a task by its key or title, for a person who may view the board or the list
    kind: 'task',
    may: (can) => can('tasks.board', 'view') || can('tasks.list', 'view'),
    find: repo.tasks,
    dto: (r) => ({
      kind: 'task',
      id: r.id,
      key: `${r.project_task_prefix}-${r.number}`,
      label: r.title,
      status: r.status_name,
      done: r.status_category === 'done',
      project: projectOf(r),
    }),
  },
];

async function search(raw, can) {
  const q = String(raw ?? '').trim().slice(0, MAX_LENGTH);
  if (q.length < MIN_LENGTH) {
    throw validationError(`Type ${MIN_LENGTH} characters or more.`, { q: `Type ${MIN_LENGTH} characters or more.` });
  }
  const allowed = KINDS.filter((k) => k.may(can));
  const found = await Promise.all(allowed.map((k) => k.find(q, SEARCH_LIMIT)));
  const results = allowed.flatMap((k, i) => found[i].map((r) => k.dto(r, can)));
  return { q, results };
}

module.exports = { search, SCREENS, SEARCH_LIMIT, MIN_LENGTH };
