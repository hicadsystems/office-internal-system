'use strict';

/*
 * The tasks module's printout (WP8), as P1 says a module adds one (CONVENTIONS.md, Printouts):
 *
 *   printTaskReport(query, ctx, generatedBy)   D3's `task-report`: the tasks the list's filters match (the tasks that
 *                                              are not done when no status is chosen), not paged, grouped by project;
 *                                              landscape; 422 TOO_MANY_LINES over 3,000
 *
 * From the same service data as the list. Never a secret: a task carries none.
 */
const printouts = require('../../shared/printouts');
const service = require('./tasks.service');

async function printTaskReport(query, ctx, generatedBy) {
  const { items, filters, today } = await service.printRows(query, ctx);

  const rows = [];
  let current = null;
  for (const t of items) {
    if (!current || current !== t.project.id) {
      current = t.project.id;
      const n = items.filter((x) => x.project.id === t.project.id).length;
      rows.push({ group: `${t.project.name} (${t.project.taskPrefix}) · ${n} ${n === 1 ? 'task' : 'tasks'}` });
    }
    const overdue = !!t.dueDate && t.dueDate < today && t.status.category !== 'done';
    rows.push({
      key: t.key,
      title: t.parent ? `${t.title} (subtask of ${t.parent.key})` : t.title,
      type: t.type.name,
      status: t.status.name,
      priority: t.priority.name,
      priorityTone: t.priority.code === 'URGENT' ? 'bad' : '',
      assignee: t.assignee ? t.assignee.fullName : '',
      due: t.dueDate || '',
      dueTone: overdue ? 'bad' : '',
    });
  }

  const urgent = items.filter((t) => t.priority.code === 'URGENT').length;
  const overdue = items.filter((t) => t.dueDate && t.dueDate < today && t.status.category !== 'done').length;
  const unassigned = items.filter((t) => !t.assignee).length;
  const what = filters.status === 'Not Done' ? 'Open tasks' : `${filters.status} tasks`;

  const data = {
    title: 'Task Report',
    generatedBy,
    orientation: 'landscape',
    subtitle: `${what}, grouped by project | Printed ${await printouts.today()}`,
    filters: [
      { label: 'Project', value: filters.project },
      { label: 'Assignee', value: filters.assignee },
      { label: 'Status', value: filters.status },
      { label: 'Priority', value: filters.priority },
      { label: 'Type', value: filters.type },
      ...(filters.q ? [{ label: 'Search', value: filters.q }] : []),
    ],
    summary: [
      { label: 'Tasks', value: String(items.length) },
      { label: 'Urgent', value: String(urgent), tone: urgent ? 'bad' : '' },
      { label: 'Overdue', value: String(overdue), tone: overdue ? 'bad' : '' },
      { label: 'Unassigned', value: String(unassigned), tone: unassigned ? 'warn' : '' },
    ],
    table: {
      columns: [
        { label: 'Key', key: 'key', kind: 'code', w: '9%' },
        { label: 'Title', key: 'title', kind: 'name', w: '33%' },
        { label: 'Type', key: 'type', w: '9%' },
        { label: 'Status', key: 'status', w: '11%' },
        { label: 'Priority', key: 'priority', w: '9%' },
        { label: 'Assignee', key: 'assignee', w: '17%' },
        { label: 'Due', key: 'due', kind: 'date', w: '12%' },
      ],
      rows,
      empty: 'No tasks match these filters.',
    },
  };
  const buffer = await printouts.renderPdf('task-report', data, { landscape: true });
  return { buffer, fileName: 'OIS_task_report.pdf' };
}

module.exports = { printTaskReport };
