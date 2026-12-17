#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the vault's operations (WP7).
 *
 * Import Passwords, through the API: who may (administrators; a Developer is refused and is not offered the pages); the
 * four templates and a template file; a spreadsheet with its own column names (the matching names chosen for each),
 * good rows on a server, a project, "Project · Environment", "Project / Environment" and Company, and bad rows (an
 * unknown scope, an empty label, an empty password, a missing host, a label twice in the file, a label already in the
 * scope), each listed by row and the file's column; the map refused when a required column is missing or one target
 * is chosen twice; an import refused when the count changed (nothing saved); the import (one transaction, each secret
 * audited as INSERT without its value, a value with a leading zero and a trailing space kept exactly); the same file
 * again has nothing to import; a Generic file (each column a key); a file too large, or not a workbook; NOTHING left in
 * storage/ by any of it.
 *
 * Restore Drill and Keys, through the API: the status with no drill (due), Record Drill's rules (not in the future, an
 * active administrator, a result), a drill older than vault.drill_days (still due), a recent one (not due, the next
 * due day), the history 10 a page; the key custodians named by scripts/vault/custodian.js (an active administrator,
 * the two copies held by two people) and Record a Check's rules; Name Custodian and Change through the API (an active
 * administrator, not the other copy's holder, not in the future; a change starts the last check again; audited) and a
 * holder deactivated in Users flagged for a new one; the daily job's reminder (a due drill on a Monday
 * e-mails the administrators, another day sends nothing, no drill due sends nothing).
 *
 * The restore drill: scripts/vault/restore-drill.js --make-canary (once), a profile photo and a project logo set, a
 * backup made by WP2's script, the drill restoring it into an empty database and folder on this machine: PASSED with the
 * schema, the canary read with the key, the photo and the logo read as pictures; with another key file the canary FAILS.
 *
 * On screen at 1440 px light, every action once: the Vault's two new tabs, Import Passwords (template, Download
 * Template, Choose File, the column map, Preview with every value masked and the problem rows, Import with its
 * confirmation, the closing checklist ticking and counting), Restore Drill and Keys (the banner, the history with its
 * pager, Record Drill, Record a Check, a holder's warning, Change Custodian refused on its field). At 1440 dark and 390 light and dark: each page. No sideways scroll, the layout
 * rules hold, no browser errors. Throughout: NO invented value appears in any answer but a reveal, on any page, in the
 * audit trail, the drill's output, an e-mail or the app's log (APP_LOG, or app.log as CI writes it).
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/vault-import-walkthrough.js
 *
 * The drill needs mysqldump and mysql (or MariaDB's) on the PATH, BACKUP_KEY in .env, and a database user that may
 * create a database: DB_USER, or DB_ADMIN_USER and DB_ADMIN_PASSWORD (the development container: root, rootpw). It
 * makes its own secrets (labels WT<n> ...), drills, a test photo and logo, a backup and a database, and removes the
 * pictures, the backup, the database and the job runs it made when it ends. BASE, SHOTS and CHROME as the other
 * walkthroughs. It prints its time and fails over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const ExcelJS = require('exceljs');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const STORAGE = path.join(ROOT, 'storage');
const ADMIN = { username: 'admin', password: 'Admin123' };
const MEMBER = { username: 'dev1', password: 'Dev12345' };
const TAG = `WT${String(Date.now()).slice(-5)}`;
const RESTORE_DB = `${process.env.DB_NAME || 'ois'}_drill${TAG.toLowerCase()}`;
const APP_LOG = process.env.APP_LOG ? path.resolve(ROOT, process.env.APP_LOG) : path.join(ROOT, 'app.log');
const cleanups = [];

// the walkthrough's own invented values: none may show anywhere but a reveal
const V = {
  p1: `${TAG}-Imp-Pass-1`, p2: `${TAG}-Imp-Pass-2`, p3: `${TAG}-Imp-Pass-3`, p4: `${TAG}-Imp-Pass-4`, p5: `${TAG}-Imp-Pass-5`,
  p6: `${TAG}-Imp-Pass-6`, p7: `${TAG}-Imp-Pass-7`, p8: `${TAG}-Imp-Pass-8`, p9: `${TAG}-Imp-Pass-9`,
  zero: `0${TAG}-lead-zero-trail `, user: `${TAG}_dbuser`, host: `${TAG}-db.internal`, note: `${TAG} invented note`,
  api: `${TAG}_api_key_value`, tok: `${TAG}_token_value`, ui1: `${TAG}-UI-Pass-1`, ui2: `${TAG}-UI-Pass-2`, ui3: `${TAG}-UI-Pass-3`,
};
const PLAINTEXTS = Object.values(V).map((v) => v.trim());
const seen = [];
const leaks = (text) => PLAINTEXTS.filter((p) => String(text).includes(p));

const connect = (admin = false, database = process.env.DB_NAME) => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: admin && process.env.DB_ADMIN_USER ? process.env.DB_ADMIN_USER : process.env.DB_USER,
  password: admin && process.env.DB_ADMIN_USER ? (process.env.DB_ADMIN_PASSWORD || '') : process.env.DB_PASSWORD,
  database,
  dateStrings: true,
});

const node = (script, args = [], env = {}) => spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
  cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 120000,
});

/** A JSON request from the page; every answer that is not a reveal is kept for the leak check. */
async function call(page, method, url, data) {
  const r = await t.api(page, method, url, data);
  if (!/\/reveal$/.test(url)) seen.push(`${method} ${url}: ${JSON.stringify(r.body)}`);
  return r;
}

/** A file's bytes POSTed from the page, as the screen sends them. */
async function postFile(page, url, bytes) {
  const r = await page.evaluate(async ({ url, b64 }) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-Requested-With': 'ois' }, body: bin });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (_) { body = null; }
    return { status: res.status, body, text };
  }, { url, b64: bytes.toString('base64') });
  seen.push(`POST ${url}: ${r.text}`);
  return r;
}

async function fetchRaw(page, url) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u, { credentials: 'same-origin' });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get('content-type') || '', cache: res.headers.get('cache-control') || '', b64: btoa(bin) };
  }, url);
  return { ...r, bytes: Buffer.from(r.b64, 'base64') };
}

const putBytes = (page, url, bytes) => page.evaluate(async ({ url, b64 }) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const res = await fetch(url, { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-Requested-With': 'ois' }, body: bin });
  return { status: res.status };
}, { url, b64: bytes.toString('base64') });

/** An .xlsx made here: the header row, then the rows (arrays). Every cell is text. */
async function workbook(headers, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  ws.addRow(headers);
  for (const r of rows) ws.addRow(r);
  ws.eachRow((row) => row.eachCell({ includeEmpty: true }, (c) => { c.numFmt = '@'; }));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Every file under storage/, except the backups, keys and mail folders the walkthrough does not look at. */
function storageFiles() {
  const out = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const rel = path.relative(STORAGE, full);
      if (/^(backups|keys|mail)(\/|$)/.test(rel)) continue;
      if (e.isDirectory()) walk(full);
      else out.push(rel);
    }
  };
  walk(STORAGE);
  return out.sort();
}

async function picture(color) {
  const { createJimp } = await import('@jimp/core');
  const { defaultFormats, defaultPlugins } = await import('jimp');
  const J = createJimp({ formats: defaultFormats, plugins: defaultPlugins });
  return new J({ width: 120, height: 120, color }).getBuffer('image/png');
}

const mapOf = (cols) => encodeURIComponent(cols.map((c) => `${c.index}:${c.target || ''}`).join(';'));
const localDay = (offset = 0) => {
  const d = new Date(Date.now() + offset * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const nextWeekday = (fromIso, weekday) => {
  const d = new Date(`${fromIso}T00:00:00Z`);
  while (d.getUTCDay() !== weekday) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// ---------------------------------------------------------------------------------------------------- Import Passwords

async function importApi(admin, member, db) {
  section('Import Passwords: who may');
  const listed = await call(admin, 'GET', '/api/vault/import');
  check(listed.status === 200 && listed.body.data.map((x) => x.code).join() === 'VPS,CPANEL,DATABASE,GENERIC', 'an administrator gets the four templates');
  const dbT = listed.body.data.find((x) => x.code === 'DATABASE');
  check(dbT.columns.map((c) => c.header).join('|') === 'Label|Scope|Host|Port|Database Name|User|Password|Notes'
    && dbT.columns.find((c) => c.header === 'Password').secret, 'the Database template: Label, Scope, its fields (Password marked secret) and Notes');
  const refused = await call(member, 'GET', '/api/vault/import');
  const refusedFile = await postFile(member, '/api/vault/import/DATABASE/columns', Buffer.from('PK\u0003\u0004'));
  check(refused.status === 403 && refusedFile.status === 403, 'a Developer is refused (403)');

  const tpl = await fetchRaw(admin, '/api/vault/import/DATABASE/template');
  const twb = new ExcelJS.Workbook();
  await twb.xlsx.load(tpl.bytes);
  const heads = [];
  twb.worksheets[0].getRow(1).eachCell((c) => heads.push(c.value));
  check(tpl.status === 200 && /spreadsheetml/.test(tpl.type) && heads.join('|') === 'Label|Scope|Host|Port|Database Name|User|Password|Notes'
    && twb.worksheets[0].rowCount === 1, 'Download Template gives an .xlsx with the columns and no rows');
  check((await fetchRaw(admin, '/api/vault/import/NOPE/template')).status === 404, 'an unknown template is 404');

  section('Import Passwords: the columns, chosen by their names');
  const storageBefore = storageFiles();
  const before = Number((await db.query('SELECT COUNT(*) AS n FROM secrets'))[0][0].n);
  const [[maxAudit]] = await db.query('SELECT COALESCE(MAX(id), 0) AS id FROM audit_trail');
  const headers = ['System', 'Where', 'Host', 'Port', 'Database', 'Login', 'Pwd', 'Comments', 'Owner'];
  const rows = [
    /* 2 */ [`${TAG} server db`, 'vps-lagos-01', V.host, '3306', 'app', V.user, V.p1, V.note, 'x'],
    /* 3 */ [`${TAG} project db`, 'Fleet Tracker', V.host, '3306', 'fleet', V.user, V.zero, '', ''],
    /* 4 */ [`${TAG} live db`, 'Fleet Tracker · Live', V.host, '3306', 'fleet', V.user, V.p2, '', ''],
    /* 5 */ [`${TAG} staging db`, 'fleet tracker / staging', V.host, '3306', 'fleet', V.user, V.p3, '', ''],
    /* 6 */ [`${TAG} company db`, 'Company', V.host, '5432', 'ledger', V.user, V.p4, '', ''],
    /* 7 */ [`${TAG} unknown`, 'payroll-pc', V.host, '3306', 'x', V.user, V.p5, '', ''],
    /* 8 */ ['', 'vps-lagos-01', V.host, '3306', 'x', V.user, V.p6, '', ''],
    /* 9 */ [`${TAG} no password`, 'vps-lagos-02', V.host, '3306', 'x', V.user, '', '', ''],
    /* 10 */ [`${TAG} no host`, 'vps-lagos-02', '', '3306', 'x', V.user, V.p7, '', ''],
    /* 11 */ [`${TAG} server db`, 'VPS-LAGOS-01', V.host, '3306', 'x', V.user, V.p8, '', ''],
    /* 12 */ ['vps-lagos-01 root', 'vps-lagos-01', V.host, '22', 'x', V.user, V.p9, '', ''],
  ];
  const file = await workbook(headers, rows);
  const cols = await postFile(admin, '/api/vault/import/DATABASE/columns', file);
  const target = (h) => (cols.body.data.columns.find((c) => c.header === h) || {}).target;
  check(cols.status === 200 && cols.body.data.rowCount === rows.length, `the file is read: ${rows.length} rows`);
  check(target('System') === 'label' && target('Where') === 'scope' && target('Host') === 'field.host' && target('Port') === 'field.port'
    && target('Database') === 'field.name' && target('Login') === 'field.user' && target('Pwd') === 'field.password' && target('Comments') === 'notes' && target('Owner') === '',
  'each column is given its target by its name (System, Where, Login, Pwd, Comments...), Owner is ignored');
  check(!leaks(cols.text).length, 'the columns\' answer holds no value');

  section('Import Passwords: the map is checked');
  const noPwd = cols.body.data.columns.map((c) => ({ ...c, target: c.target === 'field.password' ? '' : c.target }));
  const r1 = await postFile(admin, `/api/vault/import/DATABASE/review?map=${mapOf(noPwd)}`, file);
  check(r1.status === 422 && /password/i.test(r1.body.error.message), 'no column for the password is refused (422)', r1.body && r1.body.error && r1.body.error.message);
  const twice = cols.body.data.columns.map((c) => ({ ...c, target: c.header === 'Owner' ? 'label' : c.target }));
  const r2 = await postFile(admin, `/api/vault/import/DATABASE/review?map=${mapOf(twice)}`, file);
  check(r2.status === 422 && /Two columns/.test(r2.body.error.message), 'two columns for one target are refused (422)');

  section('Import Passwords: the preview, every value masked');
  const map = mapOf(cols.body.data.columns);
  const review = await postFile(admin, `/api/vault/import/DATABASE/review?map=${map}`, file);
  const rv = review.body.data;
  const p = (row) => rv.problems.filter((x) => x.row === row);
  check(review.status === 200 && rv.rowsRead === 11 && rv.readyCount === 5 && rv.problemRowCount === 6, `11 rows read, 5 ready, 6 problem rows (${rv && `${rv.rowsRead}/${rv.readyCount}/${rv.problemRowCount}`})`);
  check(rv.rows.find((x) => x.row === 4).scope === 'Fleet Tracker · Live' && rv.rows.find((x) => x.row === 5).scope === 'Fleet Tracker · Staging'
    && rv.rows.find((x) => x.row === 2).scope === 'Server · vps-lagos-01' && rv.rows.find((x) => x.row === 6).scope === 'Company'
    && rv.rows.find((x) => x.row === 3).scope === 'Project · Fleet Tracker', 'a server, a project, "Project · Environment", "project / environment" and Company are found, any letter case');
  check(p(7)[0] && p(7)[0].field === 'Where' && /is not a server, project or environment/.test(p(7)[0].problem), 'an unknown scope: row 7, Where');
  check(p(8)[0] && p(8)[0].field === 'System' && /needs a label/.test(p(8)[0].problem), 'an empty label: row 8, System');
  check(p(9)[0] && p(9)[0].field === 'Pwd' && /nothing to store/.test(p(9)[0].problem), 'an empty password: row 9, Pwd');
  check(p(10)[0] && p(10)[0].field === 'Host' && /needs a host/.test(p(10)[0].problem), 'a missing host: row 10, Host');
  check(p(11)[0] && /already exists in this scope \(row 2\)/.test(p(11)[0].problem), 'a label twice in the file: row 11 names row 2');
  check(p(12)[0] && /already exists in this scope\.$/.test(p(12)[0].problem), 'a label already on file in that scope: row 12');
  check(!leaks(review.text).length && !/"value"|"password"/.test(review.text), 'the preview holds no value, only labels, scopes and problems');
  check(Number((await db.query('SELECT COUNT(*) AS n FROM secrets'))[0][0].n) === before, 'and nothing is saved by it');

  section('Import Passwords: the import');
  const changed = await postFile(admin, `/api/vault/import/DATABASE?map=${map}&expect=4`, file);
  check(changed.status === 409 && changed.body.error.code === 'IMPORT_CHANGED', 'a count different from the one confirmed is refused (409 IMPORT_CHANGED)');
  check(Number((await db.query('SELECT COUNT(*) AS n FROM secrets'))[0][0].n) === before, 'and nothing is saved');
  const done = await postFile(admin, `/api/vault/import/DATABASE?map=${map}&expect=5`, file);
  const d = done.body && done.body.data;
  check(done.status === 201 && d.imported === 5 && d.problemRowCount === 6 && d.secrets.length === 5, 'the 5 ready rows are imported in one transaction; 6 left out');
  check(Number((await db.query('SELECT COUNT(*) AS n FROM secrets'))[0][0].n) === before + 5, 'five secrets are on file');
  const [rowsOnFile] = await db.query("SELECT s.id, s.scope_type, s.key_version, s.ciphertext FROM secrets s WHERE s.label LIKE CONCAT(?, '%') ORDER BY s.id", [TAG]);
  check(rowsOnFile.map((x) => x.scope_type).join() === 'server,project,environment,environment,company', 'each in its scope (server, project, two environments, company)');
  check(rowsOnFile.every((x) => x.key_version && !leaks(Buffer.from(x.ciphertext).toString('latin1')).length), 'each encrypted with the current key version: no value in the table');
  check(!leaks(done.text).length, 'the result holds labels and scopes only');

  const zeroId = d.secrets.find((x) => x.row === 3).id;
  await call(admin, 'POST', '/api/auth/confirm', { password: ADMIN.password });
  const shown = await t.api(admin, 'POST', `/api/vault/secrets/${zeroId}/reveal`);
  const pwd = shown.body && shown.body.data.fields.find((f) => f.key === 'password');
  check(shown.status === 200 && pwd && pwd.value === V.zero, 'a revealed import reads exactly as typed (a leading zero and a trailing space kept)');
  const notes = (await t.api(admin, 'POST', `/api/vault/secrets/${d.secrets.find((x) => x.row === 2).id}/reveal`)).body.data.notes;
  check(notes === V.note, 'its notes are encrypted with it');

  const [audits] = await db.query("SELECT action, table_name, record_id, changes FROM audit_trail WHERE id > ? AND table_name = 'secrets'", [maxAudit.id]);
  const inserts = audits.filter((a) => a.action === 'INSERT');
  check(inserts.length === 5 && inserts.every((a) => /Import Passwords/.test(JSON.stringify(a.changes))), 'each secret is in the Audit Trail as INSERT, marked as imported');
  const [allAudit] = await db.query('SELECT * FROM audit_trail WHERE id > ?', [maxAudit.id]);
  check(!leaks(JSON.stringify(allAudit)).length, 'no audit row holds a value');

  const again = await postFile(admin, `/api/vault/import/DATABASE?map=${map}&expect=0`, file);
  check(again.status === 422, 'the same file again has nothing ready to import (every label now exists)');

  section('Import Passwords: a Generic file, each column a key');
  const gfile = await workbook(['Label', 'Scope', 'API_KEY', 'Secret Token', 'Notes'], [[`${TAG} generic`, 'Health Board Website', V.api, V.tok, ''], [`${TAG} generic empty`, 'Company', '', '', '']]);
  const gcols = await postFile(admin, '/api/vault/import/GENERIC/columns', gfile);
  const gt = (h) => gcols.body.data.columns.find((c) => c.header === h).target;
  check(gt('API_KEY') === 'pair' && gt('Secret Token') === 'pair' && gt('Label') === 'label' && gt('Notes') === 'notes', 'its value columns are keys and values');
  const gmap = mapOf(gcols.body.data.columns);
  const grev = (await postFile(admin, `/api/vault/import/GENERIC/review?map=${gmap}`, gfile)).body.data;
  check(grev.readyCount === 1 && grev.problems[0].row === 3 && /nothing to store/.test(grev.problems[0].problem), 'a row with no value is a problem row');
  const gdone = await postFile(admin, `/api/vault/import/GENERIC?map=${gmap}&expect=1`, gfile);
  const gshown = (await t.api(admin, 'POST', `/api/vault/secrets/${gdone.body.data.secrets[0].id}/reveal`)).body.data;
  check(gdone.status === 201 && gshown.pairs.map((x) => `${x.key}=${x.value}`).join('|') === `API_KEY=${V.api}|Secret_Token=${V.tok}`, 'imported, the column names as keys (a space becomes _)');

  section('Import Passwords: files refused, and nothing kept');
  const big = await postFile(admin, '/api/vault/import/DATABASE/columns', Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(5 * 1024 * 1024 + 10)]));
  check(big.status === 413 && big.body.error.code === 'IMPORT_TOO_LARGE', 'a file over 5 MB is refused (413)');
  const notXlsx = await postFile(admin, '/api/vault/import/DATABASE/columns', Buffer.from(`Label,Scope,Pwd\nx,Company,${V.p5}\n`));
  check(notXlsx.status === 422 && !leaks(notXlsx.text).length, 'a file that is not a workbook is refused (422), its content not quoted');
  check(JSON.stringify(storageFiles()) === JSON.stringify(storageBefore) && !storageFiles().some((f) => f.startsWith('imports')),
    'nothing is left in storage/ (no file anywhere, none in imports/): the files were read in memory');
  return { imported: d.secrets };
}

// ---------------------------------------------------------------------------------------------------- the drills and the keys

async function operationsApi(admin, member, db) {
  section('Restore Drill and Keys: who may');
  check((await call(member, 'GET', '/api/vault/operations')).status === 403 && (await call(member, 'GET', '/api/vault/drills')).status === 403, 'a Developer is refused (403)');
  const days = Number((await db.query("SELECT value FROM settings WHERE setting_key = 'vault.drill_days'"))[0][0].value);
  let s = (await call(admin, 'GET', '/api/vault/operations')).body.data;
  check(s.overdue === true && s.lastDrill === null && s.drillDays === days, `with no drill recorded, one is due (vault.drill_days ${days})`);

  section('Record Drill');
  const me = (await call(admin, 'GET', '/api/vault/drills/choices')).body.data;
  const adminId = me.find((u) => u.me).id;
  check(me.length >= 1 && me.every((u) => u.fullName && !('email' in u)), 'Done By offers the active administrators (names only)');
  const future = await call(admin, 'POST', '/api/vault/drills', { drilledOn: localDay(3), doneBy: adminId, result: 'passed' });
  check(future.status === 422 && future.body.error.fields.drilledOn, 'a drill in the future is refused');
  const [[dev]] = await db.query("SELECT id FROM users WHERE username = 'dev1'");
  const notAdmin = await call(admin, 'POST', '/api/vault/drills', { drilledOn: localDay(-1), doneBy: dev.id, result: 'passed' });
  check(notAdmin.status === 422 && notAdmin.body.error.fields.doneBy, 'a Developer cannot be the one who did it');
  const noResult = await call(admin, 'POST', '/api/vault/drills', { drilledOn: localDay(-1), doneBy: adminId, result: 'maybe' });
  check(noResult.status === 422 && noResult.body.error.fields.result, 'a result other than passed, partial or failed is refused');
  const old = await call(admin, 'POST', '/api/vault/drills', { drilledOn: localDay(-(days + 10)), doneBy: adminId, result: 'partial', notes: `${TAG} first drill: the key version needed a fix.` });
  check(old.status === 201 && old.body.data.resultLabel === 'Partly', 'a drill is recorded');
  s = (await call(admin, 'GET', '/api/vault/operations')).body.data;
  check(s.overdue === true && s.ageDays >= days + 9, `one older than ${days} days leaves a drill due`);
  for (let i = 9; i >= 1; i -= 1) await call(admin, 'POST', '/api/vault/drills', { drilledOn: localDay(-(days + 10) + i * 5), doneBy: adminId, result: 'passed', notes: `${TAG} drill ${i}.` });
  const recent = await call(admin, 'POST', '/api/vault/drills', { drilledOn: localDay(-1), doneBy: adminId, result: 'passed', notes: `${TAG} restored the latest backup; the canary read correctly.` });
  s = (await call(admin, 'GET', '/api/vault/operations')).body.data;
  check(recent.status === 201 && s.overdue === false && s.lastDrill.id === recent.body.data.id && s.nextDueOn > localDay(days - 3), 'a recent drill: none due, the next due day shown');
  const page1 = (await call(admin, 'GET', '/api/vault/drills')).body;
  const page2 = (await call(admin, 'GET', '/api/vault/drills?page=2')).body;
  check(page1.data.length === 10 && page1.meta.total === 11 && page2.data.length === 1 && page1.data[0].id === recent.body.data.id, 'the history is newest first, 10 a page');

  section('The key custodians');
  const named = node('scripts/vault/custodian.js', ['--copy', 'A', '--user', 'admin', '--since', '01/12/2026']);
  check(named.status === 0 && /Copy A of the vault key: held by/.test(named.stdout), 'scripts/vault/custodian.js names copy A\'s holder', named.stderr);
  const twice = node('scripts/vault/custodian.js', ['--copy', 'B', '--user', 'admin', '--since', '01/12/2026']);
  check(twice.status === 1 && /two different administrators/.test(twice.stderr), 'one person cannot hold both copies');
  const notAdm = node('scripts/vault/custodian.js', ['--copy', 'B', '--user', 'dev1', '--since', '01/12/2026']);
  check(notAdm.status === 1 && /active administrator/.test(notAdm.stderr), 'a custodian must be an active administrator');
  s = (await call(admin, 'GET', '/api/vault/operations')).body.data;
  const k = s.custodians.find((c) => c.copy === 'A');
  check(s.custodians.length === 1 && k && k.holdsSince === '2026-12-01' && k.lastCheckedOn === null && k.person.fullName, 'the page lists the custodian: name, copy, since, never checked');
  const early = await call(admin, 'POST', `/api/vault/custodians/${k.id}/check`, { checkedOn: '2026-11-30' });
  const later = await call(admin, 'POST', `/api/vault/custodians/${k.id}/check`, { checkedOn: localDay(5) });
  check(early.status === 422 && later.status === 422, 'a check before the copy was taken, or in the future, is refused');
  const checked = await call(admin, 'POST', `/api/vault/custodians/${k.id}/check`, { checkedOn: localDay(0) });
  check(checked.status === 200 && checked.body.data.lastCheckedOn === localDay(0), 'Record a Check sets its last check');
  check((await call(member, 'POST', `/api/vault/custodians/${k.id}/check`, { checkedOn: localDay(0) })).status === 403, 'not by a Developer');
  const [trail] = await db.query("SELECT action, table_name FROM audit_trail WHERE table_name IN ('restore_drills', 'key_custodians')");
  check(trail.filter((x) => x.table_name === 'restore_drills').length === 11 && trail.filter((x) => x.table_name === 'key_custodians').length === 2, 'every drill, naming and check is in the Audit Trail');

  section('The daily reminder');
  const mailDir = path.resolve(ROOT, process.env.MAIL_DIR || 'storage/mail');
  const mails = () => new Set(fs.existsSync(mailDir) ? fs.readdirSync(mailDir) : []);
  const runDay = async (day) => {
    const was = mails();
    const r = node('scripts/cron/daily.js', ['--today', day]);
    cleanups.push(async () => db.query('DELETE FROM job_runs WHERE run_date = ?', [day]));
    const fresh = [...mails()].filter((n) => !was.has(n));
    const text = fresh.map((n) => fs.readFileSync(path.join(mailDir, n), 'utf8')).join('\n');
    for (const n of fresh) fs.rmSync(path.join(mailDir, n), { force: true });
    return { r, fresh, text };
  };
  const notDue = await runDay(nextWeekday(localDay(30), 1));
  check(/vault.drill-reminder: no drill due/.test(notDue.r.stdout) && !/Restore drill due/.test(notDue.text), 'a Monday with no drill due: nothing is sent');
  const dueMonday = nextWeekday(localDay(days + 30), 1);
  const due = await runDay(dueMonday);
  check(/vault.drill-reminder: a drill is due: 1 administrator told/.test(due.r.stdout) && /Restore drill due: the last was \d+ days ago/.test(due.text), `a Monday when a drill is due (${dueMonday}): the administrators are e-mailed`, due.r.stdout);
  check(!leaks(due.text).length && /Restore Drill and Keys/.test(due.text), 'the message says where to record it, and holds no secret');
  const dueTuesday = await runDay(nextWeekday(localDay(days + 30), 2));
  check(/reminders go on Mondays/.test(dueTuesday.r.stdout) && !dueTuesday.fresh.some(() => /Restore drill due/.test(dueTuesday.text)), 'another day: nothing is sent');
}

// ---------------------------------------------------------------------------------------------------- naming and changing custodians

async function custodiansApi(admin, member, db) {
  section('Name Custodian and Change (owner, 17/12/2026)');
  const meta = (await call(admin, 'GET', '/api/users/meta')).body.data;
  const adminRole = meta.roles.find((r) => r.name === 'Administrator');
  const made = await call(admin, 'POST', '/api/users', { username: `wt7-${TAG.toLowerCase()}`, fullName: `Walkthrough Custodian ${TAG}`, email: `wt7-${TAG.toLowerCase()}@ois.example`, roleId: adminRole.id });
  const second = made.body && made.body.data && made.body.data.user;
  check(made.status === 201 && second, 'a second administrator is added (Users)');
  const [[me]] = await db.query("SELECT id FROM users WHERE username = 'admin'");
  const [[dev]] = await db.query("SELECT id FROM users WHERE username = 'dev1'");
  const post = (body) => call(admin, 'POST', '/api/vault/custodians', body);
  const errOf = (r, field) => r.status === 422 && r.body.error.fields && r.body.error.fields[field];
  check(errOf(await post({ copy: 'B', userId: me.id, holdsSince: localDay(0) }), 'userId'), 'copy B cannot go to the holder of copy A');
  check(errOf(await post({ copy: 'B', userId: dev.id, holdsSince: localDay(0) }), 'userId'), 'nor to a Developer');
  check(errOf(await post({ copy: 'B', userId: second.id, holdsSince: localDay(4) }), 'holdsSince'), 'nor from a day in the future');
  check(errOf(await post({ copy: 'C', userId: second.id, holdsSince: localDay(0) }), 'copy'), 'there are only copies A and B');
  check((await call(member, 'POST', '/api/vault/custodians', { copy: 'B', userId: second.id, holdsSince: localDay(0) })).status === 403, 'a Developer may not name one (403)');
  const named = await post({ copy: 'B', userId: second.id, holdsSince: localDay(-2) });
  check(named.status === 200 && named.body.data.copy === 'B' && named.body.data.lastCheckedOn === null, 'Name Custodian: copy B is held by the second administrator, never checked');
  const b = named.body.data;
  await call(admin, 'POST', `/api/vault/custodians/${b.id}/check`, { checkedOn: localDay(-1) });
  const changed = await post({ copy: 'B', userId: second.id, holdsSince: localDay(0) });
  check(changed.status === 200 && changed.body.data.holdsSince === localDay(0) && changed.body.data.lastCheckedOn === null, 'Change: a new taking date starts the last check again');
  const [rows] = await db.query("SELECT action, changes FROM audit_trail WHERE table_name = 'key_custodians' AND record_id = ? ORDER BY id", [String(b.id)]);
  check(rows.map((r) => r.action).join() === 'INSERT,UPDATE,UPDATE' && /holds_since/.test(JSON.stringify(rows[2].changes)), 'naming, the check and the change are in the Audit Trail');
  let s = (await call(admin, 'GET', '/api/vault/operations')).body.data;
  check(s.custodians.length === 2 && s.custodians.every((c) => !c.needsNewHolder), 'both copies held by active administrators');
  check((await call(admin, 'POST', `/api/users/${second.id}/deactivate`)).status === 200, 'the second administrator is deactivated');
  s = (await call(admin, 'GET', '/api/vault/operations')).body.data;
  check(s.custodians.find((c) => c.copy === 'B').needsNewHolder === true && s.custodians.find((c) => c.copy === 'A').needsNewHolder === false, 'copy B now asks for a new holder');
}

// ---------------------------------------------------------------------------------------------------- the restore drill

async function restoreDrill(admin, db) {
  section('The restore drill: the canary, a photo and a logo, a backup');
  const made = node('scripts/vault/restore-drill.js', ['--make-canary']);
  check(made.status === 0 && /canary secret "Restore drill canary [0-9a-f]{12}"/.test(made.stdout), '--make-canary makes the canary (or finds it there)', made.stderr);
  const again = node('scripts/vault/restore-drill.js', ['--make-canary']);
  check(again.status === 0 && /already there/.test(again.stdout), 'a second run changes nothing');
  check(Number((await db.query("SELECT COUNT(*) AS n FROM secrets WHERE label LIKE 'Restore drill canary %' AND wiped_at IS NULL"))[0][0].n) === 1, 'one canary, a company secret');

  const photo = await picture(0x3a6ea5ff);
  const logo = await picture(0xa5653aff);
  const [[fleet]] = await db.query("SELECT id FROM projects WHERE name = 'Fleet Tracker'");
  check((await putBytes(admin, '/api/profile/photo', photo)).status === 200 && (await putBytes(admin, `/api/projects/${fleet.id}/logo`, logo)).status === 200, 'the administrator has a photo, Fleet Tracker a logo');
  cleanups.push(async () => { await t.api(admin, 'DELETE', '/api/profile/photo'); await t.api(admin, 'DELETE', `/api/projects/${fleet.id}/logo`); });

  const backupDir = path.resolve(ROOT, process.env.BACKUP_DIR || 'storage/backups');
  const was = new Set(fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : []);
  const b = node('scripts/cron/backup.js');
  const name = (fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : []).find((n) => !was.has(n) && /^ois-backup-.*\.tar\.gz\.enc$/.test(n));
  check(b.status === 0 && name, 'WP2\'s backup script makes the backup', b.stderr);
  if (!name) return;
  const full = path.join(backupDir, name);
  cleanups.push(async () => fs.rmSync(full, { force: true }));

  section('The restore drill: onto an empty database and folder');
  let adminDb = null;
  try {
    adminDb = await connect(true, null);
    for (const n of [RESTORE_DB, `${RESTORE_DB}b`]) {
      await adminDb.query(`CREATE DATABASE \`${n}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
      if (process.env.DB_ADMIN_USER) await adminDb.query(`GRANT ALL PRIVILEGES ON \`${n}\`.* TO ?@'%'`, [process.env.DB_USER]).catch(() => adminDb.query(`GRANT ALL PRIVILEGES ON \`${n}\`.* TO ?@'localhost'`, [process.env.DB_USER]));
      cleanups.push(async () => { const c = await connect(true, null); await c.query(`DROP DATABASE IF EXISTS \`${n}\``); await c.end(); });
    }
  } catch (err) {
    check(false, 'an empty database is made for the drill', `${err.message} (set DB_ADMIN_USER and DB_ADMIN_PASSWORD)`);
    return;
  } finally {
    if (adminDb) await adminDb.end();
  }
  const into = path.join(os.tmpdir(), `ois-drill-${TAG}`);
  const into2 = path.join(os.tmpdir(), `ois-drill-${TAG}-b`);
  cleanups.push(async () => { fs.rmSync(into, { recursive: true, force: true }); fs.rmSync(into2, { recursive: true, force: true }); });
  const drill = node('scripts/vault/restore-drill.js', [full, '--database', RESTORE_DB, '--storage', into]);
  const out = `${drill.stdout}${drill.stderr}`;
  check(drill.status === 0 && /\[OIS\] PASSED\./.test(out), 'the drill PASSES', out.slice(-600));
  check(/ok\s+the schema: all \d+ migrations/.test(out), 'the restored schema has every migration of this release');
  check(/ok\s+the canary "Restore drill canary [0-9a-f]{12}" reads correctly with key version \d+/.test(out), 'the canary is read correctly with the vault key');
  check(/ok\s+1 photo named by the records is there and reads as a picture/.test(out) && /ok\s+1 logo named by the records is there and reads as a picture/.test(out), 'the restored photo and logo read as pictures');
  check(/For Record Drill's notes: Restored ois-backup-/.test(out), 'it gives a line for Record Drill\'s notes');
  const keyFile = path.resolve(ROOT, process.env.VAULT_KEY_FILE || 'storage/keys/vault.key.json');
  const keyHex = Object.values(JSON.parse(fs.readFileSync(keyFile, 'utf8')).keys);
  check(!leaks(out).length && !keyHex.some((h) => out.includes(h)) && !out.includes(process.env.BACKUP_KEY), 'its output holds no value and no key');

  const otherKey = path.join(os.tmpdir(), `ois-drill-${TAG}-other.key.json`);
  const kf = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  for (const v of Object.keys(kf.keys)) kf.keys[v] = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(otherKey, JSON.stringify(kf), { mode: 0o600 });
  cleanups.push(async () => fs.rmSync(otherKey, { force: true }));
  const wrong = node('scripts/vault/restore-drill.js', [full, '--database', `${RESTORE_DB}b`, '--storage', into2, '--key-file', otherKey]);
  check(wrong.status === 1 && /FAIL\s+the canary: The canary could not be decrypted/.test(wrong.stdout) && /\[OIS\] FAILED\./.test(wrong.stdout), 'with another key file the canary FAILS, and the drill with it');
  const full2 = node('scripts/vault/restore-drill.js', [full, '--database', RESTORE_DB, '--storage', path.join(os.tmpdir(), `ois-drill-${TAG}-c`)]);
  check(full2.status === 1 && /already has \d+ tables/.test(full2.stderr), 'a database that is not empty is refused');
}

// ---------------------------------------------------------------------------------------------------- the screens

async function layout(page, what, name) {
  const issues = await t.layoutIssues(page);
  check(await t.noSideScroll(page) && issues.length === 0, `${what} holds the layout rules at ${name}`, issues.join(' | '));
}
const pageText = (page) => page.evaluate(() => document.body.innerText);

async function screensActions(browser, db) {
  section('On screen at 1440 px light: the tabs');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 409, 422]);
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, ADMIN);
  const { page } = s;
  await page.goto(`${BASE}/app.html#vault`);
  await page.locator('#module-tabs a', { hasText: 'Import Passwords' }).first().waitFor();
  check(await page.locator('#module-tabs a', { hasText: 'Restore Drill and Keys' }).count() >= 1, 'the Vault shows Import Passwords and Restore Drill and Keys to an administrator');

  section('On screen: Import Passwords');
  await page.goto(`${BASE}/app.html#vault/import`);
  await page.locator('[data-template="DATABASE"][aria-checked="true"]').waitFor();
  await layout(page, 'Import Passwords (step 1)', '1440 px, light');
  await t.shot(page, 'vault-import-1440-light');
  await page.locator('[data-template="VPS"]').click();
  check(await page.locator('[data-template-columns]').innerText().then((x) => /IP Address/.test(x) && /SSH Port/.test(x)), 'picking VPS shows its columns');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Template' }).click()]);
  check(/^vps-secrets-template\.xlsx$/.test(dl.suggestedFilename()), 'Download Template downloads vps-secrets-template.xlsx');
  const uiFile = await workbook(['System', 'Where', 'IP', 'Port', 'Login', 'Pwd', 'Comments'], [
    [`${TAG} ui vps 1`, 'vps-lagos-02', '203.0.113.10', '22', 'root', V.ui1, ''],
    [`${TAG} ui vps 2`, 'win-iis-01', '203.0.113.11', '22', 'admin', V.ui2, ''],
    ['', 'vps-lagos-02', '203.0.113.12', '22', 'root', V.ui3, ''],
    [`${TAG} ui vps 4`, 'nowhere-01', '203.0.113.13', '22', 'root', V.ui3, ''],
  ]);
  const tmpFile = path.join(os.tmpdir(), `${TAG}-current-passwords.xlsx`);
  fs.writeFileSync(tmpFile, uiFile);
  cleanups.push(async () => fs.rmSync(tmpFile, { force: true }));
  await page.locator('input[type="file"]').setInputFiles(tmpFile);
  await page.locator('[data-map-column]').first().waitFor();
  check(await page.locator('[data-map-column]').count() === 7, 'Choose File reads the file and lists its 7 columns');
  check(await page.locator('select[name^="map-"]').evaluateAll((els) => els.map((e) => e.value).join()) === 'label,scope,field.ip,field.port,field.user,field.password,notes', 'each column is mapped by its name');
  await layout(page, 'Map the Columns', '1440 px, light');
  await page.locator('[data-import-preview]').click();
  await page.locator('[data-stat="ready"]').waitFor();
  check(await page.locator('[data-stat="ready"]').innerText().then((x) => /2$/.test(x.trim())) && await page.locator('[data-stat="problems"]').innerText().then((x) => /2$/.test(x.trim())), 'Preview: 2 ready, 2 problem rows');
  check(await page.locator('[data-preview-rows] [aria-label="Hidden"]').count() === 4, 'every row\'s values are masked');
  check(await page.locator('[data-problems] tr[data-problem-row]').count() === 2, 'the problem rows are listed by row and field');
  check(!leaks(await pageText(page)).length, 'no value is on the page');
  await layout(page, 'the Preview', '1440 px, light');
  await t.shot(page, 'vault-import-preview-1440-light');
  await page.locator('[data-import-run]').click();
  const confirmDlg = t.dialogOf(page);
  await confirmDlg.waitFor();
  await t.footBtn(confirmDlg, 'Import').click();
  await page.locator('[data-import-result]').waitFor();
  check(/Imported 2 secrets/.test(await page.locator('[data-import-result]').innerText()), 'Import: 2 secrets imported');
  const items = page.locator('[data-checklist] input[type="checkbox"]');
  check(await items.count() === 4 && /0 of 4 done/.test(await page.locator('[data-checklist-count]').innerText()), 'the closing checklist: each password to change, the spreadsheet, the chats; 0 of 4 done');
  await items.nth(0).check();
  await items.nth(2).check();
  check(/2 of 4 done/.test(await page.locator('[data-checklist-count]').innerText()), 'it ticks and counts');
  check(!leaks(await pageText(page)).length, 'and names each secret by its label only');
  await layout(page, 'the closing checklist', '1440 px, light');
  await t.shot(page, 'vault-import-done-1440-light');
  check(Number((await db.query("SELECT COUNT(*) AS n FROM secrets WHERE label LIKE CONCAT(?, ' ui vps %')", [TAG]))[0][0].n) === 2, 'the two are on file');

  section('On screen: Restore Drill and Keys');
  await page.goto(`${BASE}/app.html#vault/operations`);
  await page.locator('[data-drill-banner="ok"]').waitFor();
  check(/The next is due by \d\d\/\d\d\/\d{4}/.test(await page.locator('[data-drill-banner]').innerText()), 'the banner is green with the next due day');
  await page.locator('[data-drill-history] tr[data-drill]').first().waitFor();
  check(await page.locator('[data-drill-history] tr[data-drill]').count() === 10, 'the history shows 10 drills');
  await page.locator('[data-drill-history]').getByRole('button', { name: 'Next Page' }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-drill-history] tr[data-drill]').length === 1);
  check(true, 'and the 11th on the next page');
  check(await page.locator('[data-custodian="A"]').count() === 1 && await page.locator('[data-custodian="A"] [data-avatar]').count() === 1, 'the custodian is drawn with the shared avatar');
  await layout(page, 'Restore Drill and Keys', '1440 px, light');
  await t.shot(page, 'vault-operations-1440-light');
  await page.getByRole('button', { name: 'Record Drill' }).first().click();
  const dlg = t.dialogOf(page);
  await dlg.locator('[name="drilledOn"]').waitFor();
  await layout(page, 'Record Drill', '1440 px, light');
  await dlg.locator('[name="drilledOn"]').fill(new Date(Date.now() + 5 * 86400000).toLocaleDateString('en-GB'));
  await t.footBtn(dlg, 'Record Drill').click();
  await dlg.locator('[data-field-error]:not(.hidden)').first().waitFor();
  check(/future/.test(await dlg.locator('[data-field-error]:not(.hidden)').first().innerText()), 'Record Drill refuses a day in the future');
  await dlg.locator('[name="drilledOn"]').fill(new Date().toLocaleDateString('en-GB'));
  await dlg.locator('[name="notes"]').fill(`${TAG} drill recorded on screen.`);
  await t.footBtn(dlg, 'Record Drill').click();
  await dlg.waitFor({ state: 'detached' });
  await page.locator('[data-drill-history] td', { hasText: `${TAG} drill recorded on screen.` }).waitFor();
  check(/today/.test(await page.locator('[data-drill-banner]').innerText()), 'Record Drill adds it to the history; the banner says today');
  check(await page.locator('[data-custodian="B"] [data-needs-new-holder]').count() === 1 && await page.locator('[data-custodian="A"] [data-needs-new-holder]').count() === 0,
    'copy B\'s row warns that its holder is no longer an active administrator');
  check(await page.getByRole('button', { name: 'Name Custodian' }).count() === 0, 'Name Custodian is not offered while both copies are held');
  await page.getByRole('button', { name: 'Change the custodian of copy B' }).click();
  const kdlg = t.dialogOf(page);
  await kdlg.locator('[name="holdsSince"]').waitFor();
  await layout(page, 'Change Custodian', '1440 px, light');
  await t.shot(page, 'vault-custodian-1440-light');
  check(/Change Custodian: Copy B/.test(await kdlg.innerText()), 'Change opens the custodian\'s dialog for copy B');
  await t.footBtn(kdlg, 'Save Custodian').click();
  await kdlg.locator('[data-field-error]:not(.hidden)').first().waitFor();
  check(/holds the other copy|Choose the administrator/.test(await kdlg.locator('[data-field-error]:not(.hidden)').first().innerText()), 'the only active administrator holds copy A: refused on the field');
  await t.footBtn(kdlg, 'Cancel').click();
  await kdlg.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: /Record a check by/ }).first().click();
  const cdlg = t.dialogOf(page);
  await cdlg.locator('[name="checkedOn"]').waitFor();
  await layout(page, 'Record a Check', '1440 px, light');
  await t.footBtn(cdlg, 'Record Check').click();
  await cdlg.waitFor({ state: 'detached' });
  check(/\d\d\/\d\d\/\d{4}/.test(await page.locator('[data-custodian="A"] [data-last-checked]').innerText()), 'Record a Check sets the last check');
  check(s.errors.length === 0, 'no browser errors for the administrator', s.errors.join(' | '));
  await s.context.close();

  section('What a Developer sees');
  const m = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(m.page, MEMBER);
  await m.page.goto(`${BASE}/app.html#vault`);
  await m.page.locator('[data-vault-list]').waitFor();
  check(await m.page.locator('#module-tabs a', { hasText: 'Import Passwords' }).count() === 0 && await m.page.locator('#module-tabs a', { hasText: 'Restore Drill' }).count() === 0, 'neither page is offered to a Developer');
  await m.page.goto(`${BASE}/app.html#vault/operations`);
  await m.page.waitForTimeout(500);
  check(await m.page.locator('[data-drill-history]').count() === 0, 'and a direct visit does not open Restore Drill and Keys');
  check(m.errors.length === 0, 'no browser errors for the Developer', m.errors.join(' | '));
  await m.context.close();
}

async function screensLook(browser) {
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    section(`At ${name}: each page`);
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, ADMIN);
    const { page } = s;
    await page.goto(`${BASE}/app.html#vault/import`);
    await page.locator('[data-template-columns]').waitFor();
    await layout(page, 'Import Passwords', name);
    await t.shot(page, `vault-import-${viewport.width}-${theme}`);
    await page.goto(`${BASE}/app.html#vault/operations`);
    await page.locator('[data-drill-history] [data-drill]:visible, [data-drill-history] li:visible').first().waitFor();
    await layout(page, 'Restore Drill and Keys', name);
    await t.shot(page, `vault-operations-${viewport.width}-${theme}`);
    check(!leaks(await pageText(page)).length, `no value on the page at ${name}`);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }
}

function leakChecks() {
  section('No value anywhere but a reveal');
  const found = leaks(seen.join('\n'));
  check(!found.length, `no answer but a reveal holds an invented value (${seen.length} answers)`, found.join(', '));
  if (fs.existsSync(APP_LOG)) {
    const log = fs.readFileSync(APP_LOG, 'utf8');
    check(!leaks(log).length, `the app's log holds no value (${path.relative(ROOT, APP_LOG)})`, leaks(log).join(', '));
  } else {
    console.log(`  note  no app log at ${path.relative(ROOT, APP_LOG)} (set APP_LOG): the log was not read`);
  }
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  const ctxs = [];
  try {
    const pages = {};
    for (const [key, who] of [['admin', ADMIN], ['member', MEMBER]]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 409, 413, 422]);
      check(await t.signIn(s.page, who) === 'app', `${who.username} signs in`);
      await s.page.goto(`${BASE}/app.html#dashboard`);
      pages[key] = s.page;
      ctxs.push(s);
    }
    await importApi(pages.admin, pages.member, db);
    await operationsApi(pages.admin, pages.member, db);
    await custodiansApi(pages.admin, pages.member, db);
    await restoreDrill(pages.admin, db);
    const [audit] = await db.query('SELECT * FROM audit_trail');
    check(!leaks(JSON.stringify(audit)).length, 'the whole Audit Trail holds no invented value');
    await screensActions(browser, db);
    await screensLook(browser);
    leakChecks();
  } finally {
    for (const fn of cleanups.reverse()) await fn().catch((e) => console.error('cleanup:', e.message));
    for (const s of ctxs) await s.context.close().catch(() => {});
    await browser.close();
    await db.end();
  }
  t.finish(started);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
