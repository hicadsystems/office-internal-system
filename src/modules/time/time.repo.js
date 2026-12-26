'use strict';

/*
 * All SQL of the time module (WP10): time entries and the one running timer a person may have. Parameterised with `?`
 * only; nothing from a request names a column or an order. Membership is never decided here: the service asks
 * projects.service.roleOf; ledProjectIds only lists the projects a person leads, for Team Time's scope.
 *
 * An entry carries its person (as personDto reads it, under person_), its project (projectDto, under project_) and its
 * task's number and title. A deleted task or project keeps its entries: logged time stays true.
 */
const db = require('../../db');

const ENTRY_COLUMNS = `e.id, e.user_id, e.project_id, e.task_id, e.work_date, e.minutes, e.note, e.billable, e.invoice_id,
       e.created_at, e.updated_at,
       u.id AS person_id, u.full_name AS person_full_name, u.username AS person_username,
       u.photo_file AS person_photo_file, u.photo_updated_at AS person_photo_updated_at,
       p.name AS project_name, p.task_prefix AS project_task_prefix, p.logo_file AS project_logo_file,
       p.logo_updated_at AS project_logo_updated_at,
       t.number AS task_number, t.title AS task_title`;
const ENTRY_FROM = `FROM time_entries e
  JOIN users u ON u.id = e.user_id
  JOIN projects p ON p.id = e.project_id
  LEFT JOIN tasks t ON t.id = e.task_id`;
const ORDER = 'ORDER BY e.work_date DESC, u.full_name, e.id DESC';

// ---------------------------------------------------------------------------------------------------- the filters

/**
 * The WHERE of an entry list. f: { userId, personId, projectId, taskId, from, to, billable (true | false | null),
 * q (in the note), unbilled (billable and on no invoice), projectIds (the scope: an array, or null for every project) }.
 */
function entryWhere(f = {}) {
  const where = [];
  const params = [];
  if (f.userId) { where.push('e.user_id = ?'); params.push(f.userId); }
  if (f.personId) { where.push('e.user_id = ?'); params.push(f.personId); }
  if (f.projectId) { where.push('e.project_id = ?'); params.push(f.projectId); }
  if (f.taskId) { where.push('e.task_id = ?'); params.push(f.taskId); }
  if (f.from) { where.push('e.work_date >= ?'); params.push(f.from); }
  if (f.to) { where.push('e.work_date <= ?'); params.push(f.to); }
  if (f.billable === true) where.push('e.billable = 1');
  if (f.billable === false) where.push('e.billable = 0');
  if (f.unbilled) where.push('e.billable = 1 AND e.invoice_id IS NULL');
  if (f.q) { where.push('e.note LIKE ?'); params.push(`%${String(f.q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`); }
  if (Array.isArray(f.projectIds)) {
    if (!f.projectIds.length) where.push('1 = 0');
    else { where.push('e.project_id IN (?)'); params.push(f.projectIds); }
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// ---------------------------------------------------------------------------------------------------- entries

/** Entries, newest day first: paged when `paging` is given, else every row (the export). */
async function listEntries(f, paging = null) {
  const w = entryWhere(f);
  const [{ total }] = await db.query(`SELECT COUNT(*) AS total FROM time_entries e ${w.sql}`, w.params);
  const items = await db.query(
    `SELECT ${ENTRY_COLUMNS} ${ENTRY_FROM} ${w.sql} ${ORDER}${paging ? ' LIMIT ? OFFSET ?' : ''}`,
    paging ? [...w.params, paging.pageSize, (paging.page - 1) * paging.pageSize] : w.params
  );
  return { items, total: Number(total) };
}

/** The numbers of some invoices, as { id: number } (null on a draft): Team Time's export for administrators (WP12). */
async function invoiceNumbers(ids) {
  if (!ids.length) return {};
  const rows = await db.query('SELECT id, number FROM invoices WHERE id IN (?)', [ids]);
  return Object.fromEntries(rows.map((r) => [Number(r.id), r.number]));
}

/** How many entries the filters match (a printout counts first). */
async function countEntries(f) {
  const w = entryWhere(f);
  const [{ total }] = await db.query(`SELECT COUNT(*) AS total FROM time_entries e ${w.sql}`, w.params);
  return Number(total);
}

/** Every entry the filters match, oldest day first (My Time's week, the timesheet). */
async function allEntries(f) {
  const w = entryWhere(f);
  return db.query(`SELECT ${ENTRY_COLUMNS} ${ENTRY_FROM} ${w.sql} ORDER BY e.work_date, e.created_at, e.id`, w.params);
}

/** The minutes the filters match: in all and billable. */
async function sumEntries(f) {
  const w = entryWhere(f);
  const [r] = await db.query(
    `SELECT COUNT(*) AS entries, COALESCE(SUM(e.minutes), 0) AS minutes,
            COALESCE(SUM(CASE WHEN e.billable = 1 THEN e.minutes ELSE 0 END), 0) AS billable
       FROM time_entries e ${w.sql}`,
    w.params
  );
  return { entries: Number(r.entries), minutes: Number(r.minutes), billable: Number(r.billable) };
}

/** Team Time's totals by person: minutes in all and billable, most first. */
async function totalsByPerson(f) {
  const w = entryWhere(f);
  return db.query(
    `SELECT u.id AS person_id, u.full_name AS person_full_name, u.username AS person_username,
            u.photo_file AS person_photo_file, u.photo_updated_at AS person_photo_updated_at,
            SUM(e.minutes) AS minutes, SUM(CASE WHEN e.billable = 1 THEN e.minutes ELSE 0 END) AS billable
       FROM time_entries e JOIN users u ON u.id = e.user_id ${w.sql}
      GROUP BY u.id, u.full_name, u.username, u.photo_file, u.photo_updated_at
      ORDER BY minutes DESC, u.full_name, u.id`,
    w.params
  );
}

/** Team Time's totals by project: minutes in all and billable, most first. */
async function totalsByProject(f) {
  const w = entryWhere(f);
  return db.query(
    `SELECT p.id AS project_id, p.name AS project_name, p.task_prefix AS project_task_prefix,
            p.logo_file AS project_logo_file, p.logo_updated_at AS project_logo_updated_at,
            SUM(e.minutes) AS minutes, SUM(CASE WHEN e.billable = 1 THEN e.minutes ELSE 0 END) AS billable
       FROM time_entries e JOIN projects p ON p.id = e.project_id ${w.sql}
      GROUP BY p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at
      ORDER BY minutes DESC, p.name, p.id`,
    w.params
  );
}

/** One entry with its person, project and task; `lock` locks its row first (a change decides under it). */
async function findEntry(id, conn = null, { lock = false } = {}) {
  if (lock) {
    const locked = await db.query('SELECT id FROM time_entries WHERE id = ? LIMIT 1 FOR UPDATE', [id], conn);
    if (!locked[0]) return null;
  }
  const rows = await db.query(`SELECT ${ENTRY_COLUMNS} ${ENTRY_FROM} WHERE e.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

/** The person's row, locked: every save of their time decides the day's limit under it, so two saves never pass it. */
async function lockUser(userId, conn) {
  const rows = await db.query('SELECT id FROM users WHERE id = ? LIMIT 1 FOR UPDATE', [userId], conn);
  return rows[0] || null;
}

/** The minutes a person has logged on a day, leaving out one entry (the one being changed). */
async function dayMinutes(userId, day, exceptId, conn = null) {
  const [r] = await db.query(
    'SELECT COALESCE(SUM(minutes), 0) AS minutes FROM time_entries WHERE user_id = ? AND work_date = ? AND id <> ?',
    [userId, day, exceptId || 0],
    conn
  );
  return Number(r.minutes);
}

async function insertEntry(f, by, conn) {
  const res = await db.query(
    `INSERT INTO time_entries (user_id, project_id, task_id, work_date, minutes, note, billable, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [f.userId, f.projectId, f.taskId, f.date, f.minutes, f.note, f.billable ? 1 : 0, by, by],
    conn
  );
  return res.insertId;
}

async function updateEntry(id, f, by, conn) {
  await db.query(
    `UPDATE time_entries SET project_id = ?, task_id = ?, work_date = ?, minutes = ?, note = ?, billable = ?, updated_by = ?
      WHERE id = ? AND invoice_id IS NULL`,
    [f.projectId, f.taskId, f.date, f.minutes, f.note, f.billable ? 1 : 0, by, id],
    conn
  );
}

async function deleteEntry(id, conn) {
  await db.query('DELETE FROM time_entries WHERE id = ? AND invoice_id IS NULL', [id], conn);
}

// ---------------------------------------------------------------------------------------------------- a task's time

/** The people who logged time on a task, most first, a page of them: minutes in all and how many entries. */
async function taskPeople(taskId, { page, pageSize }) {
  const [{ total }] = await db.query('SELECT COUNT(DISTINCT user_id) AS total FROM time_entries WHERE task_id = ?', [taskId]);
  const items = await db.query(
    `SELECT u.id AS person_id, u.full_name AS person_full_name, u.username AS person_username,
            u.photo_file AS person_photo_file, u.photo_updated_at AS person_photo_updated_at,
            SUM(e.minutes) AS minutes, COUNT(*) AS entries
       FROM time_entries e JOIN users u ON u.id = e.user_id
      WHERE e.task_id = ?
      GROUP BY u.id, u.full_name, u.username, u.photo_file, u.photo_updated_at
      ORDER BY minutes DESC, u.full_name, u.id
      LIMIT ? OFFSET ?`,
    [taskId, pageSize, (page - 1) * pageSize]
  );
  return { items, total: Number(total) };
}

/** The entries of some people on a task (each person's days on the Time tab), oldest first. */
async function taskEntriesOf(taskId, userIds) {
  if (!userIds.length) return [];
  return db.query(
    'SELECT id, user_id, work_date, minutes, billable, invoice_id FROM time_entries WHERE task_id = ? AND user_id IN (?) ORDER BY work_date, id',
    [taskId, userIds]
  );
}

/** The minutes logged on each of some tasks: { taskId: minutes }; `from` and `to` bound the days when given. */
async function minutesByTask(taskIds, { from = null, to = null } = {}) {
  if (!taskIds.length) return {};
  const where = ['task_id IN (?)'];
  const params = [taskIds];
  if (from) { where.push('work_date >= ?'); params.push(from); }
  if (to) { where.push('work_date <= ?'); params.push(to); }
  const rows = await db.query(`SELECT task_id, SUM(minutes) AS minutes FROM time_entries WHERE ${where.join(' AND ')} GROUP BY task_id`, params);
  return Object.fromEntries(rows.map((r) => [Number(r.task_id), Number(r.minutes)]));
}

// ---------------------------------------------------------------------------------------------------- projects and tasks

/** A project as an entry checks it: not deleted. */
async function projectRow(projectId, conn = null) {
  const rows = await db.query(
    'SELECT id, name, task_prefix, logo_file, logo_updated_at FROM projects WHERE id = ? AND deleted_at IS NULL LIMIT 1',
    [projectId],
    conn
  );
  return rows[0] || null;
}

/** A task as an entry checks it: its project, key and title; not deleted. */
async function taskRow(taskId, conn = null) {
  const rows = await db.query(
    `SELECT t.id, t.project_id, t.number, t.title, p.task_prefix
       FROM tasks t JOIN projects p ON p.id = t.project_id
      WHERE t.id = ? AND t.deleted_at IS NULL LIMIT 1`,
    [taskId],
    conn
  );
  return rows[0] || null;
}

/**
 * The projects a person may log time on, by name: every project not deleted for an administrator (userId null), the
 * projects they are a lead or member of otherwise.
 */
async function projectChoices(userId) {
  if (!userId) {
    return db.query('SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at FROM projects p WHERE p.deleted_at IS NULL ORDER BY p.name, p.id');
  }
  return db.query(
    `SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at
       FROM projects p JOIN project_members m ON m.project_id = p.id AND m.user_id = ?
      WHERE p.deleted_at IS NULL ORDER BY p.name, p.id`,
    [userId]
  );
}

/** A project's tasks, for the Task dropdown: not deleted, the open ones first, then by number. */
async function projectTasks(projectId) {
  return db.query(
    `SELECT t.id, t.number, t.title, p.task_prefix, ts.category
       FROM tasks t JOIN projects p ON p.id = t.project_id JOIN ref_task_status ts ON ts.id = t.status_id
      WHERE t.project_id = ? AND t.deleted_at IS NULL
      ORDER BY CASE WHEN ts.category = 'done' THEN 1 ELSE 0 END, t.number`,
    [projectId]
  );
}

/** The projects a person leads (not deleted): Team Time's scope for a lead. */
async function ledProjectIds(userId) {
  const rows = await db.query(
    `SELECT p.id FROM project_members m JOIN projects p ON p.id = m.project_id AND p.deleted_at IS NULL
      WHERE m.user_id = ? AND m.role = 'lead' ORDER BY p.id`,
    [userId]
  );
  return rows.map((r) => Number(r.id));
}

/** Team Time's Project filter: the projects in the scope (null: every project not deleted, and any that holds time). */
async function teamProjects(projectIds) {
  if (Array.isArray(projectIds)) {
    if (!projectIds.length) return [];
    return db.query('SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at FROM projects p WHERE p.id IN (?) ORDER BY p.name, p.id', [projectIds]);
  }
  return db.query(
    `SELECT p.id, p.name, p.task_prefix, p.logo_file, p.logo_updated_at FROM projects p
      WHERE p.deleted_at IS NULL OR EXISTS (SELECT 1 FROM time_entries e WHERE e.project_id = p.id)
      ORDER BY p.name, p.id`
  );
}

/**
 * Team Time's Person filter: everyone active or with time (null scope), or the people on the projects in the scope and
 * those who logged time on them.
 */
async function teamPeople(projectIds) {
  if (Array.isArray(projectIds)) {
    if (!projectIds.length) return [];
    return db.query(
      `SELECT DISTINCT u.id, u.full_name, u.username, u.photo_file, u.photo_updated_at FROM users u
        WHERE u.id IN (SELECT m.user_id FROM project_members m WHERE m.project_id IN (?))
           OR u.id IN (SELECT e.user_id FROM time_entries e WHERE e.project_id IN (?))
        ORDER BY u.full_name, u.id`,
      [projectIds, projectIds]
    );
  }
  return db.query(
    `SELECT u.id, u.full_name, u.username, u.photo_file, u.photo_updated_at FROM users u
      WHERE u.is_active = 1 OR EXISTS (SELECT 1 FROM time_entries e WHERE e.user_id = u.id)
      ORDER BY u.full_name, u.id`
  );
}

/** A person's name and photo (the timesheet's title and signature). */
async function person(userId) {
  const rows = await db.query('SELECT id, full_name, username, photo_file, photo_updated_at FROM users WHERE id = ? LIMIT 1', [userId]);
  return rows[0] || null;
}

// ---------------------------------------------------------------------------------------------------- the timer

const TIMER_COLUMNS = `tm.id, tm.user_id, tm.project_id, tm.task_id, tm.note, tm.started_at,
       p.name AS project_name, p.task_prefix AS project_task_prefix, p.logo_file AS project_logo_file,
       p.logo_updated_at AS project_logo_updated_at, t.number AS task_number, t.title AS task_title`;

/** A person's running timer, or null; `lock` locks it (Stop decides under it). */
async function findTimer(userId, conn = null, { lock = false } = {}) {
  if (lock) {
    const locked = await db.query('SELECT id FROM time_timers WHERE user_id = ? LIMIT 1 FOR UPDATE', [userId], conn);
    if (!locked[0]) return null;
  }
  const rows = await db.query(
    `SELECT ${TIMER_COLUMNS} FROM time_timers tm JOIN projects p ON p.id = tm.project_id LEFT JOIN tasks t ON t.id = tm.task_id
      WHERE tm.user_id = ? LIMIT 1`,
    [userId],
    conn
  );
  return rows[0] || null;
}

async function insertTimer(f, by, conn) {
  const res = await db.query(
    'INSERT INTO time_timers (user_id, project_id, task_id, note, started_at, created_by, updated_by) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), ?, ?)',
    [f.userId, f.projectId, f.taskId, f.note, by, by],
    conn
  );
  return res.insertId;
}

async function deleteTimer(id, conn) {
  await db.query('DELETE FROM time_timers WHERE id = ?', [id], conn);
}

/** The database's time now (UTC): the timer's elapsed minutes are counted from it, never from a browser's clock. */
async function utcNow(conn = null) {
  const [r] = await db.query('SELECT UTC_TIMESTAMP() AS now', [], conn);
  return r.now;
}

module.exports = {
  entryWhere,
  listEntries, invoiceNumbers,
  countEntries,
  allEntries,
  sumEntries,
  totalsByPerson,
  totalsByProject,
  findEntry,
  lockUser,
  dayMinutes,
  insertEntry,
  updateEntry,
  deleteEntry,
  taskPeople,
  taskEntriesOf,
  minutesByTask,
  projectRow,
  taskRow,
  projectChoices,
  projectTasks,
  ledProjectIds,
  teamProjects,
  teamPeople,
  person,
  findTimer,
  insertTimer,
  deleteTimer,
  utcNow,
};
