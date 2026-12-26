#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of time tracking (WP10).
 *
 * Through the API: the demo's week and running timer; a 403 without the grant; a person off the project refused
 * (NOT_A_MEMBER), for an entry and for the timer; another project's task refused; the minute limits (0 and 1,441) and
 * the day's 24 hours (also when two saves arrive at once); a future date refused; the edit window (an author refused for
 * time older than time.edit_days, to add, change or delete it, and an administrator allowed); only the author or an
 * administrator changes an entry; an entry with an invoice_id (set directly in the database) refused to everyone; the
 * timer (one a person, its start kept on the server, Stop answering the start date and the minutes rounded up); Team Time
 * for an administrator (everyone), a lead (the projects they lead) and a member (none), 10 a page, its totals, the
 * unbilled filter; a task's Time tab; the timesheet as a PDF with pages (My Time and Team Time) and the sprint report's
 * Time Logged; the audit rows.
 * On screen at 1440 px light, every action once: My Time (the week, the totals), Start Timer, the chip in the top bar, the
 * timer surviving a reload, Stop filling Log Time, Log Time, Edit Time and Delete, an entry on an invoice, Print in the
 * preview; the task's Time tab, Start Timer and Log Time in the task's dialog; Team Time for an administrator (totals, a
 * filter, the entries, Print) and a member (none). At 390 px light a day of My Time on a phone, and Team Time's cards. At
 * 1440 dark and 390 light and dark: My Time, Log Time and Team Time. No sideways scroll, the layout rules hold and no
 * browser errors.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/time-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It logs its own entries
 * (notes starting "wt<n>") and leaves them: they are demo rows. "Today" is the company's (the server's /api/time/meta).
 * It prints its time and fails over 5 minutes, or on any browser error.
 */
const path = require('path');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ADMIN = { username: 'admin', password: 'Admin123' };
const LEAD = { username: 'lead1', password: 'Lead1234' }; // leads Fleet Tracker and Greenfield Results
const MEMBER = { username: 'dev1', password: 'Dev12345' }; // a member of Fleet Tracker; leads nothing
const OTHER = { username: 'dev2', password: 'Dev23456' }; // not on Fleet Tracker; leads Payroll Migration
const TAG = `wt${String(Date.now()).slice(-5)}`;

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  dateStrings: true,
});

const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dmy = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const hm = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

/** GET from the page: status, type, the headers that matter, and the bytes. */
async function fetchRaw(page, url) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u, { credentials: 'same-origin' });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get('content-type') || '', nosniff: res.headers.get('x-content-type-options') || '', disposition: res.headers.get('content-disposition') || '', b64: btoa(bin) };
  }, url);
  return { ...r, bytes: Buffer.from(r.b64, 'base64') };
}

let pdfjs = null;
async function readPdf(bytes) {
  if (!pdfjs) pdfjs = await import(path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build', 'pdf.mjs'));
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false }).promise;
  const texts = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const p = await doc.getPage(n);
    texts.push((await p.getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' '));
  }
  const pages = doc.numPages;
  await doc.destroy();
  return { pages, text: texts.join(' ') };
}

async function isPdf(page, url, what) {
  const r = await fetchRaw(page, url);
  const ok = r.status === 200 && r.type.startsWith('application/pdf') && r.nosniff === 'nosniff' && /^inline/.test(r.disposition)
    && r.bytes.subarray(0, 5).toString() === '%PDF-';
  check(ok, `${what} answers an inline PDF (nosniff)`, `${r.status} ${r.type}`);
  return ok ? readPdf(r.bytes) : { pages: 0, text: '' };
}

// ---------------------------------------------------------------------------------------------------- the API
async function apiChecks(pages, db) {
  const { admin, lead, member, other } = pages;
  const call = (page, method, url, body) => t.api(page, method, url, body);
  const meta = (await call(member, 'GET', '/api/time/meta')).body.data;
  const today = meta.today;
  const editDays = meta.editDays;
  const [[fleet]] = await db.query("SELECT id FROM projects WHERE task_prefix = 'FLT'");
  const [[greenfield]] = await db.query("SELECT id FROM projects WHERE task_prefix = 'GFR'");
  const [[payroll]] = await db.query("SELECT id FROM projects WHERE task_prefix = 'PAY'");
  const taskId = async (prefix, n) => (await db.query('SELECT t.id FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.task_prefix = ? AND t.number = ?', [prefix, n]))[0][0].id;
  const flt3 = await taskId('FLT', 3);
  const flt5 = await taskId('FLT', 5);
  const gfr1 = await taskId('GFR', 1);
  const [[dev1]] = await db.query("SELECT id FROM users WHERE username = 'dev1'");
  const entry = (over = {}) => ({ date: addDays(today, -1), projectId: fleet.id, taskId: flt3, minutes: 30, billable: true, note: `${TAG} entry`, ...over });

  section('The demo week and timer');
  check(editDays === 31 && meta.projects.some((p) => p.id === fleet.id) && !meta.projects.some((p) => p.id === payroll.id),
    'Log Time offers the member\'s projects only, and the edit window is 31 days');
  const week = (await call(member, 'GET', '/api/time/mine')).body.data;
  const monday = new Date(`${week.from}T00:00:00Z`).getUTCDay() === 1;
  check(monday && week.to === addDays(week.from, 6) && week.days.length === 7 && week.isThisWeek && !week.hasNext, 'My Time is this week, Monday to Sunday, with no next week');
  check(week.totals.minutes === week.entries.reduce((a, e) => a + e.minutes, 0) && week.totals.billable + week.totals.notBillable === week.totals.minutes
    && week.days.reduce((a, d) => a + d.minutes, 0) === week.totals.minutes, 'the week\'s totals add up: each day, billable and not');
  const last = (await call(member, 'GET', `/api/time/mine?week=${addDays(week.from, -7)}`)).body.data;
  check(last.from === addDays(week.from, -7) && last.entries.length > 0 && last.hasNext, 'the previous week has the demo\'s entries too');
  check(week.timer && week.timer.task && week.timer.task.key === 'FLT-3' && !!week.timer.startedAt && !!week.timer.now, 'the demo\'s timer runs for dev1 on FLT-3, with its start and the server\'s time');
  check(week.entries.every((e) => e.person.id === dev1.id && e.project.name && 'photoUrl' in e.person && 'logoUrl' in e.project), 'each entry carries its person and project as the shared avatar reads them');

  section('Privileges');
  const [[grant]] = await db.query(
    `SELECT rp.role_id, rp.privilege_id FROM role_privileges rp JOIN roles r ON r.id = rp.role_id JOIN privileges p ON p.id = rp.privilege_id
      WHERE r.name = 'Developer' AND p.screen = 'time.mine' AND p.action = 'view'`
  );
  check(!!grant, 'the Developer role has My Time (view)');
  await db.query('DELETE FROM role_privileges WHERE role_id = ? AND privilege_id = ?', [grant.role_id, grant.privilege_id]);
  const refused = await call(member, 'GET', '/api/time/mine');
  const refusedPrint = await fetchRaw(member, '/api/time/mine/print');
  await db.query('INSERT IGNORE INTO role_privileges (role_id, privilege_id) VALUES (?, ?)', [grant.role_id, grant.privilege_id]);
  check(refused.status === 403 && refusedPrint.status === 403, 'without the grant: 403 for My Time and its timesheet');
  const csrf = await t.api(member, 'POST', '/api/time/entries', entry(), { csrf: false });
  check(csrf.status === 403, 'a change without the app\'s header is refused (CSRF)');

  section('Membership and tasks');
  const offProject = await call(other, 'POST', '/api/time/entries', entry());
  check(offProject.status === 403 && offProject.body.error.code === 'NOT_A_MEMBER', 'a Developer off Fleet Tracker cannot log time on it (NOT_A_MEMBER)');
  const offTimer = await call(other, 'POST', '/api/time/timer', { projectId: fleet.id });
  check(offTimer.status === 403 && offTimer.body.error.code === 'NOT_A_MEMBER', 'nor start a timer on it');
  const wrongTask = await call(member, 'POST', '/api/time/entries', entry({ taskId: gfr1 }));
  check(wrongTask.status === 422 && wrongTask.body.error.fields.taskId, 'another project\'s task is refused (422 on taskId)');
  const offTasks = (await call(other, 'GET', `/api/time/tasks?projectId=${fleet.id}`)).body.data;
  const onTasks = (await call(member, 'GET', `/api/time/tasks?projectId=${fleet.id}`)).body.data;
  check(offTasks.length === 0 && onTasks.some((x) => x.key === 'FLT-3'), 'the Task dropdown lists a project\'s tasks only to those who may log on it');
  const asAdmin = await call(admin, 'POST', '/api/time/entries', entry({ projectId: greenfield.id, taskId: gfr1, note: `${TAG} admin` }));
  check(asAdmin.status === 201 && asAdmin.body.data.task.key === 'GFR-1', 'an administrator logs on any project');

  section('The minute and day limits, and no future dates');
  const zero = await call(member, 'POST', '/api/time/entries', entry({ minutes: 0 }));
  const over = await call(member, 'POST', '/api/time/entries', entry({ minutes: 1441 }));
  const decimal = await call(member, 'POST', '/api/time/entries', entry({ minutes: '1.5' }));
  check([zero, over, decimal].every((r) => r.status === 422 && r.body.error.fields.minutes), 'an entry of 0 minutes, 1,441 minutes or a decimal is refused');
  const day1 = addDays(today, -20);
  const a1 = await call(member, 'POST', '/api/time/entries', entry({ date: day1, minutes: 1000 }));
  const a2 = await call(member, 'POST', '/api/time/entries', entry({ date: day1, minutes: 441 }));
  const a3 = await call(member, 'POST', '/api/time/entries', entry({ date: day1, minutes: 440 }));
  check(a1.status === 201 && a2.status === 422 && /24 hours/.test(a2.body.error.fields.minutes) && a3.status === 201, 'a day holds 1,440 minutes in all: 1,000 and 440 pass, 441 more is refused');
  const raise = await call(member, 'PUT', `/api/time/entries/${a3.body.data.id}`, entry({ date: day1, minutes: 441 }));
  check(raise.status === 422, 'an edit that would pass the day\'s 24 hours is refused');
  const day2 = addDays(today, -21);
  const both = await Promise.all([
    call(member, 'POST', '/api/time/entries', entry({ date: day2, minutes: 800 })),
    call(member, 'POST', '/api/time/entries', entry({ date: day2, minutes: 800 })),
  ]);
  check(both.filter((r) => r.status === 201).length === 1 && both.filter((r) => r.status === 422).length === 1, 'two saves at once never pass the day\'s limit: one is refused');
  const future = await call(member, 'POST', '/api/time/entries', entry({ date: addDays(today, 2) }));
  check(future.status === 422 && /future/.test(future.body.error.fields.date), 'a future date is refused');
  const bad = await call(member, 'POST', '/api/time/entries', entry({ date: '2026-02-30' }));
  check(bad.status === 422 && bad.body.error.fields.date, 'an impossible date is refused');

  section('The edit window, and who changes an entry');
  const old = addDays(today, -(editDays + 9));
  const oldAdd = await call(member, 'POST', '/api/time/entries', entry({ date: old }));
  check(oldAdd.status === 403 && oldAdd.body.error.code === 'EDIT_WINDOW', `an author cannot add time more than ${editDays} days old (EDIT_WINDOW)`);
  const [ins] = await db.query('INSERT INTO time_entries (user_id, project_id, task_id, work_date, minutes, note, billable) VALUES (?, ?, ?, ?, 60, ?, 1)', [dev1.id, fleet.id, flt3, old, `${TAG} old`]);
  const oldId = ins.insertId;
  const oldPut = await call(member, 'PUT', `/api/time/entries/${oldId}`, entry({ date: old, minutes: 90 }));
  const oldDel = await call(member, 'DELETE', `/api/time/entries/${oldId}`);
  const oldGet = (await call(member, 'GET', `/api/time/entries/${oldId}`)).body.data;
  check(oldPut.status === 403 && oldDel.status === 403 && oldPut.body.error.code === 'EDIT_WINDOW' && oldGet.canEdit === false, 'nor change or delete an old entry of their own; it reads as not changeable');
  const moveBack = await call(member, 'PUT', `/api/time/entries/${a1.body.data.id}`, entry({ date: old, minutes: 1000 }));
  check(moveBack.status === 403, 'nor move a recent entry back past the window');
  const adminPut = await call(admin, 'PUT', `/api/time/entries/${oldId}`, entry({ date: old, minutes: 90 }));
  const adminAdd = await call(admin, 'POST', '/api/time/entries', entry({ date: old, note: `${TAG} admin old` }));
  check(adminPut.status === 200 && adminPut.body.data.minutes === 90 && adminAdd.status === 201, 'an administrator changes and adds old time');
  const mine1 = await call(member, 'POST', '/api/time/entries', entry({ note: `${TAG} edit me` }));
  const leadPut = await call(lead, 'PUT', `/api/time/entries/${mine1.body.data.id}`, entry({ minutes: 45 }));
  const leadDel = await call(lead, 'DELETE', `/api/time/entries/${mine1.body.data.id}`);
  check(leadPut.status === 403 && leadPut.body.error.code === 'NOT_THE_AUTHOR' && leadDel.status === 403, 'the project\'s lead cannot change or delete a member\'s entry (NOT_THE_AUTHOR)');
  const leadGet = await call(lead, 'GET', `/api/time/entries/${mine1.body.data.id}`);
  const otherGet = await call(other, 'GET', `/api/time/entries/${mine1.body.data.id}`);
  check(leadGet.status === 200 && leadGet.body.data.canEdit === false && otherGet.status === 403, 'the lead reads it (not changeable); a Developer off the project does not');
  const ownPut = await call(member, 'PUT', `/api/time/entries/${mine1.body.data.id}`, entry({ minutes: 45, billable: false, note: `${TAG} edited` }));
  check(ownPut.status === 200 && ownPut.body.data.minutes === 45 && ownPut.body.data.billable === false, 'the author changes their own entry (minutes, billable, note)');
  const adminOther = await call(admin, 'PUT', `/api/time/entries/${mine1.body.data.id}`, entry({ minutes: 50, billable: false, note: `${TAG} edited` }));
  check(adminOther.status === 200 && adminOther.body.data.person.id === dev1.id, 'an administrator changes anyone\'s entry; it stays the author\'s');
  const gone = await call(member, 'POST', '/api/time/entries', entry({ note: `${TAG} delete me` }));
  const del = await call(member, 'DELETE', `/api/time/entries/${gone.body.data.id}`);
  check(del.status === 200 && (await call(member, 'GET', `/api/time/entries/${gone.body.data.id}`)).status === 404, 'the author deletes their own entry');

  section('An entry on an invoice never changes');
  const billed = await call(member, 'POST', '/api/time/entries', entry({ note: `${TAG} invoiced` }));
  // a real draft: invoice_id has had its foreign key since billing (WP11)
  const [draft] = await db.query('INSERT INTO invoices (client_id, project_id, period_from, period_to) SELECT client_id, id, ?, ? FROM projects WHERE id = ?', [addDays(today, -30), today, fleet.id]);
  await db.query('UPDATE time_entries SET invoice_id = ? WHERE id = ?', [draft.insertId, billed.body.data.id]);
  const bid = billed.body.data.id;
  const tries = [
    await call(member, 'PUT', `/api/time/entries/${bid}`, entry({ minutes: 31 })),
    await call(member, 'DELETE', `/api/time/entries/${bid}`),
    await call(admin, 'PUT', `/api/time/entries/${bid}`, entry({ minutes: 31 })),
    await call(admin, 'DELETE', `/api/time/entries/${bid}`),
  ];
  check(tries.every((r) => r.status === 409 && r.body.error.code === 'ENTRY_INVOICED'), 'its author and an administrator are refused, to change and to delete (409 ENTRY_INVOICED)');
  const billedGet = (await call(admin, 'GET', `/api/time/entries/${bid}`)).body.data;
  const [[still]] = await db.query('SELECT minutes FROM time_entries WHERE id = ?', [bid]);
  check(billedGet.invoiced && !billedGet.canEdit && Number(still.minutes) === 30, 'it reads as invoiced and not changeable, and is unchanged');

  section('The timer');
  const twice = await call(member, 'POST', '/api/time/timer', { projectId: fleet.id });
  check(twice.status === 409 && twice.body.error.code === 'TIMER_RUNNING', 'one timer a person: a second Start is refused while one runs');
  const [[demoTimer]] = await db.query('SELECT started_at FROM time_timers WHERE user_id = ?', [dev1.id]);
  const stop1 = await call(member, 'POST', '/api/time/timer/stop', {});
  check(stop1.status === 200 && stop1.body.data.minutes >= 85 && stop1.body.data.task.key === 'FLT-3' && stop1.body.data.note === 'Fuel report filters' && /^\d{4}-\d{2}-\d{2}$/.test(stop1.body.data.date),
    'Stop answers what Log Time fills in: the start date, the minutes (at least the demo\'s 85), the task and the note', JSON.stringify(stop1.body.data));
  check((await call(member, 'GET', '/api/time/timer')).body.data === null, 'and the timer is gone; nothing was logged by Stop');
  void demoTimer;
  const noTimer = await call(member, 'POST', '/api/time/timer/stop', {});
  check(noTimer.status === 409 && noTimer.body.error.code === 'NO_TIMER', 'Stop with no timer running is refused');
  const badTask = await call(member, 'POST', '/api/time/timer', { projectId: fleet.id, taskId: gfr1 });
  check(badTask.status === 422 && badTask.body.error.fields.taskId, 'a timer on another project\'s task is refused');
  const started = await call(member, 'POST', '/api/time/timer', { projectId: fleet.id, taskId: flt5, note: `${TAG} timer` });
  const again = (await call(member, 'GET', '/api/time/timer')).body.data;
  check(started.status === 201 && again && again.startedAt === started.body.data.startedAt && again.task.key === 'FLT-5', 'Start keeps the start on the server: the same start read again (a reload or another device)');
  await db.query('UPDATE time_timers SET started_at = UTC_TIMESTAMP() - INTERVAL 3690 SECOND WHERE user_id = ?', [dev1.id]);
  const stop2 = (await call(member, 'POST', '/api/time/timer/stop', {})).body.data;
  check(stop2.minutes === 62, 'Stop rounds up to the next whole minute (61 minutes 30 seconds: 62)', String(stop2.minutes));

  section('Team Time');
  const tAll = (await call(admin, 'GET', '/api/time/team')).body;
  const [[allCount]] = await db.query('SELECT COUNT(*) AS n, SUM(minutes) AS m FROM time_entries');
  check(tAll.summary.scope === 'all' && tAll.meta.total === Number(allCount.n) && tAll.summary.minutes === Number(allCount.m), 'an administrator sees everyone\'s entries');
  check(tAll.meta.pageSize === 10 && tAll.data.length === 10 && tAll.meta.totalPages > 1, 'the entries are 10 a page');
  const sumPeople = tAll.summary.byPerson.reduce((a, r) => a + r.minutes, 0);
  const sumProjects = tAll.summary.byProject.reduce((a, r) => a + r.minutes, 0);
  check(sumPeople === tAll.summary.minutes && sumProjects === tAll.summary.minutes && tAll.summary.byPerson.every((r) => r.person && 'photoUrl' in r.person),
    'the totals by person and by project add up to the whole, each person with the avatar\'s fields');
  const tLead = (await call(lead, 'GET', '/api/time/team')).body;
  check(tLead.summary.scope === 'lead' && tLead.meta.total > 0 && tLead.summary.byProject.every((r) => [fleet.id, greenfield.id].includes(r.project.id)),
    'a lead sees the time on the projects they lead only');
  const leadPay = (await call(lead, 'GET', `/api/time/team?projectId=${payroll.id}`)).body;
  check(leadPay.meta.total === 0, 'and nothing of a project they do not lead, even when asked for it');
  const tMember = (await call(member, 'GET', '/api/time/team')).body;
  check(tMember.summary.scope === 'none' && tMember.meta.total === 0 && (await call(member, 'GET', '/api/time/team/meta')).body.data.people.length === 0, 'a member who leads nothing sees none');
  const tFilter = (await call(admin, 'GET', `/api/time/team?personId=${dev1.id}&projectId=${fleet.id}&billable=no&from=${addDays(today, -30)}&to=${today}`)).body;
  check(tFilter.meta.total > 0 && tFilter.data.every((e) => e.person.id === dev1.id && e.project.id === fleet.id && !e.billable && e.date >= addDays(today, -30)),
    'the person, project, billable and date filters narrow the list');
  const tNotes = (await call(admin, 'GET', `/api/time/team?q=${TAG}`)).body;
  check(tNotes.meta.total > 0 && tNotes.data.every((e) => (e.note || '').includes(TAG)), 'the search finds notes');
  const tUnbilled = (await call(admin, 'GET', '/api/time/team?filter=unbilled')).body;
  check(tUnbilled.meta.total > 0 && tUnbilled.data.every((e) => e.billable && !e.invoiced) && tUnbilled.summary.unbilled.entries === tUnbilled.meta.total,
    'filter=unbilled lists the billable time on no invoice, and the administrator gets its count');
  check(tLead.summary.unbilled === null, 'only an administrator gets the not-yet-invoiced count');
  const badDates = await call(admin, 'GET', `/api/time/team?from=${today}&to=${addDays(today, -3)}`);
  check(badDates.status === 422, 'a to date before the from date is refused');

  section('A task\'s Time tab');
  const tab = (await call(member, 'GET', `/api/time/task/${flt3}`)).body;
  check(tab.meta.pageSize === 10 && tab.data.some((r) => r.person.id === dev1.id && r.entries.length > 0) && tab.summary.minutes === tab.data.reduce((a, r) => a + r.minutes, 0) && tab.summary.canLog,
    'the people who logged time on FLT-3, with their days and the task\'s total; the member may log');
  const tabOther = (await call(other, 'GET', `/api/time/task/${flt3}`)).body;
  check(tabOther.summary.canLog === false, 'a Developer off the project sees it but may not log on it');

  section('The timesheet');
  const sheet = await isPdf(member, `/api/time/mine/print?from=${last.from}&to=${last.to}`, 'My Time\'s timesheet (last week)');
  check(sheet.pages >= 1 && sheet.text.includes('Timesheet: Demo Developer One') && sheet.text.includes(`Week of ${dmy(last.from)} to ${dmy(last.to)}`) && sheet.text.includes('By Project') && sheet.text.includes('Fleet Tracker') && sheet.text.includes('Generated by'),
    'it holds the person, the week, the entries by day, the time by project and the footer');
  const team = await isPdf(admin, `/api/time/team/print?personId=${dev1.id}&from=${addDays(today, -30)}&to=${today}`, 'Team Time\'s timesheet');
  check(team.pages >= 1 && team.text.includes('Timesheet: Demo Developer One') && team.text.includes('Project Lead or Administrator'), 'it prints for the filter');
  const leadSheet = await isPdf(lead, '/api/time/team/print', 'a lead\'s Team Time timesheet');
  check(!leadSheet.text.includes('Payroll Migration'), 'a lead\'s timesheet holds only the projects they lead');
  const [[sprint1]] = await db.query("SELECT s.id FROM sprints s JOIN projects p ON p.id = s.project_id WHERE p.task_prefix = 'FLT' AND s.name = 'Sprint 1'");
  const report = await isPdf(member, `/api/sprints/${sprint1.id}/print`, 'Sprint 1\'s report');
  check(/Time Logged \d+:\d\d/.test(report.text), 'the sprint report\'s Time Logged comes from the time on its tasks', (/Time Logged.{0,20}/.exec(report.text) || [''])[0]);

  section('Audit rows');
  const [rows] = await db.query("SELECT action, record_id, changes FROM audit_trail WHERE table_name IN ('time_entries', 'time_timers')");
  const has = (action, id) => rows.some((r) => r.action === action && String(r.record_id) === String(id));
  check(has('INSERT', mine1.body.data.id) && has('UPDATE', mine1.body.data.id) && has('DELETE', gone.body.data.id), 'Log Time, Edit and Delete are audit rows');
  check(has('INSERT', started.body.data.id) && has('DELETE', started.body.data.id), 'Start and Stop are audit rows');
  check(!has('UPDATE', bid) && !has('DELETE', bid), 'a refused change to an invoiced entry leaves no audit row');
  return { fleet, flt3, today };
}

// ---------------------------------------------------------------------------------------------------- the screens
async function layout(page, what, name) {
  const issues = await t.layoutIssues(page);
  check(await t.noSideScroll(page) && issues.length === 0, `${what} holds the layout rules at ${name}`, issues.join(' | '));
}

async function closeDialog(page) {
  const dlg = t.dialogOf(page);
  await page.keyboard.press('Escape');
  await dlg.waitFor({ state: 'detached' });
}

async function preview(page, title, what) {
  const dlg = t.dialogOf(page);
  await page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
  check(await dlg.locator('h2').textContent() === title && (await dlg.locator('[data-pdf-page]').count() >= 1 || await dlg.locator('[data-pdf-viewer]').count() === 1), `${what} opens in the app's preview, with its pages`);
  await t.footBtn(dlg, 'Close').click();
}

const toastText = (page) => page.locator('#toast-root').textContent().catch(() => '');

async function openMyTime(page) {
  await page.goto(`${BASE}/app.html#time/mine`);
  await page.locator('[data-week-totals]').waitFor();
  await page.waitForLoadState('networkidle');
}

async function openTeamTime(page, query = '') {
  await page.goto(`${BASE}/app.html#time/team${query}`);
  await page.locator('[data-team-dates]').waitFor();
  await page.waitForLoadState('networkidle');
}

async function screensActions(browser, { flt3, today }) {
  section('On screen at 1440 px, light: every action once');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, MEMBER);
  const { page } = s;
  const name = '1440 px, light';
  await openMyTime(page);
  check(await page.locator('[data-week] section[data-day]').count() === 7 && await page.locator(`[data-week] section[data-day="${today}"]`).count() === 1, 'My Time shows the week, a column a day, today among them');
  await layout(page, 'My Time', name);
  await t.shot(page, 'my-time-1440-light');

  // Start Timer, the chip, a reload
  const form = page.locator('[data-timer-card] form');
  await form.waitFor();
  await form.locator('input[name="t-note"]').fill(`${TAG} screen timer`);
  await form.getByRole('button', { name: 'Start Timer' }).click();
  await page.locator('[data-timer-running]').waitFor();
  check(await page.locator('#timer-chip [data-timer-chip]').isVisible(), 'Start Timer: the timer runs, and its chip shows in the top bar');
  await page.reload();
  await page.locator('[data-timer-running]').waitFor();
  check(await page.locator('#timer-chip [data-timer-chip]').isVisible() && /^\d+:\d\d$/.test((await page.locator('[data-timer-running] [data-timer-clock]').textContent()).trim()), 'the timer survives a reload: the chip and the running time (h:mm)');
  await layout(page, 'My Time with the timer running', name);
  await page.goto(`${BASE}/app.html#dashboard`);
  check(await page.locator('#timer-chip [data-timer-chip]').isVisible(), 'the chip shows on every page');
  await openMyTime(page);

  // Stop fills Log Time
  await page.locator('[data-timer-running]').getByRole('button', { name: 'Stop' }).click();
  const stopDlg = t.dialogOf(page);
  await stopDlg.locator('input[name="h"]').waitFor();
  const filled = { h: await stopDlg.locator('input[name="h"]').inputValue(), m: await stopDlg.locator('input[name="m"]').inputValue(), date: await stopDlg.locator('input[name="date"]').inputValue(), note: await stopDlg.locator('input[name="note"]').inputValue() };
  check(await stopDlg.locator('h2').textContent() === 'Log Time' && Number(filled.h) * 60 + Number(filled.m) >= 1 && filled.date === dmy(today) && filled.note === `${TAG} screen timer`,
    'Stop opens Log Time filled in: the start date, the minutes rounded up and the note', JSON.stringify(filled));
  check(await page.locator('#timer-chip [data-timer-chip]').count() === 0, 'and the chip goes');
  await layout(page, 'Log Time', name);
  await t.shot(page, 'log-time-1440-light');
  await t.footBtn(stopDlg, 'Log Time').click();
  await stopDlg.waitFor({ state: 'detached' });
  await page.locator(`[data-week] section[data-day="${today}"] [data-entry]`).first().waitFor();
  check(true, 'saving it logs the time: it shows on today');

  // Log Time from the header
  await page.locator('[data-page-header]').getByRole('button', { name: 'Log Time' }).click();
  const log = t.dialogOf(page);
  await log.locator('input[name="h"]').waitFor();
  await log.locator('input[name="h"]').fill('1');
  await log.locator('input[name="m"]').fill('15');
  await log.locator('input[name="note"]').fill(`${TAG} by hand`);
  await t.footBtn(log, 'Log Time').click();
  await log.waitFor({ state: 'detached' });
  const card = page.locator('[data-week] [data-entry]', { hasText: `${TAG} by hand` }).first();
  await card.waitFor();
  check((await card.textContent()).includes('1:15'), 'Log Time by hand: 1:15 shows on the day');

  // a refused save shows its error under the time
  await page.locator('[data-page-header]').getByRole('button', { name: 'Log Time' }).click();
  const tooMuch = t.dialogOf(page);
  await tooMuch.locator('input[name="h"]').fill('25');
  await t.footBtn(tooMuch, 'Log Time').click();
  check(await tooMuch.locator('[data-minutes-error]').isVisible(), 'more than 24 hours is refused under the time, before saving');
  await closeDialog(page);

  // Edit Time and Delete
  await card.click();
  const edit = t.dialogOf(page);
  await edit.locator('input[name="m"]').waitFor();
  check(await edit.locator('h2').textContent() === 'Edit Time', 'an entry opens Edit Time');
  await edit.locator('input[name="m"]').fill('30');
  await t.footBtn(edit, 'Save').click();
  await edit.waitFor({ state: 'detached' });
  await page.locator('[data-week] [data-entry]', { hasText: '1:30' }).filter({ hasText: `${TAG} by hand` }).first().waitFor();
  check(true, 'Save changes it: 1:30');
  await page.locator('[data-week] [data-entry]', { hasText: `${TAG} by hand` }).first().click();
  const edit2 = t.dialogOf(page);
  await edit2.locator('input[name="m"]').waitFor();
  await t.footBtn(edit2, 'Delete').click();
  await t.footBtn(t.dialogOf(page), 'Delete').click();
  await edit2.waitFor({ state: 'detached' });
  await page.locator('[data-week] [data-entry]', { hasText: `${TAG} by hand` }).first().waitFor({ state: 'detached' });
  check(true, 'Delete removes it after a confirmation');

  // an entry on an invoice
  const invoiced = page.locator('[data-week] [data-entry]', { hasText: `${TAG} invoiced` }).first();
  if (await invoiced.count()) {
    await invoiced.click();
    await page.waitForTimeout(300);
    check(await page.locator('#overlay-root [role="dialog"]').count() === 0 && /on an invoice/.test(await toastText(page)), 'an entry on an invoice does not open: it says why');
  } else {
    check(true, 'the invoiced entry is in another week (yesterday was last week): checked through the API');
  }

  // Print
  await page.locator('[data-page-header]').getByRole('button', { name: 'Print' }).click();
  const weekFrom = (await t.api(page, 'GET', '/api/time/mine')).body.data.from;
  await preview(page, `Timesheet: week of ${dmy(weekFrom)}`, 'My Time\'s Print');

  // the previous week
  await page.getByRole('button', { name: 'Previous week' }).click();
  // the page redraws once the week before arrives: wait for its dates, not for the network (already idle)
  const before = await page.locator('[data-page-header] p', { hasText: `${dmy(addDays(weekFrom, -7))} to ${dmy(addDays(weekFrom, -1))}` }).first()
    .waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check(before, 'Previous week shows the week before');

  // the task's dialog: the Time tab, Start Timer and Log Time
  await page.goto(`${BASE}/app.html#tasks/list?open=${flt3}`);
  const task = t.dialogOf(page);
  await task.locator('[data-tab="time"]').waitFor();
  await task.locator('[data-tab="time"]', { hasText: /Time \d+:\d\d/ }).waitFor();
  check(true, 'the task\'s dialog has a Time tab with the task\'s total');
  await task.locator('[data-tab="time"]').click();
  await task.locator('[data-task-time] [data-time-person]').first().waitFor();
  check(await task.locator('[data-task-time] [data-time-person]').count() >= 1, 'the Time tab lists who logged time on it, with their days');
  await layout(page, 'the task\'s Time tab', name);
  await task.locator('[data-task-time]').getByRole('button', { name: 'Log Time' }).click();
  const fromTask = t.dialogOf(page);
  // the dropdown is the kit's searchable one (core/choices.js): its value is read from the page
  const chosen = await page.waitForFunction(() => { const x = document.querySelector('#overlay-root [data-task-field] [name="taskId"]'); return x && x.value; }).then((v) => v.jsonValue());
  check(Number(chosen) === Number(flt3), 'Log Time from the task has the task filled in');
  await t.footBtn(fromTask, 'Cancel').click();
  await page.waitForFunction(() => document.querySelectorAll('#overlay-root [role="dialog"]').length === 1);
  await task.locator('[data-start-timer]').click();
  await task.waitFor({ state: 'detached' });
  await page.locator('#timer-chip [data-timer-chip]').waitFor();
  check((await page.locator('#timer-chip [data-timer-chip]').textContent()).length > 0, 'Start Timer on the task: the chip shows');
  await page.reload();
  await t.dialogOf(page).locator('[data-stop-timer]').click();
  const stopped = t.dialogOf(page);
  await stopped.locator('input[name="h"]').waitFor();
  check(await stopped.locator('h2').textContent() === 'Log Time', 'Stop Timer in the task\'s dialog opens Log Time');
  await closeDialog(page);
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();

  section('Team Time on screen');
  const a = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(a.context, 'light');
  await t.signIn(a.page, ADMIN);
  await openTeamTime(a.page);
  await a.page.locator('[data-team-totals] li').first().waitFor();
  check(await a.page.locator('[data-team-totals] section').count() === 2 && await a.page.locator('table tbody tr').count() === 10, 'an administrator sees the totals by person and by project, and 10 entries a page');
  await layout(a.page, 'Team Time', name);
  await t.shot(a.page, 'team-time-1440-light');
  await a.page.locator('table tbody tr').first().click();
  const entryDlg = t.dialogOf(a.page);
  await entryDlg.waitFor();
  check(['Edit Time', 'Time Entry'].includes(await entryDlg.locator('h2').textContent()), 'a row opens the entry');
  await closeDialog(a.page);
  await a.page.locator('[data-page-header]').getByRole('button', { name: 'Print' }).click();
  await a.page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
  check(/^Timesheet: Team Time/.test(await t.dialogOf(a.page).locator('h2').textContent()), 'Print opens the timesheet for the filter in the preview');
  await t.footBtn(t.dialogOf(a.page), 'Close').click();
  await openTeamTime(a.page, '?filter=unbilled');
  // the same page with a new address redraws: wait for the strip rather than reading the page that was there
  const strip = await a.page.locator('[data-filter-strip="unbilled"]').waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  check(strip && await a.page.getByRole('link', { name: 'Clear Filter' }).isVisible(), 'filter=unbilled shows its strip, with Clear Filter');
  check(a.errors.length === 0, `no browser errors for the administrator at ${name}`, a.errors.join(' | '));
  await a.context.close();

  const m = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(m.page, MEMBER);
  await openTeamTime(m.page);
  await m.page.getByText('No Time to Show').first().waitFor();
  check(await m.page.locator('[data-page-header]').getByRole('button', { name: 'Print' }).count() === 0, 'a member who leads nothing: No Time to Show, and no Print');
  check(m.errors.length === 0, 'no browser errors for the member', m.errors.join(' | '));
  await m.context.close();
}

async function screensLook(browser, { today }) {
  section('My Time, Log Time and Team Time: 1440 px dark, 390 px light and dark');
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, LEAD);
    const { page } = s;
    await openMyTime(page);
    if (s.phone) {
      const day = page.locator(`[data-phone-day="${today}"]`);
      check(await day.isVisible() && await day.getAttribute('aria-pressed') === 'true', `on a phone My Time opens on today (${name})`);
      if (theme === 'light') {
        await page.locator('[data-phone-day]').first().click();
        check(await page.locator('[data-phone-day]').first().getAttribute('aria-pressed') === 'true', 'a day of the strip shows that day');
      }
    }
    await layout(page, 'My Time', name);
    await t.shot(page, `my-time-${viewport.width}-${theme}`);
    await page.locator('[data-page-header]').getByRole('button', { name: 'Log Time' }).click();
    await t.dialogOf(page).locator('input[name="h"]').waitFor();
    await layout(page, 'Log Time', name);
    await closeDialog(page);
    await openTeamTime(page);
    await page.locator('[data-team-totals] li').first().waitFor();
    await layout(page, 'Team Time', name);
    await t.shot(page, `team-time-${viewport.width}-${theme}`);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  const ctxs = [];
  try {
    const pages = {};
    for (const [key, who] of [['admin', ADMIN], ['lead', LEAD], ['member', MEMBER], ['other', OTHER]]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 409, 422]);
      check(await t.signIn(s.page, who) === 'app', `${who.username} signs in`);
      await s.page.goto(`${BASE}/app.html#dashboard`);
      pages[key] = s.page;
      ctxs.push(s);
    }
    const made = await apiChecks(pages, db);
    await screensActions(browser, made);
    await screensLook(browser, made);
  } finally {
    for (const s of ctxs) await s.context.close().catch(() => {});
    await browser.close();
    await db.end();
  }
  t.finish(started);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
