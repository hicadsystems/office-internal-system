'use strict';

/*
 * /api/tables/<slug>: one set of routes per table in tables.config.js, each guarded by that
 * table's own privilege (screen `tables.<slug>`: view, add, edit, delete).
 *
 *   GET    /api/tables/<slug>/meta   the columns and dropdown rows the dialog needs      (view)
 *   GET    /api/tables/<slug>        ?q=&status=&page=   10 rows a page                  (view)
 *   GET    /api/tables/<slug>/print  ?q=&status=   Print List: the whole filtered list as  (view)
 *                                    a PDF (P1); 422 TOO_MANY_LINES over 3,000 lines
 *   GET    /api/tables/<slug>/:id    one row, and where it is used                       (view)
 *   POST   /api/tables/<slug>                                                            (add)
 *   PUT    /api/tables/<slug>/:id                                                        (edit)
 *   DELETE /api/tables/<slug>/:id    refused with 409 IN_USE when anything refers to it,  (delete)
 *                                    and with 409 SYSTEM_ROW for a system row; PUT too when
 *                                    a system row's code or category would change
 */
const express = require('express');
const service = require('./tables.service');
const { printList } = require('./tables.printouts');
const { sendPdf } = require('../../shared/printouts');
const { TABLES } = require('./tables.config');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

for (const t of TABLES) {
  const screen = `tables.${t.slug}`;
  const base = `/${t.slug}`;

  router.get(`${base}/meta`, requirePrivilege(screen, 'view'), async (_req, res) => {
    res.json({ data: await service.getMeta(t.slug) });
  });

  // the list as a PDF (Print List), following the search and status filter; before `/:id`
  router.get(`${base}/print`, requirePrivilege(screen, 'view'), async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    sendPdf(res, await printList(t.slug, { q, status }, req.user.fullName || req.user.username));
  });

  router.get(base, requirePrivilege(screen, 'view'), async (req, res) => {
    const r = await service.list(t.slug, req.query);
    res.json({ data: r.items, meta: { total: r.total, page: r.page, pageSize: r.pageSize, totalPages: r.totalPages } });
  });

  router.get(`${base}/:id`, requirePrivilege(screen, 'view'), async (req, res) => {
    res.json({ data: await service.get(t.slug, req.params.id) });
  });

  router.post(base, requirePrivilege(screen, 'add'), async (req, res) => {
    res.status(201).json({ data: await service.create(t.slug, req.body, req.actor) });
  });

  router.put(`${base}/:id`, requirePrivilege(screen, 'edit'), async (req, res) => {
    res.json({ data: await service.update(t.slug, req.params.id, req.body, req.actor) });
  });

  router.delete(`${base}/:id`, requirePrivilege(screen, 'delete'), async (req, res) => {
    res.json({ data: await service.remove(t.slug, req.params.id, req.actor) });
  });
}

module.exports = router;
