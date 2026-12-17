#!/usr/bin/env node
'use strict';

/*
 * npm run vault:keygen: writes a new vault key file where VAULT_KEY_FILE points (default
 * storage/keys/vault.key.json). Refuses to overwrite an existing file: a lost key loses every secret it
 * encrypted. To add a new key version to an existing file (key rotation), run scripts/vault/rotate-key.js --new-key (WP6).
 *
 * The file is written with owner-only permissions and its key is never printed. Keep an offline copy with
 * the two key custodians (docs/runbooks/key-custody.md), and never next to a database backup.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const root = path.join(__dirname, '..', '..');
const target = path.resolve(root, process.env.VAULT_KEY_FILE || 'storage/keys/vault.key.json');

if (fs.existsSync(target)) {
  console.error(`A vault key file already exists at ${path.relative(root, target) || target}. Not overwritten.`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
const body = { current: 1, keys: { 1: crypto.randomBytes(32).toString('hex') }, createdAt: new Date().toISOString() };
fs.writeFileSync(target, `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
console.log(`Wrote a new vault key (version 1) to ${path.relative(root, target) || target}.`);
if (!process.env.VAULT_KEY_FILE) console.log('Set VAULT_KEY_FILE in .env to this path.');
