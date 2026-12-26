#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the dashboard (WP12, redesigned by D6) and the exports (WP12).
 *
 * Through the API, with more than a page of rows of its own in every list: each tile's and card's figure against the list it opens
 * and against the database (projects, renewals, deployments, works done, my tasks, my hours, my sprints, secrets not rotated, the restore
 * drill, time not invoiced, money owed and overdue); a Developer's summary without the administrators' figures, and a role
 * that may open only the dashboard told nothing; every export in CSV and Excel, row by row against the whole filtered list
 * (never the 10 on screen), its columns, dates and exact amounts, a formula in a name made harmless, and no secret in any; a
 * Developer refused the billing exports and never told an invoice's number; an unknown format refused.
 * On screen at 1440 px light: the four main tiles, the At a glance row (the cards that need attention first, neutral when nothing
 * is late, its arrows and its fade), the two lists of five; every tile and card opens its filtered list under its strip, with as many rows as the tile says, and
 * Clear Filter; the Export dialog on every list that has one, the file downloaded; a Developer's dashboard. At 1440 dark, 820
 * light and 390 light and dark: the dashboard, a filtered list and the dialog. The layout rules hold and no browser errors.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/dashboard-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. Its rows start "wt<n>" and stay.
 * It prints its time and fails over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const mysql = require('mysql2/promise');
const ExcelJS = require('exceljs');
const { DEMO_PLAINTEXTS } = require('../../scripts/vault/seed-demo');
const t = require('./helpers');

const { check, section, BASE, SHOTS, DESKTOP, PHONE } = t;
const ADMIN = { username: 'admin', password: 'Admin123' };
const DEV = { username: 'dev1', password: 'Dev12345' };
const LEAD = { username: 'lead1', password: 'Lead1234' };
const TAG = `wt${String(Date.now()).slice(-5)}`;
const MANY = 12; // more than a page of 10
const ROWS = Array.from({ length: MANY }, (_, i) => i + 1);

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: process.env.DB_NAME, dateStrings: true, timezone: 'Z',
});
const one = async (db, sql, params = []) => Object.values((await db.query(sql, params))[0][0])[0];
const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const pad = (n) => String(n).padStart(2, '0');

/** Every row of a list, page by page. */
async function whole(page, url) {
  const rows = [];
  for (let n = 1; ; n += 1) {
    const r = (await t.api(page, 'GET', `${url}${url.includes('?') ? '&' : '?'}page=${n}`)).body;
    rows.push(...r.data);
    if (n >= r.meta.totalPages) return rows;
  }
}
const total = async (page, url) => (await t.api(page, 'GET', url)).body.meta.total;

/** A CSV's rows, each a list of cells (quotes, commas and line breaks inside a cell kept). */
function readCsv(text) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  const s = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { rows[rows.length - 1].push(cell); cell = ''; } else if (c === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); } else if (c !== '\r') cell += c;
  }
  rows.pop();
  return rows;
}

/** An export fetched from the page: its headers, and its rows (the heading apart). */
async function fetchExport(page, url, format) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u, { credentials: 'same-origin' });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const g = (n) => res.headers.get(n) || '';
    return { status: res.status, type: g('content-type'), disposition: g('content-disposition'), cache: g('cache-control'), nosniff: g('x-content-type-options'), b64: btoa(bin) };
  }, `${url}${url.includes('?') ? '&' : '?'}format=${format}`);
  const bytes = Buffer.from(r.b64, 'base64');
  const out = { ...r, bytes, head: [], rows: [] };
  if (r.status !== 200) return out;
  if (format === 'csv') {
    [out.head, ...out.rows] = readCsv(bytes.toString('utf8'));
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes);
    out.sheet = wb.worksheets[0];
    out.sheet.eachRow((row, n) => { const v = row.values.slice(1); if (n === 1) out.head = v; else out.rows.push(v); });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- the rows
/** More than a page in every list: projects, clients, servers, domains, environments, deployments, tasks, time, invoices. */
async function seed(db) {
  // the company's today, not the database's: they differ for part of the night
  const zone = await one(db, "SELECT value FROM settings WHERE setting_key = 'system.time_zone'");
  await db.query('SET @today = CAST(? AS DATE)', [new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date())]);
  const insert = async (sql, params) => (await db.query(sql, params))[0].insertId;
  const user = (name) => one(db, 'SELECT id FROM users WHERE username = ?', [name]);
  const [admin, dev1, lead1] = [await user('admin'), await user('dev1'), await user('lead1')];
  const ref = (table, code) => one(db, `SELECT id FROM ${table} WHERE code = ?`, [code]);
  const inProgress = await ref('ref_project_status', 'IN_PROGRESS');
  const done = await one(db, "SELECT id FROM ref_project_status WHERE category = 'completed' ORDER BY id LIMIT 1");
  const live = await one(db, 'SELECT id FROM ref_environment_type WHERE is_production = 1 LIMIT 1');
  const ok = await ref('ref_deployment_status', 'OK');
  const [type, todo, normal] = [await ref('ref_task_type', 'FEATURE'), await ref('ref_task_status', 'TODO'), await ref('ref_task_priority', 'NORMAL')];
  const method = await one(db, 'SELECT id FROM ref_payment_method ORDER BY id LIMIT 1');
  const provider = await ref('ref_server_provider', 'CONTABO');
  const registrar = await ref('ref_registrar', 'NAMECHEAP');
  const letters = (n) => String.fromCharCode(65 + (n % 26), 65 + (Math.floor(n / 26) % 26), 65 + (Math.floor(n / 676) % 26));
  const base = Number(TAG.slice(2));
  const projects = [];
  let client = null;
  let server = null;
  for (const i of ROWS) {
    // the first names begin like a formula: a spreadsheet must never run one
    const clientId = await insert('INSERT INTO clients (name, notes) VALUES (?, ?)', [i === 1 ? `=HYPERLINK("x") ${TAG}` : `${TAG} Client ${pad(i)}`, `Line one, ${i}\nline "two"`]);
    client = client || clientId;
    const id = await insert('INSERT INTO projects (name, client_id, status_id, task_prefix) VALUES (?, ?, ?, ?)', [`${TAG} Project ${pad(i)}`, clientId, inProgress, `${String.fromCharCode(76 + i)}${letters(base)}`]);
    projects.push(id);
    await db.query('INSERT INTO projects (name, client_id, status_id, completed_at, description) VALUES (?, ?, ?, DATE_SUB(NOW(), INTERVAL ? DAY), ?)', [`${TAG} Done ${pad(i)}`, clientId, done, i, 'Delivered']);
    server = await insert('INSERT INTO servers (name, provider_id, address, renewal_date) VALUES (?, ?, ?, DATE_ADD(@today, INTERVAL ? DAY))', [`${TAG}-server-${pad(i)}`, provider, `203.0.113.${100 + i}`, i]);
    await db.query('INSERT INTO domains (name, registrar_id, expiry_date, ssl_expiry_date) VALUES (?, ?, DATE_ADD(@today, INTERVAL ? DAY), ?)', [`${TAG}-${i}.example`, registrar, i * 2, null]);
  }
  const [project] = projects;
  await db.query("INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'member'), (?, ?, 'lead')", [project, dev1, project, lead1]);
  for (const i of ROWS) {
    const env = await insert("INSERT INTO environments (project_id, environment_type_id, url, server_id, lifecycle) VALUES (?, ?, ?, ?, 'active')", [project, live, `https://${TAG}-${i}.example`, server]);
    // two of them older than the tile's 7 days
    await db.query('INSERT INTO deployments (environment_id, version, deployed_at, deployed_by, deployment_status_id) VALUES (?, ?, DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? HOUR), ?, ?)', [env, `${TAG}-v${i}`, i > 10 ? 24 * 9 : i, dev1, ok]);
    for (const who of [admin, dev1]) {
      const number = who === admin ? i : MANY + i;
      await db.query('INSERT INTO tasks (project_id, number, title, task_type_id, status_id, priority_id, assignee_id, reporter_id, due_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, DATE_ADD(@today, INTERVAL ? DAY))',
        [project, number, `${TAG} task ${number}`, type, todo, normal, who, lead1, i === 12 ? null : (i - 11) * 2]);
    }
    await db.query('INSERT INTO time_entries (user_id, project_id, work_date, minutes, note, billable) VALUES (?, ?, @today, ?, ?, ?)', [dev1, project, 7, `${TAG} entry ${i}`, i % 2]);
    await db.query('INSERT INTO time_entries (user_id, project_id, work_date, minutes, note, billable) VALUES (?, ?, @today, ?, ?, 1)', [admin, project, 11, `${TAG} admin ${i}`]);
    const invoice = await insert(
      `INSERT INTO invoices (number, client_id, project_id, period_from, period_to, status, issue_date, due_date, currency, tax_rate, subtotal, tax, total, bill_to, company_details, payment_details, created_by)
       VALUES (?, ?, ?, DATE_SUB(@today, INTERVAL 60 DAY), DATE_SUB(@today, INTERVAL 40 DAY), 'issued', DATE_SUB(@today, INTERVAL 40 DAY), DATE_ADD(@today, INTERVAL ? DAY), 'NGN', 0, ?, 0, ?, 'A', 'B', 'C', ?)`,
      [`${TAG}-${pad(i)}`, client, project, i % 2 ? -5 : 5, '1000.10', '1000.10', admin]
    );
    await db.query('INSERT INTO invoice_payments (invoice_id, paid_on, amount, method_id, reference) VALUES (?, @today, ?, ?, ?)', [invoice, i === 12 ? '1000.10' : '0.29', method, `${TAG} ref ${i}`]);
  }
  // one of dev1's entries is on an issued invoice: the number is for administrators only
  await db.query('UPDATE time_entries SET invoice_id = (SELECT id FROM invoices WHERE number = ?) WHERE note = ?', [`${TAG}-01`, `${TAG} entry 1`]);
  return { project, client, admin, dev1 };
}

// ---------------------------------------------------------------------------------------------------- the API
async function tileChecks(admin, dev, db, ids) {
  section('Each tile counts what its list holds');
  const d = (await t.api(admin, 'GET', '/api/dashboard/summary')).body.data;
  check(d.projects.active === await total(admin, '/api/projects?filter=active') && d.projects.active >= MANY, `Active Projects (${d.projects.active}) is the list's count`);
  check(d.projects.active === await one(db, "SELECT COUNT(*) FROM projects p JOIN ref_project_status s ON s.id = p.status_id WHERE p.deleted_at IS NULL AND s.category = 'active'"), 'and the active status category\'s, whatever the status is called');
  check(d.projects.total === await total(admin, '/api/projects'), 'the projects in all are the unfiltered list\'s');

  const servers = await total(admin, '/api/hosting/servers?filter=due30');
  const domains = await whole(admin, '/api/hosting/domains?filter=due30');
  const until = new Date(Date.parse(`${d.today}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);
  const dates = domains.flatMap((x) => [x.expiryDate, x.sslExpiryDate]).filter((x) => x && x <= until);
  check(d.renewals.count === servers + dates.length, `Renewals Due (${d.renewals.count}) is the servers and the domain and SSL dates its two lists hold`, `${servers} + ${dates.length}`);
  check(domains.some((x) => x.expiryDate < d.today), 'an expired domain is still counted and listed');
  check(d.renewals.expired === dates.filter((x) => x < d.today).length + (await whole(admin, '/api/hosting/servers?filter=due30')).filter((x) => x.renewalDate < d.today).length && d.renewals.expired > 0, `${d.renewals.expired} of them are past the date`);
  check(d.renewals.items.length === 5 && d.renewals.items.every((r, i, a) => !i || a[i - 1].dueDate <= r.dueDate), 'the list shows the five soonest');

  const since = 'deployed_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)';
  check(d.deployments.count === await one(db, `SELECT COUNT(*) FROM deployments WHERE ${since}`), `Deployments (${d.deployments.count}) is the last 7 days'`);
  const deployed = await whole(admin, '/api/projects?filter=deployed7');
  check(deployed.length === await one(db, `SELECT COUNT(DISTINCT e.project_id) FROM deployments x JOIN environments e ON e.id = x.environment_id WHERE ${since}`) && deployed.some((p) => p.id === ids.project),
    'its list holds the projects they were made to');
  check(d.deployments.items.length === 5 && d.deployments.items.every((x) => x.deployedBy.fullName && 'photoUrl' in x.deployedBy && 'logoUrl' in x.project), 'a deployment carries its person and project for the avatars');

  const year = Number(d.today.slice(0, 4));
  check(d.worksDone.count === await total(admin, '/api/projects/works-done') && d.worksDone.count >= MANY, `Works Done (${d.worksDone.count}) is its list's count`);
  check(d.worksDone.year === year && d.worksDone.thisYear === await total(admin, `/api/projects/works-done?year=${year}`), `and ${d.worksDone.thisYear} of them this year, as its Year filter says`);

  const open = await whole(admin, '/api/tasks?mine=1&filter=open');
  const overdue = await whole(admin, '/api/tasks?mine=1&filter=overdue');
  check(d.tasks.open === open.length && open.length === MANY, `My Open Tasks (${d.tasks.open}) is My Tasks' count`);
  check(d.tasks.overdue === overdue.length && overdue.length === 10 && overdue.every((x) => x.dueDate < d.today), `My Overdue Tasks (${d.tasks.overdue}) is its list's, all past their date`);
  check(d.tasks.dueThisWeek === 1, 'due this week leaves out the overdue ones and those with no date');

  const mine = (await t.api(dev, 'GET', '/api/time/mine')).body.data;
  const dd = (await t.api(dev, 'GET', '/api/dashboard/summary')).body.data;
  check(dd.hours.minutes === mine.totals.minutes && dd.hours.billable === mine.totals.billable && dd.hours.minutes >= MANY * 7, `My Hours This Week (${hm(dd.hours.minutes)}) is My Time's total`);

  check(d.sprints.count === await one(db, "SELECT COUNT(*) FROM sprints WHERE status = 'active'") && d.sprints.count > 0, 'Active Sprints: an administrator\'s are every project\'s');
  const [{ project_id: soonest }] = (await db.query("SELECT project_id FROM sprints WHERE status = 'active' ORDER BY end_date LIMIT 1"))[0];
  const backlog = (await t.api(admin, 'GET', `/api/sprints/backlog?projectId=${soonest}`)).body.data.active;
  check(d.sprints.nextEndsIn === backlog.daysLeft, `the next one ends in the days its sprint has left (${backlog.daysLeft})`);
  const own = await one(db, "SELECT COUNT(*) FROM sprints s JOIN project_members m ON m.project_id = s.project_id AND m.user_id = ? WHERE s.status = 'active'", [ids.dev1]);
  check(dd.sprints.count === own, 'a developer\'s only those of the projects they belong to');
  const offered = (await t.api(dev, 'GET', '/api/sprints/projects?filter=mine')).body.data;
  check(offered.length === dd.sprints.count && offered.every((p) => p.hasActive), 'and the page they open offers just those projects');

  section('The administrators\' cards');
  const a = d.administrators;
  check(a.rotation.count === await total(admin, '/api/vault/secrets?filter=rotation') && a.rotation.count > 0 && a.rotation.days === 180, `Secrets Not Rotated (${a.rotation.count}) is the Vault list's count`);
  await db.query("UPDATE settings SET value = '100000' WHERE setting_key = 'vault.rotation_days'");
  const none = (await t.api(admin, 'GET', '/api/dashboard/summary')).body.data.administrators.rotation;
  await db.query("UPDATE settings SET value = '180' WHERE setting_key = 'vault.rotation_days'");
  check(none.count === 0 && none.days === 100000, 'it follows the setting vault.rotation_days');
  check(a.drill.on === null && a.drill.overdue === true, 'with no restore drill the card says so, and that one is due');
  const drill = await t.api(admin, 'POST', '/api/vault/drills', { drilledOn: d.today, doneBy: ids.admin, result: 'passed', notes: TAG });
  const after = (await t.api(admin, 'GET', '/api/dashboard/summary')).body.data.administrators.drill;
  check(drill.status === 201 && after.on === d.today && after.ageDays === 0 && after.overdue === false, 'a recorded drill shows its date', JSON.stringify(drill.body));
  const unbilled = await whole(admin, '/api/time/team?filter=unbilled');
  check(a.unbilled.entries === unbilled.length && a.unbilled.minutes === unbilled.reduce((n, e) => n + e.minutes, 0), `Unbilled Hours (${hm(a.unbilled.minutes)}) is the sum of its list`);
  const owed = await whole(admin, '/api/billing/invoices?filter=outstanding');
  const late = await whole(admin, '/api/billing/invoices?filter=overdue');
  const sum = (rows) => rows.reduce((n, x) => n + x.balance, 0);
  check(a.outstanding.invoices === owed.length && a.outstanding.amount === sum(owed) && a.currency === 'NGN', `Outstanding (${a.outstanding.amount} minor units) is the sum of its list's balances`);
  check(a.overdue.invoices === late.length && a.overdue.amount === sum(late) && late.length >= 6, `Overdue Invoices (${a.overdue.invoices}) is its list's count and sum`);

  section('Only what the person may open');
  check(!('administrators' in dd) && !/currency|outstanding|rotation|unbilled/i.test(JSON.stringify(dd)), 'a Developer\'s summary has nothing of the administrators\' cards');
  const role = (await db.query('INSERT INTO roles (name, description, full_access) VALUES (?, ?, 0)', [`${TAG} Viewer`, 'Dashboard only']))[0].insertId;
  await db.query("INSERT INTO role_privileges (role_id, privilege_id) SELECT ?, id FROM privileges WHERE screen = 'dashboard.home' AND action = 'view'", [role]);
  const was = await one(db, 'SELECT role_id FROM users WHERE id = ?', [ids.dev1]);
  await db.query('UPDATE users SET role_id = ? WHERE id = ?', [role, ids.dev1]);
  const bare = await t.api(dev, 'GET', '/api/dashboard/summary');
  await db.query('UPDATE users SET role_id = ? WHERE id = ?', [was, ids.dev1]);
  check(bare.status === 200 && Object.keys(bare.body.data).join() === 'today', 'a role that opens only the dashboard is told only the date', JSON.stringify(bare.body).slice(0, 200));
}

const answersPdf = (page, url) => page.evaluate(async (u) => { const r = await fetch(u, { credentials: 'same-origin' }); return r.status === 200 && (r.headers.get('content-type') || '').startsWith('application/pdf'); }, url);

async function exportChecks(admin, dev, lead, db, ids) {
  section('Every export holds the whole filtered list, in CSV and in Excel');
  const lists = [
    ['Projects', '/api/projects', `q=${TAG}`, ['Name', 'Client', 'Type', 'Engagement', 'Status', 'Lead', 'Start Date', 'End Date'], (x) => x.name],
    ['Projects, a tile\'s filter', '/api/projects', 'filter=deployed7', null, (x) => x.name],
    ['Works Done', '/api/projects/works-done', `q=${TAG}`, ['Name', 'Client', 'Type', 'Completed', 'Description'], (x) => x.name],
    ['Clients', '/api/projects/clients', '', ['Name', 'Notes', 'Main Contact', 'Projects'], (x) => x.name],
    ['Servers', '/api/hosting/servers', 'filter=due30', ['Name', 'Provider', 'IP or Panel URL', 'Operating System', 'Renewal Date', 'Notes'], (x) => x.name],
    ['Domains', '/api/hosting/domains', 'filter=due30', ['Domain', 'Registrar', 'Expiry', 'Auto-Renew', 'SSL Expiry', 'Environments'], (x) => x.name],
    ['Environments', `/api/hosting/projects/${ids.project}/environments`, '', ['Project', 'Type', 'URL', 'Server', 'Lifecycle', 'Last Deployment'], (x) => x.url, 2],
    ['Tasks', '/api/tasks', `q=${TAG}`, ['Key', 'Project', 'Title', 'Type', 'Status', 'Priority', 'Assignee', 'Due Date', 'Sprint', 'Points'], (x) => x.key],
    ['My Tasks', '/api/tasks', 'mine=1&filter=open', null, (x) => x.key],
    ['Team Time', '/api/time/team', `q=${TAG}`, ['Date', 'Person', 'Project', 'Task', 'Minutes', 'Billable', 'Invoice Number'], (x) => String(x.minutes), 4],
    ['Invoices', '/api/billing/invoices', 'filter=outstanding', ['Number', 'Client', 'Project', 'Status', 'Issued', 'Due', 'Currency', 'Total', 'Paid', 'Balance'], (x) => x.number],
  ];
  const texts = [];
  for (const [what, url, qs, head, key, column = 0] of lists) {
    const rows = (await whole(admin, `${url}${qs ? `?${qs}` : ''}`)).map(key).map((v) => (v.startsWith('=') ? `'${v}` : v));
    const csv = await fetchExport(admin, `${url}/export?${qs}`, 'csv');
    const xlsx = await fetchExport(admin, `${url}/export?${qs}`, 'xlsx');
    texts.push(csv.bytes.toString('utf8'), JSON.stringify(xlsx.rows));
    const same = (r) => r.rows.map((x) => String(x[column])).join('|') === rows.join('|');
    check(csv.status === 200 && xlsx.status === 200 && same(csv) && same(xlsx) && (rows.length > 10 || qs === 'filter=deployed7'), `${what}: ${rows.length} rows in both, the list's own, in its order`, `${csv.rows.length} and ${xlsx.rows.length}`);
    if (head) check(csv.head.join('|') === head.join('|') && xlsx.head.join('|') === head.join('|'), `${what}: ${head.join(', ')}`, csv.head.join('|'));
  }
  const board = (await t.api(admin, 'GET', `/api/tasks/board?projectId=${ids.project}&assigneeId=${ids.dev1}`)).body.data.tasks;
  const boardCsv = await fetchExport(admin, `/api/tasks/export?view=board&projectId=${ids.project}&assigneeId=${ids.dev1}`, 'csv');
  check(board.length === MANY && boardCsv.rows.map((r) => r[0]).join() === board.map((x) => x.key).join(), 'the board\'s export is its cards, with its filters');
  const week = (await t.api(dev, 'GET', '/api/time/mine')).body.data;
  const mine = await fetchExport(dev, `/api/time/mine/export?week=${week.from}`, 'csv');
  check(mine.rows.length === week.entries.length && mine.rows.reduce((n, r) => n + Number(r[3]), 0) === week.totals.minutes && mine.head.join() === 'Date,Project,Task,Minutes,Billable,Note', `My Time: the week's ${week.entries.length} entries and its total`);

  const printed = await answersPdf(admin, '/api/tasks/print?mine=1&filter=overdue');
  check(printed, 'Print on the overdue tasks answers a PDF');

  section('What the cells hold');
  const clients = await fetchExport(admin, '/api/projects/clients/export', 'csv');
  check(clients.rows.some((r) => r[0] === `'=HYPERLINK("x") ${TAG}` && r[1] === 'Line one, 1\nline "two"'), 'a name that begins like a formula is made text; commas, quotes and line breaks survive');
  const invoices = await fetchExport(admin, `/api/billing/invoices/export?q=${TAG}`, 'csv');
  const inv = invoices.rows.find((r) => r[0] === `${TAG}-01`);
  check(inv && inv.slice(6).join() === 'NGN,1000.10,0.29,999.81', 'an amount is exact, with two decimals', inv && inv.join());
  const sheet = (await fetchExport(admin, `/api/billing/invoices/export?q=${TAG}-01`, 'xlsx')).sheet;
  const cell = (n) => sheet.getRow(2).getCell(n);
  check(cell(10).value === 999.81 && cell(10).numFmt === '#,##0.00' && cell(5).value instanceof Date && cell(5).numFmt === 'dd/mm/yyyy', 'in Excel an amount is a number and a date a date, shown dd/mm/yyyy');
  const paid = await fetchExport(admin, `/api/billing/invoices/payments/export?q=${TAG}`, 'csv');
  check(paid.rows.length === MANY && paid.head.join() === 'Invoice,Date,Currency,Amount,Method,Reference' && paid.rows.filter((r) => r[3] === '0.29').length === MANY - 1, 'Export Payments: every payment of the invoices the list holds');
  const overduePaid = await fetchExport(admin, '/api/billing/invoices/payments/export?filter=overdue', 'csv');
  check(overduePaid.rows.length > 0 && overduePaid.rows.length < paid.rows.length, 'and only of those');
  check(invoices.status === 200 && /^attachment; filename="OIS_invoices\.csv"$/.test(invoices.disposition) && /no-store/.test(invoices.cache) && invoices.nosniff === 'nosniff', 'an export is a download, never cached');
  check(DEMO_PLAINTEXTS.length > 0 && !texts.concat(mine.bytes.toString('utf8')).some((x) => DEMO_PLAINTEXTS.some((p) => x.includes(p))), 'no demo secret is in any export');

  section('Who is refused');
  const refused = [];
  for (const u of ['/api/billing/invoices/export', '/api/billing/invoices/payments/export']) for (const f of ['csv', 'xlsx']) refused.push((await fetchExport(dev, u, f)).status);
  check(refused.every((s) => s === 403), 'a Developer is refused the billing exports (403)', refused.join());
  const team = await fetchExport(lead, `/api/time/team/export?q=${TAG}`, 'csv');
  const listed = await whole(lead, `/api/time/team?q=${TAG}`);
  check(team.rows.length === listed.length && listed.length === MANY * 2 && team.head[6] === 'On an Invoice' && !team.bytes.toString('utf8').includes(`${TAG}-01`), 'a lead\'s Team Time is their projects\', and says whether an entry is on an invoice, never which');
  const all = await fetchExport(admin, `/api/time/team/export?q=${TAG}`, 'csv');
  check(all.rows.filter((r) => r[6] === `${TAG}-01`).length === 1, 'an administrator\'s names the invoice');
  check((await fetchExport(dev, `/api/time/team/export?q=${TAG}`, 'csv')).rows.length === 0, 'someone who leads no project gets no one\'s time');
  check((await fetchExport(admin, '/api/projects/export', 'pdf')).status === 422, 'a format other than xlsx or csv is refused');
  check((await t.api(admin, 'GET', '/api/vault/secrets/export')).status >= 400 && await one(db, "SELECT COUNT(*) FROM audit_trail WHERE action = 'REVEAL'") === 0, 'the vault has no list export, and nothing here revealed a secret');
}

// ---------------------------------------------------------------------------------------------------- the screens
const layout = async (page, what, name) => {
  const broken = await t.layoutIssues(page);
  check(broken.length === 0 && await t.noSideScroll(page), `${what} keeps the layout rules at ${name}`, broken.join(' | '));
};
const layoutQuiet = async (page) => (await t.layoutIssues(page)).length === 0;
async function openDashboard(page) {
  await page.goto(`${BASE}/app.html#dashboard`);
  await page.locator('[data-glance-row]').waitFor();
  await page.waitForLoadState('networkidle');
}

const GLANCE = '[data-glance-row]';
/** The At a glance row on a desktop: its order and colours, its arrows and fade, and its neutral state. */
async function glanceChecks(page, name) {
  const cards = () => page.locator(`${GLANCE} [data-tile]`).evaluateAll((els) => els.map((e) => ({ label: e.dataset.tile, warn: e.dataset.warn, coloured: !!e.querySelector('.text-warning, .text-error'), figure: /text-(warning|error)/.test(e.querySelector('[data-value]').className) })));
  const row = await cards();
  const first = row.findIndex((c) => !c.warn);
  check(first > 0 && row.slice(first).every((c) => !c.warn) && row.slice(0, first).some((c) => c.label === 'My Open Tasks' && c.warn === 'error'), 'the cards that need attention come first', row.map((c) => `${c.label}:${c.warn}`).join());
  check(row.every((c) => c.coloured === !!c.warn && !c.figure), 'only those are coloured, and never the figure');
  const [left, right] = [page.getByRole('button', { name: 'Earlier cards' }), page.getByRole('button', { name: 'More cards' })];
  const more = (want) => page.waitForFunction(([s, w]) => document.querySelector(s).dataset.more === w, [GLANCE, want], { timeout: 5000 }).then(() => true, () => false);
  check(await more('right') && await left.isDisabled() && await right.isEnabled(), 'at its start the row fades on the right, and only the right arrow works');
  await right.click();
  check(await page.waitForFunction((s) => document.querySelector(s).scrollLeft > 100, GLANCE).then(() => true) && await left.isEnabled(), 'the right arrow moves the row');
  await page.locator(GLANCE).evaluate((e) => e.scrollTo({ left: e.scrollWidth, behavior: 'instant' }));
  check(await more('left') && await right.isDisabled() && await t.noSideScroll(page), 'at its end it fades on the left, and the page itself never scrolled sideways');
  // nothing late: the row is neutral, in its own order
  await page.route('**/api/dashboard/summary', async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    const { tasks, renewals, administrators: a } = body.data;
    tasks.overdue = 0; renewals.expired = 0; a.rotation.count = 0; a.drill.overdue = false; a.overdue = { invoices: 0, amount: 0 };
    await r.fulfill({ response: res, json: body });
  });
  await page.reload();
  await page.locator(GLANCE).waitFor();
  const calm = await cards();
  check(calm[0].label === 'My Open Tasks' && calm[1].label === 'Active Sprints' && calm.every((c) => !c.warn && !c.coloured) && await page.locator('#app-main [data-tile] .text-warning').count() === 0, `with nothing late the row is neutral (${name})`);
  await page.unroute('**/api/dashboard/summary');
  await page.reload();
  await page.locator(`${GLANCE} [data-warn="error"]`).first().waitFor();
}

async function screens(browser, ids) {
  const name = '1440 px, light';
  section(`Every tile opens its filtered list (${name})`);
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, ADMIN);
  const { page } = s;
  await openDashboard(page);
  check(/^Good (morning|afternoon|evening), Demo$/.test(await page.textContent('#app-main h1')), 'the dashboard greets the person');
  const labels = await page.locator('[data-tile]').evaluateAll((els) => els.map((e) => e.dataset.tile));
  check(labels.slice(0, 4).join() === 'Active Projects,Renewals Due,Deployments,Works Done' && labels.length === 12, 'four main tiles, and eight cards At a glance for an administrator', labels.join());
  check(await page.locator('[data-list]').count() === 2 && await page.locator('[data-list] li').count() === 10 && await page.locator('[data-list="Recent Deployments"] [data-avatar]').count() === 10, 'two lists of five; a deployment shows its project and its person');
  await glanceChecks(page, name);
  await layout(page, 'the dashboard', name);
  await t.shot(page, 'dashboard-1440-light');

  // tile, page, strip, and where the page says how many rows the filter leaves
  const tiles = [
    ['Active Projects', 'projects?filter=active', 'active', /projects$/],
    ['Renewals Due', 'domains?filter=due30', 'due30', null],
    ['Deployments', 'projects?filter=deployed7', 'deployed7', null],
    ['Works Done', 'works-done', null, /projects$/],
    ['My Open Tasks', 'tasks/mine?filter=open', 'open', 'groups'],
    ['Active Sprints', 'sprints?filter=mine', 'mine', null],
    ['My Hours This Week', 'time/mine', null, 'week'],
    ['Secrets Not Rotated', 'vault?filter=rotation', 'rotation', /secrets$/],
    ['Last Restore Drill', 'vault/operations', null, null],
    ['Unbilled Hours', 'time/team?filter=unbilled', 'unbilled', null],
    ['Outstanding Amount', 'billing/invoices?filter=outstanding', 'outstanding', null],
    ['Overdue Invoices', 'billing/invoices?filter=overdue', 'overdue', /invoices$/],
  ];
  for (const [label, href, strip, where] of tiles) {
    await openDashboard(page);
    const tile = page.locator(`[data-tile="${label}"]`);
    const value = (await tile.locator('[data-value]').textContent()).trim();
    await tile.click();
    await page.waitForFunction((h) => window.location.hash === `#${h}`, href);
    if (strip) await page.locator(`[data-filter-strip="${strip}"]`).waitFor();
    await page.waitForLoadState('networkidle');
    let ok = true;
    if (where instanceof RegExp) ok = await page.getByText(new RegExp(`^${value} ${where.source}`)).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
    if (where === 'groups') {
      const meta = (await t.api(page, 'GET', `/api/tasks?mine=1&filter=${strip}`)).body.meta;
      await page.locator('[data-mine] [data-task]').first().waitFor();
      ok = String(meta.total) === value && await page.locator('[data-mine] [data-task]').count() === Math.min(10, meta.total);
    }
    if (where === 'week') ok = (await page.locator('[data-week-totals]').textContent()).includes(value);
    check(ok, `${label} (${value}) opens #${href}${where ? ', which shows as many' : ''}`);
  }
  await openDashboard(page);
  for (const [title, href] of [['Recent Deployments', 'projects?filter=deployed7'], ['Renewals', 'domains?filter=due30']]) {
    await openDashboard(page);
    await page.getByRole('link', { name: `View All: ${title}` }).click();
    check(await page.waitForFunction((h) => window.location.hash === `#${h}`, href, { timeout: 5000 }).then(() => true, () => false), `View All of ${title} opens #${href}`);
  }
  for (const [route, strip] of [['projects?filter=active', 'active'], ['domains?filter=due30', 'due30'], ['servers?filter=due30', 'due30'], ['tasks/mine?filter=overdue', 'overdue'], ['sprints?filter=mine', 'mine']]) {
    await page.goto(`${BASE}/app.html#${route}`);
    await page.locator(`[data-filter-strip="${strip}"]`).waitFor();
    await page.waitForLoadState('networkidle');
    await layout(page, `#${route}`, name);
    await page.getByRole('link', { name: 'Clear Filter' }).click();
    await page.locator('[data-filter-strip]').waitFor({ state: 'detached' });
    check(!page.url().includes('filter='), `Clear Filter shows all of #${route.split('?')[0]}`);
  }
  await openDashboard(page);
  await page.locator('[data-page-header] button', { hasText: 'New Project' }).click();
  await t.dialogOf(page).locator('[name="name"]').waitFor();
  check(true, 'New Project opens its dialog here');
  await page.keyboard.press('Escape');

  section(`The Export dialog on every list that has one (${name})`);
  const pages = [
    ['projects', 'Projects', 'OIS_projects'], ['works-done', 'Works Done', 'OIS_works_done'], ['clients', 'Clients', 'OIS_clients'], ['servers', 'Servers', 'OIS_servers'],
    ['domains', 'Domains', 'OIS_domains'], [`projects/${ids.project}/environments`, 'Environments', 'OIS_environments'], [`tasks/board?project=${ids.project}`, 'Tasks', 'OIS_tasks'],
    ['tasks/list', 'Tasks', 'OIS_tasks'], ['tasks/mine', 'Tasks', 'OIS_tasks'], ['time/mine', 'My Time', 'OIS_my_time'], ['time/team', 'Team Time', 'OIS_team_time'],
    ['billing/invoices', 'Invoices', 'OIS_invoices'], ['billing/invoices', 'Payments', 'OIS_payments', 'Export Payments'],
  ];
  for (const [i, [route, what, file, label = 'Export']] of pages.entries()) {
    await page.goto(`${BASE}/app.html#${route}`);
    await page.getByRole('button', { name: label, exact: true }).click();
    const dlg = t.dialogOf(page);
    await dlg.waitFor();
    if (!i) { await layout(page, 'the Export dialog', name); await t.shot(page, 'export-1440-light'); }
    const format = i % 2 ? 'csv' : 'xlsx';
    await dlg.locator(`[data-format="${format}"]`).click();
    const [file1] = await Promise.all([page.waitForEvent('download'), t.footBtn(dlg, 'Download').click()]);
    await dlg.waitFor({ state: 'detached' });
    check(file1.suggestedFilename() === `${file}.${format}` && fs.statSync(await file1.path()).size > 50, `Export ${what} on #${route.split('?')[0]} downloads ${file}.${format}`, file1.suggestedFilename());
  }
  // the page's own search goes with it
  await page.goto(`${BASE}/app.html#projects?filter=active`);
  await page.locator('[data-filter-strip]').waitFor();
  await page.locator('input[name="q"]').first().fill(`${TAG} Project 0`);
  await page.getByText('9 projects').waitFor();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await t.dialogOf(page).locator('[data-format="csv"]').click();
  const [cut] = await Promise.all([page.waitForEvent('download'), t.footBtn(t.dialogOf(page), 'Download').click()]);
  check(readCsv(fs.readFileSync(await cut.path(), 'utf8')).length === 10, 'the search on the page cuts the file too: 9 rows and the heading');
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();

  section('A Developer\'s dashboard');
  const d = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(d.context, 'light');
  await t.signIn(d.page, DEV);
  await openDashboard(d.page);
  const text = await d.page.textContent('#app-main');
  check(await d.page.locator('[data-glance-row] [data-tile]').count() === 3 && !/Outstanding|Unbilled|Invoices|Restore Drill|Not Rotated|NGN/.test(text), 'has three cards, none of the administrators\' and nothing of billing');
  check(await d.page.locator('[data-tile]').count() === 7 && await d.page.locator('[data-glance-arrows]').isHidden(), 'and the four main tiles; every card fits, so there are no arrows');
  await t.shot(d.page, 'dashboard-developer');
  await d.page.goto(`${BASE}/app.html#time/team`);
  await d.page.locator('[data-page-header]').waitFor();
  check(await d.page.getByRole('button', { name: 'Export', exact: true }).count() === 0, 'someone who leads no project has no Export on Team Time');
  check(d.errors.length === 0, 'no browser errors for a Developer', d.errors.join(' | '));
  await d.context.close();
}

async function looks(browser) {
  section('The dashboard, a filtered list and the dialog: 820 px, 1440 px dark, 390 px light and dark; 1130 px');
  for (const [viewport, theme] of [[{ width: 820, height: 1000 }, 'light'], [{ width: 1130, height: 900 }, 'light'], [DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, ADMIN);
    const { page } = s;
    await openDashboard(page);
    await layout(page, 'the dashboard', name);
    const cut = await page.locator('[data-value]').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    check(cut.length === 0, `no figure is cut off at ${name}`, cut.join(' | '));
    // a much larger sum still fits its card
    await page.route('**/api/dashboard/summary', async (r) => {
      const res = await r.fetch();
      const body = await res.json();
      body.data.administrators.outstanding.amount = 123456789012;
      body.data.administrators.overdue.amount = 98765432109;
      await r.fulfill({ response: res, json: body });
    });
    await page.reload();
    await page.locator('[data-glance-row]').waitFor();
    const wide = await page.locator('[data-value]').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    check(wide.length === 0 && (await layoutQuiet(page)), `nor is one of NGN 1,234,567,890.12 (${name})`, wide.join(' | '));
    await page.unroute('**/api/dashboard/summary');
    await openDashboard(page);
    if (s.phone) {
      const across = await page.locator('[data-tile]').evaluateAll((els) => els.filter((e) => Math.abs(e.getBoundingClientRect().top - els[0].getBoundingClientRect().top) < 2).length);
      check(across === 2, `a phone shows two main tiles across (${name})`);
      const peek = await page.locator('[data-glance-row] [data-tile]').evaluateAll((els) => els.some((e) => { const r = e.getBoundingClientRect(); return r.left < innerWidth - 24 && r.right > innerWidth; }));
      check(peek && await page.locator('[data-glance-arrows]').isHidden(), `the next card peeks in, with no arrows (${name})`);
    }
    await t.shot(page, `dashboard-${viewport.width}-${theme}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/dashboard-full-${viewport.width}-${theme}.png`, fullPage: true });
    // 1130 px is the narrowest five tiles across get: only the dashboard changes there
    if (viewport.width === 1130) { await s.context.close(); continue; }
    for (const route of ['domains?filter=due30', 'tasks/mine?filter=overdue', 'time/mine', 'billing/invoices?filter=overdue', 'projects?filter=active']) {
      await page.goto(`${BASE}/app.html#${route}`);
      await page.getByRole('button', { name: 'Export', exact: true }).waitFor();
      await page.waitForLoadState('networkidle');
      await layout(page, `#${route}`, name);
      await t.shot(page, `${route.replace(/\W+/g, '-')}-${viewport.width}-${theme}`);
    }
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await t.dialogOf(page).waitFor();
    await layout(page, 'the Export dialog', name);
    await t.shot(page, `export-${viewport.width}-${theme}`);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }
}

(async () => {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  try {
    const ids = await seed(db);
    const people = [];
    for (const who of [ADMIN, DEV, LEAD]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 422, 423]);
      await t.signIn(s.page, who);
      people.push(s);
    }
    const [admin, dev, lead] = people.map((s) => s.page);
    await tileChecks(admin, dev, db, ids);
    await exportChecks(admin, dev, lead, db, ids);
    for (const s of people) await s.context.close();
    await screens(browser, ids);
    await looks(browser);
  } catch (err) {
    check(false, 'the walkthrough ran to its end', err.stack || err.message);
  }
  await browser.close();
  await db.end();
  t.finish(started);
})();
