'use strict';

/*
 * The time module's printout (WP10), as P1 says a module adds one (CONVENTIONS.md, Printouts):
 *
 *   printTimesheet(query, ctx, kind, generatedBy)   D4's `timesheet` (portrait): My Time's (kind 'mine': the person
 *                                                  signed in, from and to, a week by default) or Team Time's (kind
 *                                                  'team': its filters, in the person's scope). The entries by day with
 *                                                  each day's total, the totals (in all, billable, not billable, days
 *                                                  logged), the time by project, and the signatures.
 *
 * The data shape is docs/design/printouts/timesheet.sample.json. A team's timesheet with no one person chosen adds a
 * Person column to the entries. Time is whole minutes; the template's `hours` cells print h:mm. Never a secret.
 */
const printouts = require('../../shared/printouts');
const service = require('./time.service');

const entriesOf = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
const sum = (rows, pick = () => true) => rows.filter(pick).reduce((a, r) => a + r.minutes, 0);

function period(from, to) {
  if (from && to) return `${service.dmy(from)} to ${service.dmy(to)}`;
  if (from) return `From ${service.dmy(from)}`;
  if (to) return `Up to ${service.dmy(to)}`;
  return 'Every date';
}

async function printTimesheet(query, ctx, kind, generatedBy) {
  const d = await service.sheetData(query, ctx, kind);
  const f = d.filters;
  const rows = d.entries;
  const onePerson = kind === 'mine' || !!f.personId;
  const total = sum(rows);
  const billable = sum(rows, (r) => r.billable);
  const days = [...new Set(rows.map((r) => r.date))];

  let title = 'Timesheet: Team Time';
  if (d.person) title = `Timesheet: ${d.person}`;
  else if (d.project) title = `Timesheet: ${d.project}`;
  const isWeek = kind === 'mine' && f.from && f.to && service.mondayOf(f.from) === f.from && service.addDays(f.from, 6) === f.to;
  const when = isWeek ? `Week of ${period(f.from, f.to)}` : period(f.from, f.to);

  const filters = [
    { label: 'Person', value: d.person || '' },
    { label: 'Project', value: d.project || '' },
    { label: 'Billable', value: f.unbilled ? 'Billable, not on an invoice' : f.billable === true ? 'Billable' : f.billable === false ? 'Not billable' : '' },
  ];
  if (f.q) filters.push({ label: 'Notes', value: f.q });

  const columns = [
    ...(onePerson ? [] : [{ label: 'Person', key: 'person', kind: 'name', w: '18%' }]),
    { label: 'Project', key: 'project', kind: 'name', w: onePerson ? '24%' : '20%' },
    { label: 'Task', key: 'task', kind: 'code', w: onePerson ? '11%' : '10%' },
    { label: 'Note', key: 'note', w: onePerson ? '39%' : '29%' },
    { label: 'Billable', key: 'billable', kind: 'ctr', w: onePerson ? '11%' : '9%' },
    { label: 'Time', key: 'minutes', kind: 'hours', w: onePerson ? '15%' : '14%' },
  ];
  const table = [];
  for (const day of days) {
    const list = rows.filter((r) => r.date === day);
    table.push({ group: `${list[0].dayName} ${service.dmy(day)} · ${service.hm(sum(list))}` });
    for (const r of list) {
      table.push({ person: r.person, project: r.project, task: r.task || '', note: r.note, billable: r.billable ? 'Yes' : 'No', minutes: r.minutes });
    }
  }

  const projects = [...new Set(rows.map((r) => r.project))].sort((a, b) => a.localeCompare(b));
  const byProject = projects.map((name) => {
    const list = rows.filter((r) => r.project === name);
    const b = sum(list, (r) => r.billable);
    const t = sum(list);
    return { project: name, b, nb: t - b, t };
  });

  const data = {
    title,
    generatedBy,
    orientation: 'portrait',
    subtitle: `${when} | ${entriesOf(rows.length)} | Printed ${await printouts.today()}`,
    filters,
    summary: [
      { label: 'Total', value: service.hm(total) },
      { label: 'Billable', value: service.hm(billable) },
      { label: 'Not Billable', value: service.hm(total - billable) },
      { label: 'Days Logged', value: String(days.length) },
    ],
    entries: {
      heading: 'Entries',
      no: 1,
      dense: true,
      note: 'Time is whole minutes, shown as hours and minutes. An entry on an invoice can no longer change.',
      columns,
      rows: table,
      totals: { [onePerson ? 'project' : 'person']: 'Total', minutes: total },
      empty: 'No time was logged in this period.',
    },
    byProject: {
      heading: 'By Project',
      no: 2,
      columns: [
        { label: 'Project', key: 'project', kind: 'name', w: '55%' },
        { label: 'Billable', key: 'b', kind: 'hours', w: '15%' },
        { label: 'Not Billable', key: 'nb', kind: 'hours', w: '15%' },
        { label: 'Total', key: 't', kind: 'hours', w: '15%' },
      ],
      rows: byProject,
      totals: { project: 'Total', b: billable, nb: total - billable, t: total },
      empty: 'No time was logged in this period.',
    },
    signatures: [
      { role: 'Staff', name: onePerson ? d.person || '' : '' },
      { role: 'Project Lead or Administrator', name: '' },
    ],
  };
  const buffer = await printouts.renderPdf('timesheet', data);
  const who = (d.person || d.project || 'team').replace(/[^A-Za-z0-9]+/g, '_');
  return { buffer, fileName: `OIS_timesheet_${who}_${f.from || 'all'}.pdf` };
}

module.exports = { printTimesheet };
