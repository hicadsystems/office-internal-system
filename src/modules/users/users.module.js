'use strict';

/*
 * Manage Users (Administration): accounts, their one-time passwords, deactivation and the
 * administrator's password reset (the edit action). Accounts stand alone: a username, a full
 * name and an e-mail address. 2FA and its reset come with WP1.
 */
module.exports = {
  key: 'users',
  label: 'Administration',
  basePath: '/api/users',
  routes: './users.routes',
  order: 905,
  privileges: [
    { screen: 'admin.users', label: 'Manage Users', actions: ['view', 'add', 'edit'] },
  ],
};
