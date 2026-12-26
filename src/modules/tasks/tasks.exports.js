'use strict';

/*
 * The tasks module's export (WP12; shared/exports.js): the tasks of the page it was pressed on, every row: the list with
 * its filters, My Tasks (mine=1) or a project's board (view=board: its filters, without subtasks, as its cards).
 */
const { exporter } = require('../../shared/exports');
const service = require('./tasks.service');

const exportTasks = exporter(async (query, ctx) => ({
  name: 'tasks',
  sheet: 'Tasks',
  columns: [
    { key: 'key', header: 'Key', width: 12 },
    { key: 'project', header: 'Project', width: 28 },
    { key: 'title', header: 'Title', width: 50 },
    { key: 'type', header: 'Type', width: 14 },
    { key: 'status', header: 'Status', width: 16 },
    { key: 'priority', header: 'Priority', width: 12 },
    { key: 'assignee', header: 'Assignee', width: 26 },
    { key: 'due', header: 'Due Date', kind: 'date' },
    { key: 'sprint', header: 'Sprint', width: 20 },
    { key: 'points', header: 'Points', width: 10 },
  ],
  rows: (await service.exportList(query, ctx)).map((t) => ({
    key: t.key,
    project: t.project.name,
    title: t.title,
    type: t.type.name,
    status: t.status.name,
    priority: t.priority.name,
    assignee: t.assignee ? t.assignee.fullName : '',
    due: t.dueDate,
    sprint: t.sprint ? t.sprint.name : '',
    points: t.points,
  })),
}));

module.exports = { exportTasks };
