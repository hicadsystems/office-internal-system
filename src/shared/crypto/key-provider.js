'use strict';

/*
 * The key provider: the ONLY code that knows where the vault's master key lives. Everything that encrypts or
 * decrypts goes through src/shared/crypto/aes-gcm.js, which asks this file for a key by version.
 *
 *   currentVersion()   the version new secrets are encrypted with
 *   getKey(version)    the 32-byte key of that version (a Buffer); throws for an unknown version
 *   assertReady()      throws when there is no usable current key (the server refuses to start in production)
 *
 * Where the keys come from, in this order:
 *   1. VAULT_KEY_FILE: a JSON file written by `npm run vault:keygen`:
 *        { "current": 1, "keys": { "1": "<64 hex characters>" } }
 *      Kept outside the folders the host backs up where it allows that, and never with a database backup.
 *   2. VAULT_KEY_<n> variables (64 hex characters each) and VAULT_KEY_CURRENT (the version to encrypt with).
 * Later this file can ask a secrets manager instead; nothing else changes.
 *
 * Never logs, returns over HTTP or prints a key. Error messages name the version and the source, never a value.
 */
const fs = require('fs');
const config = require('../../config');

const HEX_KEY = /^[0-9a-f]{64}$/i;
let cache = null;

function fromFile(file) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`The vault key file could not be read (VAULT_KEY_FILE): ${err.code || 'invalid JSON'}.`);
  }
  const keys = new Map();
  for (const [v, hex] of Object.entries(parsed.keys || {})) {
    const version = Number.parseInt(v, 10);
    if (!Number.isInteger(version) || version < 1 || !HEX_KEY.test(String(hex))) {
      throw new Error(`The vault key file has an invalid key (version ${v}).`);
    }
    keys.set(version, Buffer.from(String(hex), 'hex'));
  }
  return { current: Number.parseInt(parsed.current, 10), keys, source: 'VAULT_KEY_FILE' };
}

function fromEnv() {
  const keys = new Map();
  for (const [name, value] of Object.entries(process.env)) {
    const m = /^VAULT_KEY_(\d+)$/.exec(name);
    if (!m) continue;
    if (!HEX_KEY.test(String(value).trim())) throw new Error(`${name} must be 64 hexadecimal characters.`);
    keys.set(Number(m[1]), Buffer.from(String(value).trim(), 'hex'));
  }
  const current = Number.parseInt(process.env.VAULT_KEY_CURRENT || (keys.size ? Math.max(...keys.keys()) : ''), 10);
  return { current, keys, source: 'VAULT_KEY_<n>' };
}

function load() {
  if (cache) return cache;
  let found;
  if (config.vault.keyFile) found = fromFile(config.vault.keyFile);
  else found = fromEnv();
  if (!found.keys.size) {
    throw new Error('No vault key is set: set VAULT_KEY_FILE (npm run vault:keygen) or VAULT_KEY_1.');
  }
  if (!Number.isInteger(found.current) || !found.keys.has(found.current)) {
    throw new Error(`The current vault key version is missing from ${found.source}.`);
  }
  cache = found;
  return cache;
}

function currentVersion() {
  return load().current;
}

function getKey(version) {
  const v = Number(version);
  const key = load().keys.get(v);
  if (!key) throw new Error(`No vault key has version ${version}.`);
  return key;
}

function assertReady() {
  load();
}

/** Where the key came from, for check:host (never the key). */
function describeSource() {
  const { source, current, keys } = load();
  return { source, current, versions: [...keys.keys()].sort((a, b) => a - b) };
}

module.exports = { currentVersion, getKey, assertReady, describeSource };
