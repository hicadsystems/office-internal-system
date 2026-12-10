'use strict';

/*
 * Demo data, development and tests only (the migrator never runs src/db/seeds/demo/ in production): the fixed 2FA
 * secrets of the demo accounts, so the walkthroughs can make their codes. A SQL seed cannot write them, because a
 * TOTP secret is stored encrypted with this machine's own vault key (src/shared/crypto/aes-gcm.js). Each secret is
 * invented, Base32, and exists nowhere but development. An account that is already enrolled is left alone, so a
 * rerun changes nothing. Without a vault key (npm run vault:keygen) the accounts are left without 2FA, with a warning.
 */
const aesGcm = require('../../../shared/crypto/aes-gcm');
const keyProvider = require('../../../shared/crypto/key-provider');

// invented, development only: never a real account's secret
const TOTP_SECRETS = Object.freeze({
  admin: 'OISDEMOADMINTOTPSECRETAAAAAAAAAA',
  lead1: 'OISDEMOLEADONETOTPSECRETAAAAAAAA',
  dev1: 'OISDEMODEVONETOTPSECRETAAAAAAAAA',
  dev2: 'OISDEMODEVTWOTOTPSECRETAAAAAAAAA',
  locked1: 'OISDEMOLOCKEDTOTPSECRETAAAAAAAAA',
  inactive1: 'OISDEMOINACTIVETOTPSECRETAAAAAAA',
});

async function run(conn) {
  try {
    keyProvider.assertReady();
  } catch (_) {
    console.warn('[seed] No vault key: the demo accounts are left without 2FA. Run npm run vault:keygen, then npm run seed.');
    return 0;
  }
  let written = 0;
  for (const [username, secret] of Object.entries(TOTP_SECRETS)) {
    const box = aesGcm.encrypt(secret);
    const [res] = await conn.query(
      `UPDATE users
          SET totp_key_version = ?, totp_iv = ?, totp_tag = ?, totp_ciphertext = ?, totp_enabled_at = NOW()
        WHERE username = ? AND totp_enabled_at IS NULL AND totp_ciphertext IS NULL`,
      [box.keyVersion, box.iv, box.tag, box.ciphertext, username]
    );
    written += res.affectedRows || 0;
  }
  return written;
}

module.exports = { run, TOTP_SECRETS };
