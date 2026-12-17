#!/usr/bin/env node
'use strict';

/*
 * Names a key custodian (WP7; plan, section 10: "which two admins hold the offline copies of the master key?"). The
 * owner decides. Custodians are named and changed on Vault > Restore Drill and Keys (Name Custodian, Change); this
 * script does the same from the server, for a first install before anyone can sign in.
 * docs/runbooks/key-custody.md says how the copies are made, kept and checked.
 *
 *   npm run vault:custodian -- --copy A --user <username> --since <dd/mm/yyyy>
 *
 * The person must be an active administrator, and the two copies are held by two different people. Naming someone else
 * for a copy replaces its holder (its last check starts again: record one on Vault > Restore Drill and Keys once the
 * new holder has checked the copy). Audited by SYSTEM. Names and dates only: it never reads or prints the key.
 */
const db = require('../../src/db');
const { SYSTEM_ACTOR } = require('../../src/shared/jobs');
const operations = require('../../src/modules/vault/vault.operations');

function args(argv) {
  const out = { copy: null, user: null, since: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--copy') out.copy = argv[++i];
    else if (a === '--user') out.user = argv[++i];
    else if (a === '--since') out.since = argv[++i];
    else throw new Error(`Unknown option: ${a}`);
  }
  if (!out.copy || !out.user || !out.since) throw new Error('Usage: npm run vault:custodian -- --copy A|B --user <username> --since <dd/mm/yyyy>');
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(out.since) || /^(\d{4})-(\d{2})-(\d{2})$/.exec(out.since);
  if (!m) throw new Error('--since is a date: dd/mm/yyyy.');
  out.since = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return out;
}

async function main() {
  const o = args(process.argv.slice(2));
  const c = await operations.nameCustodian({ copy: o.copy, username: o.user, since: o.since }, SYSTEM_ACTOR);
  console.log(`[OIS] Copy ${c.copy} of the vault key: held by ${c.person.fullName} since ${o.since.split('-').reverse().join('/')}.`);
  return 0;
}

main()
  .then(async (code) => { await db.close(); process.exit(code); })
  .catch(async (err) => {
    console.error(`[OIS] The custodian was not named: ${err.message}`);
    await db.close().catch(() => {});
    process.exit(1);
  });
