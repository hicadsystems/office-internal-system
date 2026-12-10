/*
 * The shell: the rail grouped by area, the top bar with Ctrl K, the module's tabs, the phone header, bottom bar and
 * More sheet, the router, the theme, the demo bar, the banners and the guide's Ctrl+H panel. As public/js/shell/.
 */
const AREAS = [
  { key: 'work', label: 'Work', modules: [
    { key: 'dashboard', label: 'Dashboard', short: 'Home', icon: 'layout-dashboard', href: 'dashboard' },
    { key: 'projects', label: 'Projects', short: 'Projects', icon: 'folder-kanban', href: 'projects', screen: 'projects.list' },
    { key: 'clients', label: 'Clients', short: 'Clients', icon: 'building-2', href: 'clients', screen: 'projects.clients' },
    { key: 'works-done', label: 'Works Done', short: 'Works Done', icon: 'circle-check', href: 'works-done', screen: 'projects.works-done' },
    { key: 'tasks', label: 'Tasks', short: 'Tasks', icon: 'list-checks', href: 'tasks/board', screen: 'tasks.board' },
    { key: 'sprints', label: 'Backlog and Sprints', short: 'Sprints', icon: 'iteration-ccw', href: 'sprints', screen: 'sprints.backlog' },
    { key: 'my-time', label: 'My Time', short: 'My Time', icon: 'timer', href: 'time/mine', screen: 'time.mine' },
    { key: 'team-time', label: 'Team Time', short: 'Team Time', icon: 'users-round', href: 'time/team', screen: 'time.team' },
  ] },
  { key: 'hosting', label: 'Hosting', modules: [
    { key: 'servers', label: 'Servers', short: 'Servers', icon: 'server', href: 'servers', screen: 'hosting.servers' },
    { key: 'domains', label: 'Domains', short: 'Domains', icon: 'globe', href: 'domains', screen: 'hosting.domains' },
  ] },
  { key: 'vault', label: 'Vault', modules: [
    { key: 'vault', label: 'Vault', short: 'Vault', icon: 'key-round', href: 'vault', screen: 'vault.secrets' },
  ] },
  // only administrators see Billing: no billing privilege is ever granted to the Developer role
  { key: 'billing', label: 'Billing', modules: [
    { key: 'invoices', label: 'Invoices', short: 'Invoices', icon: 'receipt', href: 'billing/invoices', screen: 'billing.invoices' },
    { key: 'rates', label: 'Rates and Billing Details', short: 'Rates', icon: 'landmark', href: 'billing/rates', screen: 'billing.rates' },
  ] },
  { key: 'admin', label: 'Administration', modules: [
    { key: 'users', label: 'Users', short: 'Users', icon: 'users', href: 'admin/users', screen: 'admin.users' },
    { key: 'roles', label: 'Roles', short: 'Roles', icon: 'shield-user', href: 'admin/roles', screen: 'admin.roles' },
    { key: 'audit', label: 'Audit Trail', short: 'Audit', icon: 'history', href: 'admin/audit', screen: 'admin.audit' },
    { key: 'imports', label: 'Imports', short: 'Imports', icon: 'file-up', href: 'admin/imports', screen: 'imports.clients' },
    { key: 'tables', label: 'Static Tables', short: 'Tables', icon: 'database', href: `tables/${STATIC[0].slug}`, screen: `tables.${STATIC[0].slug}` },
    { key: 'settings', label: 'Settings', short: 'Settings', icon: 'sliders-horizontal', href: 'admin/settings', screen: 'admin.settings' },
  ] },
];
const MODULES = AREAS.flatMap((a) => a.modules.map((m) => ({ ...m, area: a.key })));
const moduleVisible = (m) => !m.screen || can(m.screen);
const moduleHref = (m) => (m.soon ? `soon/${m.key}` : m.href);
// the module tabs (desktop strip, phone chips): only Static Tables has more than one page in D1's scope
const MODULE_TABS = {
  tables: STATIC.map((t) => ({ route: `tables/${t.slug}`, label: t.tab })),
  tasks: [{ route: 'tasks/board', label: 'Board' }, { route: 'tasks/list', label: 'List' }, { route: 'tasks/mine', label: 'My Tasks' }],
  vault: [{ route: 'vault', label: 'My Secrets' }, { route: 'vault/company', label: 'Company Secrets', screen: 'vault.company' }, { route: 'vault/offboarding', label: 'Offboarding Report', screen: 'vault.offboarding' }, { route: 'vault/import', label: 'Import Passwords', screen: 'imports.secrets' }, { route: 'vault/operations', label: 'Restore Drill and Keys', screen: 'vault.operations' }],
};
const BOTTOM = [
  { key: 'dashboard', label: 'Home', icon: 'house', href: 'dashboard' },
  { key: 'projects', label: 'Projects', icon: 'folder-kanban', href: 'projects' },
  { key: 'tasks', label: 'Tasks', icon: 'list-checks', href: 'tasks/board' },
  { key: 'vault', label: 'Vault', icon: 'key-round', href: 'vault' },
  { key: 'more', label: 'More', icon: 'layout-grid' },
];

/* ---- routes: pattern → [module key, title, view function name, short (phone title), back] ---- */
const ROUTES = [
  ['dashboard', 'dashboard', 'Dashboard', 'viewDashboard'],
  ['projects', 'projects', 'Projects', 'viewProjects'],
  ['projects/new', 'projects', 'Projects', 'viewProjects'],
  ['projects/:id', 'projects', null, 'viewProject', null, 'projects'],
  ['projects/:id/:tab', 'projects', null, 'viewProject', null, 'projects'],
  ['clients', 'clients', 'Clients', 'viewClients'],
  ['works-done', 'works-done', 'Works Done', 'viewWorksDone'],
  ['servers', 'servers', 'Servers', 'viewServers'],
  ['servers/:id', 'servers', null, 'viewServer', null, 'servers'],
  ['domains', 'domains', 'Domains', 'viewDomains'],
  ['admin/users', 'users', 'Manage Users', 'viewUsers', 'Users'],
  ['admin/roles', 'roles', 'Manage Roles', 'viewRoles', 'Roles'],
  ['admin/audit', 'audit', 'Audit Trail', 'viewAudit', 'Audit'],
  ['admin/settings', 'settings', 'Settings', 'viewSettings'],
  ['tables/:slug', 'tables', null, 'viewStaticTable'],
  ['tasks/board', 'tasks', 'Tasks', 'viewBoard', 'Board'],
  ['tasks/list', 'tasks', 'Tasks', 'viewTaskList', 'Tasks'],
  ['tasks/mine', 'tasks', 'My Tasks', 'viewMyTasks'],
  ['vault', 'vault', 'Vault', 'viewVault'],
  ['vault/company', 'vault', 'Company Secrets', 'viewCompanySecrets', 'Company'],
  ['vault/offboarding', 'vault', 'Offboarding Report', 'viewOffboarding', 'Offboarding'],
  ['vault/import', 'vault', 'Import Passwords', 'viewVaultImport', 'Import'],
  ['vault/operations', 'vault', 'Restore Drill and Keys', 'viewVaultOps', 'Drill and Keys'],
  ['admin/imports', 'imports', 'Imports', 'viewImports', 'Imports'],
  ['emails', null, 'E-mails the System Sends', 'viewEmails', 'E-mails'],
  ['emails/:id', null, 'E-mails the System Sends', 'viewEmails', 'E-mails', 'emails'],
  ['sprints', 'sprints', 'Backlog and Sprints', 'viewBacklog', 'Sprints'],
  ['time/mine', 'my-time', 'My Time', 'viewMyTime'],
  ['time/team', 'team-time', 'Team Time', 'viewTeamTime'],
  ['billing/invoices', 'invoices', 'Invoices', 'viewInvoices'],
  ['billing/rates', 'rates', 'Rates and Billing Details', 'viewRates', 'Rates'],
  ['guide', null, 'User Guide', 'viewGuide'],
  ['offline', null, 'Offline', 'viewOfflinePage'],
  ['soon/:key', null, null, 'viewSoon'],
];
function matchRoute(path) {
  const seg = path.split('/').filter(Boolean);
  for (const [pattern, mod, title, view, short, back] of ROUTES) {
    const parts = pattern.split('/');
    if (parts.length !== seg.length) continue;
    const params = {};
    if (parts.every((p, i) => (p.startsWith(':') ? ((params[p.slice(1)] = decodeURIComponent(seg[i])), true) : p === seg[i]))) {
      return { pattern, module: mod || (params.key) || null, title, view, short, back, params };
    }
  }
  return null;
}
const currentPath = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard');
/** The hash's query (a tile of the Dashboard opens a list with ?filter=...): see demo/26-filters.js. */
const currentQuery = () => new URLSearchParams(location.hash.includes('?') ? location.hash.split('?')[1] : '');

/* ---- the theme (as js/core/theme.js) ---- */
const THEME_KEY = 'ois-theme';
const currentTheme = () => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
function syncThemeButtons() {
  const dark = currentTheme() === 'dark';
  $$('[data-theme-toggle]').forEach((b) => { b.setAttribute('aria-label', dark ? 'Switch to Light Mode' : 'Switch to Dark Mode'); b.querySelector('use').setAttribute('href', `#i-${dark ? 'sun' : 'moon'}`); });
}
function setTheme(t) {
  try { localStorage.setItem(THEME_KEY, t); } catch (_) { /* storage off */ }
  document.documentElement.setAttribute('data-theme', t);
  syncThemeButtons();
  const f = $('#phone-iframe');
  if (f && f.contentWindow && f.contentWindow.document.documentElement) f.contentWindow.document.documentElement.setAttribute('data-theme', t);
}
const toggleTheme = () => setTheme(currentTheme() === 'dark' ? 'light' : 'dark');

/* ---- the rail ---- */
/* the running timer: a chip in the top bar (desktop) and on My Time; it counts from started_at, nothing runs on the server */
function timerChip() {
  if (!timerOn()) return '';
  return `<a href="#time/mine" class="inline-flex h-8 flex-none items-center gap-1.5 rounded-full bg-success-soft px-3 text-xs font-semibold text-success ring-1 ring-success/30" title="The timer is running">${ic('timer')}<span data-timer>${elapsed()}</span><span class="hidden font-normal 2xl:inline">${esc(TIMER.task)}</span></a>`;
}

/* The menu folds by itself below RAIL_FOLD_BELOW px (owner, 10/12/2026). Wider, the person's own toggle decides and is
 * remembered. Narrower, the menu is an icon rail unless they open it, and opening it lays it over the page (the rail
 * keeps its icon width in the row, so nothing moves or squeezes); it closes on a choice, on Esc and on the page. That
 * opening is not remembered. 1000 px = the 240 px menu leaves the page 760 px, the width the phone layout stops at. */
const RAIL_FOLD_BELOW = 1000;
const RAIL_KEY = 'ois-rail-folded';
const railMedia = window.matchMedia(`(max-width: ${RAIL_FOLD_BELOW - 1}px)`);
const railNarrow = () => railMedia.matches;
const railFolded = () => (railNarrow() ? !state.railOpen : state.collapsed);   // what is drawn now
function setRailOpen(open) { state.railOpen = open; if (typeof render === 'function') render(); }
function toggleRail() {
  if (railNarrow()) { state.railOpen = !state.railOpen; } else {
    state.collapsed = !state.collapsed;
    try { localStorage.setItem(RAIL_KEY, state.collapsed ? '1' : '0'); } catch (_) { /* storage off */ }
  }
  render();
}
try { state.collapsed = localStorage.getItem(RAIL_KEY) === '1'; } catch (_) { /* storage off */ }
railMedia.addEventListener('change', () => { state.railOpen = false; render(); });
function syncRailToggle() {
  const t = $('[data-act="toggle-rail"]'); if (!t) return;
  const folded = railFolded();
  t.setAttribute('aria-expanded', String(!folded));
  t.setAttribute('aria-label', folded ? 'Unfold Menu' : 'Fold Menu');
}

function renderRail(info) {
  const c = railFolded();
  const overlay = railNarrow() && state.railOpen;
  const rail = $('#rail');
  rail.className = `relative flex-none transition-all phone:hidden ${railNarrow() ? 'w-rail-collapsed' : c ? 'w-rail-collapsed' : 'w-rail'}`;
  const u = me();
  // the menu keeps its scroll place across a redraw (a click on Settings near the bottom must not jump to the top)
  const kept = rail.querySelector('[data-rail-scroll]') ? rail.querySelector('[data-rail-scroll]').scrollTop : 0;
  rail.innerHTML = `${overlay ? '<div data-act="rail-close" class="fixed inset-0 z-30 bg-scrim"></div>' : ''}
   <div data-rail-panel class="flex h-full flex-col bg-gradient-to-b from-sidebar to-sidebar-deep text-sidebar-foreground ${overlay ? 'absolute inset-y-0 left-0 z-40 w-rail shadow-pop' : 'w-full'}">
    <a href="#dashboard" class="flex flex-none items-center gap-2.5 pb-3 pt-4 ${c ? 'justify-center px-0' : 'px-3.5'}" aria-label="OIS Home">
      <img src="__LOGO__" alt="" class="h-11 w-11 flex-none drop-shadow-md" />
      ${c ? '' : '<span class="min-w-0 leading-tight"><b class="block text-base font-bold tracking-wide">OIS</b><span class="block text-2xs text-sidebar-muted">Office Internal System</span></span>'}
    </a>
    <nav aria-label="Modules" data-rail-scroll class="ois-scroll flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2.5 pb-3">
      ${AREAS.map((a) => { const mods = a.modules.filter(moduleVisible); if (!mods.length) return ''; return `
        <div class="${c ? 'mx-2 mb-1.5 mt-3 h-px bg-sidebar-border' : 'px-2 pb-1.5 pt-4'} text-2xs font-semibold uppercase tracking-widest text-sidebar-muted">${c ? '' : esc(a.label)}</div>
        ${mods.map((m) => { const on = info && info.module === m.key; return `<a href="#${moduleHref(m)}" title="${c ? esc(m.label) : ''}" class="relative flex min-h-10 items-center gap-3 rounded-ctl px-2.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-foreground/60 ${c ? 'justify-center' : ''} ${on ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-md shadow-black/10' : m.soon ? 'text-sidebar-foreground/70 hover:bg-sidebar-hover' : 'text-sidebar-foreground hover:bg-sidebar-hover'}"${on ? ' aria-current="page"' : ''}>${ic(m.icon, 'icon h-[18px] w-[18px]')}${c ? '' : `<span class="min-w-0 flex-1 leading-snug">${esc(m.label)}</span>${m.soon ? `<span class="rounded-full bg-sidebar-hover px-2 py-0.5 text-2xs font-semibold text-sidebar-foreground">Soon</span>` : ''}`}</a>`; }).join('')}`; }).join('')}
    </nav>
    <button type="button" data-act="account" class="flex flex-none items-center gap-2.5 border-t border-sidebar-border px-3 py-3 text-left hover:bg-sidebar-hover ${c ? 'justify-center' : ''}" aria-haspopup="menu" aria-expanded="false">
      <span class="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground">${esc(initials(u.fullName))}</span>
      ${c ? '' : `<span class="min-w-0 flex-1 leading-tight"><b class="block truncate text-sm">${esc(u.fullName)}</b><span class="block truncate text-2xs text-sidebar-muted">${esc(u.username)} · ${esc(state.role)}</span></span>${ic('chevron-up', 'icon text-sidebar-muted')}`}
    </button>
   </div>`;
  // restore the place, then scroll just enough to bring the current item into view (never to the top)
  const scroller = rail.querySelector('[data-rail-scroll]');
  scroller.scrollTop = kept;
  const cur = scroller.querySelector('[aria-current="page"]');
  if (cur) {
    const b = scroller.getBoundingClientRect();
    const r = cur.getBoundingClientRect();
    if (r.top < b.top) scroller.scrollTop -= b.top - r.top + 12;
    else if (r.bottom > b.bottom) scroller.scrollTop += r.bottom - b.bottom + 12;
  }
  syncRailToggle();
}

/* ---- the module tabs ---- */
function renderTabs(info) {
  const nav = $('#tabs');
  const tabs = info && MODULE_TABS[info.module] && MODULE_TABS[info.module].filter((t) => !t.screen || can(t.screen));
  if (!tabs) { nav.innerHTML = ''; return; }
  const cur = currentPath();
  nav.innerHTML = `<div class="flex gap-1 overflow-x-auto scrollbar-none border-b border-border/60 bg-background/60 px-4 backdrop-blur-xl phone:hidden">${tabs.map((t) => `<a href="#${t.route}" class="-mb-px flex-none whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium ${t.route === cur ? 'border-brand text-brand' : 'border-transparent text-muted-foreground hover:text-foreground'}">${esc(t.label)}</a>`).join('')}</div>
    <div class="flex gap-2 overflow-x-auto scrollbar-none border-b border-border/60 bg-background/70 px-3.5 py-2 backdrop-blur-xl desk:hidden">${tabs.map((t) => `<a href="#${t.route}" class="flex-none whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium ${t.route === cur ? 'bg-brand text-brand-foreground' : 'bg-muted text-muted-foreground'}">${esc(t.label)}</a>`).join('')}</div>`;
}

/* ---- the phone header, bottom bar and More sheet ---- */
const ROUND = 'inline-flex h-tap w-tap flex-none items-center justify-center rounded-full hover:bg-sidebar-hover';
function renderPhone(info, title) {
  const u = me();
  $('#phone-header').innerHTML = `
    ${info && info.back ? `<a href="#${info.back}" class="${ROUND}" aria-label="Back">${ic('arrow-left', 'icon h-5 w-5')}</a>` : '<img src="__LOGO__" alt="" class="ml-1.5 h-9 w-9 flex-none" />'}
    <span class="min-w-0 flex-1 truncate px-1 text-base font-semibold">${esc(title)}</span>
    <button type="button" class="${ROUND}" data-act="palette" aria-label="Search">${ic('search', 'icon h-5 w-5')}</button>
    <button type="button" class="${ROUND}" data-act="account" aria-label="Account" aria-haspopup="menu"><span class="flex h-8 w-8 items-center justify-center rounded-full bg-sidebar-accent text-2xs font-semibold text-sidebar-accent-foreground">${esc(initials(u.fullName))}</span></button>`;
  const cur = !info ? 'more' : info.module === 'dashboard' ? 'dashboard' : ['projects', 'tasks', 'vault'].includes(info.module) ? info.module : 'more';
  $('#bottom-bar').innerHTML = BOTTOM.map((b) => {
    const on = b.key === cur;
    const cls = `flex h-16 flex-col items-center justify-center gap-1 text-2xs ${on ? 'font-semibold text-brand' : 'text-muted-foreground'}`;
    const inner = `<span class="flex h-7 w-14 items-center justify-center rounded-full transition-colors ${on ? 'bg-brand/10' : ''}">${ic(b.icon, 'icon h-[22px] w-[22px]')}</span><span>${esc(b.label)}</span>`;
    return b.href ? `<a href="#${b.href}" class="${cls}"${on ? ' aria-current="page"' : ''}>${inner}</a>` : `<button type="button" class="${cls}" data-act="more" aria-haspopup="dialog">${inner}</button>`;
  }).join('');
  const fab = $('#fab');
  const showFab = info && info.module === 'projects' && !info.params.id && can('projects.list', 'add');
  fab.classList.toggle('hidden', !showFab);
  fab.classList.toggle('flex', !!showFab);
}
function openMore() {
  openDialog({
    title: 'More',
    body: AREAS.filter((a) => a.modules.some(moduleVisible)).map((a) => `<div class="mb-4"><div class="mb-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">${esc(a.label)}</div>
      <div class="grid grid-cols-4 gap-2">${a.modules.filter(moduleVisible).map((m) => `<a href="#${moduleHref(m)}" data-act="close" class="relative flex flex-col items-center gap-1.5 rounded-card p-2 text-center text-2xs font-medium hover:bg-muted">
        <span class="flex h-12 w-12 items-center justify-center rounded-2xl ${m.soon ? 'bg-muted text-muted-foreground' : 'bg-gradient-to-br from-brand-fill to-brand-deep text-on-fill shadow-md shadow-brand-fill/30'}">${ic(m.icon, 'icon h-6 w-6')}</span>${esc(m.short)}${m.soon ? `<span class="absolute right-0 top-0 ${PILL} ${TONE.muted}">Soon</span>` : ''}</a>`).join('')}</div></div>`).join(''),
  });
}

/* ---- the account menu: Change Password, Lock Screen; theme, User Guide, Download App; Sign Out ----
 * The live app's menu (ui/menu.js, variant 'account') is the standard here (owner, 10/12/2026): on a desktop a popover
 * 224 px wide that opens above the account button, its left edge on the button's (flipping below when there is no room),
 * rows with muted icons, thin dividers between the groups, no red. It closes on a choice, on Esc, on a click outside, on
 * a scroll or a resize and on Tab; the arrow keys move through it and the first row has the focus. On a phone
 * (760 px and below) it is a bottom sheet titled with the name, "adaeze · Administrator" under it, and full-height rows. */
let accountPop = null;
function closeAccountMenu() { if (accountPop) accountPop.close(); }
/** Close whatever the account menu opened (the popover, or the phone's sheet). */
function dismissAccountMenu() { closeAccountMenu(); if (dialogOpen()) closeDialog(); }
function accountItems() {
  const dark = currentTheme() === 'dark';
  return [
    { icon: 'key-round', label: 'Change Password', act: 'change-password' },
    { icon: 'lock-keyhole', label: 'Lock Screen', act: 'lock' },
    { divider: true },
    { icon: dark ? 'sun' : 'moon', label: dark ? 'Light Mode' : 'Dark Mode', act: 'theme' },
    { icon: 'book-open', label: 'User Guide', act: 'go-guide' },
    { icon: 'download', label: 'Download App', act: 'install' },
    { divider: true },
    { icon: 'log-out', label: 'Sign Out', act: 'sign-out' },
  ];
}
function accountRows(sheet) {
  return accountItems().map((it) => it.divider
    ? '<div role="separator" class="mx-1 my-1.5 h-px bg-border"></div>'
    : `<button type="button" role="menuitem" data-act="${it.act}" class="flex w-full items-center gap-3 rounded-ctl text-left text-sm font-normal text-foreground outline-none transition-colors hover:bg-subtle focus-visible:bg-subtle ${sheet ? 'min-h-tap px-3 py-3 text-base' : 'px-3 py-2.5'}">${ic(it.icon, 'icon flex-none text-muted-foreground')}${esc(it.label)}</button>`).join('');
}
function openAccount(trigger) {
  const u = me();
  if (accountPop && trigger && accountPop.trigger === trigger) { closeAccountMenu(); return; }
  closeAccountMenu();
  if (matchMedia('(max-width: 760px)').matches || !trigger) {
    openDialog({
      title: u.fullName,
      size: 'sm',
      body: `<div class="mb-3 text-sm text-muted-foreground">${esc(u.username)} · ${esc(state.role)}</div><div class="flex flex-col" role="menu">${accountRows(true)}</div>`,
    });
    return;
  }
  const pop = document.createElement('div');
  pop.setAttribute('role', 'menu');
  pop.className = 'fixed z-[55] w-56 rounded-card border border-border/70 bg-popover p-1.5 text-sm text-popover-foreground shadow-pop';
  pop.innerHTML = accountRows(false);
  document.body.appendChild(pop);
  // above the button, left edges level; below when there is no room above; kept inside the window
  const r = trigger.getBoundingClientRect();
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  let top = r.top - ph - 6;
  if (top < 8) top = r.bottom + 6;
  pop.style.top = `${Math.max(8, top)}px`;
  pop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - pw - 8))}px`;
  trigger.setAttribute('aria-expanded', 'true');
  const rows = () => Array.from(pop.querySelectorAll('[role="menuitem"]'));
  function outside(e) { if (!pop.contains(e.target) && !trigger.contains(e.target)) close(); }
  function keys(e) {
    const f = rows();
    const i = f.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); trigger.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); (f[i + 1] || f[0]).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (f[i - 1] || f[f.length - 1]).focus(); }
    else if (e.key === 'Tab') close();
  }
  function onScroll(e) { if (!pop.contains(e.target)) close(); }
  function close() {
    if (!pop.isConnected) return;
    pop.remove();
    trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', keys, true);
    window.removeEventListener('resize', close);
    window.removeEventListener('scroll', onScroll, true);
    if (accountPop && accountPop.pop === pop) accountPop = null;
  }
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', keys, true);
  window.addEventListener('resize', close);
  window.addEventListener('scroll', onScroll, true);
  setTimeout(() => { const f = rows(); if (f[0]) f[0].focus(); }, 0);
  accountPop = { pop, trigger, close };
}

/* ---- Ctrl K: screens and records (WP5 makes the record search real) ---- */
function paletteItems() {
  const screens = MODULES.filter(moduleVisible).map((m) => ({ icon: m.icon, label: m.label, sub: m.soon ? 'Coming with a later package' : 'Screen', href: moduleHref(m) }));
  const records = [
    ...PROJECTS.map((p) => ({ icon: 'folder-kanban', label: p.name, sub: `Project · ${clientById(p.clientId).name}`, href: `projects/${p.id}` })),
    ...CLIENTS.map((c) => ({ icon: 'building-2', label: c.name, sub: 'Client', href: 'clients' })),
    // a server by name or IP, with what runs on it ("what runs on this server?" in one search)
    ...SERVERS.map((s) => ({ icon: 'server', label: s.name, sub: `Server · ${s.address} · runs ${[...new Set(ENVS.filter((e) => e.serverId === s.id && e.lifecycle === 'active').map((e) => projectById(e.projectId).name))].join(', ') || 'nothing'}`, href: `servers/${s.id}` })),
    // an environment by its URL
    ...ENVS.map((e) => ({ icon: 'layers', label: e.url.replace(/^https?:\/\//, ''), sub: `${ref('environment-types', e.type).name} · ${projectById(e.projectId).name} · on ${serverById(e.serverId).name}`, href: `projects/${e.projectId}/environments` })),
    ...DOMAINS.map((x) => ({ icon: 'globe', label: x.name, sub: `Domain · expires ${fmt(x.expiry)}`, href: 'domains' })),
    ...TASKS.map((t) => ({ icon: 'list-checks', label: `${t.id} ${t.title}`, sub: `Task · ${projectById(t.projectId).name}`, href: 'tasks/list' })),
    ...REPOS.map((r) => ({ icon: 'git-branch', label: r.url.replace('https://', ''), sub: `Repo · ${projectById(r.projectId).name}`, href: `projects/${r.projectId}/repos` })),
  ];
  return { screens, records };
}
function drawPalette() {
  const q = $('#palette-input').value.trim().toLowerCase();
  const { screens, records } = paletteItems();
  // 2 characters at least, as the server's search; the vault is never searched (a secret's label is not a record here)
  const hit = (i) => !q || `${i.label} ${i.sub}`.toLowerCase().includes(q);
  if (q.length === 1) { $('#palette-results').innerHTML = `<p class="px-3 py-6 text-center text-sm text-muted-foreground">Type 2 characters or more: a project, a client, a repo or environment URL, a domain, a server's name or IP.</p>`; return; }
  const groups = [['Screens', screens.filter(hit).slice(0, q ? 6 : 5)], ['Records', q ? records.filter(hit).slice(0, 8) : records.slice(0, 4)]].filter(([, l]) => l.length);
  $('#palette-results').innerHTML = groups.length ? groups.map(([label, list]) => `<div class="px-2 pb-1 pt-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">${label}</div>${list.map((i) => `<a href="#${i.href}" data-act="close-palette" class="flex items-center gap-3 rounded-ctl px-2 py-2 text-sm hover:bg-subtle"><span class="flex h-8 w-8 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic(i.icon)}</span><span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(i.label)}</b><span class="block truncate text-xs text-muted-foreground">${esc(i.sub)}</span></span></a>`).join('')}`).join('')
    : emptyState('search', 'Nothing Matches', 'Try a project, a client, a domain or a server\'s IP.');
}
function openPalette() { $('#palette').classList.remove('hidden'); $('#palette-input').value = ''; drawPalette(); $('#palette-input').focus(); }
const closePalette = () => $('#palette').classList.add('hidden');

/* ---- the demo bar (desktop top bar): who is signed in, the page's data state, the banners, Phone Preview ---- */
function renderDemoBar() {
  const DATA = { normal: 'Normal', empty: 'Empty', loading: 'Loading', error: 'Error' };
  const chip = (act, iconName, label) => `<button type="button" data-act="${act}" class="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-background px-3 font-medium hover:bg-subtle">${ic(iconName)}${esc(label)}</button>`;
  // below 1100 px the demo's own bar gives the top bar room (the menu has folded; the search must stay usable): no tag, icon-only Phone Preview
  $('#demo-bar').innerHTML = `<span class="rounded-full bg-warning-soft px-2 py-1 font-semibold text-warning [@media(max-width:1099px)]:hidden">Design Demo</span>
    ${chip('demo-role', 'user-round', `As ${state.role}`)}
    ${chip('demo-data', 'database', `Data: ${DATA[state.data]}`)}
    ${chip('demo-show', 'eye', 'Show')}
    <button type="button" data-act="phone-preview" aria-label="Phone Preview" class="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand px-3 font-medium text-brand-foreground hover:opacity-90">${ic('smartphone')}<span class="[@media(max-width:1099px)]:hidden">Phone Preview</span></button>`;
}

/* ---- the guide's Ctrl+H panel (G1) ---- */
function renderGuidePanel(info) {
  const p = $('#guide-panel');
  // the demo's own bar makes way for the panel
  $('#demo-bar').classList.toggle('hidden', state.guide);
  p.classList.toggle('hidden', !state.guide);
  p.classList.toggle('flex', state.guide);
  if (!state.guide) return;
  const title = info ? info.title : 'This page';
  p.innerHTML = `<div class="flex flex-none items-center gap-2 border-b border-border/60 px-4 py-3">${ic('book-open', 'icon text-brand')}<b class="min-w-0 flex-1 truncate text-sm">User Guide: ${esc(title)}</b>
      <a href="#guide" class="text-xs font-semibold text-brand hover:underline">Open Full Guide</a>
      <button type="button" data-act="guide-close" class="inline-flex h-8 w-8 items-center justify-center rounded-ctl text-muted-foreground hover:bg-muted" aria-label="Close the guide (Ctrl+H)">${ic('x')}</button></div>
    <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4 text-sm leading-relaxed">
      <input type="search" placeholder="Search the guide" class="${INPUT} mb-4" />
      <h3 class="text-base font-semibold">${esc(title)}</h3>
      <p class="mt-2 text-muted-foreground">The chapter for the page in view opens here, beside it, cut to what your role may do. G1 writes the chapters; this is where they show.</p>
      <ol class="mt-3 list-decimal space-y-1.5 pl-5"><li>Use the filters above the list to narrow it.</li><li>Pick a row to open the record in a dialog.</li><li>Buttons you may not use are not shown.</li></ol>
      <div class="mt-4 rounded-card bg-info-soft px-3 py-2.5 text-info">${ic('info', 'icon mr-1 inline')}Ctrl+H closes this panel. It is not on a phone: the guide opens as a page there.</div>
    </div>`;
}

/* ---- the router ---- */
function render() {
  const path = currentPath();
  const info = matchRoute(path) || matchRoute('dashboard');
  const fn = window[info.view] || globalThis[info.view];
  let html;
  let title = info.title;
  try {
    const out = fn(info.params, info);
    if (typeof out === 'string') html = out; else { html = out.html; title = out.title || title; if (out.back) info.back = out.back; }
  } catch (err) {
    html = emptyState('triangle-alert', 'This Page Has No Demo Yet', String(err && err.message));
  }
  const modKey = info.module;
  info.module = modKey;
  info.title = title;
  renderRail(info);
  renderTabs(info);
  renderPhone(info, info.short || title);
  renderGuidePanel(info);
  const tc = $('#timer-chip'); if (tc) tc.innerHTML = timerChip();
  $('#view').innerHTML = (typeof filterBanner === 'function' ? filterBanner(path) : '') + html;
  if (typeof applyFilterRows === 'function') applyFilterRows(path);
  $('#page').scrollTop = 0;
  document.title = `${title} · OIS Design Demo`;
  $('#guide-back').classList.toggle('hidden', !state.fromGuide || path === 'guide');
  $('#guide-back').classList.toggle('flex', state.fromGuide && path !== 'guide');
  if (path === 'projects/new') setTimeout(() => openNewProject(), 0);
}

/* ---- the soon page: a module another package designs ---- */
function viewSoon({ key }) {
  const m = MODULES.find((x) => x.key === key) || { label: 'Module', icon: 'lock' };
  return { title: m.label, html: pageHeader(m.label) + card(emptyState(m.icon, 'Coming in a Later Release', `${m.label} is designed by package ${m.soon || 'D2'} and built after it.`, button('Go to Dashboard', { icon: 'house', href: '#dashboard' })), { padded: false }) };
}
