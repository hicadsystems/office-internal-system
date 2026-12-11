'use strict';

/*
 * A project in any response (CONVENTIONS.md, API): { id, name, logoUrl, taskPrefix }. Every package puts a project (on
 * a task, a sprint, a time entry, an invoice line, an environment, a search result) in its answers through this one
 * helper, and every screen hands it to the shared avatar component (public/js/ui/avatar.js, `avatar({ project })`), so
 * the logo shows wherever the project does (owner, 10/12/2026; built in WP3).
 *
 *   projectDto(row)                          from a projects row: id, name, task_prefix, logo_file, logo_updated_at
 *   projectDto(row, { prefix: 'project_' })  from columns aliased project_id, project_name, project_task_prefix, ...
 *   logoUrl(id, logoFile, logoUpdatedAt)     '/api/projects/7/logo?v=1733830000123', or null without a logo
 *
 * The URL carries the logo's version, so a new logo shows at once. It never carries the file's name: the logo is
 * served only to signed-in users by GET /api/projects/:id/logo (src/modules/projects). A repo that selects a project
 * for a response selects PROJECT_COLUMNS (or the same columns under a prefix).
 */

const PROJECT_COLUMNS = 'p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at';

function versionOf(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  const t = d.getTime();
  return Number.isNaN(t) ? null : t;
}

function logoUrl(id, logoFile, logoUpdatedAt) {
  if (!id || !logoFile) return null;
  const v = versionOf(logoUpdatedAt);
  return `/api/projects/${Number(id)}/logo${v ? `?v=${v}` : ''}`;
}

function projectDto(row, { prefix = '' } = {}) {
  if (!row) return null;
  const get = (name) => row[`${prefix}${name}`];
  const id = get('id');
  if (id === null || id === undefined) return null;
  return {
    id: Number(id),
    name: get('name') || '',
    taskPrefix: get('task_prefix') || null,
    logoUrl: logoUrl(id, get('logo_file'), get('logo_updated_at')),
  };
}

module.exports = { projectDto, logoUrl, PROJECT_COLUMNS };
