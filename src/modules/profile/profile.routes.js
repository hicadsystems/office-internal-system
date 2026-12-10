'use strict';

/*
 * Profile photos. Public module guarding its own routes with requireAuth (see profile.module.js): a photo is
 * served only to a signed-in person, never as a static file and never from public/; a person changes only their own
 * here (an administrator changes another's through /api/users/:id/photo).
 *
 * The picture comes as the request's raw bytes (application/octet-stream, at most 2 MB): its type is read from the
 * bytes by src/shared/image.js, never from a name or a stated type.
 */
const express = require('express');
const profileService = require('./profile.service');
const { photoBody } = require('./profile.upload');
const { requireAuth } = require('../../middleware/auth');

const router = express.Router();

router.get('/photo/:userId', requireAuth, async (req, res) => {
  const { file, mime } = await profileService.readPhoto(req.params.userId);
  res.set({
    'Content-Type': mime,
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  });
  res.sendFile(file, { headers: { 'Content-Type': mime }, dotfiles: 'deny', lastModified: false, etag: false });
});

router.put('/photo', requireAuth, photoBody, async (req, res) => {
  res.json({ data: { person: await profileService.setPhoto(req.user.id, req.body, req.actor) } });
});

router.delete('/photo', requireAuth, async (req, res) => {
  res.json({ data: { person: await profileService.removePhoto(req.user.id, req.actor) } });
});

module.exports = router;
