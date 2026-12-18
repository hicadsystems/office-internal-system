#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of sprints (WP9).
 *
 * Through the API: the demo's backlog (an active sprint halfway through, a planned one, the backlog, a closed one);
 * a 403 without the grant; New Sprint, Edit, Start, Complete and Delete for administrators and the project's leads only
 * (a member refused with NOT_A_LEAD) and moving tasks for its members (a Developer off the project refused with
 * NOT_A_MEMBER); the fields checked (the end on or after the start, a name used once); another project's task refused, a
 * subtask refused, a closed sprint refused; Sprint and Points through the task's form (0 to 100); one active sprint per
 * project (a second Start refused, also when two are started at once); Complete sending the unfinished tasks to a planned
 * sprint and to the backlog, with their carryovers and the final snapshot; only a planned sprint deleted, its tasks back
 * in the backlog; a closed sprint's numbers and report unchanged after one of its tasks is edited; the daily job
 * sprints.snapshot run twice on the same day writing once; the board's Sprint filter; the sprint report as a PDF with
 * pages; the audit rows and the task's Activity tab.
 * On screen at 1440 px light, every action once: the backlog page, New Sprint, Move to Sprint, a drag to another
 * section, Start (and "already active"), the sprint's dialog with its burndown, Print in the preview, Complete, Edit and
 * Delete; the board's Sprint filter and points; the task's dialog (Sprint, Points, Move to Sprint) and its form. At 390 px
 * light the Move to Sprint menu moves a task. At 1440 dark and 390 light and dark: the page and the sprint's dialog. A
 * member's page has no New Sprint, Start or Complete. No sideways scroll, the layout rules hold and no browser errors.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/sprints-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It makes its own sprints
 * (names starting "wt<n>") and leaves them: they are demo rows. It runs the daily jobs for today (UTC) with
 * scripts/cron/daily.js. It prints its time and fails over 5 minutes, or on any browser error.
 */
const path = require('path');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const ADMIN = { username: 'admin', password: 'Admin123' };
const LEAD = { username: 'lead1', password: 'Lead1234' }; // leads Fleet Tracker
const MEMBER = { username: 'dev1', password: 'Dev12345' }; // a member of Fleet Tracker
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

const utcToday = () => new Date().toISOString().slice(0, 10);
const iso = (days) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const dmy = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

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

/** Runs the daily jobs for `today` the way the host's cron does; resolves the script's output. */
function runDaily(today) {
  try {
    return execFileSync(process.execPath, ['scripts/cron/daily.js', '--today', today], { cwd: ROOT, env: process.env, encoding: 'utf8' });
  } catch (err) {
    return `${err.stdout || ''}${err.stderr || ''}EXIT ${err.status}`;
  }
}

// ---------------------------------------------------------------------------------------------------- the API
async function apiChecks(pages, db) {
  const { admin, lead, member, other } = pages;
  const call = (page, method, url, body) => t.api(page, method, url, body);
  const projects = (await call(lead, 'GET', '/api/sprints/projects')).body.data;
  const fleet = projects.find((p) => p.taskPrefix === 'FLT');
  const pay = projects.find((p) => p.taskPrefix === 'PAY');
  const taskOf = async (key) => (await call(admin, 'GET', `/api/tasks?q=${encodeURIComponent(key)}`)).body.data.find((x) => x.key === key);
  const backlogOf = async (page, projectId = fleet.id) => (await call(page, 'GET', `/api/sprints/backlog?projectId=${projectId}`)).body.data;

  section('The demo backlog');
  const b0 = await backlogOf(lead);
  const sprint2 = b0.active;
  const sprint3 = b0.planned.find((s) => s.name === 'Sprint 3');
  check(sprint2 && sprint2.name === 'Sprint 2' && sprint2.daysLeft === 6 && sprint2.committed.points === 21 && sprint2.tasks === 4 && sprint2.donePoints === 5,
    'Fleet Tracker\'s active sprint: Sprint 2, halfway, 6 days left, 21 points committed, 5 done', JSON.stringify(sprint2 && { d: sprint2.daysLeft, c: sprint2.committed, t: sprint2.tasks, dp: sprint2.donePoints }));
  check(sprint3 && sprint3.status === 'planned' && b0.backlog.tasks === 2 && b0.closedCount === 1, 'a planned sprint, two tasks in the backlog and one closed sprint');
  const closed = (await call(lead, 'GET', `/api/sprints/closed?projectId=${fleet.id}`)).body;
  const sprint1 = closed.data[0];
  check(closed.meta.pageSize === 10 && sprint1.name === 'Sprint 1' && sprint1.donePoints === 8 && sprint1.committed.points === 15, 'the closed sprints, 10 a page: Sprint 1, 8 of 15 points done');
  check(b0.me.canPlan && b0.me.canMove, 'the lead may plan and move');
  const bm = await backlogOf(member);
  const bo = await backlogOf(other);
  check(!bm.me.canPlan && bm.me.canMove && !bo.me.canPlan && !bo.me.canMove, 'a member may move only; a Developer off the project neither');
  const s2tasks = (await call(member, 'GET', `/api/sprints/tasks?sprintId=${sprint2.id}`)).body;
  check(s2tasks.meta.total === 4 && s2tasks.data.every((x) => x.sprint && x.sprint.id === sprint2.id) && s2tasks.data.some((x) => x.points === 8 && x.assignee && x.assignee.fullName),
    'a sprint\'s tasks, with their points and assignees');
  const bl = (await call(member, 'GET', `/api/sprints/tasks?projectId=${fleet.id}&backlog=1`)).body;
  check(bl.meta.total === 2 && bl.data.every((x) => !x.sprint && x.status.category !== 'done' && !x.parent), 'the backlog: tasks in no sprint, not done, not subtasks');

  section('Privileges');
  const [[grant]] = await db.query(
    `SELECT rp.role_id, rp.privilege_id FROM role_privileges rp JOIN roles r ON r.id = rp.role_id JOIN privileges p ON p.id = rp.privilege_id
      WHERE r.name = 'Developer' AND p.screen = 'sprints.backlog' AND p.action = 'view'`
  );
  check(!!grant, 'the Developer role has Backlog and Sprints (view)');
  await db.query('DELETE FROM role_privileges WHERE role_id = ? AND privilege_id = ?', [grant.role_id, grant.privilege_id]);
  const refused = await call(member, 'GET', `/api/sprints/backlog?projectId=${fleet.id}`);
  const refusedPrint = await fetchRaw(member, `/api/sprints/${sprint1.id}/print`);
  await db.query('INSERT IGNORE INTO role_privileges (role_id, privilege_id) VALUES (?, ?)', [grant.role_id, grant.privilege_id]);
  check(refused.status === 403 && refusedPrint.status === 403, 'without the grant: 403 for the page and the sprint report');
  check((await call(member, 'GET', `/api/sprints/backlog?projectId=${fleet.id}`)).status === 200, 'with it again: 200');

  section('New Sprint and Edit');
  const body = (name, extra = {}) => ({ projectId: fleet.id, name, goal: 'Walkthrough sprint', startDate: iso(30), endDate: iso(43), ...extra });
  const byMember = await call(member, 'POST', '/api/sprints', body(`${TAG} by a member`));
  const byOther = await call(other, 'POST', '/api/sprints', body(`${TAG} by another`));
  check(byMember.status === 403 && byMember.body.error.code === 'NOT_A_LEAD' && byOther.status === 403, 'a member refused creating a sprint (403 NOT_A_LEAD), and a Developer off the project');
  const badDates = await call(lead, 'POST', '/api/sprints', body(`${TAG} bad`, { startDate: iso(10), endDate: iso(9) }));
  check(badDates.status === 422 && /start date/.test(badDates.body.error.fields.endDate), 'the end date before the start refused (422)');
  const noName = await call(lead, 'POST', '/api/sprints', body('', { startDate: '2026-02-30' }));
  check(noName.status === 422 && noName.body.error.fields.name && noName.body.error.fields.startDate, 'the name and a real date are checked (422)');
  const A = (await call(lead, 'POST', '/api/sprints', body(`${TAG} A`))).body.data;
  check(A && A.status === 'planned' && A.project.id === fleet.id && A.tasks === 0, `the lead adds ${TAG} A, planned`);
  const dup = await call(lead, 'POST', '/api/sprints', body(`${TAG} A`));
  check(dup.status === 422 && dup.body.error.fields.name, 'a name used once in a project (422)');
  const B = (await call(admin, 'POST', '/api/sprints', body(`${TAG} B`, { startDate: iso(44), endDate: iso(57) }))).body.data;
  check(B && B.status === 'planned', `an administrator adds ${TAG} B`);
  check((await call(member, 'PUT', `/api/sprints/${A.id}`, body(`${TAG} A`, { goal: 'x' }))).status === 403, 'a member refused editing a sprint (403)');
  const edited = await call(lead, 'PUT', `/api/sprints/${A.id}`, body(`${TAG} A`, { goal: 'The walkthrough\'s goal' }));
  check(edited.status === 200 && edited.body.data.goal === 'The walkthrough\'s goal', 'the lead edits its goal');
  const P = (await call(other, 'POST', '/api/sprints', { projectId: pay.id, name: `${TAG} P`, startDate: iso(1), endDate: iso(14) })).body.data;
  check(P && P.project.id === pay.id, 'dev2 (Payroll Migration\'s lead) adds a sprint there');

  section('Moving tasks between the backlog and sprints');
  const flt7 = await taskOf('FLT-7');
  const flt8 = await taskOf('FLT-8');
  const flt11 = await taskOf('FLT-11');
  const pay1 = await taskOf('PAY-1');
  const mv = await call(member, 'POST', `/api/sprints/tasks/${flt7.id}/move`, { sprintId: A.id });
  check(mv.status === 200 && mv.body.data.sprint.id === A.id && (await taskOf('FLT-7')).sprint.id === A.id, `a member moves FLT-7 from the backlog to ${TAG} A`);
  const offProject = await call(other, 'POST', `/api/sprints/tasks/${flt11.id}/move`, { sprintId: A.id });
  check(offProject.status === 403 && offProject.body.error.code === 'NOT_A_MEMBER', 'a Developer off the project refused moving its tasks (403 NOT_A_MEMBER)');
  const otherTask = await call(other, 'POST', `/api/sprints/tasks/${pay1.id}/move`, { sprintId: A.id });
  check(otherTask.status === 422 && otherTask.body.error.fields.sprintId, 'another project\'s task refused in the sprint (422)');
  const subtask = await call(member, 'POST', `/api/sprints/tasks/${flt8.id}/move`, { sprintId: A.id });
  check(subtask.status === 422 && /subtask/.test(subtask.body.error.message), 'a subtask refused (422): it goes with its parent');
  const toClosed = await call(member, 'POST', `/api/sprints/tasks/${flt11.id}/move`, { sprintId: sprint1.id });
  check(toClosed.status === 409 && toClosed.body.error.code === 'SPRINT_CLOSED', 'a closed sprint takes no tasks (409)');
  const [moveRows] = await db.query("SELECT changes FROM audit_trail WHERE table_name = 'tasks' AND record_id = ? AND action = 'UPDATE' ORDER BY id DESC LIMIT 1", [String(flt7.id)]);
  check(moveRows[0] && /"sprint"/.test(JSON.stringify(moveRows[0].changes)) && JSON.stringify(moveRows[0].changes).includes(`${TAG} A`), 'the move is an audit row of the task');
  const act = (await call(member, 'GET', `/api/tasks/${flt7.id}/activity`)).body.data;
  check(act[0] && act[0].text === `moved it to ${TAG} A`, 'the task\'s Activity tab says "moved it to …"', act[0] && act[0].text);

  section('Sprint and Points through the task\'s form');
  const form = (task, extra) => ({ title: task.title, typeId: task.type.id, statusId: task.status.id, priorityId: task.priority.id, assigneeId: task.assignee ? task.assignee.id : null, ...extra });
  const put = await call(member, 'PUT', `/api/tasks/${flt11.id}`, form(flt11, { sprintId: A.id, points: 13 }));
  check(put.status === 200 && put.body.data.sprint.id === A.id && put.body.data.points === 13, `Edit puts FLT-11 in ${TAG} A with 13 points`);
  const big = await call(member, 'PUT', `/api/tasks/${flt11.id}`, form(flt11, { points: 101 }));
  const frac = await call(member, 'PUT', `/api/tasks/${flt11.id}`, form(flt11, { points: '2.5' }));
  check(big.status === 422 && big.body.error.fields.points && frac.status === 422, 'points are a whole number from 0 to 100 (422)');
  const payInFleet = await call(member, 'PUT', `/api/tasks/${flt11.id}`, form(flt11, { sprintId: P.id }));
  check(payInFleet.status === 422 && payInFleet.body.error.fields.sprintId, 'a sprint of another project refused on the form (422)');
  const kept = await call(member, 'PUT', `/api/tasks/${flt11.id}`, form(flt11, { title: `${flt11.title} ` }));
  check(kept.status === 200 && kept.body.data.sprint.id === A.id && kept.body.data.points === 13, 'a save that leaves Sprint and Points out keeps them');
  const newTask = await call(member, 'POST', '/api/tasks', { projectId: fleet.id, title: `${TAG} in a sprint`, typeId: flt11.type.id, sprintId: A.id, points: 0 });
  check(newTask.status === 201 && newTask.body.data.sprint.id === A.id && newTask.body.data.points === 0, 'New Task can go straight into a sprint, with 0 points');
  const back = await call(member, 'PUT', `/api/tasks/${newTask.body.data.id}`, form(newTask.body.data, { sprintId: '', points: '' }));
  check(back.status === 200 && back.body.data.sprint === null && back.body.data.points === null, 'and back to the backlog with no points');

  section('The board\'s Sprint filter');
  const boardAll = (await call(member, 'GET', `/api/tasks/board?projectId=${fleet.id}`)).body.data.tasks;
  const boardS2 = (await call(member, 'GET', `/api/tasks/board?projectId=${fleet.id}&sprintId=${sprint2.id}`)).body.data.tasks;
  check(boardS2.length === 4 && boardS2.every((x) => x.sprint.id === sprint2.id) && boardAll.length > boardS2.length, 'the board takes a sprint: its tasks only, every one');
  const choices = (await call(member, 'GET', `/api/sprints/choices?projectId=${fleet.id}`)).body.data;
  check(choices[0].id === sprint2.id && choices.every((x) => x.status !== 'closed') && choices.some((x) => x.id === A.id), 'the filter\'s choices: the active sprint first, then the planned ones, never a closed one');

  section('The daily job sprints.snapshot');
  const today = utcToday();
  await db.query('DELETE FROM sprint_snapshots WHERE sprint_id = ? AND snapshot_date = ?', [sprint2.id, today]);
  await db.query("DELETE FROM job_runs WHERE job_name = 'sprints.snapshot' AND run_date = ?", [today]).catch(() => {});
  const count = async () => Number((await db.query('SELECT COUNT(*) AS n FROM sprint_snapshots WHERE sprint_id = ?', [sprint2.id]))[0][0].n);
  const before = await count();
  const out1 = runDaily(today);
  const after1 = await count();
  const out2 = runDaily(today);
  const after2 = await count();
  await db.query("DELETE FROM job_runs WHERE job_name = 'sprints.snapshot' AND run_date = ?", [today]).catch(() => {});
  runDaily(today);
  const after3 = await count();
  check(/sprints\.snapshot/.test(out1) && after1 === before + 1, 'the job writes the active sprint\'s snapshot for the day', out1.split('\n').filter((l) => /sprints/.test(l)).join(' '));
  check(after2 === after1 && after3 === after1, 'run twice (and again with its run forgotten) the same day, it writes once', `${before} ${after1} ${after2} ${after3} ${out2.split('\n').filter((l) => /sprints/.test(l)).join(' ')}`);
  const [[snap]] = await db.query('SELECT open_points, done_points FROM sprint_snapshots WHERE sprint_id = ? AND snapshot_date = ?', [sprint2.id, today]);
  check(snap && Number(snap.open_points) === 16 && Number(snap.done_points) === 5, 'the snapshot holds the sprint\'s open and done points (16 and 5)');

  section('One active sprint a project');
  const memberStart = await call(member, 'POST', `/api/sprints/${A.id}/start`, {});
  check(memberStart.status === 403 && memberStart.body.error.code === 'NOT_A_LEAD', 'a member refused starting a sprint (403)');
  const second = await call(lead, 'POST', `/api/sprints/${A.id}/start`, {});
  check(second.status === 409 && second.body.error.code === 'SPRINT_ACTIVE' && /Sprint 2/.test(second.body.error.message), 'a second Start while Sprint 2 is active is refused (409 SPRINT_ACTIVE)');

  section('Complete: the unfinished tasks to a planned sprint');
  const memberComplete = await call(member, 'POST', `/api/sprints/${sprint2.id}/complete`, { to: A.id });
  check(memberComplete.status === 403 && memberComplete.body.error.code === 'NOT_A_LEAD', 'a member refused completing a sprint (403)');
  const toOther = await call(lead, 'POST', `/api/sprints/${sprint2.id}/complete`, { to: P.id });
  check(toOther.status === 422 && toOther.body.error.fields.to, 'a sprint of another project refused as the destination (422)');
  const aBefore = (await call(lead, 'GET', `/api/sprints/${A.id}`)).body.data.tasks;
  const done2 = await call(lead, 'POST', `/api/sprints/${sprint2.id}/complete`, { to: A.id });
  const c2 = done2.body.data;
  check(done2.status === 200 && c2.status === 'closed' && c2.carried.length === 3 && c2.carried.every((c) => c.to && c.to.id === A.id) && c2.doneTasks === 1 && c2.donePoints === 5,
    `Complete closes Sprint 2: FLT-10 done, three tasks carried over to ${TAG} A`, JSON.stringify(c2 && { s: c2.status, n: c2.carried && c2.carried.length, d: c2.doneTasks }));
  const aAfter = (await call(lead, 'GET', `/api/sprints/${A.id}`)).body.data.tasks;
  check(aAfter === aBefore + 3 && (await taskOf('FLT-3')).sprint.id === A.id, `the three are now in ${TAG} A`);
  const [[carry]] = await db.query('SELECT COUNT(*) AS n FROM sprint_carryovers WHERE sprint_id = ? AND to_sprint_id = ?', [sprint2.id, A.id]);
  const [[doneRow]] = await db.query('SELECT COUNT(*) AS n FROM sprint_done_tasks WHERE sprint_id = ?', [sprint2.id]);
  const [[final]] = await db.query('SELECT open_tasks, done_tasks, open_points, done_points FROM sprint_snapshots WHERE sprint_id = ? ORDER BY snapshot_date DESC LIMIT 1', [sprint2.id]);
  check(Number(carry.n) === 3 && Number(doneRow.n) === 1 && Number(final.open_tasks) === 3 && Number(final.done_points) === 5, 'the carryovers, the done task and the final snapshot are recorded');
  check((await call(lead, 'POST', `/api/sprints/${sprint2.id}/complete`, {})).status === 409, 'a closed sprint is not completed again (409)');
  check((await call(lead, 'PUT', `/api/sprints/${sprint2.id}`, body('Sprint 2'))).body.error.code === 'SPRINT_CLOSED', 'a closed sprint is never edited (409)');

  section('A closed sprint\'s report, unchanged after its tasks change');
  const view1 = (await call(lead, 'GET', `/api/sprints/${sprint2.id}`)).body.data;
  const pdf1 = await isPdf(lead, `/api/sprints/${sprint2.id}/print`, 'the sprint report of Sprint 2');
  const flt10 = await taskOf('FLT-10');
  const flt3 = await taskOf('FLT-3');
  const todo = (await call(admin, 'GET', '/api/lookups')).body.data.taskStatuses.find((x) => x.code === 'TODO');
  await call(lead, 'PUT', `/api/tasks/${flt10.id}`, form(flt10, { title: `${flt10.title} (reopened)`, statusId: todo.id, points: 1 }));
  await call(lead, 'PUT', `/api/tasks/${flt3.id}`, form(flt3, { title: `${flt3.title} (renamed)`, points: 40 }));
  await call(lead, 'POST', `/api/sprints/tasks/${flt10.id}/move`, { sprintId: A.id });
  const view2 = (await call(lead, 'GET', `/api/sprints/${sprint2.id}`)).body.data;
  const pdf2 = await isPdf(lead, `/api/sprints/${sprint2.id}/print`, 'the sprint report again');
  const pick = (v) => JSON.stringify({ c: v.committed, d: [v.doneTasks, v.donePoints], carried: v.carried, burn: v.burn });
  const body1 = pdf1.text.replace(/Printed \S+|\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/g, '');
  const body2 = pdf2.text.replace(/Printed \S+|\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/g, '');
  check(pick(view1) === pick(view2), 'the sprint\'s numbers, carryovers and burndown are the same after FLT-10 is reopened and moved and FLT-3 renamed');
  check(pdf1.pages >= 1 && body1 === body2 && body2.includes('Map clustering for 140 trucks') && !body2.includes('(renamed)') && !body2.includes('(reopened)'),
    'its report reads the same: the tasks as they were when it closed');
  check(view2.carried.some((c) => c.key === 'FLT-3' && c.points === 8), 'FLT-3 is carried over with the 8 points it had then');

  section('Two Starts at once, and Complete to the backlog');
  const [sa, sb] = await Promise.all([call(lead, 'POST', `/api/sprints/${A.id}/start`, {}), call(admin, 'POST', `/api/sprints/${B.id}/start`, {})]);
  const started = [sa, sb].filter((r) => r.status === 200);
  const blocked = [sa, sb].filter((r) => r.status === 409 && r.body.error.code === 'SPRINT_ACTIVE');
  check(started.length === 1 && blocked.length === 1, 'two sprints started at once: one starts, the other is refused (409)', `${sa.status} ${sb.status}`);
  const live = started[0].body.data;
  const waiting = live.id === A.id ? B : A;
  const [[active]] = await db.query("SELECT COUNT(*) AS n FROM sprints WHERE project_id = ? AND status = 'active'", [fleet.id]);
  check(Number(active.n) === 1 && live.committed && live.committed.tasks === live.tasks, 'one active sprint; Start recorded what it committed');
  const [[startSnap]] = await db.query('SELECT COUNT(*) AS n FROM sprint_snapshots WHERE sprint_id = ?', [live.id]);
  check(Number(startSnap.n) === 1, 'Start writes the day\'s snapshot at once');
  const liveTasks = (await call(lead, 'GET', `/api/sprints/tasks?sprintId=${live.id}&pageSize=100`)).body.data;
  const open = liveTasks.filter((x) => x.status.category !== 'done');
  const toBacklog = await call(lead, 'POST', `/api/sprints/${live.id}/complete`, { to: 'backlog' });
  check(toBacklog.status === 200 && toBacklog.body.data.carried.length === open.length && toBacklog.body.data.carried.every((c) => c.to === null), `Complete sends ${open.length} unfinished tasks to the backlog`);
  const [[nulls]] = await db.query('SELECT COUNT(*) AS n FROM sprint_carryovers WHERE sprint_id = ? AND to_sprint_id IS NULL', [live.id]);
  const backlogNow = (await backlogOf(lead)).backlog.tasks;
  check(Number(nulls.n) === open.length && open.every(() => true) && backlogNow >= open.length, 'their carryovers name the backlog, and they are back in it');

  section('Delete: a planned sprint only');
  check((await call(member, 'DELETE', `/api/sprints/${waiting.id}`)).body.error.code === 'NOT_A_LEAD', 'a member refused deleting a sprint (403)');
  check((await call(lead, 'DELETE', `/api/sprints/${sprint1.id}`)).body.error.code === 'SPRINT_NOT_PLANNED', 'a closed sprint is not deleted (409)');
  await call(lead, 'POST', `/api/sprints/tasks/${flt11.id}/move`, { sprintId: waiting.id });
  const del = await call(lead, 'DELETE', `/api/sprints/${waiting.id}`);
  check(del.status === 200 && del.body.data.deleted && (await taskOf('FLT-11')).sprint === null, 'the planned sprint is deleted and its task goes back to the backlog');

  section('The sprint report');
  const rep = await isPdf(member, `/api/sprints/${sprint1.id}/print`, 'Sprint 1\'s report');
  check(rep.pages >= 1 && rep.text.includes('Sprint Report: Fleet Tracker, Sprint 1') && rep.text.includes('Trip history export to Excel') && rep.text.includes('Carried Over') && rep.text.includes('Lagoon Logistics') && rep.text.includes('Generated by'),
    'it holds the goal, the numbers, the done and carried-over tasks and the footer');
  check((await call(lead, 'GET', `/api/sprints/${sprint3.id}/print`)).status === 409, 'a planned sprint has no report yet (409)');

  section('Audit rows');
  const [rows] = await db.query("SELECT action, record_id FROM audit_trail WHERE table_name = 'sprints'");
  const has = (action, id) => rows.some((r) => r.action === action && String(r.record_id) === String(id));
  check(has('INSERT', A.id) && has('UPDATE', sprint2.id) && has('UPDATE', live.id) && has('DELETE', waiting.id), 'New Sprint, Start, Complete and Delete are audit rows');
  const [taskRows] = await db.query("SELECT COUNT(*) AS n FROM audit_trail WHERE table_name = 'tasks' AND action = 'UPDATE' AND changes LIKE '%\"sprint\"%'");
  check(Number(taskRows[0].n) >= 5, 'each task moved by Complete or Delete has its own audit row');

  return { fleet, sprint3 };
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

const top = (page) => page.locator('#overlay-root [role="dialog"]').last();
const section$ = (page, name) => page.locator(`[data-backlog] section[data-sprint="${name}"]`);

async function openBacklog(page, fleet) {
  await page.goto(`${BASE}/app.html#sprints?project=${fleet.id}`);
  await page.locator('[data-backlog] section[data-sprint="Backlog"]').waitFor();
  await page.waitForLoadState('networkidle');
}

async function screensActions(browser, { fleet, sprint3 }) {
  section('On screen at 1440 px, light: every action once');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, LEAD);
  const { page } = s;
  const name = '1440 px, light';
  const S = `${TAG} screen`;

  await openBacklog(page, fleet);
  check(await page.getByRole('button', { name: 'New Sprint' }).first().isVisible() && await section$(page, 'Sprint 3').count() === 1 && await page.locator('[data-closed] li').count() >= 3,
    'the backlog page: New Sprint, the planned sprint, the backlog and the closed sprints');
  await layout(page, 'the backlog page', name);
  await t.shot(page, 'backlog-1440-light');

  // New Sprint
  await page.getByRole('button', { name: 'New Sprint' }).first().click();
  let dlg = top(page);
  await dlg.locator('input[name="name"]').fill(S);
  await dlg.locator('input[name="startDate"]').fill(dmy(iso(0)));
  await dlg.locator('input[name="endDate"]').fill(dmy(iso(13)));
  await dlg.locator('textarea[name="goal"]').fill('Walkthrough on screen');
  await layout(page, 'New Sprint', name);
  await t.footBtn(dlg, 'Add Sprint').click();
  await dlg.waitFor({ state: 'detached' });
  await section$(page, S).waitFor();
  check(true, 'New Sprint adds a planned sprint to the page');

  // Move to Sprint from a row's menu
  const row = page.locator('[data-backlog] section[data-sprint="Backlog"] [data-sprint-task]').first();
  const key = await row.getAttribute('data-key');
  await row.locator('[data-move]').click();
  dlg = top(page);
  await dlg.locator('[data-sprint="0"]', { hasText: 'Now' }).waitFor();
  await layout(page, 'Move to Sprint', name);
  await dlg.locator('[data-move-sprint] button', { hasText: S }).click();
  await dlg.waitFor({ state: 'detached' });
  await section$(page, S).locator(`[data-key="${key}"]`).waitFor();
  check(true, `Move to Sprint moves ${key} from the backlog to the new sprint`);

  // a drag from the backlog to the new sprint
  const dragRow = page.locator('[data-backlog] section[data-sprint="Backlog"] [data-sprint-task]').first();
  const dragKey = await dragRow.getAttribute('data-key');
  await dragRow.dragTo(section$(page, S).locator('header'));
  await section$(page, S).locator(`[data-key="${dragKey}"]`).waitFor({ timeout: 10000 }).catch(() => {});
  check(await section$(page, S).locator(`[data-key="${dragKey}"]`).count() === 1, `a drag moves ${dragKey} into the sprint on a desktop`);

  // Start: the new sprint (none is active), then Sprint 3 is refused while it is
  await section$(page, S).locator('[data-start]').click();
  dlg = top(page);
  await dlg.locator('text=recorded now as what was committed').waitFor();
  await t.footBtn(dlg, 'Start').click();
  await dlg.waitFor({ state: 'detached' });
  await section$(page, S).locator('text=Active').waitFor();
  check(await section$(page, S).locator('[data-complete]').count() === 1, 'Start makes it the active sprint, with Complete');
  await section$(page, 'Sprint 3').locator('[data-start]').click();
  dlg = top(page);
  check(await dlg.locator('h2', { hasText: 'A Sprint Is Already Active' }).count() === 1, 'Start on another sprint says one is already active');
  await t.footBtn(dlg, 'Cancel').click();
  await dlg.waitFor({ state: 'detached' });

  // the board: the Sprint filter set to the active sprint, points on cards; the task's dialog and its form
  await page.goto(`${BASE}/app.html#tasks/board?project=${fleet.id}`);
  await page.locator('[data-board] article').first().waitFor();
  await page.locator('[data-sprint-line]:not(.hidden)').waitFor();
  const cards = await page.locator('[data-board] [data-columns] article').count();
  check(cards === 2 && (await page.locator('[data-sprint-line]').textContent()).startsWith(`${S}:`), 'the board opens on the active sprint, with its days left and points');
  await layout(page, 'the board with the Sprint filter', name);
  await page.locator(`[data-board] [data-columns] article[data-key="${dragKey}"] button`).first().click();
  dlg = t.dialogOf(page);
  await dlg.locator('dt', { hasText: 'Points' }).waitFor();
  await dlg.locator('[data-move-to-sprint]:not(.hidden)').waitFor();
  check(await dlg.locator('dd', { hasText: S }).count() === 1, 'the task\'s dialog shows its Sprint and Points, and Move to Sprint');
  await t.footBtn(dlg, 'Edit').click();
  // the form opens over the task's dialog: .last() would fall back to the task's once the form closes
  const form = page.locator('#overlay-root [role="dialog"]').nth(1);
  await form.locator('[data-sprint-field] [name="sprintId"]').first().waitFor({ state: 'attached' });
  await form.locator('input[name="points"]').fill('3');
  await layout(page, 'the task\'s form with Sprint and Points', name);
  await t.footBtn(form, 'Save').click();
  await form.waitFor({ state: 'detached' });
  await dlg.locator('dd', { hasText: /^3$/ }).waitFor();
  check(true, 'the form saves the points');
  await closeDialog(page);

  // the sprint's dialog: the burndown, Print
  await openBacklog(page, fleet);
  await section$(page, S).locator('[data-open-sprint]').click();
  dlg = t.dialogOf(page);
  await dlg.locator('[data-burndown] svg').waitFor();
  check(await dlg.locator('[data-sprint-stats] > div').count() === 4, 'the sprint\'s dialog: Dates, Committed, Done, Carried Over and the burndown');
  await layout(page, 'the sprint\'s dialog', name);
  await t.footBtn(dlg, 'Print').click();
  await preview(page, `Sprint Report: ${S}`, 'the sprint report');
  await closeDialog(page);

  // Complete, to the backlog
  await section$(page, S).locator('[data-complete]').click();
  dlg = top(page);
  await dlg.locator('[data-unfinished] li').first().waitFor();
  await layout(page, 'Complete', name);
  const fieldBox = dlg.locator('[data-field]').filter({ has: page.locator('[name="to"]') }).first();
  await fieldBox.locator('.custom-dropdown-search').click();
  await page.locator('.custom-dropdown-item:visible', { hasText: 'The backlog' }).first().click();
  await t.footBtn(dlg, 'Complete Sprint').click();
  await dlg.waitFor({ state: 'detached' });
  await page.locator('[data-closed] li', { hasText: S }).waitFor();
  check(await section$(page, S).count() === 0 && await page.locator('[data-backlog] section[data-sprint="Backlog"]').locator(`[data-key="${key}"]`).count() === 1,
    'Complete closes it: it joins the closed sprints and its unfinished tasks are back in the backlog');
  await page.locator('[data-closed] li', { hasText: S }).locator('[data-print]').click();
  await preview(page, `Sprint Report: ${S}`, 'a closed sprint\'s Print');

  // Edit and Delete a planned sprint
  await section$(page, 'Sprint 3').getByRole('button', { name: 'Edit Sprint 3' }).click();
  dlg = top(page);
  await dlg.locator('input[name="name"]').waitFor();
  await layout(page, 'Edit Sprint', name);
  await t.footBtn(dlg, 'Delete').click();
  await t.footBtn(top(page), 'Delete').click();
  await dlg.waitFor({ state: 'detached' });
  await section$(page, 'Sprint 3').waitFor({ state: 'detached' });
  check(true, 'Delete removes the planned sprint after a confirmation');
  void sprint3;
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();
}

async function screensLook(browser, { fleet }) {
  section('The page and the sprint\'s dialog: 1440 px dark, 390 px light and dark');
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, MEMBER);
    const { page } = s;
    await openBacklog(page, fleet);
    await layout(page, 'the backlog page', name);
    await t.shot(page, `backlog-${viewport.width}-${theme}`);
    if (s.phone && theme === 'light') {
      // a sprint for the member to move into, made by the lead through the API
      const lead = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
      await t.signIn(lead.page, LEAD);
      await lead.page.goto(`${BASE}/app.html#dashboard`);
      const made = await t.api(lead.page, 'POST', '/api/sprints', { projectId: fleet.id, name: `${TAG} phone`, startDate: iso(60), endDate: iso(70) });
      await lead.context.close();
      check(made.status === 201, 'the lead adds a sprint for the phone check');
      await openBacklog(page, fleet);
      const row = page.locator('[data-backlog] section[data-sprint="Backlog"] [data-sprint-task]').first();
      const key = await row.getAttribute('data-key');
      await row.locator('[data-move]').click();
      const mv = t.dialogOf(page);
      await layout(page, 'Move to Sprint', name);
      await mv.locator('[data-move-sprint] button', { hasText: `${TAG} phone` }).click();
      await mv.waitFor({ state: 'detached' });
      await section$(page, `${TAG} phone`).locator(`[data-key="${key}"]`).waitFor();
      check(true, `on a phone Move to Sprint moves ${key}`);
    }
    await page.locator('[data-closed] [data-open-sprint]').first().click();
    const dlg = t.dialogOf(page);
    await dlg.locator('[data-burndown] svg').waitFor();
    await layout(page, 'the sprint\'s dialog', name);
    await t.shot(page, `sprint-${viewport.width}-${theme}`);
    await closeDialog(page);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }

  section('What a member sees');
  const m = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(m.page, MEMBER);
  await openBacklog(m.page, fleet);
  check(await m.page.getByRole('button', { name: 'New Sprint' }).isVisible() === false && await m.page.locator('[data-start], [data-complete]').count() === 0 && await m.page.locator('[data-backlog] [data-move]').count() >= 1,
    'no New Sprint, Start or Complete; Move to Sprint on each row');
  check(m.errors.length === 0, 'no browser errors for the member', m.errors.join(' | '));
  await m.context.close();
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
