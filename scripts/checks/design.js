#!/usr/bin/env node
/*
 * The design standard's check (owner, 09/12/2026): the demo's tokens are the only place a colour is defined.
 *
 *   npm run design:check
 *
 * It fails when
 *   - public/css/input.css does not import docs/design/tokens.css (the first statement of the file),
 *   - public/css/input.css defines a colour token itself (a custom property that tokens.css defines, or one
 *     holding a hex colour, "R G B" channels or a literal rgb()/hsl() value),
 *   - public/css/input.css holds a hex colour anywhere, or
 *   - public/assets/logo.svg or docs/design/printouts/assets/logo.svg differs from docs/design/assets/logo.svg (the
 *     mark has one source: the design).
 *
 * C1 runs this in CI beside the other checks. Exit code 0 when everything holds, 1 otherwise.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const problems = [];

const tokens = read('docs', 'design', 'tokens.css');
const input = read('public', 'css', 'input.css');
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// 1. the import is the first statement
const firstStatement = stripComments(input).trim().split(/;/)[0].replace(/\s+/g, ' ');
if (!/^@import\s+(url\()?["']\.\.\/\.\.\/docs\/design\/tokens\.css["']\)?$/.test(firstStatement)) {
  problems.push('public/css/input.css must start with @import "../../docs/design/tokens.css"; the design\'s tokens are the only place a colour is defined.');
}

// 2. no colour defined in input.css
const tokenNames = new Set([...stripComments(tokens).matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
if (tokenNames.size < 40) problems.push(`docs/design/tokens.css defines only ${tokenNames.size} custom properties: is it the approved file?`);
const colourValue = /^(#[0-9a-f]{3,8}|\d{1,3}\s+\d{1,3}\s+\d{1,3}(\s*\/\s*[\d.]+)?|(rgba?|hsla?)\(\s*[\d.]+[\s,%]|[a-z]+)$/i;
for (const m of stripComments(input).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/gi)) {
  const [, name, value] = m;
  const v = value.trim();
  if (tokenNames.has(name)) problems.push(`public/css/input.css defines ${name}, a design token: it belongs in docs/design/tokens.css only.`);
  else if (colourValue.test(v) && !/^(auto|none|inherit|initial|unset|revert|normal|solid|[0-9.]+(px|rem|em|%|s|ms)?)$/i.test(v)) {
    problems.push(`public/css/input.css defines ${name}: ${v}, which looks like a colour: define colours in docs/design/tokens.css only.`);
  }
}
const hex = stripComments(input).match(/#[0-9a-f]{3,8}\b/gi);
if (hex) problems.push(`public/css/input.css holds a hex colour (${[...new Set(hex)].join(', ')}): use a token.`);

// 3. one mark
const appLogo = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'logo.svg'));
const designLogo = fs.readFileSync(path.join(ROOT, 'docs', 'design', 'assets', 'logo.svg'));
if (!appLogo.equals(designLogo)) problems.push('public/assets/logo.svg differs from docs/design/assets/logo.svg: the design\'s mark is the source; copy it over.');
const printLogo = fs.readFileSync(path.join(ROOT, 'docs', 'design', 'printouts', 'assets', 'logo.svg'));
if (!printLogo.equals(designLogo)) problems.push('docs/design/printouts/assets/logo.svg differs from docs/design/assets/logo.svg: the printouts carry the same mark.');

if (problems.length) {
  console.error('design:check failed\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log(`design:check passed (input.css imports ${tokenNames.size} tokens and defines none; the mark matches)`);
