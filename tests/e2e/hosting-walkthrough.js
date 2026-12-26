#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of servers, environments, deployments and domains (WP4).
 *
 * Through the API: servers (a unique name, the fields checked, 10 a page, a Developer refused to add); environments (a
 * member may not add one, a lead may; the URL checked and unique in the project; 10 a page, each with its last
 * deployment and history); deployments (a non-member may not log one, a member may, as the person signed in; a time in
 * the future refused; the history 10 a page, newest first; append-only: no route changes or deletes one, and the rows
 * stay as logged); decommissioning (no deployment on a decommissioned environment); a server in use never deleted
 * (an active environment, then a decommissioned one's history), an empty one deleted; domains (a unique name, a domain
 * name only, linked environments, the 7 and 30 day and expired filters, Mark Renewed a year on, deleted by an
 * administrator only, with its links); the renewal reminder
 * job run twice on the same day sending once (and again with its day's job_runs row removed: reminders_sent keeps it
 * from sending twice), its e-mails (one per person and threshold, never a secret); the reminder settings; the three
 * printouts (the server sheet, the renewals report, the project sheet's environments) as PDFs with pages; the Activity
 * tab's plain words and the audit rows.
 * On screen at 1440 px light, every action once: New Server, Edit, Print (server sheet), the Renewals Report; New
 * Domain with a linked environment, its dialog, Mark Renewed, Delete; on a project, Add Environment, Log Deployment, Edit
 * (decommission), Where It Runs, the Set Up strip's environment steps and Print. At 1440 dark and 390 light and dark:
 * each page and its main dialog. What a member and a Developer off the project see. No sideways scroll, the layout
 * rules hold and no browser errors anywhere.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/hosting-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It makes its own servers,
 * domains and environments (names starting "wt<n>") and leaves them: they are demo rows. It runs the daily jobs for
 * today (UTC) with scripts/cron/daily.js. It prints its time and fails over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const ADMIN = { username: 'admin', password: 'Admin123' };
const LEAD = { username: 'lead1', password: 'Lead1234' }; // leads Fleet Tracker and Greenfield Results
const MEMBER = { username: 'dev1', password: 'Dev12345' }; // a member of Fleet Tracker
const OTHER = { username: 'dev2', password: 'Dev23456' }; // not on Fleet Tracker
const TAG = `wt${String(Date.now()).slice(-5)}`;
const MAIL_DIR = process.env.MAIL_DIR ? path.resolve(ROOT, process.env.MAIL_DIR) : path.join(ROOT, 'storage', 'mail');

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  dateStrings: true,
});

const utcToday = () => new Date().toISOString().slice(0, 10);
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** GET from the page: status, type, the headers that matter, and the bytes. */
async function fetchRaw(page, url, credentials = 'same-origin') {
  const r = await page.evaluate(async ({ u, credentials }) => {
    const res = await fetch(u, { credentials });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get('content-type') || '', nosniff: res.headers.get('x-content-type-options') || '', disposition: res.headers.get('content-disposition') || '', b64: btoa(bin) };
  }, { u: url, credentials });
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

async function isPdf(page, url, what) {
  const r = await fetchRaw(page, url);
  const ok = r.status === 200 && r.type.startsWith('application/pdf') && r.nosniff === 'nosniff' && /^inline/.test(r.disposition)
    && r.bytes.subarray(0, 5).toString() === '%PDF-';
  check(ok, `${what} answers an inline PDF (nosniff)`, `${r.status} ${r.type}`);
  return ok ? readPdf(r.bytes) : { pages: 0, text: '' };
}

/** Runs the daily jobs for `today` the way the host's cron does; resolves the script's output. */
function runDaily(today) {
  try {
    return execFileSync(process.execPath, ['scripts/cron/daily.js', '--today', today], { cwd: ROOT, env: process.env, encoding: 'utf8' });
  } catch (err) {
    return `${err.stdout || ''}${err.stderr || ''}EXIT ${err.status}`;
  }
}
const mailFiles = () => (fs.existsSync(MAIL_DIR) ? fs.readdirSync(MAIL_DIR).filter((f) => f.endsWith('.eml')) : []);

// ---------------------------------------------------------------------------------------------------- the API
async function apiChecks(pages, db) {
  const { admin, lead, member, other } = pages;
  const lookups = (await t.api(admin, 'GET', '/api/lookups')).body.data;
  const live = lookups.environmentTypes.find((x) => x.code === 'LIVE');
  const staging = lookups.environmentTypes.find((x) => x.code === 'STAGING');
  const okStatus = lookups.deploymentStatuses.find((x) => x.code === 'OK');
  const failed = lookups.deploymentStatuses.find((x) => x.code === 'FAILED');
  const fleet = (await t.api(admin, 'GET', `/api/projects?q=${encodeURIComponent('Fleet Tracker')}`)).body.data.find((p) => p.name === 'Fleet Tracker');
  const today = utcToday();
  const provider = (name) => lookups.serverProviders.find((x) => x.name === name).id;
  const registrar = (name) => lookups.registrars.find((x) => x.name === name).id;

  section('Servers');
  const srv = await t.api(admin, 'POST', '/api/hosting/servers', { name: `${TAG}-srv`, providerId: provider('Contabo'), address: '203.0.113.99', os: 'Ubuntu 24.04', renewalDate: addDays(today, 60), notes: 'Made by the walkthrough.' });
  check(srv.status === 201 && srv.body.data.name === `${TAG}-srv` && srv.body.data.runs.length === 0, 'an administrator adds a server; nothing runs on it yet');
  const server = srv.body.data;
  const dup = await t.api(admin, 'POST', '/api/hosting/servers', { name: `${TAG}-srv`, providerId: provider('Azure'), address: '203.0.113.98' });
  check(dup.status === 409 && dup.body.error.code === 'DUPLICATE_SERVER', 'a second server with the same name is refused (409)');
  const bad = await t.api(admin, 'POST', '/api/hosting/servers', { name: `${TAG}-bad`, renewalDate: '2026-02-30' });
  check(bad.status === 422 && bad.body.error.fields.providerId && bad.body.error.fields.address && bad.body.error.fields.renewalDate, 'its provider, address and date are checked (422)');
  check((await t.api(member, 'POST', '/api/hosting/servers', { name: `${TAG}-dev`, providerId: provider('Azure'), address: '203.0.113.97' })).status === 403, 'a Developer may not add a server (403)');
  const spareRow = (await t.api(admin, 'POST', '/api/tables/server-providers', { name: `${TAG} Host`, code: `${TAG}_HOST`.toUpperCase(), color: 'info', is_active: true })).body.data;
  const held = (await t.api(admin, 'POST', '/api/hosting/servers', { name: `${TAG}-held`, providerId: spareRow.id, address: '203.0.113.95' })).body.data;
  await t.api(admin, 'PUT', `/api/tables/server-providers/${spareRow.id}`, { name: spareRow.name, code: spareRow.code, color: 'info', is_active: false });
  const kept = await t.api(admin, 'PUT', `/api/hosting/servers/${held.id}`, { ...held, notes: 'Still there.' });
  const newOff = await t.api(admin, 'POST', '/api/hosting/servers', { name: `${TAG}-off`, providerId: spareRow.id, address: '203.0.113.94' });
  const noSuch = await t.api(admin, 'POST', '/api/hosting/servers', { name: `${TAG}-none`, providerId: 999999, address: '203.0.113.94' });
  check(kept.status === 200 && kept.body.data.provider === `${TAG} Host` && newOff.status === 422 && noSuch.status === 422 && noSuch.body.error.fields.providerId,
    'a provider made inactive stays on the server that has it, and a new server can choose neither it nor one that does not exist (422)');
  const usedRow = await t.api(admin, 'DELETE', `/api/tables/server-providers/${spareRow.id}`);
  await t.api(admin, 'DELETE', `/api/hosting/servers/${held.id}`);
  const freeRow = await t.api(admin, 'DELETE', `/api/tables/server-providers/${spareRow.id}`);
  check(usedRow.status === 409 && freeRow.status < 300, 'a provider in use is not deleted (409); one nothing uses is');
  const srvList = await t.api(member, 'GET', '/api/hosting/servers?q=203.0.113.99');
  check(srvList.status === 200 && srvList.body.meta.pageSize === 10 && srvList.body.data.length === 1 && srvList.body.data[0].name === `${TAG}-srv`, 'a Developer sees the servers, 10 a page, found by their IP');
  const edited = await t.api(admin, 'PUT', `/api/hosting/servers/${server.id}`, { ...server, notes: 'Edited by the walkthrough.' });
  check(edited.status === 200 && edited.body.data.notes === 'Edited by the walkthrough.', 'an administrator edits a server');

  section('Environments');
  const envBody = { environmentTypeId: live.id, serverId: server.id, url: `https://${TAG}.fleet.example`, lifecycle: 'active', notes: 'The walkthrough\'s environment.' };
  const byMember = await t.api(member, 'POST', `/api/hosting/projects/${fleet.id}/environments`, envBody);
  check(byMember.status === 403 && byMember.body.error.code === 'NOT_A_LEAD', 'a member may not add an environment (403 NOT_A_LEAD)');
  const badEnv = await t.api(lead, 'POST', `/api/hosting/projects/${fleet.id}/environments`, { ...envBody, url: 'ftp://nope', serverId: 999999 });
  check(badEnv.status === 422 && badEnv.body.error.fields.url && badEnv.body.error.fields.serverId, 'its URL and server are checked (422)');
  const envRes = await t.api(lead, 'POST', `/api/hosting/projects/${fleet.id}/environments`, envBody);
  check(envRes.status === 201 && envRes.body.data.server.id === server.id && envRes.body.data.type.isProduction && envRes.body.data.lastDeployment === null, 'the lead adds a Live environment on the server; never deployed');
  const env = envRes.body.data;
  check(env.project.id === fleet.id && 'logoUrl' in env.project, 'it names its project as { id, name, logoUrl }');
  const dupEnv = await t.api(lead, 'POST', `/api/hosting/projects/${fleet.id}/environments`, { ...envBody, url: `https://${TAG.toUpperCase()}.fleet.example`, environmentTypeId: staging.id });
  check(dupEnv.status === 409 && dupEnv.body.error.code === 'DUPLICATE_ENVIRONMENT', 'the same URL twice in a project is refused (409)');
  const list = await t.api(member, 'GET', `/api/hosting/projects/${fleet.id}/environments`);
  check(list.status === 200 && list.body.meta.pageSize === 10 && list.body.data.some((e) => e.id === env.id) && list.body.data.every((e) => e.history && 'total' in e.history), 'a member sees the project\'s environments, 10 a page, each with its history');
  const whatRuns = await t.api(member, 'GET', `/api/hosting/servers/${server.id}`);
  check(whatRuns.body.data.runs.length === 1 && whatRuns.body.data.runs[0].url === env.url && whatRuns.body.data.activeCount === 1, 'the server\'s What Runs Here shows it');

  section('Deployments: who logs them, and append-only');
  const dep = (who, patch = {}) => t.api(who, 'POST', `/api/hosting/environments/${env.id}/deployments`, { version: 'v1.0.0', deployedAt: new Date().toISOString(), statusId: okStatus.id, notes: 'First.', ...patch });
  const notMember = await dep(other);
  check(notMember.status === 403 && notMember.body.error.code === 'NOT_A_MEMBER', 'a Developer who is not on the project cannot log a deployment (403)');
  const future = await dep(member, { deployedAt: new Date(Date.now() + 2 * 3600 * 1000).toISOString() });
  check(future.status === 422 && future.body.error.fields.deployedAt, 'a deployment in the future is refused (422)');
  const noVersion = await dep(member, { version: '' });
  check(noVersion.status === 422 && noVersion.body.error.fields.version, 'the commit or version is required');
  const first = await dep(member, { deployedAt: new Date(Date.now() - 3600 * 1000).toISOString() });
  check(first.status === 201 && first.body.data.lastDeployment.version === 'v1.0.0' && first.body.data.lastDeployment.deployedBy.fullName === 'Demo Developer One' && 'photoUrl' in first.body.data.lastDeployment.deployedBy,
    'a member logs a deployment, deployed by them ({ id, fullName, photoUrl })');
  for (let i = 1; i <= 10; i += 1) await dep(lead, { version: `v1.0.${i}`, deployedAt: new Date(Date.now() - (60 - i) * 60 * 1000).toISOString(), notes: null, statusId: i === 10 ? failed.id : okStatus.id });
  const hist1 = await t.api(member, 'GET', `/api/hosting/environments/${env.id}/deployments`);
  const hist2 = await t.api(member, 'GET', `/api/hosting/environments/${env.id}/deployments?page=2`);
  check(hist1.body.meta.total === 11 && hist1.body.meta.pageSize === 10 && hist1.body.data.length === 10 && hist2.body.data.length === 1, 'the history is 10 a page (11 rows)');
  check(hist1.body.data[0].version === 'v1.0.10' && hist1.body.data[0].status.code === 'FAILED' && hist2.body.data[0].version === 'v1.0.0', 'newest first; the last deployment is the newest row, whatever its status');
  const depId = hist2.body.data[0].id;
  const put = await t.api(admin, 'PUT', `/api/hosting/environments/${env.id}/deployments/${depId}`, { version: 'changed' });
  const del = await t.api(admin, 'DELETE', `/api/hosting/environments/${env.id}/deployments/${depId}`);
  const delAlt = await t.api(admin, 'DELETE', `/api/hosting/deployments/${depId}`);
  const [[still]] = await db.query('SELECT version FROM deployments WHERE id = ?', [depId]);
  check(put.status === 404 && del.status === 404 && delAlt.status === 404 && still.version === 'v1.0.0', 'a deployment cannot be changed or deleted: there is no such route, and the row is as logged');

  section('Decommissioning, and a server in use');
  const inUse = await t.api(admin, 'DELETE', `/api/hosting/servers/${server.id}`);
  check(inUse.status === 409 && inUse.body.error.code === 'SERVER_IN_USE', 'a server with an active environment cannot be deleted (409 SERVER_IN_USE)');
  check((await t.api(member, 'PUT', `/api/hosting/environments/${env.id}`, { ...envBody, lifecycle: 'decommissioned' })).status === 403, 'a member may not decommission it (403)');
  const decom = await t.api(lead, 'PUT', `/api/hosting/environments/${env.id}`, { ...envBody, lifecycle: 'decommissioned' });
  check(decom.status === 200 && decom.body.data.lifecycle === 'decommissioned' && decom.body.data.lastDeployment.version === 'v1.0.10', 'the lead decommissions it; its history stays');
  const onDecom = await dep(member, { version: 'v2.0.0' });
  check(onDecom.status === 409 && onDecom.body.error.code === 'ENV_DECOMMISSIONED', 'no deployment is logged on a decommissioned environment (409)');
  const history = await t.api(admin, 'DELETE', `/api/hosting/servers/${server.id}`);
  check(history.status === 409 && history.body.error.code === 'SERVER_HAS_HISTORY', 'nor deleted while a decommissioned environment\'s history names it (409)');
  check((await t.api(member, 'DELETE', `/api/hosting/servers/${server.id}`)).status === 403, 'a Developer may not delete a server (403)');
  const spare = await t.api(admin, 'POST', '/api/hosting/servers', { name: `${TAG}-spare`, providerId: provider('Contabo'), address: '203.0.113.96' });
  const gone = await t.api(admin, 'DELETE', `/api/hosting/servers/${spare.body.data.id}`);
  check(gone.status === 200 && (await t.api(admin, 'GET', `/api/hosting/servers/${spare.body.data.id}`)).status === 404, 'a server nothing names is deleted');
  const back = await t.api(lead, 'PUT', `/api/hosting/environments/${env.id}`, { ...envBody, lifecycle: 'active' });
  check(back.status === 200 && back.body.data.lifecycle === 'active', 'and the environment can be made active again');

  section('Domains');
  const dom = await t.api(admin, 'POST', '/api/hosting/domains', { name: `${TAG}.example`, registrarId: registrar('Qservers'), expiryDate: addDays(today, 3), autoRenew: false, environmentIds: [env.id] });
  check(dom.status === 201 && dom.body.data.environments.length === 1 && dom.body.data.envCount === 1, 'an administrator adds a domain due in 3 days, linked to the environment');
  const domain = dom.body.data;
  const dupDom = await t.api(admin, 'POST', '/api/hosting/domains', { name: `https://${TAG.toUpperCase()}.example/`, registrarId: registrar('Qservers'), expiryDate: today });
  check(dupDom.status === 409 && dupDom.body.error.code === 'DUPLICATE_DOMAIN', 'the same domain again (as a URL, in capitals) is refused (409)');
  const badDom = await t.api(admin, 'POST', '/api/hosting/domains', { name: 'not a domain', registrarId: '', environmentIds: [999999] });
  check(badDom.status === 422 && ['name', 'registrarId', 'expiryDate', 'environmentIds'].every((f) => badDom.body.error.fields[f]), 'its name, registrar, expiry and environments are checked (422)');
  check((await t.api(member, 'POST', '/api/hosting/domains', { name: `${TAG}-dev.example`, registrarId: registrar('Qservers'), expiryDate: today })).status === 403, 'a Developer may not add a domain (403)');
  const ssl = await t.api(admin, 'POST', '/api/hosting/domains', { name: `${TAG}-ssl.example`, registrarId: registrar('Whogohost'), expiryDate: addDays(today, 200), autoRenew: true, sslExpiryDate: addDays(today, 20), environmentIds: [] });
  check(ssl.status === 201 && ssl.body.data.sslExpiryDate === addDays(today, 20), 'a domain with a certificate renewed by hand, due in 20 days');
  const due7 = await t.api(member, 'GET', `/api/hosting/domains?due=7&q=${TAG}`);
  const due30 = await t.api(member, 'GET', `/api/hosting/domains?due=30&q=${TAG}`);
  const past = await t.api(member, 'GET', '/api/hosting/domains?due=past');
  check(due7.body.data.length === 1 && due7.body.data[0].name === `${TAG}.example` && due30.body.data.length === 2, 'Expires: within 7 days and within 30 days (the hand-renewed SSL counts)');
  check(past.body.data.some((d) => d.name === 'apexrealty.example') && !past.body.data.some((d) => d.name.startsWith(TAG)), 'Expired lists the expired ones only');
  const all = await t.api(member, 'GET', '/api/hosting/domains');
  check(all.body.meta.pageSize === 10 && all.body.data.every((d, i, a) => i === 0 || a[i - 1].expiryDate <= d.expiryDate), 'Domains are soonest first, 10 a page');

  section('The reminder job: run twice on the same day, sent once');
  const before = mailFiles();
  const run1 = runDaily(today);
  const [sentRows] = await db.query("SELECT item_key, due_date, threshold_days, recipients FROM reminders_sent WHERE sent_on = ? ORDER BY item_key", [today]);
  const mine = sentRows.find((r) => r.item_key === `domain:${domain.id}`);
  const mineSsl = sentRows.find((r) => r.item_key === `ssl:${ssl.body.data.id}`);
  check(/done\s+hosting\.renewals/.test(run1), 'the daily job hosting.renewals runs', run1.trim().split('\n').slice(-3).join(' | '));
  check(mine && Number(mine.threshold_days) === 7 && Number(mine.recipients) >= 2, 'the domain due in 3 days gets its 7-day reminder, to the administrators and the project\'s lead');
  check(mineSsl && Number(mineSsl.threshold_days) === 30 && Number(mineSsl.recipients) >= 1, 'the SSL due in 20 days gets its 30-day reminder (no project: the administrators)');
  const reminderMails = (names) => names.map((f) => fs.readFileSync(path.join(MAIL_DIR, f), 'utf8')).filter((m) => /^Subject: Renews in/m.test(m));
  const sent1 = reminderMails(mailFiles().filter((f) => !before.includes(f)));
  const aboutMine = sent1.filter((m) => /^Subject: Renews in 7 days: .*/m.test(m) && m.includes(`${TAG}.example (domain)`));
  const to = new Set(aboutMine.map((m) => ((/^To: (.*)$/m.exec(m) || [])[1] || '').trim()));
  check(to.has('admin@ois.example') && to.has('lead1@ois.example') && !to.has('dev1@ois.example'), `the 7-day reminder is e-mailed to the administrator and the project's lead, not its member (${sent1.length} reminder messages)`);
  check(!sent1.some((m) => /password|secret|token/i.test(m)), 'no reminder holds a password, secret or token');
  const run2 = runDaily(today);
  const [[count2]] = await db.query('SELECT COUNT(*) AS n FROM reminders_sent');
  check(/skipped\s+hosting\.renewals/.test(run2), 'a second run the same day does nothing (job_runs)');
  await db.query("DELETE FROM job_runs WHERE job_name = 'hosting.renewals' AND run_date = ?", [today]);
  const before3 = mailFiles();
  const run3 = runDaily(today);
  const [[count3]] = await db.query('SELECT COUNT(*) AS n FROM reminders_sent');
  const sent3 = reminderMails(mailFiles().filter((f) => !before3.includes(f)));
  check(/done\s+hosting\.renewals: nothing due/.test(run3) && Number(count3.n) === Number(count2.n) && sent3.length === 0,
    'even with its day\'s job_runs row gone, nothing is sent twice (reminders_sent)', run3.trim().split('\n').slice(-2).join(' | '));
  const [auditRem] = await db.query("SELECT COUNT(*) AS n FROM audit_trail WHERE table_name = 'reminders_sent' AND username = 'SYSTEM'");
  check(Number(auditRem[0].n) >= 2, 'each reminder sent is in the audit trail, by SYSTEM');

  section('Mark Renewed');
  const renewed = await t.api(admin, 'POST', `/api/hosting/domains/${domain.id}/renew`);
  check(renewed.status === 200 && renewed.body.data.expiryDate === `${Number(addDays(today, 3).slice(0, 4)) + 1}${addDays(today, 3).slice(4)}`, 'Mark Renewed moves the expiry a year on');
  check((await t.api(member, 'POST', `/api/hosting/domains/${domain.id}/renew`)).status === 403, 'a Developer may not (403)');

  section('Deleting a domain');
  const doomed = await t.api(admin, 'POST', '/api/hosting/domains', { name: `${TAG}-gone.example`, registrarId: registrar('GoDaddy'), expiryDate: addDays(today, 2), environmentIds: [env.id] });
  check((await t.api(member, 'DELETE', `/api/hosting/domains/${doomed.body.data.id}`)).status === 403, 'a Developer may not delete a domain (403)');
  const removed = await t.api(admin, 'DELETE', `/api/hosting/domains/${doomed.body.data.id}`);
  const [[links]] = await db.query('SELECT COUNT(*) AS n FROM domain_environments WHERE domain_id = ?', [doomed.body.data.id]);
  check(removed.status === 200 && (await t.api(admin, 'GET', `/api/hosting/domains/${doomed.body.data.id}`)).status === 404 && Number(links.n) === 0,
    'an administrator deletes a domain: it is gone, with its environment links');
  const [[delRow]] = await db.query("SELECT changes FROM audit_trail WHERE table_name = 'domains' AND action = 'DELETE' AND record_id = ?", [String(doomed.body.data.id)]);
  // changes is a JSON column: the driver returns it parsed
  check(delRow && JSON.stringify(delRow.changes || '').includes(`${TAG}-gone.example`), 'the audit trail keeps what it was');

  section('The reminder settings');
  const groups = (await t.api(admin, 'GET', '/api/settings')).body.data;
  const hosting = groups.find((g) => g.key === 'hosting');
  check(hosting && hosting.items.find((i) => i.key === 'hosting.reminder_days').value === '30' && hosting.items.find((i) => i.key === 'hosting.reminder_days_final').value === '7', 'Settings shows the Hosting group: 30 and 7 days');
  const wrong = await t.api(admin, 'PUT', '/api/settings/hosting', { values: { 'hosting.reminder_days': 5 } });
  check(wrong.status === 422 && wrong.body.error.fields['hosting.reminder_days'], 'the first reminder must be more days than the second (422)');

  section('The Activity tab and the audit trail');
  const acts = [];
  const first1 = await t.api(member, 'GET', `/api/projects/${fleet.id}/activity`);
  for (let page = 1; page <= first1.body.meta.totalPages; page += 1) acts.push(...(await t.api(member, 'GET', `/api/projects/${fleet.id}/activity?page=${page}`)).body.data.map((a) => a.text));
  check(acts.some((x) => x === `added the environment Live (${env.url})`), 'the project\'s Activity says "added the environment Live (...)"');
  check(acts.some((x) => x === 'logged a deployment to Live: v1.0.0 (Succeeded)'), 'and "logged a deployment to Live: v1.0.0 (Succeeded)"');
  check(acts.some((x) => x === `decommissioned the environment Live (${env.url})`) && acts.some((x) => x === `made the environment Live (${env.url}) active again`), 'and the decommissioning, in plain words');
  const [[rows]] = await db.query("SELECT COUNT(*) AS n FROM audit_trail WHERE table_name IN ('servers','environments','deployments','domains')");
  check(Number(rows.n) >= 18, `the writes are audited (${rows.n} rows)`);

  section('The printouts');
  const sheet = await isPdf(member, `/api/hosting/servers/${server.id}/print`, 'the server sheet');
  check(sheet.pages >= 1 && sheet.text.includes(`Server Sheet: ${TAG}-srv`) && sheet.text.includes(`${TAG}.fleet.example`) && sheet.text.includes(`${TAG}.example`), `it holds the server, what runs here and the domains (${sheet.pages} page)`);
  check(sheet.text.includes('Generated by: Demo Developer One') && sheet.text.includes('never printed'), 'the footer names who printed it; its credentials are never printed');
  const ren = await isPdf(member, '/api/hosting/renewals/print?within=30', 'the renewals report');
  check(ren.pages >= 1 && ren.text.includes('Renewals Report') && ren.text.includes(`${TAG}-ssl.example`) && ren.text.includes('khb.example') && ren.text.includes('apexrealty.example') && ren.text.includes('30 days'), 'it holds what is due within 30 days, and the expired');
  const proj = await isPdf(member, `/api/projects/${fleet.id}/print`, 'the project sheet');
  check(proj.text.includes(`${TAG}.fleet.example`) && proj.text.includes('v1.0.10') && proj.text.includes('fleet.lagoon.example'), 'its environments section holds each environment and its last deployment');
  check((await fetchRaw(member, '/api/hosting/renewals/print', 'omit')).status === 401, 'a printout needs a session (401)');
  return { fleet, server, env, domain };
}

// ---------------------------------------------------------------------------------------------------- the screens
/** Picks an option in one of the form's dropdowns (choices.js) by its label. */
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

async function preview(page, title, what) {
  const dlg = t.dialogOf(page);
  await page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
  check(await dlg.locator('h2').textContent() === title && (await dlg.locator('[data-pdf-page]').count() >= 1 || await dlg.locator('[data-pdf-viewer]').count() === 1), `${what} opens in the app's preview, with its pages`);
  await t.footBtn(dlg, 'Close').click();
}

async function screensActions(browser, { fleet }) {
  section('On screen at 1440 px, light: every action once');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, ADMIN);
  const { page } = s;
  const name = '1440 px, light';

  // Servers: New Server lands on its record; Edit; Print
  await page.goto(`${BASE}/app.html#servers`);
  await page.locator('tbody tr', { hasText: 'vps-lagos-01' }).waitFor();
  check(await page.locator('tbody tr', { hasText: 'vps-lagos-01' }).filter({ hasText: 'Fleet Tracker' }).count() === 1, 'Servers shows What Runs Here (Fleet Tracker on vps-lagos-01)');
  await page.getByRole('button', { name: 'New Server' }).click();
  let dlg = t.dialogOf(page);
  await dlg.locator('input[name="name"]').fill(`${TAG}-screen`);
  await choose(dlg, 'providerId', 'Contabo');
  await dlg.locator('input[name="address"]').fill('192.0.2.10');
  await dlg.locator('input[name="renewalDate"]').fill('01/06/2027');
  // the calendar button opens the browser's own picker on the day typed, and what is picked there fills the field
  const picked = await dlg.evaluate((d) => {
    const input = d.querySelector('[name="renewalDate"]');
    const native = input.parentElement.querySelector('[data-date-picker]');
    let opened = '';
    native.showPicker = () => { opened = native.value; };
    input.parentElement.querySelector('button').click();
    native.value = '2027-06-02';
    native.dispatchEvent(new Event('change', { bubbles: true }));
    return { opened, now: input.value, label: d.querySelector(`label[for="${input.id}"]`).textContent };
  });
  check(picked.opened === '2027-06-01' && picked.now === '02/06/2027' && /Renewal Date/.test(picked.label), 'a date is typed as dd/mm/yyyy or picked from the calendar', JSON.stringify(picked));
  check(await dlg.locator('text=No passwords here').count() === 1, 'the server dialog says passwords go in the vault');
  await layout(page, 'New Server', name);
  await t.footBtn(dlg, 'Add Server').click();
  await page.waitForURL(/#servers\/\d+$/);
  await page.locator('[data-server-head]', { hasText: `${TAG}-screen` }).waitFor();
  check(true, 'New Server works: it opens the server\'s record');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('input[name="os"]').fill('Debian 12');
  await t.footBtn(dlg, 'Save').click();
  await dlg.waitFor({ state: 'detached' });
  await page.locator('text=Debian 12').first().waitFor();
  check(true, 'Edit works');
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await preview(page, `Server Sheet: ${TAG}-screen`, 'the server sheet');
  await page.goto(`${BASE}/app.html#servers`);
  await page.locator('tbody tr').first().waitFor();
  await page.getByRole('button', { name: 'Renewals Report' }).click();
  await preview(page, 'Renewals Report', 'the Renewals Report');

  // Domains: New Domain with a linked environment; its dialog; Mark Renewed
  await page.goto(`${BASE}/app.html#domains`);
  await page.locator('tbody tr', { hasText: 'khb.example' }).waitFor();
  check(await page.locator('[data-legend]').count() === 1 && await page.locator('tbody tr', { hasText: 'khb.example' }).locator('text=/days? left/').count() === 1, 'Domains shows the legend and the expiry pills');
  await page.getByRole('button', { name: 'New Domain' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('[data-env-picker]').waitFor();
  await dlg.locator('input[name="name"]').fill(`${TAG}-screen.example`);
  await choose(dlg, 'registrarId', 'Namecheap');
  await dlg.locator('input[name="expiryDate"]').fill('20/08/2027');
  await dlg.locator('[data-env="https://fleet.lagoon.example"]').click();
  await layout(page, 'New Domain', name);
  await t.footBtn(dlg, 'Add Domain').click();
  await dlg.waitFor({ state: 'detached' });
  await page.fill('input[name="q"]', `${TAG}-screen`);
  await page.locator('tbody tr', { hasText: `${TAG}-screen.example` }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('a', { hasText: 'Fleet Tracker · Live' }).waitFor();
  check(true, 'New Domain works: its dialog lists the linked environment');
  await layout(page, 'a domain\'s dialog', name);
  await t.footBtn(dlg, 'Mark Renewed').click();
  // the confirmation's button has the same label: wait for it to open over the domain's dialog
  await page.locator('#overlay-root [role="dialog"]').nth(1).waitFor();
  await t.footBtn(page.locator('#overlay-root [role="dialog"]').nth(1), 'Mark Renewed').click();
  await dlg.locator('text=20/08/2028').first().waitFor();
  check(true, 'Mark Renewed works: a year on');
  // Delete (after a confirmation): the record goes, not the domain
  await t.footBtn(dlg, 'Delete').click();
  await page.locator('#overlay-root [role="dialog"]').nth(1).waitFor();
  await t.footBtn(page.locator('#overlay-root [role="dialog"]').nth(1), 'Delete').click();
  await dlg.waitFor({ state: 'detached' });
  await page.locator('tbody tr', { hasText: `${TAG}-screen.example` }).waitFor({ state: 'detached' });
  check(true, 'Delete works: the domain leaves the list');

  // a project: the strip, Add Environment, Log Deployment, decommission, Where It Runs, Print
  await page.goto(`${BASE}/app.html#projects/${fleet.id}/environments?new=1`);
  await page.locator('[data-environments]').waitFor();
  check(await page.locator('[data-setup-strip] a', { hasText: 'Add an environment' }).evaluate((a) => a.className.includes('success'))
    && await page.locator('[data-setup-strip] a', { hasText: 'Log a deployment' }).count() === 1, 'the Set Up strip has the environment and deployment steps');
  await page.getByRole('button', { name: 'Add Environment' }).click();
  dlg = t.dialogOf(page);
  await choose(dlg, 'environmentTypeId', 'Staging');
  await choose(dlg, 'serverId', `${TAG}-screen`);
  await dlg.locator('input[name="url"]').fill(`https://${TAG}-screen.fleet.example`);
  await layout(page, 'Add Environment', name);
  await t.footBtn(dlg, 'Add Environment').click();
  const card = page.locator(`[data-environment="https://${TAG}-screen.fleet.example"]`);
  await card.waitFor();
  check(await card.locator('text=Never deployed.').count() === 1, 'Add Environment works: its card shows, never deployed');
  await card.getByRole('button', { name: 'Log Deployment' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('input[name="version"]').fill('v9.9.9 (abc1234)');
  check(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(await dlg.locator('input[name="deployedAt"]').inputValue()), 'Log Deployment is prefilled with now, dd/mm/yyyy hh:mm');
  await layout(page, 'Log Deployment', name);
  await t.footBtn(dlg, 'Log Deployment').click();
  await card.locator('[data-deployment="v9.9.9 (abc1234)"]', { hasText: 'last deployment' }).waitFor();
  check(await card.locator('[data-deployment="v9.9.9 (abc1234)"]', { hasText: 'Demo Administrator' }).count() === 1, 'Log Deployment works: the history shows it, by the person signed in, marked the last');
  await card.getByRole('button', { name: /Edit the environment/ }).click();
  dlg = t.dialogOf(page);
  await choose(dlg, 'lifecycle', 'Decommissioned');
  await t.footBtn(dlg, 'Save').click();
  await t.footBtn(t.dialogOf(page), 'Decommission').click();
  await card.locator('text=Decommissioned').first().waitFor();
  check(await card.getByRole('button', { name: 'Log Deployment' }).count() === 0, 'Edit decommissions it, after asking; Log Deployment is gone from it');
  await page.locator('[role="tab"]', { hasText: 'Overview' }).click();
  await page.locator('[data-where-it-runs]').waitFor();
  check(await page.locator('[data-where-it-runs] a', { hasText: 'fleet.lagoon.example' }).count() === 1, 'Where It Runs lists the environments');
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await preview(page, 'Project Sheet: Fleet Tracker', 'the project sheet');
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();
}

async function screensLook(browser, { fleet }) {
  section('Each page and its main dialog: 1440 px dark, 390 px light and dark');
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, ADMIN);
    const { page } = s;
    const row = (text) => page.locator(s.phone ? 'button:visible' : 'tbody tr', { hasText: text }).first();

    await page.goto(`${BASE}/app.html#servers`);
    await row('vps-lagos-01').waitFor();
    await layout(page, 'Servers', name);
    await t.shot(page, `servers-${viewport.width}-${theme}`);
    await page.getByRole('button', { name: 'New Server' }).click();
    await t.dialogOf(page).locator('input[name="name"]').waitFor();
    await layout(page, 'New Server', name);
    await closeDialog(page);
    await row('vps-lagos-01').click();
    await page.locator('[data-server-head]').waitFor();
    await page.locator('[data-runs] li').first().waitFor();
    await layout(page, 'a server\'s record', name);
    await t.shot(page, `server-${viewport.width}-${theme}`);

    await page.goto(`${BASE}/app.html#domains`);
    await row('khb.example').waitFor();
    await layout(page, 'Domains', name);
    await t.shot(page, `domains-${viewport.width}-${theme}`);
    await row('greenfield.example').click();
    await t.dialogOf(page).locator('a', { hasText: 'Greenfield Results' }).waitFor();
    await layout(page, 'a domain\'s dialog', name);
    await closeDialog(page);

    await page.goto(`${BASE}/app.html#projects/${fleet.id}/environments`);
    await page.locator('[data-environment="https://fleet.lagoon.example"]').waitFor();
    await layout(page, 'the Environments and Deployments tab', name);
    await t.shot(page, `environments-${viewport.width}-${theme}`);
    await page.locator('[data-environment="https://fleet.lagoon.example"]').getByRole('button', { name: 'Log Deployment' }).click();
    await t.dialogOf(page).locator('input[name="version"]').waitFor();
    await layout(page, 'Log Deployment', name);
    await closeDialog(page);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }

  section('What a member and a Developer off the project see');
  const m = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(m.page, MEMBER);
  await m.page.goto(`${BASE}/app.html#projects/${fleet.id}/environments`);
  await m.page.locator('[data-environment="https://fleet.lagoon.example"]').waitFor();
  check(await m.page.locator('[data-environment="https://fleet.lagoon.example"]').getByRole('button', { name: 'Log Deployment' }).count() === 1
    && await m.page.getByRole('button', { name: 'Add Environment' }).count() === 0, 'a member sees Log Deployment, not Add Environment');
  check(m.errors.length === 0, 'no browser errors for the member', m.errors.join(' | '));
  await m.context.close();

  const o = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(o.page, OTHER);
  await o.page.goto(`${BASE}/app.html#projects/${fleet.id}/environments`);
  await o.page.locator('[data-environment="https://fleet.lagoon.example"]').waitFor();
  check(await o.page.getByRole('button', { name: 'Log Deployment' }).count() === 0 && await o.page.getByRole('button', { name: 'Add Environment' }).count() === 0, 'a Developer off the project sees the environments, with no Log Deployment or Add Environment');
  await o.page.goto(`${BASE}/app.html#servers`);
  await o.page.locator('tbody tr').first().waitFor();
  await o.page.goto(`${BASE}/app.html#domains`);
  await o.page.locator('tbody tr').first().waitFor();
  check(await o.page.getByRole('button', { name: 'New Domain' }).count() === 0, 'Servers and Domains open, without New Server or New Domain');
  check(o.errors.length === 0, 'no browser errors for the Developer', o.errors.join(' | '));
  await o.context.close();
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  const ctxs = [];
  try {
    const pages = {};
    for (const [key, who] of [['admin', ADMIN], ['lead', LEAD], ['member', MEMBER], ['other', OTHER]]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 409, 422]);
      check(await t.signIn(s.page, who) === 'app', `${who.username} signs in`);
      await s.page.goto(`${BASE}/app.html#dashboard`);
      pages[key] = s.page;
      ctxs.push(s);
    }
    const made = await apiChecks(pages, db);
    await screensActions(browser, made);
    await screensLook(browser, made);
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
