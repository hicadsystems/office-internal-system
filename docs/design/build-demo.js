#!/usr/bin/env node
/*
 * Builds docs/design/demo.html, the design demo, from demo-src.html and the scripts in docs/design/demo/
 * (inlined in file-name order). The CSS is compiled with the project's own Tailwind config: the app's
 * public/css/input.css with D1's palette (docs/design/tokens.css) laid over its placeholder values. The icon
 * sprite (the app's, plus every icon the demo names that the app does not use yet, from lucide-static), the
 * mark (docs/design/assets/logo.svg) and js/core/choices.js are inlined too, so the one file opens offline in
 * any browser. From CIRERMS.
 *
 *   npm run demo:build
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const HERE = __dirname;
const at = (...p) => path.join(ROOT, ...p);
const tailwindCli = at('node_modules', 'tailwindcss', 'lib', 'cli.js');

if (!fs.existsSync(path.join(HERE, 'demo-src.html'))) {
  console.error('docs/design/demo-src.html is missing: the design package D1 writes it.');
  process.exit(1);
}

const demoDir = path.join(HERE, 'demo');
const scriptFiles = fs.existsSync(demoDir) ? fs.readdirSync(demoDir).filter((f) => f.endsWith('.js')).sort() : [];
const scripts = scriptFiles.map((f) => `/* ---- demo/${f} ---- */\n${fs.readFileSync(path.join(demoDir, f), 'utf8')}`).join('\n');

// the app's tokens, then the palette over them (a custom property defined later wins)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ois-demo-'));
const tokensFile = path.join(HERE, 'tokens.css');
const input = path.join(tmp, 'input.css');
fs.writeFileSync(input, `${fs.readFileSync(at('public', 'css', 'input.css'), 'utf8')}\n${fs.existsSync(tokensFile) ? `@layer base {\n${fs.readFileSync(tokensFile, 'utf8')}\n}\n` : ''}`);
const cssOut = path.join(tmp, 'demo.css');
execFileSync(process.execPath, [tailwindCli,
  '-c', at('tailwind.config.js'),
  '--content', [path.join(HERE, 'demo-src.html'), path.join(demoDir, '*.js'), at('public', 'js', 'core', 'choices.js')].join(','),
  '-i', input,
  '-o', cssOut, '--minify',
], { cwd: ROOT, stdio: 'pipe' });
const css = fs.readFileSync(cssOut, 'utf8');

// The project's sprite, plus every icon the demo names (ic('name') or #i-name) that the sprite lacks; ids get an i- prefix.
const symbol = (name) => {
  const file = at('node_modules', 'lucide-static', 'icons', `${name}.svg`);
  if (!fs.existsSync(file)) throw new Error(`The demo names an icon Lucide does not have: ${name}`);
  const svg = fs.readFileSync(file, 'utf8');
  const inner = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>')).split('\n').map((l) => l.trim()).join('');
  return `<symbol id="${name}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g></symbol>`;
};
const base = fs.readFileSync(at('public', 'assets', 'icons.svg'), 'utf8');
const have = new Set([...base.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
const source = `${fs.readFileSync(path.join(HERE, 'demo-src.html'), 'utf8')}\n${scripts}`;
// every quoted name that is a Lucide icon (names reach ic() through variables too: a tile's icon, a chapter's)
const lucide = new Set(fs.readdirSync(at('node_modules', 'lucide-static', 'icons')).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)));
const quoted = [...source.matchAll(/'([a-z][a-z0-9-]+)'/g)].map((m) => m[1]).filter((n) => lucide.has(n) && n.includes('-'));
const named = new Set([
  ...quoted,
  // a one-word name: as an empty state's icon, or a pill's (its third argument)
  ...[...source.matchAll(/emptyState\(\s*'([a-z0-9-]+)'/g)].map((m) => m[1]),
  ...[...source.matchAll(/pill\([^()]*?,\s*'[a-z]+',\s*'([a-z0-9-]+)'\)/g)].map((m) => m[1]),
  ...[...source.matchAll(/\bic\(\s*'([a-z0-9-]+)'/g)].map((m) => m[1]),
  ...[...source.matchAll(/icon:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]),
  ...[...source.matchAll(/#i-([a-z0-9-]+)/g)].map((m) => m[1]),
]);
const extra = [...named].filter((n) => !have.has(n)).sort();
const sprite = base
  .replace('<svg xmlns="http://www.w3.org/2000/svg">', '<svg xmlns="http://www.w3.org/2000/svg" hidden>')
  .replace(/<\/svg>\s*$/, `${extra.map(symbol).join('')}</svg>\n`)
  .replace(/<symbol id="/g, '<symbol id="i-');

const logoFile = fs.existsSync(path.join(HERE, 'assets', 'logo.svg')) ? path.join(HERE, 'assets', 'logo.svg') : at('public', 'assets', 'logo.svg');
const logoSvg = fs.readFileSync(logoFile, 'utf8').replace(/\r\n/g, '\n');
const logo = `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString('base64')}`;
const choices = fs.readFileSync(at('public', 'js', 'core', 'choices.js'), 'utf8');

const out = fs.readFileSync(path.join(HERE, 'demo-src.html'), 'utf8')
  .replace('/*__CSS__*/', () => css)
  .replace('<!--__SPRITE__-->', () => sprite)
  .replace('/*__CHOICES__*/', () => choices)
  .replace('/*__SCRIPT__*/', () => scripts)
  .replace(/__LOGO__/g, () => logo);
const left = out.match(/__[A-Z]+__/g);
if (left) throw new Error(`Unfilled placeholders: ${left.join(', ')}`);
fs.writeFileSync(path.join(HERE, 'demo.html'), out);
console.log(`Wrote docs/design/demo.html (${Math.round(out.length / 1024)} KB; ${scriptFiles.length} scripts; ${extra.length} icons beyond the app's sprite)`);
