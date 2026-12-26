#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of clients and projects (WP3).
 *
 * Through the API: the membership rules (a member edits, a non-member is refused, a lead manages members, a member does
 * not, a Developer cannot delete, the last lead is kept); completion and reopening (completed_at set and cleared, Works
 * Done gains and loses the project, a member may not reopen, the activity keeps the first completion); the prefix rules
 * (the pattern, unique, fixed once a task exists); New Legacy Project (only a name, left out of the lists and Works
 * Done, shown by the Status filter); links (never to itself, seen from both sides); repos (one primary); the stack;
 * clients (unique name, contacts, never deleted with projects); the logo (upload, replace, remove; SVG, text named .png
 * and over 2 MB refused; 256 px, no metadata, transparency kept; 401 without a session; never served as a file; a
 * member who is not a lead refused, a lead and an administrator allowed; LOGO_SET and LOGO_REMOVE in the trail and
 * "changed the logo" on the Activity tab); both printouts (PDFs with pages, their rows and the footer); the audit rows
 * and the Activity tab (no sign-in or role rows).
 * On screen at 1440 px light, every action once: New Project (landing on Members with Set Up This Project), Add Member,
 * Add Repo, Edit Stack, Add Link, Edit (to Completed), Reopen, Print, New Legacy Stub, New Client and Add Contact, Works
 * Done's Print. At 1440 dark and 390 light and dark: each page and its main dialog. No sideways scroll, the layout rules
 * hold and no browser errors anywhere.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/projects-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It makes its own clients
 * and projects (names starting "WT<n>", prefixes from the run's time) and leaves them: they are demo rows. It prints its
 * time and fails over 5 minutes, or on any browser error.
 */
const path = require('path');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ADMIN = { username: 'admin', password: 'Admin123' };
const LEAD = { username: 'lead1', password: 'Lead1234' };
const MEMBER = { username: 'dev1', password: 'Dev12345' };
const OTHER = { username: 'dev2', password: 'Dev23456' };
const TAG = `WT${String(Date.now()).slice(-5)}`;
// prefixes unique to this run: the run's digits as letters (0 -> A ... 9 -> J)
const LETTERS = String(Date.now()).slice(-4).split('').map((d) => String.fromCharCode(65 + Number(d))).join('');
const PFX = (c) => `${c}${LETTERS}`.slice(0, 6);

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

/** Sends bytes from the page (a logo), with the session and the CSRF header. */
const putBytes = (page, url, bytes, { method = 'PUT', csrf = true, credentials = 'same-origin' } = {}) => page.evaluate(async ({ url, b64, method, csrf, credentials }) => {
  const bin = atob(b64);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) buf[i] = bin.charCodeAt(i);
  const headers = { 'Content-Type': 'application/octet-stream' };
  if (csrf) headers['X-Requested-With'] = 'ois';
  const res = await fetch(url, { method, credentials, headers, body: buf });
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  return { status: res.status, body };
}, { url, b64: Buffer.from(bytes).toString('base64'), method, csrf, credentials });

/** GET from the page: status, type, the headers that matter, and the bytes. */
async function fetchRaw(page, url, credentials = 'same-origin') {
  const r = await page.evaluate(async ({ u, credentials }) => {
    const res = await fetch(u, { credentials });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get('content-type') || '', cache: res.headers.get('cache-control') || '', nosniff: res.headers.get('x-content-type-options') || '', b64: btoa(bin) };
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

/** PNG chunk names (to see that no metadata chunk is kept). */
function pngChunks(buf) {
  const out = [];
  let i = 8;
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    out.push(buf.toString('latin1', i + 4, i + 8));
    i += 12 + len;
  }
  return out;
}

/** Test pictures: a transparent PNG with a square in the middle, with a text chunk (metadata) added. */
async function pictures() {
  const { Jimp } = await import('jimp');
  const img = new Jimp({ width: 320, height: 200, color: 0x00000000 });
  for (let x = 110; x < 210; x += 1) for (let y = 50; y < 150; y += 1) img.setPixelColor(0x3366ccff, x, y);
  let png = await img.getBuffer('image/png');
  // a tEXt chunk after IHDR: metadata the server must strip
  const zlib = require('zlib');
  const data = Buffer.from('Comment\0secret-location-51.5N', 'latin1');
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write('tEXt', 4, 'latin1');
  data.copy(chunk, 8);
  chunk.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from('tEXt', 'latin1'), data])) >>> 0, 8 + data.length);
  png = Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
  const jpeg = await new Jimp({ width: 300, height: 300, color: 0xcc3333ff }).getBuffer('image/jpeg');
  return { png, jpeg, Jimp };
}

// ---------------------------------------------------------------------------------------------------- the API
async function apiChecks(pages, db) {
  const { admin, lead, member, other } = pages;
  const lookups = (await t.api(admin, 'GET', '/api/lookups')).body.data;
  const st = (code) => lookups.projectStatuses.find((s) => s.code === code);
  const type = lookups.projectTypes[0];
  const eng = lookups.engagementTypes[0];
  const people = (await t.api(admin, 'GET', '/api/projects/meta')).body.data.people;
  const idOf = (u) => people.find((p) => p.username === u).id;
  const ids = { admin: idOf('admin'), lead: idOf('lead1'), member: idOf('dev1'), other: idOf('dev2') };

  section('Clients');
  const client = await t.api(admin, 'POST', '/api/projects/clients', { name: `${TAG} Client`, notes: 'Made by the walkthrough.' });
  check(client.status === 201 && client.body.data.name === `${TAG} Client`, 'an administrator adds a client');
  const clientId = client.body.data.id;
  const dupClient = await t.api(admin, 'POST', '/api/projects/clients', { name: `${TAG} Client` });
  check(dupClient.status === 409 && dupClient.body.error.code === 'DUPLICATE_CLIENT', 'a second client with the same name is refused (409)');
  const contact = await t.api(admin, 'POST', `/api/projects/clients/${clientId}/contacts`, { name: 'Ada Example', role: 'IT Lead', email: 'ada@client.example', phone: '+234 800 000 0000' });
  check(contact.status === 201 && contact.body.data.contacts.length === 1 && contact.body.data.mainContact.name === 'Ada Example', 'a contact is added and is the main contact');
  const badMail = await t.api(admin, 'POST', `/api/projects/clients/${clientId}/contacts`, { name: 'X', email: 'not-an-address' });
  check(badMail.status === 422 && badMail.body.error.fields.email, 'a contact\'s e-mail is checked');
  check((await t.api(member, 'POST', '/api/projects/clients', { name: `${TAG} Not Allowed` })).status === 403, 'a Developer may not add a client (403)');
  const clientList = await t.api(member, 'GET', `/api/projects/clients?q=${TAG}`);
  check(clientList.status === 200 && clientList.body.data.length === 1 && clientList.body.meta.pageSize === 10, 'a Developer sees the clients, 10 a page');

  section('New Project, and the prefix rules');
  const base = { clientId, projectTypeId: type.id, engagementTypeId: eng.id, statusId: st('IN_PROGRESS').id, leadId: ids.lead };
  const bad = await t.api(admin, 'POST', '/api/projects', { ...base, name: `${TAG} Bad`, taskPrefix: 'ab1' });
  check(bad.status === 422 && /capital/.test(bad.body.error.fields.taskPrefix), 'a prefix that is not 2 to 6 capitals is refused (422)');
  const missing = await t.api(admin, 'POST', '/api/projects', { name: `${TAG} Missing`, statusId: st('PLANNED').id });
  check(missing.status === 422 && ['clientId', 'taskPrefix', 'projectTypeId', 'engagementTypeId'].every((f) => missing.body.error.fields[f]), 'client, prefix, type and engagement are required');
  const made = await t.api(member, 'POST', '/api/projects', { ...base, name: `${TAG} Alpha`, taskPrefix: PFX('A'), startDate: '2026-01-05', description: 'The walkthrough\'s project.' });
  check(made.status === 201 && made.body.data.taskPrefix === PFX('A'), `a Developer adds a project, ${PFX('A')}`);
  const alpha = made.body.data;
  check(alpha.members.length === 1 && alpha.members[0].username === 'lead1' && alpha.members[0].role === 'lead' && alpha.leads[0].photoUrl === null, 'its lead is lead1, a person as { id, fullName, photoUrl }');
  check(alpha.me.canEdit === false && alpha.me.role === null, 'the Developer who made it is not on it: they may not edit it');
  const dup = await t.api(admin, 'POST', '/api/projects', { ...base, name: `${TAG} Dup`, taskPrefix: PFX('A') });
  check(dup.status === 409 && dup.body.error.code === 'DUPLICATE_TASK_PREFIX', 'the same prefix again is refused (409 DUPLICATE_TASK_PREFIX)');

  section('Membership rules');
  const edit = (who, patch = {}) => t.api(who, 'PUT', `/api/projects/${alpha.id}`, {
    name: `${TAG} Alpha`, clientId, taskPrefix: PFX('A'), projectTypeId: type.id, engagementTypeId: eng.id, statusId: st('IN_PROGRESS').id,
    startDate: '2026-01-05', description: 'The walkthrough\'s project.', ...patch,
  });
  check((await edit(other)).status === 403, 'a non-member cannot edit the project (403)');
  check((await t.api(member, 'POST', `/api/projects/${alpha.id}/members`, { userId: ids.member })).status === 403, 'a non-member cannot add themselves (403)');
  const addM = await t.api(lead, 'POST', `/api/projects/${alpha.id}/members`, { userId: ids.member, role: 'member' });
  check(addM.status === 201 && addM.body.data.members.some((m) => m.username === 'dev1' && m.role === 'member'), 'the lead adds dev1 as a member');
  const memberEdit = await edit(member, { description: 'Edited by a member.' });
  check(memberEdit.status === 200 && memberEdit.body.data.description === 'Edited by a member.', 'a member edits the project');
  check((await t.api(member, 'POST', `/api/projects/${alpha.id}/members`, { userId: ids.other })).status === 403, 'a member cannot manage members (403)');
  const addO = await t.api(lead, 'POST', `/api/projects/${alpha.id}/members`, { userId: ids.other });
  check(addO.status === 201, 'the lead adds dev2');
  check((await t.api(lead, 'POST', `/api/projects/${alpha.id}/members`, { userId: ids.other })).status === 409, 'someone already on the project is refused (409)');
  const remO = await t.api(lead, 'DELETE', `/api/projects/${alpha.id}/members/${ids.other}`);
  check(remO.status === 200 && !remO.body.data.project.members.some((m) => m.username === 'dev2'), 'the lead removes dev2');
  const last = await t.api(admin, 'DELETE', `/api/projects/${alpha.id}/members/${ids.lead}`);
  check(last.status === 409 && last.body.error.code === 'LAST_LEAD', 'the last lead of a project at work is kept (409 LAST_LEAD)');
  const demote = await t.api(admin, 'PUT', `/api/projects/${alpha.id}/members/${ids.lead}`, { role: 'member' });
  check(demote.status === 409 && demote.body.error.code === 'LAST_LEAD', 'nor made a member');
  const second = await t.api(lead, 'PUT', `/api/projects/${alpha.id}/members/${ids.member}`, { role: 'lead' });
  check(second.status === 200 && second.body.data.leads.length === 2, 'the lead makes dev1 a second lead (a project may have more than one)');
  const back = await t.api(lead, 'PUT', `/api/projects/${alpha.id}/members/${ids.member}`, { role: 'member' });
  check(back.status === 200 && back.body.data.leads.length === 1, 'and a member again');
  check((await t.api(member, 'DELETE', `/api/projects/${alpha.id}`)).status === 403, 'a Developer cannot delete a project (403)');

  section('Repos and the stack');
  const provider = (name) => lookups.repoProviders.find((x) => x.name === name).id;
  const r1 = await t.api(member, 'POST', `/api/projects/${alpha.id}/repos`, { url: 'https://github.com/example/alpha', label: 'Web app', providerId: provider('GitHub'), defaultBranch: 'main' });
  check(r1.status === 201 && r1.body.data.repos[0].isPrimary, 'a member adds a repo; the first is the primary one');
  const r2 = await t.api(member, 'POST', `/api/projects/${alpha.id}/repos`, { url: 'https://github.com/example/alpha-api', label: 'API', providerId: provider('GitHub'), isPrimary: true });
  check(r2.status === 201 && r2.body.data.repos.filter((r) => r.isPrimary).length === 1 && r2.body.data.repos.find((r) => r.isPrimary).label === 'API', 'a new primary repo leaves only one primary');
  const rBad = await t.api(member, 'POST', `/api/projects/${alpha.id}/repos`, { url: 'ftp://x', label: 'x', providerId: 999999 });
  check(rBad.status === 422 && rBad.body.error.fields.url && rBad.body.error.fields.providerId, 'a repo\'s URL and provider are checked');
  check((await t.api(other, 'POST', `/api/projects/${alpha.id}/repos`, { url: 'https://x.example/r', label: 'x', providerId: provider('Other') })).status === 403, 'a non-member cannot add a repo (403)');
  const node = lookups.techStack.find((x) => x.code === 'NODE');
  const mysqlRow = lookups.techStack.find((x) => x.code === 'MYSQL');
  const stack = await t.api(member, 'PUT', `/api/projects/${alpha.id}/stack`, { techIds: [node.id, mysqlRow.id] });
  check(stack.status === 200 && stack.body.data.stack.length === 2, 'a member sets the stack (Node.js, MySQL)');

  section('Legacy stubs and links');
  const stub = await t.api(member, 'POST', '/api/projects/legacy', { name: `${TAG} Old System` });
  check(stub.status === 201 && stub.body.data.status.category === 'legacy' && stub.body.data.client === null && stub.body.data.taskPrefix === null, 'New Legacy Project needs only a name: it takes the Legacy status');
  const stubId = stub.body.data.id;
  const listed = await t.api(admin, 'GET', `/api/projects?q=${TAG}`);
  check(listed.status === 200 && !listed.body.data.some((p) => p.id === stubId) && listed.body.data.some((p) => p.id === alpha.id), 'the Projects list leaves Legacy out');
  const legacyOnly = await t.api(admin, 'GET', `/api/projects?q=${TAG}&statusId=${st('LEGACY').id}`);
  check(legacyOnly.body.data.length === 1 && legacyOnly.body.data[0].id === stubId, 'the Status filter\'s Legacy shows it');
  const self = await t.api(lead, 'POST', `/api/projects/${alpha.id}/links`, { type: 'replaces', otherId: alpha.id });
  check(self.status === 422 && /itself/.test(self.body.error.fields.otherId), 'a project cannot link to itself (422)');
  check((await t.api(member, 'POST', `/api/projects/${alpha.id}/links`, { type: 'replaces', otherId: stubId })).status === 403, 'a member cannot add a link (403)');
  const link = await t.api(lead, 'POST', `/api/projects/${alpha.id}/links`, { type: 'replaces', otherId: stubId, notes: 'The new system.' });
  check(link.status === 201 && link.body.data.links.some((l) => l.label === 'Replaces' && l.project.id === stubId), 'the lead links it: Replaces the stub');
  const fromStub = await t.api(admin, 'GET', `/api/projects/${stubId}`);
  check(fromStub.body.data.links.some((l) => l.label === 'Replaced by' && l.project.id === alpha.id), 'the stub shows it from its side: Replaced by');
  check((await t.api(lead, 'POST', `/api/projects/${alpha.id}/links`, { type: 'replaces', otherId: stubId })).status === 409, 'the same link twice is refused (409)');

  section('Completion and reopening');
  const done = await edit(member, { statusId: st('COMPLETED').id });
  const firstDone = done.body.data && done.body.data.completedOn;
  check(done.status === 200 && /^\d{4}-\d{2}-\d{2}$/.test(firstDone || ''), `entering Completed sets the completion date (${firstDone})`);
  const wd = await t.api(member, 'GET', `/api/projects/works-done?q=${TAG}`);
  check(wd.body.data.some((p) => p.id === alpha.id) && wd.body.meta.pageSize === 10, 'it is in Works Done (10 a page)');
  check(!wd.body.data.some((p) => p.id === stubId), 'Works Done leaves the Legacy stub out');
  check((await t.api(member, 'POST', `/api/projects/${alpha.id}/reopen`)).status === 403, 'a member cannot reopen it (403): a lead or an administrator does');
  check((await edit(member, { statusId: st('IN_PROGRESS').id })).status === 403, 'nor take it out of Completed by Edit (403)');
  const reopened = await t.api(lead, 'POST', `/api/projects/${alpha.id}/reopen`);
  check(reopened.status === 200 && reopened.body.data.completedOn === null && reopened.body.data.status.category === 'active', 'the lead reopens it: In Progress, the date cleared');
  const wd2 = await t.api(member, 'GET', `/api/projects/works-done?q=${TAG}`);
  check(!wd2.body.data.some((p) => p.id === alpha.id), 'it leaves Works Done');
  const [[firstRow]] = await db.query(
    "SELECT changes FROM audit_trail WHERE table_name = 'projects' AND record_id = ? AND JSON_SEARCH(changes, 'one', 'completed_on') IS NOT NULL ORDER BY id LIMIT 1",
    [String(alpha.id)]
  );
  const firstChanges = firstRow && (typeof firstRow.changes === 'string' ? JSON.parse(firstRow.changes) : firstRow.changes);
  check(firstChanges && firstChanges.some((c) => c.field === 'completed_on' && c.to === firstDone), 'the audit trail keeps the first completion date');
  await edit(admin, { statusId: st('COMPLETED').id });

  section('The prefix is fixed once a task exists');
  await db.query('UPDATE projects SET task_counter = 1 WHERE id = ?', [alpha.id]);
  const locked = await edit(admin, { statusId: st('COMPLETED').id, taskPrefix: PFX('Z') });
  check(locked.status === 409 && locked.body.error.code === 'PREFIX_LOCKED', 'changing it is refused (409 PREFIX_LOCKED)');
  const lockedGet = await t.api(admin, 'GET', `/api/projects/${alpha.id}`);
  check(lockedGet.body.data.prefixLocked === true, 'the record says so (prefixLocked)');
  await db.query('UPDATE projects SET task_counter = 0 WHERE id = ?', [alpha.id]);

  section('The logo');
  const { png, jpeg, Jimp } = await pictures();
  const logoUrl = `/api/projects/${alpha.id}/logo`;
  check((await putBytes(member, logoUrl, png)).body?.error?.code === 'LOGO_FORBIDDEN', 'a member who is not a lead is refused (403 LOGO_FORBIDDEN)');
  const set = await putBytes(lead, logoUrl, png);
  check(set.status === 200 && /^\/api\/projects\/\d+\/logo\?v=\d+$/.test(set.body.data.project.logoUrl), 'the lead uploads a PNG: the logoUrl carries its version');
  const got = await fetchRaw(member, set.body.data.project.logoUrl);
  check(got.status === 200 && got.type === 'image/png' && /private/.test(got.cache) && got.nosniff === 'nosniff', 'a signed-in person gets it: image/png, private, nosniff');
  const img = await Jimp.fromBuffer(got.bytes);
  check(img.width === 256 && img.height === 256, 'it is 256 x 256');
  check(((img.getPixelColor(2, 2) >>> 0) & 0xff) === 0, 'its transparent corner is still transparent (never flattened)');
  check(!pngChunks(got.bytes).some((c) => ['tEXt', 'iTXt', 'zTXt', 'eXIf', 'iCCP'].includes(c)) && !got.bytes.includes(Buffer.from('secret-location')), 'no metadata is kept');
  const files = (await import('fs')).readdirSync(path.join(__dirname, '..', '..', 'storage', 'logos'));
  const stored = files.find((f) => /^[0-9a-f]{32}\.png$/.test(f));
  check(!!stored, 'it is stored in storage/logos under a random name');
  const asFile = await fetchRaw(member, `/logos/${stored}`);
  const asStorage = await fetchRaw(member, `/storage/logos/${stored}`);
  check(asFile.type.indexOf('image') === -1 && asStorage.type.indexOf('image') === -1, 'it is never served as a file (/logos/..., /storage/logos/...)');
  const anon = await fetchRaw(member, `${set.body.data.project.logoUrl}&nocache=1`, 'omit');
  check(anon.status === 401, 'without a session: 401');
  const replaced = await putBytes(admin, logoUrl, jpeg);
  check(replaced.status === 200 && replaced.body.data.project.logoUrl !== set.body.data.project.logoUrl, 'an administrator replaces it (a JPEG): a new version');
  const svg = await putBytes(admin, logoUrl, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>'));
  check(svg.status === 422 && svg.body.error.code === 'LOGO_TYPE', 'an SVG is refused (422 LOGO_TYPE)');
  const fake = await putBytes(admin, logoUrl, Buffer.from('This is text in a file named logo.png'));
  check(fake.status === 422 && fake.body.error.code === 'LOGO_TYPE', 'text named .png is refused (422 LOGO_TYPE)');
  const big = Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)]);
  const tooBig = await putBytes(admin, logoUrl, big);
  check(tooBig.status === 413 && tooBig.body.error.code === 'LOGO_TOO_LARGE', 'over 2 MB is refused (413 LOGO_TOO_LARGE)');
  const removed = await putBytes(lead, logoUrl, Buffer.alloc(0), { method: 'DELETE' });
  check(removed.status === 200 && removed.body.data.project.logoUrl === null, 'the lead removes it');
  check((await fetchRaw(member, logoUrl)).status === 404, 'then there is none (404)');
  await putBytes(lead, logoUrl, png);
  const [logoRows] = await db.query("SELECT action, changes FROM audit_trail WHERE table_name = 'projects' AND record_id = ? AND action IN ('LOGO_SET', 'LOGO_REMOVE')", [String(alpha.id)]);
  check(logoRows.filter((r) => r.action === 'LOGO_SET').length === 3 && logoRows.filter((r) => r.action === 'LOGO_REMOVE').length === 1, 'LOGO_SET and LOGO_REMOVE are in the trail');
  check(!logoRows.some((r) => /png|[0-9a-f]{32}/.test(JSON.stringify(r.changes))), 'never the image or its file name');
  const listWithLogo = await t.api(admin, 'GET', `/api/projects?q=${TAG}`);
  check(listWithLogo.body.data.find((p) => p.id === alpha.id).logoUrl, 'the list carries the logo (projectDto)');

  section('The Activity tab and the audit trail');
  const act = await t.api(member, 'GET', `/api/projects/${alpha.id}/activity`);
  const texts = act.body.data.map((a) => a.text);
  check(act.status === 200 && act.body.meta.pageSize === 10 && act.body.meta.total > 10, `the project's changes, 10 a page (${act.body.meta.total} in all)`);
  const all = [];
  for (let page = 1; page <= act.body.meta.totalPages; page += 1) all.push(...(await t.api(member, 'GET', `/api/projects/${alpha.id}/activity?page=${page}`)).body.data.map((a) => a.text));
  check(all.includes('changed the logo') && all.includes('removed the logo'), 'it says "changed the logo" and "removed the logo"');
  check(all.includes('created the project') && all.some((x) => /^added Demo Developer One as a member$/.test(x)) && all.some((x) => /removed Demo Developer Two/.test(x)), 'it says who was added and removed, in plain words');
  check(all.some((x) => /^linked it: Replaces /.test(x)) && all.some((x) => /changed the status from Completed to In Progress/.test(x)) && all.some((x) => /marked it completed on/.test(x)), 'links, reopening and completion are there');
  check(!texts.some((x) => /sign|role was|password/i.test(x)), 'no sign-in or role rows');
  check(act.body.data[0].performedBy && 'photoUrl' in act.body.data[0].performedBy, 'each row names its person { id, fullName, photoUrl }');
  const [[countRow]] = await db.query("SELECT COUNT(*) AS n FROM audit_trail WHERE table_name IN ('projects','project_members','project_repos','project_stack','project_links','clients','client_contacts')");
  check(Number(countRow.n) >= 20, `the writes are audited (${countRow.n} rows)`);

  section('The printouts');
  const sheet = await fetchRaw(member, `/api/projects/${alpha.id}/print`);
  check(sheet.status === 200 && sheet.type.startsWith('application/pdf') && sheet.bytes.subarray(0, 5).toString() === '%PDF-', 'the project sheet answers a PDF');
  const sheetText = await readPdf(sheet.bytes);
  check(sheetText.pages >= 1 && sheetText.text.includes(`Project Sheet: ${TAG} Alpha`) && sheetText.text.includes('Demo Lead') && sheetText.text.includes('github.com/example/alpha'), `it holds the project, its members and repos (${sheetText.pages} page)`);
  check(sheetText.text.includes('Generated by: Demo Developer One') && sheetText.text.includes('Secrets are never printed'), 'the footer names who printed it; no secret');
  const report = await fetchRaw(member, `/api/projects/works-done/print?q=${TAG}`);
  const reportText = await readPdf(report.bytes);
  check(report.status === 200 && reportText.pages >= 1 && reportText.text.includes('Works Done') && reportText.text.includes(`${TAG} Alpha`) && !reportText.text.includes(`${TAG} Old System`), 'the works done report holds the filtered rows, not the stub');
  check(/Search: WT/.test(reportText.text), 'with the filters it used');
  const anonPdf = await fetchRaw(member, `/api/projects/${alpha.id}/print`, 'omit');
  check(anonPdf.status === 401, 'a printout needs a session (401)');

  section('Clients with projects, and delete');
  const delClient = await t.api(admin, 'DELETE', `/api/projects/clients/${clientId}`);
  check(delClient.status === 409 && delClient.body.error.code === 'CLIENT_HAS_PROJECTS', 'a client with projects is never deleted (409)');
  const billed = (await t.api(admin, 'POST', '/api/projects/clients', { name: `${TAG} Rate Only` })).body.data.id;
  await db.query("INSERT INTO billing_rates (client_id, hourly_rate, valid_from) VALUES (?, 1000, '2026-01-01')", [billed]);
  const delBilled = await t.api(admin, 'DELETE', `/api/projects/clients/${billed}`);
  check(delBilled.status === 409 && delBilled.body.error.code === 'CLIENT_HAS_BILLING' && /rates or invoices/.test(delBilled.body.error.message), 'nor one with a rate, and the message says why (409)');
  const spare = await t.api(admin, 'POST', '/api/projects', { ...base, name: `${TAG} Spare`, taskPrefix: PFX('S') });
  const del = await t.api(admin, 'DELETE', `/api/projects/${spare.body.data.id}`);
  check(del.status === 200 && (await t.api(admin, 'GET', `/api/projects/${spare.body.data.id}`)).status === 404, 'an administrator deletes a project (soft): it is gone from the lists');
  const [[softRow]] = await db.query('SELECT deleted_at FROM projects WHERE id = ?', [spare.body.data.id]);
  check(softRow && softRow.deleted_at, 'the row stays, marked deleted');
  return { alpha, clientId };
}

// ---------------------------------------------------------------------------------------------------- the screens
/** Picks an option in one of the form's dropdowns (choices.js) by its label. */
async function choose(scope, name, label) {
  const fieldBox = scope.locator('[data-field]').filter({ has: scope.page().locator(`[name="${name}"]`) }).first();
  await fieldBox.locator('.custom-dropdown-search').click();
  await fieldBox.locator('.custom-dropdown-search').fill(label);
  // the open list is moved to the page's top layer: pick from the visible one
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

async function screensActions(browser) {
  section('On screen at 1440 px, light: every action once');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, ADMIN);
  const { page } = s;
  const name = '1440 px, light';

  // New Client and Add Contact
  await page.goto(`${BASE}/app.html#clients`);
  await page.locator('tbody tr', { hasText: 'Lagoon Logistics Ltd' }).waitFor();
  await page.getByRole('button', { name: 'New Client' }).click();
  let dlg = t.dialogOf(page);
  await dlg.locator('input[name="name"]').fill(`${TAG} Screen Client`);
  await t.footBtn(dlg, 'Add Client').click();
  await dlg.waitFor({ state: 'detached' });
  await page.fill('input[name="q"]', `${TAG} Screen`);
  await page.locator('tbody tr', { hasText: `${TAG} Screen Client` }).click();
  dlg = t.dialogOf(page);
  await dlg.getByRole('button', { name: 'Add Contact' }).click();
  const cd = t.dialogOf(page);
  await cd.locator('input[name="name"]').fill('Bola Example');
  await cd.locator('input[name="role"]').fill('Director');
  await t.footBtn(cd, 'Add Contact').click();
  await dlg.locator('[data-contact="Bola Example"]').waitFor();
  check(true, 'New Client and Add Contact work: the contact\'s card shows');
  await layout(page, 'the client\'s dialog', name);
  await t.footBtn(dlg, 'Close').click();

  // New Project, landing on Members with Set Up This Project
  await page.goto(`${BASE}/app.html#projects`);
  await page.locator('tbody tr', { hasText: 'Fleet Tracker' }).waitFor();
  await page.getByRole('button', { name: 'New Project' }).first().click();
  dlg = t.dialogOf(page);
  await dlg.locator('input[name="name"]').fill(`${TAG} Screen Project`);
  await choose(dlg, 'clientId', `${TAG} Screen Client`);
  await dlg.locator('input[name="taskPrefix"]').fill(PFX('Q').toLowerCase());
  await choose(dlg, 'projectTypeId', 'Website');
  await choose(dlg, 'engagementTypeId', 'New');
  await choose(dlg, 'leadId', 'Demo Administrator');
  check(await dlg.locator('[data-logo-field]').isVisible(), 'the Logo field shows to an administrator (not in the demo)');
  await dlg.locator('input[name="startDate"]').fill('05/01/2026');
  await t.shot(page, 'project-new-1440-light');
  await layout(page, 'New Project', name);
  await t.footBtn(dlg, 'Add Project').click();
  await page.waitForURL(/#projects\/\d+\/members\?new=1/);
  await page.locator('[data-setup-strip]').waitFor();
  check(await page.locator('h1', { hasText: `${TAG} Screen Project` }).count() === 1, 'it lands on the new project\'s Members tab, with Set Up This Project');

  // Add Member
  await page.getByRole('button', { name: 'Add Member' }).click();
  dlg = t.dialogOf(page);
  await choose(dlg, 'userId', 'Demo Developer One');
  await t.footBtn(dlg, 'Add Member').click();
  await page.locator('[data-member="dev1"]').waitFor();
  check(await page.locator('[data-setup-strip] a', { hasText: 'Add members' }).evaluate((a) => a.className.includes('success')), 'Add Member works, and the strip ticks it');

  // Add Repo
  await page.locator('[role="tab"]', { hasText: 'Repos' }).click();
  await page.getByRole('button', { name: 'Add Repo' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('input[name="url"]').fill('https://github.com/example/screen');
  await dlg.locator('input[name="label"]').fill('Site');
  await choose(dlg, 'providerId', 'GitHub');
  await t.footBtn(dlg, 'Add Repo').click();
  await page.locator('[data-repo="Site"]').waitFor();
  check(await page.locator('[data-repo="Site"]', { hasText: 'Primary' }).count() === 1, 'Add Repo works: the first repo is the primary one');

  // Edit Stack
  await page.locator('[role="tab"]', { hasText: 'Stack' }).click();
  await page.getByRole('button', { name: 'Edit Stack' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('[data-tech="NODE"]').click();
  await dlg.locator('[data-tech="MYSQL"]').click();
  await t.footBtn(dlg, 'Save').click();
  await dlg.waitFor({ state: 'detached' });
  await page.locator('[data-project-tab]', { hasText: 'Node.js' }).waitFor();
  check(true, 'Edit Stack works: Node.js and MySQL show');

  // Add Link
  await page.locator('[role="tab"]', { hasText: 'Links' }).click();
  await page.getByRole('button', { name: 'Add Link' }).click();
  dlg = t.dialogOf(page);
  await choose(dlg, 'otherId', 'Fleet Tracker');
  await t.footBtn(dlg, 'Add Link').click();
  await page.locator('[data-link="Fleet Tracker"]').waitFor();
  check(await page.locator('[data-link="Fleet Tracker"]', { hasText: 'Extends' }).count() === 1, 'Add Link works: Extends Fleet Tracker');

  // Edit to Completed, then Reopen
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  dlg = t.dialogOf(page);
  await choose(dlg, 'statusId', 'Completed');
  await t.footBtn(dlg, 'Save').click();
  await dlg.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Reopen' }).waitFor();
  check(await page.locator('[data-project-head]', { hasText: 'Completed' }).count() === 1, 'Edit works: the project is Completed, and Reopen shows');
  await page.getByRole('button', { name: 'Reopen' }).click();
  dlg = t.dialogOf(page);
  check(/leaves Works Done/.test(await dlg.textContent()), 'Reopen asks first: it leaves Works Done');
  await t.footBtn(dlg, 'Reopen').click();
  await page.locator('[data-project-head]', { hasText: 'In Progress' }).waitFor();
  check(true, 'Reopen works: In Progress again');

  // Activity
  await page.locator('[role="tab"]', { hasText: 'Activity' }).click();
  await page.locator('[data-activity] li', { hasText: 'created the project' }).waitFor();
  check(await page.locator('[data-activity] li', { hasText: 'added Demo Developer One as a member' }).count() === 1, 'the Activity tab shows the changes in plain words');

  // Print
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  dlg = t.dialogOf(page);
  await page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
  check(await dlg.locator('h2').textContent() === `Project Sheet: ${TAG} Screen Project` && (await dlg.locator('[data-pdf-page]').count() >= 1 || await dlg.locator('[data-pdf-viewer]').count() === 1), 'Print opens the project sheet in the app\'s preview, with its pages');
  await t.footBtn(dlg, 'Close').click();

  // New Legacy Stub
  await page.goto(`${BASE}/app.html#projects`);
  await page.locator('tbody tr', { hasText: 'Fleet Tracker' }).waitFor();
  await page.getByRole('button', { name: 'New Legacy Stub' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('input[name="name"]').fill(`${TAG} Screen Stub`);
  await t.footBtn(dlg, 'Add Legacy Stub').click();
  await page.locator('[data-project-head]', { hasText: 'Legacy stub' }).waitFor();
  check(await page.locator('[role="note"]', { hasText: 'A legacy stub' }).count() === 1, 'New Legacy Stub works: its note shows');

  // Works Done Print
  await page.goto(`${BASE}/app.html#works-done`);
  await page.locator('tbody tr', { hasText: 'Health Board Website' }).waitFor();
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  dlg = t.dialogOf(page);
  await page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
  check(await dlg.locator('h2').textContent() === 'Works Done Report', 'Works Done\'s Print opens the report in the preview');
  await t.footBtn(dlg, 'Close').click();
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();
}

async function screensLook(browser, alphaId) {
  section('Each page and its main dialog: 1440 px dark, 390 px light and dark');
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark'], [DESKTOP, 'light']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, LEAD);
    const { page } = s;
    const row = (text) => page.locator(s.phone ? 'button:visible' : 'tbody tr', { hasText: text }).first();

    await page.goto(`${BASE}/app.html#projects`);
    await row('Fleet Tracker').waitFor();
    await layout(page, 'Projects', name);
    if (s.phone) check(await page.locator('#fab').isVisible(), `the floating New Project button at ${name}`);
    await page.getByRole('button', { name: 'New Project' }).first().click();
    await t.dialogOf(page).locator('input[name="name"]').waitFor();
    await layout(page, 'New Project', name);
    await t.shot(page, `projects-new-${viewport.width}-${theme}`);
    await closeDialog(page);

    await page.goto(`${BASE}/app.html#projects/${alphaId}`);
    await page.locator('[data-project-head]').waitFor();
    check(await page.locator('[data-project-head] [data-avatar="logo"] img').count() === 1 || s.phone, `the project's logo is its avatar in the head at ${name}`);
    await layout(page, 'the project\'s record', name);
    await t.shot(page, `project-record-${viewport.width}-${theme}`);
    for (const tab of ['Members', 'Repos', 'Stack', 'Links', 'Activity']) {
      await page.locator('[role="tab"]', { hasText: tab }).click();
      await page.waitForTimeout(150);
      await layout(page, `the ${tab} tab`, name);
    }
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await t.dialogOf(page).locator('input[name="name"]').waitFor();
    check(await t.dialogOf(page).locator('[data-logo-field]').isVisible(), `the lead sees the Logo field in Edit at ${name}`);
    await layout(page, 'Edit Project', name);
    await closeDialog(page);

    await page.goto(`${BASE}/app.html#clients`);
    await row('Lagoon Logistics Ltd').waitFor();
    await layout(page, 'Clients', name);
    await row('Lagoon Logistics Ltd').click();
    await t.dialogOf(page).locator('[data-contact]').first().waitFor();
    await layout(page, 'a client\'s dialog', name);
    await t.shot(page, `client-${viewport.width}-${theme}`);
    await closeDialog(page);

    await page.goto(`${BASE}/app.html#works-done`);
    await row('Health Board Website').waitFor();
    await layout(page, 'Works Done', name);
    await t.shot(page, `works-done-${viewport.width}-${theme}`);

    if (viewport === DESKTOP && theme === 'light') {
      // a lead sees the logo on the list too
      await page.goto(`${BASE}/app.html#projects?q=${TAG}`);
      await page.fill('input[name="q"]', TAG);
      await page.locator('tbody tr', { hasText: `${TAG} Alpha` }).locator('[data-avatar="logo"] img').waitFor();
      check(await page.locator('tbody tr', { hasText: `${TAG} Alpha` }).locator('img').evaluate((i) => i.complete && i.naturalWidth === 256), 'the list draws the project\'s logo');
    }
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }

  section('A Developer who is not on a project');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(s.page, OTHER);
  await s.page.goto(`${BASE}/app.html#projects/${alphaId}`);
  await s.page.locator('[data-project-head]').waitFor();
  check(await s.page.getByRole('button', { name: 'Edit', exact: true }).count() === 0 && await s.page.getByRole('button', { name: 'Print', exact: true }).count() === 1, 'sees the project and Print, but no Edit');
  await s.page.locator('[role="tab"]', { hasText: 'Members' }).click();
  check(await s.page.getByRole('button', { name: 'Add Member' }).count() === 0, 'and no Add Member');
  await s.page.goto(`${BASE}/app.html#clients`);
  await s.page.locator('tbody tr', { hasText: 'Lagoon' }).first().waitFor();
  check(await s.page.getByRole('button', { name: 'New Client' }).count() === 0, 'Clients has no New Client for a Developer');
  check(s.errors.length === 0, 'no browser errors for the Developer', s.errors.join(' | '));
  await s.context.close();
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  const ctxs = [];
  try {
    const pages = {};
    for (const [key, who] of [['admin', ADMIN], ['lead', LEAD], ['member', MEMBER], ['other', OTHER]]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 409, 413, 422]);
      check(await t.signIn(s.page, who) === 'app', `${who.username} signs in`);
      await s.page.goto(`${BASE}/app.html#dashboard`);
      pages[key] = s.page;
      ctxs.push(s);
    }
    const { alpha } = await apiChecks(pages, db);
    await screensActions(browser);
    await screensLook(browser, alpha.id);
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
