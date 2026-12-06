#!/usr/bin/env node
/*
 * Builds docs/design/demo.html, the approved layout demo, from demo-src.html (D1 writes it).
 * The CSS is compiled with the project's own Tailwind config and tokens
 * (public/css/input.css), and the icon sprite, the logo and js/core/choices.js are
 * inlined, so the one file opens offline in any browser. From CIRERMS.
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

if (!fs.existsSync(path.join(HERE, 'demo-src.html'))) {
  console.error('docs/design/demo-src.html is missing: the design package D1 writes it.');
  process.exit(1);
}

const cssOut = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ois-demo-')), 'demo.css');
execFileSync(at('node_modules', '.bin', 'tailwindcss'), [
  '-c', at('tailwind.config.js'),
  '--content', [path.join(HERE, 'demo-src.html'), at('public', 'js', 'core', 'choices.js')].join(','),
  '-i', at('public', 'css', 'input.css'),
  '-o', cssOut, '--minify',
], { cwd: ROOT, stdio: 'pipe' });
const css = fs.readFileSync(cssOut, 'utf8');

// The project's sprite, plus the phone icon only the demo's Phone Preview uses; ids get an i- prefix.
const symbol = (name) => {
  const svg = fs.readFileSync(at('node_modules', 'lucide-static', 'icons', `${name}.svg`), 'utf8');
  const inner = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>')).split('\n').map((l) => l.trim()).join('');
  return `<symbol id="${name}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g></symbol>`;
};
const sprite = fs.readFileSync(at('public', 'assets', 'icons.svg'), 'utf8')
  .replace('<svg xmlns="http://www.w3.org/2000/svg">', '<svg xmlns="http://www.w3.org/2000/svg" hidden>')
  .replace('</svg>\n', `${symbol('smartphone')}</svg>\n`)
  .replace(/<symbol id="/g, '<symbol id="i-');

const logo = `data:image/svg+xml;base64,${fs.readFileSync(at('public', 'assets', 'logo.svg')).toString('base64')}`;
const choices = fs.readFileSync(at('public', 'js', 'core', 'choices.js'), 'utf8');

const out = fs.readFileSync(path.join(HERE, 'demo-src.html'), 'utf8')
  .replace('/*__CSS__*/', () => css)
  .replace('<!--__SPRITE__-->', () => sprite)
  .replace('/*__CHOICES__*/', () => choices)
  .replace(/__LOGO__/g, () => logo);
const left = out.match(/__[A-Z]+__/g);
if (left) throw new Error(`Unfilled placeholders: ${left.join(', ')}`);
fs.writeFileSync(path.join(HERE, 'demo.html'), out);
console.log(`Wrote docs/design/demo.html (${Math.round(out.length / 1024)} KB)`);
