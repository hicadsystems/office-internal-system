'use strict';

/*
 * The sprints module's daily job (loaded by src/shared/jobs, run by scripts/cron/daily.js):
 *
 *   sprints.snapshot   writes each active sprint's snapshot for the day (its open and done tasks and points): the
 *                      burndown's point for that day. One row a sprint and day: the job_runs row keeps a second run the
 *                      same day from running, and the snapshot itself is written only when the day has none (Start may
 *                      have written it), so a second run never writes anything.
 */
const { register } = require('../../shared/jobs');
const service = require('./sprints.service');

async function snapshot({ today, tx }) {
  const { sprints, written } = await service.snapshotActive(today, tx.connection);
  if (!sprints) return 'no active sprint';
  return `${written} of ${sprints} active ${sprints === 1 ? 'sprint' : 'sprints'} snapshotted`;
}

register('sprints.snapshot', snapshot);

module.exports = { snapshot };
