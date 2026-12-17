#!/usr/bin/env node
'use strict';

/*
 * Key rotation (WP6; plan, section 2): re-encrypts every secret, and every 2FA secret, to the key provider's current
 * version.
 *
 *   node scripts/vault/rotate-key.js --new-key     adds a new key version to VAULT_KEY_FILE, makes it current, then
 *                                                 re-encrypts everything to it
 *   node scripts/vault/rotate-key.js               re-encrypts whatever is not on the current version yet (after a
 *                                                 failure, or after the current version was set by hand)
 *   --batch <n>                                    rows per transaction (default 100)
 *
 * Each batch is one transaction: its rows are locked, decrypted with their own version, encrypted with the current one,
 * written, and each is audited as ROTATE by SYSTEM (the version from and to; never a value). A failure stops the run
 * with what is left; run it again (without --new-key) and it finishes the rest, because only rows not yet on the
 * current version are read. Wiped secrets have nothing to rotate. Remove an old key version from the file only once
 * this reports nothing left on it, and keep the new file's offline copies with the key custodians.
 *
 * Nothing here prints a key or a value.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const SYSTEM = Object.freeze({ userId: null, username: 'SYSTEM', ip: null, userAgent: 'rotate-key' });

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function rotateAll({ newKey = false, batch = 100, log = console.log } = {}) {
  /* eslint-disable global-require */
  const db = require('../../src/db');
  const audit = require('../../src/shared/audit');
  const aesGcm = require('../../src/shared/crypto/aes-gcm');
  const keyProvider = require('../../src/shared/crypto/key-provider');
  const repo = require('../../src/modules/vault/vault.repo');
  /* eslint-enable global-require */
  keyProvider.assertReady();
  if (newKey) log(`Added key version ${keyProvider.addVersion()} and made it current.`);
  const version = keyProvider.currentVersion();
  const done = { secrets: 0, totp: 0 };

  // secrets, then 2FA secrets: one transaction per batch, so a failure keeps what was already done
  for (const kind of ['secrets', 'totp']) {
    for (;;) {
      const n = await db.transaction(async (tx) => {
        const rows = kind === 'secrets' ? await repo.payloadBatch(version, batch, tx.connection) : await repo.totpBatch(version, batch, tx.connection);
        for (const r of rows) {
          if (kind === 'secrets') {
            const box = aesGcm.encrypt(aesGcm.decrypt({ keyVersion: r.key_version, iv: r.iv, tag: r.auth_tag, ciphertext: r.ciphertext }));
            await repo.setPayload(r.id, box, tx.connection);
            await audit.record(tx, SYSTEM, { action: 'ROTATE', table: 'secrets', recordId: r.id, changes: [{ field: 'label', from: r.label, to: r.label }, { field: 'key_version', from: r.key_version, to: box.keyVersion }] });
          } else {
            const box = aesGcm.encrypt(aesGcm.decrypt({ keyVersion: r.totp_key_version, iv: r.totp_iv, tag: r.totp_tag, ciphertext: r.totp_ciphertext }));
            await repo.setTotp(r.id, box, tx.connection);
            await audit.record(tx, SYSTEM, { action: 'ROTATE', table: 'users', recordId: r.id, changes: [{ field: 'username', from: r.username, to: r.username }, { field: 'key_version', from: r.totp_key_version, to: box.keyVersion }] });
          }
        }
        return rows.length;
      });
      done[kind] += n;
      if (n < batch) break;
    }
  }
  const left = await repo.versionCounts();
  const behind = [...left.secrets, ...left.totp].filter((r) => Number(r.key_version) !== version).reduce((a, r) => a + Number(r.n), 0);
  log(`Key version ${version}: ${done.secrets} secret(s) and ${done.totp} 2FA secret(s) re-encrypted; ${behind} left on another version.`);
  return { version, ...done, behind };
}

module.exports = { rotateAll };

if (require.main === module) {
  const batch = Math.max(1, Math.min(1000, Number.parseInt(argValue('--batch', '100'), 10) || 100));
  rotateAll({ newKey: process.argv.includes('--new-key'), batch })
    .then(async (r) => {
      await require('../../src/db').close(); // eslint-disable-line global-require
      process.exit(r.behind ? 1 : 0);
    })
    .catch(async (err) => {
      // the message only: an error here never carries a value
      console.error(`Key rotation stopped: ${err.message} Run it again (without --new-key) to finish the rest.`);
      try { await require('../../src/db').close(); } catch (_) { /* ignore */ } // eslint-disable-line global-require
      process.exit(1);
    });
}
