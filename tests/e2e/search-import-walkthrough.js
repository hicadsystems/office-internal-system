#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the search and the imports (WP5).
 *
 * Through the API: the search (2 characters at least; a server found by its IP with what runs on it, an environment
 * and a repo by their URL, a project and a client by name, a domain; LIKE's own characters match only themselves; a
 * Legacy stub and a deleted project are never found; a Developer's results; nothing from the vault; a person with no
 * searched screen refused); the imports (administrators only: a Developer is refused every route; the types and their
 * columns; each template's header row; a file with good and bad rows reviewed, every problem by row, field and problem,
 * nothing saved and the file gone from storage/imports/; the problem rows as a file; a confirmed count that no longer
 * matches refused with nothing saved; the import of the ready rows in one transaction with its audit rows; the same
 * file again has nothing to import; projects with their lead, lookups by code or name and every kind of bad row;
 * servers, then found by their IP; not an .xlsx, a missing column and a file over 5 MB refused).
 * On screen at 1440 px light, every action once: Ctrl K by IP (Enter opens the server), by URL (the environment opens
 * its project's tab) and a client (its dialog opens); Imports: the type, Download Template, Choose File, the review,
 * Download (problem rows), Import with its confirmation, the result and Open Servers. At 1440 dark and 390 light and
 * dark: the Imports page, its review and its confirmation, and Ctrl K with records. What a Developer sees: no Imports in
 * the menu, the page refused, and Ctrl K finding records. No sideways scroll, the layout rules hold and no browser
 * errors anywhere.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/search-import-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It makes its own clients,
 * projects and servers (names starting "wt<n>") and leaves them: they are demo rows. It prints its time and fails over
 * 5 minutes, or on any browser error.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const mysql = require('mysql2/promise');
const ExcelJS = require('exceljs');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const IMPORT_DIR = path.join(ROOT, 'storage', 'imports');
const ADMIN = { username: 'admin', password: 'Admin123' };
const LEAD = { username: 'lead1', password: 'Lead1234' }; // leads Fleet Tracker and Greenfield Results
const MEMBER = { username: 'dev1', password: 'Dev12345' }; // a Developer on Fleet Tracker
const TAG = `wt${String(Date.now()).slice(-5)}`;
const UP = TAG.replace(/\d/g, (d) => 'ABCDEFGHIJ'[d]).toUpperCase().slice(0, 6); // a task prefix of capitals only
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'ois-wt-import-'));

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  dateStrings: true,
});

/** An .xlsx made the way a person would: a header row, then the rows. Resolves its bytes (and writes it to `file`). */
async function workbook(headers, rows, file = null) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  if (file) fs.writeFileSync(file, bytes);
  return bytes;
}

async function sheetRows(bytes) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes);
  const ws = wb.worksheets[0];
  const out = [];
  ws.eachRow((row) => out.push(row.values.slice(1).map((v) => (v === null || v === undefined ? '' : String(v)))));
  return out;
}

/** A POST of a file's raw bytes from the page, with the app's CSRF header: { status, type, body (JSON) | bytes }. */
const upload = (page, url, bytes) => page.evaluate(async ({ url, b64 }) => {
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
  const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'ois', 'Content-Type': 'application/octet-stream' }, body: buf });
  const type = res.headers.get('content-type') || '';
  if (type.includes('json')) return { status: res.status, type, body: await res.json() };
  const raw = new Uint8Array(await res.arrayBuffer());
  let s = '';
  for (let i = 0; i < raw.length; i += 0x8000) s += String.fromCharCode(...raw.subarray(i, i + 0x8000));
  return { status: res.status, type, b64: btoa(s) };
}, { url, b64: bytes.toString('base64') }).then((r) => (r.b64 !== undefined ? { ...r, bytes: Buffer.from(r.b64, 'base64') } : r));

/** A GET of a file from the page: { status, type, disposition, bytes }. */
const download = (page, url) => page.evaluate(async (u) => {
  const res = await fetch(u, { credentials: 'same-origin' });
  const raw = new Uint8Array(await res.arrayBuffer());
  let s = '';
  for (let i = 0; i < raw.length; i += 0x8000) s += String.fromCharCode(...raw.subarray(i, i + 0x8000));
  return { status: res.status, type: res.headers.get('content-type') || '', disposition: res.headers.get('content-disposition') || '', b64: btoa(s) };
}, url).then((r) => ({ ...r, bytes: Buffer.from(r.b64, 'base64') }));

const importDirEmpty = () => !fs.existsSync(IMPORT_DIR) || fs.readdirSync(IMPORT_DIR).length === 0;
const count = async (db, sql, params = []) => Number((await db.query(sql, params))[0][0].n);

const CLIENT_HEAD = ['Name', 'Notes', 'Contact Name', 'Contact Role', 'Contact E-mail', 'Contact Phone'];
const PROJECT_HEAD = ['Name', 'Client', 'Task Key Prefix', 'Project Type', 'Engagement Type', 'Status', 'Lead', 'Start Date', 'End Date', 'Description'];
const SERVER_HEAD = ['Name', 'Provider', 'IP or Panel URL', 'Operating System', 'Renewal Date', 'Notes'];

// ---------------------------------------------------------------------------------------------------- the search
async function searchChecks({ admin, member }) {
  section('Search');
  const find = (page, q) => t.api(page, 'GET', `/api/search?q=${encodeURIComponent(q)}`);
  const short = await find(admin, 'v');
  check(short.status === 422 && short.body.error.fields.q, 'one character is refused: 2 at least (422)');

  const ip = await find(admin, '203.0.113.22');
  const srv = ip.body.data.results.find((r) => r.kind === 'server');
  check(ip.status === 200 && srv && srv.label === 'vps-lagos-02' && srv.address === '203.0.113.22', 'a server is found by its IP');
  check(srv && srv.runs.includes('Fleet Tracker') && srv.runs.includes('Greenfield Results'), 'and its result says what runs on it');

  const url = await find(admin, 'fleet.lagoon.example');
  const env = url.body.data.results.find((r) => r.kind === 'environment');
  check(env && env.label === 'https://fleet.lagoon.example' && env.project.name === 'Fleet Tracker' && 'logoUrl' in env.project && env.server.name === 'vps-lagos-01',
    'an environment is found by its URL, with its project ({ id, name, logoUrl }) and its server');
  const repo = (await find(admin, 'github.com/hicad-demo/fleet')).body.data.results.filter((r) => r.kind === 'repo');
  check(repo.length >= 1 && repo.every((r) => r.project.name === 'Fleet Tracker' && 'logoUrl' in r.project), 'a repo is found by its URL, with its project');

  const byName = (await find(admin, 'Fleet Tracker')).body.data.results;
  check(byName[0].kind === 'project' && byName[0].label === 'Fleet Tracker' && byName[0].client === 'Lagoon Logistics Ltd' && 'logoUrl' in byName[0].project,
    'a project is found by its name, first, with its client and logo');
  check((await find(admin, 'FLT')).body.data.results.some((r) => r.kind === 'project' && r.label === 'Fleet Tracker'), 'and by its task prefix');
  check((await find(admin, 'lagoon logistics')).body.data.results.some((r) => r.kind === 'client' && r.label === 'Lagoon Logistics Ltd'), 'a client by its name, any letter case');
  check((await find(admin, 'khb.example')).body.data.results.some((r) => r.kind === 'domain' && r.label === 'khb.example' && /^\d{4}-\d{2}-\d{2}$/.test(r.expiryDate)), 'a domain by its name, with its expiry');
  check((await find(admin, '%%')).body.data.results.length === 0 && (await find(admin, '__')).body.data.results.length === 0, 'LIKE\'s own characters (% and _) match only themselves');

  const legacy = await t.api(admin, 'POST', '/api/projects/legacy', { name: `${TAG} Legacy Stub` });
  const gone = await t.api(admin, 'POST', '/api/projects/legacy', { name: `${TAG} Deleted Stub` });
  await t.api(admin, 'DELETE', `/api/projects/${gone.body.data.id}`);
  const stubs = (await find(admin, `${TAG} `)).body.data.results.filter((r) => r.kind === 'project');
  check(legacy.status === 201 && stubs.length === 0, 'a Legacy stub and a deleted project are never found, as every list leaves them out');

  const dev = await find(member, '203.0.113.22');
  check(dev.status === 200 && dev.body.data.results.some((r) => r.kind === 'server' && r.runs.includes('Fleet Tracker')), 'a Developer\'s search finds the server by its IP, with what runs on it');
  const devFleet = (await find(member, 'fleet')).body.data.results;
  check(['project', 'environment', 'repo'].every((k) => devFleet.some((r) => r.kind === k)), 'a Developer finds projects, environments and repos (they may view them)');
  const kinds = new Set([...byName, ...devFleet, ...ip.body.data.results].map((r) => r.kind));
  check([...kinds].every((k) => ['project', 'client', 'server', 'environment', 'domain', 'repo'].includes(k)), 'nothing from the vault, only the six kinds of record', [...kinds].join(', '));
}

// ---------------------------------------------------------------------------------------------------- the imports
async function importChecks({ admin, member }, db) {
  section('Imports: administrators only');
  check((await t.api(member, 'GET', '/api/imports')).status === 403, 'a Developer may not see the imports (403)');
  check((await download(member, '/api/imports/clients/template')).status === 403, 'nor download a template (403)');
  const tiny = await workbook(CLIENT_HEAD, [[`${TAG} Dev Client`]]);
  check((await upload(member, '/api/imports/clients/review', tiny)).status === 403 && (await upload(member, '/api/imports/clients', tiny)).status === 403,
    'nor review or import a file (403)');
  check(await count(db, 'SELECT COUNT(*) AS n FROM clients WHERE name = ?', [`${TAG} Dev Client`]) === 0, 'and nothing of theirs is saved');

  const types = await t.api(admin, 'GET', '/api/imports');
  check(types.status === 200 && types.body.data.map((x) => x.type).join() === 'clients,projects,servers', 'an administrator sees the three imports');
  const pcols = types.body.data.find((x) => x.type === 'projects').columns;
  check(pcols.map((c) => c.header).join('|') === PROJECT_HEAD.join('|') && pcols.filter((c) => c.required).length === 7, 'each with its template columns, required or optional (Projects: 7 of 10 required)');
  for (const [type, head] of [['clients', CLIENT_HEAD], ['projects', PROJECT_HEAD], ['servers', SERVER_HEAD]]) {
    const tpl = await download(admin, `/api/imports/${type}/template`);
    const rows = tpl.status === 200 ? await sheetRows(tpl.bytes) : [];
    check(tpl.status === 200 && /spreadsheetml/.test(tpl.type) && tpl.disposition.includes(`${type}-template.xlsx`) && rows.length === 1 && rows[0].join('|') === head.join('|'),
      `the ${type} template is an .xlsx with its columns in order and no rows`);
  }

  section('Imports: clients, with good and bad rows');
  const existing = 'Lagoon Logistics Ltd';
  const clientRows = [
    [`${TAG} Harbour Point`, 'From the old sheet.', 'Tola Fashola', 'Operations', 'tola@harbour.example', '0803 000 0000'],
    [existing, '', '', '', '', ''],
    ['', 'A row with no name', '', '', '', ''],
    [`${TAG} Sunrise`, '', '', '', 'tola@harbour', ''],
    [`${TAG} Metro Print`, '', '', 'Owner', '', ''],
    [`${TAG} Harbour Point`, '', '', '', '', ''],
    [`${TAG} Crescent Bakers`, '', 'Ibe Chukwu', '', '', ''],
    ['', '', '', '', '', ''],
  ];
  const clientFile = await workbook(CLIENT_HEAD, clientRows);
  const before = await count(db, 'SELECT COUNT(*) AS n FROM clients');
  const rev = await upload(admin, '/api/imports/clients/review', clientFile);
  const r = rev.body.data;
  check(rev.status === 200 && r.rowsRead === 7 && r.readyCount === 2 && r.problemRowCount === 5, 'the review reads every row (an empty one is skipped): 7 read, 2 ready, 5 problem rows');
  const has = (row, field, re) => r.problems.some((p) => p.row === row && p.field === field && re.test(p.problem));
  check(has(3, 'Name', /already exists \(a duplicate of a client on file\)/), 'a client already on file is a problem row (row 3, Name)');
  check(has(4, 'Name', /^Empty: every client needs a name\.$/), 'an empty name is one (row 4)');
  check(has(5, 'Contact E-mail', /"tola@harbour" is not a valid e-mail address/), 'a bad e-mail is one (row 5)');
  check(has(6, 'Contact Name', /a contact needs a name/), 'a contact without a name is one (row 6)');
  check(has(7, 'Name', /is in the file twice \(rows 2 and 7\)/), 'a name twice in the file is one, the later row (row 7)');
  check(r.ready.map((x) => x.row).join() === '2,8' && r.ready[0].subtitle === 'Contact: Tola Fashola', 'the ready rows are listed by row, with their contact');
  check(await count(db, 'SELECT COUNT(*) AS n FROM clients') === before && importDirEmpty(), 'nothing is saved by the review, and the file is gone from storage/imports/');

  const probs = await upload(admin, '/api/imports/clients/problems', clientFile);
  const prow = probs.status === 200 ? await sheetRows(probs.bytes) : [];
  check(probs.status === 200 && prow.length === 6 && prow[0][0] === 'Row' && prow[0].at(-1) === 'Problems' && prow[3].at(-1).includes('not a valid e-mail address'),
    'the problem rows download as an .xlsx: each row as the file had it, with its problems');

  const stale = await upload(admin, '/api/imports/clients?expect=3', clientFile);
  check(stale.status === 409 && stale.body.error.code === 'IMPORT_CHANGED' && await count(db, 'SELECT COUNT(*) AS n FROM clients') === before,
    'an import whose confirmed count no longer matches is refused, and nothing is saved (409 IMPORT_CHANGED)');
  const auditBefore = await count(db, 'SELECT COUNT(*) AS n FROM audit_trail');
  const imp = await upload(admin, '/api/imports/clients?expect=2', clientFile);
  const res = imp.body.data;
  check(imp.status === 201 && res.imported === 2 && res.problemRowCount === 5 && res.records.map((x) => x.title).join('|') === `${TAG} Harbour Point|${TAG} Crescent Bakers`,
    'the 2 ready rows are imported; the 5 problem rows left out');
  check(await count(db, 'SELECT COUNT(*) AS n FROM clients') === before + 2 && importDirEmpty(), 'the clients are on file, and the file is gone again');
  const [[contact]] = await db.query('SELECT k.name, k.role, k.email, k.phone FROM client_contacts k JOIN clients c ON c.id = k.client_id WHERE c.name = ?', [`${TAG} Harbour Point`]);
  check(contact && contact.name === 'Tola Fashola' && contact.email === 'tola@harbour.example' && contact.phone === '0803 000 0000', 'with the main contact from the row');
  const [audits] = await db.query('SELECT action, table_name, username FROM audit_trail ORDER BY id DESC LIMIT 4');
  check(await count(db, 'SELECT COUNT(*) AS n FROM audit_trail') === auditBefore + 4 && audits.every((a) => a.action === 'INSERT' && a.username === 'admin')
    && audits.reverse().map((a) => a.table_name).join() === 'clients,client_contacts,clients,client_contacts',
  'each imported record has its audit row (two clients, each with its contact), by the administrator');
  check((await t.api(admin, 'GET', `/api/projects/clients/${res.records[0].id}`)).body.data.contacts.length === 1 && res.records[0].href === `clients?open=${res.records[0].id}`,
    'each result opens its record');
  const again = await upload(admin, '/api/imports/clients/review', clientFile);
  const nothing = await upload(admin, '/api/imports/clients', clientFile);
  check(again.body.data.readyCount === 0 && nothing.status === 422, 'the same file again has nothing ready, and importing it is refused (422)');

  section('Imports: projects, lookups by code or name');
  const proj = await workbook(PROJECT_HEAD, [
    [`${TAG} Dispatch Console`, `${TAG} Harbour Point`, UP.toLowerCase(), 'web_app', 'New', 'IN_PROGRESS', 'LEAD1', '01/02/2026', new Date(Date.UTC(2026, 11, 31)), 'Imported.'],
    [`${TAG} Bad Client`, 'Harbour Point', 'QZXA', 'Web Application', 'New', 'Planned', 'lead1', '', '', ''],
    [`${TAG} Bad Date`, existing, 'QZXB', 'Website', 'Maintenance', 'Planned', 'lead1', '31/02/2026', '', ''],
    [`${TAG} Used Prefix`, existing, 'FLT', 'Website', 'Maintenance', 'Planned', 'lead1', '', '', ''],
    [`${TAG} Bad Status`, existing, 'QZXC', 'Website', 'Maintenance', 'Underway', 'lead1', '', '', ''],
    [`${TAG} Bad Lead`, existing, 'QZXD', 'Website', 'Maintenance', 'Planned', 'tolu', '', '', ''],
    [`${TAG} Ends Early`, existing, 'QZXE', 'Website', 'Maintenance', 'Planned', 'lead1', '01/06/2026', '01/05/2026', ''],
    [`${TAG} Same Prefix`, existing, UP, 'Website', 'Maintenance', 'Planned', 'lead1', 'Dec 2026', '', ''],
  ]);
  const pr = (await upload(admin, '/api/imports/projects/review', proj)).body.data;
  const phas = (row, field, re) => pr.problems.some((p) => p.row === row && p.field === field && re.test(p.problem));
  check(pr.readyCount === 1 && pr.problemRowCount === 7, 'the review: 1 ready, 7 problem rows');
  check(phas(3, 'Client', /"Harbour Point" is not a client on file/) && phas(4, 'Start Date', /"31\/02\/2026" is not a real date/)
    && phas(5, 'Task Key Prefix', /FLT is already used by Fleet Tracker/) && phas(6, 'Status', /"Underway" is not a project status/)
    && phas(7, 'Lead', /"tolu" is not a user/) && phas(8, 'End Date', /end date is before the start date/)
    && phas(9, 'Task Key Prefix', /is in the file twice \(rows 2 and 9\)/) && phas(9, 'Start Date', /"Dec 2026" is not a date/),
  'an unknown client, a bad date, a prefix in use, an unknown status, a lead who is not a user, an end before the start and a prefix twice are problem rows');
  const pimp = await upload(admin, '/api/imports/projects?expect=1', proj);
  const pid = pimp.body.data.records[0].id;
  const made = (await t.api(admin, 'GET', `/api/projects/${pid}`)).body.data;
  check(pimp.status === 201 && made.taskPrefix === UP && made.status.code === 'IN_PROGRESS' && made.type.name === 'Web Application' && made.engagement.name === 'New'
    && made.startDate === '2026-02-01' && made.endDate === '2026-12-31', 'the project is imported: lookups matched by code or name, any case; a typed date and an Excel date read');
  check(made.members.length === 1 && made.members[0].username === 'lead1' && made.members[0].role === 'lead', 'with its lead (a username, any case)');
  const [pa] = await db.query("SELECT table_name FROM audit_trail WHERE (table_name = 'projects' AND record_id = ?) OR (table_name = 'project_members' AND record_id LIKE ?)", [String(pid), `${pid}/%`]);
  check(pa.length === 2, 'and its audit rows (the project and its lead), which its Activity tab reads');

  section('Imports: servers, then found by their IP');
  const ipGood = `198.51.100.${(Number(TAG.slice(-2)) % 200) + 20}`;
  const srv = await workbook(SERVER_HEAD, [
    [`${TAG}-vps-01`, 'contabo', ipGood, 'Ubuntu 24.04', '15/01/2027', 'No passwords here.'],
    ['vps-lagos-01', 'Contabo', '203.0.113.50', '', '', ''],
    [`${TAG}-vps-02`, 'Contabo', '203.0.113.999', '', 'Dec 2026', ''],
    [`${TAG}-vps-03`, '', 'https://panel.example.com', '', '', ''],
    [`${TAG}-vps-04`, 'No Such Host', '203.0.113.60', '', '', ''],
  ]);
  const sr = (await upload(admin, '/api/imports/servers/review', srv)).body.data;
  const shas = (row, field, re) => sr.problems.some((p) => p.row === row && p.field === field && re.test(p.problem));
  check(sr.readyCount === 1 && shas(3, 'Name', /vps-lagos-01 already exists/) && shas(4, 'IP or Panel URL', /"203.0.113.999" is not a valid address/)
    && shas(4, 'Renewal Date', /"Dec 2026" is not a date/) && shas(5, 'Provider', /^Empty: every server needs a provider\.$/), 'a duplicate, a bad IP, a bad date and an empty provider are problem rows');
  check(shas(6, 'Provider', /^"No Such Host" is not a server provider\.$/), 'and so is a provider that is not in Static Tables');
  const simp = await upload(admin, '/api/imports/servers?expect=1', srv);
  const found = (await t.api(member, 'GET', `/api/search?q=${ipGood}`)).body.data.results;
  check(simp.status === 201 && found.length === 1 && found[0].label === `${TAG}-vps-01` && found[0].runs.length === 0, 'the server is imported, and a Developer finds it by its IP (nothing runs on it yet)');
  const [[sv]] = await db.query('SELECT renewal_date, notes FROM servers WHERE name = ?', [`${TAG}-vps-01`]);
  check(sv.renewal_date === '2027-01-15' && sv.notes === 'No passwords here.', 'with its renewal date and notes');

  section('Imports: files that are refused');
  const notXlsx = await upload(admin, '/api/imports/clients/review', Buffer.from('Name,Notes\nA,B\n'));
  check(notXlsx.status === 422 && /not an Excel workbook/.test(notXlsx.body.error.message), 'a file that is not an .xlsx (a CSV) is refused (422)');
  const noCol = await upload(admin, '/api/imports/servers/review', await workbook(['Name', 'Notes'], [['x', 'y']]));
  check(noCol.status === 422 && /Missing: Provider, IP or Panel URL/.test(noCol.body.error.message), 'a file without a required column is refused, naming it (422)');
  const big = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(5 * 1024 * 1024 + 10)]);
  const tooBig = await upload(admin, '/api/imports/clients/review', big);
  check(tooBig.status === 413 && tooBig.body.error.code === 'IMPORT_TOO_LARGE', 'a file over 5 MB is refused (413)');
  check(importDirEmpty(), 'and storage/imports/ is empty after every request');
}

// ---------------------------------------------------------------------------------------------------- the screens
async function layout(page, what, name) {
  const issues = await t.layoutIssues(page);
  check(await t.noSideScroll(page) && issues.length === 0, `${what} holds the layout rules at ${name}`, issues.join(' | '));
}

async function openPalette(page, phone) {
  if (phone) await page.locator('button[aria-label="Search"]:visible').first().click();
  else await page.keyboard.press('Control+k');
  const input = page.locator('#palette-results').locator('xpath=..').locator('input');
  await input.waitFor();
  return input;
}

async function paletteFind(page, input, q, label) {
  await input.fill(q);
  const row = page.locator('#palette-results [role="option"]', { hasText: label }).first();
  await row.waitFor();
  return row;
}

async function screensActions(browser, files) {
  section('On screen at 1440 px, light: every action once');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, ADMIN);
  const { page } = s;
  const name = '1440 px, light';

  // Ctrl K: a server by its IP (Enter opens it), an environment by its URL, a client (its dialog)
  await page.goto(`${BASE}/app.html#dashboard`);
  await page.locator('[data-page-header]').first().waitFor();
  check(/Search projects, clients, URLs, servers, IPs/.test(await page.locator('#search-open').textContent()), 'the top bar\'s search names what it finds');
  let input = await openPalette(page, false);
  await input.fill('v');
  await page.locator('#palette-results', { hasText: 'Type 2 characters or more' }).waitFor();
  check(true, 'one character asks for two');
  let row = await paletteFind(page, input, '203.0.113.22', 'vps-lagos-02');
  check(/Server · 203\.0\.113\.22 · runs .*Fleet Tracker/.test(await row.textContent()), 'Ctrl K finds a server by its IP, with what runs on it');
  await layout(page, 'Ctrl K with records', name);
  await t.shot(page, 'palette-ip-1440-light');
  await page.keyboard.press('Enter');
  await page.waitForURL(/#servers\/\d+$/);
  await page.locator('[data-server-head]').waitFor();
  check(await page.locator('[data-server-head] h1').textContent() === 'vps-lagos-02', 'Enter opens the server');
  input = await openPalette(page, false);
  row = await paletteFind(page, input, 'fleet.lagoon', 'fleet.lagoon.example');
  check(/Live · Fleet Tracker · on vps-lagos-01/.test(await row.textContent()) && await row.locator('[data-avatar]').count() === 1, 'an environment by its URL, with its project\'s avatar');
  await row.click();
  await page.waitForURL(/#projects\/\d+\/environments$/);
  await page.locator('[data-environment="https://fleet.lagoon.example"]').waitFor();
  check(true, 'it opens the project\'s Environments tab');
  input = await openPalette(page, false);
  row = await paletteFind(page, input, `${TAG} Harbour`, `${TAG} Harbour Point`);
  await row.click();
  const dlg = t.dialogOf(page);
  await dlg.locator('h2', { hasText: `${TAG} Harbour Point` }).waitFor();
  check(await dlg.getByText('Tola Fashola').count() >= 1, 'a client opens its dialog, with the imported contact');
  await page.keyboard.press('Escape');
  await dlg.waitFor({ state: 'detached' });

  // Imports: the page, the type, Download Template, Choose File, the review, Download, Import and the result
  await page.locator('a[href="#admin/imports"]').first().click();
  await page.locator('[data-template-columns]').waitFor();
  check(await page.locator('[data-import-type]').count() === 3, 'Imports offers Clients, Projects and Servers');
  await layout(page, 'Imports', name);
  await t.shot(page, 'imports-1440-light');
  await page.locator('[data-import-type="servers"]').click();
  check(await page.locator('[data-template-columns] li').count() === 6 && await page.locator('[data-template-columns] li', { hasText: 'IP or Panel URL' }).getByText('Required').count() === 1,
    'Servers shows its 6 template columns, required or optional');
  const [tpl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Template' }).click()]);
  check(tpl.suggestedFilename() === 'servers-template.xlsx', 'Download Template gives servers-template.xlsx');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose File' }).click()]);
  await chooser.setFiles(files.servers);
  await page.locator('[data-stat="ready"]').waitFor();
  const stat = async (k) => (await page.locator(`[data-stat="${k}"] p`).nth(1).textContent()).trim();
  check(await stat('read') === '13' && await stat('ready') === '11' && await stat('problems') === '2', 'the review: 13 rows read, 11 ready, 2 problem rows');
  check(await page.locator('[data-problems] tbody tr').count() === 2 && await page.locator('[data-ready-rows] li').count() === 10, 'problem rows by row, field and problem; the ready rows 10 a page');
  await page.getByRole('button', { name: 'Next Page' }).last().click();
  check(await page.locator('[data-ready-rows] li').count() === 1, 'the second page of ready rows holds the 11th');
  await layout(page, 'the review', name);
  await t.shot(page, 'imports-review-1440-light');
  const [prob] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).click()]);
  check(prob.suggestedFilename() === 'servers-problem-rows.xlsx', 'Download gives the problem rows as a file');
  await page.locator('[data-import-run]').click();
  const confirm = t.dialogOf(page);
  await confirm.getByText('Import the 11 ready rows now, in one transaction?').waitFor();
  await layout(page, 'the import\'s confirmation', name);
  await t.footBtn(confirm, 'Import').click();
  await page.locator('[data-import-result]').waitFor();
  check(await page.locator('[data-import-result]').textContent() === 'Imported 11 servers' && await page.locator('[data-imported-records] li').count() === 10,
    'the result: 11 servers imported, listed 10 a page, each a link');
  await layout(page, 'the result', name);
  await t.shot(page, 'imports-done-1440-light');
  await page.getByRole('link', { name: 'Open Servers' }).click();
  await page.waitForURL(/#servers$/);
  await page.locator('tbody tr').first().waitFor();
  check(true, 'Open Servers goes to the list');
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();
}

async function screensLook(browser, files) {
  section('Each page and its main dialog: 1440 px dark, 390 px light and dark');
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, ADMIN);
    const { page } = s;
    await page.goto(`${BASE}/app.html#admin/imports`);
    await page.locator('[data-template-columns]').waitFor();
    await layout(page, 'Imports', name);
    await t.shot(page, `imports-${viewport.width}-${theme}`);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Choose File' }).click()]);
    await chooser.setFiles(files.clients);
    await page.locator('[data-stat="ready"]').waitFor();
    await layout(page, 'the review', name);
    await t.shot(page, `imports-review-${viewport.width}-${theme}`);
    await page.locator('[data-import-run]').click();
    await t.dialogOf(page).getByText('ready rows now').waitFor();
    await layout(page, 'the import\'s confirmation', name);
    await page.keyboard.press('Escape');
    await t.dialogOf(page).waitFor({ state: 'detached' });

    const input = await openPalette(page, s.phone);
    await paletteFind(page, input, '203.0.113.21', 'vps-lagos-01');
    await layout(page, 'Ctrl K with records', name);
    await t.shot(page, `palette-${viewport.width}-${theme}`);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }

  section('What a Developer sees');
  const d = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 422, 423]);
  await t.signIn(d.page, MEMBER);
  await d.page.goto(`${BASE}/app.html#dashboard`);
  await d.page.locator('[data-page-header]').first().waitFor();
  check(await d.page.locator('a[href="#admin/imports"]').count() === 0, 'no Imports in the menu');
  await d.page.goto(`${BASE}/app.html#admin/imports`);
  await d.page.getByText('You Do Not Have Access to This Page').waitFor();
  check(await d.page.locator('[data-template-columns]').count() === 0, 'and the page refuses a direct visit');
  const input = await openPalette(d.page, false);
  await paletteFind(d.page, input, '203.0.113.22', 'vps-lagos-02');
  check(true, 'Ctrl K finds a server by its IP for a Developer');
  check(d.errors.length === 0, 'no browser errors for the Developer', d.errors.join(' | '));
  await d.context.close();
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  const ctxs = [];
  try {
    const pages = {};
    for (const [key, who] of [['admin', ADMIN], ['lead', LEAD], ['member', MEMBER]]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 409, 413, 422]);
      check(await t.signIn(s.page, who) === 'app', `${who.username} signs in`);
      await s.page.goto(`${BASE}/app.html#dashboard`);
      pages[key] = s.page;
      ctxs.push(s);
    }
    await searchChecks(pages);
    await importChecks(pages, db);

    // the files the screens choose: 13 servers (11 ready, 2 problem rows) and a few clients
    const servers = [];
    for (let i = 1; i <= 11; i += 1) servers.push([`${TAG}-scr-${String(i).padStart(2, '0')}`, 'Contabo', `192.0.2.${i}`, 'Ubuntu 24.04', '', '']);
    servers.push(['vps-lagos-01', 'Contabo', '192.0.2.200', '', '', ''], [`${TAG}-scr-bad`, 'Contabo', '192.0.2.300', '', '', '']);
    const files = { servers: path.join(TMP, 'servers-to-import.xlsx'), clients: path.join(TMP, 'clients-to-import.xlsx') };
    await workbook(SERVER_HEAD, servers, files.servers);
    await workbook(CLIENT_HEAD, [[`${TAG} Screen Client`, '', 'Hauwa Bello', '', '', ''], ['Lagoon Logistics Ltd', '', '', '', '', '']], files.clients);
    await screensActions(browser, files);
    await screensLook(browser, files);
  } finally {
    for (const s of ctxs) await s.context.close().catch(() => {});
    await browser.close();
    await db.end();
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  t.finish(started);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
