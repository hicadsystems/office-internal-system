#!/usr/bin/env node
'use strict';

/*
 * No white, hex, rgb() or Tailwind palette colour in public/ (C1; CONVENTIONS.md, *Frontend*): colours come only from the
 * design's tokens.
 *
 *   node scripts/checks/colours.js
 *
 * Scans every tracked text file under public/ except
 *   - public/css/input.css (it imports the tokens; design:check guards it) and public/css/output.css (built from it),
 *   - the installable app's manifest (public/manifest.webmanifest or public/manifest.json, when there is one), and
 *   - public/js/core/choices.js, which is never edited (choices.js check: identical to master's).
 * A colour through a token, such as rgb(var(--destructive)), is allowed: only a literal colour fails. Black (as in
 * shadow-black/10, which the frozen demo and the side menu use) is not flagged: the rule names white, not black.
 * Exit code 0 when everything holds, 1 otherwise.
 */
const fs = require('fs');
const path = require('path');
const { ROOT, trackedFiles, report } = require('./lib');

const SKIP = new Set([
  'public/css/input.css',
  'public/css/output.css',
  'public/js/core/choices.js',
  'public/manifest.webmanifest',
  'public/manifest.json',
]);
const TEXT = /\.(js|mjs|html|htm|css|svg|json|webmanifest)$/i;

const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const UTIL = 'bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|divide|outline|shadow|accent|caret|decoration|placeholder';
const RULES = [
  { name: 'hex colour', re: /(?<![\w&])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi },
  { name: 'literal colour function', re: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(\s*(?!var\()[^)]/gi },
  { name: 'Tailwind palette colour', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${UTIL})-(?:${PALETTE})-(?:50|[1-9]00|950)(?![\\w-])`, 'g') },
  { name: 'white', re: new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:${UTIL})-white(?![\\w-])|(?<![\\w-])white(?![\\w-])`, 'gi') },
];

const problems = [];
let scanned = 0;
for (const file of trackedFiles('public')) {
  if (SKIP.has(file) || !TEXT.test(file)) continue;
  const full = path.join(ROOT, file);
  if (!fs.existsSync(full)) continue;
  scanned += 1;
  const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const rule of RULES) {
      rule.re.lastIndex = 0;
      const found = [...line.matchAll(rule.re)].map((m) => m[0].trim());
      if (found.length) problems.push(`${file}:${i + 1}: ${rule.name} ${[...new Set(found)].join(', ')}: use a token from docs/design/tokens.css`);
    }
  });
}

report('colours', problems, `${scanned} files in public/`);
