'use strict';

/*
 * The Static Tables, one config per table. The engine (tables.repo.js, tables.service.js,
 * tables.routes.js and the screen public/js/sections/static-table.js) is generic: it reads
 * everything it needs from here. To add a table, add an entry below (and its migration, and its
 * page and tab in public/js/core/nav.js); to add a column, add it to `columns` (and its migration).
 *
 *   slug       the route (#tables/<slug>, /api/tables/<slug>) and the privilege screen `tables.<slug>`
 *   tab        the tab's label        title  the page title        item  one row's name ("Add Status")
 *   table      the ref_ table. Every table has id, name, sort_order and is_active
 *   columns    [{ key, label, type, ... }] in the order the dialog shows them
 *       type      'text' | 'select' (fixed `options`) | 'number' | 'bool' (Yes or No) | 'ref' (a row of
 *                 another table) | 'multi' (several rows, through a link table) | 'virtual' (worked out
 *                 by the service, never stored: shown in the list)
 *       required  the dialog and the API insist on a value
 *       max       text length (the column's length)         min, max   a number's range
 *       upper     text kept trimmed and in upper case (every code)
 *       unique    no two rows share the value (a name is always unique)
 *       scope     [keys] a unique value only has to be unique among rows with the same scope values
 *                 (a name within its category)
 *       options   a 'select''s fixed values
 *       ref       a 'ref''s ref_ table; `blank` is the empty choice's label ("Any");
 *                 NULL there means "any"
 *       junction  a 'multi''s link table { table, owner, value, ref }: none ticked means all
 *       list      true shows the column in the list (the list shows the demo's columns and the code,
 *                 four at most); everything else is in the row's dialog
 *       hint      a line under the field
 *       fixed     on a system row (is_system = 1) the value cannot change: 409 SYSTEM_ROW (its code and category)
 *       flag      a 'bool' shown in the list as a Yes pill (the environment types' Production)
 *   type 'color' is the row's colour: one of COLOURS (token names, never a hex value), picked from swatches
 *   order      ORDER BY (default: sort_order, name)
 *
 * Every table also has sort_order (the Sort Order field; a new row goes last when it is left empty), is_active
 * (Active) and is_system: a system row is one the code depends on, seeded by its package. It cannot be deleted
 * (409 SYSTEM_ROW) and its `fixed` columns cannot change; its name, colour, order and status can. Nothing in the API
 * makes a row a system row or stops it being one.
 *
 * Where a row is used is not configured: it is read from the database's declared foreign keys
 * (information_schema), so a later module's table is covered as soon as it declares its own. A
 * package that adds a link therefore declares a foreign key for it. `NOUNS` only names what the
 * referring table holds, in the message ("5 projects").
 */

const text = (key, label, extra = {}) => ({ key, label, type: 'text', ...extra });
const code = (max, extra = {}) => text('code', 'Code', { max, upper: true, unique: true, ...extra });
const select = (key, label, options, extra = {}) => ({ key, label, type: 'select', options, ...extra });
const ref = (key, label, table, extra = {}) => ({ key, label, type: 'ref', ref: table, ...extra });

const nameColumn = (label, max = 150, extra = {}) => text('name', label, { required: true, max, list: true, ...extra });

// the colours a row may take: token names, drawn the same in light and dark mode
const COLOURS = ['success', 'warning', 'info', 'error', 'brand', 'muted'];

const CATEGORY_LABEL = {
  planned: 'Planned', active: 'Active', on_hold: 'On Hold', completed: 'Completed', cancelled: 'Cancelled', legacy: 'Legacy',
  todo: 'To Do', in_progress: 'In Progress', done: 'Done',
  frontend: 'Frontend', backend: 'Backend', database: 'Database', hosting: 'Hosting',
};
const CATEGORY_HINT = 'The code reads the category, never the name: renaming is always safe.';

const codeColumn = () => code(30, { required: true, fixed: true, pattern: /^[A-Z0-9_]+$/, list: true, hint: 'Capital letters, digits and _ .' });
const colorColumn = () => ({ key: 'color', label: 'Colour', type: 'color', options: COLOURS, required: true, hint: 'A token, so it reads in light and dark mode.' });
const categoryColumn = (values) => select('category', 'Category', values.map((v) => ({ value: v, label: CATEGORY_LABEL[v] })), { required: true, fixed: true, list: true, hint: CATEGORY_HINT });

// a lookup table: name, code, its own columns, colour (WP2; the tables and their order as the demo draws them)
const lookup = (slug, tab, item, table, own = []) => ({
  slug, tab, title: tab, item, table,
  columns: [nameColumn('Name', 100), codeColumn(), ...own, colorColumn()],
});

const TABLES = [
  lookup('project-statuses', 'Project Statuses', 'Status', 'ref_project_status',
    [categoryColumn(['planned', 'active', 'on_hold', 'completed', 'cancelled', 'legacy'])]),
  lookup('project-types', 'Project Types', 'Type', 'ref_project_type'),
  lookup('engagement-types', 'Engagement Types', 'Engagement Type', 'ref_engagement_type'),
  lookup('environment-types', 'Environment Types', 'Environment Type', 'ref_environment_type',
    [{ key: 'is_production', label: 'Production', type: 'bool', list: true, flag: true, fixed: true, hint: 'Production (the vault\'s access rules read it)' }]),
  lookup('deployment-statuses', 'Deployment Statuses', 'Deployment Status', 'ref_deployment_status'),
  lookup('tech-stack', 'Tech Stack', 'Technology', 'ref_tech_stack',
    [categoryColumn(['frontend', 'backend', 'database', 'hosting'])]),
  lookup('task-statuses', 'Task Statuses', 'Status', 'ref_task_status',
    [categoryColumn(['todo', 'in_progress', 'done'])]),
  lookup('task-types', 'Task Types', 'Type', 'ref_task_type'),
  lookup('task-priorities', 'Task Priorities', 'Priority', 'ref_task_priority'),
  lookup('payment-methods', 'Payment Methods', 'Method', 'ref_payment_method'), // WP11
  lookup('repo-providers', 'Repo Providers', 'Repo Provider', 'ref_repo_provider'),
  lookup('server-providers', 'Server Providers', 'Server Provider', 'ref_server_provider'),
  lookup('registrars', 'Registrars', 'Registrar', 'ref_registrar'),
];

// what a table that refers to a static table holds, for "in use (5 projects)"; any other table is
// named from its own name ("5 project_x records")
const NOUNS = { invoice_payments: ['payment', 'payments'], project_repos: ['repo', 'repos'] }; // WP11
const nounFor = (table) => NOUNS[table] || [`${table.replace(/_/g, ' ')} record`, `${table.replace(/_/g, ' ')} records`];

const BY_SLUG = new Map(TABLES.map((t) => [t.slug, t]));

// "state_id" -> "state", "rate_ids" -> "rate": the alias a column's names are read under ("state_name", "rate_names")
const stem = (key) => key.replace(/_ids?$/, '');

module.exports = {
  TABLES,
  COLOURS,
  nounFor,
  bySlug: (slug) => BY_SLUG.get(slug) || null,
  stem,
};
