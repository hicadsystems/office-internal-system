'use strict';

/*
 * The time module's exports (WP12; shared/exports.js): My Time (the week on show) and Team Time (its filters, in the
 * person's scope), every entry. Time is whole minutes. The invoice's number is billing's, so it goes only to a person who
 * may open Invoices; a lead's file says whether the entry is on one, as Team Time's lock does.
 */
const { exporter, yesNo } = require('../../shared/exports');
const service = require('./time.service');

const DATE = { key: 'date', header: 'Date', kind: 'date' };
const PROJECT = { key: 'project', header: 'Project', width: 30 };
const TASK = { key: 'task', header: 'Task', width: 12 };
const MINUTES = { key: 'minutes', header: 'Minutes', width: 10 };
const BILLABLE = { key: 'billable', header: 'Billable', width: 10 };
const rowOf = (e) => ({ date: e.date, project: e.project.name, task: e.task ? e.task.key : '', minutes: e.minutes, billable: yesNo(e.billable) });

const exportMine = exporter(async (query, ctx) => ({
  name: 'my_time',
  sheet: 'My Time',
  columns: [DATE, PROJECT, TASK, MINUTES, BILLABLE, { key: 'note', header: 'Note', width: 50 }],
  rows: (await service.mine(query, ctx)).entries.map((e) => ({ ...rowOf(e), note: e.note })),
}));

const exportTeam = exporter(async (query, ctx, { numbers }) => ({
  name: 'team_time',
  sheet: 'Team Time',
  columns: [DATE, { key: 'person', header: 'Person', width: 26 }, PROJECT, TASK, MINUTES, BILLABLE,
    numbers ? { key: 'invoice', header: 'Invoice Number', width: 18 } : { key: 'invoice', header: 'On an Invoice', width: 14 }],
  rows: (await service.exportTeamList(query, ctx)).map((e) => ({
    ...rowOf(e),
    person: e.person.fullName,
    invoice: numbers ? (e.invoiced ? e.invoiceNumber || 'Draft' : '') : yesNo(e.invoiced),
  })),
}));

module.exports = { exportMine, exportTeam };
