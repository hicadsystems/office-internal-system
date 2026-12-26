#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the vault (WP6).
 *
 * The access table's unit tests (tests/unit/vault-access.test.js), then through the API on the demo data: the access
 * table for admin, lead1, dev1 and dev2 (a lead reaches their project's production secrets and their servers'; a member
 * the non-production ones; production refused to a member, allowed with a grant and refused again once it expires;
 * company secrets for administrators only, not even listed to others; a server's secrets to the leads of projects
 * running there); lists masked and 10 a page; Add by template (who may add where, the fields checked); reveal refused
 * without re-authentication, answered with no-store once confirmed, refused over the hourly limit
 * (vault.reveals_per_hour) and to someone who does not reach it; Edit re-encrypting the payload (a password changed
 * rotates it, a label alone does not), Mark Rotated; Wipe (administrators only; the value gone, the row kept, a reveal
 * refused); grants (an administrator or the lead, to a member only, a production target only, Revoke); the offboarding
 * report from the REVEAL rows (rotated since), its printout (PDF with pages) and its Excel export; the audit rows
 * (REVEAL, GRANT, REVOKE, WIPE, ROTATE). Key rotation: scripts/vault/rotate-key.js --new-key re-encrypts every secret
 * and 2FA secret to a new key version (ROTATE by SYSTEM), a second run finds nothing left, and a reveal still reads
 * the same value. Throughout: NO demo or walkthrough plaintext appears in any list or record answer, error, export,
 * printout, audit row or the app's log (APP_LOG, or app.log as CI writes it, when present).
 * On screen at 1440 px light, every action once: the Vault page, a secret's dialog, Reveal through Confirm It Is You,
 * Copy, Hide, Add Secret (Generic, pairs) on a project's tab, Edit, Mark Rotated, Wipe, Grant Access and Revoke, Company
 * Secrets' Add, the server's Secrets card, the Offboarding Report with Print in the preview and Export, Remove Member's
 * offer of the report, the vault settings. What a member sees (Not allowed, no Add on production). At 1440 dark and
 * 390 light and dark: each page and the secret's dialog. No sideways scroll, the layout rules hold, no browser errors.
 *
 *   npm run migrate:fresh                       # a fresh demo database (the demo secrets come with the seeds)
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/vault-walkthrough.js
 *
 * It adds a key version to the development key file (VAULT_KEY_FILE) and re-encrypts the demo database to it: run it on
 * a development machine's own key only. BASE, SHOTS and CHROME as the other walkthroughs. It prints its time and fails
 * over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const t = require('./helpers');
const { DEMO_PLAINTEXTS } = require('../../scripts/vault/seed-demo');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const ADMIN = { username: 'admin', password: 'Admin123' };
const LEAD = { username: 'lead1', password: 'Lead1234' }; // leads Fleet Tracker and Greenfield Results
const MEMBER = { username: 'dev1', password: 'Dev12345' }; // a member of Fleet Tracker, granted its production database
const OTHER = { username: 'dev2', password: 'Dev23456' }; // leads the Health Board Website; not on Fleet Tracker
const TAG = `wt${String(Date.now()).slice(-5)}`;
// the walkthrough's own invented values: none may show anywhere but a reveal
const WT = { pass: `${TAG}-Not-A-Real-Pass-A`, pass2: `${TAG}-Not-A-Real-Pass-B`, token: `${TAG}_token_000000`, note: `${TAG} invented note`, ui: `${TAG}-ui-value-0000` };
const PLAINTEXTS = [...DEMO_PLAINTEXTS, ...Object.values(WT)];
const APP_LOG = process.env.APP_LOG ? path.resolve(ROOT, process.env.APP_LOG) : path.join(ROOT, 'app.log');

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  dateStrings: true,
});

// every answer that is not a reveal is kept here, and searched for a plaintext at the end
const seen = [];
const leaks = (text) => PLAINTEXTS.filter((p) => p && String(text).includes(p));

/** A request from the page; keeps the answer (unless it is a reveal) for the leak check. */
async function call(page, method, url, data) {
  const r = await page.evaluate(async ({ method, url, data }) => {
    const headers = { 'X-Requested-With': 'ois' };
    if (data) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, { method, credentials: 'same-origin', headers, body: data ? JSON.stringify(data) : undefined });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (_) { body = null; }
    return { status: res.status, body, text, cache: res.headers.get('cache-control') || '' };
  }, { method, url, data });
  if (!/\/reveal$/.test(url)) seen.push(`${method} ${url}: ${r.text}`);
  return r;
}
const reveal = (page, id) => call(page, 'POST', `/api/vault/secrets/${id}/reveal`);
const confirm = (page, who) => call(page, 'POST', '/api/auth/confirm', { password: who.password });

async function fetchRaw(page, url) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u, { credentials: 'same-origin' });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get('content-type') || '', nosniff: res.headers.get('x-content-type-options') || '', disposition: res.headers.get('content-disposition') || '', b64: btoa(bin) };
  }, url);
  return { ...r, bytes: Buffer.from(r.b64, 'base64') };
}

let pdfjs = null;
async function readPdf(bytes) {
  if (!pdfjs) pdfjs = await import(path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build', 'pdf.mjs'));
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false }).promise;
  const texts = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const p = await doc.getPage(n);
    texts.push((await p.getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' '));
  }
  const pages = doc.numPages;
  await doc.destroy();
  return { pages, text: texts.join(' ') };
}

function runRotation(args = []) {
  try {
    return { code: 0, out: execFileSync(process.execPath, ['scripts/vault/rotate-key.js', ...args], { cwd: ROOT, env: process.env, encoding: 'utf8' }) };
  } catch (err) {
    return { code: err.status, out: `${err.stdout || ''}${err.stderr || ''}` };
  }
}

// ---------------------------------------------------------------------------------------------------- the API
async function apiChecks(pages, db) {
  const { admin, lead, member, other } = pages;

  section('The access table, unit-tested row by row');
  try {
    const out = execFileSync(process.execPath, ['--test', 'tests/unit/vault-access.test.js'], { cwd: ROOT, encoding: 'utf8' });
    const m = /# pass (\d+)[\s\S]*# fail (\d+)/.exec(out);
    check(m && Number(m[2]) === 0 && Number(m[1]) >= 10, `tests/unit/vault-access.test.js: ${m ? m[1] : '?'} passed`);
  } catch (err) {
    check(false, 'tests/unit/vault-access.test.js passes', String(err.stdout || err.message).slice(-300));
  }

  section('Lists: masked, 10 a page, company secrets apart');
  const all = await call(admin, 'GET', '/api/vault/secrets?pageSize=100');
  const byLabel = Object.fromEntries(all.body.data.map((s) => [s.label, s]));
  const company = await call(admin, 'GET', '/api/vault/company');
  company.body.data.forEach((s) => { byLabel[s.label] = s; });
  const id = (label) => (byLabel[label] || {}).id;
  const PROD = id('Fleet Tracker production database');
  const PROD_MAIL = id('Fleet Tracker production mail (SMTP)');
  const STAGING = id('Fleet Tracker staging database');
  const MAPS = id('Google Maps API key');
  const KHB = id('Health Board production database');
  const SMS = id('SMS gateway (Termii)');
  const VPS = id('vps-lagos-01 root');
  const CPANEL = id('cp-shared-01 cPanel');
  const REGISTRAR = id('Domain registrar (Whogohost)');
  const WIPED = id('Mapbox token (old)');
  check([PROD, PROD_MAIL, STAGING, MAPS, KHB, SMS, VPS, CPANEL, REGISTRAR, WIPED].every(Boolean), 'the demo secrets are there (seed-demo.js)');
  const page1 = await call(admin, 'GET', '/api/vault/secrets');
  check(page1.status === 200 && page1.body.meta.pageSize === 10 && page1.body.data.length <= 10, 'the Vault page lists 10 a page');
  check(all.body.data.every((s) => s.scope.type !== 'company'), 'company secrets are not on the Vault page (they are a tab of their own)');
  const keys = new Set(all.body.data.flatMap((s) => Object.keys(s)));
  check(!['value', 'payload', 'ciphertext', 'iv', 'authTag', 'fields', 'pairs', 'notes'].some((k) => keys.has(k)), 'a list carries label, template, scope and rotation only: no payload field at all');
  check(!!byLabel['Mapbox token (old)'].wipedAt, 'a wiped secret is listed with its date');
  const devList = (await call(member, 'GET', '/api/vault/secrets?pageSize=100')).body.data;
  const dl = Object.fromEntries(devList.map((s) => [s.id, s]));
  check(dl[KHB] && dl[KHB].allowed === false && dl[KHB].lastRotatedAt === null, 'a secret a person does not reach is listed "Not allowed", without its rotation');
  check(!devList.some((s) => s.scope.type === 'company') && (await call(member, 'GET', '/api/vault/company')).status === 403, 'a Developer never sees a company secret (403 on Company Secrets)');
  check((await call(member, 'GET', `/api/vault/secrets/${REGISTRAR}`)).status === 404, 'a company secret is not even listed to a Developer (404)');
  const filtered = await call(admin, 'GET', `/api/vault/secrets?template=VPS&scope=Server&q=${encodeURIComponent('lagos')}`);
  check(filtered.body.data.length === 1 && filtered.body.data[0].id === VPS, 'search, scope and type filter the list');
  const stale = await call(admin, 'GET', '/api/vault/secrets?filter=rotation&pageSize=100');
  check(stale.body.data.some((s) => s.id === VPS) && stale.body.data.some((s) => s.label === 'Google Play developer account') && !stale.body.data.some((s) => s.id === STAGING),
    'filter=rotation lists the secrets not rotated within vault.rotation_days, company ones too for an administrator');

  section('The access table through the API (admin, lead1, dev1, dev2)');
  const open = async (page, sid) => (await call(page, 'GET', `/api/vault/secrets/${sid}`)).status;
  const expect = async (page, who, reach, refuse) => {
    const a = await Promise.all(reach.map((s) => open(page, s)));
    const b = await Promise.all(refuse.map((s) => open(page, s)));
    check(a.every((s) => s === 200) && b.every((s) => s === 403), `${who}: reaches ${reach.length}, refused ${refuse.length}`, `${a} / ${b}`);
  };
  await expect(admin, 'an administrator reaches every secret, company ones too', [PROD, PROD_MAIL, STAGING, MAPS, KHB, SMS, VPS, CPANEL, REGISTRAR], []);
  await expect(lead, 'lead1 (Fleet Tracker, Greenfield Results): their production and staging, and the servers they run on', [PROD, PROD_MAIL, STAGING, MAPS, SMS, VPS, CPANEL], [KHB]);
  await expect(member, 'dev1 (a member): staging and the project\'s own; production only by the grant to one secret', [STAGING, MAPS, PROD], [PROD_MAIL, KHB, SMS, VPS, CPANEL]);
  await expect(other, 'dev2 (lead of the Health Board Website only)', [KHB], [PROD, STAGING, MAPS, SMS, VPS, CPANEL]);
  check((await call(member, 'GET', `/api/vault/secrets/${PROD_MAIL}`)).body.error.code === 'NOT_ALLOWED', 'the expired environment grant opens nothing (dev1, Fleet Tracker\'s Live)');

  section('Reveal: re-authentication, no-store, the hourly limit');
  const noConfirm = await reveal(lead, PROD);
  check(noConfirm.status === 403 && noConfirm.body.error.code === 'REAUTH_REQUIRED', 'a reveal without a fresh confirmation is refused (403 REAUTH_REQUIRED)');
  check((await confirm(lead, LEAD)).status === 200, 'lead1 confirms with their password');
  const shown = await reveal(lead, PROD);
  check(shown.status === 200 && /no-store/.test(shown.cache) && shown.body.data.fields.find((f) => f.key === 'password').value === 'demo-Not-A-Real-Pass-7',
    'then it reveals the value, with Cache-Control: no-store');
  await confirm(member, MEMBER);
  const refused = await reveal(member, KHB);
  check(refused.status === 403 && refused.body.error.code === 'NOT_ALLOWED' && !leaks(refused.text).length, 'a confirmed person is still refused a secret they do not reach');
  check((await reveal(member, PROD)).status === 200 && (await reveal(member, STAGING)).status === 200 && (await reveal(member, MAPS)).status === 200, 'dev1 reveals their granted production secret, staging and the project\'s own');
  await confirm(admin, ADMIN);
  check((await reveal(admin, WIPED)).status === 409, 'a wiped secret has nothing to reveal (409 WIPED)');

  // the limit: dev2 has not revealed yet in this run; 2 an hour for the test, then back
  const [[limitRow]] = await db.query("SELECT value FROM settings WHERE setting_key = 'vault.reveals_per_hour'");
  await db.query("UPDATE settings SET value = '2' WHERE setting_key = 'vault.reveals_per_hour'");
  await confirm(other, OTHER);
  const r1 = await reveal(other, KHB);
  const r2 = await reveal(other, KHB);
  const r3 = await reveal(other, KHB);
  check(r1.status === 200 && r2.status === 200 && r3.status === 429 && r3.body.error.code === 'REVEAL_LIMIT', 'over vault.reveals_per_hour in an hour, a reveal is refused (429 REVEAL_LIMIT)', `${r1.status} ${r2.status} ${r3.status}`);
  seen.push(r3.text);
  const [[{ kept }]] = await db.query("SELECT COUNT(*) AS kept FROM audit_trail a JOIN users u ON u.id = a.user_id WHERE u.username = ? AND a.action = 'REVEAL'", [OTHER.username]);
  check(Number(kept) === 2, 'the refused one is not in the trail, which is what the limit counts, so a restart forgets nothing');
  await db.query("UPDATE settings SET value = ? WHERE setting_key = 'vault.reveals_per_hour'", [limitRow.value]);

  section('Add, Edit, Mark Rotated');
  const fleet = (await call(admin, 'GET', `/api/projects?q=${encodeURIComponent('Fleet Tracker')}`)).body.data.find((p) => p.name === 'Fleet Tracker');
  const tab = (await call(lead, 'GET', `/api/vault/projects/${fleet.id}`)).body.data;
  const liveEnv = tab.environments.find((e) => e.environment.type.isProduction).environment;
  const stagingEnv = tab.environments.find((e) => !e.environment.type.isProduction).environment;
  const vpsServer = byLabel['vps-lagos-01 root'].scope.server;
  const dbBody = (scopeType, scopeId, label) => ({ scopeType, scopeId, template: 'DATABASE', label, fields: { host: 'db.wt.example', port: '3306', name: 'wt', user: 'wt_user', password: WT.pass }, notes: WT.note });
  const memberProd = await call(member, 'POST', '/api/vault/secrets', dbBody('environment', liveEnv.id, `${TAG} member prod`));
  check(memberProd.status === 403 && memberProd.body.error.code === 'NOT_ALLOWED', 'a member may not add a production secret');
  check((await call(member, 'POST', '/api/vault/secrets', dbBody('server', vpsServer.id, `${TAG} member server`))).status === 403
    && (await call(lead, 'POST', '/api/vault/secrets', dbBody('company', null, `${TAG} lead company`))).status === 403, 'a server\'s and the company\'s secrets are added by administrators only');
  const badAdd = await call(lead, 'POST', '/api/vault/secrets', { scopeType: 'environment', scopeId: liveEnv.id, template: 'DATABASE', label: '', fields: { host: 'x' } });
  check(badAdd.status === 422 && badAdd.body.error.fields.label && badAdd.body.error.fields['fields.password'] && badAdd.body.error.fields['fields.user'], 'the label and the template\'s fields are checked (422)');
  const memberAdd = await call(member, 'POST', '/api/vault/secrets', dbBody('environment', stagingEnv.id, `${TAG} member staging`));
  check(memberAdd.status === 201, 'a member adds a secret to a non-production environment');
  const added = await call(lead, 'POST', '/api/vault/secrets', dbBody('environment', liveEnv.id, `${TAG} lead prod`));
  check(added.status === 201 && added.body.data.isProduction && added.body.data.template.code === 'DATABASE', 'the lead adds a production secret by template');
  const sid = added.body.data.id;
  const [[row]] = await db.query('SELECT key_version, LENGTH(iv) AS iv, LENGTH(auth_tag) AS tag, ciphertext, last_rotated_at FROM secrets WHERE id = ?', [sid]);
  check(row.iv === 12 && row.tag === 16 && row.key_version >= 1 && !Buffer.from(row.ciphertext).toString('latin1').includes(WT.pass), 'stored as one encrypted payload: a 12-byte IV, a 16-byte tag, no plaintext');
  const generic = await call(admin, 'POST', '/api/vault/secrets', { scopeType: 'company', template: 'GENERIC', label: `${TAG} company`, pairs: [{ key: 'API_TOKEN', value: WT.token }] });
  check(generic.status === 201 && generic.body.data.scope.type === 'company', 'an administrator adds a company secret with key and value pairs');

  await db.query('UPDATE secrets SET last_rotated_at = UTC_TIMESTAMP() - INTERVAL 30 DAY WHERE id = ?', [sid]);
  const relabel = await call(lead, 'PUT', `/api/vault/secrets/${sid}`, { label: `${TAG} lead prod (renamed)`, fields: {} });
  const [[r2row]] = await db.query('SELECT label, last_rotated_at FROM secrets WHERE id = ?', [sid]);
  check(relabel.status === 200 && r2row.label === `${TAG} lead prod (renamed)` && Date.parse(`${r2row.last_rotated_at}Z`) < Date.now() - 20 * 86400000, 'Edit with empty fields keeps the values; a new label alone does not rotate it');
  const repass = await call(lead, 'PUT', `/api/vault/secrets/${sid}`, { label: `${TAG} lead prod`, fields: { password: WT.pass2 } });
  const [[r3row]] = await db.query('SELECT last_rotated_at FROM secrets WHERE id = ?', [sid]);
  check(repass.status === 200 && Date.parse(`${r3row.last_rotated_at}Z`) > Date.now() - 600000, 'a changed password re-encrypts the payload and sets the last rotation');
  const after = await reveal(lead, sid);
  const f = Object.fromEntries(after.body.data.fields.map((x) => [x.key, x.value]));
  check(f.password === WT.pass2 && f.host === 'db.wt.example' && after.body.data.notes === WT.note, 'the other fields and the notes are kept by the edit');
  await db.query('UPDATE secrets SET last_rotated_at = UTC_TIMESTAMP() - INTERVAL 30 DAY WHERE id = ?', [PROD]);
  const marked = await call(lead, 'POST', `/api/vault/secrets/${PROD}/rotated`);
  check(marked.status === 200 && Date.parse(marked.body.data.lastRotatedAt) > Date.now() - 600000, 'Mark Rotated sets today as the last rotation');
  check((await call(member, 'PUT', `/api/vault/secrets/${KHB}`, { label: 'x' })).status === 403, 'nobody edits a secret they do not reach');

  section('Wipe');
  check((await call(lead, 'DELETE', `/api/vault/secrets/${sid}`)).status === 403, 'a Developer may not wipe (vault.secrets delete)');
  const wiped = await call(admin, 'DELETE', `/api/vault/secrets/${sid}`);
  const [[wrow]] = await db.query('SELECT key_version, iv, auth_tag, ciphertext, wiped_at, label FROM secrets WHERE id = ?', [sid]);
  check(wiped.status === 200 && wrow.ciphertext === null && wrow.iv === null && wrow.auth_tag === null && wrow.key_version === null && wrow.wiped_at && wrow.label,
    'an administrator wipes it: the payload columns are NULL, the row stays with its label');
  check((await reveal(admin, sid)).status === 409, 'a wiped secret is never revealed again');

  section('Grants');
  const choices = await call(lead, 'GET', `/api/vault/projects/${fleet.id}/grant-choices`);
  check(choices.status === 200 && choices.body.data.members.some((m) => m.username === 'dev1') && !choices.body.data.members.some((m) => m.username === 'lead1')
    && choices.body.data.targets.some((x) => x.value === `env:${liveEnv.id}`) && !choices.body.data.targets.some((x) => x.value === `env:${stagingEnv.id}`), 'Grant Access offers the members (not leads) and the production targets only');
  check((await call(member, 'GET', `/api/vault/projects/${fleet.id}/grant-choices`)).status === 403, 'a member may not grant (403)');
  const dev2Id = (await call(admin, 'GET', '/api/vault/offboarding/people')).body.data.find((p) => p.username === 'dev2').id;
  const dev1Id = (await call(admin, 'GET', '/api/vault/offboarding/people')).body.data.find((p) => p.username === 'dev1').id;
  const notMember = await call(lead, 'POST', `/api/vault/projects/${fleet.id}/grants`, { userId: dev2Id, target: `env:${liveEnv.id}` });
  check(notMember.status === 422 && notMember.body.error.fields.userId, 'only a member of the project can be granted (422)');
  const notProd = await call(lead, 'POST', `/api/vault/projects/${fleet.id}/grants`, { userId: dev1Id, target: `env:${stagingEnv.id}`, expiresOn: '2000-01-01' });
  check(notProd.status === 422 && notProd.body.error.fields.target && notProd.body.error.fields.expiresOn, 'the target must be production, and the last day not past (422)');
  const grant = await call(lead, 'POST', `/api/vault/projects/${fleet.id}/grants`, { userId: dev1Id, target: `env:${liveEnv.id}`, expiresOn: null });
  check(grant.status === 201 && grant.body.data.what.kind === 'environment', 'the lead grants dev1 every secret of the Live environment');
  check((await open(member, PROD_MAIL)) === 200, 'production allowed with the grant: dev1 now opens the production mail secret');
  await db.query('UPDATE secret_grants SET expires_on = CURDATE() - INTERVAL 2 DAY WHERE id = ?', [grant.body.data.id]);
  check((await open(member, PROD_MAIL)) === 403, 'and refused again once the grant has expired');
  const list = await call(lead, 'GET', `/api/vault/projects/${fleet.id}/grants`);
  check(list.status === 200 && list.body.meta.pageSize === 10 && list.body.data.some((g) => g.id === grant.body.data.id && g.expired), 'the grants list (10 a page) shows the expired grant as expired');
  check((await call(member, 'DELETE', `/api/vault/grants/${grant.body.data.id}`)).status === 403, 'a member may not revoke');
  check((await call(lead, 'DELETE', `/api/vault/grants/${grant.body.data.id}`)).status === 200, 'the lead revokes it');
  const [[g]] = await db.query('SELECT revoked_at FROM secret_grants WHERE id = ?', [grant.body.data.id]);
  check(!!g.revoked_at, 'the grant row stays, revoked');

  section('The offboarding report');
  const report = await call(admin, 'GET', `/api/vault/offboarding?userId=${dev1Id}`);
  const rows = report.body.data;
  check(report.status === 200 && report.body.meta.pageSize === 10 && rows.length >= 3 && report.body.meta.summary.revealed === rows.length, 'every secret dev1 revealed, 10 a page, with the summary');
  const prodRow = rows.find((r) => r.secret.id === PROD);
  const stagingRow = rows.find((r) => r.secret.id === STAGING);
  check(prodRow && stagingRow && prodRow.lastRevealedAt && !stagingRow.rotatedSince, 'each with its last reveal, and "not rotated since" until it is changed');
  check((await call(member, 'GET', `/api/vault/offboarding?userId=${dev1Id}`)).status === 403, 'the report is for administrators (403 for a Developer)');
  const pdf = await fetchRaw(admin, `/api/vault/offboarding/print?userId=${dev1Id}`);
  const ok = pdf.status === 200 && pdf.type.startsWith('application/pdf') && pdf.nosniff === 'nosniff' && /^inline/.test(pdf.disposition) && pdf.bytes.subarray(0, 5).toString() === '%PDF-';
  check(ok, 'the offboarding checklist answers an inline PDF (nosniff)', `${pdf.status} ${pdf.type}`);
  const text = ok ? await readPdf(pdf.bytes) : { pages: 0, text: '' };
  check(text.pages >= 1 && /Offboarding Checklist: Demo Developer One/.test(text.text) && text.text.includes('Fleet Tracker staging database') && /CONFIDENTIAL/i.test(text.text), 'it holds the person and the secrets they revealed, marked CONFIDENTIAL');
  check(!leaks(text.text).length, 'the printout holds no value');
  const xlsx = await fetchRaw(admin, `/api/vault/offboarding/export?userId=${dev1Id}`);
  check(xlsx.status === 200 && /spreadsheetml/.test(xlsx.type) && /attachment/.test(xlsx.disposition) && xlsx.bytes.subarray(0, 2).toString() === 'PK', 'Export answers an Excel file');
  const ExcelJS = require('exceljs'); // eslint-disable-line global-require
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(xlsx.bytes);
  const cells = [];
  wb.worksheets[0].eachRow((r) => r.eachCell((c) => cells.push(String(c.value))));
  check(cells.includes('Fleet Tracker staging database') && !leaks(cells.join('\n')).length, 'the export holds the labels and no value');

  section('The Audit Trail');
  const [auditRows] = await db.query("SELECT action, table_name, record_id, username, changes FROM audit_trail WHERE table_name IN ('secrets', 'secret_grants') OR action IN ('REVEAL', 'GRANT', 'REVOKE', 'WIPE', 'ROTATE')");
  const has = (action, extra = () => true) => auditRows.some((a) => a.action === action && extra(a));
  check(has('REVEAL', (a) => a.username === 'dev1' && String(a.record_id) === String(STAGING)) && has('GRANT') && has('REVOKE') && has('WIPE', (a) => String(a.record_id) === String(sid)) && has('INSERT', (a) => a.table_name === 'secrets'),
    'REVEAL (who, which secret), GRANT, REVOKE, WIPE and the add are in the trail');
  const auditText = auditRows.map((a) => JSON.stringify(a)).join('\n');
  check(!leaks(auditText).length && !/ciphertext|auth_tag|"iv"/.test(auditText), 'no audit row holds a value or a payload column', leaks(auditText).join(', '));

  section('Key rotation (scripts/vault/rotate-key.js)');
  const [[before]] = await db.query('SELECT MAX(key_version) AS v, COUNT(*) AS n FROM secrets WHERE ciphertext IS NOT NULL');
  const run1 = runRotation(['--new-key', '--batch', '3']);
  const [[afterRot]] = await db.query('SELECT MIN(key_version) AS lo, MAX(key_version) AS hi, COUNT(*) AS n FROM secrets WHERE ciphertext IS NOT NULL');
  const [[totp]] = await db.query('SELECT MIN(totp_key_version) AS lo, COUNT(*) AS n FROM users WHERE totp_ciphertext IS NOT NULL');
  check(run1.code === 0 && afterRot.lo === afterRot.hi && afterRot.hi === before.v + 1 && afterRot.n === before.n, `every secret moved to key version ${before.v + 1}, in batches`, run1.out.trim());
  check(totp.lo === before.v + 1, 'and every 2FA secret too');
  const [[rotRows]] = await db.query("SELECT COUNT(*) AS n FROM audit_trail WHERE action = 'ROTATE' AND username = 'SYSTEM'");
  check(rotRows.n >= afterRot.n + totp.n, 'each re-encryption is audited as ROTATE by SYSTEM');
  const run2 = runRotation();
  check(run2.code === 0 && /0 secret\(s\) and 0 2FA secret\(s\) re-encrypted; 0 left/.test(run2.out), 'run again, it finds nothing left to do', run2.out.trim());
  check(!leaks(run1.out + run2.out).length, 'the script prints no value');
  await confirm(lead, LEAD);
  const again = await reveal(lead, PROD);
  check(again.status === 200 && again.body.data.fields.find((x) => x.key === 'password').value === 'demo-Not-A-Real-Pass-7', 'a reveal after the rotation reads the same value (the running app picks up the new key)');

  return { fleet, dev1Id, PROD, KHB, VPS };
}

// ---------------------------------------------------------------------------------------------------- the screens
async function choose(scope, name, label) {
  const fieldBox = scope.locator('[data-field]').filter({ has: scope.page().locator(`[name="${name}"]`) }).first();
  await fieldBox.locator('.custom-dropdown-search').click();
  await fieldBox.locator('.custom-dropdown-search').fill(label);
  await scope.page().locator('.custom-dropdown-item:visible', { hasText: label }).first().click();
}

async function layout(page, what, name) {
  const issues = await t.layoutIssues(page);
  check(await t.noSideScroll(page) && issues.length === 0, `${what} holds the layout rules at ${name}`, issues.join(' | '));
}

async function closeDialog(page) {
  const dlg = t.dialogOf(page);
  await page.keyboard.press('Escape');
  await dlg.waitFor({ state: 'detached' });
}

async function toastText(page) {
  const last = page.locator('#toast-root > div').last();
  await last.waitFor({ timeout: 5000 }).catch(() => {});
  return last.textContent().catch(() => '');
}

async function screensActions(browser, made) {
  section('On screen at 1440 px, light: every action once');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 422]);
  await t.useTheme(s.context, 'light');
  await s.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  await t.signIn(s.page, ADMIN, { fresh: true }); // a fresh session: no confirmation yet
  const { page } = s;
  const name = '1440 px, light';

  // the Vault page: the promises, the masked list, a secret's dialog, Reveal through Confirm It Is You
  await page.goto(`${BASE}/app.html#vault`);
  await page.locator('[data-vault-list] [data-secret]').first().waitFor();
  check(await page.locator('text=Revealed on demand').count() === 1 && await page.locator('[data-vault-list] [data-secret]').count() <= 10, 'the Vault page shows its three promises and at most 10 secrets');
  await layout(page, 'the Vault page', name);
  await page.locator(`[data-secret-id="${made.PROD}"]`).click();
  let dlg = t.dialogOf(page);
  await dlg.locator('[data-secret-dialog][data-revealed="no"]').waitFor();
  check(await dlg.locator('[aria-label="Hidden"]').count() >= 5 && !leaks(await dlg.textContent()).length, 'the secret\'s dialog shows dots, never a value');
  await t.footBtn(dlg, 'Reveal').click();
  const reauth = t.dialogOf(page);
  await reauth.locator('input[name="password"]').waitFor();
  check(await reauth.locator('h2').textContent() === 'Confirm It Is You', 'Reveal asks Confirm It Is You first');
  await layout(page, 'Confirm It Is You', name);
  await reauth.locator('input[name="password"]').fill(ADMIN.password);
  await t.footBtn(reauth, 'Confirm and Reveal').click();
  dlg = t.dialogOf(page);
  await dlg.locator('[data-secret-dialog][data-revealed="yes"]').waitFor();
  check((await dlg.textContent()).includes('demo-Not-A-Real-Pass-7') && await dlg.locator('text=Revealed and recorded in the Audit Trail').count() === 1, 'then the values show, with the recorded note');
  await layout(page, 'a revealed secret', name);
  await dlg.getByRole('button', { name: 'Copy' }).first().click();
  check(/copied|copy/i.test(await toastText(page)), 'Copy answers with a toast (never the value)');
  check(!leaks(await toastText(page)).length, 'the toast holds no value');
  await t.footBtn(dlg, 'Hide').click();
  await dlg.locator('[data-secret-dialog][data-revealed="no"]').waitFor();
  check(!(await dlg.textContent()).includes('demo-Not-A-Real-Pass-7'), 'Hide masks it again');
  await closeDialog(page);
  const storage = await page.evaluate(() => JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, url: location.href }));
  check(!leaks(storage).length, 'nothing revealed is in the URL or browser storage');

  // a project's Secrets tab: Add Secret (Generic, pairs), Edit, Mark Rotated, Wipe
  await page.goto(`${BASE}/app.html#projects/${made.fleet.id}/secrets`);
  const projectCard = page.locator('[data-secrets-card="Project Secrets"]');
  await projectCard.locator('[data-secret]').first().waitFor();
  await layout(page, 'a project\'s Secrets tab', name);
  await projectCard.getByRole('button', { name: 'Add Secret' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('[data-template="GENERIC"]').click();
  await dlg.locator('input[name="label"]').fill(`${TAG} screen secret`);
  await dlg.locator('[data-pair] input[name="pairValue"]').first().fill(WT.ui);
  await dlg.locator('[data-pair]').nth(1).getByRole('button', { name: 'Remove' }).click();
  await dlg.getByRole('button', { name: 'Add a Pair' }).click();
  await dlg.locator('[data-pair] input[name="pairKey"]').nth(1).fill('REGION');
  await dlg.locator('[data-pair] input[name="pairValue"]').nth(1).fill('eu-west');
  await layout(page, 'Add Secret (Generic)', name);
  await t.footBtn(dlg, 'Add Secret').click();
  await projectCard.locator(`[data-secret="${TAG} screen secret"]`).waitFor();
  check(true, 'Add Secret on the project\'s card saves it into the list');
  await projectCard.locator(`[data-secret="${TAG} screen secret"]`).click();
  dlg = t.dialogOf(page);
  await dlg.locator('[data-secret-dialog]').waitFor();
  await t.footBtn(dlg, 'Edit').click();
  const edit = t.dialogOf(page);
  await edit.locator('input[name="label"]').fill(`${TAG} screen secret (edited)`);
  await layout(page, 'Edit', name);
  await t.footBtn(edit, 'Save').click();
  await dlg.locator('h2', { hasText: '(edited)' }).waitFor();
  check(true, 'Edit saves a new label');
  await t.footBtn(dlg, 'Mark Rotated').click();
  let conf = t.dialogOf(page);
  await t.footBtn(conf, 'Mark Rotated').click();
  await page.waitForTimeout(300);
  check(/rotated today/.test(await toastText(page)), 'Mark Rotated confirms, then says so');
  await t.footBtn(dlg, 'Wipe').click();
  conf = t.dialogOf(page);
  check((await conf.textContent()).includes('cannot be recovered by anyone'), 'Wipe asks first, saying the value cannot be recovered');
  await t.footBtn(conf, 'Wipe').click();
  await projectCard.locator(`[data-secret="${TAG} screen secret (edited)"] .line-through`).waitFor();
  check(await projectCard.locator(`[data-secret="${TAG} screen secret (edited)"][role="button"]`).count() === 0, 'a wiped secret is struck through and cannot be opened');

  // Grant Access and Revoke
  const grants = page.locator('[data-grants-card]');
  await grants.getByRole('button', { name: 'Grant Access' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('select[name="target"], [name="target"]').first().waitFor({ state: 'attached' });
  await choose(dlg, 'userId', 'Demo Developer One');
  await choose(dlg, 'target', 'Every secret of Live');
  await dlg.locator('input[name="expiresOn"]').fill('31/12/2099');
  await layout(page, 'Grant Production Access', name);
  await t.footBtn(dlg, 'Grant Access').click();
  await grants.locator('[data-grant="Demo Developer One"]', { hasText: 'Until 31/12/2099' }).waitFor();
  check(true, 'Grant Access adds the grant with its expiry');
  await grants.locator('[data-grant="Demo Developer One"]', { hasText: 'Until 31/12/2099' }).getByRole('button', { name: 'Revoke' }).click();
  conf = t.dialogOf(page);
  await t.footBtn(conf, 'Revoke').click();
  await grants.locator('[data-grant="Demo Developer One"]', { hasText: 'Until 31/12/2099' }).waitFor({ state: 'detached' });
  check(true, 'Revoke removes it');

  // Company Secrets: Add
  await page.goto(`${BASE}/app.html#vault/company`);
  const comp = page.locator('[data-secrets-card="Company Secrets"]');
  await comp.locator('[data-secret]').first().waitFor();
  await layout(page, 'Company Secrets', name);
  await comp.getByRole('button', { name: 'Add Secret' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('[data-template="CPANEL"]').click();
  await dlg.locator('input[name="label"]').fill(`${TAG} reseller panel`);
  await dlg.locator('input[name="fields.url"]').fill('https://panel.wt.example');
  await dlg.locator('input[name="fields.user"]').fill('reseller');
  await dlg.locator('input[name="fields.password"]').fill(WT.ui);
  await t.footBtn(dlg, 'Add Secret').click();
  await comp.locator(`[data-secret="${TAG} reseller panel"]`).waitFor();
  check(true, 'an administrator adds a company secret');

  // the server's Secrets card
  await page.goto(`${BASE}/app.html#servers/${(await t.api(page, 'GET', `/api/vault/secrets/${made.VPS}`)).body.data.scope.server.id}`);
  await page.locator('[data-secrets-card="Secrets"] [data-secret="vps-lagos-01 root"]').waitFor();
  check(await page.locator('[data-secrets-card="Secrets"]').getByRole('button', { name: 'Add Secret' }).count() === 1, 'a server\'s record shows its Secrets card, with Add Secret for an administrator');
  await layout(page, 'a server\'s Secrets', name);

  // the Offboarding Report: pick, Show, Print, Export
  await page.goto(`${BASE}/app.html#vault/offboarding`);
  await page.locator('[data-offboarding]').waitFor();
  await choose(page.locator('#app-main, main').first(), 'person', 'Demo Developer One');
  await page.getByRole('button', { name: 'Show' }).click();
  await page.locator('[data-offboarding] tr[data-revealed="Fleet Tracker staging database"]').waitFor();
  check(await page.locator('[data-offboarding] tr[data-revealed]').count() >= 3, 'the report lists what dev1 revealed');
  await layout(page, 'the Offboarding Report', name);
  await page.getByRole('button', { name: 'Print' }).click();
  dlg = t.dialogOf(page);
  await page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
  check(await dlg.locator('h2').textContent() === 'Offboarding Checklist: Demo Developer One' && (await dlg.locator('[data-pdf-page]').count() >= 1 || await dlg.locator('[data-pdf-viewer]').count() === 1), 'Print opens the checklist in the app\'s preview, with its pages');
  await t.footBtn(dlg, 'Close').click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: 'Export' }).click()]);
  check(/OIS_offboarding_dev1\.xlsx$/.test(download.suggestedFilename()), 'Export downloads the Excel file');

  // Remove Member offers the report: dev2 joins Fleet Tracker for this, then is removed on screen
  await t.api(page, 'POST', `/api/projects/${made.fleet.id}/members`, { userId: (await t.api(page, 'GET', '/api/vault/offboarding/people')).body.data.find((p) => p.username === 'dev2').id, role: 'member' });
  await page.goto(`${BASE}/app.html#projects/${made.fleet.id}/members`);
  await page.getByRole('button', { name: 'Remove Demo Developer Two' }).click();
  await t.footBtn(t.dialogOf(page), 'Remove').click();
  conf = t.dialogOf(page);
  await conf.locator('h2', { hasText: 'Check What They Reached' }).waitFor();
  await t.footBtn(conf, 'Open Offboarding Report').click();
  await page.waitForURL(/#vault\/offboarding\?user=\d+/);
  check(true, 'Remove Member offers the Offboarding Report for the person removed');

  // the settings
  await page.goto(`${BASE}/app.html#admin/settings`);
  await page.locator('text=Reveals per person per hour').waitFor();
  check(await page.locator('text=Confirm your password again after').count() === 1 && await page.locator('text=Warn when a secret is older than').count() === 1, 'the Vault settings show on the Settings page');

  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();

  section('What a member sees');
  const m = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(m.page, MEMBER);
  await m.page.goto(`${BASE}/app.html#projects/${made.fleet.id}/secrets`);
  await m.page.locator('[data-not-allowed-note]').waitFor();
  const live = m.page.locator('[data-secrets-card^="Live:"]');
  check(await live.locator('text=Not allowed').count() >= 1 && await live.getByRole('button', { name: 'Add Secret' }).count() === 0
    && await m.page.locator('[data-secrets-card^="Staging:"]').getByRole('button', { name: 'Add Secret' }).count() === 1, 'a member sees Not allowed on a production secret, Add only off production');
  check(await m.page.locator('[data-grants-card]').getByRole('button', { name: 'Grant Access' }).count() === 0, 'and no Grant Access');
  await m.page.goto(`${BASE}/app.html#vault`);
  await m.page.locator('[data-vault-list] [data-secret]').first().waitFor();
  check(await m.page.locator('a', { hasText: 'Company Secrets' }).count() === 0, 'Company Secrets is not offered to a Developer');
  check(m.errors.length === 0, 'no browser errors for the member', m.errors.join(' | '));
  await m.context.close();
}

async function screensLook(browser, made) {
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    section(`At ${name}: each page and the secret's dialog`);
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, LEAD);
    const { page } = s;
    await page.goto(`${BASE}/app.html#vault`);
    await page.locator('[data-vault-list] [data-secret]').first().waitFor();
    await layout(page, 'the Vault page', name);
    await t.shot(page, `vault-${viewport.width}-${theme}`);
    await page.locator(`[data-secret-id="${made.PROD}"]`).click();
    await t.dialogOf(page).locator('[data-secret-dialog]').waitFor();
    await layout(page, 'the secret\'s dialog', name);
    await t.shot(page, `vault-secret-${viewport.width}-${theme}`);
    await closeDialog(page);
    await page.goto(`${BASE}/app.html#projects/${made.fleet.id}/secrets`);
    await page.locator('[data-secrets-card="Project Secrets"] [data-secret]').first().waitFor();
    await page.locator('[data-grants-card]').waitFor();
    await layout(page, 'a project\'s Secrets tab', name);
    await t.shot(page, `project-secrets-${viewport.width}-${theme}`);
    check(s.errors.length === 0, `no browser errors at ${name} (lead1)`, s.errors.join(' | '));
    await s.context.close();

    const a = await t.open(browser, { viewport, theme });
    await t.useTheme(a.context, theme);
    await t.signIn(a.page, ADMIN);
    await a.page.goto(`${BASE}/app.html#vault/company`);
    await a.page.locator('[data-secrets-card="Company Secrets"] [data-secret]').first().waitFor();
    await layout(a.page, 'Company Secrets', name);
    await a.page.goto(`${BASE}/app.html#vault/offboarding?user=${made.dev1Id}`);
    await a.page.locator('[data-offboarding] tr[data-revealed]:visible, [data-offboarding] li:visible').first().waitFor();
    await layout(a.page, 'the Offboarding Report', name);
    await t.shot(a.page, `offboarding-${viewport.width}-${theme}`);
    check(a.errors.length === 0, `no browser errors at ${name} (admin)`, a.errors.join(' | '));
    await a.context.close();
  }
}

function leakChecks() {
  section('No value anywhere but a reveal');
  const found = leaks(seen.join('\n'));
  check(!found.length, `no list, record, error or export answer holds a demo or walkthrough value (${seen.length} answers)`, found.join(', '));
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
    for (const [key, who] of [['admin', ADMIN], ['lead', LEAD], ['member', MEMBER], ['other', OTHER]]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 409, 422, 429]);
      check(await t.signIn(s.page, who) === 'app', `${who.username} signs in`);
      await s.page.goto(`${BASE}/app.html#dashboard`);
      pages[key] = s.page;
      ctxs.push(s);
    }
    const made = await apiChecks(pages, db);
    await screensActions(browser, made);
    await screensLook(browser, made);
    leakChecks();
  } finally {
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
