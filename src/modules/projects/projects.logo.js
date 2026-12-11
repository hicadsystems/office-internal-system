'use strict';

/*
 * Project logos (WP3; CONVENTIONS.md, Project logos): set, replace, remove and read. A project's logo is its avatar
 * everywhere (owner, 10/12/2026).
 *
 *   setLogo(projectId, buffer, ctx)   an administrator or one of the project's leads (403 LOGO_FORBIDDEN otherwise):
 *                                     checks and processes the picture (src/shared/image.js: JPEG, PNG or WebP from its
 *                                     own bytes, no SVG, at most 2 MB, centre square, 256 px, metadata stripped,
 *                                     TRANSPARENCY KEPT: written as a PNG, never flattened), writes it under a random
 *                                     name and points the project at it; resolves the projectDto
 *   removeLogo(projectId, ctx)        the same people; the project's own avatar again; resolves the projectDto
 *   readLogo(projectId)               { file, mime } to send, or a 404 when there is none (or the file is missing)
 *
 * The file is kept outside the web root, in storage/logos/ (backed up with the database by WP2's backup), one file a
 * project. The sequence is profile.service.js's: the new file is written first; the project's row and the audit row
 * are one transaction; the old file is deleted only after that commits (a failed transaction deletes the new file).
 * The audit trail records only whether a logo exists (LOGO_SET, LOGO_REMOVE), never the image or its file name.
 * PNG is the format (owner decision 3: PNG by default, WebP only where its encoder is proven on the host).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../../config');
const db = require('../../db');
const audit = require('../../shared/audit');
const { processSquare } = require('../../shared/image');
const { projectDto } = require('../../shared/project');
const { notFound, forbidden } = require('../../shared/errors');
const repo = require('./projects.repo');

const LOGO_DIR = path.join(config.rootDir, 'storage', 'logos');
// a stored name is always 32 hex characters and .png: nothing else is ever read from the folder
const FILE_NAME = /^[0-9a-f]{32}\.png$/;

const fileOf = (name) => (name && FILE_NAME.test(name) ? path.join(LOGO_DIR, name) : null);

async function removeQuietly(name) {
  const file = fileOf(name);
  if (!file) return;
  try {
    await fs.promises.unlink(file);
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`[OIS] An old project logo could not be removed (${err.code}).`);
  }
}

const parseId = (raw) => {
  const id = Number.parseInt(raw, 10);
  return Number.isInteger(id) && id > 0 ? id : 0;
};

/** Only an administrator or one of the project's leads changes the logo (owner decision 2). */
async function requireLead(ctx, projectId, conn) {
  if (ctx.fullAccess) return;
  const role = await repo.roleOf(ctx.userId, projectId, conn);
  if (role !== 'lead') throw forbidden('Only an administrator or one of the project\'s leads can change its logo.', 'LOGO_FORBIDDEN');
}

async function setLogo(projectIdRaw, buffer, ctx) {
  const projectId = parseId(projectIdRaw);
  if (!projectId || !(await repo.findLogo(projectId))) throw notFound('Project not found.');
  await requireLead(ctx, projectId);
  const image = await processSquare(buffer, { format: 'png', flatten: false, codePrefix: 'LOGO', noun: 'logo' });

  await fs.promises.mkdir(LOGO_DIR, { recursive: true, mode: 0o700 });
  const name = `${crypto.randomBytes(16).toString('hex')}.${image.ext}`;
  await fs.promises.writeFile(fileOf(name), image.buffer, { mode: 0o600, flag: 'wx' });

  let oldName = null;
  try {
    await db.transaction(async (tx) => {
      const before = await repo.findLogo(projectId, tx.connection, { lock: true });
      if (!before) throw notFound('Project not found.');
      await requireLead(ctx, projectId, tx.connection);
      oldName = before.logo_file;
      await repo.setLogo(projectId, name, ctx.userId, tx.connection);
      await audit.record(tx, ctx.actor, {
        action: 'LOGO_SET',
        table: 'projects',
        recordId: projectId,
        changes: [{ field: 'logo', from: before.logo_file ? 'A logo' : 'None (the project\'s own avatar)', to: before.logo_file ? 'A new logo' : 'A logo' }],
      });
    });
  } catch (err) {
    await removeQuietly(name);
    throw err;
  }
  if (oldName && oldName !== name) await removeQuietly(oldName);
  return projectDto(await repo.findLogo(projectId));
}

async function removeLogo(projectIdRaw, ctx) {
  const projectId = parseId(projectIdRaw);
  let oldName = null;
  await db.transaction(async (tx) => {
    const before = projectId ? await repo.findLogo(projectId, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Project not found.');
    await requireLead(ctx, projectId, tx.connection);
    if (!before.logo_file) return;
    oldName = before.logo_file;
    await repo.setLogo(projectId, null, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'LOGO_REMOVE',
      table: 'projects',
      recordId: projectId,
      changes: [{ field: 'logo', from: 'A logo', to: 'None (the project\'s own avatar)' }],
    });
  });
  if (oldName) await removeQuietly(oldName);
  return projectDto(await repo.findLogo(projectId));
}

/** The stored logo to send, or a 404 (no logo, or its file is missing: the screen falls back to the avatar). */
async function readLogo(projectIdRaw) {
  const projectId = parseId(projectIdRaw);
  const row = projectId ? await repo.findLogo(projectId) : null;
  const file = row ? fileOf(row.logo_file) : null;
  if (!file) throw notFound('No logo.', 'NO_LOGO');
  try {
    await fs.promises.access(file, fs.constants.R_OK);
  } catch (_) {
    throw notFound('No logo.', 'NO_LOGO');
  }
  return { file, mime: 'image/png' };
}

module.exports = { setLogo, removeLogo, readLogo, LOGO_DIR };
