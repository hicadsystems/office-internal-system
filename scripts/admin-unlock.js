#!/usr/bin/env node
'use strict';

/*
 * npm run admin:unlock -- --username <name>: clears an account's sign-in lockout (failed_attempts and
 * locked_until) from the server, for when the administrators cannot do it in the app — above all when every
 * administrator is locked out at once after repeated failed sign-ins, so no one is left to unlock the others.
 * Audited as UNLOCK by SYSTEM. Names only: it never reads or prints a password, a key or any secret.
 *
 *   npm run admin:unlock                      (asks for the username)
 *   npm run admin:unlock -- --username ada
 */
const readline = require('readline');
const db = require('../src/db');
const audit = require('../src/shared/audit');

const USERNAME = /^[A-Za-z0-9][A-Za-z0-9._-]{2,49}$/;
const ACTOR = { userId: null, username: 'SYSTEM', ip: null, userAgent: 'admin:unlock' };

function arg(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at > -1 ? process.argv[at + 1] : undefined;
}

async function ask(rl, question, check) {
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const answer = (await new Promise((resolve) => rl.question(question, resolve))).trim();
    const problem = check(answer);
    if (!problem) return answer;
    console.log(`  ${problem}`);
  }
}

const checkUsername = (v) => (USERNAME.test(v) ? null : 'Use 3 to 50 letters, digits, dots, dashes or underscores.');

async function main() {
  let username = arg('username');
  if (username === undefined) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      username = await ask(rl, 'Username to unlock: ', checkUsername);
    } finally {
      rl.close();
    }
  } else {
    const problem = checkUsername(username);
    if (problem) throw new Error(problem);
  }

  const done = await db.transaction(async (tx) => {
    const [u] = await tx.query(
      'SELECT id, username, failed_attempts, locked_until > NOW() AS is_locked FROM users WHERE username = ? LIMIT 1',
      [username]
    );
    if (!u) throw new Error(`No account has the username ${username}.`);
    if (!Number(u.is_locked) && Number(u.failed_attempts) === 0) {
      return { username: u.username, changed: false };
    }
    await tx.query('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', [u.id]);
    await audit.record(tx, ACTOR, {
      action: 'UNLOCK',
      table: 'users',
      recordId: u.username,
      changes: [{ field: 'Account', from: 'Locked after failed sign-ins', to: 'Open (unlocked from the server)' }],
    });
    return { username: u.username, changed: true };
  });

  console.log(done.changed ? `Unlocked ${done.username}.` : `${done.username} is not locked; nothing to do.`);
}

main()
  .then(() => db.close())
  .catch(async (err) => {
    console.error(`admin:unlock stopped: ${err.message}`);
    await db.close().catch(() => {});
    process.exit(1);
  });
