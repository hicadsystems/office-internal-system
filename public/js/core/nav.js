/*
 * Navigation catalogue: the one list of areas, modules, each module's tabs and
 * every page the router knows. The desktop rail, the module tabs, the phone
 * header, bottom bar and More sheet, the router and (later) the Ctrl K search
 * all read it, so a new screen is added here once.
 *
 *   AREAS     areas in rail order, each with its modules
 *   MODULES   every module, flat, with `href` (its first page, or soon/<key>)
 *   PAGES     every route pattern with its title, module, tab and screen id
 *   BOTTOM    the phone's bottom bar
 *
 * A module marked `soon` has no screens yet: it opens #soon/<key>, the
 * "Coming in a Later Release" page.
 *
 * Adding a module's screens: its pages here (with `screen` and `view`), its tabs in AREAS,
 * and its section files in js/sections/. The shell loads each page's `view` itself and checks
 * the person's privileges (core/access.js) for `screen` and `action`; nothing else is edited.
 */

/*
 * The Static Tables: the route tables/<slug>, the tab's label, the page title and the privilege screen
 * tables.<slug>, in the demo's order (WP2). Each is also in src/modules/tables/tables.config.js, where its columns
 * and rules live.
 */
export const TABLES = [
  { slug: 'project-statuses', tab: 'Project Statuses', title: 'Project Statuses' },
  { slug: 'project-types', tab: 'Project Types', title: 'Project Types' },
  { slug: 'engagement-types', tab: 'Engagement Types', title: 'Engagement Types' },
  { slug: 'environment-types', tab: 'Environment Types', title: 'Environment Types' },
  { slug: 'deployment-statuses', tab: 'Deployment Statuses', title: 'Deployment Statuses' },
  { slug: 'tech-stack', tab: 'Tech Stack', title: 'Tech Stack' },
  { slug: 'task-statuses', tab: 'Task Statuses', title: 'Task Statuses' },
  { slug: 'task-types', tab: 'Task Types', title: 'Task Types' },
  { slug: 'task-priorities', tab: 'Task Priorities', title: 'Task Priorities' },
  { slug: 'payment-methods', tab: 'Payment Methods', title: 'Payment Methods' }, // WP11
  { slug: 'repo-providers', tab: 'Repo Providers', title: 'Repo Providers' },
  { slug: 'server-providers', tab: 'Server Providers', title: 'Server Providers' },
  { slug: 'registrars', tab: 'Registrars', title: 'Registrars' },
];

// The rail, grouped by area. A module marked `soon` has no screens yet (its package builds them).
export const AREAS = [
  {
    key: 'work',
    label: 'Work',
    modules: [
      { key: 'dashboard', label: 'Dashboard', short: 'Home', icon: 'layout-dashboard', href: 'dashboard', tabs: [] },
      // WP3: projects, clients and works done
      { key: 'projects', label: 'Projects', short: 'Projects', icon: 'folder-kanban', href: 'projects', tabs: [] },
      { key: 'clients', label: 'Clients', short: 'Clients', icon: 'building-2', href: 'clients', tabs: [] },
      { key: 'works-done', label: 'Works Done', short: 'Works Done', icon: 'circle-check', href: 'works-done', tabs: [] },
      // WP8: the board, the list and My Tasks
      { key: 'tasks', label: 'Tasks', short: 'Tasks', icon: 'list-checks', href: 'tasks/board', tabs: [
        { route: 'tasks/board', label: 'Board', screen: 'tasks.board' },
        { route: 'tasks/list', label: 'List', screen: 'tasks.list' },
        { route: 'tasks/mine', label: 'My Tasks', screen: 'tasks.list' },
      ] },
      // WP9: Backlog and Sprints
      { key: 'sprints', label: 'Backlog and Sprints', short: 'Sprints', icon: 'iteration-ccw', href: 'sprints', tabs: [] },
      // WP10: My Time and Team Time
      { key: 'my-time', label: 'My Time', short: 'My Time', icon: 'timer', href: 'time/mine', tabs: [] },
      { key: 'team-time', label: 'Team Time', short: 'Team Time', icon: 'users-round', href: 'time/team', tabs: [] },
    ],
  },
  {
    key: 'hosting',
    label: 'Hosting',
    modules: [
      // WP4: servers and domains (a project's environments are a tab of its record)
      { key: 'servers', label: 'Servers', short: 'Servers', icon: 'server', href: 'servers', tabs: [] },
      { key: 'domains', label: 'Domains', short: 'Domains', icon: 'globe', href: 'domains', tabs: [] },
    ],
  },
  {
    key: 'vault',
    label: 'Vault',
    modules: [
      // WP6: what the person reaches, Company Secrets and the Offboarding Report; WP7: Import Passwords and the
      // restore drill with the key custodians (administrators)
      { key: 'vault', label: 'Vault', short: 'Vault', icon: 'key-round', href: 'vault', tabs: [
        { route: 'vault', label: 'My Secrets', screen: 'vault.secrets' },
        { route: 'vault/company', label: 'Company Secrets', screen: 'vault.company' },
        { route: 'vault/offboarding', label: 'Offboarding Report', screen: 'vault.offboarding' },
        { route: 'vault/import', label: 'Import Passwords', screen: 'imports.secrets' },
        { route: 'vault/operations', label: 'Restore Drill and Keys', screen: 'vault.operations' },
      ] },
    ],
  },
  {
    // WP11: administrators only (no billing privilege is ever granted to the Developer role)
    key: 'billing',
    label: 'Billing',
    modules: [
      { key: 'invoices', label: 'Invoices', short: 'Invoices', icon: 'receipt', href: 'billing/invoices', tabs: [] },
      { key: 'rates', label: 'Rates and Billing Details', short: 'Rates', icon: 'landmark', href: 'billing/rates', tabs: [] },
    ],
  },
  {
    key: 'administration',
    label: 'Administration',
    modules: [
      { key: 'users', label: 'Users', short: 'Users', icon: 'users', href: 'admin/users', tabs: [] },
      { key: 'roles', label: 'Roles', short: 'Roles', icon: 'shield-user', href: 'admin/roles', tabs: [] },
      { key: 'audit', label: 'Audit Trail', short: 'Audit', icon: 'history', href: 'admin/audit', tabs: [] },
      // WP5: clients, projects and servers from Excel (administrators only)
      { key: 'imports', label: 'Imports', short: 'Imports', icon: 'file-up', href: 'admin/imports', tabs: [] },
      // one tab and page per table (TABLES above); each is its own privilege, screen tables.<slug>
      { key: 'tables', label: 'Static Tables', short: 'Tables', icon: 'database', soon: true, tabs: [] },
      { key: 'settings', label: 'Settings', short: 'Settings', icon: 'sliders-horizontal', href: 'admin/settings', tabs: [] },
    ],
  },
];

// the Static Tables module's tabs, one per table; it opens its first table once there is one
{
  const tables = AREAS.flatMap((a) => a.modules).find((m) => m.key === 'tables');
  tables.tabs = TABLES.map((t) => ({ route: `tables/${t.slug}`, label: t.tab, screen: `tables.${t.slug}` }));
  if (TABLES.length) {
    tables.href = `tables/${TABLES[0].slug}`;
    delete tables.soon;
  }
}

export const MODULES = AREAS.flatMap((area) =>
  area.modules.map((m) => ({ tabs: [], ...m, area: area.key, href: (!m.soon && m.href) || `soon/${m.key}` }))
);

export function findModule(key) {
  return MODULES.find((m) => m.key === key) || null;
}

/*
 * Every route. `pattern` segments starting with ':' are parameters.
 *   module    the module highlighted in the rail
 *   tab       the module tab highlighted (a record or form keeps its list's tab)
 *   title     page title (string, or a function of the params)
 *   subtitle  one line under the title (hidden on phones)
 *   short     the phone header's title (defaults to the module's short name)
 *   back      a route: the phone header shows a back arrow to it instead of the crest
 *   screen    the screen id (module.screen): the privilege key, with `action`
 *   action    the privilege needed to open the page (default 'view')
 *   open      true: every signed-in person may open the page, whatever their role (the User Guide)
 *   view      { file, mount, props }: the section file in js/sections/, the function it
 *             exports to draw the page (mount(outlet, { params, query, info, ...props })),
 *             and extra options for it. The shell imports it when the page opens.
 */
export const PAGES = [
  { pattern: 'dashboard', module: 'dashboard', title: 'Dashboard', subtitle: 'The office at a glance', short: 'Home', screen: 'dashboard.home', view: { file: 'dashboard.js', mount: 'mountDashboard' } },
  // WP3: projects, a project's record (its tab in the path), clients and works done
  { pattern: 'projects', module: 'projects', title: 'Projects', subtitle: 'Every project from planned to delivered; Works Done lists the completed ones', short: 'Projects', screen: 'projects.list', view: { file: 'projects.js', mount: 'mountProjects' } },
  { pattern: 'projects/:id', module: 'projects', title: 'Project', short: 'Project', back: 'projects', screen: 'projects.list', view: { file: 'project-record.js', mount: 'mountProjectRecord' } },
  { pattern: 'projects/:id/:tab', module: 'projects', title: 'Project', short: 'Project', back: 'projects', screen: 'projects.list', view: { file: 'project-record.js', mount: 'mountProjectRecord' } },
  { pattern: 'clients', module: 'clients', title: 'Clients', subtitle: 'The companies we build for, and who to talk to there', short: 'Clients', screen: 'projects.clients', view: { file: 'clients.js', mount: 'mountClients' } },
  { pattern: 'works-done', module: 'works-done', title: 'Works Done', subtitle: 'Every completed project, newest first: the list we show prospective clients', short: 'Works Done', screen: 'projects.works-done', view: { file: 'works-done.js', mount: 'mountWorksDone' } },
  // WP4: servers, a server's record and domains
  { pattern: 'servers', module: 'servers', title: 'Servers', subtitle: 'The VPSs and hosting accounts projects share; their credentials live once, in the vault', short: 'Servers', screen: 'hosting.servers', view: { file: 'servers.js', mount: 'mountServers' } },
  { pattern: 'servers/:id', module: 'servers', title: 'Server', short: 'Server', back: 'servers', screen: 'hosting.servers', view: { file: 'servers.js', mount: 'mountServerRecord' } },
  // WP6: the vault (a project's and a server's secrets are on their records)
  { pattern: 'vault', module: 'vault', tab: 'vault', title: 'Vault', subtitle: 'The secrets you reach. Values stay hidden until you reveal one, and every reveal is recorded.', short: 'Vault', screen: 'vault.secrets', view: { file: 'vault.js', mount: 'mountVault' } },
  { pattern: 'vault/company', module: 'vault', tab: 'vault/company', title: 'Company Secrets', subtitle: 'Accounts tied to no project: the registrar, the cloud root, the app stores. Administrators only.', short: 'Company', screen: 'vault.company', view: { file: 'vault.js', mount: 'mountCompanySecrets' } },
  { pattern: 'vault/offboarding', module: 'vault', tab: 'vault/offboarding', title: 'Offboarding Report', subtitle: 'When someone leaves: every secret they revealed, as a checklist of passwords to change', short: 'Offboarding', screen: 'vault.offboarding', view: { file: 'vault-offboarding.js', mount: 'mountOffboarding' } },
  // WP7: the one-time password import and the restore drill with the key custodians (administrators)
  { pattern: 'vault/import', module: 'vault', tab: 'vault/import', title: 'Import Passwords', subtitle: 'The one-time move of the passwords kept in spreadsheets into the vault', short: 'Import', screen: 'imports.secrets', action: 'add', view: { file: 'vault-ops.js', mount: 'mountVaultImport' } },
  { pattern: 'vault/operations', module: 'vault', tab: 'vault/operations', title: 'Restore Drill and Keys', subtitle: 'Proof that a backup can be read, and who holds the offline copies of the master key', short: 'Drill and Keys', screen: 'vault.operations', view: { file: 'vault-ops.js', mount: 'mountVaultOperations' } },
  // WP8: tasks (a task opens in its dialog: ?open=<id> on the list)
  { pattern: 'tasks/board', module: 'tasks', tab: 'tasks/board', title: 'Tasks', subtitle: 'The board: each project\'s tasks by status', short: 'Board', screen: 'tasks.board', view: { file: 'tasks.js', mount: 'mountTaskBoard' } },
  { pattern: 'tasks/list', module: 'tasks', tab: 'tasks/list', title: 'Tasks', subtitle: 'Every task, 10 a page, filtered your way', short: 'Tasks', screen: 'tasks.list', view: { file: 'tasks.js', mount: 'mountTaskList' } },
  { pattern: 'tasks/mine', module: 'tasks', tab: 'tasks/mine', title: 'My Tasks', subtitle: 'Assigned to you and not done, soonest first', short: 'My Tasks', screen: 'tasks.list', view: { file: 'tasks.js', mount: 'mountMyTasks' } },
  // WP9: Backlog and Sprints (a sprint opens in its dialog)
  { pattern: 'sprints', module: 'sprints', title: 'Backlog and Sprints', subtitle: 'A project\'s active sprint, its planned sprints and its backlog', short: 'Sprints', screen: 'sprints.backlog', view: { file: 'sprints.js', mount: 'mountBacklog' } },
  // WP10: My Time (the week, the timer, Log Time) and Team Time
  { pattern: 'time/mine', module: 'my-time', title: 'My Time', subtitle: 'Your week, from Monday: each day\'s time, the timer and Log Time', short: 'My Time', screen: 'time.mine', view: { file: 'time.js', mount: 'mountMyTime' } },
  { pattern: 'time/team', module: 'team-time', title: 'Team Time', subtitle: 'The time logged on the projects you lead; administrators see everyone\'s', short: 'Team Time', screen: 'time.team', view: { file: 'time.js', mount: 'mountTeamTime' } },
  // WP11: invoices (one opens in its dialog: ?open=<id>; the dashboard's ?filter=outstanding or overdue) and the rates
  { pattern: 'billing/invoices', module: 'invoices', title: 'Invoices', subtitle: 'Drafted from logged time and fixed lines; an issued invoice never changes', short: 'Invoices', screen: 'billing.invoices', view: { file: 'billing-invoices.js', mount: 'mountInvoices' } },
  { pattern: 'billing/rates', module: 'rates', title: 'Rates and Billing Details', subtitle: 'Who an invoice is addressed to, where it is e-mailed, and the hourly rates with their history', short: 'Rates', screen: 'billing.rates', view: { file: 'billing-rates.js', mount: 'mountRates' } },
  { pattern: 'domains', module: 'domains', title: 'Domains', subtitle: 'Domain names and the SSL certificates renewed by hand, soonest first', short: 'Domains', screen: 'hosting.domains', view: { file: 'domains.js', mount: 'mountDomains' } },
  ...TABLES.map((t) => ({
    pattern: `tables/${t.slug}`,
    module: 'tables',
    tab: `tables/${t.slug}`,
    title: t.title,
    subtitle: 'Values the other screens pick from. Never deleted while in use: made inactive instead.',
    short: t.tab,
    screen: `tables.${t.slug}`,
    view: { file: 'static-table.js', mount: 'mountStaticTable', props: { slug: t.slug } },
  })),
  { pattern: 'admin/users', module: 'users', title: 'Manage Users', subtitle: 'Accounts that can sign in', short: 'Users', screen: 'admin.users', view: { file: 'admin-users.js', mount: 'mountAdminUsers' } },
  { pattern: 'admin/roles', module: 'roles', title: 'Manage Roles', subtitle: 'What each role may open and change', short: 'Roles', screen: 'admin.roles', view: { file: 'admin-roles.js', mount: 'mountAdminRoles' } },
  { pattern: 'admin/audit', module: 'audit', title: 'Audit Trail', subtitle: 'Every action and change, newest first', short: 'Audit', screen: 'admin.audit', view: { file: 'admin-audit.js', mount: 'mountAdminAudit' } },
  // WP5: one page for the three imports; it opens with imports.clients add (each type's own grant picks its tab)
  { pattern: 'admin/imports', module: 'imports', title: 'Imports', subtitle: 'Load clients, projects and servers from Excel. Every row is checked before anything is saved.', short: 'Imports', screen: 'imports.clients', action: 'add', view: { file: 'admin-imports.js', mount: 'mountImports' } },
  { pattern: 'admin/settings', module: 'settings', title: 'Settings', subtitle: 'Values the business may change', short: 'Settings', screen: 'admin.settings', view: { file: 'admin-settings.js', mount: 'mountAdminSettings' } },
  // G1: the User Guide, open to every signed-in person (`open`); the server cuts what it sends to their privileges
  { pattern: 'guide', title: 'User Guide', subtitle: 'How to use the Office Internal System, cut to what your role may do', short: 'User Guide', screen: 'guide', open: true, view: { file: 'guide.js', mount: 'mountGuide' } },
  { pattern: 'guide/:section', title: 'User Guide', short: 'User Guide', back: 'guide', screen: 'guide', open: true, view: { file: 'guide.js', mount: 'mountGuide' } },
  {
    // "Coming in a Later Release" (drawn by the shell; shown to full-access roles only)
    pattern: 'soon/:key',
    module: (p) => p.key,
    title: (p) => (findModule(p.key) || { label: 'Module' }).label,
    screen: 'soon',
  },
];

// the phone's bottom bar; an item shows when its page may be opened (More always shows)
// (Projects, Tasks and the Vault join it as their packages arrive; D1 sets the final five)
export const BOTTOM = [
  { key: 'dashboard', label: 'Home', icon: 'house', href: 'dashboard' },
  { key: 'projects', label: 'Projects', icon: 'folder-kanban', href: 'projects' },
  { key: 'tasks', label: 'Tasks', icon: 'list-checks', href: 'tasks/board' },
  { key: 'vault', label: 'Vault', icon: 'key-round', href: 'vault' },
  { key: 'more', label: 'More', icon: 'layout-grid' },
];

/** Splits "#a/b?x=1" into its clean path, segments and query. */
export function parseHash(hash) {
  const clean = String(hash || '').replace(/^#\/?/, '').trim() || 'dashboard';
  const [path, queryPart] = clean.split('?');
  return { path, segments: path.split('/').filter(Boolean), query: Object.fromEntries(new URLSearchParams(queryPart || '')) };
}

/** Matches one pattern ("projects/:id") against a path: its params, or null. */
export function matchPattern(pattern, path) {
  const segments = String(path || '').split('/').filter(Boolean);
  const parts = pattern.split('/').filter(Boolean);
  if (parts.length !== segments.length) return null;
  const params = {};
  for (let i = 0; i < parts.length; i += 1) {
    if (parts[i].startsWith(':')) params[parts[i].slice(1)] = decodeURIComponent(segments[i]);
    else if (parts[i] !== segments[i]) return null;
  }
  return params;
}

/** Matches a route path against PAGES: { page, params } or null. */
export function matchPage(path) {
  for (const page of PAGES) {
    const params = matchPattern(page.pattern, path);
    if (params) return { page, params };
  }
  return null;
}

const resolve = (v, params) => (typeof v === 'function' ? v(params) : v);

/**
 * Everything the shell needs to draw a page: its module, tabs, titles and back link.
 * `path` is the hash path ("projects/12").
 */
export function describe(path) {
  const hit = matchPage(path);
  if (!hit) return null;
  const { page, params } = hit;
  const moduleKey = resolve(page.module, params);
  const mod = findModule(moduleKey);
  const title = resolve(page.title, params);
  return {
    path,
    page,
    params,
    module: mod,
    tabs: mod ? mod.tabs : [],
    tab: page.tab || null,
    title,
    subtitle: resolve(page.subtitle, params) || '',
    short: resolve(page.short, params) || (mod ? mod.short : title),
    back: page.back || null,
    screen: page.screen,
  };
}

/** Which bottom bar item a page belongs to on a phone. */
export function bottomKeyFor(info) {
  if (!info) return 'more';
  if (info.path === 'dashboard') return 'dashboard';
  const key = info.module && info.module.key;
  if (['projects', 'tasks', 'vault'].includes(key)) return key;
  return 'more';
}
