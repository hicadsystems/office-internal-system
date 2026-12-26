#!/usr/bin/env node
/*
 * Builds the installed app's icons from the mark (public/assets/logo.svg) and commits them like the icon sprite:
 *
 *   public/assets/icons/icon-192.png, icon-512.png    the mark as it is, its corners transparent
 *   public/assets/icons/icon-maskable-512.png         Android cuts its own shape: the mark's square fills the picture
 *   public/assets/icons/apple-touch-icon.png          180 px, filled the same way: iOS rounds the corners itself and
 *                                                     would paint transparent ones black
 *
 *   NODE_PATH=$(npm root -g) npm run icons:pwa
 *
 * Uses the Playwright installed on the machine (not a project dependency), as the walkthroughs do; CHROME=<path> uses
 * that browser instead. Run it again only when the mark changes.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'public', 'assets', 'icons');
const mark = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'logo.svg'), 'utf8');
// the mark's square is 60 of its 64 units, with round corners; filled, it is the whole picture with square corners
const filled = mark.replace('<rect x="2" y="2" width="60" height="60" rx="14"', '<rect width="64" height="64"');
if (filled === mark) throw new Error('public/assets/logo.svg has changed shape: look at how its square is filled here');

const ICONS = [
  ['icon-192.png', 192, mark],
  ['icon-512.png', 512, mark],
  ['icon-maskable-512.png', 512, filled],
  ['apple-touch-icon.png', 180, filled],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage();
  for (const [file, size, svg] of ICONS) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: path.join(OUT, file), omitBackground: true });
    console.log(`Wrote ${path.posix.join('public/assets/icons', file)}: ${size} x ${size}`);
  }
  await browser.close();
})().catch((err) => { console.error(err.message); process.exit(1); });
