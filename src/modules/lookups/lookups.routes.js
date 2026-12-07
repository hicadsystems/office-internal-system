'use strict';

const express = require('express');
const lookupsService = require('./lookups.service');
const { requireAuth } = require('../../middleware/auth');
const { requirePrivilege } = require('../../middleware/access');

const router = express.Router();

router.use(requireAuth);
// the dropdown lists hold only names and codes: anyone who may open the app (the dashboard) may read them
router.use(requirePrivilege('dashboard.home', 'view'));

router.get('/', async (_req, res) => {
  res.json({ data: await lookupsService.getAllLookups() });
});

module.exports = router;
