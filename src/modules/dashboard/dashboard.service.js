'use strict';

/*
 * The dashboard. An empty page in S0: WP12 adds its tiles (projects, renewals, deployments, tasks, sprints,
 * hours, billing and the vault's health), each read from its module's service.
 */
async function getSummary() {
  return { tiles: [] };
}

module.exports = { getSummary };
