'use strict';

/*
 * The sprints module's printout (WP9), as P1 says a module adds one (CONVENTIONS.md, Printouts):
 *
 *   printSprintReport(id, generatedBy)   D4's `sprint-report` (portrait): the goal, the dates, Committed, Done, Carried
 *                                        Over and Completed, the facts, the burndown, the done tasks and the carried-over
 *                                        ones. A closed sprint prints its own record (its snapshots, done tasks and
 *                                        carryovers), so a later change to a task never rewrites it; an active sprint
 *                                        prints its tasks now (the unfinished under "Not Done Yet").
 *
 * The data shape is docs/design/printouts/sprint-report.sample.json. Time Logged and each task's Time come from time
 * tracking (WP10): every entry on the sprint's tasks (done and not) on the days from its start to its end (or to the
 * day it closed, if later), as D4 noted. Never a secret.
 */
const printouts = require('../../shared/printouts');
const service = require('./sprints.service');
const time = require('../time/time.service');

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const pts = (n) => `${n} pts`;
const sum = (rows) => rows.reduce((a, r) => a + (r.points || 0), 0);

async function printSprintReport(id, generatedBy) {
  const d = await service.reportData(id);
  const s = d.sprint;
  const closed = s.status === 'closed';
  const committed = s.committed || { tasks: 0, points: 0 };
  const doneTasks = closed && d.final ? Number(d.final.done_tasks) : d.done.length;
  const donePoints = closed && d.final ? Number(d.final.done_points) : sum(d.done);
  const carriedPoints = sum(d.carried);
  let completed = 0;
  if (committed.points > 0) completed = Math.round((donePoints / committed.points) * 100);
  else if (committed.tasks > 0) completed = Math.round((doneTasks / committed.tasks) * 100);

  // WP10: the time logged on the sprint's tasks between its dates
  const lastDay = closed && d.closedDay && d.closedDay > s.endDate ? d.closedDay : s.endDate;
  const spent = await time.minutesOnTasks([...d.done, ...d.carried].map((t) => t.taskId), s.startDate, lastDay);
  const timeLogged = Object.values(spent).reduce((a, m) => a + m, 0);

  const when = closed
    ? `${service.dmy(s.startDate)} to ${service.dmy(s.endDate)}, closed ${service.dmy(d.closedDay)}`
    : `${service.dmy(s.startDate)} to ${service.dmy(s.endDate)}, ${plural(s.daysLeft || 0, 'day')} left`;

  const data = {
    title: `Sprint Report: ${d.project.name}, ${s.name}`,
    ref: d.project.prefix,
    generatedBy,
    orientation: 'portrait',
    subtitle: `${when} | Printed ${await printouts.today()}`,
    summary: [
      { label: 'Committed', value: `${pts(committed.points)}, ${plural(committed.tasks, 'task')}` },
      { label: 'Done', value: `${pts(donePoints)}, ${plural(doneTasks, 'task')}` },
      closed
        ? { label: 'Carried Over', value: `${pts(carriedPoints)}, ${plural(d.carried.length, 'task')}`, tone: d.carried.length ? 'warn' : '' }
        : { label: 'Not Done Yet', value: `${pts(carriedPoints)}, ${plural(d.carried.length, 'task')}` },
      { label: 'Completed', value: `${completed}%` },
    ],
    facts: [
      { label: 'Project', value: d.project.name },
      { label: 'Client', value: d.project.client || '' },
      { label: 'Goal', value: s.goal || '' },
      { label: 'Lead', value: d.project.leads.join(', ') },
      { label: 'Time Logged', value: time.hm(timeLogged) },
      { label: 'Next Sprint', value: d.next || '' },
    ],
    burn: d.burn.left,
    burnLabels: d.burn.labels,
    done: {
      heading: 'Done',
      no: 1,
      columns: [
        { label: 'Key', key: 'key', kind: 'code', w: '11%' },
        { label: 'Title', key: 'title', kind: 'name', w: '45%' },
        { label: 'Assignee', key: 'who', w: '20%' },
        { label: 'Points', key: 'pts', kind: 'num', w: '10%' },
        { label: 'Time', key: 'time', kind: 'hours', w: '14%' },
      ],
      rows: d.done.map((t) => ({ key: t.key, title: t.title, who: t.who, pts: t.points, time: spent[t.taskId] || null })),
      totals: { title: 'Total', pts: sum(d.done), time: d.done.reduce((a, t) => a + (spent[t.taskId] || 0), 0) },
      empty: 'No task was done in this sprint.',
    },
    carried: {
      heading: closed ? 'Carried Over' : 'Not Done Yet',
      no: 2,
      note: closed ? 'Points are counted at Start and at Complete; each task is shown as it was when the sprint closed.' : 'The sprint is still active: these tasks are not done yet.',
      columns: [
        { label: 'Key', key: 'key', kind: 'code', w: '11%' },
        { label: 'Title', key: 'title', kind: 'name', w: '45%' },
        { label: 'Status', key: 'status', w: '16%' },
        { label: 'Points', key: 'pts', kind: 'num', w: '10%' },
        { label: 'Moved To', key: 'to', w: '18%' },
      ],
      rows: d.carried.map((t) => ({ key: t.key, title: t.title, status: t.status, pts: t.points, to: t.to })),
      totals: { title: 'Total', pts: carriedPoints },
      empty: closed ? 'Every task was done: nothing was carried over.' : 'Every task of the sprint is done.',
    },
  };
  const buffer = await printouts.renderPdf('sprint-report', data);
  const safe = `${d.project.prefix}_${s.name}`.replace(/[^A-Za-z0-9]+/g, '_');
  return { buffer, fileName: `OIS_sprint_report_${safe}.pdf` };
}

module.exports = { printSprintReport };
