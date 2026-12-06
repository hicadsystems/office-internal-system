/*
 * The demo's data: invented clients, projects, people, servers, domains and the lookup tables. Nothing here is real;
 * no value in this file is a credential. "Today" is fixed so the expiry pills always show the same thing.
 */
const TODAY = new Date(2026, 11, 10);
const pad = (n, w = 2) => String(n).padStart(w, '0');
const d = (y, m, day) => new Date(y, m - 1, day);
const fmt = (dt) => (dt ? `${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}/${dt.getFullYear()}` : 'N/A');
const fmtTime = (dt) => (dt ? `${fmt(dt)} ${pad(dt.getHours())}:${pad(dt.getMinutes())}` : 'N/A');
const daysUntil = (dt) => Math.ceil((dt - TODAY) / 86400000);
const addDays = (dt, n) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n);

/* ---- people: accounts stand alone (username, full name, e-mail, one role) ---- */
const USERS = [
  { id: 1, username: 'adaeze', fullName: 'Adaeze Okonkwo', email: 'adaeze@ois.example', role: 'Administrator', active: true, twoFa: true, lastSignIn: d(2026, 12, 10), created: d(2026, 12, 2) },
  { id: 2, username: 'tunde', fullName: 'Tunde Bakare', email: 'tunde@ois.example', role: 'Administrator', active: true, twoFa: false, lastSignIn: d(2026, 12, 8), created: d(2026, 12, 2) },
  { id: 3, username: 'ifeoma', fullName: 'Ifeoma Nwachukwu', email: 'ifeoma@ois.example', role: 'Developer', active: true, twoFa: true, lastSignIn: d(2026, 12, 10), created: d(2026, 12, 3) },
  { id: 4, username: 'musa', fullName: 'Musa Abdullahi', email: 'musa@ois.example', role: 'Developer', active: true, twoFa: true, lastSignIn: d(2026, 12, 9), created: d(2026, 12, 3) },
  { id: 5, username: 'kemi', fullName: 'Kemi Adeyemi', email: 'kemi@ois.example', role: 'Developer', active: true, twoFa: true, lastSignIn: d(2026, 12, 7), created: d(2026, 12, 4) },
  { id: 6, username: 'chidi', fullName: 'Chidi Eze', email: 'chidi@ois.example', role: 'Developer', active: true, twoFa: false, mustChange: true, lastSignIn: null, created: d(2026, 12, 9) },
  { id: 7, username: 'bola', fullName: 'Bola Ogunleye', email: 'bola@ois.example', role: 'Developer', active: false, twoFa: true, lastSignIn: d(2026, 11, 20), created: d(2026, 12, 2) },
];
const userById = (id) => USERS.find((u) => u.id === id);
const initials = (name) => { const w = String(name).trim().split(/\s+/); return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : w[0].slice(0, 2)).toUpperCase(); };

/* ---- Static Tables (ref_*): code, name, colour token, sort order, active, system, and a category where the code reads one ---- */
const COLOURS = ['success', 'warning', 'info', 'error', 'brand', 'muted'];
const T = (code, name, color, extra = {}) => ({ code, name, color, active: true, system: false, ...extra });
const STATIC = [
  { slug: 'project-statuses', tab: 'Project Statuses', title: 'Project Statuses', item: 'Status', category: ['planned', 'active', 'on_hold', 'completed', 'cancelled', 'legacy'], rows: [
    T('PLANNED', 'Planned', 'info', { category: 'planned', system: true }),
    T('IN_PROGRESS', 'In Progress', 'brand', { category: 'active', system: true }),
    T('IN_QA', 'In QA', 'warning', { category: 'active' }),
    T('ON_HOLD', 'On Hold', 'muted', { category: 'on_hold', system: true }),
    T('COMPLETED', 'Completed', 'success', { category: 'completed', system: true }),
    T('CANCELLED', 'Cancelled', 'error', { category: 'cancelled', system: true }),
    T('LEGACY', 'Legacy', 'muted', { category: 'legacy', system: true }),
  ] },
  { slug: 'project-types', tab: 'Project Types', title: 'Project Types', item: 'Type', rows: [
    T('WEB_APP', 'Web Application', 'brand'), T('WEBSITE', 'Website', 'info'), T('MOBILE', 'Mobile App', 'success'), T('API', 'API / Integration', 'warning'), T('DESKTOP', 'Desktop App', 'muted', { active: false }),
  ] },
  { slug: 'engagement-types', tab: 'Engagement Types', title: 'Engagement Types', item: 'Engagement Type', rows: [
    T('FIXED', 'Fixed Price', 'brand'), T('RETAINER', 'Retainer', 'success'), T('T_AND_M', 'Time and Materials', 'info'), T('INTERNAL', 'Internal', 'muted'),
  ] },
  { slug: 'environment-types', tab: 'Environment Types', title: 'Environment Types', item: 'Environment Type', flag: { key: 'production', label: 'Production' }, rows: [
    T('PROD', 'Production', 'error', { production: true, system: true }), T('STAGING', 'Staging', 'warning', { production: false }), T('DEV', 'Development', 'info', { production: false }),
  ] },
  { slug: 'deployment-statuses', tab: 'Deployment Statuses', title: 'Deployment Statuses', item: 'Deployment Status', rows: [
    T('OK', 'Succeeded', 'success', { system: true }), T('FAILED', 'Failed', 'error', { system: true }), T('ROLLED_BACK', 'Rolled Back', 'warning'),
  ] },
  { slug: 'tech-stack', tab: 'Tech Stack', title: 'Tech Stack', item: 'Technology', category: ['frontend', 'backend', 'database', 'hosting'], rows: [
    T('TAILWIND', 'Tailwind CSS', 'info', { category: 'frontend' }), T('VANILLA', 'Vanilla JS', 'info', { category: 'frontend' }), T('REACT', 'React', 'info', { category: 'frontend' }),
    T('NODE', 'Node.js', 'success', { category: 'backend' }), T('LARAVEL', 'Laravel', 'success', { category: 'backend' }), T('DOTNET', '.NET', 'success', { category: 'backend' }),
    T('MYSQL', 'MySQL', 'warning', { category: 'database' }), T('MSSQL', 'SQL Server', 'warning', { category: 'database' }),
    T('CPANEL', 'cPanel', 'brand', { category: 'hosting' }), T('VPS', 'VPS', 'brand', { category: 'hosting' }),
  ] },
];
STATIC.forEach((t) => t.rows.forEach((r, i) => { r.id = i + 1; r.sort = (i + 1) * 10; }));
const ref = (slug, code) => STATIC.find((t) => t.slug === slug).rows.find((r) => r.code === code);
const CATEGORY_LABEL = { planned: 'Planned', active: 'Active', on_hold: 'On Hold', completed: 'Completed', cancelled: 'Cancelled', legacy: 'Legacy', frontend: 'Frontend', backend: 'Backend', database: 'Database', hosting: 'Hosting' };

/* ---- clients and their contacts ---- */
const CLIENTS = [
  { id: 1, name: 'Lagoon Logistics Ltd', notes: 'Fleet and warehouse systems. Pays on 30 days.', contacts: [{ name: 'Ngozi Bello', role: 'IT Manager', email: 'ngozi@lagoon.example', phone: '0803 000 0101' }, { name: 'Sola Ade', role: 'Finance', email: 'sola@lagoon.example', phone: '0803 000 0102' }] },
  { id: 2, name: 'Kano State Health Board', notes: 'Public sector: purchase orders before work starts.', contacts: [{ name: 'Dr. Aisha Umar', role: 'Director of Planning', email: 'aisha@khb.example', phone: '0805 000 0201' }] },
  { id: 3, name: 'Riverside Microfinance', notes: '', contacts: [{ name: 'Emeka Obi', role: 'Operations', email: 'emeka@riverside.example', phone: '0806 000 0301' }] },
  { id: 4, name: 'Greenfield Schools', notes: 'Three campuses; term dates drive releases.', contacts: [{ name: 'Mrs. Funke Ajayi', role: 'Bursar', email: 'funke@greenfield.example', phone: '0807 000 0401' }, { name: 'Daniel Etim', role: 'ICT', email: 'daniel@greenfield.example', phone: '0807 000 0402' }] },
  { id: 5, name: 'Apex Realty', notes: '', contacts: [] },
  { id: 6, name: 'HICAD (internal)', notes: 'Our own systems.', contacts: [{ name: 'Adaeze Okonkwo', role: 'Owner', email: 'adaeze@ois.example', phone: '' }] },
];
const clientById = (id) => CLIENTS.find((c) => c.id === id);

/* ---- servers ---- */
const SERVERS = [
  { id: 1, name: 'cp-shared-01', provider: 'Whogohost', address: 'https://cp1.host.example:2083', os: 'CloudLinux 8 (cPanel)', renewal: d(2026, 12, 15), notes: 'Shared hosting: most client websites.' },
  { id: 2, name: 'vps-lagos-01', provider: 'Contabo', address: '203.0.113.21', os: 'Ubuntu 24.04', renewal: d(2027, 2, 1), notes: 'Node apps behind Nginx.' },
  { id: 3, name: 'vps-lagos-02', provider: 'Contabo', address: '203.0.113.22', os: 'Ubuntu 22.04', renewal: d(2026, 12, 31), notes: 'Staging for everything.' },
  { id: 4, name: 'win-iis-01', provider: 'Azure', address: '198.51.100.40', os: 'Windows Server 2022', renewal: d(2027, 6, 30), notes: '.NET apps for the Health Board.' },
  { id: 5, name: 'cp-shared-old', provider: 'Whogohost', address: 'https://cp0.host.example:2083', os: 'CentOS 7 (cPanel)', renewal: d(2026, 12, 12), notes: 'Being emptied: move what is left before renewal.' },
];
const serverById = (id) => SERVERS.find((s) => s.id === id);

/* ---- projects ---- */
const P = (id, name, client, type, engagement, status, lead, members, start, end, extra = {}) => ({
  id, name, clientId: client, type, engagement, status, leadId: lead, memberIds: members, start, end, prefix: extra.prefix || name.replace(/[^A-Z]/g, '').slice(0, 4) || 'PRJ', ...extra,
});
const PROJECTS = [
  P(1, 'Fleet Tracker', 1, 'WEB_APP', 'RETAINER', 'IN_PROGRESS', 3, [4, 5], d(2026, 3, 2), null, { prefix: 'FLT', description: 'Live positions, trips and fuel for 140 trucks, with a driver app.' }),
  P(2, 'Warehouse Portal', 1, 'WEB_APP', 'FIXED', 'IN_QA', 4, [3], d(2026, 8, 10), d(2027, 1, 30), { prefix: 'WHP', description: 'Stock, picking and dispatch for the Apapa warehouse.' }),
  P(3, 'Clinic Bookings', 2, 'WEB_APP', 'FIXED', 'IN_PROGRESS', 5, [6], d(2026, 9, 1), d(2027, 3, 31), { prefix: 'CLB', description: 'Appointments for 24 primary health centres, with SMS reminders.' }),
  P(4, 'Health Board Website', 2, 'WEBSITE', 'FIXED', 'COMPLETED', 5, [], d(2025, 11, 3), d(2026, 2, 27), { prefix: 'HBW', completed: d(2026, 2, 27), description: 'The public site and its news pages.' }),
  P(5, 'Loan Origination', 3, 'WEB_APP', 'T_AND_M', 'PLANNED', 3, [], d(2027, 1, 12), null, { prefix: 'LOAN', description: 'Loan applications, scoring and approval for the branches.' }),
  P(6, 'Mobile Banking API', 3, 'API', 'T_AND_M', 'ON_HOLD', 4, [5], d(2026, 5, 4), null, { prefix: 'MBA', description: 'Waiting for the bank partner\'s sandbox.' }),
  P(7, 'Greenfield Results', 4, 'WEB_APP', 'RETAINER', 'COMPLETED', 3, [4], d(2025, 9, 1), d(2026, 7, 15), { prefix: 'GFR', completed: d(2026, 7, 15), description: 'Termly results, report cards and the parent portal.' }),
  P(8, 'Greenfield Website', 4, 'WEBSITE', 'FIXED', 'COMPLETED', 5, [], d(2025, 6, 2), d(2025, 8, 29), { prefix: 'GFW', completed: d(2025, 8, 29), description: 'Admissions and news.' }),
  P(9, 'Apex Listings', 5, 'WEBSITE', 'FIXED', 'CANCELLED', 4, [], d(2026, 4, 6), null, { prefix: 'APX', description: 'Stopped by the client after the design phase.' }),
  P(10, 'Office Internal System', 6, 'WEB_APP', 'INTERNAL', 'IN_PROGRESS', 1, [2, 3, 4], d(2026, 12, 3), null, { prefix: 'OIS', description: 'This system.' }),
  P(11, 'Old Payroll (Access)', 6, 'DESKTOP', 'INTERNAL', 'LEGACY', 2, [], null, null, { prefix: 'OPR', description: 'A legacy stub: the old payroll database, kept so its server and files are on record.' }),
  P(12, 'Fleet Tracker Driver App', 1, 'MOBILE', 'RETAINER', 'COMPLETED', 3, [5], d(2026, 3, 2), d(2026, 10, 30), { prefix: 'FTD', completed: d(2026, 10, 30), description: 'Android app for drivers: trips and fuel receipts.' }),
];
const projectById = (id) => PROJECTS.find((p) => p.id === id);
const statusOf = (p) => ref('project-statuses', p.status);

/* ---- repos, stack, links ---- */
const REPOS = [
  { projectId: 1, label: 'Web app', url: 'https://github.com/hicad-demo/fleet-tracker', provider: 'GitHub', branch: 'main', primary: true },
  { projectId: 1, label: 'Infrastructure', url: 'https://github.com/hicad-demo/fleet-infra', provider: 'GitHub', branch: 'main', primary: false },
  { projectId: 2, label: 'Portal', url: 'https://github.com/hicad-demo/warehouse-portal', provider: 'GitHub', branch: 'main', primary: true },
  { projectId: 3, label: 'Bookings', url: 'https://gitlab.com/hicad-demo/clinic-bookings', provider: 'GitLab', branch: 'develop', primary: true },
  { projectId: 10, label: 'OIS', url: 'https://github.com/hicad-demo/office-internal-system', provider: 'GitHub', branch: 'master', primary: true },
  { projectId: 12, label: 'Driver app', url: 'https://github.com/hicad-demo/fleet-driver', provider: 'GitHub', branch: 'main', primary: true },
];
const STACK = { 1: ['TAILWIND', 'VANILLA', 'NODE', 'MYSQL', 'VPS'], 2: ['REACT', 'NODE', 'MYSQL', 'VPS'], 3: ['TAILWIND', 'LARAVEL', 'MYSQL', 'CPANEL'], 4: ['TAILWIND', 'LARAVEL', 'MYSQL', 'CPANEL'], 7: ['VANILLA', 'DOTNET', 'MSSQL'], 10: ['TAILWIND', 'VANILLA', 'NODE', 'MYSQL', 'CPANEL'], 12: ['REACT', 'NODE'] };
const LINKS = [
  { from: 12, to: 1, type: 'extends', notes: 'The driver app talks to the tracker\'s API.' },
  { from: 10, to: 11, type: 'replaces', notes: 'The new system takes over the old payroll\'s records.' },
  { from: 2, to: 1, type: 'extends', notes: '' },
];

/* ---- environments and deployments ---- */
const ENVS = [
  { id: 1, projectId: 1, type: 'PROD', url: 'https://fleet.lagoon.example', serverId: 2, lifecycle: 'active' },
  { id: 2, projectId: 1, type: 'STAGING', url: 'https://staging-fleet.hicad.example', serverId: 3, lifecycle: 'active' },
  { id: 3, projectId: 2, type: 'STAGING', url: 'https://staging-whp.hicad.example', serverId: 3, lifecycle: 'active' },
  { id: 4, projectId: 3, type: 'PROD', url: 'https://bookings.khb.example', serverId: 4, lifecycle: 'active' },
  { id: 5, projectId: 3, type: 'DEV', url: 'https://dev-clb.hicad.example', serverId: 3, lifecycle: 'active' },
  { id: 6, projectId: 4, type: 'PROD', url: 'https://www.khb.example', serverId: 1, lifecycle: 'active' },
  { id: 7, projectId: 7, type: 'PROD', url: 'https://results.greenfield.example', serverId: 4, lifecycle: 'active' },
  { id: 8, projectId: 8, type: 'PROD', url: 'https://www.greenfield.example', serverId: 5, lifecycle: 'active' },
  { id: 9, projectId: 10, type: 'PROD', url: 'https://ois.hicad.example', serverId: 1, lifecycle: 'active' },
  { id: 10, projectId: 11, type: 'PROD', url: '\\\\payroll-pc\\share', serverId: 5, lifecycle: 'decommissioned' },
];
const DEPLOYS = [
  { envId: 1, version: 'v2.14.0 (a1c9e3f)', at: new Date(2026, 11, 9, 17, 40), by: 3, status: 'OK', notes: 'Fuel report and map clustering.' },
  { envId: 1, version: 'v2.13.2 (77d01aa)', at: new Date(2026, 10, 28, 11, 5), by: 4, status: 'OK', notes: 'Hotfix: trip totals.' },
  { envId: 1, version: 'v2.13.1 (5e2b119)', at: new Date(2026, 10, 27, 18, 22), by: 4, status: 'ROLLED_BACK', notes: 'Rolled back: slow trip query.' },
  { envId: 2, version: 'v2.15.0-rc1 (c03be71)', at: new Date(2026, 11, 10, 9, 12), by: 5, status: 'OK', notes: '' },
  { envId: 3, version: 'v0.9.0 (9a8b7c6)', at: new Date(2026, 11, 8, 16, 0), by: 4, status: 'OK', notes: 'Ready for client QA.' },
  { envId: 4, version: 'v1.2.0 (1f2e3d4)', at: new Date(2026, 11, 1, 20, 30), by: 5, status: 'FAILED', notes: 'IIS app pool did not start; v1.1.3 still live.' },
  { envId: 4, version: 'v1.1.3 (aa11bb2)', at: new Date(2026, 10, 14, 19, 0), by: 5, status: 'OK', notes: '' },
  { envId: 6, version: '2026-02-27', at: new Date(2026, 1, 27, 15, 0), by: 5, status: 'OK', notes: 'Launch.' },
  { envId: 7, version: 'v3.0.4', at: new Date(2026, 6, 15, 12, 0), by: 3, status: 'OK', notes: '' },
  { envId: 9, version: 'skeleton (f877486)', at: new Date(2026, 11, 6, 14, 10), by: 1, status: 'OK', notes: 'The deployed skeleton.' },
];
const envById = (id) => ENVS.find((e) => e.id === id);
const lastDeploy = (envId) => DEPLOYS.filter((x) => x.envId === envId).sort((a, b) => b.at - a.at)[0] || null;

/* ---- domains (and hand-renewed SSL) ---- */
const DOMAINS = [
  { name: 'lagoon.example', registrar: 'Qservers', expiry: d(2027, 4, 2), autoRenew: true, ssl: null, envIds: [1] },
  { name: 'khb.example', registrar: 'Whogohost', expiry: d(2026, 12, 16), autoRenew: false, ssl: null, envIds: [4, 6] },
  { name: 'greenfield.example', registrar: 'Whogohost', expiry: d(2027, 1, 7), autoRenew: false, ssl: d(2026, 12, 14), envIds: [7, 8] },
  { name: 'hicad.example', registrar: 'Namecheap', expiry: d(2027, 9, 19), autoRenew: true, ssl: null, envIds: [2, 3, 5, 9] },
  { name: 'riverside-mfb.example', registrar: 'Qservers', expiry: d(2026, 12, 13), autoRenew: false, ssl: null, envIds: [] },
  { name: 'apexrealty.example', registrar: 'GoDaddy', expiry: d(2026, 11, 30), autoRenew: false, ssl: null, envIds: [] },
];

/* ---- roles and the privilege catalogue (screen ids, as the modules will declare them) ---- */
const CATALOGUE = [
  { module: 'Work', screens: [['dashboard.home', 'Dashboard', ['view']], ['projects.list', 'Projects', ['view', 'add', 'edit', 'delete']], ['projects.clients', 'Clients', ['view', 'add', 'edit', 'delete']], ['projects.works-done', 'Works Done', ['view']]] },
  { module: 'Hosting', screens: [['hosting.servers', 'Servers', ['view', 'add', 'edit', 'delete']], ['hosting.domains', 'Domains', ['view', 'add', 'edit', 'delete']], ['hosting.deployments', 'Log Deployment', ['add']]] },
  { module: 'Administration', screens: [['admin.users', 'Manage Users', ['view', 'add', 'edit']], ['admin.roles', 'Manage Roles', ['view', 'add', 'edit', 'delete']], ['admin.audit', 'Audit Trail', ['view']], ['admin.settings', 'Settings', ['view', 'edit']]] },
  { module: 'Static Tables', screens: STATIC.map((t) => [`tables.${t.slug}`, t.tab, ['view', 'add', 'edit', 'delete']]) },
];
const DEV_GRANTS = new Set(['dashboard.home:view', 'projects.list:view', 'projects.list:edit', 'projects.clients:view', 'projects.works-done:view', 'hosting.servers:view', 'hosting.domains:view', 'hosting.deployments:add']);
const ROLES = [
  { id: 1, name: 'Administrator', description: 'Full access to every screen, billing and every secret', full: true, users: 2 },
  { id: 2, name: 'Developer', description: 'Every project and task; edits their own work and the projects they belong to', full: false, users: 5 },
];

/* ---- the audit trail (newest first) ---- */
const AUDIT = [
  { at: new Date(2026, 11, 10, 9, 14), user: 'ifeoma', action: 'INSERT', table: 'deployments', record: 'Fleet Tracker · Staging', changes: [['version', null, 'v2.15.0-rc1 (c03be71)'], ['status', null, 'Succeeded']] },
  { at: new Date(2026, 11, 10, 9, 2), user: 'adaeze', action: 'SIGN IN', table: 'users', record: 'adaeze', changes: [['Session', null, 'Open']] },
  { at: new Date(2026, 11, 9, 18, 3), user: 'tunde', action: 'UPDATE', table: 'users', record: 'chidi', changes: [['credentials', null, 'Reset by an administrator: one-time password issued'], ['sessions', 'None open', 'Ended']] },
  { at: new Date(2026, 11, 9, 17, 41), user: 'ifeoma', action: 'INSERT', table: 'deployments', record: 'Fleet Tracker · Production', changes: [['version', null, 'v2.14.0 (a1c9e3f)']] },
  { at: new Date(2026, 11, 9, 16, 20), user: 'adaeze', action: 'UPDATE', table: 'projects', record: 'Warehouse Portal', changes: [['status', 'In Progress', 'In QA']] },
  { at: new Date(2026, 11, 9, 15, 0), user: 'musa', action: 'LOCK', table: 'users', record: 'musa', changes: [['Session', 'Open', 'Locked (idle)']] },
  { at: new Date(2026, 11, 9, 11, 45), user: 'adaeze', action: 'INSERT', table: 'users', record: 'chidi', changes: [['username', null, 'chidi'], ['full_name', null, 'Chidi Eze'], ['role', null, 'Developer'], ['credentials', null, 'One-time password issued']] },
  { at: new Date(2026, 11, 8, 17, 30), user: 'adaeze', action: 'UPDATE', table: 'ref_project_status', record: 'IN_QA', changes: [['color', 'info', 'warning']] },
  { at: new Date(2026, 11, 8, 10, 12), user: 'bola', action: 'SIGN OUT', table: 'users', record: 'bola', changes: [['Session', 'Open', 'Closed']] },
  { at: new Date(2026, 11, 7, 14, 2), user: 'tunde', action: 'UPDATE', table: 'users', record: 'bola', changes: [['status', 'Active', 'Inactive']] },
];

/* ---- settings (placeholder values the owner will set) ---- */
const SETTINGS = [
  { key: 'auth', label: 'Sign-in', items: [
    { key: 'auth.lockout_attempts', label: 'Wrong passwords before the account locks', value: 5, unit: 'tries', help: 'After this many wrong passwords in a row the account locks for the time below.' },
    { key: 'auth.lockout_minutes', label: 'Lockout lasts', value: 15, unit: 'minutes', help: 'How long a locked account waits before it can try again. An administrator can unlock it sooner.' },
  ] },
  { key: 'vault', label: 'Vault', items: [
    { key: 'vault.reauth_minutes', label: 'Confirm your password again after', value: 15, unit: 'minutes', help: 'Revealing a secret asks for your password or a 2FA code if you last confirmed longer ago than this.' },
    { key: 'vault.reveals_per_hour', label: 'Reveals per person per hour', value: 30, unit: 'reveals', help: 'More than this in an hour is refused and the administrators are told.' },
    { key: 'vault.rotation_days', label: 'Warn when a secret is older than', value: 180, unit: 'days', help: 'Secrets not rotated for this long show an amber pill.' },
  ] },
  { key: 'hosting', label: 'Hosting', items: [
    { key: 'hosting.reminder_days', label: 'Renewal reminders', value: '30 and 7', unit: 'days before', help: 'Domains, hand-renewed SSL and servers are e-mailed to the administrators this many days before they expire.' },
  ] },
];
