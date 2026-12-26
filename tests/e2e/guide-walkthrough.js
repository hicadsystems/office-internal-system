#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the User Guide (G1).
 *
 * The chapters: npm run guide:check passes. The cut: Getting Started for an Administrator and for a Developer (the
 * administrators' tip reaches the Administrator only), and, on sample chapters written here with each account's real
 * privileges, no administration or billing chapter for the Developer, steps numbered again, links made plain. Through the
 * API: the search (2 characters, at most 10 results), the pictures (only the ones in the reader's chapters, in both
 * themes), the PDF book (cover, contents with page numbers, the reader's own cut), and nothing without signing in.
 * On screen: the account menu and Ctrl K open the guide, the chapters, a part at its place, the search, a picture that
 * follows the theme and the device, Back to Guide to the same step, the Ctrl+H panel (beside the page, following it,
 * staying at its step, closing; the menu folding below 1600 px; over the page at 1024 px; never on a phone), the book in the
 * preview with pages. Desktop light, then desktop dark and the phone in both themes.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/guide-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It writes nothing.
 */
const path = require('path');
const { spawnSync } = require('child_process');
const t = require('./helpers');
const { parseChapter } = require('../../src/modules/guide/guide.format');
const { cutAll } = require('../../src/modules/guide/guide.cut');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const ADMIN = { username: 'admin', password: 'Admin123' };
const DEV = { username: 'dev1', password: 'Dev12345' };
const ADMIN_TIP = 'You are an administrator, so people will ask you for this.';

const SAMPLES = {
  'projects.md': `---
title: Projects
summary: Sample.
order: 10
module: projects
---

## Projects {#projects-list-page screen=projects.list}

Open [Rates](#billing/rates) or [Projects](#projects). See [the invoices](#billing-invoices-page).

1. One.
2. {needs="billing.rates edit"} Two, for the Administrator.
3. Three.
`,
  'billing.md': `---
title: Billing
summary: Sample.
order: 20
module: invoices
---

## Invoices {#billing-invoices-page screen=billing.invoices}

Words.
`,
  'administration.md': `---
title: Administration
summary: Sample.
order: 30
module: users
---

## Manage Users {#administration-users-page screen=admin.users}

Words.
`,
};

/** Every word a cut or a chapter holds, for "it is nowhere in it". */
const wordsOf = (v) => JSON.stringify(v);

/** GET outside the page (a 404 or 401 asked for on purpose is no browser error). */
async function get(page, url) {
  const res = await page.context().request.get(`${BASE}${url}`);
  const bytes = await res.body();
  let json = null;
  try { json = JSON.parse(bytes.toString('utf8')); } catch (_) { json = null; }
  return { status: res.status(), headers: res.headers(), bytes, json };
}

async function readPdf(bytes) {
  const pdfjs = await import(path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build', 'pdf.mjs'));
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    pages.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' '));
  }
  await doc.destroy();
  return pages;
}

function chapters() {
  section('The chapters');
  const run = spawnSync(process.execPath, ['scripts/guide/check.js'], { cwd: ROOT, encoding: 'utf8' });
  check(run.status === 0, 'npm run guide:check passes', `${run.stdout}${run.stderr}`.trim().slice(0, 600));
}

async function theCut(admin, dev) {
  section('The cut: an Administrator and a Developer');
  const parsed = Object.entries(SAMPLES).map(([file, text]) => parseChapter(text, file));
  check(parsed.every((p) => !p.problems.length), 'the sample chapters are well formed', parsed.flatMap((p) => p.problems).join('; '));
  const cutFor = async (page) => {
    const held = (await t.api(page, 'GET', '/api/auth/me')).body.data.privileges;
    return cutAll(parsed.map((p) => p.chapter), { privileges: new Set(Object.entries(held).flatMap(([s, actions]) => actions.map((a) => `${s}:${a}`))) });
  };
  const a = await cutFor(admin);
  const d = await cutFor(dev);
  check(a.chapters.map((c) => c.slug).join() === 'projects,billing,administration', 'the Administrator receives every chapter');
  check(d.chapters.map((c) => c.slug).join() === 'projects', 'the Developer receives no billing and no administration chapter', d.chapters.map((c) => c.slug).join());
  const steps = (cut) => cut.chapters[0].sections[0].blocks.find((b) => b.kind === 'steps').items.map((s) => `${s.n} ${s.spans[0].text}`).join('|');
  check(steps(a) === '1 One.|2 Two, for the Administrator.|3 Three.' && steps(d) === '1 One.|2 Three.', "a step the Developer may not take is left out and the rest are numbered again", `${steps(a)} / ${steps(d)}`);
  const links = (cut) => cut.chapters[0].sections[0].blocks[0].spans.filter((s) => s.link).map((s) => s.link.to).join();
  check(links(a) === 'billing/rates,projects,billing-invoices-page' && links(d) === 'projects', 'a link to a screen or a part the Developer may not open is plain words', `${links(a)} / ${links(d)}`);

  const ga = (await get(admin, '/api/guide/chapters/getting-started')).json.data;
  const gd = (await get(dev, '/api/guide/chapters/getting-started')).json.data;
  check(wordsOf(ga).includes(ADMIN_TIP) && !wordsOf(gd).includes(ADMIN_TIP) && !wordsOf(gd).includes('admin/users'), "Getting Started: the administrators' tip reaches the Administrator only");
  const list = (await get(dev, '/api/guide')).json.data.chapters;
  check(list[0].slug === 'getting-started' && list[0].sections.length === 8, 'the contents open with Getting Started and its 8 sections');
  // the real chapters (G2)
  const all = (await get(admin, '/api/guide')).json.data.chapters.map((c) => c.slug);
  const own = list.map((c) => c.slug);
  check(all.length === 13 && all.filter((s) => !own.includes(s)).join() === 'billing,administration', 'the Administrator receives all 13 chapters, the Developer all but Billing and Administration', `${all.join()} / ${own.join()}`);
  const shown = list.flatMap((c) => c.sections.map((s) => s.screen)).filter(Boolean);
  check(!shown.some((s) => /^(billing|admin|imports|tables)\.|^vault\.(company|offboarding|operations)$/.test(s)), "no section about an administrators' screen reaches the Developer", shown.join());
}

async function theApi(admin, dev, guest) {
  section('Through the API: the search, the pictures, signing in');
  const short = await get(dev, '/api/guide/search?q=a');
  check(short.status === 400 && short.json.error.code === 'SEARCH_TOO_SHORT', 'one character is refused, asking for 2', String(short.status));
  const many = (await get(admin, '/api/guide/search?q=the')).json.data.results;
  check(many.length === 10, 'a common word gives 10 results at most', String(many.length));
  const lock = (await get(dev, '/api/guide/search?q=lock')).json.data.results;
  check(lock[0].anchor === 'getting-started-lock-screen' && lock.some((r) => r.step === 2), 'the best result is first, and a step is named by its number');
  check((await get(admin, '/api/guide/search?q=people+will+ask')).json.data.results.length === 1
    && (await get(dev, '/api/guide/search?q=people+will+ask')).json.data.results.length === 0, "the search never finds a part the reader is not sent");

  const pic = '/api/guide/pictures/getting-started/getting-started-sign-in-page';
  const light = await get(dev, `${pic}?device=desktop&theme=light`);
  const dark = await get(dev, `${pic}?device=phone&theme=dark`);
  check(light.status === 200 && light.headers['content-type'] === 'image/png' && light.headers['x-content-type-options'] === 'nosniff' && /private/.test(light.headers['cache-control']),
    'a picture is a PNG, private, with nosniff');
  check(dark.status === 200 && !dark.bytes.equals(light.bytes), 'the phone in dark has its own picture');
  check((await get(dev, `${pic}?device=tablet&theme=light`)).status === 400, 'another device is refused');
  const bad = await Promise.all(['/api/guide/pictures/getting-started/nothing-here', '/api/guide/pictures/getting-started/..%2F..%2F..%2FREADME', '/api/guide/chapters/README', '/api/guide/where/nothing-here'].map((u) => get(dev, u)));
  check(bad.every((r) => r.status === 404), 'what is not in the guide is not found, a path outside it included', bad.map((r) => r.status).join());
  const shut = await Promise.all(['/api/guide', '/api/guide/chapters/getting-started', '/api/guide/search?q=lock', pic, '/api/guide/book'].map((u) => get(guest, u)));
  check(shut.every((r) => r.status === 401), 'every address asks for signing in', shut.map((r) => r.status).join());
}

async function theBook(admin, dev) {
  section('The PDF book');
  const b = await get(dev, '/api/guide/book?device=desktop&theme=light');
  check(b.status === 200 && b.bytes.subarray(0, 5).toString() === '%PDF-' && /^inline; filename="OIS_User_Guide_desktop_light\.pdf"/.test(b.headers['content-disposition']) && /no-store/.test(b.headers['cache-control']),
    'it answers a PDF, inline, never cached', `${b.status} ${b.headers['content-disposition']}`);
  const pages = await readPdf(b.bytes);
  check(pages.length > 6, `it has pages (${pages.length})`);
  check(/Office Internal System/.test(pages[0]) && /User Guide/.test(pages[0]) && /Demo Developer One/.test(pages[0]) && /Developer/.test(pages[0]), 'the cover names the reader and their role');
  const lock = /1\.5 The Lock Screen (\d+)/.exec(pages[1]);
  check(!!lock && pages[Number(lock[1]) - 1].includes('1.5 The Lock Screen'), 'the contents give the page a section is really on', lock ? lock[0] : pages[1].slice(0, 300));
  check(!pages.join(' ').includes(ADMIN_TIP), "the Developer's book leaves out what is for administrators");
  const a = await readPdf((await get(admin, '/api/guide/book?device=phone&theme=dark')).bytes);
  check(a.join(' ').includes(ADMIN_TIP) && /Phone · Dark Mode/.test(a[0]), "the Administrator's book holds it, with the pictures they chose");
}

const panel = (page) => page.locator('#guide-panel');
/** The menu's width has settled: 66 px folded, 240 px open. */
const railAt = (page, px) => page.waitForFunction((w) => Math.abs(document.getElementById('rail').getBoundingClientRect().width - w) < 1, px);
const widthOf = (page) => page.evaluate(() => document.getElementById('page').getBoundingClientRect().width);

async function onDesktop(s) {
  const { page } = s;
  section('On screen, desktop light');
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'User Guide' }).click();
  await page.locator('[data-guide-chapter-card]').first().waitFor();
  check(await page.locator('h1').innerText() === 'User Guide' && await page.getByRole('button', { name: 'Download PDF Book' }).isVisible(), 'the account menu opens the guide: its chapters and Download PDF Book');
  check(await t.layoutOk(page), 'the layout rules hold', (await t.layoutIssues(page)).join('; '));
  await t.shot(page, 'guide-chapters');

  await page.locator('[data-guide-chapter-card="getting-started"]').click();
  await page.locator('[data-guide-article]').waitFor();
  check(await page.locator('[aria-label="Guide contents"] li').count() === 8, 'a chapter opens with its sections beside it');
  check(await t.layoutOk(page), 'the layout rules hold in a chapter', (await t.layoutIssues(page)).join('; '));
  const img = page.locator('[data-guide-shot="getting-started-sign-in-page"]');
  await page.waitForFunction(() => { const i = document.querySelector('[data-guide-shot="getting-started-sign-in-page"]'); return i && i.complete && i.naturalWidth > 0; });
  check(/device=desktop&theme=light/.test(await img.getAttribute('src')), 'the picture is the desktop, light one');
  await page.click('#theme-toggle');
  check(/theme=dark/.test(await img.getAttribute('src')), 'it follows the theme at once');
  await page.click('#theme-toggle');
  await page.locator('[data-guide-figure="getting-started-sign-in-page"] button').click();
  check(await t.dialogOf(page).locator('img').isVisible(), 'pressing a picture opens it larger');
  await page.keyboard.press('Escape');
  await t.shot(page, 'guide-chapter');

  await page.fill('[data-guide-search]', 'lock');
  await page.locator('[data-guide-result]').first().waitFor();
  check(await page.locator('[data-guide-article]').isHidden(), 'the search shows its results in place of the text');
  await page.locator('[data-guide-result="getting-started-lock"]').filter({ hasText: 'Step 2' }).click();
  await page.waitForFunction(() => /getting-started-lock\?step=2/.test(window.location.hash) && document.querySelector('#getting-started-lock-step-2'));
  await page.waitForFunction(() => { const step = document.querySelector('#getting-started-lock-step-2'); if (!step) return false; const r = step.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }, null, { timeout: 5000 })
    .then(() => check(true, 'a result opens the guide at its step, in view'), () => check(false, 'a result opens the guide at its step, in view'));

  section('Back to Guide');
  await page.goto(`${BASE}/app.html#guide/getting-started-guide-back`);
  await page.locator('#getting-started-guide-back a[data-guide-screen="projects"]').click();
  await page.waitForFunction(() => window.location.hash === '#projects');
  const chip = page.locator('[data-guide-back]');
  await chip.waitFor();
  check(true, 'a link in the guide opens the screen with Back to Guide on it');
  await page.evaluate(() => { window.location.hash = '#clients'; });
  await page.waitForFunction(() => document.title.startsWith('Clients'));
  check(await chip.isVisible(), 'it stays on the next page');
  await t.shot(page, 'guide-back');
  await chip.click();
  await page.waitForFunction(() => /^#guide\/getting-started-guide-back/.test(window.location.hash));
  await page.locator('[data-guide-article]').waitFor();
  check(await chip.count() === 0, 'it returns to the same place and goes');

  section('The Ctrl+H panel');
  await page.evaluate(() => { window.location.hash = '#projects'; });
  await page.locator('#app-main tbody tr').first().waitFor();
  await page.keyboard.press('Control+h');
  await panel(page).locator('[data-guide-panel-body] > *').first().waitFor();
  await railAt(page, 66);
  check(await panel(page).getByText('User Guide: Projects').isVisible() && (await widthOf(page)) >= 884, `it opens beside the page, which keeps ${Math.round(await widthOf(page))} px`);
  check(await t.layoutOk(page), 'the layout rules hold beside it', (await t.layoutIssues(page)).join('; '));
  await t.shot(page, 'guide-panel');
  await page.locator('#rail a[href="#clients"]').click();
  await panel(page).getByText('User Guide: Clients').waitFor();
  check(true, 'the page stays in use, and the panel follows it to the next page');
  await panel(page).locator('[data-guide-search]').fill('come back');
  await panel(page).locator('[data-guide-result="getting-started-guide-back"]').first().click();
  await panel(page).locator('#getting-started-guide-back').waitFor();
  await panel(page).locator('#getting-started-guide-back a[data-guide-screen="projects"]').click();
  await panel(page).getByText('User Guide: Projects').waitFor();
  await page.locator('#app-main tbody tr').first().waitFor();
  check(await panel(page).locator('#getting-started-guide-back').isVisible() && await chip.count() === 0, 'a link pressed in it opens the screen, and the panel stays at its step');
  await page.locator('#app-main tbody tr').first().focus().catch(() => null);
  await page.keyboard.press('Control+h');
  check(await panel(page).isHidden(), 'Ctrl+H closes it');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.keyboard.press('Control+h');
  await panel(page).locator('[data-guide-panel-body] > *').first().waitFor();
  await railAt(page, 66);
  check((await widthOf(page)) >= 884 && await t.layoutOk(page), `at 1366 px the page keeps ${Math.round(await widthOf(page))} px`, (await t.layoutIssues(page)).join('; '));
  await panel(page).locator('[data-guide-search]').focus();
  await page.keyboard.press('Escape');
  await railAt(page, 240);
  check(await panel(page).isHidden(), 'Esc in the panel closes it, and the menu opens again');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(300);
  const before = await widthOf(page);
  await page.keyboard.press('Control+h');
  await panel(page).locator('[data-guide-panel-body] > *').first().waitFor();
  check((await widthOf(page)) === before, 'at 1024 px it lies over the page, which does not move', `${before} px, then ${await widthOf(page)} px`);
  await panel(page).locator('[data-guide-full]').click();
  await page.waitForFunction(() => document.title.startsWith('User Guide'));
  check(await panel(page).isHidden(), 'Open Full Guide opens the page and closes the panel');
  await page.setViewportSize(DESKTOP);

  section('Ctrl K and the book on screen');
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Search' }).fill('guide');
  await page.locator('#palette-results [role=option]').filter({ hasText: 'User Guide' }).waitFor();
  check(true, 'Ctrl K finds the User Guide');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Download PDF Book' }).click();
  check(await t.dialogOf(page).getByRole('radio').count() === 4 && await t.dialogOf(page).locator('input:checked').inputValue() === 'desktop.light', "Download PDF Book offers four sets of pictures, the reader's own chosen");
  await t.dialogOf(page).getByRole('button', { name: 'Make PDF' }).click();
  await page.locator('[data-pdf-stage][data-ready="1"]').waitFor({ timeout: 60000 });
  const drawn = await page.locator('[data-pdf-page]').count();
  check(drawn > 6 || await page.locator('[data-pdf-viewer]').count() === 1, `the book opens in the preview with its pages${drawn ? ` (${drawn})` : ''}`);
  await t.shot(page, 'guide-book');
  await page.keyboard.press('Escape');
}

async function elsewhere(browser, view, theme) {
  const s = await t.open(browser, { viewport: view, theme });
  await t.useTheme(s.context, theme);
  const name = `${s.phone ? 'phone' : 'desktop'} ${theme}`;
  section(name);
  await t.signIn(s.page, DEV);
  await s.page.goto(`${BASE}/app.html#guide`);
  await s.page.locator('[data-guide-chapter-card]').first().waitFor();
  check(await t.layoutOk(s.page) && await t.noSideScroll(s.page), 'the chapters: the layout rules hold', (await t.layoutIssues(s.page)).join('; '));
  await t.shot(s.page, `guide-chapters-${name.replace(' ', '-')}`);
  await s.page.locator('[data-guide-chapter-card]').first().click();
  const img = s.page.locator('[data-guide-shot="getting-started-sign-in-page"]');
  await img.waitFor();
  check((await img.getAttribute('src')).endsWith(`device=${s.phone ? 'phone' : 'desktop'}&theme=${theme}`), `the pictures are the ${name} ones`);
  check(await t.layoutOk(s.page) && await t.noSideScroll(s.page), 'a chapter: the layout rules hold', (await t.layoutIssues(s.page)).join('; '));
  await t.shot(s.page, `guide-chapter-${name.replace(' ', '-')}`);
  if (s.phone) {
    await s.page.selectOption('select[aria-label="Section"]', { label: 'The Lock Screen' });
    await s.page.waitForFunction(() => window.location.hash === '#guide/getting-started-lock-screen');
    check(true, 'the picker goes to a section');
    await s.page.keyboard.press('Control+h');
    check(await panel(s.page).isHidden(), 'the panel never opens on a phone');
  } else {
    await s.page.evaluate(() => { window.location.hash = '#tasks/list'; });
    await s.page.locator('#app-main tbody tr').first().waitFor();
    await s.page.keyboard.press('Control+h');
    await panel(s.page).locator('[data-guide-panel-body] > *').first().waitFor();
    await railAt(s.page, 66);
    check(await t.layoutOk(s.page), 'the panel beside the task list: the layout rules hold', (await t.layoutIssues(s.page)).join('; '));
    await t.shot(s.page, 'guide-panel-desktop-dark');
  }
  check(!s.errors.length, 'no browser errors', s.errors.join(' | '));
  await s.context.close();
}

(async () => {
  const started = Date.now();
  const browser = await t.launch();
  try {
    chapters();
    const admin = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
    const dev = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
    const guest = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
    await t.signIn(admin.page, ADMIN);
    await t.signIn(dev.page, DEV);
    await theCut(admin.page, dev.page);
    await theApi(admin.page, dev.page, guest.page);
    await theBook(admin.page, dev.page);
    await onDesktop(dev);
    check(!dev.errors.length && !admin.errors.length, 'no browser errors', [...dev.errors, ...admin.errors].join(' | '));
    await Promise.all([admin, dev, guest].map((s) => s.context.close()));
    await elsewhere(browser, DESKTOP, 'dark');
    await elsewhere(browser, PHONE, 'light');
    await elsewhere(browser, PHONE, 'dark');
  } catch (err) {
    check(false, 'the walkthrough ran to its end', err.stack);
  }
  await browser.close();
  t.finish(started);
})();
