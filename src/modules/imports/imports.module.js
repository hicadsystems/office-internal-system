'use strict';

/*
 * Imports (WP5): clients, projects and servers loaded from Excel, administrators only (Administration → Imports,
 * D5's design). Download Template, Choose File, Review (every row read and checked first; problem rows by row, field
 * and problem), Import (the ready rows in one transaction, with the count). The file is deleted from storage/imports/
 * once read. Importing passwords is the vault's (WP7, imports.secrets).
 *
 * No privilege here is granted to the Developer role: no seed gives one.
 */
module.exports = {
  key: 'imports',
  label: 'Imports',
  basePath: '/api/imports',
  routes: './imports.routes',
  order: 450,
  privileges: [
    { screen: 'imports.clients', label: 'Import Clients', actions: ['add'] },
    { screen: 'imports.projects', label: 'Import Projects', actions: ['add'] },
    { screen: 'imports.servers', label: 'Import Servers', actions: ['add'] },
    // WP7: the one-time password import; its routes and rules are the vault's (/api/vault/import)
    { screen: 'imports.secrets', label: 'Import Passwords', actions: ['add'] },
  ],
};
