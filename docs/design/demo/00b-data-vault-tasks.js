/*
 * D2's data: invented secrets (labels and scopes only; the demo's "revealed" values are obviously fake), grants,
 * reveals for the offboarding report, and tasks with comments and subtasks. Also the Static Tables tasks need.
 * No value here is a real credential.
 */
STATIC.push(
  { slug: 'task-statuses', tab: 'Task Statuses', title: 'Task Statuses', item: 'Status', category: ['todo', 'in_progress', 'done'], rows: [
    T('BACKLOG', 'Backlog', 'muted', { category: 'todo' }), T('TODO', 'To Do', 'info', { category: 'todo', system: true }),
    T('IN_PROGRESS', 'In Progress', 'brand', { category: 'in_progress', system: true }), T('IN_REVIEW', 'In Review', 'warning', { category: 'in_progress' }),
    T('DONE', 'Done', 'success', { category: 'done', system: true }),
  ] },
  { slug: 'task-types', tab: 'Task Types', title: 'Task Types', item: 'Type', rows: [T('FEATURE', 'Feature', 'brand'), T('BUG', 'Bug', 'error'), T('CHORE', 'Chore', 'muted'), T('SUPPORT', 'Support', 'info')] },
  { slug: 'task-priorities', tab: 'Task Priorities', title: 'Task Priorities', item: 'Priority', rows: [T('URGENT', 'Urgent', 'error'), T('HIGH', 'High', 'warning'), T('NORMAL', 'Normal', 'info', { system: true }), T('LOW', 'Low', 'muted')] },
);
STATIC.forEach((t) => t.rows.forEach((r, i) => { r.id = i + 1; r.sort = (i + 1) * 10; }));
Object.assign(CATEGORY_LABEL, { todo: 'To Do', in_progress: 'In Progress', done: 'Done' });
CATALOGUE[0].screens.push(['tasks.board', 'Tasks', ['view', 'add', 'edit', 'delete']]);
CATALOGUE.splice(2, 0, { module: 'Vault', screens: [['vault.secrets', 'Secrets', ['view', 'add', 'edit', 'delete']], ['vault.company', 'Company Secrets', ['view', 'add', 'edit', 'delete']], ['vault.offboarding', 'Offboarding Report', ['view']]] });
['tasks.board:view', 'tasks.board:add', 'tasks.board:edit', 'vault.secrets:view', 'vault.secrets:add', 'vault.secrets:edit'].forEach((k) => DEV_GRANTS.add(k));

/* ---- the vault: secret templates (in code), secrets by scope, grants, reveals ---- */
const TEMPLATES = {
  VPS: { label: 'VPS', icon: 'server', fields: [['ip', 'IP Address'], ['port', 'SSH Port'], ['user', 'User'], ['password', 'Password', true]] },
  CPANEL: { label: 'cPanel', icon: 'panels-top-left', fields: [['url', 'Panel URL'], ['user', 'User'], ['password', 'Password', true]] },
  DATABASE: { label: 'Database', icon: 'database', fields: [['host', 'Host'], ['port', 'Port'], ['name', 'Database Name'], ['user', 'User'], ['password', 'Password', true]] },
  GENERIC: { label: 'Generic', icon: 'key-round', fields: [] },
};
// scope: { kind: 'project' | 'environment' | 'server' | 'company', id }
const SECRETS = [
  { id: 1, label: 'Fleet Tracker production database', type: 'DATABASE', scope: { kind: 'environment', id: 1 }, rotated: d(2026, 9, 2) },
  { id: 2, label: 'Fleet Tracker staging database', type: 'DATABASE', scope: { kind: 'environment', id: 2 }, rotated: d(2026, 11, 20) },
  { id: 3, label: 'Google Maps API key', type: 'GENERIC', scope: { kind: 'project', id: 1 }, rotated: d(2026, 3, 10) },
  { id: 4, label: 'Mapbox token (old)', type: 'GENERIC', scope: { kind: 'project', id: 1 }, rotated: d(2025, 10, 1), wiped: d(2026, 11, 2) },
  { id: 5, label: 'Clinic Bookings production database', type: 'DATABASE', scope: { kind: 'environment', id: 4 }, rotated: d(2026, 5, 14) },
  { id: 6, label: 'SMS gateway (Termii)', type: 'GENERIC', scope: { kind: 'project', id: 3 }, rotated: d(2026, 9, 1) },
  { id: 7, label: 'vps-lagos-01 root', type: 'VPS', scope: { kind: 'server', id: 2 }, rotated: d(2026, 2, 3) },
  { id: 8, label: 'cp-shared-01 cPanel', type: 'CPANEL', scope: { kind: 'server', id: 1 }, rotated: d(2026, 11, 28) },
  { id: 9, label: 'Domain registrar (Whogohost)', type: 'GENERIC', scope: { kind: 'company' }, rotated: d(2026, 6, 6) },
  { id: 10, label: 'Google Play developer account', type: 'GENERIC', scope: { kind: 'company' }, rotated: d(2025, 12, 1) },
  { id: 11, label: 'Cloud root (Azure)', type: 'GENERIC', scope: { kind: 'company' }, rotated: d(2026, 10, 15) },
];
const GRANTS = [
  { secretId: 1, userId: 4, by: 1, expires: d(2026, 12, 20), at: d(2026, 12, 1) },
  { envId: 4, userId: 6, by: 5, expires: null, at: d(2026, 11, 2) },
];
const REVEALS = [
  { userId: 7, secretId: 7, at: new Date(2026, 10, 18, 14, 2) }, { userId: 7, secretId: 1, at: new Date(2026, 10, 19, 9, 40) },
  { userId: 7, secretId: 3, at: new Date(2026, 10, 12, 11, 15) }, { userId: 7, secretId: 8, at: new Date(2026, 11, 1, 16, 30) },
  { userId: 4, secretId: 1, at: new Date(2026, 11, 8, 10, 0) }, { userId: 3, secretId: 2, at: new Date(2026, 11, 9, 15, 5) },
];
const secretById = (id) => SECRETS.find((x) => x.id === Number(id));
const isProdSecret = (sec) => sec.scope.kind === 'environment' && ref('environment-types', envById(sec.scope.id).type).production;
const projectOfSecret = (sec) => (sec.scope.kind === 'project' ? projectById(sec.scope.id) : sec.scope.kind === 'environment' ? projectById(envById(sec.scope.id).projectId) : null);
function scopeLabel(sec) {
  if (sec.scope.kind === 'company') return 'Company';
  if (sec.scope.kind === 'server') return `Server · ${serverById(sec.scope.id).name}`;
  if (sec.scope.kind === 'project') return `Project · ${projectById(sec.scope.id).name}`;
  const e = envById(sec.scope.id);
  return `${projectById(e.projectId).name} · ${ref('environment-types', e.type).name}`;
}
/** Whether the person signed in reaches the secret (vault.access.js decides this in the app). */
function reaches(sec) {
  if (state.role === 'Administrator') return true;
  if (sec.scope.kind === 'company') return false;
  const u = me();
  if (sec.scope.kind === 'server') return ENVS.some((e) => e.serverId === sec.scope.id && projectById(e.projectId).leadId === u.id);
  const p = projectOfSecret(sec);
  if (p.leadId === u.id) return true;
  if (!p.memberIds.includes(u.id)) return false;
  if (!isProdSecret(sec)) return true;
  return GRANTS.some((g) => g.userId === u.id && (g.secretId === sec.id || g.envId === sec.scope.id) && (!g.expires || g.expires >= TODAY));
}
const rotationTone = (dt) => { const days = Math.floor((TODAY - dt) / 86400000); return days > 180 ? 'warning' : 'success'; };

/* ---- tasks ---- */
const TK = (n, project, title, type, status, priority, assignee, reporter, due, extra = {}) => ({ id: `${projectById(project).prefix}-${n}`, n, projectId: project, title, type, status, priority, assigneeId: assignee, reporterId: reporter, due, ...extra });
const TASKS = [
  TK(41, 1, 'Fuel report: cost per kilometre by truck', 'FEATURE', 'IN_PROGRESS', 'HIGH', 3, 1, d(2026, 12, 12), { description: 'Add a report of fuel cost per kilometre, per truck and per month, with an Excel export.' }),
  TK(42, 1, 'Map markers overlap at low zoom', 'BUG', 'IN_REVIEW', 'NORMAL', 4, 3, d(2026, 12, 11), { description: 'At zoom 9 and below the truck markers sit on top of each other. Cluster them.' }),
  TK(43, 1, 'Drivers cannot upload receipts over 5 MB', 'BUG', 'TODO', 'URGENT', 5, 1, d(2026, 12, 10), { description: 'Phones take 8 MB photos. Resize on the phone before upload.' }),
  TK(44, 1, 'Nightly trip summary e-mail', 'FEATURE', 'BACKLOG', 'LOW', null, 3, null),
  TK(45, 1, 'Upgrade Node to 22 on vps-lagos-01', 'CHORE', 'TODO', 'NORMAL', 4, 4, d(2026, 12, 18)),
  TK(46, 1, 'Trip totals wrong after midnight', 'BUG', 'DONE', 'HIGH', 4, 1, d(2026, 11, 28)),
  TK(12, 2, 'Pick list printout', 'FEATURE', 'IN_PROGRESS', 'NORMAL', 4, 4, d(2026, 12, 15)),
  TK(13, 2, 'Client QA feedback round 1', 'SUPPORT', 'TODO', 'HIGH', 3, 1, d(2026, 12, 14)),
  TK(7, 3, 'SMS reminder 24 hours before', 'FEATURE', 'IN_PROGRESS', 'HIGH', 5, 5, d(2026, 12, 19)),
  TK(8, 3, 'Fix IIS app pool start on deploy', 'BUG', 'TODO', 'URGENT', 6, 5, d(2026, 12, 9)),
  TK(3, 10, 'Design: the vault and tasks pages', 'FEATURE', 'IN_PROGRESS', 'HIGH', 1, 1, d(2026, 12, 12)),
  TK(4, 10, 'Deploy the skeleton to cPanel', 'CHORE', 'TODO', 'HIGH', 2, 1, d(2026, 12, 11)),
];
TASKS.find((t) => t.id === 'FLT-41').subtasks = [
  { id: 'FLT-47', title: 'Query: fuel per truck per month', status: 'DONE', assigneeId: 3 },
  { id: 'FLT-48', title: 'Report page with filters', status: 'IN_PROGRESS', assigneeId: 3 },
  { id: 'FLT-49', title: 'Excel export', status: 'TODO', assigneeId: 5 },
];
TASKS.find((t) => t.id === 'FLT-41').comments = [
  { by: 1, at: new Date(2026, 12 - 1, 8, 10, 2), body: 'Lagoon want this before their board meeting on the 15th.' },
  { by: 3, at: new Date(2026, 12 - 1, 9, 16, 40), body: '@musa can you check the query plan on the trips table? It is slow on a year of data.', mentions: ['musa'] },
  { by: 4, at: new Date(2026, 12 - 1, 9, 17, 5), body: 'Added an index on (truck_id, started_at). 4 s to 120 ms.' },
];
const taskById = (id) => TASKS.find((t) => t.id === id);
const taskStatus = (t) => ref('task-statuses', t.status);
