'use strict';

/*
 * What every walkthrough shares (from CIRERMS's walkthroughs): checks and their count, the 5-minute limit,
 * a browser context per layout and theme that collects browser errors, signing in, API calls from the page
 * (with the CSRF header the app sends), dialogs, toasts and the no-sideways-scroll check.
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

async function signIn(page, who) {
  await page.goto(`${BASE}/index.html`);
  await page.fill('#username', who.username);
  await page.fill('#password', who.password);
  await Promise.all([page.waitForURL(/app\.html/), page.click('#login-submit')]);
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
  check, section, finish, launch, shot, open, signIn, api, dialogOf, footBtn, noSideScroll, layoutIssues, layoutOk, useTheme,
  get failures() { return failures; },
};
