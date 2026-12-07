'use strict';

/* The daily jobs' bookkeeping: one job_runs row per job and day. */
const db = require('../../db');

/**
 * Claims the job for the day: true when this run should do it. A day's row that is done or running is left alone;
 * a failed one is claimed again (the earlier run did not finish).
 */
async function claim(name, today) {
  const inserted = await db.query(
    "INSERT IGNORE INTO job_runs (job_name, run_date, status, started_at) VALUES (?, ?, 'running', NOW())",
    [name, today]
  );
  if (inserted.affectedRows === 1) return true;
  // the day's row exists: take it again only when the earlier run failed (one runner wins the update)
  const retried = await db.query(
    "UPDATE job_runs SET status = 'running', started_at = NOW(), finished_at = NULL WHERE job_name = ? AND run_date = ? AND status = 'failed'",
    [name, today]
  );
  return retried.affectedRows === 1;
}

async function finish(name, today, status, note) {
  await db.query(
    'UPDATE job_runs SET status = ?, note = ?, finished_at = NOW() WHERE job_name = ? AND run_date = ?',
    [status, note, name, today]
  );
}

module.exports = { claim, finish };
