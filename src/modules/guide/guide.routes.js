'use strict';

/*
 * The User Guide's routes. Each is open to every signed-in, unlocked person (no privilege of its own, as Change
 * Password's) and sends only the parts of the guide that person's privileges allow.
 *
 *   GET /api/guide                          the contents
 *   GET /api/guide/chapters/:slug           one chapter
 *   GET /api/guide/where/:anchor            the chapter that holds a section or task (for #guide/<anchor>)
 *   GET /api/guide/search?q=                words, at least 2 characters, at most 10 results
 *   GET /api/guide/pictures/:chapter/:shot?device=desktop|phone&theme=light|dark
 *   GET /api/guide/book?device=desktop|phone&theme=light|dark   the PDF book with that set of pictures
 */
const express = require('express');
const service = require('./guide.service');
const { buildBook } = require('./guide.book');
const { requireAuth } = require('../../middleware/auth');
const { badRequest } = require('../../shared/errors');
const { sendPdf } = require('../../shared/printouts');
const { DEVICES, THEMES } = require('./guide.format');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  res.json({ data: service.listContents(req.user) });
});

router.get('/chapters/:slug', async (req, res) => {
  res.json({ data: service.chapterFor(req.user, req.params.slug) });
});

router.get('/where/:anchor', async (req, res) => {
  res.json({ data: service.locate(req.user, req.params.anchor) });
});

router.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) throw badRequest('Type at least 2 characters to search the guide.', 'SEARCH_TOO_SHORT');
  res.json({ data: service.searchFor(req.user, q) });
});

router.get('/pictures/:chapter/:shot', async (req, res) => {
  const { device = 'desktop', theme = 'light' } = req.query;
  if (!DEVICES.includes(device) || !THEMES.includes(theme)) throw badRequest('A picture is for the desktop or the phone, in the light or the dark theme.');
  const file = service.pictureFile(req.user, req.params.chapter, req.params.shot, device, theme);
  // the file is retaken whenever its screen changes: always ask the server whether it is still the same
  res.sendFile(file, { dotfiles: 'deny', headers: { 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' } });
});

router.get('/book', async (req, res) => {
  const { device = 'desktop', theme = 'light' } = req.query;
  if (!DEVICES.includes(device) || !THEMES.includes(theme)) throw badRequest('A book is for the desktop or the phone, in the light or the dark theme.');
  sendPdf(res, { buffer: await buildBook(req.user, { device, theme }), fileName: `OIS_User_Guide_${device}_${theme}.pdf` });
});

module.exports = router;
