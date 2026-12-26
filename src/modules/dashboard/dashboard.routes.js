'use strict';

/*
 * /api/dashboard (WP12).
 *
 *   GET /summary   the tiles' figures and the short lists, each only when the person may open what it counts
 *                                                                                              (dashboard.home view)
 */
const express = require('express');
const dashboardService = require('./dashboard.service');
const { contextOf } = require('../projects/projects.service');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();

router.get(
  '/summary',
  requireAuth,
  requirePrivilege('dashboard.home', 'view'),
  async (req, res) => {
    res.json({ data: await dashboardService.getSummary({ ...contextOf(req), can: req.can }) });
  }
);

module.exports = router;
