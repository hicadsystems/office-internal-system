'use strict';

/*
 * Tasks (WP8): each project's work items, keyed by the project's prefix and a number (FLT-42); the board (columns by
 * status, grouped by category; every task, not paged), the list (10 a page) and My Tasks, the task's dialog (subtasks
 * one level deep, comments with @mentions, the Activity tab), the assignment and mention e-mails, the daily job
 * tasks.due (tasks.jobs.js), the Ctrl K search's tasks (src/modules/search) and the task report (tasks.printouts.js).
 *
 * Privileges open the screens; the service decides the records (CONVENTIONS.md, Access): every Developer sees every
 * task; the project's members, its leads and administrators add and change its tasks; anyone who sees a task comments on
 * it; only a comment's author edits it; administrators and the project's leads delete. Membership is read through
 * projects.service.roleOf.
 */
module.exports = {
  key: 'tasks',
  label: 'Tasks',
  basePath: '/api/tasks',
  routes: './tasks.routes',
  order: 500,
  privileges: [
    { screen: 'tasks.board', label: 'Task Board', actions: ['view', 'add', 'edit'] },
    { screen: 'tasks.list', label: 'Task List and My Tasks', actions: ['view', 'add', 'edit'] },
  ],
};
