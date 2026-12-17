'use strict';

/*
 * Demo data, development and tests only (the migrator never runs src/db/seeds/demo/ in production): the vault's demo
 * secrets and grants (WP6). They are encrypted with this machine's own vault key, so SQL cannot write them; the
 * values are invented and visibly fake. The work is scripts/vault/seed-demo.js, which can also be run alone.
 */
const { run } = require('../../../../scripts/vault/seed-demo');

module.exports = { run };
