'use strict';

/*
 * Time tracking (WP10): the rules. Privileges open the screens (time.mine, time.team); the records are decided here,
 * never only by hiding a button (CONVENTIONS.md, Access):
 *
 *   - a person logs time on the projects they are a lead or member of; administrators on any (403 NOT_A_MEMBER);
 *   - the task, when there is one, belongs to the entry's project and is not deleted (422 on taskId);
 *   - an entry is from 1 to 1,440 minutes, and a person's day holds 1,440 in all: every save locks the person's row
 *     first, so two saves at once never pass the limit (422 on minutes); time is whole minutes, never decimal hours;
 *   - no future dates: "today" is the company's (system.time_zone) (422 on date);
 *   - the author edits and deletes their own entries, administrators anyone's (403 NOT_THE_AUTHOR);
 *   - an entry for a day more than `time.edit_days` days ago (a setting, 31) is added, changed or deleted only by an
 *     administrator (403 EDIT_WINDOW);
 *   - an entry with an invoice_id (set by billing, WP11) is never changed or deleted, by anyone (409 ENTRY_INVOICED);
 *   - one timer a person (409 TIMER_RUNNING): Start keeps only when it started (the database's clock, UTC); nothing runs
 *     on the server. Stop deletes it and answers the start date (the company's day) and the minutes elapsed, rounded up
 *     to the next whole minute, for Log Time to fill in: nothing is logged until the person saves.
 *
 * Team Time: an administrator sees everyone's entries, a lead those on the projects they lead, anyone else none.
 * Every write runs in one transaction with its audit row: time_entries '<id>' and time_timers '<id>'.
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const settings = require('../../shared/settings');
const printouts = require('../../shared/printouts');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { AppError, validationError, notFound, conflict, forbidden } = require('../../shared/errors');
const projects = require('../projects/projects.service');
const repo = require('./time.repo');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MINUTES = 1440;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// ---------------------------------------------------------------------------------------------------- helpers

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 && String(n) === String(v).trim() ? n : null;
};
const num = (v) => Number(v) || 0;
const iso = (v) => (v instanceof Date ? v.toISOString() : v || null);
const dmy = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');
/** Whole minutes as h:mm (the way time shows everywhere, D4). */
const hm = (minutes) => { const m = Math.max(0, Math.round(num(minutes))); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const keyOf = (prefix, number) => (prefix && number ? `${prefix}-${number}` : null);

function realDate(s) {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
/** The Monday of the week a day falls in (the week starts on Monday, D4). */
const mondayOf = (day) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
const dayName = (day) => DAY_NAMES[new Date(`${day}T00:00:00Z`).getUTCDay()];

/** Today in the company's time zone (system.time_zone), YYYY-MM-DD. */
const today = () => printouts.todayIso();

/** The day a moment fell on in the company's time zone, YYYY-MM-DD. */
async function dayOf(when) {
  const zone = (await settings.get('system.time_zone')) || 'UTC';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(when)).slice(0, 10);
  } catch (_) {
    return new Date(when).toISOString().slice(0, 10);
  }
}

const editDays = () => settings.number('time.edit_days');

/** Is a day outside the edit window (more than `days` days before today)? */
const pastWindow = (day, todayIso, days) => daysBetween(day, todayIso) > days;

const windowError = (days) => new AppError(403, 'EDIT_WINDOW',
  `Time more than ${days} days old is added or changed only by an administrator.`,
  { date: `More than ${days} days ago: only an administrator adds or changes this time.` });
const invoicedError = () => conflict('This entry is on an invoice: it can no longer change.', 'ENTRY_INVOICED');

async function requireMember(userId, projectId, ctx, conn) {
  if (ctx.fullAccess) return;
  const role = await projects.roleOf(userId, projectId, conn);
  if (!role) throw forbidden('You log time only on the projects you are a member of.', 'NOT_A_MEMBER');
}

// ---------------------------------------------------------------------------------------------------- DTOs

const taskOf = (r) => (r.task_id ? { id: Number(r.task_id), key: keyOf(r.project_task_prefix, r.task_number), title: r.task_title || '' } : null);

/** An entry as the screens show it; `canEdit` is decided for the person asking (the server decides again on save). */
function entryDto(r, ctx, rules) {
  const invoiced = !!r.invoice_id;
  const own = Number(r.user_id) === Number(ctx.userId);
  const closed = rules ? pastWindow(r.work_date, rules.today, rules.editDays) : false;
  return {
    id: Number(r.id),
    date: r.work_date,
    minutes: num(r.minutes),
    note: r.note || null,
    billable: !!r.billable,
    invoiced,
    person: personDto(r, { prefix: 'person_' }),
    project: projectDto(r, { prefix: 'project_' }),
    task: taskOf(r),
    canEdit: !invoiced && (ctx.fullAccess || (own && !closed)),
  };
}

function timerDto(r, now) {
  if (!r) return null;
  return {
    id: Number(r.id),
    project: projectDto(r, { prefix: 'project_' }),
    task: taskOf(r),
    note: r.note || null,
    startedAt: iso(r.started_at),
    // the server's clock now: the page counts from started_at with this offset, so a wrong clock on the device does not
    // show a wrong time
    now: iso(now),
  };
}

const auditOf = (r) => ({
  person: r.person_full_name || r.person_username,
  project: r.project_name,
  task: keyOf(r.project_task_prefix, r.task_number),
  work_date: r.work_date,
  minutes: num(r.minutes),
  time: hm(r.minutes),
  billable: r.billable ? 'Yes' : 'No',
  note: r.note || null,
});

// ---------------------------------------------------------------------------------------------------- reading

/** What Log Time and the timer need: the projects the person may log on, the edit window, today. */
async function meta(ctx) {
  return {
    projects: (await repo.projectChoices(ctx.fullAccess ? null : ctx.userId)).map((r) => projectDto(r)),
    editDays: await editDays(),
    today: await today(),
    fullAccess: !!ctx.fullAccess,
  };
}

/** A project's tasks for the Task dropdown (open ones first): only for a project the person may log on. */
async function projectTasks(query, ctx) {
  const projectId = idOf(query.projectId);
  if (!projectId) return [];
  if (!ctx.fullAccess && !(await projects.roleOf(ctx.userId, projectId))) return [];
  return (await repo.projectTasks(projectId)).map((r) => ({ id: Number(r.id), key: keyOf(r.task_prefix, r.number), title: r.title, done: r.category === 'done' }));
}

/** My Time: the week (Monday to Sunday) holding `week` (today's by default), its entries, each day's total, the timer. */
async function mine(query, ctx) {
  const day = await today();
  const asked = String(query.week || '').trim();
  const from = mondayOf(asked && realDate(asked) ? asked : day);
  const to = addDays(from, 6);
  const rules = { today: day, editDays: await editDays() };
  const rows = await repo.allEntries({ userId: ctx.userId, from, to });
  const entries = rows.map((r) => entryDto(r, ctx, rules));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(from, i);
    return { date: d, minutes: entries.filter((e) => e.date === d).reduce((a, e) => a + e.minutes, 0) };
  });
  const minutes = entries.reduce((a, e) => a + e.minutes, 0);
  const billable = entries.filter((e) => e.billable).reduce((a, e) => a + e.minutes, 0);
  return {
    from,
    to,
    today: day,
    editDays: rules.editDays,
    isThisWeek: from === mondayOf(day),
    hasNext: from < mondayOf(day),
    days,
    entries,
    totals: { minutes, billable, notBillable: minutes - billable },
    timer: await timer(ctx),
  };
}

/** One entry (its dialog): its author, administrators, and a lead of its project may read it. */
async function get(idRaw, ctx) {
  const id = idOf(idRaw);
  const r = id ? await repo.findEntry(id) : null;
  if (!r) throw notFound('Time entry not found.', 'ENTRY_NOT_FOUND');
  if (!ctx.fullAccess && Number(r.user_id) !== Number(ctx.userId)) {
    const role = await projects.roleOf(ctx.userId, r.project_id);
    if (role !== 'lead') throw forbidden('Only its author, the project\'s leads and administrators see this entry.', 'NOT_ALLOWED');
  }
  return entryDto(r, ctx, { today: await today(), editDays: await editDays() });
}

/** The person's running timer, or null. */
async function timer(ctx) {
  const r = await repo.findTimer(ctx.userId);
  return r ? timerDto(r, await repo.utcNow()) : null;
}

/** Team Time's scope: everyone's (administrators), the projects a person leads, or none. */
async function teamScope(ctx) {
  if (ctx.fullAccess) return { kind: 'all', projectIds: null };
  const ids = await repo.ledProjectIds(ctx.userId);
  return { kind: ids.length ? 'lead' : 'none', projectIds: ids };
}

/** Team Time's filters from the query: person, project, from, to, billable (yes | no), notes, unbilled. */
function teamFilters(query = {}) {
  const errors = {};
  const date = (name, label) => {
    const s = String(query[name] || '').trim();
    if (!s) return null;
    if (!realDate(s)) { errors[name] = `Enter a real ${label} date (dd/mm/yyyy).`; return null; }
    return s;
  };
  const f = {
    personId: idOf(query.personId),
    projectId: idOf(query.projectId),
    from: date('from', 'from'),
    to: date('to', 'to'),
    billable: query.billable === 'yes' ? true : query.billable === 'no' ? false : null,
    q: text(query.q, 100),
    unbilled: query.filter === 'unbilled',
  };
  if (f.from && f.to && f.to < f.from) errors.to = 'On or after the from date.';
  if (Object.keys(errors).length) throw validationError('Check the dates.', errors);
  return f;
}

/** Team Time's filter choices: the scope, the people and the projects in it. */
async function teamMeta(ctx) {
  const scope = await teamScope(ctx);
  const [people, list] = await Promise.all([repo.teamPeople(scope.projectIds), repo.teamProjects(scope.projectIds)]);
  return {
    scope: scope.kind,
    people: people.map((r) => personDto(r)),
    projects: list.map((r) => projectDto(r)),
    today: await today(),
  };
}

/** Every entry Team Time's filters match, in the person's scope, each with its invoice's number (the export; not paged). */
async function exportTeamList(query, ctx) {
  const scope = await teamScope(ctx);
  const { items } = await repo.listEntries({ ...teamFilters(query), projectIds: scope.projectIds });
  const numbers = await repo.invoiceNumbers([...new Set(items.map((r) => r.invoice_id).filter(Boolean))]);
  return items.map((r) => ({ ...entryDto(r, ctx, null), invoiceNumber: numbers[r.invoice_id] || null }));
}

/** Billable time on no invoice, everyone's: { entries, minutes } (the dashboard, WP12). */
const unbilledTotals = () => repo.sumEntries({ unbilled: true });

/**
 * Team Time: one page of entries (10), and over every entry the filters match the totals by person and by project
 * (billable and in all). An administrator also gets the billable time not yet on an invoice (D5's note).
 */
async function team(query, ctx) {
  const scope = await teamScope(ctx);
  const f = { ...teamFilters(query), projectIds: scope.projectIds };
  const p = pageOf(query);
  const rules = { today: await today(), editDays: await editDays() };
  const [{ items, total }, byPerson, byProject, sums] = await Promise.all([
    repo.listEntries(f, p),
    repo.totalsByPerson(f),
    repo.totalsByProject(f),
    repo.sumEntries(f),
  ]);
  return {
    items: items.map((r) => entryDto(r, ctx, rules)),
    total,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
    summary: {
      scope: scope.kind,
      minutes: sums.minutes,
      billable: sums.billable,
      byPerson: byPerson.map((r) => ({ person: personDto(r, { prefix: 'person_' }), minutes: num(r.minutes), billable: num(r.billable) })),
      byProject: byProject.map((r) => ({ project: projectDto(r, { prefix: 'project_' }), minutes: num(r.minutes), billable: num(r.billable) })),
      unbilled: ctx.fullAccess ? await repo.sumEntries({ unbilled: true }) : null,
    },
  };
}

/** A task's Time tab: the people who logged time on it (10 a page), each with their days, and the task's total. */
async function taskTime(taskIdRaw, query, ctx) {
  const taskId = idOf(taskIdRaw);
  const t = taskId ? await repo.taskRow(taskId) : null;
  if (!t) throw notFound('Task not found.', 'TASK_NOT_FOUND');
  const p = pageOf(query);
  const [{ items, total }, sums] = await Promise.all([repo.taskPeople(taskId, p), repo.sumEntries({ taskId })]);
  const entries = await repo.taskEntriesOf(taskId, items.map((r) => Number(r.person_id)));
  const canLog = ctx.fullAccess || !!(await projects.roleOf(ctx.userId, t.project_id));
  return {
    items: items.map((r) => ({
      person: personDto(r, { prefix: 'person_' }),
      minutes: num(r.minutes),
      entries: entries.filter((e) => Number(e.user_id) === Number(r.person_id)).map((e) => ({ id: Number(e.id), date: e.work_date, minutes: num(e.minutes), billable: !!e.billable, invoiced: !!e.invoice_id })),
    })),
    total,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
    summary: { minutes: sums.minutes, task: { id: Number(t.id), key: keyOf(t.task_prefix, t.number), projectId: Number(t.project_id) }, canLog },
  };
}

/** The minutes logged on some tasks between two days (the sprint report's Time Logged and each task's Time). */
async function minutesOnTasks(taskIds, from, to) {
  return repo.minutesByTask(taskIds.map(Number).filter(Boolean), { from, to });
}

// ---------------------------------------------------------------------------------------------------- writing

/** The project, task and note of an entry or a timer, checked: the task is the project's own. */
async function parseWork(body, errors, conn) {
  const projectId = idOf(body.projectId);
  const project = projectId ? await repo.projectRow(projectId, conn) : null;
  if (!project) errors.projectId = 'Choose a project from the list.';
  let taskId = null;
  if (body.taskId !== undefined && body.taskId !== null && String(body.taskId).trim() !== '') {
    taskId = idOf(body.taskId);
    const t = taskId ? await repo.taskRow(taskId, conn) : null;
    if (!t || (project && Number(t.project_id) !== Number(project.id))) { errors.taskId = 'Choose a task of this project.'; taskId = null; }
  }
  const note = text(body.note, 500);
  return { projectId: project ? Number(project.id) : null, taskId, note };
}

/** Log Time's fields, checked: the date (no future dates), the minutes (1 to 1,440), project, task, note, billable. */
async function parseEntry(body, day, conn) {
  const errors = {};
  const work = await parseWork(body, errors, conn);
  const date = String(body.date ?? '').trim();
  if (!date) errors.date = 'Enter the date.';
  else if (!realDate(date)) errors.date = 'Enter a real date (dd/mm/yyyy).';
  else if (date > day) errors.date = 'No future dates: log time once the work is done.';
  const raw = String(body.minutes ?? '').trim();
  const minutes = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > DAY_MINUTES) errors.minutes = 'From 1 minute to 24 hours.';
  const b = body.billable;
  const billable = b === undefined || b === null || b === '' ? true : b === true || b === 1 || b === '1' || b === 'true';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return { ...work, date, minutes, billable };
}

/** The day's limit for the entry's person: 1,440 minutes in all (under the lock on their row). */
async function checkDay(userId, f, exceptId, conn) {
  const logged = await repo.dayMinutes(userId, f.date, exceptId, conn);
  if (logged + f.minutes > DAY_MINUTES) {
    throw validationError('A day holds 24 hours at most.', { minutes: `Up to 24 hours a day in all: ${hm(logged)} is already logged on ${dmy(f.date)}.` });
  }
}

/** Log Time: an entry of the person signed in. */
async function create(body, ctx) {
  const id = await db.transaction(async (tx) => {
    const conn = tx.connection;
    await repo.lockUser(ctx.userId, conn);
    const day = await today();
    const f = await parseEntry(body || {}, day, conn);
    await requireMember(ctx.userId, f.projectId, ctx, conn);
    const days = await editDays();
    if (!ctx.fullAccess && pastWindow(f.date, day, days)) throw windowError(days);
    await checkDay(ctx.userId, f, null, conn);
    const newId = await repo.insertEntry({ ...f, userId: ctx.userId }, ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'time_entries', recordId: newId, after: auditOf(await repo.findEntry(newId, conn)) });
    return newId;
  });
  return get(id, ctx);
}

/**
 * The checks before an entry changes or goes: it exists, is on no invoice (nobody changes it), is the person's own
 * (or they are an administrator), and is inside the edit window (or they are an administrator). Locks the entry and its
 * person's row.
 */
async function lockForChange(id, ctx, conn) {
  const before = id ? await repo.findEntry(id, conn, { lock: true }) : null;
  if (!before) throw notFound('Time entry not found.', 'ENTRY_NOT_FOUND');
  await repo.lockUser(before.user_id, conn);
  if (before.invoice_id) throw invoicedError();
  if (!ctx.fullAccess && Number(before.user_id) !== Number(ctx.userId)) throw forbidden('Only its author or an administrator changes a time entry.', 'NOT_THE_AUTHOR');
  const day = await today();
  const days = await editDays();
  if (!ctx.fullAccess && pastWindow(before.work_date, day, days)) throw windowError(days);
  return { before, day, days };
}

/** Edit: the author within the edit window, or an administrator; never an entry on an invoice. */
async function update(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const { before, day, days } = await lockForChange(id, ctx, conn);
    const f = await parseEntry(body || {}, day, conn);
    if (Number(f.projectId) !== Number(before.project_id)) await requireMember(before.user_id, f.projectId, ctx, conn);
    if (!ctx.fullAccess && pastWindow(f.date, day, days)) throw windowError(days);
    await checkDay(before.user_id, f, id, conn);
    await repo.updateEntry(id, f, ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'time_entries', recordId: id, before: auditOf(before), after: auditOf(await repo.findEntry(id, conn)) });
  });
  return get(id, ctx);
}

/** Delete: the author within the edit window, or an administrator; never an entry on an invoice. */
async function remove(idRaw, ctx) {
  const id = idOf(idRaw);
  let out = null;
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const { before } = await lockForChange(id, ctx, conn);
    await repo.deleteEntry(id, conn);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'time_entries', recordId: id, before: auditOf(before) });
    out = { id, deleted: true, minutes: num(before.minutes), date: before.work_date };
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------- the timer

const timerAudit = (r) => ({
  project: r.project_name,
  task: keyOf(r.project_task_prefix, r.task_number),
  note: r.note || null,
  started_at: r.started_at,
});

/** Start: one timer a person, on a project they may log on (and a task of it). Only the start is kept. */
async function startTimer(body, ctx) {
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    await repo.lockUser(ctx.userId, conn);
    if (await repo.findTimer(ctx.userId, conn, { lock: true })) throw conflict('Your timer is already running: stop it first.', 'TIMER_RUNNING');
    const errors = {};
    const f = await parseWork(body || {}, errors, conn);
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
    await requireMember(ctx.userId, f.projectId, ctx, conn);
    const newId = await repo.insertTimer({ ...f, userId: ctx.userId }, ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'time_timers', recordId: newId, after: timerAudit(await repo.findTimer(ctx.userId, conn)) });
  });
  return timer(ctx);
}

/**
 * Stop: the timer goes, and Log Time gets what to fill in: the day it started (the company's), the minutes elapsed
 * rounded up to the next whole minute (at least 1), its project, task and note. Nothing is logged here.
 */
async function stopTimer(ctx) {
  let out = null;
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const r = await repo.findTimer(ctx.userId, conn, { lock: true });
    if (!r) throw conflict('Your timer is not running.', 'NO_TIMER');
    const now = await repo.utcNow(conn);
    const elapsed = new Date(now).getTime() - new Date(r.started_at).getTime();
    const minutes = Math.max(1, Math.ceil(elapsed / 60000));
    await repo.deleteTimer(r.id, conn);
    await audit.record(tx, ctx.actor, {
      action: 'DELETE', table: 'time_timers', recordId: r.id,
      before: { ...timerAudit(r), stopped_after: hm(minutes) },
    });
    out = {
      date: await dayOf(r.started_at),
      minutes,
      project: projectDto(r, { prefix: 'project_' }),
      task: taskOf(r),
      note: r.note || null,
      startedAt: iso(r.started_at),
    };
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------- the timesheet

/**
 * The timesheet's data (time.printouts.js), not paged: My Time's (the person signed in, from and to) or Team Time's
 * (its filters, in the person's scope). Counts first, so a list too long for a PDF is refused before it is read.
 */
async function sheetData(query, ctx, kind) {
  let f;
  let scope = null;
  if (kind === 'mine') {
    const day = await today();
    const errors = {};
    const from = String(query.from || '').trim() || mondayOf(day);
    const to = String(query.to || '').trim() || addDays(from, 6);
    if (!realDate(from)) errors.from = 'Enter a real from date (dd/mm/yyyy).';
    if (!realDate(to)) errors.to = 'Enter a real to date (dd/mm/yyyy).';
    if (!errors.from && !errors.to && to < from) errors.to = 'On or after the from date.';
    if (Object.keys(errors).length) throw validationError('Check the dates.', errors);
    f = { userId: ctx.userId, from, to };
  } else {
    scope = await teamScope(ctx);
    f = { ...teamFilters(query), projectIds: scope.projectIds };
  }
  printouts.checkLines(await repo.countEntries(f));
  const rows = await repo.allEntries(f);
  const personId = kind === 'mine' ? ctx.userId : f.personId;
  const person = personId ? await repo.person(personId) : null;
  const project = f.projectId ? await repo.projectRow(f.projectId) : null;
  return {
    kind,
    scope: scope ? scope.kind : 'mine',
    filters: f,
    person: person ? (person.full_name || person.username) : null,
    project: project ? project.name : null,
    entries: rows.map((r) => ({
      date: r.work_date,
      dayName: dayName(r.work_date),
      person: r.person_full_name || r.person_username,
      project: r.project_name,
      task: keyOf(r.project_task_prefix, r.task_number),
      note: r.note || '',
      billable: !!r.billable,
      minutes: num(r.minutes),
    })),
  };
}

module.exports = {
  meta,
  projectTasks,
  mine,
  get,
  timer,
  teamMeta,
  team,
  exportTeamList,
  unbilledTotals,
  taskTime,
  minutesOnTasks,
  create,
  update,
  remove,
  startTimer,
  stopTimer,
  sheetData,
  hm,
  dmy,
  mondayOf,
  addDays,
};
