'use strict';

/*
 * Sprints (WP9): the rules. Privileges open the screen (sprints.backlog); the records are decided here, never only by
 * hiding a button (CONVENTIONS.md, Access):
 *
 *   - a sprint belongs to one project and holds only that project's tasks; a subtask goes with its parent and takes no
 *     sprint;
 *   - a project has at most one active sprint: Start locks the project's row (SELECT ... FOR UPDATE) and then looks, so
 *     two Starts at once never both succeed;
 *   - the end date is on or after the start date; a name is used once in a project;
 *   - administrators and the project's leads create, edit, start, complete and delete its sprints (403 NOT_A_LEAD);
 *     its members (and leads, and administrators) move its tasks between the backlog and its planned or active sprints
 *     (403 NOT_A_MEMBER);
 *   - only a planned sprint is deleted, and its tasks go back to the backlog; a closed sprint takes no tasks and is never
 *     edited (409 SPRINT_CLOSED). A task may still leave a closed sprint (one done then and reopened later): the
 *     sprint's report reads its own record, not the task;
 *   - Start records what the sprint holds (committed) and writes the day's snapshot. Complete sends the unfinished tasks
 *     to the backlog or a planned sprint of the same project, records each (sprint_carryovers) and each done task
 *     (sprint_done_tasks) as it is then, writes the final snapshot and closes the sprint, all in one transaction;
 *   - the daily job sprints.snapshot writes each active sprint's snapshot once a day (sprints.jobs.js).
 *
 * The backlog is a project's tasks in no sprint (or left in a closed one), not done, and not subtasks.
 * "The day" is the company's (system.time_zone). Every write runs in one transaction with its audit rows: sprints '<id>';
 * a task moved between sprints is an UPDATE of tasks '<id>' with its key and its sprint (the task's Activity tab says
 * "moved it to Sprint 2").
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const settings = require('../../shared/settings');
const printouts = require('../../shared/printouts');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { validationError, notFound, conflict, forbidden } = require('../../shared/errors');
const projects = require('../projects/projects.service');
const tasks = require('../tasks/tasks.service');
const repo = require('./sprints.repo');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const BACKLOG = 'the backlog';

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
const dm = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const keyOf = (r) => `${r.task_prefix}-${r.number}`;

function isoDate(v, field, label, errors) {
  const s = String(v ?? '').trim();
  if (!s) { errors[field] = `Enter the ${label}.`; return null; }
  const d = new Date(`${s}T00:00:00Z`);
  if (!ISO_DATE.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    errors[field] = 'Enter a real date (dd/mm/yyyy).';
    return null;
  }
  return s;
}
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Today in the company's time zone (system.time_zone), YYYY-MM-DD. */
const today = () => printouts.todayIso();

/** The day a moment fell on in the company's time zone, YYYY-MM-DD. */
async function dayOf(when) {
  if (!when) return null;
  const zone = (await settings.get('system.time_zone')) || 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(when));
    return parts.slice(0, 10);
  } catch (_) {
    return new Date(when).toISOString().slice(0, 10);
  }
}

const canPlan = (ctx, role) => ctx.fullAccess || role === 'lead';

async function requirePlanner(projectId, ctx, conn) {
  const role = await projects.roleOf(ctx.userId, projectId, conn);
  if (!canPlan(ctx, role)) throw forbidden('Only administrators and the project\'s leads plan, start and complete its sprints.', 'NOT_A_LEAD');
  return role;
}

async function requireMover(projectId, ctx, conn) {
  const role = await projects.roleOf(ctx.userId, projectId, conn);
  if (!projects.canEdit(ctx, role)) throw forbidden('Only the project\'s members, its leads and administrators move its tasks between sprints.', 'NOT_A_MEMBER');
  return role;
}

// ---------------------------------------------------------------------------------------------------- DTOs

/** A sprint as the screens show it. Its numbers are live while it is planned or active; a closed one's are its record's. */
function sprintDto(r, day) {
  const status = r.status;
  return {
    id: Number(r.id),
    name: r.name,
    goal: r.goal || null,
    startDate: r.start_date,
    endDate: r.end_date,
    status,
    closedAt: iso(r.closed_at),
    project: projectDto(r, { prefix: 'project_' }),
    tasks: num(r.task_count),
    points: num(r.point_count),
    doneTasks: num(r.done_count),
    donePoints: num(r.done_points),
    committed: r.committed_tasks === null || r.committed_tasks === undefined ? null : { tasks: num(r.committed_tasks), points: num(r.committed_points) },
    // "days left" counts to the end date, as the demo does (0 on the last day and after it)
    daysLeft: status === 'active' && day ? Math.max(0, daysBetween(day, r.end_date)) : null,
  };
}

/**
 * The burndown: the sprint's working days (Monday to Friday; every day when it has none) from its start to its end (or
 * to its closing day, if later), and the points left on each day that has a snapshot by then: the latest snapshot on or
 * before the day (the days before the first take what was committed). The ideal line runs from the highest value to 0.
 */
function burndown(sprint, snaps, closedDay) {
  const lastDay = closedDay && closedDay > sprint.end_date ? closedDay : sprint.end_date;
  const all = [];
  for (let d = sprint.start_date; d <= lastDay && all.length < 400; d = addDays(d, 1)) all.push(d);
  const work = all.filter((d) => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w !== 0 && w !== 6; });
  const days = work.length ? work : all;
  if (days.length === 1) days.push(days[0]); // a line needs two points
  const committed = sprint.committed_points === null || sprint.committed_points === undefined ? null : num(sprint.committed_points);
  const first = snaps[0] || null;
  const last = snaps[snaps.length - 1] || null;
  const left = [];
  if (last) {
    for (const d of days) {
      if (d > last.snapshot_date) break;
      let v = null;
      for (const s of snaps) if (s.snapshot_date <= d) v = num(s.open_points);
      left.push(v === null ? (committed ?? num(first.open_points)) : v);
    }
  }
  const max = Math.max(committed || 0, ...left, 0);
  return { dates: days, labels: days.map(dm), left, max };
}

/** What the person may do on the project's sprints. */
async function meOn(projectId, ctx) {
  const role = await projects.roleOf(ctx.userId, projectId);
  return { role: role || null, canPlan: canPlan(ctx, role), canMove: projects.canEdit(ctx, role) };
}

// ---------------------------------------------------------------------------------------------------- reading

/** The active sprints of the projects the person belongs to; an administrator reaches every project (WP12). */
async function mine(ctx) {
  const day = await today();
  return (await repo.activeSprintsOf(ctx.fullAccess ? null : ctx.userId)).map((r) => sprintDto(r, day));
}

/** The projects the backlog page offers (those that hold tasks), each with whether it has sprints and an active one;
 * `filter=mine` (the dashboard's link, WP12) keeps those with one of the person's active sprints. */
async function projectChoices(query = {}, ctx = null) {
  const only = query.filter === 'mine' ? new Set((await mine(ctx)).map((s) => s.project.id)) : null;
  return (await repo.projectChoices()).filter((r) => !only || only.has(Number(r.id))).map((r) => ({
    ...projectDto(r),
    open: ['planned', 'active', 'on_hold'].includes(r.category),
    sprints: num(r.sprint_count),
    hasActive: num(r.active_count) > 0,
  }));
}

/** A project's sprints that are not closed (the board's Sprint filter, the task form's Sprint, Move to Sprint). */
async function choices(query = {}) {
  const projectId = idOf(query.projectId);
  if (!projectId) return [];
  const day = await today();
  return (await repo.listSprints(projectId, ['active', 'planned'])).map((r) => sprintDto(r, day));
}

/** The backlog page: the project, the active sprint, the planned sprints, the backlog's numbers, how many are closed. */
async function backlog(query = {}, ctx) {
  const projectId = idOf(query.projectId);
  if (!projectId) throw validationError('Choose a project.', { projectId: 'Choose a project.' });
  const p = await repo.projectInfo(projectId);
  if (!p || !p.task_prefix || p.category === 'legacy') throw notFound('Project not found.', 'PROJECT_NOT_FOUND');
  const day = await today();
  const rows = await repo.listSprints(projectId, ['active', 'planned']);
  return {
    project: { ...projectDto(p), clientName: p.client_name || null },
    today: day,
    me: await meOn(projectId, ctx),
    active: rows.filter((r) => r.status === 'active').map((r) => sprintDto(r, day))[0] || null,
    planned: rows.filter((r) => r.status === 'planned').map((r) => sprintDto(r, day)),
    backlog: await repo.backlogCounts(projectId),
    closedCount: (await repo.closedSprints(projectId, { page: 1, pageSize: 1 })).total,
  };
}

/** A project's closed sprints, newest first, 10 a page, each with what was done (its final snapshot). */
async function closedList(query = {}) {
  const projectId = idOf(query.projectId);
  if (!projectId) throw validationError('Choose a project.', { projectId: 'Choose a project.' });
  const p = pageOf(query);
  const { items, total } = await repo.closedSprints(projectId, p);
  return {
    items: items.map((r) => ({ ...sprintDto(r, null), doneTasks: num(r.final_done_tasks), donePoints: num(r.final_done_points) })),
    total, page: p.page, pageSize: p.pageSize, totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
  };
}

/** One section's tasks on the backlog page, 10 a page: a sprint's (sprintId) or the backlog's (projectId). */
async function sectionTasks(query = {}, ctx) {
  const sprintId = idOf(query.sprintId);
  const page = { page: query.page, pageSize: query.pageSize };
  if (sprintId) {
    const s = await repo.findSprint(sprintId);
    if (!s) throw notFound('Sprint not found.', 'SPRINT_NOT_FOUND');
    return tasks.list({ ...page, sprintId: String(sprintId), order: 'sprint' }, ctx);
  }
  const projectId = idOf(query.projectId);
  if (!projectId) throw validationError('Choose a project.', { projectId: 'Choose a project.' });
  return tasks.list({ ...page, projectId: String(projectId), backlog: '1', order: 'sprint' }, ctx);
}

/** The sprint's dialog: the sprint, its numbers, the burndown, the carried-over tasks, and what the person may do. */
async function get(idRaw, ctx) {
  const id = idOf(idRaw);
  const r = id ? await repo.findSprint(id) : null;
  if (!r) throw notFound('Sprint not found.', 'SPRINT_NOT_FOUND');
  const day = await today();
  const out = { ...sprintDto(r, day), me: await meOn(r.project_id, ctx) };
  if (r.status === 'planned') return { ...out, carried: [], burn: null };
  const snaps = await repo.snapshots(r.id);
  const closedDay = r.status === 'closed' ? await dayOf(r.closed_at) : null;
  out.burn = burndown(r, snaps, closedDay);
  if (r.status === 'closed') {
    const final = snaps[snaps.length - 1];
    out.doneTasks = final ? num(final.done_tasks) : 0;
    out.donePoints = final ? num(final.done_points) : 0;
    out.closedDay = closedDay;
    out.carried = (await repo.carryovers(r.id)).map((c) => ({
      taskId: Number(c.task_id), key: keyOf(c), title: c.title, status: c.status_name,
      points: c.points === null ? null : num(c.points), to: c.to_sprint_id ? { id: Number(c.to_sprint_id), name: c.to_sprint_name } : null,
    }));
  } else {
    out.carried = [];
  }
  out.carriedPoints = out.carried.reduce((a, c) => a + (c.points || 0), 0);
  return out;
}

// ---------------------------------------------------------------------------------------------------- writing

/** The fields of New Sprint and Edit, checked. */
async function parseSprint(body, projectId, exceptId, conn) {
  const errors = {};
  const f = {
    name: text(body.name, 100),
    goal: text(body.goal, 500),
    startDate: isoDate(body.startDate, 'startDate', 'start date', errors),
    endDate: isoDate(body.endDate, 'endDate', 'end date', errors),
  };
  if (!f.name) errors.name = 'Enter the name.';
  else if (await repo.nameTaken(projectId, f.name, exceptId, conn)) errors.name = 'Another sprint of this project has this name.';
  if (f.startDate && f.endDate && f.endDate < f.startDate) errors.endDate = 'On or after the start date.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return f;
}

const auditOf = (r) => ({
  project: r.project_name,
  name: r.name,
  goal: r.goal || null,
  start_date: r.start_date,
  end_date: r.end_date,
  status: r.status,
});

/** New Sprint (planned): administrators and the project's leads. */
async function create(body, ctx) {
  const id = await db.transaction(async (tx) => {
    const conn = tx.connection;
    const projectId = idOf(body.projectId);
    if (!projectId || !(await repo.lockProject(projectId, conn))) throw validationError('Check the highlighted fields.', { projectId: 'Choose a project from the list.' });
    const p = await repo.projectInfo(projectId, conn);
    if (!p.task_prefix || p.category === 'legacy') throw conflict('This project has no task key prefix, so it holds no tasks or sprints.', 'NO_TASK_PREFIX');
    await requirePlanner(projectId, ctx, conn);
    const f = await parseSprint(body, projectId, null, conn);
    const newId = await repo.insertSprint({ ...f, projectId }, ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'sprints', recordId: newId, after: auditOf(await repo.findSprint(newId, conn)) });
    return newId;
  });
  return get(id, ctx);
}

/** Locks the sprint's project, then the sprint: every change to a sprint decides under both. */
async function lockSprint(id, conn) {
  const first = id ? await repo.findSprint(id, conn) : null;
  if (!first) throw notFound('Sprint not found.', 'SPRINT_NOT_FOUND');
  await repo.lockProject(first.project_id, conn);
  const r = await repo.findSprint(id, conn, { lock: true });
  if (!r) throw notFound('Sprint not found.', 'SPRINT_NOT_FOUND');
  return r;
}

/** Edit: name, goal and dates, while the sprint is planned or active. */
async function update(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const before = await lockSprint(id, conn);
    await requirePlanner(before.project_id, ctx, conn);
    if (before.status === 'closed') throw conflict('A closed sprint is never edited.', 'SPRINT_CLOSED');
    const f = await parseSprint(body, before.project_id, id, conn);
    await repo.updateSprint(id, f, ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'sprints', recordId: id, before: auditOf(before), after: auditOf(await repo.findSprint(id, conn)) });
  });
  return get(id, ctx);
}

/** Start: a planned sprint becomes the project's active one; what it holds is recorded as committed. */
async function start(idRaw, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const s = await lockSprint(id, conn);
    await requirePlanner(s.project_id, ctx, conn);
    if (s.status !== 'planned') throw conflict(s.status === 'active' ? `${s.name} is already active.` : 'A closed sprint cannot be started again.', 'SPRINT_NOT_PLANNED');
    const active = await repo.activeSprint(s.project_id, conn);
    if (active) {
      throw conflict(`${active.name} is still active. A project has one active sprint at a time: complete it first.`, 'SPRINT_ACTIVE');
    }
    const c = await repo.liveCounts(id, conn);
    const committed = { tasks: c.openTasks + c.doneTasks, points: c.openPoints + c.donePoints };
    await repo.startSprint(id, committed, ctx.userId, conn);
    await repo.writeSnapshot(id, await today(), c, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'sprints', recordId: id,
      changes: [
        { field: 'name', from: s.name, to: s.name },
        { field: 'status', from: 'planned', to: 'active' },
        { field: 'committed', from: null, to: `${plural(committed.tasks, 'task')}, ${plural(committed.points, 'point')}` },
      ],
    });
  });
  return get(id, ctx);
}

/** A task's audit row for a move between sprints: its key and the sprint it left and joined. */
async function auditMove(tx, ctx, task, fromName, toName) {
  await audit.record(tx, ctx.actor, {
    action: 'UPDATE', table: 'tasks', recordId: task.id,
    changes: [{ field: 'key', from: keyOf(task), to: keyOf(task) }, { field: 'sprint', from: fromName, to: toName }],
  });
}

/**
 * Complete: the unfinished tasks go to the backlog (`to` empty or "backlog") or to a planned sprint of the same project;
 * each is recorded, and so is each done task; the final snapshot is written and the sprint closed. One transaction.
 */
async function complete(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const s = await lockSprint(id, conn);
    await requirePlanner(s.project_id, ctx, conn);
    if (s.status !== 'active') throw conflict('Only the active sprint is completed.', 'SPRINT_NOT_ACTIVE');
    const toRaw = body && body.to;
    let dest = null;
    if (toRaw !== undefined && toRaw !== null && toRaw !== '' && toRaw !== 'backlog') {
      const toId = idOf(toRaw);
      dest = toId ? await repo.findSprint(toId, conn, { lock: true }) : null;
      if (!dest || Number(dest.project_id) !== Number(s.project_id) || dest.status !== 'planned') {
        throw validationError('Check the highlighted fields.', { to: 'Choose a planned sprint of this project, or the backlog.' });
      }
    }
    const list = await repo.tasksOfSprint(id, conn);
    const c = await repo.liveCounts(id, conn);
    await repo.writeSnapshot(id, await today(), c, ctx.userId, conn);
    const open = list.filter((t) => t.status_category !== 'done');
    for (const t of list.filter((x) => x.status_category === 'done')) await repo.insertDone(id, t, ctx.userId, conn);
    for (const t of open) await repo.insertCarryover(id, t, dest ? dest.id : null, ctx.userId, conn);
    await repo.setTaskSprint(open.map((t) => t.id), dest ? dest.id : null, ctx.userId, conn);
    for (const t of open) await auditMove(tx, ctx, t, s.name, dest ? dest.name : BACKLOG);
    await repo.closeSprint(id, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'sprints', recordId: id,
      changes: [
        { field: 'name', from: s.name, to: s.name },
        { field: 'status', from: 'active', to: 'closed' },
        { field: 'done', from: null, to: `${plural(c.doneTasks, 'task')}, ${plural(c.donePoints, 'point')}` },
        { field: 'carried_over', from: null, to: `${plural(open.length, 'task')} to ${dest ? dest.name : BACKLOG}` },
      ],
    });
  });
  return get(id, ctx);
}

/** Delete: a planned sprint only; its tasks go back to the backlog. */
async function remove(idRaw, ctx) {
  const id = idOf(idRaw);
  let name = null;
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const s = await lockSprint(id, conn);
    await requirePlanner(s.project_id, ctx, conn);
    if (s.status !== 'planned') throw conflict('Only a planned sprint can be deleted.', 'SPRINT_NOT_PLANNED');
    const list = await repo.tasksOfSprint(id, conn);
    await repo.setTaskSprint(list.map((t) => t.id), null, ctx.userId, conn);
    for (const t of list) await auditMove(tx, ctx, t, s.name, BACKLOG);
    await repo.deleteSprint(id, conn);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'sprints', recordId: id, before: auditOf(s) });
    name = s.name;
  });
  return { id, name, deleted: true };
}

/**
 * Checks the sprint a task is put in: null (the backlog), or a planned or active sprint of the task's project. A subtask
 * takes no sprint. Keeping the sprint a task already has is allowed (a task left in a closed sprint). Resolves
 * the sprint's row (or null); adds to `errors` (field sprintId) when refused. Used by Move to Sprint and by the task's
 * form (tasks.service), inside their transactions.
 */
async function sprintForTask({ projectId, sprintId, isSubtask, currentSprintId = null }, errors, conn) {
  if (!sprintId) return null;
  if (isSubtask) { errors.sprintId = 'A subtask goes with its parent: it takes no sprint of its own.'; return null; }
  const id = idOf(sprintId);
  if (id && Number(id) === Number(currentSprintId || 0)) return repo.findSprint(id, conn);
  const s = id ? await repo.findSprint(id, conn, { lock: true }) : null;
  if (!s || Number(s.project_id) !== Number(projectId)) { errors.sprintId = 'Choose a sprint of the task\'s own project.'; return null; }
  if (s.status === 'closed') { errors.sprintId = 'A closed sprint takes no tasks.'; return null; }
  return s;
}

/** Move to Sprint: the backlog (sprintId empty) or a planned or active sprint of the task's project. */
async function moveTask(taskIdRaw, body, ctx) {
  const taskId = idOf(taskIdRaw);
  let out = null;
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const t = taskId ? await repo.lockTask(taskId, conn) : null;
    if (!t) throw notFound('Task not found.', 'TASK_NOT_FOUND');
    await requireMover(t.project_id, ctx, conn);
    const errors = {};
    const raw = body && body.sprintId;
    const dest = await sprintForTask({ projectId: t.project_id, sprintId: raw === 'backlog' ? null : raw, isSubtask: !!t.parent_id, currentSprintId: t.sprint_id }, errors, conn);
    if (Object.keys(errors).length) {
      if (errors.sprintId && /closed/.test(errors.sprintId)) throw conflict(errors.sprintId, 'SPRINT_CLOSED', errors);
      throw validationError(errors.sprintId, errors);
    }
    const from = t.sprint_id ? await repo.findSprint(t.sprint_id, conn) : null;
    out = { taskId: Number(t.id), key: keyOf(t), sprint: dest ? { id: Number(dest.id), name: dest.name } : null };
    if (Number(t.sprint_id || 0) === Number(dest ? dest.id : 0)) return;
    await repo.setTaskSprint([t.id], dest ? dest.id : null, ctx.userId, conn);
    await auditMove(tx, ctx, t, from ? from.name : BACKLOG, dest ? dest.name : BACKLOG);
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------- the daily job

/** sprints.snapshot: each active sprint's snapshot for the day, once (a second run the same day writes nothing). */
async function snapshotActive(day, conn) {
  const list = await repo.activeSprints(conn);
  let written = 0;
  for (const s of list) {
    if (await repo.addSnapshot(s.id, day, await repo.liveCounts(s.id, conn), conn)) written += 1;
  }
  return { sprints: list.length, written };
}

// ---------------------------------------------------------------------------------------------------- the printout

/**
 * The sprint report's data (sprints.printouts.js): the sprint, its numbers, the burndown, the done tasks and the
 * carried-over ones. A closed sprint reads its own record (snapshots, done tasks, carryovers); an active one its tasks
 * now. A planned sprint has no report (409): its numbers begin at Start.
 */
async function reportData(idRaw) {
  const id = idOf(idRaw);
  const r = id ? await repo.findSprint(id) : null;
  if (!r) throw notFound('Sprint not found.', 'SPRINT_NOT_FOUND');
  if (r.status === 'planned') throw conflict('A planned sprint has no report yet: its numbers begin at Start.', 'SPRINT_NOT_STARTED');
  const p = await repo.projectInfo(r.project_id);
  const day = await today();
  const snaps = await repo.snapshots(r.id);
  const closedDay = r.status === 'closed' ? await dayOf(r.closed_at) : null;
  let done;
  let carried;
  if (r.status === 'closed') {
    done = (await repo.doneTasks(r.id)).map((d) => ({ taskId: Number(d.task_id), key: keyOf(d), title: d.title, who: (personDto(d, { prefix: 'assignee_' }) || {}).fullName || '', points: d.points === null ? null : num(d.points) }));
    carried = (await repo.carryovers(r.id)).map((c) => ({ taskId: Number(c.task_id), key: keyOf(c), title: c.title, status: c.status_name, points: c.points === null ? null : num(c.points), to: c.to_sprint_id ? c.to_sprint_name : 'Backlog' }));
  } else {
    const list = await tasks.sprintTasks(r.id);
    done = list.filter((t) => t.status.category === 'done').map((t) => ({ taskId: t.id, key: t.key, title: t.title, who: t.assignee ? t.assignee.fullName : '', points: t.points }));
    carried = list.filter((t) => t.status.category !== 'done').map((t) => ({ taskId: t.id, key: t.key, title: t.title, status: t.status.name, points: t.points, to: '' }));
  }
  printouts.checkLines(done.length + carried.length);
  let next = null;
  if (r.status === 'closed') {
    const c = (await repo.carryovers(r.id)).find((x) => x.to_sprint_id);
    next = c ? c.to_sprint_name : null;
  }
  if (!next) { const n = await repo.nextSprint(r.project_id, r.start_date, r.id); next = n ? n.name : null; }
  return {
    sprint: sprintDto(r, day),
    project: { name: p.name, prefix: p.task_prefix, client: p.client_name || null, leads: p.leads.map((u) => u.full_name || u.username) },
    closedDay,
    burn: burndown(r, snaps, closedDay),
    final: r.status === 'closed' && snaps.length ? snaps[snaps.length - 1] : null,
    done,
    carried,
    next,
  };
}

module.exports = {
  mine,
  projectChoices,
  choices,
  backlog,
  closedList,
  sectionTasks,
  get,
  create,
  update,
  start,
  complete,
  remove,
  moveTask,
  sprintForTask,
  snapshotActive,
  reportData,
  burndown,
  dmy,
};
