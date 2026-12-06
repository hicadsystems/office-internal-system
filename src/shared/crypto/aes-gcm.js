'use strict';

/*
 * AES-256-GCM: the ONLY code that encrypts and decrypts with the vault's master key (the key itself comes from
 * key-provider.js). Used by the vault (WP6) for secrets and by WP1 for 2FA secrets.
 *
 *   encrypt(plaintext)  → { keyVersion, iv, tag, ciphertext }   (iv 12 bytes, tag 16 bytes, Buffers)
 *   decrypt({ keyVersion, iv, tag, ciphertext })  → the plaintext (a string)
 *
 * Every encryption has a fresh random IV. A changed ciphertext, tag or IV fails to decrypt (GCM authenticates
 * it); the error says only that the value could not be decrypted. Plaintext is never logged.
 */
const crypto = require('crypto');
const keyProvider = require('./key-provider');

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encrypt(plaintext) {
  if (typeof plaintext !== 'string') throw new TypeError('encrypt() takes a string.');
  const keyVersion = keyProvider.currentVersion();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, keyProvider.getKey(keyVersion), iv, { authTagLength: TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return { keyVersion, iv, tag: cipher.getAuthTag(), ciphertext };
}

function decrypt({ keyVersion, iv, tag, ciphertext }) {
  const asBuffer = (v) => (Buffer.isBuffer(v) ? v : Buffer.from(v || []));
  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, keyProvider.getKey(keyVersion), asBuffer(iv), { authTagLength: TAG_BYTES });
    decipher.setAuthTag(asBuffer(tag));
    return Buffer.concat([decipher.update(asBuffer(ciphertext)), decipher.final()]).toString('utf8');
  } catch (_) {
    throw new Error('The value could not be decrypted (wrong key version, or the stored value was changed).');
  }
}

module.exports = { encrypt, decrypt, IV_BYTES, TAG_BYTES };
