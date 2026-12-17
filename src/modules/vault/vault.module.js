'use strict';

/*
 * The vault (WP6): secrets by scope (a project, an environment, a server, the company), their templates, the masked
 * lists, reveal behind re-authentication and an hourly limit, edit and rotation, wipe, production grants and the
 * offboarding report with its checklist printout and Excel export.
 *
 * Privileges open the screens; vault.access.js alone decides which secret a person reaches (CONVENTIONS.md, The
 * vault). vault.secrets: the Vault page and every Secrets tab and card (Developers: view, add, edit; wiping is
 * delete). vault.company: Company Secrets. vault.offboarding: the Offboarding Report.
 *
 * WP7 adds the operations around it: Import Passwords (imports.secrets add, declared with the other imports in
 * imports.module.js; its routes are here, under /api/vault/import) and Restore Drill and Keys (vault.operations).
 */
module.exports = {
  key: 'vault',
  label: 'Vault',
  basePath: '/api/vault',
  routes: './vault.routes',
  order: 350,
  privileges: [
    { screen: 'vault.secrets', label: 'Secrets', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'vault.company', label: 'Company Secrets', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'vault.offboarding', label: 'Offboarding Report', actions: ['view'] },
    // WP7: the restore drill history and the key custodians (administrators; no Developer grant)
    { screen: 'vault.operations', label: 'Restore Drill and Key Custody', actions: ['view', 'add'] },
  ],
};
