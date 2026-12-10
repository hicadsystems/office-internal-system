#!/usr/bin/env node
/*
 * Layout check for the design demo (owner, 09/12/2026): every page and every record's dialog at 360, 390, 820, 1024 and
 * 1440 px must keep the layout rules of scripts/checks/layout-rules.js (no word broken across lines, no text in a
 * sliver, nothing cut off, nothing scrolling sideways) and draw without a script error.
 *
 *   npm run demo:build && npm run layout:check
 *
 * Needs Playwright (installed on the machine; CHROME=<path> picks the browser). C1 runs it in CI after the demo is
 * built. The same rules run in every walkthrough (tests/e2e/helpers.js, `layoutIssues`) against the real screens.
 * Exit code 0 when everything holds, 1 otherwise.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { layoutProblems } = require('./layout-rules');

const ROOT = path.join(__dirname, '..', '..');
const DEMO = path.join(ROOT, 'docs', 'design', 'demo.html');
if (!fs.existsSync(DEMO)) { console.error('docs/design/demo.html is missing: run npm run demo:build first.'); process.exit(1); }

function load(name) {
  try { return require(name); } catch (_) { /* try the global folder */ }
  return require(path.join(execSync('npm root -g').toString().trim(), name));
}
const { chromium } = load('playwright');

// WIDTHS=820,1024 and ROUTES=dashboard,time/team narrow a run while a page is being fixed; the full run is the check
const only = (name, all) => (process.env[name] ? process.env[name].split(',').map((x) => (isNaN(x) ? x : Number(x))) : all);
const WIDTHS = only('WIDTHS', [360, 390, 820, 1024, 1440]);
const ROUTES = only('ROUTES', ['dashboard', 'projects', 'projects/1', 'projects/1/members', 'projects/1/environments', 'projects/1/secrets', 'projects/1/tasks', 'clients', 'works-done', 'servers', 'servers/1', 'domains', 'admin/users', 'admin/roles', 'admin/audit', 'admin/settings', 'tables/project-statuses', 'tasks/board', 'tasks/list', 'tasks/mine', 'vault', 'vault/company', 'vault/offboarding', 'sprints', 'time/mine', 'time/team', 'billing/invoices', 'billing/rates', 'guide']);
// buttons inside a record's dialog that open another dialog worth checking
const INNER = ['invoice-add-time', 'invoice-add-fixed', 'payment-new', 'invoice-void', 'payment-remove', 'billto-edit', 'rate-new'];

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const failures = [];
  const reported = new Set();
  let looked = 0;
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: width > 800 ? 900 : 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`file://${DEMO}?frame=1#dashboard`);
    const look = async (label) => {
      looked += 1;
      for (const p of await page.evaluate(layoutProblems)) {
        const key = `${width}|${p}`;
        if (!reported.has(key)) { reported.add(key); failures.push(`${width}px, ${label}: ${p}`); }   // each problem once a width
      }
    };
    const closeAll = async () => { for (let i = 0; i < 3; i += 1) await page.keyboard.press('Escape'); await page.waitForTimeout(60); };
    for (const route of ROUTES) {
      await page.evaluate((h) => { location.hash = h; }, `#${route}`);
      await page.waitForTimeout(50);
      await look(route);
      // the rows a person can open: table rows, or cards on a phone (the first few of each page)
      const rowSel = 'main tr[data-act], main button[data-act^="open-"][data-id]';
      const visibleRows = async () => { const out = []; for (const h of await page.$$(rowSel)) if (await h.isVisible()) out.push(h); return out; };
      const count = Math.min(8, (await visibleRows()).length);
      for (let i = 0; i < count; i += 1) {
        // a row opens a dialog, or (projects, servers) goes to the record's page: come back to the list each time
        const open = async () => {
          await page.evaluate((h) => { location.hash = h; }, `#${route}`);
          await page.waitForTimeout(50);
          const row = (await visibleRows())[i];
          if (!row) return false;
          await row.click();
          await page.waitForTimeout(60);
          return true;
        };
        if (!(await open())) break;
        await look(`${route}, row ${i + 1}`);
        for (const act of INNER) {
          if (!(await page.$(`#dialog [data-act="${act}"]`))) continue;
          await page.click(`#dialog [data-act="${act}"]`);
          await page.waitForTimeout(60);
          await look(`${route}, row ${i + 1}, ${act}`);
          await closeAll();
          await open();
        }
        await closeAll();
      }
    }
    // the menu's folding rule (owner, 10/12/2026): below 1000 px it is an icon rail, and opening it lays it over the
    // page without moving or squeezing it; from 1000 px it is open. The phone layout has its own drawer.
    if (width > 760) {
      await page.evaluate(() => { location.hash = '#dashboard'; });
      await page.waitForTimeout(60);
      const box = async (sel) => page.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { w: Math.round(r.width), l: Math.round(r.left) }; }, sel);
      const folds = width < 1000;
      const rail = await box('#rail [data-rail-panel]');
      const pageBox = await box('#page');
      if (!rail || Math.abs(rail.w - (folds ? 66 : 240)) > 2) failures.push(`${width}px, menu: ${folds ? 'folded to 66 px' : 'open at 240 px'} expected, got ${rail && rail.w} px`);
      if (folds) {
        await page.click('[data-act="toggle-rail"]');
        await page.waitForTimeout(80);
        const open = await box('#rail [data-rail-panel].absolute');
        const after = await box('#page');
        if (!open || Math.abs(open.w - 240) > 2) failures.push(`${width}px, menu: opened over the page at 240 px expected, got ${open && open.w} px`);
        if (after && pageBox && (after.w !== pageBox.w || after.l !== pageBox.l)) failures.push(`${width}px, menu: opening it moved or squeezed the page (${pageBox.w} px to ${after.w} px)`);
        await look('menu opened');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(80);
        if ((await box('#rail [data-rail-panel].absolute'))) failures.push(`${width}px, menu: Esc did not close it`);
      }
    }
    if (errors.length) failures.push(`${width}px: script errors: ${errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }
  await browser.close();
  if (failures.length) {
    console.error(`layout:check failed (${failures.length} problems in ${looked} views)\n${failures.slice(0, 60).map((f) => `  - ${f}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`layout:check passed (${looked} views at ${WIDTHS.join(', ')} px)`);
})();
