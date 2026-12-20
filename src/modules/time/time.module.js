'use strict';

/*
 * Time tracking (WP10): time logged against projects and tasks, in whole minutes. My Time (a week from Monday, each
 * day's entries and total, Log Time), the timer (only its start is kept on the server; Stop opens Log Time filled in),
 * the task's Time tab, Team Time (administrators see everyone's, a lead their projects', anyone else none; totals by
 * person and by project; 10 a page) and the timesheet printout (time.printouts.js).
 *
 * Privileges open the screens; the service decides the records (CONVENTIONS.md, Access): a person logs time on the
 * projects they belong to (administrators on any); the author edits and deletes their own entries within the edit window
 * (time.edit_days), administrators anyone's; an entry on an invoice (invoice_id, set by WP11) never changes.
 */
module.exports = {
  key: 'time',
  label: 'Time',
  basePath: '/api/time',
  routes: './time.routes',
  order: 520,
  privileges: [
    { screen: 'time.mine', label: 'My Time', actions: ['view', 'add', 'edit', 'delete'] },
    { screen: 'time.team', label: 'Team Time', actions: ['view'] },
  ],
};
