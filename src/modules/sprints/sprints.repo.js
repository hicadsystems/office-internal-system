'use strict';

/*
 * All SQL of the sprints module (WP9): sprints, their snapshots, carryovers and done tasks, and the sprint and points of
 * a task. Parameterised with `?` only; nothing from a request names a column or an order. A deleted task (deleted_at set)
 * and a deleted project are left out of every count and list. Membership is never read here: the service asks
 * projects.service.roleOf. The task lists of the backlog page are the tasks module's (tasks.repo.taskWhere: sprintId,
 * backlog), so a task reads the same everywhere.
 */
const db = require('../../db');
const { PERSON_COLUMNS } = require('../../shared/person');

// a sprint with its project (as projectDto reads it, under project_) and its live counts: tasks and points, and those
// done (a task is done when its status is in the done category). A closed sprint's own numbers are its snapshots'.
const SPRINT_COLUMNS = `s.id, s.project_id, s.name, s.goal, s.start_date, s.end_date, s.status, s.committed_tasks, s.committed_points,
       s.closed_at, s.created_at, s.updated_at,
       p.name AS project_name, p.task_prefix AS project_task_prefix, p.logo_file AS project_logo_file,
       p.logo_updated_at AS project_logo_updated_at,
       (SELECT COUNT(*) FROM tasks t WHERE t.sprint_id = s.id AND t.deleted_at IS NULL) AS task_count,
       (SELECT COALESCE(SUM(t.estimate_points), 0) FROM tasks t WHERE t.sprint_id = s.id AND t.deleted_at IS NULL) AS point_count,
       (SELECT COUNT(*) FROM tasks t JOIN ref_task_status ts ON ts.id = t.status_id
         WHERE t.sprint_id = s.id AND t.deleted_at IS NULL AND ts.category = 'done') AS done_count,
       (SELECT COALESCE(SUM(t.estimate_points), 0) FROM tasks t JOIN ref_task_status ts ON ts.id = t.status_id
         WHERE t.sprint_id = s.id AND t.deleted_at IS NULL AND ts.category = 'done') AS done_points`;
const SPRINT_FROM = 'FROM sprints s JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL';

// ---------------------------------------------------------------------------------------------------- projects

/** The project's row, locked for the rest of the transaction: Start, Complete and New Sprint decide under it. */
async function lockProject(projectId, conn) {
  const rows = await db.query('SELECT id FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE', [projectId], conn);
  return rows[0] || null;
}

/** A project as the backlog page and the sprint report show it: name, prefix, logo, client, status category, leads. */
async function projectInfo(projectId, conn = null) {
  const rows = await db.query(
    `SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at, ps.category, c.name AS client_name
       FROM projects p
       JOIN ref_project_status ps ON ps.id = p.status_id
       LEFT JOIN clients c ON c.id = p.client_id
      WHERE p.id = ? AND p.deleted_at IS NULL LIMIT 1`,
    [projectId],
    conn
  );
  if (!rows[0]) return null;
  const leads = await db.query(
    `SELECT ${PERSON_COLUMNS} FROM project_members pm JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = ? AND pm.role = 'lead' ORDER BY u.full_name, u.id`,
    [projectId],
    conn
  );
  return { ...rows[0], leads };
}

/** The projects the backlog page offers: a task prefix, not deleted, not a Legacy stub, with their sprint counts. */
async function projectChoices() {
  return db.query(
    `SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at, ps.category,
            (SELECT COUNT(*) FROM sprints s WHERE s.project_id = p.id) AS sprint_count,
            (SELECT COUNT(*) FROM sprints s WHERE s.project_id = p.id AND s.status = 'active') AS active_count
       FROM projects p JOIN ref_project_status ps ON ps.id = p.status_id
      WHERE p.deleted_at IS NULL AND p.task_prefix IS NOT NULL AND ps.category <> 'legacy'
      ORDER BY p.name, p.id`
  );
}

// ---------------------------------------------------------------------------------------------------- sprints

/** A project's sprints of the given statuses: the active first, then the planned by start date, then the closed newest first. */
async function listSprints(projectId, statuses = ['planned', 'active', 'closed'], conn = null) {
  return db.query(
    `SELECT ${SPRINT_COLUMNS} ${SPRINT_FROM}
      WHERE s.project_id = ? AND s.status IN (?)
      ORDER BY FIELD(s.status, 'active', 'planned', 'closed'),
               CASE WHEN s.status = 'closed' THEN NULL ELSE s.start_date END, s.start_date DESC, s.id`,
    [projectId, statuses],
    conn
  );
}

/** A project's closed sprints, newest first, a page of them, with each one's final snapshot. */
async function closedSprints(projectId, { page, pageSize }) {
  const [count] = await db.query("SELECT COUNT(*) AS total FROM sprints WHERE project_id = ? AND status = 'closed'", [projectId]);
  const items = await db.query(
    `SELECT ${SPRINT_COLUMNS},
            (SELECT x.done_tasks FROM sprint_snapshots x WHERE x.sprint_id = s.id ORDER BY x.snapshot_date DESC LIMIT 1) AS final_done_tasks,
            (SELECT x.done_points FROM sprint_snapshots x WHERE x.sprint_id = s.id ORDER BY x.snapshot_date DESC LIMIT 1) AS final_done_points
       ${SPRINT_FROM}
      WHERE s.project_id = ? AND s.status = 'closed'
      ORDER BY s.closed_at DESC, s.id DESC LIMIT ? OFFSET ?`,
    [projectId, pageSize, (page - 1) * pageSize]
  );
  return { items, total: Number(count.total) || 0 };
}

async function findSprint(id, conn = null, { lock = false } = {}) {
  if (lock) {
    // the sprint's own row alone (MariaDB has no FOR UPDATE OF), then the joined read
    const locked = await db.query('SELECT id FROM sprints WHERE id = ? LIMIT 1 FOR UPDATE', [id], conn);
    if (!locked[0]) return null;
  }
  const rows = await db.query(`SELECT ${SPRINT_COLUMNS} ${SPRINT_FROM} WHERE s.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

/** Is the name taken by another sprint of the project? */
async function nameTaken(projectId, name, exceptId, conn = null) {
  const rows = await db.query('SELECT id FROM sprints WHERE project_id = ? AND name = ? AND id <> ? LIMIT 1', [projectId, name, exceptId || 0], conn);
  return !!rows[0];
}

/**
 * The project's active sprint, read under the project's lock with a locking read: a plain read would see the
 * transaction's first snapshot (taken before the lock, under REPEATABLE READ), so two Starts at once could both see none.
 */
async function activeSprint(projectId, conn = null) {
  const rows = await db.query("SELECT id, name FROM sprints WHERE project_id = ? AND status = 'active' LIMIT 1 FOR UPDATE", [projectId], conn);
  return rows[0] || null;
}

async function insertSprint(f, by, conn) {
  const res = await db.query(
    `INSERT INTO sprints (project_id, name, goal, start_date, end_date, status, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, 'planned', ?, ?)`,
    [f.projectId, f.name, f.goal, f.startDate, f.endDate, by, by],
    conn
  );
  return res.insertId;
}

async function updateSprint(id, f, by, conn) {
  await db.query('UPDATE sprints SET name = ?, goal = ?, start_date = ?, end_date = ?, updated_by = ? WHERE id = ?',
    [f.name, f.goal, f.startDate, f.endDate, by, id], conn);
}

async function startSprint(id, committed, by, conn) {
  await db.query("UPDATE sprints SET status = 'active', committed_tasks = ?, committed_points = ?, updated_by = ? WHERE id = ?",
    [committed.tasks, committed.points, by, id], conn);
}

async function closeSprint(id, by, conn) {
  await db.query("UPDATE sprints SET status = 'closed', closed_at = NOW(), updated_by = ? WHERE id = ?", [by, id], conn);
}

async function deleteSprint(id, conn) {
  await db.query('DELETE FROM sprint_snapshots WHERE sprint_id = ?', [id], conn);
  await db.query('DELETE FROM sprints WHERE id = ?', [id], conn);
}

/** Every active sprint of a project that is not deleted: the daily job snapshots them. */
async function activeSprints(conn = null) {
  return db.query(
    `SELECT s.id, s.name FROM sprints s JOIN projects p ON p.id = s.project_id AND p.deleted_at IS NULL
      WHERE s.status = 'active' ORDER BY s.id`,
    [],
    conn
  );
}

/** The active sprints of the projects a person belongs to (every project's when `userId` is null), soonest end first. */
async function activeSprintsOf(userId) {
  return db.query(
    `SELECT ${SPRINT_COLUMNS} ${SPRINT_FROM}
      WHERE s.status = 'active' AND (? IS NULL OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = s.project_id AND pm.user_id = ?))
      ORDER BY s.end_date, p.name, s.id`,
    [userId, userId]
  );
}

// ---------------------------------------------------------------------------------------------------- tasks

// a task as the sprint rules and the closing record read it
const TASK_ROW = `t.id, t.project_id, t.parent_id, t.sprint_id, t.number, t.title, t.estimate_points, t.assignee_id, t.status_id,
       st.name AS status_name, st.category AS status_category, p.task_prefix`;
const TASK_FROM = `FROM tasks t JOIN projects p ON p.id = t.project_id AND p.deleted_at IS NULL
       JOIN ref_task_status st ON st.id = t.status_id`;

/** A task's own row, locked, with what the sprint rules need. */
async function lockTask(id, conn) {
  const locked = await db.query('SELECT id FROM tasks WHERE id = ? AND deleted_at IS NULL LIMIT 1 FOR UPDATE', [id], conn);
  if (!locked[0]) return null;
  const rows = await db.query(`SELECT ${TASK_ROW} ${TASK_FROM} WHERE t.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

/** A sprint's tasks (not deleted), oldest key first. */
async function tasksOfSprint(sprintId, conn = null) {
  return db.query(`SELECT ${TASK_ROW} ${TASK_FROM} WHERE t.sprint_id = ? AND t.deleted_at IS NULL ORDER BY t.number`, [sprintId], conn);
}

async function setTaskSprint(ids, sprintId, by, conn) {
  if (!ids.length) return;
  await db.query('UPDATE tasks SET sprint_id = ?, updated_by = ? WHERE id IN (?)', [sprintId, by, ids], conn);
}

/** The backlog's count and points: a project's tasks in no sprint (or left in a closed one), not done, not subtasks. */
async function backlogCounts(projectId) {
  const [r] = await db.query(
    `SELECT COUNT(*) AS n, COALESCE(SUM(t.estimate_points), 0) AS pts
       FROM tasks t JOIN ref_task_status st ON st.id = t.status_id
       LEFT JOIN sprints s ON s.id = t.sprint_id
      WHERE t.project_id = ? AND t.deleted_at IS NULL AND t.parent_id IS NULL AND st.category <> 'done'
        AND (t.sprint_id IS NULL OR s.status = 'closed')`,
    [projectId]
  );
  return { tasks: Number(r.n) || 0, points: Number(r.pts) || 0 };
}

// ---------------------------------------------------------------------------------------------------- snapshots

/** A sprint's numbers now: open and done tasks and points, from its tasks. */
async function liveCounts(sprintId, conn = null) {
  const [r] = await db.query(
    `SELECT COALESCE(SUM(st.category <> 'done'), 0) AS open_tasks, COALESCE(SUM(st.category = 'done'), 0) AS done_tasks,
            COALESCE(SUM(IF(st.category <> 'done', t.estimate_points, 0)), 0) AS open_points,
            COALESCE(SUM(IF(st.category = 'done', t.estimate_points, 0)), 0) AS done_points
       FROM tasks t JOIN ref_task_status st ON st.id = t.status_id
      WHERE t.sprint_id = ? AND t.deleted_at IS NULL`,
    [sprintId],
    conn
  );
  return {
    openTasks: Number(r.open_tasks) || 0,
    doneTasks: Number(r.done_tasks) || 0,
    openPoints: Number(r.open_points) || 0,
    donePoints: Number(r.done_points) || 0,
  };
}

/** Writes the day's snapshot, replacing one already written that day (Start and Complete). */
async function writeSnapshot(sprintId, day, c, by, conn) {
  await db.query(
    `INSERT INTO sprint_snapshots (sprint_id, snapshot_date, open_tasks, done_tasks, open_points, done_points, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE open_tasks = VALUES(open_tasks), done_tasks = VALUES(done_tasks),
                             open_points = VALUES(open_points), done_points = VALUES(done_points), updated_by = VALUES(updated_by)`,
    [sprintId, day, c.openTasks, c.doneTasks, c.openPoints, c.donePoints, by, by],
    conn
  );
}

/** Writes the day's snapshot only if there is none yet (the daily job): resolves whether it wrote one. */
async function addSnapshot(sprintId, day, c, conn) {
  const res = await db.query(
    `INSERT IGNORE INTO sprint_snapshots (sprint_id, snapshot_date, open_tasks, done_tasks, open_points, done_points)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [sprintId, day, c.openTasks, c.doneTasks, c.openPoints, c.donePoints],
    conn
  );
  return res.affectedRows > 0;
}

async function snapshots(sprintId, conn = null) {
  return db.query(
    'SELECT snapshot_date, open_tasks, done_tasks, open_points, done_points FROM sprint_snapshots WHERE sprint_id = ? ORDER BY snapshot_date',
    [sprintId],
    conn
  );
}

// ---------------------------------------------------------------------------------------------------- the closing record

async function insertCarryover(sprintId, task, toSprintId, by, conn) {
  await db.query(
    `INSERT INTO sprint_carryovers (sprint_id, task_id, to_sprint_id, title, status_name, points, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [sprintId, task.id, toSprintId, task.title, task.status_name, task.estimate_points, by, by],
    conn
  );
}

async function insertDone(sprintId, task, by, conn) {
  await db.query(
    `INSERT INTO sprint_done_tasks (sprint_id, task_id, title, assignee_id, points, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [sprintId, task.id, task.title, task.assignee_id, task.estimate_points, by, by],
    conn
  );
}

/** A closed sprint's carryovers, as recorded: key, title, status and points then, and where each went. */
async function carryovers(sprintId) {
  return db.query(
    `SELECT c.task_id, c.title, c.status_name, c.points, c.to_sprint_id, ts.name AS to_sprint_name, t.number, p.task_prefix
       FROM sprint_carryovers c
       JOIN tasks t ON t.id = c.task_id
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN sprints ts ON ts.id = c.to_sprint_id
      WHERE c.sprint_id = ? ORDER BY t.number`,
    [sprintId]
  );
}

/** A closed sprint's done tasks, as recorded, with the assignee then (as personDto reads it, under assignee_). */
async function doneTasks(sprintId) {
  return db.query(
    `SELECT d.task_id, d.title, d.points, t.number, p.task_prefix,
            u.id AS assignee_id, u.full_name AS assignee_full_name, u.username AS assignee_username,
            u.photo_file AS assignee_photo_file, u.photo_updated_at AS assignee_photo_updated_at
       FROM sprint_done_tasks d
       JOIN tasks t ON t.id = d.task_id
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN users u ON u.id = d.assignee_id
      WHERE d.sprint_id = ? ORDER BY t.number`,
    [sprintId]
  );
}

/** The sprint after this one in the project: the next planned or active by start date (the report's Next Sprint). */
async function nextSprint(projectId, afterDate, exceptId) {
  const rows = await db.query(
    `SELECT id, name FROM sprints WHERE project_id = ? AND id <> ? AND status <> 'closed' AND start_date >= ?
      ORDER BY start_date, id LIMIT 1`,
    [projectId, exceptId, afterDate]
  );
  return rows[0] || null;
}

module.exports = {
  lockProject,
  projectInfo,
  projectChoices,
  listSprints,
  closedSprints,
  findSprint,
  nameTaken,
  activeSprint,
  insertSprint,
  updateSprint,
  startSprint,
  closeSprint,
  deleteSprint,
  activeSprints,
  activeSprintsOf,
  lockTask,
  tasksOfSprint,
  setTaskSprint,
  backlogCounts,
  liveCounts,
  writeSnapshot,
  addSnapshot,
  snapshots,
  insertCarryover,
  insertDone,
  carryovers,
  doneTasks,
  nextSprint,
};
