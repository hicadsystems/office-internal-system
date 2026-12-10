#!/usr/bin/env node
'use strict';

/*
 * The nightly backup's cron entry (npm run cron:backup), WP2: the database (mysqldump), storage/photos/ and
 * storage/logos/ in one archive, compressed and encrypted with BACKUP_KEY (AES-256-GCM, never the vault key) into
 * BACKUP_DIR, and the backups older than BACKUP_KEEP_DAYS days removed (src/shared/backup). It prints one line and
 * exits 0; when it fails it says why, e-mails the active administrators that no backup was made, and exits 1, so
 * cron's own e-mail reports it too.
 *
 *   npm run cron:backup
 *
 * Restoring: npm run backup:restore (docs/runbooks/database-recovery.md).
 */
const db = require('../../src/db');
const mail = require('../../src/shared/mail');
const backup = require('../../src/shared/backup');

const kb = (n) => `${Math.max(1, Math.round(n / 1024))} KB`;

/** Tells the administrators the backup failed: the reason only, never a key, a password or a path's contents. */
async function tellAdministrators(reason, when) {
  const admins = await db.query(
    `SELECT u.email FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.full_access = 1 AND u.is_active = 1 AND u.email IS NOT NULL AND u.email <> ''`
  );
  const day = when.toISOString().slice(0, 10).split('-').reverse().join('/');
  let sent = 0;
  for (const { email } of admins) {
    const r = await mail.send({
      to: email,
      subject: `OIS: the nightly backup FAILED (${day})`,
      text: `The Office Internal System's nightly backup failed on ${day}, so no backup was made.\n\n`
        + `Reason: ${reason}\n\nThe earlier backups are untouched. See docs/runbooks/database-recovery.md.\n`,
    });
    if (r.sent) sent += 1;
  }
  return sent;
}

async function main() {
  const now = new Date();
  try {
    const r = await backup.create({ now });
    const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const files = `${count(r.counts.photos, 'photo', 'photos')}, ${count(r.counts.logos, 'logo', 'logos')}`;
    const skipped = r.skipped.length ? `; no ${r.skipped.join(' or ')} folder yet` : '';
    const removed = r.removed.length ? `; removed ${r.removed.length} older than the keep days` : '';
    console.log(`[OIS] Backup made: ${require('path').basename(r.file)} (${kb(r.bytes)}; the database, ${files}${skipped})${removed}.`);
    return 0;
  } catch (err) {
    console.error(`[OIS] The nightly backup FAILED: ${err.message}`);
    try {
      const sent = await tellAdministrators(err.message, now);
      console.error(`[OIS] ${sent ? `Told ${sent} administrator${sent === 1 ? '' : 's'} by e-mail.` : 'No administrator could be e-mailed.'}`);
    } catch (mailErr) {
      console.error(`[OIS] The administrators could not be e-mailed either: ${mailErr.message}`);
    }
    return 1;
  }
}

main().then(async (code) => {
  await db.close().catch(() => {});
  process.exit(code);
});
