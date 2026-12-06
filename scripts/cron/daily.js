#!/usr/bin/env node
'use strict';

/*
 * The daily cron entry (npm run cron:daily), run once a day by the host's cron. Runs every registered job
 * (src/shared/jobs) once for today; a second run the same day does nothing. Exits non-zero when a job failed,
 * so cron's own e-mail reports it.
 *
 * "Today" is the UTC date, whatever the server's own time zone (shared hosts and VPSes differ), so a job's day is the
 * same on every host. Schedule the cron job well away from midnight UTC (01:00 in Lagos).
 *
 *   npm run cron:daily                     today, in UTC
 *   npm run cron:daily -- --today 2026-12-31
 */
const db = require('../../src/db');
const jobs = require('../../src/shared/jobs');

function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

async function main() {
  const at = process.argv.indexOf('--today');
  const today = at > -1 ? process.argv[at + 1] : utcToday();
  const names = jobs.loadAll();
  console.log(`[OIS] Daily jobs for ${today}: ${names.join(', ') || 'none'}`);
  const results = await jobs.runDue({ today });
  for (const r of results) console.log(`  ${r.status.padEnd(7)} ${r.name}${r.note ? `: ${r.note}` : ''}`);
  return results.some((r) => r.status === 'failed') ? 1 : 0;
}

main()
  .then(async (code) => { await db.close(); process.exit(code); })
  .catch(async (err) => {
    console.error(`[OIS] The daily jobs stopped: ${err.message}`);
    await db.close().catch(() => {});
    process.exit(1);
  });
