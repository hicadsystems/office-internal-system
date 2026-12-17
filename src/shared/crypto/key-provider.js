'use strict';

/*
 * The key provider: the ONLY code that knows where the vault's master key lives. Everything that encrypts or
 * decrypts goes through src/shared/crypto/aes-gcm.js, which asks this file for a key by version.
 *
 *   currentVersion()   the version new secrets are encrypted with
 *   getKey(version)    the 32-byte key of that version (a Buffer); throws for an unknown version
 *   assertReady()      throws when there is no usable current key (the server refuses to start in production)
 *   addVersion()       key rotation (WP6): writes a new random key into VAULT_KEY_FILE as the next version and makes it
 *                      current; returns the version, never the key. scripts/vault/rotate-key.js --new-key calls it, then
 *                      re-encrypts every secret and 2FA secret to it. The old versions stay in the file until the
 *                      rotation has finished (docs/runbooks: remove an old version only once nothing uses it).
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
const crypto = require('crypto');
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

// the key file's modification time when it was read: a rotation (addVersion, in another process) is picked up without
// a restart, so a running server reads what the rotation script re-encrypted (WP6)
function fileStamp() {
  try { return fs.statSync(config.vault.keyFile).mtimeMs; } catch (_) { return null; }
}

function load() {
  if (cache && (!config.vault.keyFile || cache.stamp === fileStamp())) return cache;
  let found;
  if (config.vault.keyFile) found = { ...fromFile(config.vault.keyFile), stamp: fileStamp() };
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

/**
 * Key rotation: a new random 32-byte key as the next version in VAULT_KEY_FILE, made current. The file is rewritten
 * whole with owner-only permissions; the previous versions stay so what they encrypted can still be read until
 * rotate-key.js has moved it on. With VAULT_KEY_<n> variables there is no file to write: add VAULT_KEY_<n+1> and set
 * VAULT_KEY_CURRENT by hand, then run the rotation. Returns the new version (never the key).
 */
function addVersion() {
  const file = config.vault.keyFile;
  if (!file) throw new Error('A new key version is written to VAULT_KEY_FILE. With VAULT_KEY_<n> variables, add the next one and set VAULT_KEY_CURRENT.');
  const { keys } = fromFile(file);
  const next = Math.max(0, ...keys.keys()) + 1;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`The vault key file could not be read (VAULT_KEY_FILE): ${err.code || 'invalid JSON'}.`);
  }
  parsed.keys = { ...(parsed.keys || {}), [next]: crypto.randomBytes(32).toString('hex') };
  parsed.current = next;
  parsed.rotatedAt = new Date().toISOString();
  fs.writeFileSync(file, `${JSON.stringify(parsed, null, 2)}\n`, { mode: 0o600 });
  cache = null;
  load();
  return next;
}

/** Where the key came from, for check:host (never the key). */
function describeSource() {
  const { source, current, keys } = load();
  return { source, current, versions: [...keys.keys()].sort((a, b) => a - b) };
}

module.exports = { currentVersion, getKey, assertReady, describeSource, addVersion };
