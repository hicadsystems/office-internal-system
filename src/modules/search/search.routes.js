'use strict';

/*
 * /api/search (WP5).
 *
 *   GET /?q=   2 characters at least. The records the person may view that match, grouped by kind in a fixed order
 *              (projects, clients, servers, environments, domains, repos), at most SEARCH_LIMIT of each kind. Not
 *              paged: it is the Ctrl K palette's short list, not a list page.
 *
 * Guarded by any one of the view privileges of the screens it searches; the service leaves out each kind the person
 * may not view.
 */
const express = require('express');
const service = require('./search.service');
const { requireAuth } = require('../../middleware/auth');
const { requireAnyPrivilege } = require('../../middleware/access');

const router = express.Router();
router.use(requireAuth);

const ANY_SEARCHED_SCREEN = requireAnyPrivilege(service.SCREENS.map((screen) => [screen, 'view']));

router.get('/', ANY_SEARCHED_SCREEN, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json({ data: await service.search(q, (screen, action) => req.can(screen, action)) });
});

module.exports = router;
