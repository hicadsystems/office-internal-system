'use strict';

/*
 * Projects (WP3): clients and their contacts, projects from planned to delivered (members, links, repos, stack, the
 * logo, completion and Legacy stubs), Works Done and the two printouts (the project sheet and the works done report).
 *
 * Privileges open the screens; the service decides the records (CONVENTIONS.md, Access): a Developer views every
 * project but edits only those they belong to; only an Administrator or one of the project's leads manages its
 * members, links and logo, and reopens it. Membership is read in one place: projects.service.roleOf(userId, projectId).
 */
module.exports = {
  key: 'projects',
  label: 'Projects',
  basePath: '/api/projects',
  routes: './projects.routes',
  order: 200,
  privileges: [
    { screen: 'projects.list', label: 'Projects', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'projects.clients', label: 'Clients', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'projects.works-done', label: 'Works Done', actions: ['view'] },
  ],
};
