#!/usr/bin/env node
'use strict';

/*
 * npm run admin:create: makes an administrator account, for the first one in production (no demo seeds run
 * there). Asks for the username, the full name and the e-mail address, and prints a one-time password ONCE.
 * The person signs in with it, chooses their own password and (from WP1) enrols in 2FA before anything else.
 * The password is never written anywhere else: not to a file, the audit trail or a log.
 *
 *   npm run admin:create
 *   npm run admin:create -- --username ada --name "Ada Lovelace" --email ada@example.com   (no questions)
 */
const readline = require('readline');
const db = require('../src/db');
const audit = require('../src/shared/audit');
const password = require('../src/shared/password');

const USERNAME = /^[A-Za-z0-9][A-Za-z0-9._-]{2,49}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACTOR = { userId: null, username: 'SYSTEM', ip: null, userAgent: 'admin:create' };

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
const checkName = (v) => (v && v.length <= 150 ? null : 'Enter the full name.');
const checkEmail = (v) => (EMAIL.test(v) && v.length <= 150 ? null : 'Enter a valid e-mail address (the daily jobs and the codes go there).');

async function main() {
  let username = arg('username');
  let fullName = arg('name');
  let email = arg('email');
  const given = [username, fullName, email].every((v) => v !== undefined);
  if (given) {
    const problem = checkUsername(username) || checkName(fullName) || checkEmail(email);
    if (problem) throw new Error(problem);
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      username = await ask(rl, 'Username: ', checkUsername);
      fullName = await ask(rl, 'Full name: ', checkName);
      email = await ask(rl, 'E-mail: ', checkEmail);
    } finally {
      rl.close();
    }
  }

  const oneTime = password.generateOneTime();
  const hash = await password.hash(oneTime);
  await db.transaction(async (tx) => {
    const [role] = await tx.query("SELECT id FROM roles WHERE name = 'Administrator' AND full_access = 1 LIMIT 1");
    if (!role) throw new Error('The Administrator role is missing: run npm run migrate:up and npm run seed first.');
    const [taken] = await tx.query('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
    if (taken) throw new Error(`The username ${username} is already in use.`);
    const res = await tx.query(
      `INSERT INTO users (username, full_name, email, password_hash, role_id, is_active, must_change_password)
       VALUES (?, ?, ?, ?, ?, 1, 1)`,
      [username, fullName, email, hash, role.id]
    );
    await audit.record(tx, ACTOR, {
      action: 'INSERT',
      table: 'users',
      recordId: username,
      changes: [
        { field: 'username', from: null, to: username },
        { field: 'full_name', from: null, to: fullName },
        { field: 'email', from: null, to: email },
        { field: 'role', from: null, to: 'Administrator' },
        { field: 'credentials', from: null, to: 'One-time password issued (admin:create)' },
      ],
    });
    return res.insertId;
  });

  console.log('');
  console.log(`Administrator ${username} created. One-time password (shown once, write it down now):`);
  console.log('');
  console.log(`    ${oneTime}`);
  console.log('');
  console.log('They choose their own password at first sign-in.');
}

main()
  .then(() => db.close())
  .catch(async (err) => {
    console.error(`admin:create stopped: ${err.message}`);
    await db.close().catch(() => {});
    process.exit(1);
  });
