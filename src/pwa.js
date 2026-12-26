'use strict';

/*
 * The installable app's server side (X1, from CIRERMS): public/sw.js with this deployment's version and file list
 * filled in.
 *
 * The list holds the app's own static files only: files under public/ of the types in STATIC, less the pages (always
 * asked from the network) and what the browser never loads. A PDF, a spreadsheet or anything else put under public/ is
 * left out, and /api/, uploads and exports are not under public/ at all.
 *
 * The version is the package version and a hash of what those files and the pages hold, so a deployment that changes
 * any of them gives a new worker and the old cache is replaced, and one that changes none does not trouble anybody.
 * The files are read again only when a name, a size or a time has changed.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pkg = require('../package.json');
const config = require('./config');

const STATIC = /\.(html|css|js|svg|png|webp|ico|woff2|webmanifest)$/i;
const NOT_CACHED = new Set(['/index.html', '/app.html', '/css/input.css', '/sw.js']);
let memo = null;

function walk(dir, base = '', out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const rel = `${base}/${entry.name}`;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, rel, out);
    else if (STATIC.test(entry.name)) out.push({ rel, full, stat: fs.statSync(full) });
  }
  return out;
}

/** The worker's text for the files as they are now. */
function serviceWorkerSource() {
  const files = walk(config.publicDir).sort((a, b) => (a.rel < b.rel ? -1 : 1));
  const seen = files.map((f) => `${f.rel}:${f.stat.size}:${f.stat.mtimeMs}`).join('\n');
  if (!memo || memo.seen !== seen) {
    const hash = crypto.createHash('sha256');
    for (const f of files) hash.update(`${f.rel}\n`).update(fs.readFileSync(f.full));
    const version = `${pkg.version}-${hash.digest('hex').slice(0, 12)}`;
    const precache = files.map((f) => f.rel).filter((rel) => !NOT_CACHED.has(rel));
    const source = fs.readFileSync(path.join(config.publicDir, 'sw.js'), 'utf8')
      .replace("'__VERSION__'", () => JSON.stringify(version))
      .replace("['__PRECACHE__']", () => JSON.stringify(precache));
    memo = { seen, source };
  }
  return memo.source;
}

module.exports = { serviceWorkerSource };
