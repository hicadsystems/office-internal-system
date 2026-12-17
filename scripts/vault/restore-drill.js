#!/usr/bin/env node
'use strict';

/*
 * The restore drill (WP7; plan, section 2): proof that a backup and the vault key, kept apart, bring the system back.
 * docs/runbooks/restore-drill.md says when and how; record the result on Vault > Restore Drill and Keys.
 *
 *   node scripts/vault/restore-drill.js --make-canary
 *       ON THE LIVE SYSTEM, once, before the backup the drill will restore: makes the canary secret (a company secret
 *       whose value is random and not a credential; its label carries a fingerprint of the value). Does nothing when
 *       one is already there.
 *
 *   node scripts/vault/restore-drill.js <backup file> --database <empty database> --storage <empty folder> [--key-file <path>]
 *       ON A CLEAN MACHINE: restores the backup (BACKUP_KEY from .env) into the empty database and the photos and logos
 *       into the folder, then, with the vault key (VAULT_KEY_FILE, or --key-file: a custodian's copy):
 *         1. the schema: every migration of this release is in the restored database, none unknown
 *         2. the canary: decrypted with the key, its value matches its label
 *         3. a profile photo and a project logo: every one the records name is in the folder and reads as a picture
 *       It prints PASSED, PARTLY (it restored, but there was no photo or no logo to check) or FAILED, and a line to
 *       paste into Record Drill's notes. Exit code 0, 2 or 1.
 *
 * It never prints the canary's value, a key or a password. Its own database connection is the restored database's
 * (DB_HOST, DB_USER and DB_PASSWORD from .env); the app's own database is not touched.
 */
const fs = require('fs');
const path = require('path');

function args(argv) {
  const out = { file: null, makeCanary: false, database: null, storage: null, keyFile: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--make-canary') out.makeCanary = true;
    else if (a === '--database') out.database = argv[++i];
    else if (a === '--storage') out.storage = argv[++i];
    else if (a === '--key-file') out.keyFile = argv[++i];
    else if (!a.startsWith('--') && !out.file) out.file = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  if (out.makeCanary) return out;
  if (!out.file || !out.database || !out.storage) {
    throw new Error('Usage: restore-drill.js <backup file> --database <empty database> --storage <empty folder> [--key-file <path>], or --make-canary');
  }
  if (!/^[A-Za-z0-9_$-]{1,64}$/.test(out.database)) throw new Error('That is not a database name.');
  return out;
}

let o;
try {
  o = args(process.argv.slice(2));
} catch (err) {
  console.error(`[OIS] ${err.message}`);
  process.exit(1);
}

// the drill reads the RESTORED database and the custodian's key: set before anything reads the configuration
if (!o.makeCanary) process.env.DB_NAME = o.database;
if (o.keyFile) process.env.VAULT_KEY_FILE = path.resolve(o.keyFile);

const db = require('../../src/db');
const backup = require('../../src/shared/backup');
const { SYSTEM_ACTOR } = require('../../src/shared/jobs');
const operations = require('../../src/modules/vault/vault.operations');
const repo = require('../../src/modules/vault/vault.ops.repo');

const MIGRATIONS = path.join(__dirname, '..', '..', 'src', 'db', 'migrations');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function makeCanary() {
  const r = await operations.makeCanary(SYSTEM_ACTOR);
  console.log(r.made
    ? `[OIS] Made the canary secret "${r.label}" (Company Secrets). The next backup holds it.`
    : `[OIS] The canary secret "${r.label}" is already there. Nothing was changed.`);
  return 0;
}

async function drill() {
  const started = Date.now();
  const file = path.resolve(o.file);
  const storage = path.resolve(o.storage);
  if (fs.existsSync(storage) && fs.readdirSync(storage).length) {
    throw new Error(`${storage} is not empty. Give the drill an empty folder (a clean machine's storage).`);
  }
  fs.mkdirSync(storage, { recursive: true, mode: 0o700 });

  console.log(`[OIS] Restore drill: ${path.basename(file)} into the database ${o.database}`);
  const r = await backup.restore(file, {
    database: o.database,
    storageRoot: storage,
    countTables: async (name) => Number((await db.query(
      'SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [name]
    ))[0].n),
  });
  console.log(`  restored   the backup made ${r.manifest.createdAt}, with ${plural(r.counts.photos, 'photo', 'photos')} and ${plural(r.counts.logos, 'logo', 'logos')}`);

  const failed = [];
  const partly = [];

  // 1. the schema
  const files = fs.readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql')).map((n) => n.replace(/\.sql$/, ''));
  const applied = new Set((await repo.appliedMigrations()).map((n) => n.replace(/\.sql$/, '')));
  const pending = files.filter((n) => !applied.has(n));
  if (pending.length) {
    failed.push('schema');
    console.log(`  FAIL       the schema: ${plural(pending.length, 'migration is', 'migrations are')} not in the backup (${pending.join(', ')}). Restore with the code of the backup's release.`);
  } else {
    console.log(`  ok         the schema: all ${files.length} migrations of this release are there`);
  }

  // 2. the canary
  const c = await operations.readCanary();
  if (c.ok) console.log(`  ok         the canary "${c.label}" reads correctly with key version ${c.keyVersion}`);
  else {
    failed.push('canary');
    console.log(`  FAIL       the canary: ${c.problem}`);
  }

  // 3. a photo and a logo
  const p = await operations.checkPictures(storage);
  for (const [kind, x] of [['photo', p.photos], ['logo', p.logos]]) {
    if (x.problems.length) {
      failed.push(kind);
      for (const line of x.problems) console.log(`  FAIL       a ${kind}: ${line}`);
    }
    if (!x.named) {
      partly.push(kind);
      console.log(`  note       no ${kind} is named in the backup, so none could be checked. Give someone a ${kind === 'photo' ? 'profile photo' : 'project logo'} on the live system before the next backup.`);
    } else if (!x.problems.length) {
      console.log(`  ok         ${plural(x.shown, `${kind}`, `${kind}s`)} named by the records ${x.shown === 1 ? 'is' : 'are'} there and ${x.shown === 1 ? 'reads' : 'read'} as ${x.shown === 1 ? 'a picture' : 'pictures'}`);
    }
  }

  const minutes = Math.max(1, Math.round((Date.now() - started) / 60000));
  const result = failed.length ? 'FAILED' : partly.length ? 'PARTLY' : 'PASSED';
  console.log(`[OIS] ${result}.`);
  console.log(`[OIS] For Record Drill's notes: Restored ${path.basename(file)} (made ${r.manifest.createdAt.slice(0, 10)}) and the key onto a clean machine; `
    + `canary ${c.ok ? `read correctly (key version ${c.keyVersion})` : 'NOT read'}; `
    + `${p.photos.shown} of ${p.photos.named} photos and ${p.logos.shown} of ${p.logos.named} logos read. About ${plural(minutes, 'minute', 'minutes')}.`);
  console.log(`[OIS] Next: sign in to the restored copy and look at a person with a photo and a project with a logo, then record the drill (Vault > Restore Drill and Keys). Drop the database ${o.database} and the folder when done.`);
  return failed.length ? 1 : partly.length ? 2 : 0;
}

(o.makeCanary ? makeCanary() : drill())
  .then(async (code) => { await db.close().catch(() => {}); process.exit(code); })
  .catch(async (err) => {
    console.error(`[OIS] The restore drill stopped: ${err.message}`);
    await db.close().catch(() => {});
    process.exit(1);
  });
