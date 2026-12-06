'use strict';

const express = require('express');
const auditService = require('./audit.service');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();

router.use(requireAuth);
router.use(requirePrivilege('admin.audit', 'view'));

// GET /api/audit?from=YYYY-MM-DD&to=YYYY-MM-DD&user=&userId=&action=&table=&record=&page=1
router.get(
  '/',
  async (req, res) => {
    const result = await auditService.listEntries(req.query);
    res.json({
      data: result.items,
      meta: { page: result.page, pageSize: result.pageSize, total: result.total, totalPages: result.totalPages },
    });
  }
);

router.get(
  '/filters',
  async (_req, res) => {
    res.json({ data: await auditService.getFilterOptions() });
  }
);

router.get(
  '/:id',
  async (req, res) => {
    res.json({ data: await auditService.getEntry(req.params.id) });
  }
);

module.exports = router;
