#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of the printouts (P1): the renderer, the preview and Print List.
 *
 * Through the API: Print List on two tables (Project Statuses, Environment Types) answers a PDF, inline, with nosniff
 * and not cached; its text holds the table's title, every row, the person who printed it and the time in the company's
 * time zone (system.time_zone), and the Production column; the search narrows it ("Search: Legacy", 1 entry); it is
 * not paged (99 rows over more than one page); over 3,000 lines it is refused at once (422 TOO_MANY_LINES, asking for
 * narrower filters) and a narrower search prints; a Developer, who has no Static Tables privilege, is refused (403).
 * On screen at 1440 and 390 px, light and dark: Print on two tables opens the app's own preview (never a new tab) with
 * the pages drawn (or the browser's own viewer), the page count, Close, Download PDF and Print; the layout rules hold;
 * Download PDF saves OIS_<table>_list.pdf; the search on screen reaches the PDF; a list over the limit shows the 422's
 * message in the preview.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000 (PDF_TEMP_DIR or PDF_CHROMIUM_PATH as README.md says)
 *   NODE_PATH=$(npm root -g) node tests/e2e/printouts-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It makes its own rows
 * (task types coded WT<n>_<nnnn>, 3,001 of them, for the line limit) and removes them when it ends. It reads the PDFs'
 * text with pdfjs-dist (a dependency of the app). It prints its time and fails over 5 minutes, or on any browser error.
 */
const path = require('path');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ADMIN = { username: 'admin', password: 'Admin123' };
const DEV = { username: 'dev1', password: 'Dev12345' };
const TAG = `WT${String(Date.now()).slice(-6)}`;
const LIMIT = 3000;
const cleanups = [];

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

/** GET a printout from the page, with its session: status, the headers that matter, and the bytes. */
async function fetchPdf(page, url) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u, { credentials: 'same-origin' });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return {
      status: res.status,
      type: res.headers.get('content-type') || '',
      disposition: res.headers.get('content-disposition') || '',
      nosniff: res.headers.get('x-content-type-options') || '',
      cache: res.headers.get('cache-control') || '',
      b64: btoa(bin),
    };
  }, url);
  const bytes = Buffer.from(r.b64, 'base64');
  let json = null;
  if (/json/.test(r.type)) { try { json = JSON.parse(bytes.toString('utf8')); } catch (_) { json = null; } }
  return { ...r, bytes, json };
}

/** The PDF's pages: their text (lines joined by spaces) and whether each is portrait. */
let pdfjs = null;
async function readPdf(bytes) {
  if (!pdfjs) pdfjs = await import(path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build', 'pdf.mjs'));
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const p = await doc.getPage(n);
    const vp = p.getViewport({ scale: 1 });
    const text = (await p.getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' ');
    pages.push({ text, portrait: vp.height > vp.width });
  }
  await doc.destroy();
  return { pages, text: pages.map((p) => p.text).join(' ') };
}

/** 'dd/mm/yyyy hh:mm' now in the time zone, and a minute either side (a render may cross a minute). */
function nearNow(timeZone) {
  const fmt = (d) => {
    const x = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).map((p) => [p.type, p.value]));
    return `${x.day}/${x.month}/${x.year} ${x.hour}:${x.minute}`;
  };
  const now = Date.now();
  return [-60000, 0, 60000, 120000].map((ms) => fmt(new Date(now + ms)));
}

// ---- the API: two tables, the search, not paged, the footer, the limit ----
async function api(page, db) {
  const me = (await t.api(page, 'GET', '/api/auth/me')).body.data.user;
  const [[zoneRow]] = await db.query("SELECT value FROM settings WHERE setting_key = 'system.time_zone'");
  const zone = zoneRow.value;

  section('Print List: Project Statuses');
  const listed = (await t.api(page, 'GET', '/api/tables/project-statuses')).body;
  const ps = await fetchPdf(page, '/api/tables/project-statuses/print');
  check(ps.status === 200 && ps.type.startsWith('application/pdf') && ps.bytes.subarray(0, 5).toString() === '%PDF-', 'it answers a PDF (200, application/pdf)');
  check(/^inline;/.test(ps.disposition) && /OIS_project-statuses_list\.pdf/.test(ps.disposition), 'inline, named OIS_project-statuses_list.pdf', ps.disposition);
  check(ps.nosniff === 'nosniff' && /no-store/.test(ps.cache), 'with nosniff, and never cached', `${ps.nosniff} / ${ps.cache}`);
  const psText = await readPdf(ps.bytes);
  const total = listed.meta.total;
  check(psText.text.includes('Project Statuses') && psText.text.includes(`${total} ${total === 1 ? 'entry' : 'entries'}`), `the title, and ${total} entries (the whole list)`);
  check(listed.data.every((r) => psText.text.includes(r.code)), 'every status is printed');
  check(/No Name Code Category Colour System Active/.test(psText.text), 'the columns: No, Name, Code, Category, Colour, System, Active (D3\'s sample)');
  check(psText.text.includes(`Generated by: ${me.fullName}`), `the footer names who printed it (${me.fullName})`);
  const times = nearNow(zone);
  check(times.some((x) => psText.text.includes(x)), `the footer's time is in the company's time zone (${zone})`, psText.text.slice(-120));
  check(psText.pages.every((p) => p.portrait), 'it prints portrait');

  section('Print List: Environment Types, and the search');
  const et = await fetchPdf(page, '/api/tables/environment-types/print');
  const etText = await readPdf(et.bytes);
  check(et.status === 200 && etText.text.includes('Environment Types') && /Production/.test(etText.text) && /\bLIVE\b/.test(etText.text),
    'Environment Types prints, with its Production column and the Live row');
  const one = await fetchPdf(page, '/api/tables/project-statuses/print?q=Legacy');
  const oneText = await readPdf(one.bytes);
  check(one.status === 200 && oneText.text.includes('1 entry') && oneText.text.includes('LEGACY') && !oneText.text.includes('PLANNED'),
    'the search narrows it: one entry, Legacy only');
  check(/Search: Legacy/.test(oneText.text) && /Status: All/.test(oneText.text), 'the header says the search and the status');
  const inactive = await fetchPdf(page, '/api/tables/project-statuses/print?status=inactive');
  const inactiveText = await readPdf(inactive.bytes);
  check(inactive.status === 200 && /Status: Inactive only/.test(inactiveText.text), 'the status filter is honoured (Inactive only)');

  section('Not paged, and the 3,000-line limit');
  // 3,001 task types coded <TAG>_0001 ... <TAG>_3001
  const rows = [];
  for (let i = 1; i <= LIMIT + 1; i += 1) {
    const n = String(i).padStart(4, '0');
    rows.push([`${TAG}_${n}`, `${TAG} Type ${n}`, 'info', 1000 + i]);
  }
  cleanups.push(async () => db.query('DELETE FROM ref_task_type WHERE code LIKE ?', [`${TAG}\\_%`]));
  for (let i = 0; i < rows.length; i += 500) {
    await db.query('INSERT INTO ref_task_type (code, name, color, sort_order) VALUES ?', [rows.slice(i, i + 500)]);
  }
  const started = Date.now();
  const over = await fetchPdf(page, `/api/tables/task-types/print?q=${TAG}`);
  const took = Date.now() - started;
  check(over.status === 422 && over.json && over.json.error.code === 'TOO_MANY_LINES', '3,001 lines are refused (422 TOO_MANY_LINES)', `${over.status}`);
  check(over.json && /3,001 lines/.test(over.json.error.message) && /Narrow the filters/.test(over.json.error.message), 'the message gives the count and asks for narrower filters');
  check(took < 5000, `refused at once, before anything is drawn (${took} ms)`);
  const ninety = await fetchPdf(page, `/api/tables/task-types/print?q=${TAG}_00`);
  const ninetyText = await readPdf(ninety.bytes);
  check(ninety.status === 200 && ninetyText.text.includes('99 entries') && ninetyText.text.includes(`${TAG}_0001`) && ninetyText.text.includes(`${TAG}_0099`),
    'a narrower search prints: 99 rows, all of them (not 10 a page)');
  check(ninetyText.pages.length >= 2 && /Page 2 of/.test(ninetyText.pages[1].text), `it runs over ${ninetyText.pages.length} pages, numbered`);
}

async function forbidden(browser) {
  section('Print List needs the table\'s view privilege');
  const dev = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(dev.page, DEV);
  const a = await fetchPdf(dev.page, '/api/tables/project-statuses/print');
  const b = await fetchPdf(dev.page, '/api/tables/environment-types/print');
  check(a.status === 403 && b.status === 403 && !a.type.startsWith('application/pdf'), 'a Developer is refused Print List (403), on both tables');
  await dev.context.close();
}

// ---- the screens: Print opens the preview ----
async function openPreview(page, table, title) {
  await page.getByRole('button', { name: 'Print', exact: true }).first().click();
  const dlg = t.dialogOf(page);
  await dlg.waitFor();
  await dlg.locator('[data-pdf-stage]').waitFor({ timeout: 10000 });
  await page.waitForSelector('[data-pdf-stage][data-ready="1"], [data-pdf-stage] [role="alert"]', { timeout: 60000 });
  return dlg;
}

async function screens(browser) {
  section('On screen: Print opens the app\'s preview, 1440 and 390 px, light and dark');
  for (const viewport of [DESKTOP, PHONE]) {
    for (const theme of ['light', 'dark']) {
      const name = `${viewport.width} px, ${theme}`;
      const s = await t.open(browser, { viewport, theme });
      await t.useTheme(s.context, theme);
      await t.signIn(s.page, ADMIN);
      const { page } = s;
      const tabs = [];
      s.context.on('page', (p) => tabs.push(p));
      for (const [slug, title] of [['project-statuses', 'Project Statuses'], ['environment-types', 'Environment Types']]) {
        await page.goto(`${BASE}/app.html#tables/${slug}`);
        await page.locator(s.phone ? 'button:visible' : 'tbody tr', { hasText: slug === 'project-statuses' ? 'LEGACY' : 'LIVE' }).first().waitFor({ timeout: 15000 });
        const dlg = await openPreview(page, slug, title);
        check(await dlg.locator('h2').textContent() === `${title}: List`, `${title}: the preview is titled "${title}: List" at ${name}`);
        const drawn = await dlg.locator('[data-pdf-page]').count();
        const inline = await dlg.locator('[data-pdf-viewer]').count();
        check(drawn >= 1 || inline === 1, `${title}: the PDF shows, ${inline ? 'in the browser\'s own viewer' : `${drawn} page drawn`}, at ${name}`);
        if (drawn) check(/^\d+ pages?$/.test((await dlg.locator('[data-pdf-count]').textContent()).trim()), `${title}: the page count beside the title at ${name}`);
        for (const b of ['Close', 'Download PDF', 'Print']) {
          check(await t.footBtn(dlg, b).count() === 1 && await t.footBtn(dlg, b).isEnabled(), `${title}: ${b} at ${name}`);
        }
        check(await t.noSideScroll(page) && await t.layoutOk(page), `${title}: the preview holds the layout rules at ${name}`, (await t.layoutIssues(page)).join(' | '));
        await t.shot(page, `print-${slug}-${viewport.width}-${theme}`);
        if (viewport === DESKTOP && theme === 'light' && slug === 'project-statuses') {
          const [dl] = await Promise.all([page.waitForEvent('download'), t.footBtn(dlg, 'Download PDF').click()]);
          check(dl.suggestedFilename() === 'OIS_project-statuses_list.pdf', 'Download PDF saves OIS_project-statuses_list.pdf');
        }
        await t.footBtn(dlg, 'Close').click();
        await dlg.waitFor({ state: 'detached' });
      }
      check(tabs.length === 0, `no new tab was opened at ${name}`);

      if (viewport === DESKTOP && theme === 'light') {
        // the search on screen reaches the PDF
        await page.goto(`${BASE}/app.html#tables/project-statuses`);
        await page.locator('tbody tr', { hasText: 'LEGACY' }).first().waitFor();
        await page.fill('input[name="q"]', 'Legacy');
        await page.locator('tbody tr', { hasText: 'PLANNED' }).waitFor({ state: 'detached', timeout: 10000 });
        const [req] = await Promise.all([page.waitForRequest((r) => /\/api\/tables\/project-statuses\/print\?q=Legacy/.test(r.url())), page.getByRole('button', { name: 'Print', exact: true }).first().click()]);
        check(!!req, 'Print sends the search on screen (q=Legacy)');
        const dlg = t.dialogOf(page);
        await page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
        await t.footBtn(dlg, 'Close').click();
        await dlg.waitFor({ state: 'detached' });

        // a list over the limit: the preview says why
        await page.goto(`${BASE}/app.html#tables/task-types`);
        await page.locator('tbody tr').first().waitFor();
        await page.fill('input[name="q"]', TAG);
        await page.locator('tbody tr', { hasText: `${TAG}_0001` }).first().waitFor({ timeout: 10000 });
        const over = await openPreview(page, 'task-types', 'Task Types');
        const alert = over.locator('[data-pdf-stage] [role="alert"]');
        check(await alert.count() === 1 && /Narrow the filters/.test(await alert.textContent()), 'over 3,000 lines the preview shows the message, asking for narrower filters');
        await t.shot(page, `print-limit-${viewport.width}-${theme}`);
        await page.keyboard.press('Escape');
        await over.waitFor({ state: 'detached' });
      }
      check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
      await s.context.close();
    }
  }
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  let admin = null;
  try {
    admin = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
    await t.useTheme(admin.context, 'light');
    check(await t.signIn(admin.page, ADMIN) === 'app', 'the administrator signs in');
    await admin.page.goto(`${BASE}/app.html#dashboard`);
    await api(admin.page, db);
    await forbidden(browser);
    await screens(browser);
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
