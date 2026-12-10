'use strict';

/*
 * Profile photos: set, replace, remove and read. A photo is personal data and kept as carefully as an account.
 *
 *   setPhoto(userId, buffer, actor)   checks and processes the picture (src/shared/image.js: JPEG, PNG or WebP from
 *                                     its own bytes, at most 2 MB, centre square, 256 px JPEG, metadata stripped),
 *                                     writes it under a random name and points the account at it; resolves the person
 *   removePhoto(userId, actor)        the initials again; resolves the person
 *   readPhoto(userId)                 { file, mime } to send, or a 404 when there is none (or the file is missing)
 *
 * The file is stored outside the web root, in storage/photos/ (backed up with the database by WP2's backup), one file
 * a person. The sequence is safe: the new file is written first; the account's row and the audit row are one
 * transaction; the old file is deleted only after that commits (a failed transaction deletes the new file instead).
 * The audit trail records only whether a photo exists (PHOTO_SET, PHOTO_REMOVE), never the image or its path.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config');
const db = require('../../db');
const audit = require('../../shared/audit');
const { processSquare } = require('../../shared/image');
const { personDto } = require('../../shared/person');
const profileRepo = require('./profile.repo');
const { notFound } = require('../../shared/errors');

const PHOTO_DIR = path.join(config.rootDir, 'storage', 'photos');
// a stored name is always 32 hex characters and .jpg: nothing else is ever read from the folder
const FILE_NAME = /^[0-9a-f]{32}\.jpg$/;

const fileOf = (name) => (name && FILE_NAME.test(name) ? path.join(PHOTO_DIR, name) : null);

async function removeQuietly(name) {
  const file = fileOf(name);
  if (!file) return;
  try {
    await fs.promises.unlink(file);
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`[OIS] An old profile photo could not be removed (${err.code}).`);
  }
}

const parseId = (raw) => {
  const id = Number.parseInt(raw, 10);
  return Number.isInteger(id) && id > 0 ? id : 0;
};

async function setPhoto(userIdRaw, buffer, actor) {
  const userId = parseId(userIdRaw);
  if (!userId || !(await profileRepo.findPhoto(userId))) throw notFound('Account not found.');
  const image = await processSquare(buffer);

  await fs.promises.mkdir(PHOTO_DIR, { recursive: true, mode: 0o700 });
  const name = `${crypto.randomBytes(16).toString('hex')}.${image.ext}`;
  await fs.promises.writeFile(fileOf(name), image.buffer, { mode: 0o600, flag: 'wx' });

  let oldName = null;
  try {
    await db.transaction(async (tx) => {
      const before = await profileRepo.findPhoto(userId, tx.connection, { lock: true });
      if (!before) throw notFound('Account not found.');
      oldName = before.photo_file;
      await profileRepo.setPhoto(userId, name, actor.userId, tx.connection);
      await audit.record(tx, actor, {
        action: 'PHOTO_SET',
        table: 'users',
        recordId: before.username,
        changes: [{ field: 'photo', from: before.photo_file ? 'A photo' : 'None (initials)', to: before.photo_file ? 'A new photo' : 'A photo' }],
      });
    });
  } catch (err) {
    await removeQuietly(name);
    throw err;
  }
  if (oldName && oldName !== name) await removeQuietly(oldName);
  return personDto(await profileRepo.findPhoto(userId));
}

async function removePhoto(userIdRaw, actor) {
  const userId = parseId(userIdRaw);
  let oldName = null;
  await db.transaction(async (tx) => {
    const before = await profileRepo.findPhoto(userId, tx.connection, { lock: true });
    if (!before) throw notFound('Account not found.');
    if (!before.photo_file) return;
    oldName = before.photo_file;
    await profileRepo.setPhoto(userId, null, actor.userId, tx.connection);
    await audit.record(tx, actor, {
      action: 'PHOTO_REMOVE',
      table: 'users',
      recordId: before.username,
      changes: [{ field: 'photo', from: 'A photo', to: 'None (initials)' }],
    });
  });
  if (oldName) await removeQuietly(oldName);
  return personDto(await profileRepo.findPhoto(userId));
}

/** The stored photo to send, or a 404 (no photo, or its file is missing: the screen falls back to the initials). */
async function readPhoto(userIdRaw) {
  const userId = parseId(userIdRaw);
  const row = userId ? await profileRepo.findPhoto(userId) : null;
  const file = row ? fileOf(row.photo_file) : null;
  if (!file) throw notFound('No photo.', 'NO_PHOTO');
  try {
    await fs.promises.access(file, fs.constants.R_OK);
  } catch (_) {
    throw notFound('No photo.', 'NO_PHOTO');
  }
  return { file, mime: 'image/jpeg' };
}

module.exports = { setPhoto, removePhoto, readPhoto, PHOTO_DIR };
