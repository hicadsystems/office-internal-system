#!/usr/bin/env node
'use strict';

/*
 * The nightly backup's cron entry (npm run cron:backup). WP2 builds it: mysqldump, compressed and encrypted with
 * BACKUP_KEY (AES-256-GCM, never the vault key) into BACKUP_DIR, kept BACKUP_KEEP_DAYS days, with an e-mail to the
 * administrators when it fails. Until then it says so and exits non-zero, so a cron job set up early reports it.
 */
console.error('[OIS] The nightly backup is not built yet (package WP2). No backup was made.');
process.exit(1);
