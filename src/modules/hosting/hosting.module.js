'use strict';

/*
 * Hosting (WP4): the servers projects share, each project's environments and their append-only deployment history,
 * domains (and the SSL certificates renewed by hand), the renewal reminders (the daily job hosting.renewals,
 * hosting.jobs.js) and the two printouts (the server sheet and the renewals report; the project sheet's environments
 * section too).
 *
 * Privileges open the screens; the service decides the records (CONVENTIONS.md, Access): every Developer sees the
 * servers, domains and environments; an environment is added and changed by an Administrator or the project's lead;
 * a deployment is logged by the project's members, leads and administrators. Membership is read through
 * projects.service.roleOf. The environments live on the project's record, so their screen id is projects.environments.
 */
module.exports = {
  key: 'hosting',
  label: 'Hosting',
  basePath: '/api/hosting',
  routes: './hosting.routes',
  order: 300,
  privileges: [
    { screen: 'hosting.servers', label: 'Servers', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'hosting.domains', label: 'Domains', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'projects.environments', label: 'Environments', actions: ['view', 'add', 'edit'] },
    { screen: 'hosting.deployments', label: 'Log Deployment', actions: ['add'] },
  ],
};
