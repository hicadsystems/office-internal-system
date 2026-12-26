#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of Static Tables, settings and backups (WP2): every lookup table answers; a table pages at 10 rows; add,
 * edit (rename, recolour, reorder), deactivate (then held in /api/lookups' inactive list) and delete; a colour only
 * from the tokens; the code's pattern and no duplicates; the system rows refused a delete and a change of code or
 * category (409 SYSTEM_ROW) but renamed freely; the in-use refusal (409 IN_USE) through a foreign key made for the
 * test; the 403s for a Developer; the System and Vault settings (a time zone checked, the drill days' range); the audit
 * rows of each. On screen at 1440 and 390 px, light and dark: the list (names in their colours, the system rows'
 * locks), a system row's dialog (the note, the code locked, no Delete), an add through the dialog with a colour picked
 * from the swatches, and Settings. Then the backup: made by the cron script with a test photo and a test logo beside
 * the database, holding nothing else (no .env, no key file, no key's value), refused when it is changed or opened
 * with another key, refused when BACKUP_KEY is the vault key (and the administrators e-mailed), and restored into an
 * empty database on this machine with the photo and logo put back byte for byte.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/static-tables-walkthrough.js
 *
 * Needs mysqldump and mysql (or mariadb-dump and mariadb) on the PATH (or MYSQLDUMP_PATH, MYSQL_PATH), and BACKUP_KEY
 * in .env. The restore needs a database user that may create a database: the app's own (DB_USER), or DB_ADMIN_USER and
 * DB_ADMIN_PASSWORD when that one may not (for the development MySQL container: DB_ADMIN_USER=root DB_ADMIN_PASSWORD=rootpw).
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It makes its own rows
 * (codes WT<n>_...), a throw-away table, a test photo, logo, backup and database, and removes them all when it ends.
 * It prints its time and fails over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const ADMIN = { username: 'admin', password: 'Admin123' };
const DEV = { username: 'dev1', password: 'Dev12345' };
const TAG = String(Date.now()).slice(-6);
const CODE = (s) => `WT${TAG}_${s}`;
const TABLES = ['project-statuses', 'project-types', 'engagement-types', 'environment-types', 'deployment-statuses',
  'tech-stack', 'task-statuses', 'task-types', 'task-priorities', 'payment-methods', 'repo-providers', 'server-providers', 'registrars'];
const USAGE_TABLE = `wt_usage_${TAG}`;
const RESTORE_DB = `${process.env.DB_NAME || 'ois'}_wt${TAG}`;
const STORAGE = path.join(ROOT, 'storage');
const cleanups = [];

const connect = (admin = false, database = process.env.DB_NAME) => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: admin && process.env.DB_ADMIN_USER ? process.env.DB_ADMIN_USER : process.env.DB_USER,
  password: admin && process.env.DB_ADMIN_USER ? (process.env.DB_ADMIN_PASSWORD || '') : process.env.DB_PASSWORD,
  database,
});

const node = (script, args = [], env = {}) => spawnSync(process.execPath, [path.join(ROOT, script), ...args], {
  cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 120000,
});

// ---- the API: lists, paging, add, edit, deactivate, delete, the colour, the system rows, in use ----
async function api(page, db) {
  section('Every lookup table answers, and a table pages at 10 rows');
  for (const slug of TABLES) {
    const r = await t.api(page, 'GET', `/api/tables/${slug}`);
    check(r.status === 200 && r.body.meta.pageSize === 10 && r.body.data.length > 0, `${slug} lists its seeded rows, 10 a page`);
  }
  const base = '/api/tables/task-types';
  const before = (await t.api(page, 'GET', base)).body.meta.total;
  const ids = [];
  for (let i = before; i < 12; i += 1) {
    const r = await t.api(page, 'POST', base, { name: `WT ${TAG} Type ${i}`, code: CODE(`T${i}`).toLowerCase(), color: 'info', is_active: true });
    if (r.status === 201) ids.push(r.body.data.id);
  }
  cleanups.push(async () => { for (const id of ids) await db.query('DELETE FROM ref_task_type WHERE id = ?', [id]); });
  const p1 = await t.api(page, 'GET', `${base}?page=1`);
  const p2 = await t.api(page, 'GET', `${base}?page=2`);
  check(p1.body.data.length === 10 && p1.body.meta.total === 12 && p1.body.meta.totalPages === 2, 'twelve task types are two pages: 10 on the first');
  check(p2.body.data.length === 2 && p2.body.data[0].no === 11, 'the second page holds the last 2, numbered on from 11');
  check(p1.body.data.every((r) => /^(success|warning|info|error|brand|muted)$/.test(r.color)), 'every row carries a token colour');

  section('Add, edit, deactivate and delete');
  const added = await t.api(page, 'POST', base, { name: `WT ${TAG} Review`, code: CODE('review').toLowerCase(), color: 'warning', sort_order: '5', is_active: true });
  const row = added.body && added.body.data;
  check(added.status === 201 && row.code === CODE('REVIEW') && row.color === 'warning' && row.sort_order === 5 && row.is_system === 0,
    'a new type is added: the code in capitals, the colour picked, the order given, never a system row');
  const sysTry = await t.api(page, 'POST', base, { name: `WT ${TAG} Sys`, code: CODE('SYS'), color: 'info', is_system: 1 });
  check(sysTry.status === 201 && sysTry.body.data.is_system === 0, 'is_system cannot be set through the API');
  if (sysTry.status === 201) ids.push(sysTry.body.data.id);
  const bad = await t.api(page, 'POST', base, { name: `WT ${TAG} Bad`, code: 'NO-DASH', color: '#ff0000' });
  check(bad.status === 422 && bad.body.error.fields.code && bad.body.error.fields.color, 'a code with a dash and a hex colour are refused (422)');
  const dup = await t.api(page, 'POST', base, { name: `WT ${TAG} Review`, code: CODE('OTHER'), color: 'info' });
  check(dup.status === 422 && dup.body.error.fields.name, 'a second row with the same name is refused (422)');
  const dupCode = await t.api(page, 'POST', base, { name: `WT ${TAG} Other`, code: CODE('REVIEW'), color: 'info' });
  check(dupCode.status === 422 && dupCode.body.error.fields.code, 'a second row with the same code is refused (422)');
  const edited = await t.api(page, 'PUT', `${base}/${row.id}`, { name: `WT ${TAG} Reviewed`, code: CODE('REVIEW'), color: 'success', sort_order: 7, is_active: true });
  check(edited.status === 200 && edited.body.data.name === `WT ${TAG} Reviewed` && edited.body.data.color === 'success' && edited.body.data.sort_order === 7,
    'it is renamed, recoloured and moved');
  const off = await t.api(page, 'PUT', `${base}/${row.id}`, { name: `WT ${TAG} Reviewed`, code: CODE('REVIEW'), color: 'success', is_active: false });
  const lookups = (await t.api(page, 'GET', '/api/lookups')).body.data;
  check(off.status === 200 && off.body.data.is_active === 0 && off.body.data.sort_order === 7, 'it is made inactive (an empty order keeps its place)');
  check(!lookups.taskTypes.some((x) => x.id === row.id) && lookups.inactive.taskTypes.some((x) => x.id === row.id),
    'the dropdowns leave it out, and keep it apart for the records that hold it');
  check(Object.keys(lookups).filter((k) => k !== 'inactive').length === 13 && lookups.environmentTypes.every((x) => 'is_production' in x)
    && lookups.projectStatuses.every((x) => x.category), 'the dropdown lists carry all thirteen tables, with the categories and Production');

  section('In use: refused, then deleted once nothing holds it');
  await db.query(`CREATE TABLE ${USAGE_TABLE} (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, task_type_id INT UNSIGNED NOT NULL,
    CONSTRAINT fk_${USAGE_TABLE} FOREIGN KEY (task_type_id) REFERENCES ref_task_type (id)) ENGINE=InnoDB`);
  cleanups.unshift(async () => db.query(`DROP TABLE IF EXISTS ${USAGE_TABLE}`));
  await db.query(`INSERT INTO ${USAGE_TABLE} (task_type_id) VALUES (?), (?)`, [row.id, row.id]);
  const held = await t.api(page, 'GET', `${base}/${row.id}`);
  check(held.body.data.in_use && held.body.data.usage[0].count === 2, 'the row says where it is used (2 records)');
  const refused = await t.api(page, 'DELETE', `${base}/${row.id}`);
  check(refused.status === 409 && refused.body.error.code === 'IN_USE' && /Inactive/.test(refused.body.error.message), 'deleting it is refused (409 IN_USE), with Inactive offered');
  await db.query(`DROP TABLE ${USAGE_TABLE}`);
  const gone = await t.api(page, 'DELETE', `${base}/${row.id}`);
  const [left] = await db.query('SELECT id FROM ref_task_type WHERE id = ?', [row.id]);
  check(gone.status === 200 && left.length === 0, 'once nothing holds it, it is deleted');

  section('System rows');
  const statuses = (await t.api(page, 'GET', '/api/tables/project-statuses')).body.data;
  const bySys = statuses.filter((s) => s.is_system);
  check(['planned', 'active', 'on_hold', 'completed', 'cancelled', 'legacy'].every((c) => bySys.some((s) => s.category === c)),
    'each project status category has a system row, Legacy included');
  const env = (await t.api(page, 'GET', '/api/tables/environment-types')).body.data;
  const live = env.find((e) => e.code === 'LIVE');
  check(live && live.is_system && live.is_production && env.find((e) => e.code === 'STAGING').is_system, 'Live (the production one) and Staging are system rows');
  const tasks = (await t.api(page, 'GET', '/api/tables/task-statuses')).body.data;
  check(['todo', 'in_progress', 'done'].every((c) => tasks.some((s) => s.is_system && s.category === c)), 'each task status category has a system row');
  const done = statuses.find((s) => s.code === 'COMPLETED');
  const sbase = '/api/tables/project-statuses';
  const del = await t.api(page, 'DELETE', `${sbase}/${done.id}`);
  check(del.status === 409 && del.body.error.code === 'SYSTEM_ROW', 'a system status cannot be deleted (409 SYSTEM_ROW)');
  const delLive = await t.api(page, 'DELETE', `/api/tables/environment-types/${live.id}`);
  check(delLive.status === 409 && delLive.body.error.code === 'SYSTEM_ROW', 'nor can Live');
  const calm = await t.api(page, 'PUT', `/api/tables/environment-types/${live.id}`, { name: live.name, code: live.code, color: live.color, is_production: 0, is_active: true });
  const still = (await t.api(page, 'GET', '/api/tables/environment-types')).body.data.find((e) => e.id === live.id);
  check(calm.status === 409 && calm.body.error.code === 'SYSTEM_ROW' && still.is_production === 1, 'and Live stays a production type: the vault\'s access rules read it', `${calm.status}`);
  const keep = { name: done.name, code: done.code, category: done.category, color: done.color, is_active: true };
  const recode = await t.api(page, 'PUT', `${sbase}/${done.id}`, { ...keep, code: 'FINISHED' });
  check(recode.status === 409 && recode.body.error.code === 'SYSTEM_ROW', 'its code cannot change (409 SYSTEM_ROW)');
  const recat = await t.api(page, 'PUT', `${sbase}/${done.id}`, { ...keep, category: 'active' });
  check(recat.status === 409 && recat.body.error.code === 'SYSTEM_ROW', 'nor its category');
  const rename = await t.api(page, 'PUT', `${sbase}/${done.id}`, { ...keep, name: 'Delivered', color: 'info' });
  check(rename.status === 200 && rename.body.data.name === 'Delivered' && rename.body.data.is_system === 1, 'its name and colour can change, and it stays a system row');
  await t.api(page, 'PUT', `${sbase}/${done.id}`, keep);
  const after = await db.query('SELECT name, color FROM ref_project_status WHERE id = ?', [done.id]);
  check(after[0][0].name === done.name, 'and back again');

  return { taskTypeIds: ids, rowId: row.id, statusId: done.id };
}

async function forbidden(browser) {
  section('A Developer has no Static Tables privilege');
  const dev = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(dev.page, DEV);
  const list = await t.api(dev.page, 'GET', '/api/tables/task-types');
  const add = await t.api(dev.page, 'POST', '/api/tables/task-types', { name: 'X', code: 'X', color: 'info' });
  const settings = await t.api(dev.page, 'PUT', '/api/settings/system', { values: { 'system.time_zone': 'UTC' } });
  check(list.status === 403 && add.status === 403 && settings.status === 403, 'a Developer is refused the tables and the settings (403)');
  const lookups = await t.api(dev.page, 'GET', '/api/lookups');
  check(lookups.status === 200 && lookups.body.data.taskStatuses.length > 0, 'but reads the dropdown lists');
  const nocsrf = await t.api(dev.page, 'POST', '/api/tables/task-types', { name: 'X' }, { csrf: false });
  check(nocsrf.status === 403, 'a write without the app\'s header is refused');
  await dev.context.close();
}

async function settings(page) {
  section('Settings: the System and Vault groups');
  const groups = (await t.api(page, 'GET', '/api/settings')).body.data;
  const sys = groups.find((g) => g.key === 'system');
  const vault = groups.find((g) => g.key === 'vault');
  check(sys && sys.items[0].key === 'system.time_zone' && sys.items[0].value === 'Africa/Lagos', 'System shows the time zone, Africa/Lagos');
  check(vault && vault.items.some((i) => i.key === 'vault.drill_days' && i.value === '90'), 'Vault shows the restore drill\'s age, 90 days');
  const money = groups.find((g) => g.key === 'billing').items.find((i) => i.key === 'billing.currency');
  check(sys.items[0].options.some((o) => o.value === 'Africa/Lagos') && money.options.some((o) => o.value === 'NGN'), 'the time zones and currencies come with them, for their dropdowns');
  const wrongZone = await t.api(page, 'PUT', '/api/settings/system', { values: { 'system.time_zone': 'Mars/Olympus' } });
  check(wrongZone.status === 422 && wrongZone.body.error.fields['system.time_zone'], 'an unknown time zone is refused (422)');
  const zone = await t.api(page, 'PUT', '/api/settings/system', { values: { 'system.time_zone': 'Europe/London' } });
  check(zone.status === 200 && zone.body.data.changed[0] === 'system.time_zone', 'a real one is saved');
  await t.api(page, 'PUT', '/api/settings/system', { values: { 'system.time_zone': 'Africa/Lagos' } });
  const zero = await t.api(page, 'PUT', '/api/settings/vault', { values: { 'vault.drill_days': 0 } });
  check(zero.status === 422, 'a drill age of 0 days is refused (422)');
}

async function audit(db, maxId, ids) {
  section('The audit trail');
  const [rows] = await db.query('SELECT action, table_name, record_id, changes FROM audit_trail WHERE id > ? ORDER BY id', [maxId]);
  const has = (action, table, id) => rows.some((r) => r.action === action && r.table_name === table && (id === undefined || String(r.record_id) === String(id)));
  check(has('INSERT', 'ref_task_type', ids.rowId) && has('UPDATE', 'ref_task_type', ids.rowId) && has('DELETE', 'ref_task_type', ids.rowId),
    'the type\'s add, edits and delete are each audited');
  check(has('UPDATE', 'ref_project_status', ids.statusId), 'the system row\'s rename is audited');
  check(!has('DELETE', 'ref_project_status', ids.statusId), 'the refused changes left no row');
  check(has('UPDATE', 'settings', 'system.time_zone'), 'the time zone change is audited');
}

// ---- on screen ----
async function looks(browser) {
  section('On screen: 1440 and 390 px, light and dark');
  for (const viewport of [DESKTOP, PHONE]) {
    for (const theme of ['light', 'dark']) {
      const name = `${viewport.width} px, ${theme}`;
      const s = await t.open(browser, { viewport, theme });
      await t.useTheme(s.context, theme);
      await t.signIn(s.page, ADMIN);
      const { page } = s;
      await page.goto(`${BASE}/app.html#tables/project-statuses`);
      // the rows arrive after the page draws: wait for the last seeded status
      await page.locator(s.phone ? 'button:visible' : 'tbody tr', { hasText: 'LEGACY' }).first().waitFor({ timeout: 15000 });
      if (!s.phone) {
        check(await page.locator('tbody [data-system]').count() === 6, `the six system statuses carry a lock at ${name}`);
        check(await page.locator('tbody tr').first().locator('span.bg-info-soft', { hasText: 'Planned' }).count() === 1, `a name is drawn in its colour at ${name}`);
      } else {
        const card = page.locator('button:visible', { hasText: 'PLANNED' });
        await card.first().waitFor({ timeout: 10000 }).catch(() => {});
        check(await card.count() === 1, `the statuses are cards with their codes at ${name}`);
      }
      check(await t.noSideScroll(page) && await t.layoutOk(page), `the list holds the layout rules at ${name}`, (await t.layoutIssues(page)).join(' | '));
      await t.shot(page, `tables-${viewport.width}-${theme}`);

      await page.locator(s.phone ? 'button:visible' : 'tbody tr', { hasText: 'Completed' }).first().click();
      const dlg = t.dialogOf(page);
      await dlg.waitFor();
      check(await dlg.locator('[data-system-note]').count() === 1, `a system row's dialog says why at ${name}`);
      check(await dlg.locator('input[name="code"]').isDisabled(), `its code is locked at ${name}`);
      check(await t.footBtn(dlg, 'Delete').count() === 0, `it has no Delete at ${name}`);
      check(await dlg.locator('[role="radio"][aria-checked="true"]', { hasText: 'Success' }).count() === 1, `its colour is the picked swatch at ${name}`);
      check(await t.noSideScroll(page) && await t.layoutOk(page), `the dialog holds the layout rules at ${name}`, (await t.layoutIssues(page)).join(' | '));
      await t.shot(page, `tables-dialog-${viewport.width}-${theme}`);
      await page.keyboard.press('Escape');
      await dlg.waitFor({ state: 'detached' });

      if (viewport === DESKTOP && theme === 'light') {
        await page.goto(`${BASE}/app.html#tables/engagement-types`);
        await page.locator('tbody tr').first().waitFor();
        await page.getByRole('button', { name: 'Add Engagement Type' }).click();
        const add = t.dialogOf(page);
        await add.waitFor();
        await add.locator('input[name="name"]').fill(`WT ${TAG} Audit`);
        await add.locator('input[name="code"]').fill(CODE('AUDIT'));
        await add.locator('[role="radio"]', { hasText: 'Warning' }).click();
        await t.footBtn(add, 'Add Engagement Type').click();
        await add.waitFor({ state: 'detached' });
        const made = page.locator('tbody tr', { hasText: CODE('AUDIT') });
        await made.waitFor();
        check(await made.locator('span.bg-warning-soft', { hasText: `WT ${TAG} Audit` }).count() === 1, 'an engagement type added through the dialog shows in its picked colour');
      }

      await page.goto(`${BASE}/app.html#admin/settings`);
      await page.locator('[data-setting="system.time_zone"]').waitFor();
      check(await page.locator('[data-setting="system.time_zone"] [data-value]').innerText() === 'Africa/Lagos', `Settings shows the time zone at ${name}`);
      check(await page.locator('[data-setting="vault.drill_days"] [data-value]').innerText() === '90 days', `and the drill age at ${name}`);
      check(await t.noSideScroll(page) && await t.layoutOk(page), `Settings holds the layout rules at ${name}`, (await t.layoutIssues(page)).join(' | '));
      await t.shot(page, `settings-${viewport.width}-${theme}`);
      if (viewport === DESKTOP && theme === 'light') {
        await page.getByRole('button', { name: 'Edit System settings' }).click();
        const dlg = t.dialogOf(page);
        const zone = await dlg.evaluate((d) => { const z = d.querySelector('[name="system.time_zone"]'); z.value = 'Europe/London'; return z.value; });
        await t.footBtn(dlg, 'Save').click();
        await t.footBtn(t.dialogOf(page), 'Change').click();
        await page.locator('[data-setting="system.time_zone"] [data-value]', { hasText: 'Europe/London' }).waitFor();
        await t.api(page, 'PUT', '/api/settings/system', { values: { 'system.time_zone': 'Africa/Lagos' } });
        check(zone === 'Europe/London', 'the time zone is chosen from a dropdown and saved');
        await page.goto(`${BASE}/app.html#admin/audit`);
        await page.locator('#audit-filters').waitFor();
        await page.evaluate(() => { const u = document.querySelector('#audit-filters [name="user"]'); u.value = [...u.options].find((o) => /\(admin\)/.test(o.text)).value; });
        const asked = page.waitForRequest((r) => /\/api\/audit\?.*userId=\d+/.test(r.url()));
        await page.getByRole('button', { name: 'Search', exact: true }).last().click();
        check(!!(await asked), 'the Audit Trail\'s Performed By is a dropdown of the people in it');
      }
      check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
      await s.context.close();
    }
  }
}

// ---- the backup ----
async function backups(db) {
  section('The nightly backup: made, checked, refused when wrong, restored');
  const backup = require('../../src/shared/backup');
  const photoName = `${crypto.randomBytes(16).toString('hex')}.jpg`;
  const logoName = `${crypto.randomBytes(16).toString('hex')}.png`;
  const photo = crypto.randomBytes(4096);
  const logo = crypto.randomBytes(2048);
  for (const [folder, name, bytes] of [['photos', photoName, photo], ['logos', logoName, logo]]) {
    const dir = path.join(STORAGE, folder);
    const existed = fs.existsSync(dir);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), bytes);
    cleanups.push(async () => {
      fs.rmSync(path.join(dir, name), { force: true });
      if (!existed) fs.rmSync(dir, { recursive: true, force: true });
    });
  }
  const backupDir = path.resolve(ROOT, process.env.BACKUP_DIR || 'storage/backups');
  const beforeFiles = new Set(fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : []);
  const made = node('scripts/cron/backup.js');
  const file = (fs.readdirSync(backupDir).filter((n) => !beforeFiles.has(n) && backup.FILE_RE.test(n)))[0];
  check(made.status === 0 && /Backup made/.test(made.stdout) && file, 'npm run cron:backup makes one backup file', made.stderr.trim());
  if (!file) return;
  const full = path.join(backupDir, file);
  cleanups.push(async () => fs.rmSync(full, { force: true }));
  check((fs.statSync(full).mode & 0o077) === 0, 'only its owner can read it');

  const opened = await backup.open(full);
  try {
    const names = opened.entries.map((e) => e.name);
    check(names.includes('manifest.json') && names.includes('database.sql') && names.includes(`photos/${photoName}`) && names.includes(`logos/${logoName}`),
      'it holds the database, the test photo and the test logo');
    check(names.every((n) => n === 'manifest.json' || n === 'database.sql' || /^(photos|logos)\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n)),
      'and nothing else: no .env, no key file, no backups, mail or imports');
    const tar = fs.readFileSync(opened.tarPath);
    const keyFile = path.resolve(ROOT, process.env.VAULT_KEY_FILE || 'storage/keys/vault.key.json');
    const vaultHex = Object.values(JSON.parse(fs.readFileSync(keyFile, 'utf8')).keys);
    const values = [...vaultHex, process.env.BACKUP_KEY, process.env.DB_PASSWORD, process.env.JWT_SECRET].filter((v) => v && v.length > 6);
    check(values.every((v) => !tar.includes(Buffer.from(v))), 'no key, database password or session secret appears anywhere in it');
    check(!fs.readFileSync(full).includes(Buffer.from('CREATE TABLE')), 'the file on disk is encrypted (no SQL readable in it)');
  } finally {
    opened.cleanup();
  }

  const changed = path.join(os.tmpdir(), `wt-${TAG}-changed.enc`);
  const bytes = fs.readFileSync(full);
  bytes[Math.floor(bytes.length / 2)] ^= 1;
  fs.writeFileSync(changed, bytes);
  cleanups.push(async () => fs.rmSync(changed, { force: true }));
  const tampered = node('scripts/backup/restore.js', [changed, '--check']);
  check(tampered.status === 1 && /could not be decrypted/.test(tampered.stderr), 'a backup with one byte changed is refused');
  const otherKey = node('scripts/backup/restore.js', [full, '--check'], { BACKUP_KEY: crypto.randomBytes(32).toString('hex') });
  check(otherKey.status === 1 && /could not be decrypted/.test(otherKey.stderr), 'another key cannot open it');
  const good = node('scripts/backup/restore.js', [full, '--check']);
  check(good.status === 0 && /is whole/.test(good.stdout), 'the right key opens it (--check changes nothing)');

  const keyFile = path.resolve(ROOT, process.env.VAULT_KEY_FILE || 'storage/keys/vault.key.json');
  const vault = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  const mailDir = path.resolve(ROOT, process.env.MAIL_DIR || 'storage/mail');
  const mailBefore = new Set(fs.existsSync(mailDir) ? fs.readdirSync(mailDir) : []);
  const sameKey = node('scripts/cron/backup.js', [], { BACKUP_KEY: vault.keys[String(vault.current)] });
  check(sameKey.status === 1 && /vault key/.test(sameKey.stderr), 'a BACKUP_KEY equal to the vault key is refused, and no backup is made');
  const mails = fs.existsSync(mailDir) ? fs.readdirSync(mailDir).filter((n) => !mailBefore.has(n)) : [];
  const text = mails.map((n) => fs.readFileSync(path.join(mailDir, n), 'utf8')).join('\n');
  check(mails.length > 0 && /backup FAILED/.test(text) && !text.includes(vault.keys[String(vault.current)]), 'the administrators are e-mailed that it failed, with no key in the e-mail');
  for (const n of mails) fs.rmSync(path.join(mailDir, n), { force: true });

  // the restore, into an empty database on this machine
  let admin = null;
  try {
    admin = await connect(true, null);
    await admin.query(`CREATE DATABASE \`${RESTORE_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    if (process.env.DB_ADMIN_USER) await admin.query(`GRANT ALL PRIVILEGES ON \`${RESTORE_DB}\`.* TO ?@'%'`, [process.env.DB_USER]).catch(() => admin.query(`GRANT ALL PRIVILEGES ON \`${RESTORE_DB}\`.* TO ?@'localhost'`, [process.env.DB_USER]));
  } catch (err) {
    check(false, 'an empty database is made for the restore', `${err.message} (set DB_ADMIN_USER and DB_ADMIN_PASSWORD)`);
    if (admin) await admin.end();
    return;
  }
  cleanups.push(async () => { const c = await connect(true, null); await c.query(`DROP DATABASE IF EXISTS \`${RESTORE_DB}\``); await c.end(); });
  await admin.end();
  const into = fs.mkdtempSync(path.join(os.tmpdir(), `wt-${TAG}-storage-`));
  cleanups.push(async () => fs.rmSync(into, { recursive: true, force: true }));
  const restored = node('scripts/backup/restore.js', [full, '--database', RESTORE_DB, '--storage', into]);
  check(restored.status === 0 && /Restored/.test(restored.stdout), 'the backup is restored into the empty database', restored.stderr.trim());
  const count = async (schema) => Number((await db.query('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [schema]))[0][0].n);
  check(await count(RESTORE_DB) === await count(process.env.DB_NAME), 'it has every table of the original');
  const [[a]] = await db.query('SELECT COUNT(*) AS n FROM users');
  const [[b]] = await db.query(`SELECT COUNT(*) AS n FROM \`${RESTORE_DB}\`.users`);
  const [[c]] = await db.query(`SELECT COUNT(*) AS n FROM \`${RESTORE_DB}\`.ref_project_status WHERE is_system = 1`);
  const [[m]] = await db.query(`SELECT COUNT(*) AS n FROM \`${RESTORE_DB}\`.migrations`);
  check(a.n === b.n && c.n === 6 && m.n > 0, 'with the same accounts, the system rows and the migrations table');
  check(Buffer.compare(fs.readFileSync(path.join(into, 'photos', photoName)), photo) === 0
    && Buffer.compare(fs.readFileSync(path.join(into, 'logos', logoName)), logo) === 0, 'the test photo and logo are put back byte for byte');
  check(!fs.readdirSync(into).some((n) => !['photos', 'logos'].includes(n)), 'and nothing else is written');
  const again = node('scripts/backup/restore.js', [full, '--database', RESTORE_DB, '--storage', into]);
  check(again.status === 1 && /already has/.test(again.stderr), 'a database that already has tables is refused');
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const [[{ maxId }]] = await db.query('SELECT COALESCE(MAX(id), 0) AS maxId FROM audit_trail');
  const browser = await t.launch();
  let admin = null;
  try {
    // the refusals this walkthrough asks for (403, 409, 422) are expected in the administrator's window
    admin = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 409, 422, 423]);
    await t.useTheme(admin.context, 'light');
    check(await t.signIn(admin.page, ADMIN) === 'app', 'the administrator signs in');
    await admin.page.goto(`${BASE}/app.html#dashboard`);
    const ids = await api(admin.page, db);
    await forbidden(browser);
    await settings(admin.page);
    await audit(db, maxId, ids);
    await looks(browser);
    cleanups.push(async () => db.query('DELETE FROM ref_engagement_type WHERE code = ?', [CODE('AUDIT')]));
    await backups(db);
    check(admin.errors.length === 0, 'no browser errors in the administrator\'s window', admin.errors.join(' | '));
  } finally {
    for (const fn of cleanups.reverse()) await fn().catch((e) => console.error('cleanup:', e.message));
    await browser.close();
    await db.end();
  }
  t.finish(started);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
