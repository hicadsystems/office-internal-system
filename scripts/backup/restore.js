#!/usr/bin/env node
'use strict';

/*
 * Restores a backup made by the nightly backup (npm run cron:backup), WP2: the database, and the profile photos and
 * project logos beside it. docs/runbooks/database-recovery.md says when and how.
 *
 *   npm run backup:restore -- <backup file> --check
 *       decrypts and checks it with BACKUP_KEY, and lists what it holds; changes nothing
 *   npm run backup:restore -- <backup file> [--database <name>] [--storage <folder>] [--force]
 *       loads it into the database (DB_NAME, or --database), which must be empty unless --force, and puts the photos
 *       and logos into storage/photos/ and storage/logos/ (or under --storage)
 *
 * It reads the database connection and BACKUP_KEY from .env. A backup whose bytes were changed, or a wrong key, is
 * refused before anything is written. It never prints a key or a password.
 */
const path = require('path');
const db = require('../../src/db');
const config = require('../../src/config');
const backup = require('../../src/shared/backup');

function args(argv) {
  const out = { file: null, check: false, force: false, database: null, storage: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check') out.check = true;
    else if (a === '--force') out.force = true;
    else if (a === '--database') out.database = argv[++i];
    else if (a === '--storage') out.storage = argv[++i];
    else if (!a.startsWith('--') && !out.file) out.file = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.file) throw new Error('Name the backup file: npm run backup:restore -- <file> [--check]');
  return out;
}

async function main() {
  const o = args(process.argv.slice(2));
  const file = path.resolve(o.file);
  if (o.check) {
    const { manifest, entries } = await backup.inspect(file);
    console.log(`[OIS] ${path.basename(file)} is whole and opens with this BACKUP_KEY.`);
    console.log(`  made ${manifest.createdAt} from the database ${manifest.database}`);
    console.log(`  database.sql ${entries.find((e) => e.name === 'database.sql').size} bytes; ${manifest.files.photos} photos, ${manifest.files.logos} logos`);
    return 0;
  }
  const database = o.database || config.db.database;
  if (!/^[A-Za-z0-9_$-]{1,64}$/.test(database)) throw new Error('That is not a database name.');
  const r = await backup.restore(file, {
    database,
    storageRoot: o.storage ? path.resolve(o.storage) : path.join(config.rootDir, 'storage'),
    force: o.force,
    countTables: async (name) => Number((await db.query(
      'SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [name]
    ))[0].n),
  });
  console.log(`[OIS] Restored ${path.basename(file)} (made ${r.manifest.createdAt}) into the database ${r.database}, `
    + `with ${r.counts.photos} photos and ${r.counts.logos} logos.`);
  console.log('[OIS] Next: npm run migrate:status (it should show nothing pending for this release), then sign in.');
  return 0;
}

main()
  .then(async (code) => { await db.close().catch(() => {}); process.exit(code); })
  .catch(async (err) => {
    console.error(`[OIS] The restore stopped: ${err.message}`);
    await db.close().catch(() => {});
    process.exit(1);
  });
