'use strict';

/*
 * Tasks (WP8): the rules. Privileges open the screens (tasks.board, tasks.list); the records are decided here, never
 * only by hiding a button (CONVENTIONS.md, Access):
 *
 *   - everyone with a view privilege sees every task of every project that is not deleted;
 *   - the project's members, its leads and administrators add its tasks and change them (fields, status, subtasks);
 *     membership is read through projects.service.roleOf, nowhere else;
 *   - anyone who may see a task comments on it; only a comment's author edits it; a comment is never deleted;
 *   - administrators and the project's leads delete a task (soft: deleted_at). Its subtasks go with it, and its number
 *     is never given again;
 *   - subtasks are one level deep: a subtask's parent is a task of the same project that is not a subtask itself, and a
 *     task that has subtasks cannot become one;
 *   - a done task is one whose status is in the done category, never a status's name.
 *
 * A new task takes the project's next number inside its transaction: the project's row is locked (SELECT ... FOR
 * UPDATE), task_counter + 1 is written back and the task inserted, so two tasks made at once never share a number.
 *
 * WP9 adds each task's sprint and points: the form sets them (sprints.service.sprintForTask checks the sprint: one of the
 * task's own project, planned or active, never on a subtask), Move to Sprint is the sprints module's, and the list takes
 * a sprint (sprintId) or the backlog (backlog=1).
 *
 * Every write runs in one transaction with its audit row. Record ids in the trail, so the task's Activity tab reads them
 * back (tasks.repo.activity): tasks '<id>'; task_comments '<taskId>/<commentId>'. The e-mails (assigned, mentioned) are
 * sent after the transaction commits: a failure to send never undoes the change, and is logged without the message.
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const mail = require('../../shared/mail');
const printouts = require('../../shared/printouts');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { validationError, notFound, conflict, forbidden } = require('../../shared/errors');
const projects = require('../projects/projects.service');
const repo = require('./tasks.repo');
const mails = require('./tasks.mail');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// a mention: @ and a username (users.service's USERNAME), not inside a word or an e-mail address
const MENTION = /(^|[^A-Za-z0-9._@-])@([A-Za-z0-9][A-Za-z0-9._-]{2,49})/g;
// the categories of a project that takes new tasks in the form (the service refuses only a Legacy stub)
const OPEN_CATEGORIES = ['planned', 'active', 'on_hold'];
// the sprints module checks a task's sprint (WP9); required when first used, as it requires this module
const sprints = () => require('../sprints/sprints.service'); // eslint-disable-line global-require
const CATEGORY_LABEL = { todo: 'To Do', in_progress: 'In Progress', done: 'Done' };

// ---------------------------------------------------------------------------------------------------- helpers

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 && String(n) === String(v).trim() ? n : null;
};
function isoDate(v, field, errors) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim();
  const d = new Date(`${s}T00:00:00Z`);
  if (!ISO_DATE.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) {
    errors[field] = 'Enter a real date (dd/mm/yyyy).';
    return null;
  }
  return s;
}
const plainDate = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const iso = (v) => (v instanceof Date ? v.toISOString() : v || null);
const dmy = (day) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : '');
function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function paged(items, total, p) {
  return { items, total, page: p.page, pageSize: p.pageSize, totalPages: Math.max(1, Math.ceil(total / p.pageSize)) };
}
const keyOf = (r) => `${r.project_task_prefix}-${r.number}`;
const canDelete = (ctx, role) => ctx.fullAccess || role === 'lead';
// who did it, as an e-mail names them (the routes add the person's full name to the context)
// ---------------------------------------------------------------------------------------------------- DTOs

function taskDto(r) {
  return {
    id: Number(r.id),
    key: keyOf(r),
    number: Number(r.number),
    project: projectDto(r, { prefix: 'project_' }),
    title: r.title,
    description: r.description || null,
    dueDate: plainDate(r.due_date),
    type: { id: r.task_type_id, code: r.type_code, name: r.type_name, color: r.type_color },
    status: { id: r.status_id, code: r.status_code, name: r.status_name, color: r.status_color, category: r.status_category },
    priority: { id: r.priority_id, code: r.priority_code, name: r.priority_name, color: r.priority_color },
    assignee: personDto(r, { prefix: 'assignee_' }),
    assigneeUsername: r.assignee_username || null,
    reporter: personDto(r, { prefix: 'reporter_' }),
    parent: r.parent_id ? { id: Number(r.parent_id), key: `${r.project_task_prefix}-${r.parent_number}`, title: r.parent_title } : null,
    subtaskCount: Number(r.subtask_count) || 0,
    subtaskDone: Number(r.subtask_done) || 0,
    commentCount: Number(r.comment_count) || 0,
    sprint: r.sprint_id ? { id: Number(r.sprint_id), name: r.sprint_name, status: r.sprint_status } : null,
    points: r.estimate_points === null || r.estimate_points === undefined ? null : Number(r.estimate_points),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

function commentDto(r, ctx) {
  return {
    id: Number(r.id),
    body: r.body,
    author: personDto(r, { prefix: 'author_' }),
    authorUsername: r.author_username,
    createdAt: iso(r.created_at),
    editedAt: iso(r.edited_at),
    canEdit: !!ctx && Number(r.author_id) === Number(ctx.userId),
  };
}

// what the trail keeps of a task: plain names, so the Activity tab can say what changed
const auditOf = (r) => ({
  key: keyOf(r),
  title: r.title,
  description: r.description || null,
  type: r.type_name,
  status: r.status_name,
  priority: r.priority_name,
  assignee: r.assignee_full_name || null,
  due_date: plainDate(r.due_date),
  parent: r.parent_id ? `${r.project_task_prefix}-${r.parent_number}` : null,
  sprint: r.sprint_name || null,
  points: r.estimate_points === null || r.estimate_points === undefined ? null : Number(r.estimate_points),
});

// what an e-mail says of a task
const mailTask = (r) => ({
  key: keyOf(r),
  title: r.title,
  projectName: r.project_name,
  priorityName: r.priority_name,
  dueDate: plainDate(r.due_date),
});

/** The usernames mentioned in a comment, lower case, each once. */
function mentionsIn(body) {
  const out = new Set();
  for (const m of String(body || '').matchAll(MENTION)) out.add(m[2].replace(/[._-]+$/, '').toLowerCase());
  return [...out].filter((u) => u.length >= 3);
}

// ---------------------------------------------------------------------------------------------------- notifications

/**
 * Sends the e-mails a change asked for, once its transaction has committed. Never throws: a failure is logged without
 * the message (no subject, no body), and the change stands.
 */
async function notify(notes, byName) {
  for (const n of notes) {
    try {
      if (!n.person || !n.person.email) continue;
      const msg = n.kind === 'assigned'
        ? mails.assignedMail({ person: n.person, task: n.task, by: byName })
        : mails.mentionMail({ person: n.person, task: n.task, by: byName, body: n.body });
      const r = await mail.send({ to: n.person.email, ...msg });
      if (!r.sent) console.warn(`[OIS] The ${n.kind} e-mail about ${n.task.key} was not sent (${r.reason}).`);
    } catch (err) {
      console.warn(`[OIS] The ${n.kind} e-mail about ${n.task && n.task.key} was not sent (${err && err.message}).`);
    }
  }
}

async function assignedNote(assigneeId, task, ctx, conn) {
  if (!assigneeId || Number(assigneeId) === Number(ctx.userId)) return null; // assigning yourself sends nothing
  const person = await repo.findUser(assigneeId, conn);
  if (!person || !person.is_active || !person.email) return null;
  return { kind: 'assigned', person, task: mailTask(task) };
}

async function mentionNotes(body, previousBody, task, ctx, conn) {
  const before = new Set(mentionsIn(previousBody));
  const names = mentionsIn(body).filter((u) => !before.has(u));
  if (!names.length) return [];
  const people = await repo.usersByUsername(names, conn);
  return people
    .filter((u) => Number(u.id) !== Number(ctx.userId) && Number(u.sees_tasks) === 1 && u.email)
    .map((person) => ({ kind: 'mention', person, task: mailTask(task), body }));
}

// ---------------------------------------------------------------------------------------------------- reading

/** The filters of the list, the board, My Tasks and the printout, from the request's query (strings). */
function filtersOf(query = {}, ctx = null) {
  const f = {
    q: text(query.q, 100),
    projectId: idOf(query.projectId),
    statusId: idOf(query.statusId),
    priorityId: idOf(query.priorityId),
    typeId: idOf(query.typeId),
  };
  if (query.assigneeId === 'none') f.unassigned = true;
  else f.assigneeId = idOf(query.assigneeId);
  if (query.status === 'open') f.open = true;
  // WP9: one sprint's tasks, or the backlog (a project's tasks in no sprint, or left in a closed one, not done)
  f.sprintId = idOf(query.sprintId);
  if (query.backlog === '1') f.backlog = true;
  if (query.mine === '1' && ctx) {
    // My Tasks: assigned to the person signed in and not done
    f.assigneeId = ctx.userId;
    f.unassigned = false;
    f.open = true;
  }
  return f;
}

/** The list's filters and order. `filter=overdue` is the dashboard's link to My Tasks (WP12). */
async function listing(query, ctx) {
  const f = filtersOf(query, ctx);
  if (query.filter === 'overdue') { f.open = true; f.dueBefore = await printouts.todayIso(); }
  return { f, order: query.mine === '1' ? 'mine' : query.order === 'sprint' ? 'sprint' : 'list' };
}

/** The list (and My Tasks, ?mine=1): 10 a page, every task and subtask the filters match. */
async function list(query = {}, ctx) {
  const p = pageOf(query);
  const { f, order } = await listing(query, ctx);
  const { items, total } = await repo.listTasks(f, order, p);
  return paged(items.map(taskDto), total, p);
}

/** Every task of a sprint, not paged (the sprint report of an active sprint, WP9). */
async function sprintTasks(sprintId) {
  const { items } = await repo.listTasks({ sprintId }, 'sprint');
  return items.map(taskDto);
}

/** Every task of the page the export was pressed on: the list, My Tasks or a board (WP12; not paged). */
async function exportList(query = {}, ctx) {
  if (query.view === 'board') return (await board(query)).tasks;
  const { f, order } = await listing(query, ctx);
  return (await repo.listTasks(f, order)).items.map(taskDto);
}

/** My Tasks in figures, for the dashboard (WP12): open, due from today to a week on, and overdue. */
async function myCounts(ctx) {
  const mine = { assigneeId: ctx.userId, open: true };
  const today = await printouts.todayIso();
  const [open, overdue, byNextWeek] = await Promise.all([
    repo.countTasks(mine), repo.countTasks({ ...mine, dueBefore: today }), repo.countTasks({ ...mine, dueBy: addDays(today, 7) }),
  ]);
  return { open, overdue, dueThisWeek: byNextWeek - overdue };
}

/** The board's columns: the active statuses in board order, and any inactive one that still holds a task. */
function boardColumns(statuses, tasks) {
  const held = new Set(tasks.map((t) => Number(t.status.id)));
  return statuses
    .filter((s) => s.is_active || held.has(Number(s.id)))
    .map((s) => ({
      id: Number(s.id), code: s.code, name: s.name, color: s.color, category: s.category,
      categoryLabel: CATEGORY_LABEL[s.category] || s.category,
      count: tasks.filter((t) => Number(t.status.id) === Number(s.id)).length,
    }));
}

/**
 * The board: one project's tasks (not its subtasks: a card counts them), every one of them, not paged (owner,
 * 10/12/2026: a board is seen whole), with its columns. Filters: assignee, type, priority.
 */
async function board(query = {}) {
  const projectId = idOf(query.projectId);
  if (!projectId) throw validationError('Choose a project.', { projectId: 'Choose a project.' });
  const f = { ...filtersOf(query), projectId, statusId: null, q: null, open: false, topLevel: true };
  const [{ items }, statuses] = await Promise.all([repo.listTasks(f, 'board'), repo.statuses()]);
  const tasks = items.map(taskDto);
  return { columns: boardColumns(statuses, tasks), tasks };
}

/**
 * What the screens pick from: the statuses in board order, the projects that hold tasks (each with its next key and
 * whether the person may add tasks to it), and the active people (assignees and the Assignee filters).
 */
async function meta(ctx) {
  const [rows, statuses, people] = await Promise.all([repo.projectChoices(), repo.statuses(), repo.activeUsers()]);
  const out = [];
  for (const r of rows) {
    const role = await projects.roleOf(ctx.userId, r.id);
    out.push({
      ...projectDto(r),
      nextKey: `${r.task_prefix}-${Number(r.task_counter) + 1}`,
      taskCount: Number(r.task_count) || 0,
      open: OPEN_CATEGORIES.includes(r.category),
      role: role || null,
      canAdd: projects.canEdit(ctx, role),
    });
  }
  return {
    statuses: statuses.map((s) => ({ id: Number(s.id), code: s.code, name: s.name, color: s.color, category: s.category, categoryLabel: CATEGORY_LABEL[s.category] || s.category, active: !!s.is_active })),
    projects: out,
    people: people.map((u) => ({ ...personDto(u), username: u.username })),
  };
}

/** A project's tasks that may hold subtasks: the form's Parent Task list. */
async function parentChoices(query = {}) {
  const projectId = idOf(query.projectId);
  if (!projectId) return [];
  return (await repo.parentChoices(projectId)).map((r) => ({ id: Number(r.id), key: `${r.task_prefix}-${r.number}`, title: r.title }));
}

/** One task: every field, its subtasks, and what the person may do with it (`me`, the same rules as the writes). */
async function get(idRaw, ctx) {
  const id = idOf(idRaw);
  const r = id ? await repo.findTask(id) : null;
  if (!r) throw notFound('Task not found.', 'TASK_NOT_FOUND');
  const [subs, role] = await Promise.all([
    r.parent_id ? { items: [] } : repo.listTasks({ parentId: id }, 'subtasks'),
    projects.roleOf(ctx.userId, r.project_id),
  ]);
  return {
    ...taskDto(r),
    subtasks: subs.items.map(taskDto),
    me: { role: role || null, canEdit: projects.canEdit(ctx, role), canDelete: canDelete(ctx, role), canComment: true },
  };
}

// ---------------------------------------------------------------------------------------------------- writing

/** Checks a lookup chosen in the form: it exists, and is active unless the task already holds it. */
async function lookup(kind, idRaw, current, field, label, errors, conn) {
  const id = idOf(idRaw);
  if (!id) { errors[field] = `Choose the ${label}.`; return null; }
  const row = await repo.findRef(kind, id, conn);
  if (!row || (!row.is_active && Number(current) !== id)) { errors[field] = `Choose a ${label} from the list.`; return null; }
  return row;
}

/**
 * The fields of New Task and Edit, checked. `current` is the task's row on an edit. A missing status takes To Do's system
 * status and a missing priority Normal (Add Subtask sends a title and an assignee only).
 */
async function parseTask(body, { projectId, current = null, conn }) {
  const errors = {};
  const f = {
    title: text(body.title, 200),
    description: text(body.description, 5000),
    typeId: null,
    statusId: null,
    priorityId: null,
    assigneeId: null,
    dueDate: isoDate(body.dueDate, 'dueDate', errors),
    parentId: null,
    sprintId: null,
    points: null,
  };
  if (!f.title) errors.title = 'Enter the title.';

  const type = await lookup('type', body.typeId ?? (current && current.task_type_id), current && current.task_type_id, 'typeId', 'type', errors, conn);
  if (type) f.typeId = Number(type.id);

  let statusRaw = body.statusId ?? (current && current.status_id);
  if (statusRaw === undefined || statusRaw === null || statusRaw === '') {
    const todo = await repo.systemStatus('todo', conn);
    statusRaw = todo && todo.id;
  }
  const status = await lookup('status', statusRaw, current && current.status_id, 'statusId', 'status', errors, conn);
  if (status) f.statusId = Number(status.id);

  let priorityRaw = body.priorityId ?? (current && current.priority_id);
  if (priorityRaw === undefined || priorityRaw === null || priorityRaw === '') {
    const normal = await repo.findRefByCode('priority', 'NORMAL', conn);
    priorityRaw = normal && normal.id;
  }
  const priority = await lookup('priority', priorityRaw, current && current.priority_id, 'priorityId', 'priority', errors, conn);
  if (priority) f.priorityId = Number(priority.id);

  if (body.assigneeId !== undefined && body.assigneeId !== null && body.assigneeId !== '') {
    const aid = idOf(body.assigneeId);
    const u = aid ? await repo.findUser(aid, conn) : null;
    if (!u || (!u.is_active && Number(current && current.assignee_id) !== aid)) errors.assigneeId = 'Choose a person from the list.';
    else f.assigneeId = aid;
  }

  if (body.parentId !== undefined && body.parentId !== null && body.parentId !== '') {
    const pid = idOf(body.parentId);
    const parent = pid ? await repo.lockTask(pid, conn) : null;
    if (!parent || Number(parent.project_id) !== Number(projectId)) errors.parentId = 'Choose a task of the same project.';
    else if (current && Number(parent.id) === Number(current.id)) errors.parentId = 'A task cannot be its own subtask.';
    else if (parent.parent_id) errors.parentId = 'That task is a subtask: subtasks are one level deep.';
    else f.parentId = pid;
  }

  // WP9: Points (optional, a whole number from 0 to 100) and Sprint (the backlog when empty). A field the request leaves
  // out keeps what the task has (Add Subtask sends neither).
  const pointsRaw = body.points !== undefined ? body.points : current && current.estimate_points;
  if (pointsRaw !== undefined && pointsRaw !== null && String(pointsRaw).trim() !== '') {
    const n = Number(String(pointsRaw).trim());
    if (!Number.isInteger(n) || n < 0 || n > 100) errors.points = 'A whole number from 0 to 100.';
    else f.points = n;
  }
  // a task made a subtask goes with its parent: it leaves its sprint unless the request names one (which is refused)
  const sprintRaw = body.sprintId !== undefined ? body.sprintId : (f.parentId ? null : current && current.sprint_id);
  if (sprintRaw !== undefined && sprintRaw !== null && sprintRaw !== '') {
    const s = await sprints().sprintForTask({ projectId, sprintId: sprintRaw, isSubtask: !!f.parentId, currentSprintId: current && current.sprint_id }, errors, conn);
    if (s) f.sprintId = Number(s.id);
  }

  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return f;
}

async function roleFor(projectId, ctx, conn) {
  const role = await projects.roleOf(ctx.userId, projectId, conn);
  if (!projects.canEdit(ctx, role)) {
    throw forbidden('Only the project\'s members, its leads and administrators can add or change its tasks.', 'NOT_A_MEMBER');
  }
  return role;
}

/** New Task (and Add Subtask, with parentId): the project's next number, in one transaction with its audit row. */
async function create(body, ctx) {
  const notes = [];
  const id = await db.transaction(async (tx) => {
    const conn = tx.connection;
    const projectId = idOf(body.projectId);
    if (!projectId) throw validationError('Check the highlighted fields.', { projectId: 'Choose the project.' });
    const project = await repo.lockProjectForTask(projectId, conn);
    if (!project) throw validationError('Check the highlighted fields.', { projectId: 'Choose a project from the list.' });
    if (!project.task_prefix || project.category === 'legacy') {
      throw conflict('This project has no task key prefix, so it takes no tasks. Give it a prefix first.', 'NO_TASK_PREFIX');
    }
    await roleFor(projectId, ctx, conn);
    const f = await parseTask(body, { projectId, conn });

    const number = Number(project.task_counter) + 1;
    await repo.setCounter(projectId, number, conn);
    const newId = await repo.insertTask({ ...f, projectId, number }, ctx.userId, conn);
    const after = await repo.findTask(newId, conn);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'tasks', recordId: newId, after: auditOf(after) });
    const note = await assignedNote(f.assigneeId, after, ctx, conn);
    if (note) notes.push(note);
    return newId;
  });
  await notify(notes, actorName(ctx));
  return get(id, ctx);
}

/** Edit: every field but the project (a task's key never changes). */
async function update(idRaw, body, ctx) {
  const id = idOf(idRaw);
  const notes = [];
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const locked = id ? await repo.lockTask(id, conn) : null;
    if (!locked) throw notFound('Task not found.', 'TASK_NOT_FOUND');
    const before = await repo.findTask(id, conn);
    await roleFor(before.project_id, ctx, conn);
    const f = await parseTask(body, { projectId: before.project_id, current: before, conn });
    if (f.parentId && (await repo.subtaskIds(id, conn)).length) {
      throw validationError('Check the highlighted fields.', { parentId: 'This task has subtasks, so it cannot become one: subtasks are one level deep.' });
    }
    await repo.updateTask(id, f, ctx.userId, conn);
    const after = await repo.findTask(id, conn);
    const changes = audit.diff(auditOf(before), auditOf(after));
    if (!changes.length) return;
    // the key always travels with the change, so the trail names the task
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'tasks', recordId: id, changes: [{ field: 'key', from: keyOf(after), to: keyOf(after) }, ...changes] });
    if (Number(before.assignee_id || 0) !== Number(after.assignee_id || 0)) {
      const note = await assignedNote(after.assignee_id, after, ctx, conn);
      if (note) notes.push(note);
    }
  });
  await notify(notes, actorName(ctx));
  return get(id, ctx);
}

/** Move: a new status (the board's drag, the Move menu, the dialog's Status). */
async function move(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const locked = id ? await repo.lockTask(id, conn) : null;
    if (!locked) throw notFound('Task not found.', 'TASK_NOT_FOUND');
    const before = await repo.findTask(id, conn);
    await roleFor(before.project_id, ctx, conn);
    const errors = {};
    const status = await lookup('status', body.statusId, before.status_id, 'statusId', 'status', errors, conn);
    if (!status) throw validationError('Choose a status from the list.', errors);
    if (Number(status.id) === Number(before.status_id)) return;
    await repo.setStatus(id, status.id, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'tasks', recordId: id,
      changes: [{ field: 'key', from: keyOf(before), to: keyOf(before) }, { field: 'status', from: before.status_name, to: status.name }],
    });
  });
  return get(id, ctx);
}

/** Delete (soft): an administrator or one of the project's leads. Its subtasks go with it; its number stays taken. */
async function remove(idRaw, ctx) {
  const id = idOf(idRaw);
  let key = null;
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const locked = id ? await repo.lockTask(id, conn) : null;
    if (!locked) throw notFound('Task not found.', 'TASK_NOT_FOUND');
    const before = await repo.findTask(id, conn);
    const role = await projects.roleOf(ctx.userId, before.project_id, conn);
    if (!canDelete(ctx, role)) throw forbidden('Only administrators and the project\'s leads can delete a task.', 'NOT_A_LEAD');
    const subIds = await repo.subtaskIds(id, conn);
    const subs = [];
    for (const sid of subIds) subs.push(await repo.findTask(sid, conn));
    await repo.softDelete([id, ...subIds], ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'tasks', recordId: id, before: auditOf(before) });
    for (const s of subs) await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'tasks', recordId: s.id, before: auditOf(s) });
    key = keyOf(before);
  });
  return { id, key, deleted: true };
}

const actorName = (ctx) => ctx.fullName || ctx.actor.username;

// ---------------------------------------------------------------------------------------------------- comments

async function visibleTask(idRaw, conn = null) {
  const id = idOf(idRaw);
  const r = id ? await repo.findTask(id, conn) : null;
  if (!r) throw notFound('Task not found.', 'TASK_NOT_FOUND');
  return r;
}

/** A task's comments, oldest first, 10 a page. */
async function listComments(taskIdRaw, query = {}, ctx) {
  const task = await visibleTask(taskIdRaw);
  const p = pageOf(query);
  // ?page=last opens on the newest comments
  if (query.page === 'last') {
    const total = await repo.countComments(task.id);
    p.page = Math.max(1, Math.ceil(total / p.pageSize));
  }
  const { items, total } = await repo.listComments(task.id, p);
  return paged(items.map((r) => commentDto(r, ctx)), total, p);
}

function commentBody(body) {
  const s = String((body && body.body) ?? '').trim();
  if (!s) throw validationError('Write the comment.', { body: 'Write the comment.' });
  if (s.length > 5000) throw validationError('A comment holds at most 5,000 characters.', { body: 'A comment holds at most 5,000 characters.' });
  return s;
}

/** Comment: anyone who may see the task. Each person @mentioned (who may see tasks) gets an e-mail. */
async function addComment(taskIdRaw, body, ctx) {
  const text_ = commentBody(body);
  const notes = [];
  const out = await db.transaction(async (tx) => {
    const conn = tx.connection;
    const task = await visibleTask(taskIdRaw, conn);
    const cid = await repo.insertComment(task.id, text_, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'task_comments', recordId: `${task.id}/${cid}`,
      changes: [{ field: 'task', from: null, to: keyOf(task) }, { field: 'body', from: null, to: text_ }],
    });
    notes.push(...(await mentionNotes(text_, '', task, ctx, conn)));
    return repo.findComment(task.id, cid, conn);
  });
  await notify(notes, actorName(ctx));
  return { ...commentDto(out, ctx), mentioned: notes.map((n) => n.person.username) };
}

/** Edit a comment: its author only. A person mentioned for the first time in the edit gets the e-mail. */
async function editComment(taskIdRaw, commentIdRaw, body, ctx) {
  const text_ = commentBody(body);
  const notes = [];
  const out = await db.transaction(async (tx) => {
    const conn = tx.connection;
    const task = await visibleTask(taskIdRaw, conn);
    const cid = idOf(commentIdRaw);
    const before = cid ? await repo.findComment(task.id, cid, conn, { lock: true }) : null;
    if (!before) throw notFound('Comment not found.', 'COMMENT_NOT_FOUND');
    if (Number(before.author_id) !== Number(ctx.userId)) throw forbidden('Only its author can edit a comment.', 'NOT_THE_AUTHOR');
    if (before.body === text_) return before;
    await repo.updateComment(cid, text_, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'task_comments', recordId: `${task.id}/${cid}`,
      changes: [{ field: 'task', from: keyOf(task), to: keyOf(task) }, { field: 'body', from: before.body, to: text_ }],
    });
    notes.push(...(await mentionNotes(text_, before.body, task, ctx, conn)));
    return repo.findComment(task.id, cid, conn);
  });
  await notify(notes, actorName(ctx));
  return { ...commentDto(out, ctx), mentioned: notes.map((n) => n.person.username) };
}

// ---------------------------------------------------------------------------------------------------- activity

function parseChanges(row) {
  let changes = row.changes;
  if (typeof changes === 'string') { try { changes = JSON.parse(changes); } catch (_) { changes = []; } }
  return Array.isArray(changes) ? changes : [];
}

/** One audit row of a task or its comments, in plain words ("moved it from To Do to In Progress"). */
function describe(row) {
  const changes = parseChanges(row);
  const c = (field) => changes.find((x) => x.field === field) || {};
  if (row.table_name === 'task_comments') return row.action === 'INSERT' ? 'commented' : 'edited a comment';
  if (row.action === 'INSERT') return `created ${c('key').to || 'the task'}${c('parent').to ? ` as a subtask of ${c('parent').to}` : ''}`;
  if (row.action === 'DELETE') return `deleted ${c('key').from || 'the task'}`;
  const parts = changes.filter((x) => x.field !== 'key').map((x) => {
    switch (x.field) {
      case 'status': return `moved it from ${x.from} to ${x.to}`;
      case 'assignee': return x.to ? `assigned it to ${x.to}` : `unassigned it (was ${x.from})`;
      case 'due_date': return x.to ? `set the due date to ${dmy(x.to)}` : 'cleared the due date';
      case 'title': return `renamed it "${x.to}"`;
      case 'description': return x.to ? 'changed the description' : 'cleared the description';
      case 'priority': return `set the priority to ${x.to}`;
      case 'type': return `set the type to ${x.to}`;
      case 'parent': return x.to ? `made it a subtask of ${x.to}` : 'made it a task of its own';
      case 'sprint': return x.to && x.to !== 'the backlog' ? `moved it to ${x.to}` : 'moved it to the backlog';
      case 'points': return x.to !== null && x.to !== undefined && x.to !== '' ? `set the points to ${x.to}` : 'cleared the points';
      default: return `changed ${x.field.replace(/_/g, ' ')}`;
    }
  });
  return parts.length ? parts.join(', ') : 'changed it';
}

/** The task's Activity tab: the audit trail of the task and its comments, newest first, 10 a page. */
async function activity(taskIdRaw, query = {}) {
  const task = await visibleTask(taskIdRaw);
  const p = pageOf(query);
  const { items, total } = await repo.activity(task.id, p);
  return paged(items.map((r) => ({
    id: Number(r.id),
    time: iso(r.created_at),
    performedBy: r.user_id ? personDto({ id: r.user_id, full_name: r.user_full_name, username: r.username, photo_file: r.user_photo_file, photo_updated_at: r.user_photo_updated_at }) : null,
    username: r.username,
    text: describe(r),
  })), total, p);
}

// ---------------------------------------------------------------------------------------------------- the printout

/**
 * The task report's rows: what the list's filters match, not paged, grouped by project. With no status chosen it prints
 * the tasks that are not done (D3: "the task report prints open tasks by default"). 422 TOO_MANY_LINES over 3,000.
 */
async function printRows(query = {}, ctx) {
  const { f } = await listing(query, ctx);
  if (!f.statusId) f.open = true;
  const total = await repo.countTasks(f);
  printouts.checkLines(total);
  const { items } = await repo.listTasks(f, 'print');
  const [statuses, people, choices] = await Promise.all([repo.statuses(), repo.activeUsers(), repo.projectChoices()]);
  const name = (rows, id, pick = (r) => r.name) => { const r = rows.find((x) => Number(x.id) === Number(id)); return r ? pick(r) : ''; };
  const refName = async (kind, id) => (id ? ((await repo.findRef(kind, id)) || {}).name || '' : '');
  return {
    items: items.map(taskDto),
    today: await printouts.todayIso(),
    filters: {
      project: f.projectId ? name(choices, f.projectId) : '',
      assignee: query.mine === '1' ? 'Me' : f.unassigned ? 'Unassigned' : f.assigneeId ? name(people, f.assigneeId, (u) => u.full_name) : '',
      status: f.dueBefore ? 'Overdue' : f.statusId ? name(statuses, f.statusId) : 'Not Done',
      priority: await refName('priority', f.priorityId),
      type: await refName('type', f.typeId),
      q: f.q || '',
    },
  };
}

/** How many of a project's tasks are not done: the project sheet's "Tasks Open" (projects.printouts.js). */
async function openCount(projectId) {
  return repo.openCount(projectId);
}

// ---------------------------------------------------------------------------------------------------- the daily job

/** The tasks.due job's work: each person's tasks overdue and due tomorrow. [{ person, overdue, tomorrow }] */
async function dueByPerson(today, conn) {
  const tomorrow = addDays(today, 1);
  const rows = await repo.dueTasks(today, tomorrow, conn);
  const people = new Map();
  for (const r of rows) {
    if (!people.has(Number(r.user_id))) {
      people.set(Number(r.user_id), { person: { id: r.user_id, username: r.username, full_name: r.full_name, email: r.email }, overdue: [], tomorrow: [] });
    }
    const item = { key: `${r.task_prefix}-${r.number}`, title: r.title, projectName: r.project_name, dueDate: plainDate(r.due_date) };
    people.get(Number(r.user_id))[item.dueDate < today ? 'overdue' : 'tomorrow'].push(item);
  }
  return [...people.values()];
}

module.exports = {
  list,
  exportList,
  myCounts,
  sprintTasks,
  board,
  meta,
  parentChoices,
  get,
  create,
  update,
  move,
  remove,
  listComments,
  addComment,
  editComment,
  activity,
  describe,
  printRows,
  openCount,
  dueByPerson,
  mentionsIn,
  dmy,
};
