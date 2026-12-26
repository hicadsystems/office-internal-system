#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the deployed skeleton (S0): sign in, the forced password change, sign out, a 403 for a screen
 * without the grant, the session lock, audit rows for sign in and sign out, the CSRF refusal, and no demo account
 * after seeding with NODE_ENV=production. The sign-in page and the shell at 1440 and 390 px, light and dark.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/skeleton-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots there; CHROME=<path> picks the browser. It reads .env
 * for the database, makes one throw-away Developer account (username wt-dev-<n>) through the API, and removes it
 * again when it ends. It prints its time and fails over 5 minutes, or on any browser error.
 */
const path = require('path');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const ADMIN = { username: 'admin', password: 'Admin123' };
const TAG = String(Date.now()).slice(-6);
const DEV_NEW_PASSWORD = `Chosen${TAG}x`;
// every password this run sets or is given; none may ever reach the audit trail
const secrets = new Set([ADMIN.password, DEV_NEW_PASSWORD]);

async function dbConnect() {
  return mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
}

// ---- 1. API: the CSRF refusal, the account, the 403 ----
async function apiChecks(browser) {
  section('API: CSRF, accounts and privileges');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  const { page } = s;
  await page.goto(`${BASE}/index.html`);

  const noHeader = await t.api(page, 'POST', '/api/auth/login', ADMIN, { csrf: false });
  check(noHeader.status === 403 && noHeader.body?.error?.code === 'CSRF', 'a sign-in without X-Requested-With is refused (403 CSRF)', JSON.stringify(noHeader.body));
  const badPass = await t.api(page, 'POST', '/api/auth/login', { username: ADMIN.username, password: 'wrong-pass-1' });
  check(badPass.status === 401, 'a wrong password is refused (401)');

  // WP1: the password, then the 2FA code; the session is made only after both
  const signedIn = await t.apiSignIn(page, ADMIN);
  check(signedIn.status === 200 && !('token' in (signedIn.body?.data || {})), 'the admin signs in (password and 2FA code); no token in the response body');
  const cookies = await s.context.cookies();
  const session = cookies.find((c) => c.name === 'ois_session');
  check(session && session.httpOnly && session.sameSite === 'Strict', 'the session cookie is HttpOnly and SameSite=Strict');

  const changeNoHeader = await t.api(page, 'POST', '/api/users', { username: `wt-x-${TAG}`, fullName: 'X', roleId: 1 }, { csrf: false });
  check(changeNoHeader.status === 403 && changeNoHeader.body?.error?.code === 'CSRF', 'a change without the header is refused even when signed in (403 CSRF)');

  const meta = await t.api(page, 'GET', '/api/users/meta');
  const developer = (meta.body?.data?.roles || []).find((r) => r.name === 'Developer');
  check(!!developer, 'the Developer role is seeded');
  const made = await t.api(page, 'POST', '/api/users', { username: `wt-dev-${TAG}`, fullName: 'Walkthrough Developer', email: `wt-dev-${TAG}@ois.example`, roleId: developer && developer.id });
  const oneTime = made.body?.data?.oneTimePassword;
  check(made.status === 201 && typeof oneTime === 'string' && oneTime.length >= 8, 'a Developer account is made with a one-time password');
  if (oneTime) secrets.add(oneTime);
  const dup = await t.api(page, 'POST', '/api/users', { username: `wt-dev-${TAG}`, fullName: 'Again', roleId: developer && developer.id });
  check(dup.status === 409, 'a duplicate username is refused (409)');
  const bad = await t.api(page, 'POST', '/api/users', { username: 'x', fullName: '', roleId: '' });
  check(bad.status === 422 && bad.body?.error?.fields?.username && bad.body?.error?.fields?.fullName, 'a bad username and a missing full name are refused (422, with fields)');
  await s.context.close();
  return { username: `wt-dev-${TAG}`, password: oneTime, id: made.body?.data?.user?.id };
}

// ---- 2. Screens: the forced change, the 403, the lock, sign out ----
async function developerJourney(browser, dev) {
  section('Screens: first sign-in, privileges, the lock, sign out (desktop, light)');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  const { page } = s;

  // WP1: the forced change is the sign-in page's first setup step, then enrolment in 2FA
  const step = await t.signIn(page, dev);
  check(step === 'password' && (await page.textContent('#auth-title')).includes('Choose Your Password'), 'a new account must choose its own password first');
  const blocked = await t.api(page, 'GET', '/api/dashboard/summary');
  check(blocked.status === 403 && blocked.body?.error?.code === 'PASSWORD_CHANGE_REQUIRED', 'nothing else opens until it has (403 PASSWORD_CHANGE_REQUIRED)');
  await t.shot(page, 'forced-change-desktop-light');
  await t.finishSetup(page, { oneTime: dev.password, password: DEV_NEW_PASSWORD });
  await page.waitForSelector('#app-main h1', { timeout: 10000 });
  check(/^Good (morning|afternoon|evening)/.test(await page.textContent('#app-main h1')), 'after the change the dashboard opens');

  // a screen without the grant: the not-allowed state, and a 403 from the API
  await page.goto(`${BASE}/app.html#admin/users`);
  await page.waitForSelector('#app-main h1');
  check((await page.textContent('#app-main')).includes('You Do Not Have Access to This Page'), 'Manage Users shows the not-allowed state to a Developer');
  const forbidden = await t.api(page, 'GET', '/api/users');
  check(forbidden.status === 403 && forbidden.body?.error?.code === 'FORBIDDEN', 'GET /api/users answers 403 for a Developer');
  check(!(await page.locator('#rail a[href="#admin/users"]').count()), 'the rail does not offer Users to a Developer');

  // the lock: the session is locked on the server; the next request shows the lock screen
  await t.api(page, 'POST', '/api/auth/lock', { reason: 'manual' });
  const locked = await t.api(page, 'GET', '/api/dashboard/summary');
  check(locked.status === 423 && locked.body?.error?.code === 'SESSION_LOCKED', 'a locked session is refused (423 SESSION_LOCKED)');
  await page.goto(`${BASE}/app.html#dashboard`);
  await page.locator('#lock').waitFor({ state: 'visible', timeout: 10000 });
  check(true, 'the lock screen covers the app');
  await t.shot(page, 'lock-desktop-light');
  await page.fill('#lock-pass', 'not-my-password-1');
  await page.locator('#lock-form button[type="submit"]').click();
  await page.locator('#lock-err').waitFor({ state: 'visible' });
  check((await page.textContent('#lock-err')).includes('Wrong password'), 'a wrong password does not unlock');
  await page.fill('#lock-pass', DEV_NEW_PASSWORD);
  await page.locator('#lock-form button[type="submit"]').click();
  await page.locator('#lock').waitFor({ state: 'hidden', timeout: 10000 });
  const open = await t.api(page, 'GET', '/api/dashboard/summary');
  check(open.status === 200, 'the right password unlocks it');

  // sign out from the account menu
  await page.locator('#rail button[aria-haspopup]').last().click();
  await page.getByRole('menuitem', { name: 'Sign Out' }).click();
  await page.waitForURL(/index\.html/, { timeout: 10000 });
  const after = await t.api(page, 'GET', '/api/auth/status');
  check(after.body?.data?.signedIn === false, 'Sign Out ends the session');
  check(s.errors.length === 0, 'no browser errors (desktop, light)', s.errors.join(' | '));
  await s.context.close();
}

// ---- 3. The sign-in page and the shell at 1440 and 390 px, light and dark ----
async function looks(browser) {
  section('The sign-in page and the shell: 1440 and 390 px, light and dark');
  for (const [viewport, theme] of [[DESKTOP, 'light'], [DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    const { page } = s;
    const name = `${viewport.width}-${theme}`;
    await page.goto(`${BASE}/index.html`);
    check((await page.getAttribute('html', 'data-theme')) === theme && await t.noSideScroll(page), `sign-in page ${name}: right theme, no sideways scroll`);
    await t.shot(page, `sign-in-${name}`);
    await t.signIn(page, ADMIN);
    await page.waitForSelector('#app-main h1');
    for (const route of ['dashboard', 'admin/users', 'admin/roles', 'admin/audit', 'admin/settings']) {
      await page.goto(`${BASE}/app.html#${route}`);
      await page.waitForSelector('#app-main h1');
      await page.waitForLoadState('networkidle');
      if (!(await t.noSideScroll(page))) check(false, `${route} ${name}: no sideways scroll`);
      const broken = await t.layoutIssues(page);
      if (broken.length) check(false, `${route} ${name}: the layout rules hold`, broken.join(' | '));
    }
    check(true, `the shell's pages at ${name} draw without scrolling sideways`);
    const chrome = viewport.width < 700 ? '#phone-header' : '#rail';
    check(await page.locator(chrome).isVisible(), `the ${viewport.width < 700 ? 'phone header' : 'rail'} shows at ${name}`);
    await page.goto(`${BASE}/app.html#admin/users`);
    await page.waitForSelector('#app-main h1');
    await t.shot(page, `users-${name}`);
    if (viewport.width < 700) {
      await page.locator('#bottom-bar button').last().click();
      const more = t.dialogOf(page);
      await more.waitFor();
      check(/administration/i.test(await more.innerText()), `the More sheet lists the modules at ${name}`);
      await t.shot(page, `more-${name}`);
    }
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }
}

// ---- 3b. The menu folds by itself below 1000 px (owner, 10/12/2026): 820, 1024 and 1440 px ----
async function menuFolding(browser) {
  section('The menu: folded below 1000 px, opened over the page, remembered when wide');
  const width = async (page, sel) => { await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null)))); return page.evaluate((q) => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().width) : null; }, sel); };
  const panel = '#rail [data-rail-panel]';
  for (const theme of ['light', 'dark']) {
    const s = await t.open(browser, { viewport: { width: 820, height: 1000 }, theme });
    await t.useTheme(s.context, theme);
    const { page } = s;
    const name = `820-${theme}`;
    await t.signIn(page, ADMIN);
    await page.goto(`${BASE}/app.html#dashboard`);
    await page.waitForSelector('#app-main h1');
    check((await width(page, panel)) === 66, `the menu is folded to icons at ${name}`);
    check(await t.noSideScroll(page), `the shell at ${name} does not scroll sideways`);
    const mainBefore = await width(page, '#page');
    await page.locator('#rail-toggle').click();
    await page.waitForSelector('#rail [data-rail-scrim]');
    check((await width(page, `${panel}.absolute`)) === 240, `the toggle opens the full menu at ${name}`);
    check((await width(page, '#page')) === mainBefore, `opening it lays it over the page and does not squeeze it at ${name}`);
    check(await t.noSideScroll(page), `the opened menu at ${name} does not scroll sideways`);
    await t.shot(page, `menu-open-${name}`);
    await page.keyboard.press('Escape');
    check((await width(page, `${panel}.absolute`)) === null, `Esc closes the opened menu at ${name}`);
    await page.locator('#rail-toggle').click();
    await page.locator('#rail a[href="#admin/users"]').click();
    await page.waitForSelector('#app-main h1');
    check((await width(page, `${panel}.absolute`)) === null && /admin\/users/.test(page.url()), `choosing a page closes the opened menu at ${name}`);
    await page.reload();
    await page.waitForSelector('#app-main h1');
    check((await width(page, panel)) === 66, `an opening is not remembered at ${name}: folded again after a reload`);
    await t.shot(page, `menu-folded-${name}`);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }
  // 1000 px and wider: open, and the person's own fold is remembered
  const s = await t.open(browser, { viewport: { width: 1024, height: 900 }, theme: 'light' });
  const { page } = s;
  await t.signIn(page, ADMIN);
  await page.goto(`${BASE}/app.html#dashboard`);
  await page.waitForSelector('#app-main h1');
  check((await width(page, '#rail')) === 240, 'the menu is open at 1024 px');
  // the menu open and the page at its narrowest: every table still fits
  for (const size of [1000, 1101, 1199]) {
    await page.setViewportSize({ width: size, height: 900 });
    const cut = [];
    for (const route of ['projects', 'works-done', 'clients', 'servers', 'domains', 'tasks/list', 'time/team', 'billing/invoices', 'admin/users', 'admin/roles', 'admin/audit']) {
      await page.goto(`${BASE}/app.html#${route}`);
      await page.locator('#app-main tbody tr').first().waitFor();
      await page.waitForLoadState('networkidle');
      const over = await page.evaluate(() => [...document.querySelectorAll('#app-main table')].some((x) => x.offsetParent && x.getBoundingClientRect().right > x.parentElement.getBoundingClientRect().right + 1));
      if (over || (await t.layoutIssues(page)).length) cut.push(route);
    }
    check(cut.length === 0, `no table is cut off at ${size} px`, cut.join());
  }
  // a slow page never moves the cursor from someone already typing in a dialog
  await page.goto(`${BASE}/app.html#servers`);
  await page.getByRole('button', { name: 'New Server' }).waitFor();
  const [first, second] = await page.evaluate(async () => {
    const opened = async () => { while (!document.querySelector('[role="dialog"] [name="address"]')) await new Promise((done) => setTimeout(done, 5)); };
    [...document.querySelectorAll('#app-main button')].find((b) => /New Server/.test(b.textContent)).click();
    await opened();
    document.querySelector('[role="dialog"] [name="address"]').focus();
    await new Promise((done) => setTimeout(done, 100));
    const typing = document.activeElement.name;
    document.querySelector('[role="dialog"] [aria-label="Close"]').click();
    [...document.querySelectorAll('#app-main button')].find((b) => /New Server/.test(b.textContent)).click();
    await new Promise((done) => setTimeout(done, 100));
    return [typing, document.activeElement.name];
  });
  check(first === 'address' && second === 'name', 'a dialog starts in its first field, and leaves the cursor where the person has put it', `${first}, ${second}`);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#rail-toggle').click();
  check((await width(page, '#rail')) === 66, 'the toggle folds it at 1440 px');
  await page.reload();
  await page.waitForSelector('#app-main h1');
  check((await width(page, '#rail')) === 66, 'the fold is remembered after a reload');
  await page.setViewportSize({ width: 820, height: 1000 });
  check((await width(page, '#rail')) === 66, 'folded at 820 px whatever the choice');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#rail-toggle').click();
  check((await width(page, '#rail')) === 240, 'the toggle unfolds it again, and back at 1440 px the choice is kept');
  check(s.errors.length === 0, 'no browser errors folding and unfolding', s.errors.join(' | '));
  await s.context.close();
}

// ---- 3c. The side menu keeps its scroll place, and the account menu (owner, 10/12/2026) ----
async function menuScroll(browser) {
  section('The side menu keeps its scroll place; the account menu');
  const sc = '#rail [data-rail-scroll]';
  const top = (page) => page.evaluate((q) => Math.round(document.querySelector(q).scrollTop), sc);
  const room = (page) => page.evaluate((q) => { const e = document.querySelector(q); return e.scrollHeight - e.clientHeight; }, sc);
  for (const [name, viewport, open] of [['1440', { width: 1440, height: 480 }, false], ['820 folded', { width: 820, height: 480 }, false], ['820 opened', { width: 820, height: 480 }, true]]) {
    const s = await t.open(browser, { viewport, theme: 'light' });
    const { page } = s;
    await t.signIn(page, ADMIN);
    await page.goto(`${BASE}/app.html#dashboard`);
    await page.waitForSelector('#app-main h1');
    if (open) { await page.locator('#rail-toggle').click(); await page.waitForSelector('#rail [data-rail-scrim]'); }
    check((await room(page)) > 100, `the menu scrolls at ${name} (there is room to scroll)`);
    // scrolled to the middle, a click on an item in view must not move it
    await page.evaluate((q) => { document.querySelector(q).scrollTop = 120; }, sc);
    const before = await top(page);
    const link = page.locator(`${sc} a[href="#admin/users"]`);
    const box = await link.boundingBox();
    const inView = box && box.y > 0 && box.y + box.height < viewport.height - 70;
    if (inView) {
      await link.click();
      await page.waitForFunction(() => location.hash === '#admin/users');
      await page.waitForTimeout(300);
      check(Math.abs((await top(page)) - before) <= 1, `a click in the menu keeps its scroll place at ${name}`, `${before} to ${await top(page)}`);
    }
    // the last item (Settings) while scrolled to the end: still at the end, not at the top
    if (open) { if (!(await page.locator(sc).count())) await page.locator('#rail-toggle').click(); }
    await page.evaluate((q) => { document.querySelector(q).scrollTop = 99999; }, sc);
    const end = await top(page);
    if (!open) {
      await page.locator(`${sc} a[href="#admin/settings"]`).click();
      await page.waitForFunction(() => location.hash === '#admin/settings');
      await page.waitForTimeout(300);
      check(await top(page) >= end - 1 && end > 0, `Settings near the foot keeps the menu at its place at ${name}`, `${end} to ${await top(page)}`);
    }
    // a deep link: the current item is brought into view, and the menu is not left at the top
    if (!open) {
      await page.goto(`${BASE}/app.html#admin/settings`);
      await page.reload();
      await page.waitForSelector('#app-main h1');
      await page.waitForTimeout(300);
      const inside = await page.evaluate((q) => { const b = document.querySelector(q).getBoundingClientRect(); const r = document.querySelector(`${q} [aria-current="page"]`).getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }, sc);
      check(inside, `a deep link scrolls the current item into view at ${name}`);
    }
    check(s.errors.length === 0, `no browser errors scrolling the menu at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }

  // the account menu: a popover above the button on a desktop, a sheet on a phone; the same rows
  for (const theme of ['light', 'dark']) {
    const d = await t.open(browser, { viewport: DESKTOP, theme });
    await t.useTheme(d.context, theme);
    await t.signIn(d.page, ADMIN);
    await d.page.waitForSelector('#app-main h1');
    const btn = d.page.locator('#rail button[aria-haspopup]').last();
    await btn.click();
    const menu = d.page.locator('body > [role="menu"]');
    await menu.waitFor();
    const labels = (await menu.locator('[role="menuitem"]').allInnerTexts()).map((x) => x.trim());
    check(labels[0] === 'Change Password' && labels.includes('Lock Screen') && labels.includes('Sign Out'), `the account menu lists its rows (${theme})`, labels.join(', '));
    check((await menu.locator('[role="separator"]').count()) >= 2, `the account menu has dividers between its groups (${theme})`);
    const mb = await menu.boundingBox();
    const bb = await btn.boundingBox();
    check(Math.round(mb.width) === 224 && mb.y + mb.height <= bb.y, `the account menu is 224 px wide and opens above the button (${theme})`);
    // the menu takes the focus a moment after it opens: wait for it, then press the key
    const focused = await d.page.waitForFunction(() => document.activeElement.textContent.trim() === 'Change Password', null, { timeout: 5000 }).then(() => true, () => false);
    check(focused, 'the first row has the focus');
    await d.page.keyboard.press('ArrowDown');
    check((await d.page.evaluate(() => document.activeElement.textContent.trim())) === 'Lock Screen', 'the arrow keys move through the rows');
    await t.shot(d.page, `account-menu-1440-${theme}`);
    await d.page.keyboard.press('Escape');
    check((await menu.count()) === 0 && (await d.page.evaluate(() => document.activeElement === document.querySelector('#rail button[aria-haspopup]'))), `Esc closes the account menu and returns to its button (${theme})`);
    await btn.click(); await menu.waitFor(); await d.page.mouse.click(800, 300);
    check((await menu.count()) === 0, `a click outside closes the account menu (${theme})`);
    check(d.errors.length === 0, `no browser errors at the account menu on a desktop (${theme})`, d.errors.join(' | '));
    await d.context.close();

    const p = await t.open(browser, { viewport: PHONE, theme });
    await t.useTheme(p.context, theme);
    await t.signIn(p.page, ADMIN);
    await p.page.waitForSelector('#app-main h1');
    await p.page.locator('#phone-header button[aria-haspopup]').click();
    const sheet = t.dialogOf(p.page);
    await sheet.waitFor();
    const text = await sheet.innerText();
    check(/Change Password/.test(text) && /Sign Out/.test(text) && /admin/.test(text), `the account menu is a sheet with the name and role on a phone (${theme})`);
    await t.shot(p.page, `account-menu-390-${theme}`);
    check(p.errors.length === 0, `no browser errors at the account menu on a phone (${theme})`, p.errors.join(' | '));
    await p.context.close();
  }
}

// ---- 4. The audit trail: sign in and sign out rows, and no password anywhere ----
async function auditChecks(db, dev) {
  section('The audit trail');
  const [rows] = await db.query('SELECT action, username, record_id, changes FROM audit_trail WHERE username = ? OR record_id = ? ORDER BY id', [dev.username, dev.username]);
  const actions = rows.map((r) => r.action);
  check(actions.includes('INSERT'), 'the new account is in the trail (INSERT)');
  check(actions.includes('SIGN IN'), 'its sign-in is in the trail (SIGN IN)');
  check(actions.includes('SIGN OUT'), 'its sign-out is in the trail (SIGN OUT)');
  check(actions.includes('LOCK') && actions.includes('UNLOCK'), 'the lock and unlock are in the trail');
  check(rows.some((r) => r.action === 'UPDATE' && JSON.stringify(r.changes).includes('Chose own password')), 'the forced change is in the trail, without the password');
  const [all] = await db.query('SELECT changes FROM audit_trail');
  const text = all.map((r) => JSON.stringify(r.changes || '')).join('\n');
  const leaked = [...secrets].filter((p) => p && text.includes(p));
  check(leaked.length === 0, 'no password this run used is anywhere in the audit trail');
  check(!/\$2[aby]\$/.test(text), 'no password hash is in the audit trail');
}

// ---- 5. No demo account in production ----
async function productionSeeds(db) {
  section('Seeding with NODE_ENV=production');
  // remove the demo account, seed as production, and look: the demo seeds must not bring it back
  await db.query("DELETE FROM users WHERE username = 'admin'");
  const env = { ...process.env, NODE_ENV: 'production', JWT_SECRET: `walkthrough-production-check-${TAG}-0123456789` };
  const out = execFileSync(process.execPath, ['migrate.js', 'seed'], { cwd: ROOT, env, encoding: 'utf8' });
  const [[demo]] = await db.query("SELECT COUNT(*) AS n FROM users WHERE username = 'admin'");
  check(Number(demo.n) === 0 && !out.includes('demo/'), 'no demo account after seeding with NODE_ENV=production');
  const [[roles]] = await db.query("SELECT COUNT(*) AS n FROM roles WHERE name IN ('Administrator', 'Developer')");
  check(Number(roles.n) === 2, 'the roles are seeded in production');
  // put the demo administrator back for the next walkthrough
  execFileSync(process.execPath, ['migrate.js', 'seed'], { cwd: ROOT, env: { ...process.env, NODE_ENV: 'development' }, encoding: 'utf8' });
  const [[back]] = await db.query("SELECT COUNT(*) AS n FROM users WHERE username = 'admin'");
  check(Number(back.n) === 1, 'development seeding brings the demo administrator back');
}

async function cleanup(db, dev) {
  if (!dev || !dev.username) return;
  await db.query('DELETE FROM users WHERE username = ?', [dev.username]);
}

async function main() {
  const started = Date.now();
  const db = await dbConnect();
  const browser = await t.launch();
  let dev = null;
  try {
    dev = await apiChecks(browser);
    if (dev.password) await developerJourney(browser, dev);
    await looks(browser);
    await menuFolding(browser);
    await menuScroll(browser);
    await auditChecks(db, dev);
    await productionSeeds(db);
  } finally {
    await browser.close();
    await cleanup(db, dev).catch(() => {});
    await db.end();
  }
  t.finish(started);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
