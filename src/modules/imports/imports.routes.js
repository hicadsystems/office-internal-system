'use strict';

/*
 * /api/imports (WP5). Every route after requireAuth carries its privilege: imports.<type> add, one per type.
 *
 *   GET  /                      the imports the person may run, with their template columns     (any imports.* add)
 *   GET  /:type/template        the template (.xlsx)                                             (imports.<type> add)
 *   POST /:type/review          the file's raw bytes: every row read and checked, nothing saved (imports.<type> add)
 *   POST /:type/problems        the same file: its problem rows as an .xlsx                      (imports.<type> add)
 *   POST /:type?expect=N        the same file: the ready rows imported in one transaction        (imports.<type> add)
 *
 * :type is clients, projects or servers. A file is the request's body (application/octet-stream), at most 5 MB:
 * a larger one is refused with 413 IMPORT_TOO_LARGE before it is read further.
 */
const express = require('express');
const service = require('./imports.service');
const { TYPE_NAMES } = require('./imports.types');
const { AppError } = require('../../shared/errors');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege, requireAnyPrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const raw = express.raw({ type: () => true, limit: service.MAX_FILE_BYTES });
function fileBody(req, res, next) {
  raw(req, res, (err) => {
    if (err && err.type === 'entity.too.large') {
      return next(new AppError(413, 'IMPORT_TOO_LARGE', 'The file is larger than 5 MB. Split it into smaller files.'));
    }
    return next(err);
  });
}

const ctx = (req) => ({ actor: req.actor, userId: req.user.id });

function sendXlsx(res, { buffer, filename }) {
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(buffer);
}

router.get('/', requireAnyPrivilege(TYPE_NAMES.map((t) => [`imports.${t}`, 'add'])), async (req, res) => {
  res.json({ data: service.types((screen, action) => req.can(screen, action)) });
});

// one set of routes per type, each with its own privilege
for (const type of TYPE_NAMES) {
  const ADD = requirePrivilege(`imports.${type}`, 'add');
  router.get(`/${type}/template`, ADD, async (_req, res) => sendXlsx(res, await service.template(type)));
  router.post(`/${type}/review`, ADD, fileBody, async (req, res) => res.json({ data: await service.review(type, req.body) }));
  router.post(`/${type}/problems`, ADD, fileBody, async (req, res) => sendXlsx(res, await service.problemsFile(type, req.body)));
  router.post(`/${type}`, ADD, fileBody, async (req, res) => {
    const expect = typeof req.query.expect === 'string' ? req.query.expect : null;
    res.status(201).json({ data: await service.importRows(type, req.body, expect, ctx(req)) });
  });
}

module.exports = router;
