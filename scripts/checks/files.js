#!/usr/bin/env node
'use strict';

/*
 * No .env, key file, backup or dump in the tree (owner's rule 6; CONVENTIONS.md, *Hosting*).
 *
 *   node scripts/checks/files.js
 *
 * Looks at every tracked file. Fails on
 *   - .env or .env.<anything> (only .env.example may be committed),
 *   - a key file: *.key.json, *.pem, *.key, *.p12, *.pfx, *.ppk, *.jks, *.keystore, id_rsa / id_ecdsa / id_ed25519,
 *     or anything under storage/keys/,
 *   - a backup or dump: *.sql.gz, *.tar.gz.enc (and .part), *.enc, *.dump, *.bak, *.backup, anything under
 *     storage/backups/, a .sql file outside src/db/migrations/ and src/db/seeds/, or any .sql file that is a
 *     mysqldump or mariadb-dump output,
 *   - personal data the app writes: anything under storage/photos/, storage/logos/, storage/mail/ or storage/imports/.
 * Exit code 0 when none is there, 1 otherwise.
 */
const fs = require('fs');
const path = require('path');
const { ROOT, trackedFiles, report } = require('./lib');

const RULES = [
  { why: 'an environment file (only .env.example is committed)', test: (f, b) => /^\.env(\..+)?$/.test(b) && b !== '.env.example' },
  { why: 'a key file', test: (f, b) => /\.(key\.json|pem|key|p12|pfx|ppk|jks|keystore)$/i.test(b) || /^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/.test(b) || f.startsWith('storage/keys/') },
  { why: 'a backup or dump', test: (f, b) => /\.(sql\.gz|tar\.gz\.enc|tar\.gz\.enc\.part|enc|dump|bak|backup)$/i.test(b) || f.startsWith('storage/backups/') },
  { why: 'a .sql file outside src/db/migrations/ and src/db/seeds/ (a dump?)', test: (f, b) => /\.sql$/i.test(b) && !/^src\/db\/(migrations|seeds)\//.test(f) },
  { why: 'personal data the app writes (photos, logos, mail, imports)', test: (f) => /^storage\/(photos|logos|mail|imports)\//.test(f) && !/\/\.gitkeep$/.test(f) },
];

const problems = [];
const files = trackedFiles();
for (const f of files) {
  const b = path.posix.basename(f);
  for (const rule of RULES) {
    if (rule.test(f, b)) { problems.push(`${f}: ${rule.why}; remove it from the repository (git rm --cached ${f})`); break; }
  }
  if (/\.sql$/i.test(b) && !problems.some((p) => p.startsWith(`${f}:`))) {
    const full = path.join(ROOT, f);
    if (fs.existsSync(full)) {
      const head = fs.readFileSync(full, 'utf8').slice(0, 2000);
      if (/(MySQL|MariaDB) dump|mysqldump|mariadb-dump/i.test(head)) problems.push(`${f}: a database dump; remove it from the repository`);
    }
  }
}

report('files', problems, `${files.length} tracked files`);
