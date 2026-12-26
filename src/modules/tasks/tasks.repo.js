'use strict';

/*
 * All SQL of the tasks module (WP8): tasks, their comments, the project's next task number, the daily job's due tasks
 * and a task's activity (read from the audit trail). Parameterised with `?` only; a sort or a column name never comes
 * from a request. A deleted task (deleted_at set), and every task of a deleted project, is left out of every list and
 * lookup here (the Ctrl K search's query is in src/modules/search/search.repo.js). Membership is never read here: the
 * service asks projects.service.roleOf.
 */
const db = require('../../db');
const { PERSON_COLUMNS } = require('../../shared/person');

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (c) => `\\${c}`);

// a task with its lookups, its people (as personDto reads them, under assignee_ and reporter_), its project (as
// projectDto reads it, under project_), its parent's number and title, and its subtask and comment counts
const TASK_COLUMNS = `t.id, t.project_id, t.number, t.title, t.description, t.due_date, t.parent_id, t.created_at, t.updated_at,
       t.task_type_id, ty.code AS type_code, ty.name AS type_name, ty.color AS type_color,
       t.status_id, st.code AS status_code, st.name AS status_name, st.color AS status_color, st.category AS status_category,
       t.priority_id, pr.code AS priority_code, pr.name AS priority_name, pr.color AS priority_color,
       t.assignee_id, a.full_name AS assignee_full_name, a.username AS assignee_username,
       a.photo_file AS assignee_photo_file, a.photo_updated_at AS assignee_photo_updated_at,
       t.reporter_id, r.full_name AS reporter_full_name, r.username AS reporter_username,
       r.photo_file AS reporter_photo_file, r.photo_updated_at AS reporter_photo_updated_at,
       p.name AS project_name, p.task_prefix AS project_task_prefix, p.logo_file AS project_logo_file,
       p.logo_updated_at AS project_logo_updated_at, ps.category AS project_category,
       pt.number AS parent_number, pt.title AS parent_title,
       t.sprint_id, t.estimate_points, sp.name AS sprint_name, sp.status AS sprint_status,
       (SELECT COUNT(*) FROM tasks s WHERE s.parent_id = t.id AND s.deleted_at IS NULL) AS subtask_count,
       (SELECT COUNT(*) FROM tasks s JOIN ref_task_status ss ON ss.id = s.status_id
         WHERE s.parent_id = t.id AND s.deleted_at IS NULL AND ss.category = 'done') AS subtask_done,
       (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = t.id) AS comment_count`;
const TASK_FROM = `FROM tasks t
       JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
       JOIN ref_project_status ps ON ps.id = p.status_id
       JOIN ref_task_type ty ON ty.id = t.task_type_id
       JOIN ref_task_status st ON st.id = t.status_id
       JOIN ref_task_priority pr ON pr.id = t.priority_id
       JOIN users r ON r.id = t.reporter_id
       LEFT JOIN users a ON a.id = t.assignee_id
       LEFT JOIN tasks pt ON pt.id = t.parent_id
       LEFT JOIN sprints sp ON sp.id = t.sprint_id`;

// the orders a list may take (the service names one; nothing from a request reaches the SQL)
const ORDERS = Object.freeze({
  list: 'p.name, p.id, t.number DESC',
  mine: 't.due_date IS NULL, t.due_date, pr.sort_order, p.name, t.number',
  board: 'st.sort_order, pr.sort_order, t.due_date IS NULL, t.due_date, t.number',
  print: 'p.name, p.id, st.sort_order, t.due_date IS NULL, t.due_date, t.number',
  subtasks: 't.number',
  sprint: 't.number', // WP9: a sprint's tasks and the backlog, oldest key first
});

/**
 * The WHERE of the task lists. filters: { q, projectId, assigneeId, unassigned, statusId, priorityId, typeId, open,
 * topLevel, parentId, sprintId, backlog }; `open` leaves out the done category, `topLevel` the subtasks (the board's
 * cards). WP9: `sprintId` keeps one sprint's tasks; `backlog` the tasks in no sprint (or left in a closed one) that are
 * not done and not subtasks. WP12: `dueBefore` and `dueBy` keep the tasks due before a day, or on or before it.
 */
function taskWhere(f = {}) {
  const where = ['t.deleted_at IS NULL'];
  const params = [];
  if (f.q) {
    const like = escapeLike(f.q);
    where.push(`(CONCAT(p.task_prefix, '-', t.number) LIKE CONCAT(?, '%') OR t.title LIKE CONCAT('%', ?, '%'))`);
    params.push(like, like);
  }
  if (f.projectId) { where.push('t.project_id = ?'); params.push(f.projectId); }
  if (f.assigneeId) { where.push('t.assignee_id = ?'); params.push(f.assigneeId); }
  if (f.unassigned) where.push('t.assignee_id IS NULL');
  if (f.statusId) { where.push('t.status_id = ?'); params.push(f.statusId); }
  if (f.priorityId) { where.push('t.priority_id = ?'); params.push(f.priorityId); }
  if (f.typeId) { where.push('t.task_type_id = ?'); params.push(f.typeId); }
  if (f.open) where.push("st.category <> 'done'");
  if (f.dueBefore) { where.push('t.due_date < ?'); params.push(f.dueBefore); }
  if (f.dueBy) { where.push('t.due_date <= ?'); params.push(f.dueBy); }
  if (f.topLevel) where.push('t.parent_id IS NULL');
  if (f.parentId) { where.push('t.parent_id = ?'); params.push(f.parentId); }
  if (f.sprintId) { where.push('t.sprint_id = ?'); params.push(f.sprintId); }
  if (f.backlog) where.push("(t.sprint_id IS NULL OR sp.status = 'closed') AND st.category <> 'done' AND t.parent_id IS NULL");
  return { sql: `WHERE ${where.join(' AND ')}`, params };
}

/** Tasks the filters match, in the named order: paged when `paging` is given, else every row. */
async function listTasks(filters, order, paging = null) {
  const { sql, params } = taskWhere(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total ${TASK_FROM} ${sql}`, params);
  const limit = paging ? ' LIMIT ? OFFSET ?' : '';
  const items = await db.query(
    `SELECT ${TASK_COLUMNS} ${TASK_FROM} ${sql} ORDER BY ${ORDERS[order] || ORDERS.list}${limit}`,
    paging ? [...params, paging.pageSize, (paging.page - 1) * paging.pageSize] : params
  );
  return { items, total: Number(count.total) || 0 };
}

async function countTasks(filters) {
  const { sql, params } = taskWhere(filters);
  const [count] = await db.query(`SELECT COUNT(*) AS total ${TASK_FROM} ${sql}`, params);
  return Number(count.total) || 0;
}

async function findTask(id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT ${TASK_COLUMNS} ${TASK_FROM} WHERE t.id = ? AND t.deleted_at IS NULL LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id],
    conn
  );
  return rows[0] || null;
}

/** The task's own row, locked: its project, parent and status (for the rules), whatever it joins. */
async function lockTask(id, conn) {
  const rows = await db.query(
    'SELECT id, project_id, parent_id, status_id, sprint_id FROM tasks WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE',
    [id],
    conn
  );
  return rows[0] || null;
}

/**
 * The project a task is added to, its row locked for the rest of the transaction (its next number). Only the project's
 * row is locked (MariaDB has no FOR UPDATE OF), so its status category is read apart, without a lock.
 */
async function lockProjectForTask(projectId, conn) {
  const rows = await db.query(
    'SELECT id, name, task_prefix, task_counter, status_id FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE',
    [projectId],
    conn
  );
  if (!rows[0]) return null;
  const [s] = await db.query('SELECT category FROM ref_project_status WHERE id = ? LIMIT 1', [rows[0].status_id], conn);
  return { ...rows[0], category: s ? s.category : null };
}

async function setCounter(projectId, number, conn) {
  await db.query('UPDATE projects SET task_counter = ? WHERE id = ?', [number, projectId], conn);
}

async function insertTask(f, by, conn) {
  const res = await db.query(
    `INSERT INTO tasks (project_id, number, title, description, task_type_id, status_id, priority_id, assignee_id,
                        reporter_id, due_date, parent_id, sprint_id, estimate_points, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [f.projectId, f.number, f.title, f.description, f.typeId, f.statusId, f.priorityId, f.assigneeId, by, f.dueDate,
      f.parentId, f.sprintId || null, f.points ?? null, by, by],
    conn
  );
  return res.insertId;
}

async function updateTask(id, f, by, conn) {
  await db.query(
    `UPDATE tasks SET title = ?, description = ?, task_type_id = ?, status_id = ?, priority_id = ?, assignee_id = ?,
            due_date = ?, parent_id = ?, sprint_id = ?, estimate_points = ?, updated_by = ?
      WHERE id = ?`,
    [f.title, f.description, f.typeId, f.statusId, f.priorityId, f.assigneeId, f.dueDate, f.parentId, f.sprintId || null,
      f.points ?? null, by, id],
    conn
  );
}

async function setStatus(id, statusId, by, conn) {
  await db.query('UPDATE tasks SET status_id = ?, updated_by = ? WHERE id = ?', [statusId, by, id], conn);
}

async function softDelete(ids, by, conn) {
  if (!ids.length) return;
  await db.query('UPDATE tasks SET deleted_at = NOW(), deleted_by = ?, updated_by = ? WHERE id IN (?)', [by, by, ids], conn);
}

/** The ids of a task's subtasks that are not deleted. */
async function subtaskIds(parentId, conn = null) {
  const rows = await db.query('SELECT id FROM tasks WHERE parent_id = ? AND deleted_at IS NULL ORDER BY number', [parentId], conn);
  return rows.map((r) => Number(r.id));
}

// ---------------------------------------------------------------------------------------------------- lookups

async function findRef(table, id, conn = null) {
  const name = { type: 'ref_task_type', status: 'ref_task_status', priority: 'ref_task_priority' }[table];
  const extra = table === 'status' ? ', category' : '';
  const rows = await db.query(`SELECT id, code, name, color, is_active${extra} FROM ${name} WHERE id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

async function findRefByCode(table, code, conn = null) {
  const name = { type: 'ref_task_type', status: 'ref_task_status', priority: 'ref_task_priority' }[table];
  const rows = await db.query(`SELECT id, code, name FROM ${name} WHERE code = ? LIMIT 1`, [code], conn);
  return rows[0] || null;
}

/** The system status of a category (a new task's To Do when none is given). */
async function systemStatus(category, conn = null) {
  const rows = await db.query(
    'SELECT id, code, name, category FROM ref_task_status WHERE category = ? AND is_system = 1 ORDER BY sort_order, id LIMIT 1',
    [category],
    conn
  );
  return rows[0] || null;
}

/** The task statuses (every one, active or not), in board order: category, then sort order. */
async function statuses() {
  return db.query(
    `SELECT id, code, name, color, category, sort_order, is_active FROM ref_task_status
      ORDER BY FIELD(category, 'todo', 'in_progress', 'done'), sort_order, name`
  );
}

async function findUser(id, conn = null) {
  const rows = await db.query(`SELECT ${PERSON_COLUMNS}, u.email, u.is_active FROM users u WHERE u.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

/**
 * Active accounts by username (the @mentions of a comment), with whether they may see tasks at all (`sees_tasks`: their
 * role has full access or the view privilege of the board or the list), so a mention never e-mails someone who cannot
 * open the task.
 */
async function usersByUsername(usernames, conn = null) {
  if (!usernames.length) return [];
  return db.query(
    `SELECT ${PERSON_COLUMNS}, u.email,
            (r.full_access = 1 OR EXISTS (
              SELECT 1 FROM role_privileges rp JOIN privileges pv ON pv.id = rp.privilege_id
               WHERE rp.role_id = r.id AND pv.screen IN ('tasks.board', 'tasks.list') AND pv.action = 'view')) AS sees_tasks
       FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.username IN (?) AND u.is_active = 1`,
    [usernames],
    conn
  );
}

/** Active accounts, for the assignee pickers and filters. */
async function activeUsers() {
  return db.query(`SELECT ${PERSON_COLUMNS} FROM users u WHERE u.is_active = 1 ORDER BY u.full_name, u.username`);
}

/** Projects that can hold tasks (a task prefix, not deleted, not a Legacy stub), with their next number. */
async function projectChoices() {
  return db.query(
    `SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at, p.task_counter, s.category,
            (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.deleted_at IS NULL) AS task_count
       FROM projects p JOIN ref_project_status s ON s.id = p.status_id
      WHERE p.deleted_at IS NULL AND p.task_prefix IS NOT NULL AND s.category <> 'legacy'
      ORDER BY p.name, p.id`
  );
}

/** A project's tasks that may hold subtasks (not deleted, not subtasks themselves): the form's Parent Task list. */
async function parentChoices(projectId) {
  return db.query(
    `SELECT t.id, t.number, t.title, p.task_prefix
       FROM tasks t JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
      WHERE t.project_id = ? AND t.deleted_at IS NULL AND t.parent_id IS NULL
      ORDER BY t.number DESC`,
    [projectId]
  );
}

/** How many of a project's tasks are not done (the project sheet's Tasks Open). */
async function openCount(projectId) {
  const [r] = await db.query(
    `SELECT COUNT(*) AS n FROM tasks t JOIN ref_task_status st ON st.id = t.status_id
      WHERE t.project_id = ? AND t.deleted_at IS NULL AND st.category <> 'done'`,
    [projectId]
  );
  return Number(r.n) || 0;
}

// ---------------------------------------------------------------------------------------------------- comments

// the comment and its author (as personDto reads them, under author_)
const COMMENT_COLUMNS = `c.id, c.task_id, c.body, c.edited_at, c.created_at, c.author_id, u.username AS author_username,
       u.full_name AS author_full_name, u.photo_file AS author_photo_file, u.photo_updated_at AS author_photo_updated_at`;

async function listComments(taskId, { page, pageSize }) {
  const [count] = await db.query('SELECT COUNT(*) AS total FROM task_comments WHERE task_id = ?', [taskId]);
  const items = await db.query(
    `SELECT ${COMMENT_COLUMNS} FROM task_comments c JOIN users u ON u.id = c.author_id
      WHERE c.task_id = ? ORDER BY c.created_at, c.id LIMIT ? OFFSET ?`,
    [taskId, pageSize, (page - 1) * pageSize]
  );
  return { items, total: Number(count.total) || 0 };
}

async function countComments(taskId) {
  const [count] = await db.query('SELECT COUNT(*) AS total FROM task_comments WHERE task_id = ?', [taskId]);
  return Number(count.total) || 0;
}

async function findComment(taskId, id, conn = null, { lock = false } = {}) {
  const rows = await db.query(
    `SELECT ${COMMENT_COLUMNS} FROM task_comments c JOIN users u ON u.id = c.author_id
      WHERE c.task_id = ? AND c.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [taskId, id],
    conn
  );
  return rows[0] || null;
}

async function insertComment(taskId, body, by, conn) {
  const res = await db.query(
    'INSERT INTO task_comments (task_id, author_id, body, created_by, updated_by) VALUES (?, ?, ?, ?, ?)',
    [taskId, by, body, by, by],
    conn
  );
  return res.insertId;
}

async function updateComment(id, body, by, conn) {
  await db.query('UPDATE task_comments SET body = ?, edited_at = NOW(), updated_by = ? WHERE id = ?', [body, by, id], conn);
}

// ---------------------------------------------------------------------------------------------------- the daily job

/**
 * The tasks that are not done, assigned to an active person with an e-mail address, overdue (due before `today`) or
 * due on `tomorrow`, with their assignee: the daily job tasks.due e-mails each person theirs.
 */
async function dueTasks(today, tomorrow, conn = null) {
  return db.query(
    `SELECT t.id, t.number, t.title, t.due_date, p.name AS project_name, p.task_prefix,
            pr.name AS priority_name, u.id AS user_id, u.username, u.full_name, u.email
       FROM tasks t
       JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
       JOIN ref_task_status st ON st.id = t.status_id
       JOIN ref_task_priority pr ON pr.id = t.priority_id
       JOIN users u ON u.id = t.assignee_id
      WHERE t.deleted_at IS NULL AND st.category <> 'done' AND t.due_date IS NOT NULL
        AND (t.due_date < ? OR t.due_date = ?)
        AND u.is_active = 1 AND u.email IS NOT NULL AND u.email <> ''
      ORDER BY u.id, t.due_date, p.name, t.number`,
    [today, tomorrow],
    conn
  );
}

// ---------------------------------------------------------------------------------------------------- activity

// The audit rows of a task and its comments (CONVENTIONS.md: the Activity tab). Record ids, as the service writes them:
// tasks '<id>'; task_comments '<taskId>/<commentId>'. Vault, sign-in and role rows are never in these tables.
async function activity(taskId, { page, pageSize }) {
  const id = String(taskId);
  const where = `WHERE (a.table_name = 'tasks' AND a.record_id = ?)
                    OR (a.table_name = 'task_comments' AND a.record_id LIKE CONCAT(?, '/%'))`;
  const [count] = await db.query(`SELECT COUNT(*) AS total FROM audit_trail a ${where}`, [id, id]);
  const items = await db.query(
    `SELECT a.id, a.created_at, a.user_id, a.username, a.action, a.table_name, a.record_id, a.changes,
            u.full_name AS user_full_name, u.photo_file AS user_photo_file, u.photo_updated_at AS user_photo_updated_at
       FROM audit_trail a LEFT JOIN users u ON u.id = a.user_id
       ${where}
      ORDER BY a.created_at DESC, a.id DESC LIMIT ? OFFSET ?`,
    [id, id, pageSize, (page - 1) * pageSize]
  );
  return { items, total: Number(count.total) || 0 };
}

module.exports = {
  listTasks,
  countTasks,
  findTask,
  lockTask,
  lockProjectForTask,
  setCounter,
  insertTask,
  updateTask,
  setStatus,
  softDelete,
  subtaskIds,
  findRef,
  findRefByCode,
  systemStatus,
  statuses,
  findUser,
  usersByUsername,
  activeUsers,
  projectChoices,
  parentChoices,
  openCount,
  listComments,
  countComments,
  findComment,
  insertComment,
  updateComment,
  dueTasks,
  activity,
};
