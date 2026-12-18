'use strict';

/*
 * Sprints (WP9): a project's sprints (planned, active or closed; one active a project), the backlog page (the active
 * sprint, the planned sprints and the backlog, each 10 a page), Start and Complete (where the unfinished tasks go), the
 * sprint's dialog with its burndown, the daily job sprints.snapshot (sprints.jobs.js), the sprint report
 * (sprints.printouts.js), and each task's sprint and points (read and written with the task, src/modules/tasks).
 *
 * Privileges open the screen; the service decides the records (CONVENTIONS.md, Access): administrators and the project's
 * leads create, edit, start, complete and delete its sprints; its members move its tasks between the backlog and its
 * planned or active sprints. Membership is read through projects.service.roleOf.
 */
module.exports = {
  key: 'sprints',
  label: 'Sprints',
  basePath: '/api/sprints',
  routes: './sprints.routes',
  order: 510,
  privileges: [
    { screen: 'sprints.backlog', label: 'Backlog and Sprints', actions: ['view', 'add', 'edit', 'delete'] },
  ],
};
