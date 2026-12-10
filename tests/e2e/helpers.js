'use strict';

/*
 * What every walkthrough shares (from CIRERMS's walkthroughs): checks and their count, the 5-minute limit,
 * a browser context per layout and theme that collects browser errors, signing in, API calls from the page
 * (with the CSRF header the app sends), dialogs, toasts and the no-sideways-scroll check.
 *
 * Signing in (WP1): the password, then the 2FA code. The demo accounts' codes come from their fixed demo secrets
 * (src/db/seeds/demo/002_accounts.js); a code works once, so totpCode() never gives the same time step twice and
 * waits when it must. signIn() signs each account in through the sign-in page once and reuses that session in later
 * browser contexts while it is open, so a walkthrough does not wait 30 seconds for every new code.
 *   t.signIn(page, { username, password })   lands on the app (or on a setup step: its name is returned)
 *   t.apiSignIn(page, who)                   the same through the API from the page; resolves the verify answer
 *   t.finishSetup(page, { oneTime, password })   a new account's first sign-in on the page: its own password, then
 *                                            enrolment; resolves { secret, codes }
 *   t.totpCode(secret)                       a code for the secret that has not been used yet
 *
 *   const t = require('./helpers');
 *   t.check(ok, 'label');  ...  t.finish(started)   // prints the count and the time, exits non-zero on a failure
 *
 * Uses the Playwright installed on the machine (not a project dependency): run a walkthrough with
 *   NODE_PATH=$(npm root -g) node tests/e2e/<module>-walkthrough.js
 * CHROME=<path> uses that browser instead of Playwright's own.
 */
const fs = require('fs');
const path = require('path');
const otp = require('otplib');
const { TOTP_SECRETS } = require('../../src/db/seeds/demo/002_accounts.js');

require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const BASE = process.env.BASE || 'http://localhost:3000';
const SHOTS = process.env.SHOTS || '';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LIMIT_SECONDS = 300;

let failures = 0;
let passes = 0;

function check(ok, label, detail = '') {
  if (ok) {
    passes += 1;
    console.log(`  ok    ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? `: ${detail}` : ''}`);
  }
  return !!ok;
}

function section(title) {
  console.log(`\n${title}`);
}

function finish(started) {
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\n${passes} passed, ${failures} failed, ${seconds} s`);
  if (seconds > LIMIT_SECONDS) {
    console.log(`  FAIL  a walkthrough must run in 5 minutes at most: it took ${seconds} s`);
    failures += 1;
  }
  process.exit(failures ? 1 : 0);
}

function launch() {
  // eslint-disable-next-line global-require
  const { chromium } = require('playwright');
  return chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
}

async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

/**
 * A browser context in one layout and theme, collecting browser errors. `expected` lists the HTTP statuses the
 * walkthrough provokes on purpose (a 403 without the grant, a 423 on a locked session); any other error fails.
 */
async function open(browser, { viewport, theme }, expected = [401, 403, 422, 423]) {
  const phone = viewport.width < 700;
  const context = await browser.newContext({ viewport, colorScheme: theme, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
  const errors = [];
  const ok = new Set(expected);
  context.on('page', (p) => {
    p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    p.on('response', (r) => { if (r.status() === 404) errors.push(`404: ${r.url()}`); });
    p.on('console', (m) => {
      if (m.type() !== 'error') return;
      const status = Number((/status of (\d{3})/.exec(m.text()) || [])[1]);
      if (ok.has(status)) return;
      errors.push(`console: ${m.text()}`);
    });
  });
  const page = await context.newPage();
  return { context, page, errors, phone, theme, viewport };
}

// ---- 2FA codes: never the same time step twice for one secret (the server refuses a code used before). The steps
// used are kept in a file for a few minutes, so walkthroughs run one after another do not reuse a demo account's code.
const PERIOD = 30;
const STEPS_FILE = path.join(require('os').tmpdir(), 'ois-walkthrough-totp-steps.json');
const usedStep = new Map((() => {
  try {
    const kept = JSON.parse(fs.readFileSync(STEPS_FILE, 'utf8'));
    const fresh = Math.floor(Date.now() / 1000 / PERIOD) - 4;
    return Object.entries(kept).filter(([, v]) => v >= fresh);
  } catch (_) {
    return [];
  }
})());

async function totpCode(secret) {
  const now = () => Math.floor(Date.now() / 1000 / PERIOD);
  let step = Math.max(now(), (usedStep.get(secret) ?? -1) + 1);
  // the server takes the step before or after now: wait until this one is in reach
  while (step > now() + 1) await new Promise((r) => setTimeout(r, 1000));
  if (step < now() - 1) step = now();
  usedStep.set(secret, step);
  try { fs.writeFileSync(STEPS_FILE, JSON.stringify(Object.fromEntries(usedStep))); } catch (_) { /* this run only */ }
  return otp.generate({ secret, epoch: step * PERIOD });
}

const secretOf = (who) => who.totp || TOTP_SECRETS[who.username];

// ---- signing in, once per account and run ----
const sessions = new Map(); // username -> the ois_session cookie's value

async function sessionStillOpen(value) {
  try {
    const res = await fetch(`${BASE}/api/auth/status`, { headers: { Cookie: `ois_session=${value}` } });
    const body = await res.json();
    return !!(body && body.data && body.data.signedIn && !body.data.setupStep);
  } catch (_) {
    return false;
  }
}

async function keepSession(page, who) {
  const cookie = (await page.context().cookies()).find((c) => c.name === 'ois_session');
  if (cookie) sessions.set(who.username, cookie.value);
}

async function signIn(page, who, { fresh = false } = {}) {
  const kept = !fresh && sessions.get(who.username);
  if (kept && await sessionStillOpen(kept)) {
    await page.context().addCookies([{ name: 'ois_session', value: kept, url: BASE, httpOnly: true, sameSite: 'Strict' }]);
    await page.goto(`${BASE}/index.html`);
    await page.waitForURL(/app\.html/, { timeout: 10000 });
    return 'app';
  }
  sessions.delete(who.username);
  await page.goto(`${BASE}/index.html`);
  await page.fill('#username', who.username);
  await page.fill('#password', who.password);
  await page.click('#login-submit');
  const step = await page.waitForFunction(() => {
    if (/app\.html/.test(window.location.pathname)) return 'app';
    const f = document.querySelector('#login-form');
    const s = f && f.dataset.step;
    return s && s !== 'signin' ? s : (document.querySelector('#login-error') ? 'error' : false);
  }, null, { timeout: 15000 }).then((x) => x.jsonValue());
  if (step === '2fa') {
    await page.fill('#l-code', await totpCode(secretOf(who)));
    await Promise.all([page.waitForURL(/app\.html/, { timeout: 15000 }), page.click('#login-submit')]);
    await keepSession(page, who);
    return 'app';
  }
  if (step === 'app') await keepSession(page, who);
  return step;
}

/** Signs in through the API from the page (a page of the app must be open). Resolves the verify step's answer. */
async function apiSignIn(page, who) {
  const first = await api(page, 'POST', '/api/auth/login', { username: who.username, password: who.password });
  if (first.status !== 200 || first.body?.data?.step !== '2fa') return first;
  return api(page, 'POST', '/api/auth/login/verify', { code: await totpCode(secretOf(who)) });
}

/**
 * A new or reset account's first sign-in, on the sign-in page after the password: its own password (when asked),
 * then enrolment with the key the page shows, then the recovery codes. Resolves { secret, codes }.
 */
async function finishSetup(page, { oneTime, password }) {
  const form = page.locator('#login-form');
  await form.waitFor();
  if ((await form.getAttribute('data-step')) === 'password') {
    await page.fill('#f-current', oneTime);
    await page.fill('#f-new', password);
    await page.fill('#f-confirm', password);
    await page.click('#login-submit');
  }
  await page.locator('#login-form[data-step="enrol"]').waitFor({ timeout: 15000 });
  const secret = (await page.textContent('#enrol-key')).replace(/\s+/g, '');
  await page.fill('#e-code', await totpCode(secret));
  await page.click('#login-submit');
  await page.locator('#login-form[data-step="codes"]').waitFor({ timeout: 15000 });
  const codes = (await page.locator('[data-recovery-code]').allInnerTexts()).map((c) => c.trim());
  await page.check('#c-saved');
  await Promise.all([page.waitForURL(/app\.html/, { timeout: 15000 }), page.click('#login-submit')]);
  return { secret, codes };
}

/** A request from the page with its session cookie and, unless csrf is false, the app's CSRF header. */
const api = (page, method, url, data, { csrf = true } = {}) => page.evaluate(async ({ method, url, data, csrf }) => {
  const headers = {};
  if (data) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-Requested-With'] = 'ois';
  const res = await fetch(url, { method, credentials: 'same-origin', headers, body: data ? JSON.stringify(data) : undefined });
  let body = null;
  try { body = await res.json(); } catch (_) { body = null; }
  return { status: res.status, body };
}, { method, url, data, csrf });

const dialogOf = (page) => page.locator('#overlay-root [role="dialog"]').last();
const footBtn = (dlg, name) => dlg.locator('button:not([aria-pressed])').filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) });
const { layoutProblems } = require('../../scripts/checks/layout-rules');
/** The layout rules (scripts/checks/layout-rules.js): no broken words, no text in a sliver, nothing cut off. Returns the problems found (empty: it holds). */
const layoutIssues = (page) => page.evaluate(layoutProblems);
const layoutOk = async (page) => (await layoutIssues(page)).length === 0;
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

/** Sets the app's theme the way the toggle does, before the page draws. */
async function useTheme(context, theme) {
  await context.addInitScript((t) => { try { window.localStorage.setItem('ois-theme', t); } catch (_) { /* none */ } }, theme);
}

module.exports = {
  BASE, SHOTS, DESKTOP, PHONE,
  check, section, finish, launch, shot, open, signIn, apiSignIn, finishSetup, totpCode, forgetSession: (u) => sessions.delete(u),
  api, dialogOf, footBtn, noSideScroll, layoutIssues, layoutOk, useTheme, TOTP_SECRETS,
  get failures() { return failures; },
};
