#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of accounts and security (WP1): enrolment in two-step sign-in and the recovery codes; signing in with a
 * code and with a recovery code (the same recovery code refused the second time); a wrong code; the lockout and
 * Unlock; Forgot Password (the code read from storage/mail/, a wrong code, an expired code, the same answer for an
 * unknown username, 2FA still asked afterwards); Reset 2FA forcing re-enrolment; re-authentication; the CSRF refusal;
 * the 403s; profile photos (JPEG, PNG and WebP made here, shown instead of the initials in the account button, the
 * account menu, Manage Users and the audit trail at 1440 and 390 px, light and dark; too large, SVG and a text file
 * named .jpg refused; square, resized, no EXIF; never served without a session or as a static file); 10 rows a page;
 * the "fewer than two administrators with 2FA" warning; and the audit rows of each, with no password, code, secret,
 * image or file name in any row or response.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/accounts-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots there; CHROME=<path> picks the browser. It reads .env for
 * the database and the mail folder, makes its own throw-away accounts (usernames wt1-<name>-<n>) through the API and
 * removes them, their photos and the admin's test photo when it ends. Every test image is drawn here; no real
 * person's photo is used. It prints its time and fails over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const MAIL_DIR = path.resolve(ROOT, process.env.MAIL_DIR || 'storage/mail');
const PHOTO_DIR = path.join(ROOT, 'storage', 'photos');
const ADMIN = { username: 'admin', password: 'Admin123' };
const TAG = String(Date.now()).slice(-6);
// every password, code, secret and file name this run sees; none may reach an audit row or a list response
const secrets = new Set([ADMIN.password, t.TOTP_SECRETS.admin]);
const made = [];

async function dbConnect() {
  return mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
}

/** Writes the code down as a secret in every form it could be written (spaced, bare, with or without the dash). */
function remember(value) {
  if (!value) return;
  const s = String(value);
  secrets.add(s);
  secrets.add(s.replace(/[\s-]+/g, ''));
}

// ---- test pictures, drawn here (never a real person's photo) ----
let JimpWithWebp = null;
async function jimp() {
  if (!JimpWithWebp) {
    const { createJimp } = await import('@jimp/core');
    const { defaultFormats, defaultPlugins } = await import('jimp');
    const webp = (await import('@jimp/wasm-webp')).default;
    JimpWithWebp = createJimp({ formats: [...defaultFormats, webp], plugins: defaultPlugins });
  }
  return JimpWithWebp;
}

async function picture(kind, { width = 480, height = 320, color = 0x3a6ea5ff } = {}) {
  const J = await jimp();
  const img = new J({ width, height, color });
  // a band so the crop has something to show
  img.scan(0, 0, width, Math.floor(height / 3), (x, y, idx) => { img.bitmap.data[idx] = 230; img.bitmap.data[idx + 1] = 160; img.bitmap.data[idx + 2] = 40; });
  const mime = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[kind];
  return img.getBuffer(mime);
}

/** A JPEG carrying an EXIF block with a GPS tag (and a marker string), to prove the stored photo has none of it. */
async function jpegWithGps() {
  const jpg = await picture('jpeg', { width: 600, height: 400, color: 0x5a8a3cff });
  const tiff = Buffer.alloc(44);
  tiff.write('II', 0, 'latin1');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8); // IFD0: one entry, the GPS IFD pointer
  tiff.writeUInt16LE(0x8825, 10); tiff.writeUInt16LE(4, 12); tiff.writeUInt32LE(1, 14); tiff.writeUInt32LE(26, 18);
  tiff.writeUInt32LE(0, 22);
  tiff.writeUInt16LE(1, 26); // the GPS IFD: GPSLatitudeRef = "N"
  tiff.writeUInt16LE(1, 28); tiff.writeUInt16LE(2, 30); tiff.writeUInt32LE(2, 32); tiff.write('N\0', 36, 'latin1');
  tiff.writeUInt32LE(0, 40);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from('OIS-GPS-MARKER', 'latin1')]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([(body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
  return Buffer.concat([jpg.slice(0, 2), app1, jpg.slice(2)]);
}

/** PUT the bytes from the page (with or without the CSRF header). */
const putBytes = (page, url, bytes, { csrf = true } = {}) => page.evaluate(async ({ url, b64, csrf }) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const headers = { 'Content-Type': 'application/octet-stream' };
  if (csrf) headers['X-Requested-With'] = 'ois';
  const res = await fetch(url, { method: 'PUT', credentials: 'same-origin', headers, body: bin });
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  return { status: res.status, body };
}, { url, b64: bytes.toString('base64'), csrf });

const rawGet = (page, url) => page.evaluate(async (u) => {
  const res = await fetch(u, { credentials: 'same-origin' });
  return { status: res.status, type: res.headers.get('content-type') || '', cache: res.headers.get('cache-control') || '', nosniff: res.headers.get('x-content-type-options') || '' };
}, url);

/** Is every avatar img under the selector a loaded picture? (true when at least one is) */
const photoShown = (page, sel) => page.evaluate((q) => {
  const imgs = [...document.querySelectorAll(q)].filter((img) => img.closest('[data-avatar]'));
  return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
}, sel);

// ---- accounts this run makes, as the administrator ----
async function makeAccount(page, name, { email = true } = {}) {
  const meta = await t.api(page, 'GET', '/api/users/meta');
  const developer = (meta.body?.data?.roles || []).find((r) => r.name === 'Developer');
  const username = `wt1-${name}-${TAG}`;
  const res = await t.api(page, 'POST', '/api/users', {
    username,
    fullName: `Walkthrough ${name[0].toUpperCase()}${name.slice(1)}`,
    email: email ? `${username}@ois.example` : '',
    roleId: developer.id,
  });
  const acct = { id: res.body?.data?.user?.id, username, password: res.body?.data?.oneTimePassword };
  remember(acct.password);
  made.push(acct);
  return acct;
}

/** A new account's setup through the API (from a page with no session of its own): own password, then enrolment. */
async function enrolByApi(page, acct, newPassword) {
  remember(newPassword);
  const first = await t.api(page, 'POST', '/api/auth/login', { username: acct.username, password: acct.password });
  await t.api(page, 'POST', '/api/auth/change-password', { currentPassword: acct.password, newPassword, confirmPassword: newPassword });
  const start = await t.api(page, 'POST', '/api/auth/enrol/start');
  const secret = String(start.body?.data?.key || '').replace(/\s+/g, '');
  remember(secret);
  const done = await t.api(page, 'POST', '/api/auth/enrol', { code: await t.totpCode(secret) });
  const codes = done.body?.data?.recoveryCodes || [];
  codes.forEach(remember);
  Object.assign(acct, { password: newPassword, totp: secret, codes });
  return { first, start, done };
}

/** The newest Forgot Password e-mail for the account, and the code in it. */
function mailedCode(username, afterMs) {
  if (!fs.existsSync(MAIL_DIR)) return null;
  const files = fs.readdirSync(MAIL_DIR).filter((f) => f.endsWith('.eml'))
    .map((f) => ({ f, at: fs.statSync(path.join(MAIL_DIR, f)).mtimeMs }))
    .filter((x) => x.at >= afterMs - 1000)
    .sort((a, b) => b.at - a.at);
  for (const { f } of files) {
    const text = fs.readFileSync(path.join(MAIL_DIR, f), 'utf8');
    if (!text.includes(`(${username})`)) continue;
    const m = /\n {4}(\d{3}) (\d{3})\r?\n/.exec(text);
    const subject = (/^Subject: (.*)$/m.exec(text) || [])[1] || '';
    if (m) return { code: `${m[1]}${m[2]}`, subject, file: f };
  }
  return null;
}

// ---- 1. Enrolment, a code, a recovery code, a wrong code ----
async function enrolment(browser, adminPage) {
  section('Enrolment and the recovery codes; signing in with a code and with a recovery code');
  const acct = await makeAccount(adminPage, 'enrol');
  check(acct.id && acct.password, 'an account is made with a one-time password');
  const newPassword = `Mine${TAG}x1`;
  remember(newPassword);

  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  const { page } = s;
  const step = await t.signIn(page, acct);
  check(step === 'password', 'a new account signs in to the "Choose Your Password" step, not the app');
  const early = await t.api(page, 'POST', '/api/auth/enrol/start');
  check(early.status === 403 && early.body?.error?.code === 'PASSWORD_CHANGE_REQUIRED', 'enrolment waits for the password (403 PASSWORD_CHANGE_REQUIRED)');
  await page.fill('#f-current', acct.password);
  await page.fill('#f-new', newPassword);
  await page.fill('#f-confirm', newPassword);
  await page.click('#login-submit');
  await page.locator('#login-form[data-step="enrol"]').waitFor({ timeout: 15000 });
  const blocked = await t.api(page, 'GET', '/api/dashboard/summary');
  check(blocked.status === 403 && blocked.body?.error?.code === 'TWO_FACTOR_SETUP_REQUIRED', 'no screen or route opens before enrolment (403 TWO_FACTOR_SETUP_REQUIRED)');
  check(await page.locator('#enrol-qr').evaluate((img) => img.complete && img.naturalWidth > 0), 'the enrolment step shows the QR picture');
  const key = (await page.textContent('#enrol-key')).replace(/\s+/g, '');
  check(/^[A-Z2-7]{32}$/.test(key), 'and the key as text (Base32, in groups of four)');
  remember(key);
  await t.shot(page, 'enrol-1440-light');
  await page.fill('#e-code', '000000');
  await page.click('#login-submit');
  await page.locator('#login-error').waitFor();
  check((await page.textContent('#login-error')).includes('not right'), 'a wrong first code does not turn 2FA on');
  await page.fill('#e-code', await t.totpCode(key));
  await page.click('#login-submit');
  await page.locator('#login-form[data-step="codes"]').waitFor({ timeout: 15000 });
  const codes = (await page.locator('[data-recovery-code]').allInnerTexts()).map((c) => c.trim());
  codes.forEach(remember);
  check(codes.length === 10 && new Set(codes).size === 10 && codes.every((c) => /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(c)), 'ten different recovery codes XXXX-XXXX are shown once');
  await t.shot(page, 'codes-1440-light');
  await page.click('#login-submit');
  check(await page.locator('#login-form[data-step="codes"]').isVisible(), 'Continue waits for "I have saved my recovery codes"');
  await page.check('#c-saved');
  await Promise.all([page.waitForURL(/app\.html/, { timeout: 15000 }), page.click('#login-submit')]);
  await page.waitForSelector('#app-main h1');
  check(true, 'then the app opens');
  Object.assign(acct, { password: newPassword, totp: key, codes });
  await s.context.close();

  // signing in again: the password, then the code (no session before the code)
  const s2 = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  const p2 = s2.page;
  await p2.goto(`${BASE}/index.html`);
  const first = await t.api(p2, 'POST', '/api/auth/login', { username: acct.username, password: acct.password });
  const cookies = await s2.context.cookies();
  check(first.status === 200 && first.body?.data?.step === '2fa' && !cookies.some((c) => c.name === 'ois_session'), 'the password alone opens no session: the 2FA step comes next');
  const me0 = await t.api(p2, 'GET', '/api/auth/me');
  check(me0.status === 401, 'and nothing is reachable before the code (401)');
  const wrong = await t.api(p2, 'POST', '/api/auth/login/verify', { code: '000000' });
  check(wrong.status === 422 && wrong.body?.error?.code === 'INVALID_CODE', 'a wrong code is refused (422 INVALID_CODE)');
  const noCsrf = await t.api(p2, 'POST', '/api/auth/login/verify', { code: '123456' }, { csrf: false });
  check(noCsrf.status === 403 && noCsrf.body?.error?.code === 'CSRF', 'the code step without X-Requested-With is refused (403 CSRF)');
  // the UI: code step, then the app
  await p2.goto(`${BASE}/index.html`);
  await p2.locator('#login-form[data-step="2fa"]').waitFor({ timeout: 10000 });
  check((await p2.textContent('#login-form')).includes(acct.username), 'a reload resumes the 2FA step, naming the account');
  await p2.fill('#l-code', '000000');
  await p2.click('#login-submit');
  await p2.locator('#login-error').waitFor();
  check((await p2.textContent('#login-error')).includes('Codes change every 30 seconds'), 'the page says a wrong code is not right');
  await p2.fill('#l-code', await t.totpCode(acct.totp));
  await Promise.all([p2.waitForURL(/app\.html/, { timeout: 15000 }), p2.click('#login-submit')]);
  check(true, 'the right code opens the app');
  const replay = await t.api(p2, 'POST', '/api/auth/confirm', { code: await (async () => {
    // the same code again, for the same time step, must be refused
    const otp = require('otplib');
    const step = Math.floor(Date.now() / 30000);
    return otp.generate({ secret: acct.totp, epoch: step * 30 });
  })() });
  check(replay.status === 422, 'a code already used is not accepted again');
  check(s2.errors.length === 0, 'no browser errors signing in with a code', s2.errors.join(' | '));
  await s2.context.close();

  // a recovery code: works once, and says how many are left
  const s3 = await t.open(browser, { viewport: PHONE, theme: 'dark' });
  await t.useTheme(s3.context, 'dark');
  const p3 = s3.page;
  await p3.goto(`${BASE}/index.html`);
  await p3.fill('#username', acct.username);
  await p3.fill('#password', acct.password);
  await p3.click('#login-submit');
  await p3.locator('#login-form[data-step="2fa"]').waitFor();
  await p3.click('#recovery-toggle');
  await p3.fill('#l-code', codes[0].toLowerCase());
  await p3.click('#login-submit');
  await p3.locator('[data-recovery-left]').waitFor({ timeout: 10000 });
  check((await p3.getAttribute('[data-recovery-left]', 'data-recovery-left')) === '9', 'a recovery code signs in, and the page says 9 are left');
  await t.shot(p3, 'recovery-left-390-dark');
  check(await t.noSideScroll(p3) && await t.layoutOk(p3), 'the recovery step holds the layout rules at 390 px, dark');
  await Promise.all([p3.waitForURL(/app\.html/, { timeout: 15000 }), p3.click('#login-submit')]);
  await s3.context.close();
  const s4 = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await s4.page.goto(`${BASE}/index.html`);
  await t.api(s4.page, 'POST', '/api/auth/login', { username: acct.username, password: acct.password });
  const again = await t.api(s4.page, 'POST', '/api/auth/login/verify', { recoveryCode: codes[0] });
  check(again.status === 422 && again.body?.error?.code === 'INVALID_CODE', 'the same recovery code is refused the second time');
  const second = await t.api(s4.page, 'POST', '/api/auth/login/verify', { recoveryCode: codes[1] });
  check(second.status === 200 && second.body?.data?.recoveryCodesLeft === 8, 'another recovery code works, and 8 are left');
  await s4.context.close();
  return acct;
}

// ---- 2. The lockout, and an administrator's Unlock ----
async function lockout(browser, adminPage) {
  section('The lockout after failed sign-ins, and Unlock');
  const acct = await makeAccount(adminPage, 'lock');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  const { page } = s;
  await page.goto(`${BASE}/index.html`);
  const unknown = await t.api(page, 'POST', '/api/auth/login', { username: `nobody-${TAG}`, password: 'Wrong123' });
  const wrongPw = await t.api(page, 'POST', '/api/auth/login', { username: acct.username, password: 'Wrong123' });
  check(unknown.status === 401 && wrongPw.status === 401 && unknown.body?.error?.message === wrongPw.body?.error?.message,
    'a wrong username and a wrong password get the same answer');
  let last = null;
  for (let i = 0; i < 4; i += 1) last = await t.api(page, 'POST', '/api/auth/login', { username: acct.username, password: `Wrong${i}x9` });
  check(last.status === 423 && last.body?.error?.code === 'ACCOUNT_LOCKED' && last.body?.error?.fields?.retryAfterSeconds > 800,
    'the fifth failure in a row locks the account for 15 minutes (423 ACCOUNT_LOCKED, with when it opens)');
  const right = await t.api(page, 'POST', '/api/auth/login', { username: acct.username, password: acct.password });
  check(right.status === 423, 'while locked even the right password is refused');
  await page.goto(`${BASE}/index.html`);
  await page.fill('#username', acct.username);
  await page.fill('#password', acct.password);
  await page.click('#login-submit');
  await page.locator('#login-error').waitFor();
  check(/locked until \d{2}:\d{2}/.test(await page.textContent('#login-error')), 'the sign-in page says when the account opens again');
  await t.shot(page, 'locked-1440-light');
  await s.context.close();

  // the administrator sees it locked and unlocks it from Manage Users
  await adminPage.goto(`${BASE}/app.html#admin/users`);
  await adminPage.waitForSelector('#app-main h1');
  await adminPage.fill('input[name="q"]', acct.username);
  const row = adminPage.locator('#app-main tbody tr', { hasText: acct.username });
  await row.waitFor({ timeout: 10000 });
  check((await row.innerText()).includes('Locked'), 'Manage Users shows the account as Locked');
  await row.click();
  const dlg = t.dialogOf(adminPage);
  await dlg.waitFor();
  check(/Locked after failed sign-ins until \d{2}:\d{2}/.test(await dlg.innerText()), 'its dialog says until when');
  await t.footBtn(dlg, 'Unlock').click();
  const confirm = t.dialogOf(adminPage);
  await t.footBtn(confirm, 'Unlock').click();
  await adminPage.waitForFunction(() => !document.querySelector('#overlay-root [role="dialog"]'), null, { timeout: 10000 });
  const s2 = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await s2.page.goto(`${BASE}/index.html`);
  const after = await t.api(s2.page, 'POST', '/api/auth/login', { username: acct.username, password: acct.password });
  check(after.status === 200, 'after Unlock the right password works again');
  await s2.context.close();
  return acct;
}

// ---- 3. Forgot Password ----
async function forgotPassword(browser, adminPage) {
  section('Forgot Password');
  const acct = await makeAccount(adminPage, 'forgot');
  const s0 = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await s0.page.goto(`${BASE}/index.html`);
  await enrolByApi(s0.page, acct, `Before${TAG}a1`);
  const openSession = await t.api(s0.page, 'GET', '/api/auth/me');
  check(openSession.status === 200, 'the account has an open session before the reset');

  const s = await t.open(browser, { viewport: PHONE, theme: 'light' });
  await t.useTheme(s.context, 'light');
  const { page } = s;
  await page.goto(`${BASE}/index.html`);
  const known = await t.api(page, 'POST', '/api/auth/forgot-password', { username: acct.username });
  const unknown = await t.api(page, 'POST', '/api/auth/forgot-password', { username: `nobody-${TAG}` });
  check(known.status === 200 && unknown.status === 200 && known.body?.data?.message === unknown.body?.data?.message,
    'the same answer for a real username and an unknown one');

  // the page: Send Code, then the code step
  const sentAt = Date.now();
  await page.click('#forgot-link');
  await page.locator('#login-form[data-step="forgot"]').waitFor();
  await page.fill('#p-user', acct.username);
  await page.click('#login-submit');
  await page.locator('#login-form[data-step="forgot-code"]').waitFor({ timeout: 10000 });
  check((await page.textContent('#login-form')).includes('You still need your 2FA code to sign in'), 'the page says 2FA is still needed to sign in');
  await t.shot(page, 'forgot-code-390-light');
  let mail = null;
  for (let i = 0; i < 20 && !mail; i += 1) { mail = mailedCode(acct.username, sentAt); if (!mail) await page.waitForTimeout(250); }
  check(mail && /^\d{6}$/.test(mail.code), 'the code is e-mailed (read from storage/mail/)');
  check(mail && !mail.subject.includes(mail.code), 'the code is not in the subject line');
  if (mail) remember(mail.code);
  const newPassword = `Reset${TAG}b2`;
  remember(newPassword);
  const wrongCode = String((Number(mail ? mail.code : 0) + 1) % 1000000).padStart(6, '0');
  const bad = await t.api(page, 'POST', '/api/auth/reset-password', { username: acct.username, code: wrongCode, newPassword, confirmPassword: newPassword });
  check(bad.status === 422 && bad.body?.error?.code === 'INVALID_CODE', 'a wrong code is refused');
  const db = await dbConnect();
  await db.query('UPDATE password_reset_codes SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE user_id = ? AND code_hash IS NOT NULL', [acct.id]);
  const expired = await t.api(page, 'POST', '/api/auth/reset-password', { username: acct.username, code: mail && mail.code, newPassword, confirmPassword: newPassword });
  check(expired.status === 422 && expired.body?.error?.code === 'INVALID_CODE', 'an expired code is refused (the same answer)');
  const [[stored]] = await db.query('SELECT COUNT(*) AS n FROM password_reset_codes WHERE user_id = ? AND code_hash = ?', [acct.id, mail && mail.code]);
  check(Number(stored.n) === 0, 'the code is never stored in clear (only its HMAC)');
  await db.end();

  // a new code, from the page, and the reset
  const again = Date.now();
  await page.click('text=Send a new code');
  await page.locator('#login-form[data-step="forgot"]').waitFor();
  await page.click('#login-submit');
  await page.locator('#login-form[data-step="forgot-code"]').waitFor({ timeout: 10000 });
  let mail2 = null;
  for (let i = 0; i < 20 && !mail2; i += 1) { mail2 = mailedCode(acct.username, again); if (!mail2 || mail2.code === (mail && mail.code)) { mail2 = null; await page.waitForTimeout(250); } }
  if (mail2) remember(mail2.code);
  await page.fill('#r-code', mail2 ? mail2.code : '');
  await page.fill('#r-new', newPassword);
  await page.fill('#r-confirm', newPassword);
  await page.click('#login-submit');
  await page.locator('#login-form[data-step="signin"]').waitFor({ timeout: 10000 });
  check(true, 'the right code resets the password and returns to Sign In');
  const ended = await t.api(s0.page, 'GET', '/api/auth/me');
  check(ended.status === 401, 'a reset ends every session of the account');
  const afterReset = await t.api(page, 'POST', '/api/auth/login', { username: acct.username, password: newPassword });
  check(afterReset.status === 200 && afterReset.body?.data?.step === '2fa', 'signing in afterwards still asks for the 2FA code');
  const reuse = await t.api(page, 'POST', '/api/auth/reset-password', { username: acct.username, code: mail2 && mail2.code, newPassword: `Other${TAG}c3`, confirmPassword: `Other${TAG}c3` });
  check(reuse.status === 422, 'the code works once');
  check(await t.noSideScroll(page) && await t.layoutOk(page), 'Forgot Password holds the layout rules at 390 px');
  check(s.errors.length === 0, 'no browser errors in Forgot Password', s.errors.join(' | '));
  await s.context.close();
  await s0.context.close();
  acct.password = newPassword;
  return acct;
}

// ---- 4. Reset 2FA ----
async function resetTwoFactor(browser, adminPage) {
  section('Reset 2FA forces re-enrolment');
  const acct = await makeAccount(adminPage, 'reset');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await s.page.goto(`${BASE}/index.html`);
  await enrolByApi(s.page, acct, `Enrol${TAG}d4`);
  const oldCodes = acct.codes.slice();
  check((await t.api(s.page, 'GET', '/api/auth/me')).status === 200, 'the account is signed in with 2FA on');

  // the administrator resets it from the account's dialog
  await adminPage.goto(`${BASE}/app.html#admin/users`);
  await adminPage.waitForSelector('#app-main h1');
  await adminPage.fill('input[name="q"]', acct.username);
  const row = adminPage.locator('#app-main tbody tr', { hasText: acct.username });
  await row.waitFor({ timeout: 10000 });
  check((await row.innerText()).includes('On'), 'Manage Users shows its 2FA as On');
  await row.click();
  const dlg = t.dialogOf(adminPage);
  await dlg.waitFor();
  await t.footBtn(dlg, 'Reset 2FA').click();
  const confirm = t.dialogOf(adminPage);
  check(/enrol again at their next sign-in/.test(await confirm.innerText()), 'the confirmation says they enrol again');
  await t.footBtn(confirm, 'Reset 2FA').click();
  await adminPage.waitForFunction(() => !document.querySelector('#overlay-root [role="dialog"]'), null, { timeout: 10000 });
  const off = await adminPage.waitForFunction((u) => [...document.querySelectorAll('#app-main tbody tr')].some((tr) => tr.innerText.includes(u) && /\bOff\b/.test(tr.innerText)), acct.username, { timeout: 10000 }).then(() => true).catch(() => false);
  check(off, 'its 2FA now shows Off');

  check((await t.api(s.page, 'GET', '/api/auth/me')).status === 401, 'Reset 2FA ends the account\'s sessions');
  const login = await t.api(s.page, 'POST', '/api/auth/login', { username: acct.username, password: acct.password });
  check(login.status === 200 && login.body?.data?.step === 'enrol', 'the next sign-in goes to enrolment');
  const blocked = await t.api(s.page, 'GET', '/api/dashboard/summary');
  check(blocked.status === 403 && blocked.body?.error?.code === 'TWO_FACTOR_SETUP_REQUIRED', 'and nothing else opens until it is done');
  const start = await t.api(s.page, 'POST', '/api/auth/enrol/start');
  const secret = String(start.body?.data?.key || '').replace(/\s+/g, '');
  remember(secret);
  check(secret && secret !== acct.totp, 'a new key is made');
  const done = await t.api(s.page, 'POST', '/api/auth/enrol', { code: await t.totpCode(secret) });
  (done.body?.data?.recoveryCodes || []).forEach(remember);
  check(done.status === 200 && (done.body?.data?.recoveryCodes || []).length === 10, 'enrolling again gives ten new recovery codes');
  acct.totp = secret;
  const s2 = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await s2.page.goto(`${BASE}/index.html`);
  await t.api(s2.page, 'POST', '/api/auth/login', { username: acct.username, password: acct.password });
  const old = await t.api(s2.page, 'POST', '/api/auth/login/verify', { recoveryCode: oldCodes[2] });
  check(old.status === 422, 'the old recovery codes no longer work');
  await s2.context.close();
  await s.context.close();
  return acct;
}

// ---- 5. Re-authentication ----
async function reauthentication(browser, acct) {
  section('Re-authentication');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'dark' });
  await t.useTheme(s.context, 'dark');
  const { page } = s;
  await t.signIn(page, acct, { fresh: true });
  await page.waitForSelector('#app-main h1');
  const wrong = await t.api(page, 'POST', '/api/auth/confirm', { password: 'not-mine-1' });
  check(wrong.status === 422 && wrong.body?.error?.code === 'WRONG_PASSWORD', 'a wrong password does not confirm');
  const db = await dbConnect();
  const [[before]] = await db.query("SELECT s.confirmed_at FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE u.username = ? AND s.ended_at IS NULL ORDER BY s.created_at DESC LIMIT 1", [acct.username]);
  check(before && before.confirmed_at === null, 'the session is not confirmed yet');
  // the shared dialog in js/shell/
  await page.evaluate(() => import('/js/shell/confirm-identity.js').then((m) => { window.wtConfirmed = m.confirmIdentity({ reason: 'A walkthrough check.' }); }));
  const dlg = t.dialogOf(page);
  await dlg.waitFor();
  await t.shot(page, 'confirm-identity-1440-dark');
  await dlg.locator('input[name="password"]').fill(acct.password);
  await t.footBtn(dlg, 'Confirm').click();
  check(await page.evaluate(() => window.wtConfirmed) === true, 'the shared dialog confirms with the password');
  const [[after]] = await db.query("SELECT s.confirmed_at FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE u.username = ? AND s.ended_at IS NULL ORDER BY s.created_at DESC LIMIT 1", [acct.username]);
  check(after && after.confirmed_at, 'POST /api/auth/confirm stamps user_sessions.confirmed_at');
  const withCode = await t.api(page, 'POST', '/api/auth/confirm', { code: await t.totpCode(acct.totp) });
  check(withCode.status === 200, 'a 2FA code confirms too');
  await db.end();

  // requireConfirmed (what the vault's reveal uses): refused without a fresh stamp, allowed with one
  const { requireConfirmed } = require('../../src/middleware/auth');
  const run = (ago) => new Promise((resolve) => requireConfirmed(15)({ user: { confirmedSecondsAgo: ago } }, {}, (err) => resolve(err ? err.code : 'ok')));
  check(await run(null) === 'REAUTH_REQUIRED' && await run(16 * 60) === 'REAUTH_REQUIRED' && await run(30) === 'ok',
    'requireConfirmed(15) refuses a session never or long ago confirmed (403 REAUTH_REQUIRED) and allows a recent one');
  check(s.errors.length === 0, 'no browser errors confirming', s.errors.join(' | '));
  await s.context.close();
}

// ---- 6. The 403s and the CSRF refusal ----
async function refusals(browser, devAcct, otherId) {
  section('The 403s and the CSRF refusal');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  const { page } = s;
  await t.signIn(page, devAcct);
  const tries = [
    await t.api(page, 'POST', `/api/users/${otherId}/reset-2fa`),
    await t.api(page, 'POST', `/api/users/${otherId}/unlock`),
    await t.api(page, 'POST', `/api/users/${otherId}/reset-password`),
    await t.api(page, 'GET', '/api/users'),
    await putBytes(page, `/api/users/${otherId}/photo`, await picture('png')),
    await t.api(page, 'DELETE', `/api/users/${otherId}/photo`),
  ];
  check(tries.every((r) => r.status === 403 && r.body?.error?.code === 'FORBIDDEN'), 'a Developer is refused (403) Reset 2FA, Unlock, Reset Password, the users list and another person\'s photo');
  const csrfPut = await putBytes(page, '/api/profile/photo', await picture('png'), { csrf: false });
  const csrfConfirm = await t.api(page, 'POST', '/api/auth/confirm', { password: devAcct.password }, { csrf: false });
  check(csrfPut.status === 403 && csrfPut.body?.error?.code === 'CSRF' && csrfConfirm.status === 403 && csrfConfirm.body?.error?.code === 'CSRF',
    'a change without X-Requested-With is refused (403 CSRF): a photo, re-authentication');
  await s.context.close();
}

/** A role that manages accounts and roles without full access: it never reaches the Administrators, nor beyond itself. */
async function limitedManager(browser, db, acct) {
  section('A role that manages accounts is not an administrator');
  const [role] = await db.query("INSERT INTO roles (name, description, full_access) VALUES ('Walkthrough Helpdesk', 'Accounts and roles only', 0)");
  await db.query("INSERT INTO role_privileges (role_id, privilege_id) SELECT ?, id FROM privileges WHERE screen IN ('admin.users', 'admin.roles', 'dashboard.home')", [role.insertId]);
  const [[was]] = await db.query('SELECT id, role_id FROM users WHERE username = ?', [acct.username]);
  const [[full]] = await db.query('SELECT id FROM roles WHERE full_access = 1 LIMIT 1');
  const [[admin]] = await db.query('SELECT id FROM users WHERE username = ?', [ADMIN.username]);
  await db.query('UPDATE users SET role_id = ? WHERE id = ?', [role.insertId, was.id]);
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 409, 422, 423]);
  const { page } = s;
  try {
    await t.signIn(page, acct);
    const tries = [
      await t.api(page, 'POST', '/api/users', { username: 'wt.root', fullName: 'Not Allowed', roleId: full.id }),
      await t.api(page, 'PUT', `/api/users/${admin.id}`, { fullName: 'Changed', email: 'changed@ois.example', roleId: full.id }),
      await t.api(page, 'POST', `/api/users/${admin.id}/reset-password`),
      await t.api(page, 'POST', `/api/users/${admin.id}/reset-2fa`),
      await t.api(page, 'POST', `/api/users/${admin.id}/deactivate`),
    ];
    check(tries.every((r) => r.status === 403 && r.body?.error?.code === 'ADMINISTRATORS_ONLY'), 'they can neither make an administrator nor change, reset or deactivate one (403)', tries.map((r) => r.status).join());
    const [[kept]] = await db.query('SELECT is_active, full_name, totp_enabled_at FROM users WHERE id = ?', [admin.id]);
    const [[{ made }]] = await db.query("SELECT COUNT(*) AS made FROM users WHERE username = 'wt.root'");
    check(kept.is_active && kept.full_name !== 'Changed' && kept.totp_enabled_at && !Number(made), 'and nothing was saved');
    const own = { 'admin.users': ['view', 'add', 'edit'], 'dashboard.home': ['view'] };
    const beyond = await t.api(page, 'POST', '/api/access/roles', { name: 'Walkthrough Beyond', privileges: { ...own, 'billing.invoices': ['view'] } });
    const raise = await t.api(page, 'PUT', `/api/access/roles/${role.insertId}`, { name: 'Walkthrough Helpdesk', privileges: { ...own, 'admin.roles': ['view', 'edit'], 'admin.audit': ['view'] } });
    check([beyond, raise].every((r) => r.status === 403 && r.body?.error?.code === 'BEYOND_OWN_ROLE'), 'they can give no role, their own included, a privilege they do not hold (403)', `${beyond.status} ${raise.status}`);
    const within = await t.api(page, 'POST', '/api/access/roles', { name: 'Walkthrough Within', privileges: { 'dashboard.home': ['view'] } });
    check(within.status === 201 || within.status === 200, 'one they hold is theirs to give', JSON.stringify(within.body));
    await page.goto(`${BASE}/app.html#admin/users`);
    await page.locator('tbody tr', { hasText: ADMIN.username }).first().click();
    const dlg = t.dialogOf(page);
    await dlg.waitFor();
    check(await t.footBtn(dlg, 'Close').count() === 1 && await t.footBtn(dlg, 'Reset Password').count() === 0 && await t.footBtn(dlg, 'Edit').count() === 0, 'an administrator\'s dialog offers them only Close');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Add Account' }).click();
    const names = await page.evaluate(async () => (await (await fetch('/api/users/meta')).json()).data.roles.length);
    await t.dialogOf(page).locator('.custom-dropdown-search').first().click();
    const offered = await page.locator('.custom-dropdown-item:visible').allInnerTexts();
    check(names > 1 && offered.length > 1 && !offered.some((x) => x.trim() === 'Administrator'), 'nor does Add Account offer them the Administrator role', offered.join(' | '));
  } finally {
    await db.query('UPDATE users SET role_id = ? WHERE id = ?', [was.role_id, was.id]);
    await db.query("DELETE FROM role_privileges WHERE role_id IN (SELECT id FROM roles WHERE name LIKE 'Walkthrough %')");
    await db.query("DELETE FROM roles WHERE name LIKE 'Walkthrough %'");
    await s.context.close();
  }
}

/** The sign-in page on a slow line: what is typed before its checks answer stays, and nothing is ever put in the address. */
async function slowSignIn(browser) {
  section('The sign-in page on a slow line; the account button');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  const { page } = s;
  await page.route('**/api/auth/status', async (r) => { await new Promise((done) => setTimeout(done, 700)); await r.continue(); });
  await page.goto(`${BASE}/index.html`);
  await page.fill('#username', 'someone');
  await page.fill('#password', 'typed-early-1');
  await page.waitForResponse('**/api/auth/login/ticket');
  await page.waitForTimeout(100);
  check(await page.inputValue('#username') === 'someone' && await page.inputValue('#password') === 'typed-early-1', 'what was typed before the page\'s checks answered is kept');
  await s.context.close();
  // before the script runs at all: the button waits, and the fields have no names to send
  const bare = await browser.newContext({ viewport: DESKTOP, javaScriptEnabled: false });
  const early = await bare.newPage();
  await early.goto(`${BASE}/index.html`);
  await early.fill('#username', 'someone');
  await early.fill('#password', 'typed-early-1');
  await early.press('#password', 'Enter');
  await early.waitForTimeout(200);
  check(await early.isDisabled('#login-submit') && new URL(early.url()).search === '', 'and before the script runs, Enter sends nothing: no password reaches the address');
  await bare.close();
  for (const [theme, viewport] of [['light', DESKTOP], ['dark', DESKTOP], ['light', PHONE], ['dark', PHONE]]) {
    const x = await t.open(browser, { viewport, theme });
    await t.useTheme(x.context, theme);
    await t.signIn(x.page, ADMIN);
    const mark = x.page.locator('[data-avatar="initials"].bg-sidebar-accent:visible').first();
    await mark.waitFor();
    const ratio = await mark.evaluate((el) => {
      const cs = getComputedStyle(el);
      if (cs.backgroundImage !== 'none') return 0;
      const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((n) => { const u = n / 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const [a, b] = [lum(cs.color), lum(cs.backgroundColor)].sort((m, n) => n - m);
      return (a + 0.05) / (b + 0.05);
    });
    check(ratio >= 4.5, `the account button's initials are readable at ${viewport.width} px, ${theme} (${ratio.toFixed(1)}:1)`);
    await x.context.close();
  }
}

// ---- 7. Profile photos: the API ----
async function photoApi(browser, adminPage, acct) {
  section('Profile photos: accepted, refused, stored, served');
  // the refusals below are on purpose: 413, 422, and 404 for a static path and a removed photo
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 413, 422]);
  const { page } = s;
  await t.signIn(page, acct, { fresh: true });

  const gps = await jpegWithGps();
  check(gps.includes(Buffer.from('Exif')) && gps.includes(Buffer.from('OIS-GPS-MARKER')), 'the test JPEG carries an EXIF block with a GPS tag');
  const set = await putBytes(page, '/api/profile/photo', gps);
  const person = set.body?.data?.person;
  check(set.status === 200 && person && /^\/api\/profile\/photo\/\d+\?v=\d+$/.test(person.photoUrl || ''), 'a person sets their own photo (a JPEG); the answer is { id, fullName, photoUrl }');
  const db = await dbConnect();
  const [[row]] = await db.query('SELECT photo_file FROM users WHERE id = ?', [acct.id]);
  check(row && /^[0-9a-f]{32}\.jpg$/.test(row.photo_file || ''), 'it is stored under a random name');
  if (row && row.photo_file) secrets.add(row.photo_file);
  const stored = row && row.photo_file ? fs.readFileSync(path.join(PHOTO_DIR, row.photo_file)) : Buffer.alloc(0);
  const J = await jimp();
  const decoded = stored.length ? await J.fromBuffer(stored) : null;
  check(decoded && decoded.width === 256 && decoded.height === 256, 'the stored file is a 256 × 256 square');
  check(stored.length && !stored.includes(Buffer.from('Exif')) && !stored.includes(Buffer.from('OIS-GPS-MARKER')) && !stored.includes(Buffer.from([0xff, 0xe1])),
    'and carries no EXIF: the GPS tag is gone');
  check(stored[0] === 0xff && stored[1] === 0xd8, 'it is a new JPEG');

  const served = await rawGet(page, person.photoUrl);
  check(served.status === 200 && served.type.startsWith('image/jpeg') && /private/.test(served.cache) && served.nosniff === 'nosniff',
    'GET /api/profile/photo/:id serves it to a signed-in person (image/jpeg, Cache-Control private, nosniff)');
  for (const kind of ['png', 'webp']) {
    const r = await putBytes(page, '/api/profile/photo', await picture(kind, { width: 300, height: 500, color: kind === 'png' ? 0x00aa5580 : 0x8844ccff }));
    check(r.status === 200 && r.body?.data?.person?.photoUrl && r.body.data.person.photoUrl !== person.photoUrl, `a ${kind.toUpperCase()} replaces it, with a new version in its URL`);
  }
  const [[after]] = await db.query('SELECT photo_file FROM users WHERE id = ?', [acct.id]);
  if (after && after.photo_file) secrets.add(after.photo_file);
  const files = fs.readdirSync(PHOTO_DIR);
  check(!files.includes(row.photo_file) && files.includes(after.photo_file), 'the old file is removed once the new one is saved: one file a person');

  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2 * 1024 * 1024 + 10, 7)]);
  const tooBig = await putBytes(page, '/api/profile/photo', big);
  check(tooBig.status === 413 && tooBig.body?.error?.code === 'PHOTO_TOO_LARGE', 'a file over 2 MB is refused (413 PHOTO_TOO_LARGE)');
  const svg = await putBytes(page, '/api/profile/photo', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'));
  check(svg.status === 422 && svg.body?.error?.code === 'PHOTO_TYPE', 'an SVG is refused (422 PHOTO_TYPE)');
  const textJpg = await page.evaluate(async () => {
    const file = new File(['just some words, not a picture'], 'holiday.jpg', { type: 'image/jpeg' });
    const res = await fetch('/api/profile/photo', { method: 'PUT', credentials: 'same-origin', headers: { 'X-Requested-With': 'ois', 'Content-Type': 'image/jpeg' }, body: file });
    return { status: res.status, body: await res.json() };
  });
  check(textJpg.status === 422 && textJpg.body?.error?.code === 'PHOTO_TYPE', 'a text file named .jpg (stated as image/jpeg) is refused: the type is read from the bytes');
  const broken = await putBytes(page, '/api/profile/photo', Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 3)]));
  check(broken.status === 422 && broken.body?.error?.code === 'PHOTO_UNREADABLE', 'a picture that will not decode is refused (422 PHOTO_UNREADABLE)');

  // never without a session, never as a static file
  const anon = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 404]);
  await anon.page.goto(`${BASE}/index.html`);
  const noSession = await rawGet(anon.page, `/api/profile/photo/${acct.id}`);
  check(noSession.status === 401, 'GET /api/profile/photo/:id without a session is refused (401)');
  const statics = [await rawGet(anon.page, `/photos/${after.photo_file}`), await rawGet(anon.page, `/storage/photos/${after.photo_file}`), await rawGet(page, `/storage/photos/${after.photo_file}`)];
  check(statics.every((r) => r.status === 404 && !r.type.startsWith('image/')), 'the file is not served as /photos/... or /storage/... (404), signed in or not');
  await anon.context.close();

  // an administrator changes another person's photo; a Developer cannot (refusals); remove gives the initials back
  const byAdmin = await putBytes(adminPage, `/api/users/${acct.id}/photo`, await picture('jpeg', { color: 0xaa3333ff }));
  check(byAdmin.status === 200 && byAdmin.body?.data?.person?.photoUrl, 'an administrator sets another person\'s photo (admin.users edit)');
  const [[byAdminRow]] = await db.query('SELECT photo_file FROM users WHERE id = ?', [acct.id]);
  if (byAdminRow && byAdminRow.photo_file) secrets.add(byAdminRow.photo_file);
  const list = await t.api(adminPage, 'GET', `/api/users?q=${acct.username}`);
  const listed = (list.body?.data || [])[0] || {};
  check(listed.photoUrl === byAdmin.body.data.person.photoUrl, 'the users list carries the person\'s photoUrl');
  const listText = JSON.stringify(list.body);
  check(!/data:image|base64|photo_file|\.jpg/.test(listText) && listText.length < 20000, 'no image bytes or file name in a list response');
  const removed = await t.api(page, 'DELETE', '/api/profile/photo');
  check(removed.status === 200 && removed.body?.data?.person?.photoUrl === null, 'remove gives the initials back (photoUrl null)');
  const gone = await rawGet(page, `/api/profile/photo/${acct.id}`);
  check(gone.status === 404, 'and the photo is no longer served (404)');
  const [[cleared]] = await db.query('SELECT photo_file FROM users WHERE id = ?', [acct.id]);
  check(cleared.photo_file === null && !fs.readdirSync(PHOTO_DIR).includes(byAdminRow.photo_file), 'the row and the file are both gone');
  await db.end();
  // the 404s of the static paths and the removed photo, and the refusals, were asked for; nothing else may appear
  const unexpected = s.errors.filter((e) => !/\/storage\/photos\/|\/photos\/|\/api\/profile\/photo\/|status of (401|403|404|413|422)/.test(e));
  check(unexpected.length === 0, 'no other browser errors with photos', unexpected.join(' | '));
  await s.context.close();
}

// ---- 8. Photos and pages at 1440 and 390 px, light and dark; 10 a page; the 2FA warning ----
async function looks(browser) {
  section('Photos on screen, Manage Users, the audit trail and the sign-in steps: 1440 and 390 px, light and dark');
  const kinds = ['jpeg', 'png', 'webp', 'jpeg'];
  const combos = [[DESKTOP, 'light'], [DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']];
  for (let i = 0; i < combos.length; i += 1) {
    const [viewport, theme] = combos[i];
    const name = `${viewport.width}-${theme}`;
    const phone = viewport.width < 700;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    const { page } = s;

    // the sign-in step and the 2FA step, before signing in
    await page.goto(`${BASE}/index.html`);
    check(await t.noSideScroll(page) && await t.layoutOk(page), `the sign-in page holds the layout rules at ${name}`);
    await t.shot(page, `signin-${name}`);
    await page.click('#forgot-link');
    await page.locator('#login-form[data-step="forgot"]').waitFor();
    check(await t.noSideScroll(page) && await t.layoutOk(page), `Forgot Password holds the layout rules at ${name}`);
    await t.shot(page, `forgot-${name}`);

    await t.signIn(page, ADMIN);
    await page.waitForSelector('#app-main h1');

    // My Photo from the account menu: choose a picture and save
    const accountBtn = phone ? page.locator('#phone-header button[aria-haspopup]') : page.locator('#rail button[aria-haspopup]').last();
    await accountBtn.click();
    await page.getByRole('menuitem', { name: 'My Photo' }).click();
    const dlg = t.dialogOf(page);
    await dlg.waitFor();
    await t.shot(page, `my-photo-${name}`);
    const kind = kinds[i];
    await dlg.locator('[data-photo-input]').setInputFiles({ name: `test.${kind === 'jpeg' ? 'jpg' : kind}`, mimeType: `image/${kind}`, buffer: await picture(kind, { color: [0x2266aaff, 0x22aa66ff, 0xaa6622ff, 0x6622aaff][i] }) });
    await dlg.locator('[data-photo-preview] img').waitFor();
    await t.footBtn(dlg, 'Save').click();
    await page.waitForFunction(() => !document.querySelector('#overlay-root [role="dialog"]'), null, { timeout: 10000 });
    const where = phone ? '#phone-header' : '#rail';
    await page.waitForFunction((q) => { const img = document.querySelector(`${q} [data-avatar] img`); return img && img.complete && img.naturalWidth > 0; }, where, { timeout: 10000 });
    check(await photoShown(page, `${where} [data-avatar] img`), `${kind.toUpperCase()}: the photo replaces the initials on the account button at ${name}`);
    await accountBtn.click();
    const menuSel = phone ? '#overlay-root [role="dialog"]' : 'body > [role="menu"]';
    await page.locator(menuSel).waitFor();
    await page.waitForTimeout(150);
    check(await photoShown(page, `${menuSel} [data-avatar] img`), `and in the account menu at ${name}`);
    await t.shot(page, `account-menu-photo-${name}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#overlay-root [role="dialog"]') && !document.querySelector('body > [role="menu"]'), null, { timeout: 5000 }).catch(() => {});

    // Manage Users: the warning, 10 a page, the photo in the list
    await page.goto(`${BASE}/app.html#admin/users`);
    await page.waitForSelector('#app-main h1');
    await page.waitForLoadState('networkidle');
    const list = await t.api(page, 'GET', '/api/users');
    check(list.body?.meta?.pageSize === 10 && list.body?.data?.length === Math.min(10, list.body?.meta?.total), `Manage Users is 10 a page (${list.body?.meta?.total} accounts, ${list.body?.meta?.totalPages} pages)`);
    const warn = page.locator('[data-two-factor-warning]');
    check(list.body?.meta?.adminsWithTwoFactor < 2 && await warn.isVisible() && /Fewer than two active administrators have 2FA/.test(await warn.innerText()),
      `the warning shows: fewer than two active administrators have 2FA, at ${name}`);
    const listSel = phone ? '#app-main .desk\\:hidden' : '#app-main table';
    await page.waitForFunction((q) => { const img = document.querySelector(`${q} [data-avatar] img`); return img && img.complete && img.naturalWidth > 0; }, listSel, { timeout: 10000 });
    check(await photoShown(page, `${listSel} [data-avatar] img`), `the photo shows in Manage Users at ${name}`);
    check(await t.noSideScroll(page) && await t.layoutOk(page), `Manage Users holds the layout rules at ${name}`, (await t.layoutIssues(page)).join(' | '));
    await t.shot(page, `users-${name}`);
    // another account's dialog (the administrator's own has only Close) and its Edit dialog with the Photo row
    if (phone) await page.locator('#app-main .desk\\:hidden button').nth(1).click();
    else await page.locator('#app-main tbody tr').nth(1).click();
    const acc = t.dialogOf(page);
    await acc.waitFor();
    check(await t.layoutOk(page), `the account's dialog holds the layout rules at ${name}`);
    await t.shot(page, `account-dialog-${name}`);
    const edit = t.footBtn(acc, 'Edit');
    check(await t.footBtn(acc, 'Reset 2FA').count() === 1 && await t.footBtn(acc, 'Reset Password').count() === 1, `another account's dialog offers Reset 2FA and Reset Password at ${name}`);
    if (await edit.count()) {
      await edit.click();
      const form = t.dialogOf(page);
      await form.locator('[data-photo-row]').waitFor();
      check(await t.layoutOk(page), `Edit Account with its Photo row holds the layout rules at ${name}`);
      await t.shot(page, `edit-account-${name}`);
      await page.keyboard.press('Escape');
    } else {
      await page.keyboard.press('Escape');
    }
    await page.waitForFunction(() => !document.querySelector('#overlay-root [role="dialog"]'), null, { timeout: 5000 }).catch(() => {});

    // the audit trail: the photo beside who did it
    await page.goto(`${BASE}/app.html#admin/audit`);
    await page.waitForSelector('#app-main h1');
    await page.waitForLoadState('networkidle');
    const auditSel = phone ? '#app-main .desk\\:hidden' : '#app-main table';
    await page.waitForFunction((q) => { const img = document.querySelector(`${q} [data-avatar] img`); return img && img.complete && img.naturalWidth > 0; }, auditSel, { timeout: 10000 });
    check(await photoShown(page, `${auditSel} [data-avatar] img`), `the photo shows in the audit trail at ${name}`);
    const auditList = await t.api(page, 'GET', '/api/audit');
    check(auditList.body?.meta?.pageSize === 10, 'the audit trail is 10 a page');
    check(await t.noSideScroll(page) && await t.layoutOk(page), `the audit trail holds the layout rules at ${name}`, (await t.layoutIssues(page)).join(' | '));
    await t.shot(page, `audit-${name}`);
    const roles = await t.api(page, 'GET', '/api/access/roles');
    if (roles.status === 200 && i === 0) check(roles.body?.meta?.pageSize === 10, 'Manage Roles is 10 a page');
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }

  // the setup steps and the 2FA step drawn at each size, with a throw-away account
  for (const [viewport, theme] of combos) {
    const name = `${viewport.width}-${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    const { page } = s;
    await page.goto(`${BASE}/index.html`);
    await page.fill('#username', 'lead1');
    await page.fill('#password', 'Lead1234');
    await page.click('#login-submit');
    await page.locator('#login-form[data-step="2fa"]').waitFor();
    check(await t.noSideScroll(page) && await t.layoutOk(page), `the 2FA step holds the layout rules at ${name}`);
    await t.shot(page, `2fa-${name}`);
    await page.click('#recovery-toggle');
    check(await t.layoutOk(page), `the recovery code step holds the layout rules at ${name}`);
    check(s.errors.length === 0, `no browser errors on the sign-in steps at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }
}

// ---- 9. The audit trail: a row for each, and no secret anywhere ----
async function auditChecks(db, fromId, accts) {
  section('The audit trail');
  const [rows] = await db.query('SELECT action, username, record_id, changes FROM audit_trail WHERE id > ? ORDER BY id', [fromId]);
  const has = (action, test = () => true) => rows.some((r) => r.action === action && test(JSON.stringify(r.changes || '')));
  check(has('SIGN IN FAILED', (c) => c.includes('wrong password')) && has('SIGN IN FAILED', (c) => c.includes('unknown username')), 'failed sign-ins are recorded (SIGN IN FAILED)');
  check(has('SIGN IN FAILED', (c) => c.includes('wrong 2FA code')) && has('SIGN IN FAILED', (c) => c.includes('wrong recovery code')), 'wrong codes and recovery codes are recorded');
  check(has('LOCKOUT', (c) => c.includes('Locked for 15 minutes')), 'the lockout is recorded (LOCKOUT)');
  check(has('UNLOCK', (c) => c.includes('unlocked by an administrator')), 'the administrator\'s Unlock is recorded');
  check(has('UPDATE', (c) => c.includes('Two-step sign-in') && c.includes('recovery codes issued')), 'turning 2FA on is recorded');
  check(has('SIGN IN', (c) => c.includes('Recovery code used (9 left)')), 'a sign-in with a recovery code is recorded, with how many are left');
  check(has('UPDATE', (c) => c.includes('Reset by an administrator: enrols again')), 'Reset 2FA is recorded');
  check(has('UPDATE', (c) => c.includes('Password reset by e-mailed code')), 'a Forgot Password reset is recorded');
  check(has('UPDATE', (c) => c.includes('Identity confirmed (password)')), 're-authentication is recorded');
  check(has('PHOTO_SET') && has('PHOTO_REMOVE'), 'setting and removing a photo are recorded (PHOTO_SET, PHOTO_REMOVE)');
  const photoRows = rows.filter((r) => r.action.startsWith('PHOTO_')).map((r) => JSON.stringify(r.changes || ''));
  check(photoRows.every((c) => !/\.jpg|storage|photos\/|[0-9a-f]{32}/.test(c)), 'a photo\'s rows say only whether a photo exists: no image, no path');
  const [all] = await db.query('SELECT username, record_id, changes FROM audit_trail');
  const text = all.map((r) => `${r.username} ${r.record_id} ${JSON.stringify(r.changes || '')}`).join('\n');
  const leaked = [...secrets].filter((v) => v && v.length >= 6 && text.includes(v));
  check(leaked.length === 0, 'no password, 2FA key, recovery code, reset code or photo file name is anywhere in the audit trail', leaked.length ? `${leaked.length} found` : '');
  check(!/\$2[aby]\$/.test(text), 'no hash is in the audit trail');
  // nor in a response
  const [[users]] = await db.query("SELECT COUNT(*) AS n FROM users WHERE totp_ciphertext IS NOT NULL AND username IN (?)", [accts.map((a) => a.username)]);
  check(Number(users.n) >= 1, 'the 2FA keys are stored encrypted');
  const [[plain]] = await db.query('SELECT COUNT(*) AS n FROM users WHERE CAST(totp_ciphertext AS CHAR) IN (?)', [accts.filter((a) => a.totp).map((a) => a.totp)]);
  check(Number(plain.n) === 0, 'never in clear');
  const [rc] = await db.query('SELECT code_hash FROM user_recovery_codes');
  check(rc.every((r) => /^\$2[aby]\$/.test(r.code_hash)) && !rc.some((r) => [...secrets].includes(r.code_hash)), 'recovery codes are kept only as hashes');
}

async function responsesCarryNoSecret(adminPage, accts) {
  section('No secret in a response');
  const answers = [
    await t.api(adminPage, 'GET', '/api/users'),
    await t.api(adminPage, 'GET', '/api/auth/me'),
    await t.api(adminPage, 'GET', '/api/audit'),
    ...await Promise.all(accts.map((a) => t.api(adminPage, 'GET', `/api/users/${a.id}`))),
  ];
  const text = answers.map((r) => JSON.stringify(r.body)).join('\n');
  const leaked = [...secrets].filter((v) => v && v.length >= 6 && v !== ADMIN.password && text.includes(v));
  check(leaked.length === 0 && !/totp|password_hash|code_hash|photo_file|recovery_code/i.test(text), 'no password, key, code, hash or file name in the users list, a user, /me or the audit trail');
}

async function cleanup(db, adminPage) {
  if (adminPage) await t.api(adminPage, 'DELETE', '/api/profile/photo').catch(() => {});
  const names = made.map((a) => a.username);
  if (!names.length) return;
  const [rows] = await db.query('SELECT photo_file FROM users WHERE username IN (?) AND photo_file IS NOT NULL', [names]);
  for (const r of rows) {
    try { fs.unlinkSync(path.join(PHOTO_DIR, r.photo_file)); } catch (_) { /* gone already */ }
  }
  await db.query('DELETE FROM users WHERE username IN (?)', [names]);
}

async function main() {
  const started = Date.now();
  const db = await dbConnect();
  const [[{ maxId }]] = await db.query('SELECT COALESCE(MAX(id), 0) AS maxId FROM audit_trail');
  const browser = await t.launch();
  let admin = null;
  try {
    admin = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
    await t.useTheme(admin.context, 'light');
    const signed = await t.signIn(admin.page, ADMIN);
    check(signed === 'app', 'the administrator signs in with the password and a 2FA code');
    const enrolled = await enrolment(browser, admin.page);
    const locked = await lockout(browser, admin.page);
    const forgot = await forgotPassword(browser, admin.page);
    const reset = await resetTwoFactor(browser, admin.page);
    await reauthentication(browser, enrolled);
    await refusals(browser, enrolled, locked.id);
    await limitedManager(browser, db, enrolled);
    await slowSignIn(browser);
    await photoApi(browser, admin.page, forgot);
    // enough accounts for a second page of Manage Users
    const total = (await t.api(admin.page, 'GET', '/api/users')).body?.meta?.total || 0;
    for (let i = total; i < 11; i += 1) await makeAccount(admin.page, `page${i}`, { email: false });
    await looks(browser);
    await auditChecks(db, maxId, [enrolled, locked, forgot, reset]);
    await responsesCarryNoSecret(admin.page, [enrolled, locked, forgot, reset]);
    check(admin.errors.length === 0, 'no browser errors in the administrator\'s window', admin.errors.join(' | '));
  } finally {
    await cleanup(db, admin && admin.page).catch((e) => console.error('cleanup:', e.message));
    await browser.close();
    await db.end();
  }
  t.finish(started);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
