#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the installable app (X1; from CIRERMS's own).
 *
 * The server: the manifest and its icons at their real sizes, its two colours equal to the design's tokens, both pages
 * linking it, the CSP no wider than manifest-src and worker-src 'self', sw.js sent fresh each time with its version and a
 * list of static files only (a PDF put under public/ is not in it), the version moving when a file's contents change.
 * Installable: Chromium finds nothing missing, and Download App shows in the account menu only while the browser offers it.
 * The worker's cache, after every page of the app was opened, a printout previewed, an export downloaded, a photo shown
 * and a secret revealed: the app's static files and nothing else, no demo secret in it, and no /api/ answer given by the
 * worker. Signing out drops anything else that is planted there, and keeps the app's own files.
 * The update banner after a new version: no reload by itself, Later, Reload in one tab leaving another as it is.
 * No network: the offline banner, Retry, a list that says the server cannot be reached and loads again when it is back,
 * a dialog half filled kept, the offline page and Try Again. At 1440 and 390 px, light and dark; the layout rules hold and
 * no browser errors.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000, from this folder (a file is added to public/ for a moment)
 *   NODE_PATH=$(npm root -g) node tests/e2e/installable-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It prints its time and fails
 * over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const path = require('path');
const { Jimp } = require('jimp');
const { DEMO_PLAINTEXTS } = require('../../scripts/vault/seed-demo');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ADMIN = { username: 'admin', password: 'Admin123' };
const PUBLIC = path.join(__dirname, '..', '..', 'public');
const NEW_FILE = path.join(PUBLIC, 'js', 'core', 'walkthrough-version.js');
const NEW_PDF = path.join(PUBLIC, 'walkthrough.pdf');
const UNREACHABLE = 'The Office Internal System cannot reach the server. Check your connection and try again.';
// cutting the network on purpose makes the browser report the requests that failed
const CUT = /net::ERR_(INTERNET_DISCONNECTED|FAILED)/;

const read = (file) => fs.readFileSync(path.join(PUBLIC, file), 'utf8');
const errorsOf = (s) => s.errors.filter((e) => !CUT.test(e));
const swText = async () => (await fetch(`${BASE}/sw.js`)).text();
const versionOf = (sw) => (/const VERSION = "([^"]+)"/.exec(sw) || [])[1];
const listOf = (sw) => JSON.parse(/const PRECACHE = (\[.*\]);/.exec(sw)[1]);

/** A new deployment: a file of the app that was not there, or holds something else. */
const deploy = () => fs.writeFileSync(NEW_FILE, `// ${Date.now()}\n`);
const cleanUp = () => [NEW_FILE, NEW_PDF].forEach((f) => fs.rmSync(f, { force: true }));

const controlled = (page) => page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).then(() => true, () => false);
/** What every cache of the app's address holds: { name: [path, ...] }. */
const held = (page) => page.evaluate(async () => {
  const out = {};
  for (const name of await caches.keys()) out[name] = (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname);
  return out;
});
const lookForUpdate = (page) => page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
const drawn = async (page) => {
  await page.locator('#app-main h1').first().waitFor({ timeout: 15000 });
  await page.waitForFunction(() => !/\bLoading\b/.test(document.getElementById('app-main').innerText), null, { timeout: 20000 });
};
const goTo = async (page, route) => {
  await page.evaluate((r) => { window.location.hash = `#${r}`; }, route);
  await page.waitForTimeout(60);
  await drawn(page);
};
const layout = async (page, what) => {
  const issues = await t.layoutIssues(page);
  check(issues.length === 0 && await t.noSideScroll(page), `the layout rules hold: ${what}`, JSON.stringify(issues).slice(0, 300));
};

/** Every page of the navigation that needs no record. */
const pagesOf = (page) => page.evaluate(async () => (await import('/js/core/nav.js')).PAGES.map((p) => p.pattern).filter((p) => !p.includes(':')));

// ---- 1. what the server sends ----
async function server(page) {
  section('The manifest, the icons, the headers and the worker');
  for (const file of ['index.html', 'app.html']) {
    const res = await fetch(`${BASE}/${file}`);
    const html = await res.text();
    check(html.includes('<link rel="manifest" href="/manifest.webmanifest" />') && html.includes('rel="apple-touch-icon"'), `${file} links the manifest and the Apple icon`);
    check(/no-cache/.test(res.headers.get('cache-control')), `${file} is asked for every time (no-cache)`);
  }

  const res = await fetch(`${BASE}/manifest.webmanifest`);
  const m = await res.json();
  check(/^application\/manifest\+json/.test(res.headers.get('content-type')), 'the manifest is served as application/manifest+json');
  check(m.name === 'Office Internal System' && m.short_name === 'OIS' && m.start_url === '/app.html' && m.scope === '/' && m.display === 'standalone', 'its name, short name, start page, scope and display');
  const tokens = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'design', 'tokens.css'), 'utf8');
  const token = (name) => `#${new RegExp(`--${name}: (\\d+) (\\d+) (\\d+);`).exec(tokens).slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  check(m.theme_color === token('sidebar') && m.background_color === token('background'), 'its two colours are the --sidebar and --background tokens', `${m.theme_color} ${m.background_color}`);
  for (const { src, sizes } of [...m.icons, { src: '/assets/icons/apple-touch-icon.png', sizes: '180x180' }]) {
    const size = await page.evaluate(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      return `${img.naturalWidth}x${img.naturalHeight}`;
    }, src);
    check(size === sizes, `${src} is ${sizes}`, size);
  }

  const csp = (await fetch(`${BASE}/app.html`)).headers.get('content-security-policy');
  check(/(^|;)\s*manifest-src 'self'(;|$)/.test(csp) && /(^|;)\s*worker-src 'self'(;|$)/.test(csp) && /(^|;)\s*script-src 'self'(;|$)/.test(csp), "the CSP: manifest-src, worker-src and script-src 'self', nothing wider", csp);

  const swRes = await fetch(`${BASE}/sw.js`);
  const sw = await swRes.text();
  check(/no-cache/.test(swRes.headers.get('cache-control')) && /javascript/.test(swRes.headers.get('content-type')), 'sw.js is a script sent with no-cache');
  const list = listOf(sw);
  check(versionOf(sw).startsWith(`${require('../../package.json').version}-`), 'its version is the package version and a hash', versionOf(sw));
  check(list.includes('/offline.html') && list.includes('/css/output.css') && list.includes('/js/core/pwa.js') && list.every((f) => fs.existsSync(path.join(PUBLIC, f))), `its list is the app's own files (${list.length})`);
  check(!list.some((f) => ['/app.html', '/index.html', '/sw.js', '/css/input.css'].includes(f)), 'the pages, the worker and the CSS source are not in the list');

  fs.writeFileSync(NEW_PDF, '%PDF-1.4');
  const withPdf = await swText();
  check(!withPdf.includes('walkthrough.pdf') && versionOf(withPdf) === versionOf(sw), 'a PDF put under public/ is not listed');
  const logo = path.join(PUBLIC, 'assets', 'logo.svg');
  const was = fs.statSync(logo);
  fs.utimesSync(logo, new Date(), new Date());
  check(versionOf(await swText()) === versionOf(sw), 'the same files uploaded again (a new time only) are the same version');
  fs.utimesSync(logo, was.atime, was.mtime);
  deploy();
  check(versionOf(await swText()) !== versionOf(sw), 'a file that changed gives a new version');
  cleanUp();
}

// ---- 2. installing ----
async function installing(s, name) {
  const { page, phone } = s;
  const openMenu = async () => {
    await page.locator(phone ? '#phone-header [aria-label="Account"]' : '#rail [aria-haspopup="menu"]').click();
    await page.locator('[role="menu"] [role="menuitem"]').first().waitFor();
    return (await page.locator('[role="menu"] [role="menuitem"]').allInnerTexts()).map((x) => x.trim());
  };
  // the browser may make its own offer (over localhost it can): it is used up first, so the walkthrough's own is the only one
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  check(!(await openMenu()).includes('Download App'), `no Download App while the browser offers nothing (${name})`);
  await page.waitForTimeout(80);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const offer = new Event('beforeinstallprompt', { cancelable: true });
    offer.prompt = () => { window.wtPrompted = true; };
    offer.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(offer);
  });
  await page.waitForTimeout(300);
  const labels = await openMenu();
  const at = labels.indexOf('Download App');
  check(/^(Dark|Light) Mode$/.test(labels[at - 2]) && labels[at - 1] === 'User Guide' && labels[at + 1] === 'Sign Out', `with an offer, Download App is under User Guide, in the group before Sign Out (${name})`, labels.join(' | '));
  await page.waitForTimeout(300);
  await layout(page, `the account menu (${name})`);
  await t.shot(page, `account-menu-${s.viewport.width}-${s.theme}`);
  await page.getByRole('menuitem', { name: 'Download App' }).click();
  check(await page.evaluate(() => window.wtPrompted === true), `Download App asks the browser to install (${name})`);
  await page.waitForTimeout(300);
}

async function installable(s) {
  section('Installable in Chromium');
  const cdp = await s.context.newCDPSession(s.page);
  const { errors } = await cdp.send('Page.getAppManifest');
  check(errors.length === 0, 'Chromium reads the manifest without a problem', JSON.stringify(errors));
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // a Playwright context is a private window, where Chromium never installs: that is the only thing it may name
  const missing = installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  check(missing.length === 0, 'and names nothing missing to install the app', JSON.stringify(missing));
  await cdp.detach();
  await installing(s, '1440 light');
}

// ---- 3. what the worker holds after the whole app was used ----
async function wholeApp(s) {
  section('The cache after every page, a printout, an export, a photo and a secret');
  const { page } = s;
  const answers = [];
  page.on('response', (r) => { if (new URL(r.url()).pathname.startsWith('/api/')) answers.push(r.fromServiceWorker()); });

  const routes = await pagesOf(page);
  const project = (await t.api(page, 'GET', '/api/projects?page=1')).body.data[0];
  const serverRow = (await t.api(page, 'GET', '/api/hosting/servers?page=1')).body?.data?.[0];
  const all = [...routes, `projects/${project.id}`, ...(serverRow ? [`servers/${serverRow.id}`] : [])];
  for (const route of all) await goTo(page, route);
  check(all.length > 25, `every page of the app opened (${all.length})`);

  // a photo: put on the account, drawn by the page
  const me = (await t.api(page, 'GET', '/api/auth/me')).body.data.user;
  const png = (await new Jimp({ width: 300, height: 300, color: 0x336699ff }).getBuffer('image/png')).toString('base64');
  const photo = await page.evaluate(async (b64) => {
    const res = await fetch('/api/profile/photo', { method: 'PUT', credentials: 'same-origin', headers: { 'X-Requested-With': 'ois', 'Content-Type': 'application/octet-stream' }, body: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) });
    return res.status;
  }, png);
  const photoUrl = (await t.api(page, 'GET', '/api/auth/me')).body.data.user.photoUrl;
  const shown = await page.evaluate(async (url) => { const i = new Image(); i.src = url; await i.decode(); return i.naturalWidth; }, photoUrl);
  check(photo === 200 && /^\/api\/profile\/photo\//.test(photoUrl) && shown > 0, 'a profile photo is put on the account and shown', `${photo} ${photoUrl} ${me.username}`);

  // a printout in the preview, and an export
  await goTo(page, 'works-done');
  const [pdf] = await Promise.all([
    page.waitForResponse((r) => /\/print/.test(r.url()), { timeout: 60000 }),
    page.getByRole('button', { name: 'Print', exact: true }).first().click(),
  ]);
  check(pdf.status() === 200 && /application\/pdf/.test(pdf.headers()['content-type']), 'a printout opens in the preview');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  const exported = await page.evaluate(async () => {
    const res = await fetch('/api/projects/export?format=xlsx', { credentials: 'same-origin' });
    return `${res.status} ${(await res.blob()).size > 1000}`;
  });
  check(exported === '200 true', 'an export downloads', exported);

  // a secret revealed
  const secret = (await t.api(page, 'GET', '/api/vault/secrets?page=1')).body?.data?.[0];
  await t.api(page, 'POST', '/api/auth/confirm', { password: ADMIN.password, code: await t.totpCode(t.TOTP_SECRETS.admin) });
  const revealed = secret && await t.api(page, 'POST', `/api/vault/secrets/${secret.id}/reveal`);
  check(revealed && revealed.status === 200, 'a secret is revealed', JSON.stringify([secret && secret.id, revealed && revealed.status]));

  const now = await held(page);
  const names = Object.keys(now);
  const list = listOf(await swText());
  check(names.length === 1 && names[0] === `ois-static-${versionOf(await swText())}`, 'one cache, named for the version', names.join(', '));
  const extra = Object.values(now).flat().filter((p) => !list.includes(p));
  check(Object.values(now).flat().length === list.length && extra.length === 0, `it holds the app's ${list.length} static files and nothing else`, extra.join(', '));
  check(!Object.values(now).flat().some((p) => /^\/api\/|\.(pdf|xlsx|csv)$/i.test(p)), 'no /api/ answer, photo, PDF or export');
  check(answers.length > 40 && answers.every((x) => x === false), `none of the ${answers.length} /api/ answers came from the worker`);
  const leaked = await page.evaluate(async (secrets) => {
    const found = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) {
        const text = await (await cache.match(req)).text();
        if (secrets.some((v) => text.includes(v))) found.push(req.url);
      }
    }
    return found;
  }, [...DEMO_PLAINTEXTS]);
  check(leaked.length === 0, 'and no demo secret is in it', leaked.join(', '));
  await t.api(page, 'DELETE', '/api/profile/photo');
}

// ---- 4. a new version ----
async function update(s, name, { full = false } = {}) {
  const { page, context } = s;
  const banner = page.locator('#update-banner');
  const other = full ? await context.newPage() : null;
  if (other) {
    await other.goto(`${BASE}/app.html#clients`);
    await drawn(other);
    await other.evaluate(() => { window.wtSame = true; });
    await page.bringToFront();
  }
  await page.evaluate(() => { window.wtSame = true; });
  check(await banner.count() === 0, `no update banner before a new version (${name})`);
  deploy();
  await lookForUpdate(page);
  await banner.waitFor({ timeout: 15000 });
  check((await banner.innerText()).includes('A new version of the Office Internal System is ready.'), `a new version shows the update banner (${name})`);
  await layout(page, `the update banner (${name})`);
  await t.shot(page, `update-banner-${s.viewport.width}-${s.theme}`);
  await page.waitForTimeout(700);
  check(await page.evaluate(() => window.wtSame === true), `the app does not reload itself (${name})`);
  if (full) {
    await banner.getByRole('button', { name: 'Later' }).click();
    check(await banner.count() === 0, 'Later hides it');
    await page.reload();
    await banner.waitFor({ timeout: 15000 });
    check(true, 'it shows again when the app is opened again, the old version still running');
    check(Object.keys(await held(page)).length === 2, 'the new version waits beside the old one');
    await page.evaluate(() => { window.wtSame = true; });
    // the session lock covers it with everything else
    await page.evaluate(async () => (await import('/js/shell/lock.js')).lockScreen('manual'));
    await page.locator('#lock').waitFor({ state: 'visible' });
    check(await banner.evaluate((b) => b.inert && b.classList.contains('invisible')), 'a locked session hides the banner too');
    await page.fill('#lock-pass', ADMIN.password);
    await page.keyboard.press('Enter');
    await page.locator('#lock').waitFor({ state: 'hidden' });
  }
  await Promise.all([page.waitForEvent('load', { timeout: 15000 }), banner.getByRole('button', { name: 'Reload' }).click()]);
  await drawn(page);
  const names = Object.keys(await held(page));
  check(await page.evaluate(() => window.wtSame === undefined) && names.length === 1 && names[0] === `ois-static-${versionOf(await swText())}`, `Reload opens the new version, and the old cache is gone (${name})`, names.join(', '));
  check(await banner.count() === 0, `and the banner with it (${name})`);
  if (other) {
    check(await other.evaluate(() => window.wtSame === true), 'the other open tab was not reloaded');
    const otherBanner = other.locator('#update-banner');
    check(await otherBanner.isVisible(), 'it has its own banner');
    await other.bringToFront();
    await Promise.all([other.waitForEvent('load', { timeout: 15000 }), otherBanner.getByRole('button', { name: 'Reload' }).click()]);
    await drawn(other);
    check(await other.evaluate(() => window.wtSame === undefined), 'and its Reload works too');
    await other.close();
    await page.bringToFront();
  }
}

// ---- 5. no network ----
async function offline(s, name, { full = false } = {}) {
  const { page, context } = s;
  const banner = page.locator('#offline-banner');
  await goTo(page, 'dashboard');
  check(await banner.isHidden(), `no offline banner while online (${name})`);
  await context.setOffline(true);
  await banner.waitFor({ state: 'visible', timeout: 5000 });
  check((await banner.innerText()).includes('You are offline. Changes cannot be saved until the connection returns.'), `the offline banner shows (${name})`);

  // a list that cannot load; its screen's own script comes from the worker
  await page.evaluate(() => { window.location.hash = '#servers'; });
  await page.locator('#app-main :text("Could Not Load the List"):visible').first().waitFor({ timeout: 10000 });
  const text = await page.locator('#app-main').innerText();
  check(text.includes(UNREACHABLE) && !/Failed to fetch|No Servers|Nothing Found/i.test(text), `a list says the server cannot be reached, and never looks empty (${name})`);
  await layout(page, `offline in the app (${name})`);
  await t.shot(page, `offline-banner-${s.viewport.width}-${s.theme}`);
  await banner.getByRole('button', { name: 'Retry' }).click();
  await page.locator('#toast-root [role="alert"]', { hasText: UNREACHABLE }).first().waitFor({ timeout: 5000 });
  check(await banner.isVisible(), `Retry with no network says so, and the banner stays (${name})`);
  await context.setOffline(false);
  await banner.waitFor({ state: 'hidden', timeout: 5000 });
  await page.waitForFunction(() => !/Could Not Load|Loading/.test(document.getElementById('app-main').innerText), null, { timeout: 10000 });
  check(true, `the network back: the banner goes and the list loads by itself (${name})`);

  if (full) {
    // every page of the app, opened with no network: each says so, none looks empty or keeps loading
    const routes = await pagesOf(page);
    await context.setOffline(true);
    const wrong = [];
    for (const route of [...routes.filter((r) => r !== 'servers'), 'servers']) {
      await page.evaluate((r) => { window.location.hash = `#${r}`; }, route);
      const says = await page.waitForFunction((u) => { const x = document.getElementById('app-main').innerText; return x.includes(u) && !/\bLoading\b/.test(x); }, UNREACHABLE, { timeout: 4000 }).then(() => true, () => false);
      if (!says) wrong.push(route);
    }
    check(wrong.length === 0, `every page (${routes.length}) says the server cannot be reached`, wrong.join(', '));
    await page.evaluate(() => { window.location.hash = '#projects'; });
    await page.locator('#app-main [data-load-failed]').waitFor({ timeout: 5000 });
    await context.setOffline(false);
    await page.locator('#app-main h1', { hasText: 'Projects' }).waitFor({ timeout: 10000 });
    check(true, 'a whole page that could not open draws again when the network is back');

    // half typed in a dialog: nothing takes it away
    await goTo(page, 'clients');
    await page.getByRole('button', { name: /^(Add|New) Client$/ }).first().click();
    const field = t.dialogOf(page).locator('input:not([type="hidden"])').first();
    await field.fill('Half typed');
    await context.setOffline(true);
    await banner.waitFor({ state: 'visible', timeout: 5000 });
    // the browser still says offline while the server answers: only Retry can tell
    await page.evaluate(() => { window.wtFetch = window.fetch; window.fetch = async () => new Response('{"data":{}}', { status: 200, headers: { 'Content-Type': 'application/json' } }); });
    await banner.getByRole('button', { name: 'Retry' }).evaluate((b) => b.click());
    await banner.waitFor({ state: 'hidden', timeout: 5000 });
    check(await field.inputValue() === 'Half typed', 'Retry that reaches the server hides the banner and keeps a dialog half filled');
    await page.evaluate(() => { window.fetch = window.wtFetch; });
    await context.setOffline(false);
    await page.waitForTimeout(300);
    check(await field.inputValue() === 'Half typed', 'and so does the network coming back');
    await page.reload();
    await drawn(page);
  }

  // the app opened with no network
  await context.setOffline(true);
  await page.goto(`${BASE}/app.html`).catch(() => null);
  await page.getByRole('heading', { name: 'You Are Offline' }).waitFor({ timeout: 10000 });
  const look = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    logo: document.querySelector('img').naturalWidth > 0,
    styled: getComputedStyle(document.querySelector('main')).display === 'flex',
  }));
  check(look.theme === s.theme && look.logo && look.styled, `the offline page opens, drawn from the cache (${name})`, JSON.stringify(look));
  await layout(page, `the offline page (${name})`);
  await t.shot(page, `offline-page-${s.viewport.width}-${s.theme}`);
  await page.getByRole('button', { name: 'Try Again' }).click();
  await page.waitForTimeout(500);
  check(await page.getByRole('heading', { name: 'You Are Offline' }).isVisible(), `Try Again with no network stays there (${name})`);
  await context.setOffline(false);
  await drawn(page);
  check(new URL(page.url()).pathname === '/app.html', `the network back: the app opens by itself (${name})`);
}

// ---- 6. signing out ----
async function signingOut(s) {
  section('Signing out');
  const { page } = s;
  const before = Object.values(await held(page)).flat().length;
  await page.evaluate(async () => {
    const [name] = await caches.keys();
    await (await caches.open(name)).put('/api/profile/photo/1', new Response('planted'));
    await (await caches.open('someone')).put('/anything', new Response('planted'));
  });
  await page.locator('#rail [aria-haspopup="menu"]').click();
  await Promise.all([page.waitForURL(/index\.html/, { timeout: 10000 }), page.getByRole('menuitem', { name: 'Sign Out' }).click()]);
  t.forgetSession(ADMIN.username);
  const after = await held(page);
  check(Object.keys(after).length === 1 && Object.values(after).flat().length === before && !Object.values(after).flat().includes('/api/profile/photo/1'), 'what was planted in the caches is gone, and the app\'s own files are kept', JSON.stringify(Object.keys(after)));
  check((await t.api(page, 'GET', '/api/auth/me')).status === 401, 'and the session has ended');
}

(async () => {
  const started = Date.now();
  cleanUp();
  const browser = await t.launch();
  try {
    for (const [viewport, theme] of [[DESKTOP, 'light'], [DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
      const name = `${viewport.width} ${theme}`;
      const first = viewport === DESKTOP && theme === 'light';
      const s = await t.open(browser, { viewport, theme });
      await t.useTheme(s.context, theme);
      await t.signIn(s.page, ADMIN);
      await drawn(s.page);
      if (first) await server(s.page);
      section(`The app at ${name}`);
      check(await controlled(s.page), `the service worker runs the page (${name})`);
      if (first) {
        await installable(s);
        await wholeApp(s);
        section('A new version, and no network');
      } else {
        await installing(s, name);
      }
      await update(s, name, { full: first });
      await offline(s, name, { full: first });
      if (first) await signingOut(s);
      const errors = errorsOf(s);
      check(errors.length === 0, `no browser errors (${name})`, errors.join(' | '));
      await s.context.close();
      cleanUp();
    }
  } catch (err) {
    check(false, 'the walkthrough ran to its end', err.stack || err.message);
  } finally {
    cleanUp();
  }
  await browser.close();
  t.finish(started);
})();
