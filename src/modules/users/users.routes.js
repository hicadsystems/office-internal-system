'use strict';

const express = require('express');
const usersService = require('./users.service');
const profileService = require('../profile/profile.service');
const { photoBody } = require('../profile/profile.upload');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();

router.use(requireAuth);

// A one-time password is in the answer once and must not be kept by a cache.
const noStore = (res) => res.set('Cache-Control', 'no-store');

// GET /api/users?q=&roleId=&active=1|0&page=1
router.get('/', requirePrivilege('admin.users', 'view'), async (req, res) => {
  const r = await usersService.list(req.query);
  res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages, adminsWithTwoFactor: r.adminsWithTwoFactor } });
});

router.get('/meta', requirePrivilege('admin.users', 'view'), async (_req, res) => {
  res.json({ data: await usersService.meta() });
});

router.get('/:id', requirePrivilege('admin.users', 'view'), async (req, res) => {
  res.json({ data: await usersService.get(req.params.id) });
});

router.post('/', requirePrivilege('admin.users', 'add'), async (req, res) => {
  noStore(res);
  res.status(201).json({ data: await usersService.create(req.body || {}, req.actor) });
});

router.put('/:id', requirePrivilege('admin.users', 'edit'), async (req, res) => {
  res.json({ data: await usersService.update(req.params.id, req.body || {}, req.actor) });
});

router.post('/:id/deactivate', requirePrivilege('admin.users', 'edit'), async (req, res) => {
  res.json({ data: await usersService.setActive(req.params.id, false, req.actor) });
});

router.post('/:id/reactivate', requirePrivilege('admin.users', 'edit'), async (req, res) => {
  res.json({ data: await usersService.setActive(req.params.id, true, req.actor) });
});

router.post('/:id/reset-password', requirePrivilege('admin.users', 'edit'), async (req, res) => {
  noStore(res);
  res.json({ data: await usersService.resetPassword(req.params.id, req.actor) });
});

router.post('/:id/reset-2fa', requirePrivilege('admin.users', 'edit'), async (req, res) => {
  res.json({ data: await usersService.resetTwoFactor(req.params.id, req.actor) });
});

router.post('/:id/unlock', requirePrivilege('admin.users', 'edit'), async (req, res) => {
  res.json({ data: await usersService.unlock(req.params.id, req.actor) });
});

// An administrator sets, replaces or removes another person's photo (their own works here too)
router.put('/:id/photo', requirePrivilege('admin.users', 'edit'), photoBody, async (req, res) => {
  res.json({ data: { person: await profileService.setPhoto(req.params.id, req.body, req.actor) } });
});

router.delete('/:id/photo', requirePrivilege('admin.users', 'edit'), async (req, res) => {
  res.json({ data: { person: await profileService.removePhoto(req.params.id, req.actor) } });
});

module.exports = router;
