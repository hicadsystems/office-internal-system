'use strict';

const express = require('express');
const usersService = require('./users.service');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();

router.use(requireAuth);

// A one-time password is in the answer once and must not be kept by a cache.
const noStore = (res) => res.set('Cache-Control', 'no-store');

// GET /api/users?q=&roleId=&active=1|0&page=1
router.get('/', requirePrivilege('admin.users', 'view'), async (req, res) => {
  const r = await usersService.list(req.query);
  res.json({ data: r.items, meta: { page: r.page, pageSize: r.pageSize, total: r.total, totalPages: r.totalPages } });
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

module.exports = router;
