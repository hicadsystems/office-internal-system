#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of tasks (WP8).
 *
 * Through the API: task keys (two tasks created at once get different, consecutive numbers; a deleted task's number is
 * never given again); the membership rules (a Developer off the project refused adding, editing and moving its tasks
 * but allowed to comment; a member allowed; a member refused deleting, a lead allowed; a comment edited by its author
 * only); the fields checked; subtasks one level deep (no subtask of a subtask, no task with subtasks made one, no parent
 * from another project); the list 10 a page with its filters and My Tasks; the board not paged (a column of more than 10
 * tasks shows them all); the assignment and mention e-mails (written to storage/mail/ in development; never to the
 * person who did it, never to an inactive account); the daily job tasks.due run twice on the same day sending once; the
 * Activity tab's plain words and the audit rows; the Ctrl K search by key and title; the task report as a PDF with pages
 * and the project sheet's Tasks Open.
 * On screen at 1440 px light, every action once: the board (a card dragged to another column), New Task (its dialog
 * opens), Add Subtask, a comment with a mention, the Activity tab, Edit, Delete; the list with a filter, a row opening the
 * task, Print in the preview; My Tasks; a project's Tasks tab. At 390 px the Move menu moves a card. At 1440 dark and 390
 * light and dark: each page and the task's dialog. No sideways scroll, the layout rules hold and no browser errors.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/tasks-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. It makes its own tasks
 * (titles starting "wt<n>") and leaves them: they are demo rows. It runs the daily jobs for today (UTC) with
 * scripts/cron/daily.js. It prints its time and fails over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const ADMIN = { username: 'admin', password: 'Admin123' };
const LEAD = { username: 'lead1', password: 'Lead1234' }; // leads Fleet Tracker and Greenfield Results
const MEMBER = { username: 'dev1', password: 'Dev12345' }; // a member of Fleet Tracker
const OTHER = { username: 'dev2', password: 'Dev23456' }; // not on Fleet Tracker
const TAG = `wt${String(Date.now()).slice(-5)}`;
const MAIL_DIR = process.env.MAIL_DIR ? path.resolve(ROOT, process.env.MAIL_DIR) : path.join(ROOT, 'storage', 'mail');

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  dateStrings: true,
});

const utcToday = () => new Date().toISOString().slice(0, 10);

/** GET from the page: status, type, the headers that matter, and the bytes. */
async function fetchRaw(page, url, credentials = 'same-origin') {
  const r = await page.evaluate(async ({ u, credentials }) => {
    const res = await fetch(u, { credentials });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get('content-type') || '', nosniff: res.headers.get('x-content-type-options') || '', disposition: res.headers.get('content-disposition') || '', b64: btoa(bin) };
  }, { u: url, credentials });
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
const mailFiles = () => (fs.existsSync(MAIL_DIR) ? fs.readdirSync(MAIL_DIR).filter((f) => f.endsWith('.eml')) : []);
/** The messages written since `before`: { to, subject, text } each. */
function newMails(before) {
  return mailFiles().filter((f) => !before.includes(f)).map((f) => {
    const raw = fs.readFileSync(path.join(MAIL_DIR, f), 'utf8');
    const head = raw.split(/\r?\n\r?\n/)[0].replace(/\r?\n\s+/g, ' ');
    return { to: (/^To: (.*)$/m.exec(head) || [])[1] || '', subject: (/^Subject: (.*)$/m.exec(head) || [])[1] || '', raw };
  });
}
const settle = () => new Promise((r) => { setTimeout(r, 300); });

// ---------------------------------------------------------------------------------------------------- the API
async function apiChecks(pages, db) {
  const { admin, lead, member, other } = pages;
  const lookups = (await t.api(admin, 'GET', '/api/lookups')).body.data;
  const st = (code) => lookups.taskStatuses.find((x) => x.code === code);
  const ty = (code) => lookups.taskTypes.find((x) => x.code === code);
  const pr = (code) => lookups.taskPriorities.find((x) => x.code === code);
  const meta = (await t.api(member, 'GET', '/api/tasks/meta')).body.data;
  const fleet = meta.projects.find((p) => p.taskPrefix === 'FLT');
  const gfr = meta.projects.find((p) => p.taskPrefix === 'GFR');
  const pay = meta.projects.find((p) => p.taskPrefix === 'PAY');
  const users = Object.fromEntries((await db.query('SELECT id, username FROM users'))[0].map((u) => [u.username, Number(u.id)]));
  check(fleet && fleet.canAdd && gfr && !gfr.canAdd && meta.statuses.length >= 5 && meta.people.length >= 3,
    'the meta: a member may add to Fleet Tracker, not to Greenfield Results; the statuses and the people');
  const findTask = async (key) => (await t.api(admin, 'GET', `/api/tasks?q=${encodeURIComponent(key)}`)).body.data.find((x) => x.key === key);
  const flt3 = await findTask('FLT-3');
  const flt5 = await findTask('FLT-5');
  const base = { typeId: ty('FEATURE').id, statusId: st('TODO').id, priorityId: pr('NORMAL').id };

  section('Task keys');
  const [{ counter }] = (await db.query('SELECT task_counter AS counter FROM projects WHERE id = ?', [fleet.id]))[0];
  const [a, b] = await Promise.all([
    t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, title: `${TAG} at once A` }),
    t.api(lead, 'POST', '/api/tasks', { ...base, projectId: fleet.id, title: `${TAG} at once B` }),
  ]);
  const nums = [a, b].map((r) => r.body && r.body.data && r.body.data.number).sort((x, y) => x - y);
  check(a.status === 201 && b.status === 201 && nums[0] === Number(counter) + 1 && nums[1] === Number(counter) + 2,
    `two tasks created at once get different numbers (FLT-${nums[0]} and FLT-${nums[1]})`, `${a.status} ${b.status} ${nums}`);
  check(a.body.data.key === `FLT-${a.body.data.number}` && a.body.data.reporter.id === users.dev1 && a.body.data.status.category === 'todo',
    'the key is the prefix and the number; the reporter is the person signed in');
  const bad = await t.api(member, 'POST', '/api/tasks', { projectId: fleet.id, typeId: 99999, title: '', dueDate: '2026-02-30' });
  check(bad.status === 422 && bad.body.error.fields.title && bad.body.error.fields.typeId && bad.body.error.fields.dueDate, 'the title, type and due date are checked (422)');
  const stub = (await db.query("SELECT p.id FROM projects p JOIN ref_project_status s ON s.id = p.status_id WHERE s.category = 'legacy' LIMIT 1"))[0][0];
  if (stub) check((await t.api(admin, 'POST', '/api/tasks', { ...base, projectId: stub.id, title: `${TAG} stub` })).status === 409, 'a Legacy stub takes no task (409)');

  section('The membership rules');
  const byOther = await t.api(other, 'POST', '/api/tasks', { ...base, projectId: fleet.id, title: `${TAG} not mine` });
  check(byOther.status === 403 && byOther.body.error.code === 'NOT_A_MEMBER', 'a Developer off the project may not add a task to it (403 NOT_A_MEMBER)');
  const taskA = a.body.data;
  check((await t.api(other, 'PUT', `/api/tasks/${taskA.id}`, { ...base, title: 'nope' })).status === 403, 'nor edit one of its tasks (403)');
  check((await t.api(other, 'POST', `/api/tasks/${taskA.id}/move`, { statusId: st('DONE').id })).status === 403, 'nor move one (403)');
  const otherSees = await t.api(other, 'GET', `/api/tasks/${taskA.id}`);
  check(otherSees.status === 200 && otherSees.body.data.me.canEdit === false && otherSees.body.data.me.canDelete === false, 'but sees it, and is told it may not change it');
  const edited = await t.api(member, 'PUT', `/api/tasks/${taskA.id}`, { ...base, title: `${TAG} at once A, edited`, description: 'Edited by the walkthrough.', priorityId: pr('HIGH').id, assigneeId: users.dev1, dueDate: '2027-01-15' });
  check(edited.status === 200 && edited.body.data.priority.code === 'HIGH' && edited.body.data.dueDate === '2027-01-15' && edited.body.data.assignee.id === users.dev1,
    'a member edits a task of the project');
  const moved = await t.api(member, 'POST', `/api/tasks/${taskA.id}/move`, { statusId: st('IN_PROGRESS').id });
  check(moved.status === 200 && moved.body.data.status.code === 'IN_PROGRESS', 'and moves it');

  section('Subtasks, one level deep');
  const sub = await t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, parentId: flt3.id, title: `${TAG} a subtask` });
  check(sub.status === 201 && sub.body.data.parent.key === 'FLT-3', 'a subtask of FLT-3 is added');
  const subsub = await t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, parentId: sub.body.data.id, title: `${TAG} too deep` });
  check(subsub.status === 422 && /one level/.test(subsub.body.error.fields.parentId), 'a subtask of a subtask is refused (422)');
  const parentMade = await t.api(member, 'PUT', `/api/tasks/${flt3.id}`, { ...base, title: flt3.title, typeId: flt3.type.id, statusId: flt3.status.id, priorityId: flt3.priority.id, parentId: taskA.id });
  check(parentMade.status === 422 && parentMade.body.error.fields.parentId, 'a task with subtasks cannot become a subtask (422)');
  const gfr1 = (await t.api(admin, 'GET', `/api/tasks?projectId=${gfr.id}`)).body.data[0];
  const across = await t.api(admin, 'POST', '/api/tasks', { ...base, projectId: fleet.id, parentId: gfr1.id, title: `${TAG} across` });
  check(across.status === 422 && across.body.error.fields.parentId, 'a parent from another project is refused (422)');
  const flt3Now = (await t.api(member, 'GET', `/api/tasks/${flt3.id}`)).body.data;
  check(flt3Now.subtasks.length === 3 && flt3Now.subtasks.some((x) => x.title === `${TAG} a subtask`), 'the task lists its subtasks');

  section('Deleting');
  const doomed = await t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, title: `${TAG} to delete` });
  const doomedSub = await t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, parentId: doomed.body.data.id, title: `${TAG} goes with it` });
  const byMember = await t.api(member, 'DELETE', `/api/tasks/${doomed.body.data.id}`);
  check(byMember.status === 403 && byMember.body.error.code === 'NOT_A_LEAD', 'a member may not delete a task (403 NOT_A_LEAD)');
  const byLead = await t.api(lead, 'DELETE', `/api/tasks/${doomed.body.data.id}`);
  check(byLead.status === 200 && (await t.api(lead, 'GET', `/api/tasks/${doomed.body.data.id}`)).status === 404 && (await t.api(lead, 'GET', `/api/tasks/${doomedSub.body.data.id}`)).status === 404,
    'the lead deletes it: it and its subtask are gone (404)');
  const after = await t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, title: `${TAG} after the delete` });
  check(after.body.data.number === doomedSub.body.data.number + 1, `a deleted task's number is never given again (next: ${after.body.data.key})`);
  const [[kept]] = await db.query('SELECT COUNT(*) AS n FROM tasks WHERE id IN (?, ?) AND deleted_at IS NOT NULL', [doomed.body.data.id, doomedSub.body.data.id]);
  check(Number(kept.n) === 2, 'the rows stay, marked deleted (soft delete)');

  section('The list, My Tasks and the board');
  const list = await t.api(member, 'GET', '/api/tasks');
  check(list.status === 200 && list.body.meta.pageSize === 10 && list.body.data.length === 10 && list.body.meta.total > 10, `the list is 10 a page (${list.body.meta.total} tasks)`);
  const filtered = await t.api(member, 'GET', `/api/tasks?projectId=${fleet.id}&priorityId=${pr('URGENT').id}`);
  check(filtered.body.data.some((x) => x.key === 'FLT-5') && filtered.body.data.every((x) => x.priority.code === 'URGENT' && x.project.id === fleet.id), 'its filters (project, priority)');
  const open = await t.api(member, 'GET', `/api/tasks?projectId=${fleet.id}&status=open`);
  check(open.body.data.every((x) => x.status.category !== 'done'), 'status=open leaves out the done category');
  const mine = await t.api(member, 'GET', '/api/tasks?mine=1');
  check(mine.body.data.length > 0 && mine.body.data.every((x) => x.assignee && x.assignee.id === users.dev1 && x.status.category !== 'done') && mine.body.data[0].key === 'FLT-5',
    'My Tasks: assigned to the person and not done, soonest first (FLT-5, overdue, first)');
  for (let i = 1; i <= 11; i += 1) {
    const r = await t.api(lead, 'POST', '/api/tasks', { ...base, projectId: gfr.id, title: `${TAG} board ${i}` });
    if (r.status !== 201) { check(false, 'the lead adds tasks to Greenfield Results', String(r.status)); break; }
  }
  const board = await t.api(lead, 'GET', `/api/tasks/board?projectId=${gfr.id}`);
  const todoCol = board.body.data.columns.find((c) => c.code === 'TODO');
  check(board.status === 200 && !board.body.meta && todoCol.count >= 12 && board.body.data.tasks.filter((x) => x.status.code === 'TODO').length === todoCol.count,
    `the board is not paged: To Do shows all its ${todoCol.count} tasks`);
  check(board.body.data.columns.map((c) => c.category).join(',') === 'todo,todo,in_progress,in_progress,done', 'its columns are the statuses, grouped by category in order');
  const fleetBoard = (await t.api(member, 'GET', `/api/tasks/board?projectId=${fleet.id}`)).body.data;
  check(fleetBoard.tasks.every((x) => !x.parent) && fleetBoard.tasks.find((x) => x.key === 'FLT-3').subtaskCount === 3, 'the board shows tasks, not subtasks; a card counts its subtasks');
  check((await t.api(member, 'GET', '/api/tasks/board')).status === 422, 'the board needs a project (422)');

  section('Comments and mentions');
  let before = mailFiles();
  const c1 = await t.api(other, 'POST', `/api/tasks/${taskA.id}/comments`, { body: `@lead1 and @dev1, can you look? Not @inactive1 or @dev2 (me). ${TAG}` });
  await settle();
  let mails = newMails(before);
  check(c1.status === 201 && c1.body.data.author.id === users.dev2, 'a Developer off the project comments on a task they can see');
  check(mails.length === 2 && mails.some((m) => m.to.includes('lead1@') && m.subject === `Demo Developer Two mentioned you on ${taskA.key}`) && mails.some((m) => m.to.includes('dev1@')),
    'each person mentioned gets an e-mail; not the author, not an inactive account', mails.map((m) => `${m.to}: ${m.subject}`).join(' | '));
  check(mails.every((m) => m.raw.includes('can you look?')), 'the e-mail quotes the comment');
  const notAuthor = await t.api(member, 'PUT', `/api/tasks/${taskA.id}/comments/${c1.body.data.id}`, { body: 'changed' });
  check(notAuthor.status === 403 && notAuthor.body.error.code === 'NOT_THE_AUTHOR', 'only its author edits a comment (403 NOT_THE_AUTHOR)');
  before = mailFiles();
  const c1e = await t.api(other, 'PUT', `/api/tasks/${taskA.id}/comments/${c1.body.data.id}`, { body: `@lead1 and @dev1, can you look? Also @admin. ${TAG}` });
  await settle();
  mails = newMails(before);
  check(c1e.status === 200 && c1e.body.data.editedAt && mails.length === 1 && mails[0].to.includes('admin'), 'the author edits it; only the newly mentioned person is e-mailed');
  const thread = await t.api(member, 'GET', `/api/tasks/${taskA.id}/comments?page=last`);
  check(thread.status === 200 && thread.body.meta.pageSize === 10 && thread.body.data.some((x) => x.id === c1.body.data.id && x.canEdit === false), 'the comments, 10 a page');
  check((await t.api(member, 'POST', `/api/tasks/${taskA.id}/comments`, { body: '  ' })).status === 422, 'an empty comment is refused (422)');

  section('The assignment e-mail');
  before = mailFiles();
  const assigned = await t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, title: `${TAG} for the lead`, assigneeId: users.lead1, dueDate: '2027-02-01' });
  await settle();
  mails = newMails(before);
  check(assigned.status === 201 && mails.length === 1 && mails[0].to.includes('lead1@') && mails[0].subject === `${assigned.body.data.key} assigned to you: ${TAG} for the lead`,
    'a person assigned a task gets an e-mail, after the save', mails.map((m) => m.subject).join(' | '));
  before = mailFiles();
  await t.api(member, 'POST', '/api/tasks', { ...base, projectId: fleet.id, title: `${TAG} for myself`, assigneeId: users.dev1 });
  await t.api(member, 'PUT', `/api/tasks/${assigned.body.data.id}`, { ...base, title: `${TAG} for the lead`, assigneeId: users.lead1, priorityId: pr('LOW').id });
  await settle();
  check(newMails(before).length === 0, 'none when a person assigns themselves, or when the assignee does not change');

  section('The daily job tasks.due');
  const today = utcToday();
  before = mailFiles();
  const run1 = runDaily(today);
  const due1 = newMails(before).filter((m) => /^Your tasks:/.test(m.subject));
  check(/tasks\.due/.test(run1) && due1.some((m) => m.to.includes('dev1@') && /overdue/.test(m.subject) && m.raw.includes('FLT-5')) && due1.some((m) => m.to.includes('lead1@') && /due tomorrow/.test(m.subject) && m.raw.includes('FLT-4')),
    'it e-mails each person their overdue tasks and those due tomorrow', run1.trim().split('\n').filter((l) => l.includes('tasks.due')).join(' | '));
  check(due1.every((m) => !m.to.includes('dev2@')), 'nothing to a person with none');
  before = mailFiles();
  const run2 = runDaily(today);
  check(/tasks\.due: already run today/.test(run2) && newMails(before).filter((m) => /^Your tasks:/.test(m.subject)).length === 0, 'run twice on the same day, it sends once', run2.trim().split('\n').filter((l) => l.includes('tasks.due')).join(' | '));

  section('The Activity tab and the audit trail');
  const acts = (await t.api(member, 'GET', `/api/tasks/${taskA.id}/activity`)).body;
  const words = acts.data.map((x) => x.text);
  check(acts.meta.pageSize === 10 && words.includes(`created ${taskA.key}`) && words.includes('moved it from To Do to In Progress') && words.includes('commented') && words.includes('edited a comment')
    && words.some((x) => x.includes('set the due date to 15/01/2027')), 'the Activity tab in plain words', words.join(' | '));
  check(acts.data.every((x) => x.performedBy === null || typeof x.performedBy.fullName === 'string'), 'each with its person (for the shared avatar)');
  const [[rows]] = await db.query("SELECT COUNT(*) AS n FROM audit_trail WHERE table_name IN ('tasks', 'task_comments')");
  check(Number(rows.n) >= 25, `the writes are audited (${rows.n} rows)`);
  const [[delRow]] = await db.query("SELECT changes FROM audit_trail WHERE table_name = 'tasks' AND action = 'DELETE' AND record_id = ?", [String(doomed.body.data.id)]);
  check(delRow && JSON.stringify(delRow.changes || '').includes(`${TAG} to delete`), 'the trail keeps what a deleted task was');

  section('Search (Ctrl K)');
  const s1 = (await t.api(other, 'GET', '/api/search?q=FLT-5')).body.data.results.filter((r) => r.kind === 'task');
  check(s1.length >= 1 && s1[0].key === 'FLT-5' && s1[0].project.taskPrefix === 'FLT', 'a task is found by its key (FLT-5 first)');
  const s2 = (await t.api(member, 'GET', `/api/search?q=${encodeURIComponent('receipts over')}`)).body.data.results.filter((r) => r.kind === 'task');
  check(s2.some((r) => r.key === 'FLT-5'), 'and by its title');
  const s3 = (await t.api(member, 'GET', `/api/search?q=${encodeURIComponent(`${TAG} to delete`)}`)).body.data.results.filter((r) => r.kind === 'task');
  check(s3.length === 0, 'a deleted task is never found');

  section('The printouts');
  const rep = await isPdf(member, `/api/tasks/print?projectId=${fleet.id}`, 'the task report');
  check(rep.pages >= 1 && rep.text.includes('Task Report') && rep.text.includes('FLT-5') && rep.text.includes('Fleet Tracker (FLT)') && rep.text.includes('Not Done') && !rep.text.includes('FLT-1 '),
    `it holds the open tasks of the filters, grouped by project (${rep.pages} page)`);
  check(rep.text.includes('Generated by: Demo Developer One'), 'the footer names who printed it');
  const done = await isPdf(member, `/api/tasks/print?statusId=${st('DONE').id}`, 'the task report of done tasks');
  check(done.text.includes('FLT-1') && !done.text.includes('FLT-5'), 'a status on screen decides what it holds');
  check((await fetchRaw(member, '/api/tasks/print', 'omit')).status === 401, 'a printout needs a session (401)');
  const sheet = await isPdf(member, `/api/projects/${fleet.id}/print`, 'the project sheet');
  const [[openN]] = await db.query("SELECT COUNT(*) AS n FROM tasks t JOIN ref_task_status s ON s.id = t.status_id WHERE t.project_id = ? AND t.deleted_at IS NULL AND s.category <> 'done'", [fleet.id]);
  check(sheet.text.includes(`Tasks Open ${openN.n}`), `the project sheet's Tasks Open (${openN.n})`);
  return { fleet, gfr, pay, taskA, flt5 };
}

// ---------------------------------------------------------------------------------------------------- the screens
/** Picks an option in one of the form's dropdowns (choices.js) by its label. */
async function choose(scope, name, label) {
  const fieldBox = scope.locator('[data-field]').filter({ has: scope.page().locator(`[name="${name}"]`) }).first();
  await fieldBox.locator('.custom-dropdown-search').click();
  await fieldBox.locator('.custom-dropdown-search').fill(label);
  await scope.page().locator('.custom-dropdown-item:visible', { hasText: label }).first().click();
}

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
// the dialog opened over the task's dialog (it detaches when it closes; .last() would fall back to the task's)
const second = (page) => page.locator('#overlay-root [role="dialog"]').nth(1);

async function screensActions(browser, { fleet }) {
  section('On screen at 1440 px, light: every action once');
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, ADMIN);
  const { page } = s;
  const name = '1440 px, light';

  // the board: columns by category, a card dragged to another column
  await page.goto(`${BASE}/app.html#tasks/board?project=${fleet.id}`);
  await page.locator('[data-column="TODO"] [data-key="FLT-5"]').waitFor();
  // WP9: the board opens on the project's active sprint; the drag below moves FLT-6, which is in a planned sprint, so
  // the Sprint filter is set to Every Task first
  await page.evaluate(() => {
    const sel = document.querySelector('[data-sprint-filter] select[name="sprintId"]');
    sel.value = '';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('[data-key="FLT-6"]').waitFor();
  check(await page.locator('[data-columns] > section').count() === 5 && await page.locator('[data-columns] header p', { hasText: 'In Progress' }).count() === 1, 'the board: five columns under their categories');
  check(await page.locator('[data-key="FLT-5"]').locator('text=/Overdue/').count() === 1 && await page.locator('[data-key="FLT-5"] img, [data-key="FLT-5"] [class*="rounded-full"]').count() >= 1,
    'a card shows the overdue due date and the assignee');
  await layout(page, 'the board', name);
  await t.shot(page, 'board-1440-light');
  // a gradual drag, as a hand does it (a one-step drag does not start an HTML drag reliably)
  const from = await page.locator('[data-key="FLT-6"]').boundingBox();
  const to = await page.locator('[data-column="IN_PROGRESS"]').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 10 });
  await page.mouse.up();
  await page.locator('[data-column="IN_PROGRESS"] [data-key="FLT-6"]').waitFor();
  check(true, 'a card dragged to In Progress moves there');

  // New Task: its dialog opens
  await page.getByRole('button', { name: 'New Task' }).click();
  let dlg = t.dialogOf(page);
  await dlg.locator('input[name="title"]').waitFor();
  check(await dlg.locator('text=/The key is given on save: FLT-\\d+/').count() === 1, 'New Task shows the key it will get');
  await dlg.locator('input[name="title"]').fill(`${TAG} made on screen`);
  await choose(dlg, 'assigneeId', 'Demo Developer One');
  await dlg.locator('input[name="dueDate"]').fill('20/01/2027');
  await layout(page, 'New Task', name);
  await t.footBtn(dlg, 'Add Task').click();
  dlg = top(page);
  await dlg.locator('h3', { hasText: `${TAG} made on screen` }).waitFor();
  check(/^FLT-\d+ · /.test(await dlg.locator('h2').textContent()), 'Add Task opens the new task\'s dialog, its key in the title');
  await layout(page, 'the task\'s dialog', name);

  // Add Subtask
  await dlg.getByRole('button', { name: 'Add Subtask' }).click();
  const subDlg = second(page);
  await subDlg.locator('input[name="title"]').fill(`${TAG} subtask on screen`);
  await t.footBtn(subDlg, 'Add Subtask').click();
  await subDlg.waitFor({ state: 'detached' });
  await dlg.locator('[data-subtasks] li', { hasText: `${TAG} subtask on screen` }).waitFor();
  check(true, 'Add Subtask adds it under the task');

  // a comment with a mention
  await dlg.locator('textarea[name="comment"]').fill(`@dev1 please take this one. ${TAG}`);
  await dlg.getByRole('button', { name: 'Comment' }).click();
  await dlg.locator('[data-comments] li', { hasText: 'please take this one' }).waitFor();
  check(await dlg.locator('[data-comments] li span', { hasText: '@dev1' }).count() === 1, 'a comment is added, its mention highlighted');

  // the Activity tab
  await dlg.locator('[data-tab="activity"]').click();
  await dlg.locator('[data-activity] li', { hasText: 'created' }).first().waitFor();
  check(true, 'the Activity tab lists what happened');

  // Edit
  await t.footBtn(dlg, 'Edit').click();
  const form = second(page);
  await form.locator('input[name="title"]').waitFor();
  await choose(form, 'priorityId', 'Urgent');
  await layout(page, 'Edit', name);
  await t.footBtn(form, 'Save').click();
  await form.waitFor({ state: 'detached' });
  await dlg.locator('text=Urgent').first().waitFor();
  check(true, 'Edit saves the change');

  // Delete, after a confirmation
  await t.footBtn(dlg, 'Delete').click();
  await t.footBtn(top(page), 'Delete').click();
  await dlg.waitFor({ state: 'detached' });
  // the board reloads after the dialog closes: wait for the card to go
  await page.locator('[data-board] article', { hasText: `${TAG} made on screen` }).first().waitFor({ state: 'detached' });
  check(true, 'Delete removes it from the board');

  // the list: a filter, a row opens the task, Print
  await page.goto(`${BASE}/app.html#tasks/list`);
  await page.locator('tbody tr').first().waitFor();
  // the list draws a "Loading" row first (a row of its own): count once the page's rows are there
  await page.locator('tbody tr', { hasText: 'Loading' }).waitFor({ state: 'detached' });
  check(await page.locator('tbody tr').count() === 10, 'the list shows 10 a page');
  await page.fill('input[name="q"]', 'FLT-5');
  await page.locator('tbody tr', { hasText: 'Drivers cannot upload receipts' }).waitFor();
  await layout(page, 'the list', name);
  await t.shot(page, 'list-1440-light');
  await page.locator('tbody tr', { hasText: 'Drivers cannot upload receipts' }).click();
  dlg = t.dialogOf(page);
  await dlg.locator('h2', { hasText: 'FLT-5' }).waitFor();
  await dlg.locator('[data-comments] li', { hasText: 'month-end fuel claims' }).waitFor();
  check(true, 'a row opens the task\'s dialog with its comments');
  await closeDialog(page);
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await preview(page, 'Task Report', 'the task report');

  // My Tasks and a project's Tasks tab
  await page.goto(`${BASE}/app.html#tasks/mine`);
  await page.locator('[data-mine]').waitFor();
  await page.waitForLoadState('networkidle');
  await layout(page, 'My Tasks', name);
  await page.goto(`${BASE}/app.html#projects/${fleet.id}/tasks`);
  await page.locator('text=/the next task is FLT-\\d+/').waitFor();
  await page.locator('tbody tr').first().waitFor();
  check(await page.getByRole('link', { name: 'Open the Board' }).count() === 1 && await page.getByRole('button', { name: 'New Task' }).count() === 1, 'a project\'s Tasks tab: the next key, Open the Board, New Task and its tasks');
  await layout(page, 'a project\'s Tasks tab', name);
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();
}

async function screensLook(browser, { fleet }) {
  section('Each page and the task\'s dialog: 1440 px dark, 390 px light and dark');
  for (const [viewport, theme] of [[DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, MEMBER);
    const { page } = s;

    await page.goto(`${BASE}/app.html#tasks/board?project=${fleet.id}`);
    await page.locator('[data-board] article:visible').first().waitFor();
    await layout(page, 'the board', name);
    await t.shot(page, `board-${viewport.width}-${theme}`);
    if (s.phone && theme === 'light') {
      // the Move menu on a phone: a card moved to Done
      await page.locator('[data-chip="TODO"]').click();
      const cardEl = page.locator('[data-board] article:visible', { hasText: 'Drivers cannot upload receipts' });
      await cardEl.waitFor();
      await cardEl.locator('[data-move]').click();
      const mv = t.dialogOf(page);
      await mv.locator('[data-status="TODO"]', { hasText: 'Now' }).waitFor();
      await layout(page, 'the Move menu', name);
      await mv.locator('[data-status="IN_REVIEW"]').click();
      await mv.waitFor({ state: 'detached' });
      await page.locator('[data-chip="IN_REVIEW"]').click();
      await page.locator('[data-board] article:visible', { hasText: 'Drivers cannot upload receipts' }).waitFor();
      check(true, 'on a phone the Move menu moves a card (FLT-5 to In Review)');
    }
    await page.locator('[data-board] article:visible').first().locator('button').first().click();
    const dlg = t.dialogOf(page);
    await dlg.locator('[data-comments]').waitFor();
    await layout(page, 'the task\'s dialog', name);
    await t.shot(page, `task-${viewport.width}-${theme}`);
    await closeDialog(page);

    await page.goto(`${BASE}/app.html#tasks/list`);
    await page.locator(s.phone ? '[data-board], .space-y-2 button:visible' : 'tbody tr').first().waitFor();
    await page.waitForLoadState('networkidle');
    await layout(page, 'the list', name);
    await t.shot(page, `list-${viewport.width}-${theme}`);
    await page.getByRole('button', { name: 'New Task' }).first().click();
    await t.dialogOf(page).locator('input[name="title"]').waitFor();
    await layout(page, 'New Task', name);
    await closeDialog(page);

    await page.goto(`${BASE}/app.html#tasks/mine`);
    await page.locator('[data-mine] article:visible').first().waitFor();
    check(await page.locator('[data-group="Overdue"]').count() === 1, `My Tasks groups the member's tasks (Overdue first) at ${name}`);
    await layout(page, 'My Tasks', name);
    await t.shot(page, `mine-${viewport.width}-${theme}`);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }

  section('What a Developer off the project sees');
  const o = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(o.page, OTHER);
  await o.page.goto(`${BASE}/app.html#tasks/board?project=${fleet.id}`);
  await o.page.locator('[data-board] article').first().waitFor();
  check(await o.page.locator('[data-board] [data-move]').count() === 0 && await o.page.locator('[data-board] article[draggable="true"]').count() === 0, 'the board, with no Move and no dragging');
  await o.page.locator('[data-board] article', { hasText: 'Drivers cannot upload receipts' }).locator('button').first().click();
  const dlg = t.dialogOf(o.page);
  await dlg.locator('[data-comments]').waitFor();
  check(await t.footBtn(dlg, 'Edit').count() === 0 && await t.footBtn(dlg, 'Delete').count() === 0 && await dlg.locator('textarea[name="comment"]').count() === 1 && await dlg.locator('[data-status-picker]').count() === 0,
    'the task\'s dialog without Edit, Delete or the status picker, but with Comment');
  check(o.errors.length === 0, 'no browser errors for the Developer', o.errors.join(' | '));
  await o.context.close();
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
