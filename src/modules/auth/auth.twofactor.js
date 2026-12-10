'use strict';

/*
 * Two-step sign-in: the TOTP secret, its codes and the recovery codes. Pure helpers; the service decides when they
 * are used and writes what they return.
 *
 *   newSecret()                       a new Base32 secret (20 random bytes) and its encrypted box to store
 *   openSecret(row)                   the secret, decrypted from a users row's totp_* columns
 *   checkCode(secret, code, lastStep) { ok, step }: a 6-digit code for now or 30 seconds either side, never for a
 *                                     time step at or before lastStep (so a code works once)
 *   enrolment(secret, username)       what the enrolment step shows: the key in groups of four, and the QR picture
 *   newRecoveryCodes()                ten codes XXXX-XXXX (8 characters from a 32-character set) and their hashes
 *   matchRecoveryCode(typed, rows)    the row whose hash matches what was typed, or null
 *
 * The secret is encrypted with the vault's key (src/shared/crypto/aes-gcm.js), never stored or logged in clear;
 * recovery codes are kept only as bcrypt hashes and shown once.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const otp = require('otplib');
const aesGcm = require('../../shared/crypto/aes-gcm');

const ISSUER = 'OIS';
const PERIOD = 30;
// a code of the step before or after now is accepted too (a phone's clock a little off)
const TOLERANCE_SECONDS = PERIOD;
const RECOVERY_COUNT = 10;
// no 0/O, 1/I: a code is read off paper and typed
const RECOVERY_SET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECOVERY_ROUNDS = 10;

function newSecret() {
  const secret = otp.generateSecret({ length: 20 });
  return { secret, box: aesGcm.encrypt(secret) };
}

function openSecret(row) {
  if (!row || !row.totp_ciphertext) return null;
  return aesGcm.decrypt({ keyVersion: row.totp_key_version, iv: row.totp_iv, tag: row.totp_tag, ciphertext: row.totp_ciphertext });
}

const cleanCode = (code) => String(code ?? '').replace(/\s+/g, '');

async function checkCode(secret, code, lastStep = null) {
  const token = cleanCode(code);
  if (!secret || !/^\d{6}$/.test(token)) return { ok: false, step: null };
  try {
    const result = await otp.verify({
      secret,
      token,
      epochTolerance: TOLERANCE_SECONDS,
      ...(lastStep !== null && lastStep !== undefined ? { afterTimeStep: Number(lastStep) } : {}),
    });
    return result && result.valid ? { ok: true, step: Number(result.timeStep) } : { ok: false, step: null };
  } catch (_) {
    return { ok: false, step: null };
  }
}

/** The key as the person types it (groups of four) and the QR picture of the otpauth:// address, as a data URL. */
async function enrolment(secret, username) {
  const uri = otp.generateURI({ issuer: ISSUER, label: username, secret });
  const qr = await QRCode.toDataURL(uri, { errorCorrectionLevel: 'M', margin: 1, scale: 6 });
  return { key: secret.replace(/(.{4})/g, '$1 ').trim(), qr };
}

function oneRecoveryCode() {
  let s = '';
  for (let i = 0; i < 8; i += 1) s += RECOVERY_SET[crypto.randomInt(RECOVERY_SET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

/** What a person typed, the way a code is hashed: capitals, no dash or space. */
const normalRecovery = (typed) => String(typed ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

async function newRecoveryCodes() {
  const codes = [];
  while (codes.length < RECOVERY_COUNT) {
    const c = oneRecoveryCode();
    if (!codes.includes(c)) codes.push(c);
  }
  const hashes = await Promise.all(codes.map((c) => bcrypt.hash(normalRecovery(c), RECOVERY_ROUNDS)));
  return { codes, hashes };
}

async function matchRecoveryCode(typed, rows) {
  const clean = normalRecovery(typed);
  if (clean.length !== 8) return null;
  for (const row of rows) {
    // eslint-disable-next-line no-await-in-loop
    if (await bcrypt.compare(clean, row.code_hash)) return row;
  }
  return null;
}

module.exports = {
  newSecret,
  openSecret,
  checkCode,
  enrolment,
  newRecoveryCodes,
  matchRecoveryCode,
  normalRecovery,
  RECOVERY_COUNT,
};
