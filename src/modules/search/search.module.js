'use strict';

/*
 * Search (WP5): the record search behind Ctrl K. One route, GET /api/search?q=, across projects, clients, repos (by
 * URL), environments (by URL), domains and servers (by name or IP), with MySQL LIKE.
 *
 * It declares no privilege of its own: the route is open to anyone who may view at least one of the screens it
 * searches, and the service returns each kind of record only to a person who may view its screen
 * (search.service.js). It never searches the vault.
 */
module.exports = {
  key: 'search',
  label: 'Search',
  basePath: '/api/search',
  routes: './search.routes',
  order: 400,
  privileges: [],
};
