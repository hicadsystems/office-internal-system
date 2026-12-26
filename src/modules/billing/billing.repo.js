'use strict';

/*
 * All SQL of the billing module (WP11). Parameterised with `?` only; nothing from a request names a column or an order.
 *
 * Money: the pool answers a DECIMAL as a JavaScript number, so no amount is ever selected as it is. MINOR(x) casts it to
 * whole minor units in SQL, and every amount written is the text money.toDecimal gives.
 */
const db = require('../../db');
const { toDecimal } = require('./billing.money');

const MINOR = (expr) => `CAST(ROUND((${expr}) * 100) AS SIGNED)`;
const like = (s) => `%${String(s).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const PERSON = (alias, prefix) => `${alias}.id AS ${prefix}id, ${alias}.full_name AS ${prefix}full_name, ${alias}.username AS ${prefix}username,
       ${alias}.photo_file AS ${prefix}photo_file, ${alias}.photo_updated_at AS ${prefix}photo_updated_at`;
const PROJECT = `p.id AS project_id, p.name AS project_name, p.task_prefix AS project_task_prefix, p.logo_file AS project_logo_file,
       p.logo_updated_at AS project_logo_updated_at`;

// ---------------------------------------------------------------------------------------------------- invoices

const PAID = '(SELECT invoice_id, SUM(amount) AS paid FROM invoice_payments GROUP BY invoice_id)';
const INVOICE_FROM = `FROM invoices i
  JOIN clients c ON c.id = i.client_id
  LEFT JOIN projects p ON p.id = i.project_id
  LEFT JOIN billing_clients b ON b.client_id = i.client_id
  LEFT JOIN ${PAID} y ON y.invoice_id = i.id`;
const INVOICE_COLUMNS = `i.id, i.number, i.client_id, c.name AS client_name, i.period_from, i.period_to, i.status, i.issue_date, i.due_date,
       i.currency, ${MINOR('i.tax_rate')} AS tax_bp, ${MINOR('i.subtotal')} AS subtotal, ${MINOR('i.tax')} AS tax, ${MINOR('i.total')} AS total,
       ${MINOR('COALESCE(y.paid, 0)')} AS paid, i.bill_to, i.company_details, i.payment_details, i.void_reason, i.voided_on,
       b.bill_to AS client_bill_to, b.invoice_email AS client_email, ${PROJECT}`;

// what is worked out from the payments and the due date, never stored; `today` is the company's
const OWED = "i.status = 'issued' AND i.total > COALESCE(y.paid, 0)";
const STATES = {
  draft: { sql: "i.status = 'draft'", days: 0 },
  void: { sql: "i.status = 'void'", days: 0 },
  paid: { sql: "i.status = 'issued' AND i.total <= COALESCE(y.paid, 0)", days: 0 },
  overdue: { sql: `${OWED} AND i.due_date < ?`, days: 1 },
  part_paid: { sql: `${OWED} AND i.due_date >= ? AND COALESCE(y.paid, 0) > 0`, days: 1 },
  issued: { sql: `${OWED} AND i.due_date >= ? AND COALESCE(y.paid, 0) = 0`, days: 1 },
  outstanding: { sql: OWED, days: 0 },
};
// a draft has no issue date yet: it counts in the year it was made
const YEAR_OF = 'YEAR(COALESCE(i.issue_date, i.created_at))';

/** f: { clientId, state (a key of STATES), year, q (number or client), from, to (issue dates), issuedOnly } */
function invoiceWhere(f, today) {
  const where = [];
  const params = [];
  if (f.clientId) { where.push('i.client_id = ?'); params.push(f.clientId); }
  for (const key of [f.state, f.filter]) {
    if (!key) continue;
    where.push(`(${STATES[key].sql})`);
    if (STATES[key].days) params.push(today);
  }
  if (f.year) { where.push(`${YEAR_OF} = ?`); params.push(f.year); }
  if (f.from) { where.push('i.issue_date >= ?'); params.push(f.from); }
  if (f.to) { where.push('i.issue_date <= ?'); params.push(f.to); }
  if (f.issuedOnly) where.push("i.status <> 'draft'");
  if (f.q) { where.push('(i.number LIKE ? OR c.name LIKE ?)'); params.push(like(f.q), like(f.q)); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

async function countInvoices(f, today) {
  const w = invoiceWhere(f, today);
  const [{ total }] = await db.query(`SELECT COUNT(*) AS total ${INVOICE_FROM} ${w.sql}`, w.params);
  return Number(total);
}

/** Drafts first, then the newest issued: paged when `paging` is given, else every row (the export). */
async function listInvoices(f, today, paging = null) {
  const w = invoiceWhere(f, today);
  return db.query(
    `SELECT ${INVOICE_COLUMNS} ${INVOICE_FROM} ${w.sql}
      ORDER BY CASE WHEN i.status = 'draft' THEN 0 ELSE 1 END, i.issue_date DESC, i.id DESC${paging ? ' LIMIT ? OFFSET ?' : ''}`,
    paging ? [...w.params, paging.pageSize, (paging.page - 1) * paging.pageSize] : w.params
  );
}

/** Every invoice the filters match, in the order they were issued (the billing report; not paged). */
async function allInvoices(f, today) {
  const w = invoiceWhere(f, today);
  return db.query(`SELECT ${INVOICE_COLUMNS} ${INVOICE_FROM} ${w.sql} ORDER BY i.issue_date, i.id`, w.params);
}

async function findInvoice(id, conn = null) {
  const rows = await db.query(`SELECT ${INVOICE_COLUMNS} ${INVOICE_FROM} WHERE i.id = ? LIMIT 1`, [id], conn);
  return rows[0] || null;
}

/** The invoice's row, locked: every change of an invoice decides under it, and it is the transaction's first read. */
async function lockInvoice(id, conn) {
  const rows = await db.query('SELECT id, status, client_id, project_id, period_from, period_to FROM invoices WHERE id = ? LIMIT 1 FOR UPDATE', [id], conn);
  return rows[0] || null;
}

/** What is owed and overdue in all, and what was paid between two days. */
async function figures(today, monthStart, monthEnd) {
  const [owed] = await db.query(
    `SELECT ${MINOR('COALESCE(SUM(i.total - COALESCE(y.paid, 0)), 0)')} AS outstanding,
            ${MINOR('COALESCE(SUM(CASE WHEN i.due_date < ? THEN i.total - COALESCE(y.paid, 0) ELSE 0 END), 0)')} AS overdue
       FROM invoices i LEFT JOIN ${PAID} y ON y.invoice_id = i.id WHERE ${OWED}`,
    [today]
  );
  const [paid] = await db.query(`SELECT ${MINOR('COALESCE(SUM(amount), 0)')} AS paid FROM invoice_payments WHERE paid_on BETWEEN ? AND ?`, [monthStart, monthEnd]);
  return { outstanding: Number(owed.outstanding), overdue: Number(owed.overdue), paidThisMonth: Number(paid.paid) };
}

async function invoiceYears() {
  const rows = await db.query(`SELECT DISTINCT ${YEAR_OF} AS year FROM invoices i ORDER BY year DESC`);
  return rows.map((r) => Number(r.year));
}

async function insertInvoice(f, by, conn) {
  const res = await db.query(
    'INSERT INTO invoices (client_id, project_id, period_from, period_to, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?)',
    [f.clientId, f.projectId, f.from, f.to, by, by],
    conn
  );
  return res.insertId;
}

/** Issue: the number, the dates, the totals and what is printed, once, on a draft only. */
async function issueInvoice(id, f, by, conn) {
  const res = await db.query(
    `UPDATE invoices SET status = 'issued', number = ?, issue_date = ?, due_date = ?, currency = ?, tax_rate = ?, subtotal = ?, tax = ?, total = ?,
            bill_to = ?, company_details = ?, payment_details = ?, updated_by = ?
      WHERE id = ? AND status = 'draft'`,
    [f.number, f.issueDate, f.dueDate, f.currency, toDecimal(f.taxBp), toDecimal(f.subtotal), toDecimal(f.tax), toDecimal(f.total),
      f.billTo, f.company, f.payment, by, id],
    conn
  );
  return res.affectedRows === 1;
}

async function voidInvoice(id, reason, day, by, conn) {
  await db.query("UPDATE invoices SET status = 'void', void_reason = ?, voided_on = ?, updated_by = ? WHERE id = ? AND status = 'issued'", [reason, day, by, id], conn);
}

/** A draft and its fixed lines; its time must have been released first (the foreign key refuses otherwise). */
async function deleteDraft(id, conn) {
  await db.query('DELETE FROM invoice_lines WHERE invoice_id = ?', [id], conn);
  await db.query("DELETE FROM invoices WHERE id = ? AND status = 'draft'", [id], conn);
}

/**
 * The year's next number. The upsert makes the year's row and takes its exclusive lock at once (a plain INSERT IGNORE
 * would take a shared one, and two Issues at once would wait on each other), then SELECT ... FOR UPDATE reads it.
 */
async function takeNumber(year, by, conn) {
  await db.query('INSERT INTO invoice_sequences (year, last_number, created_by) VALUES (?, 0, ?) ON DUPLICATE KEY UPDATE last_number = last_number', [year, by], conn);
  const [r] = await db.query('SELECT last_number FROM invoice_sequences WHERE year = ? FOR UPDATE', [year], conn);
  const next = Number(r.last_number) + 1;
  await db.query('UPDATE invoice_sequences SET last_number = ?, updated_by = ? WHERE year = ?', [next, by, year], conn);
  return next;
}

/** The number Issue would give now (for its confirmation only: Issue takes its own). */
async function peekNumber(year) {
  const rows = await db.query('SELECT last_number FROM invoice_sequences WHERE year = ?', [year]);
  return (rows[0] ? Number(rows[0].last_number) : 0) + 1;
}

// ---------------------------------------------------------------------------------------------------- lines

async function lines(invoiceId, conn = null) {
  return db.query(
    `SELECT l.id, l.kind, l.description, l.quantity, l.minutes, ${MINOR('l.unit_price')} AS unit_price, ${MINOR('l.amount')} AS amount, l.user_id,
            ${PROJECT}, (SELECT COUNT(*) FROM time_entries e WHERE e.invoice_line_id = l.id) AS entries
       FROM invoice_lines l LEFT JOIN projects p ON p.id = l.project_id
      WHERE l.invoice_id = ? ORDER BY l.sort_order, l.id`,
    [invoiceId],
    conn
  );
}

async function insertLine(invoiceId, l, by, conn) {
  const res = await db.query(
    `INSERT INTO invoice_lines (invoice_id, sort_order, kind, description, quantity, minutes, unit_price, amount, user_id, project_id, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [invoiceId, l.sortOrder, l.kind, l.description, l.quantity ?? null, l.minutes ?? null, toDecimal(l.unitPrice), toDecimal(l.amount), l.userId ?? null, l.projectId ?? null, by, by],
    conn
  );
  return res.insertId;
}

async function setLineOrder(id, sortOrder, conn) {
  await db.query('UPDATE invoice_lines SET sort_order = ? WHERE id = ?', [sortOrder, id], conn);
}

async function deleteLine(invoiceId, lineId, conn) {
  await db.query('DELETE FROM invoice_lines WHERE id = ? AND invoice_id = ?', [lineId, invoiceId], conn);
}

// ---------------------------------------------------------------------------------------------------- time on an invoice

const ENTRY_COLUMNS = `e.id, e.user_id, e.work_date, e.minutes, e.note, e.billable, e.invoice_id, e.invoice_line_id, t.number AS task_number,
       ${PERSON('u', 'person_')}, ${PROJECT}, p.client_id`;
const ENTRY_FROM = `FROM time_entries e JOIN users u ON u.id = e.user_id JOIN projects p ON p.id = e.project_id LEFT JOIN tasks t ON t.id = e.task_id`;
const ENTRY_ORDER = 'ORDER BY p.name, p.id, u.full_name, u.id, e.work_date, e.id';

/** The time on an invoice, in the order of its lines. */
async function entriesOn(invoiceId, conn = null) {
  return db.query(`SELECT ${ENTRY_COLUMNS} ${ENTRY_FROM} WHERE e.invoice_id = ? ${ENTRY_ORDER}`, [invoiceId], conn);
}

// a client's (and one project's) billable time of a period on no invoice
const FREE = 'p.client_id = ? AND (? IS NULL OR e.project_id = ?) AND e.work_date BETWEEN ? AND ? AND e.billable = 1 AND e.invoice_id IS NULL';
const freeParams = (inv) => [inv.client_id, inv.project_id, inv.project_id, inv.period_from, inv.period_to];

async function freeEntries(inv) {
  return db.query(`SELECT ${ENTRY_COLUMNS} ${ENTRY_FROM} WHERE ${FREE} ORDER BY u.full_name, u.id, e.work_date, e.id`, freeParams(inv));
}

/** The ids Add Time may still attach, their rows locked: two invoices never take the same entry. */
async function lockFree(inv, ids, conn) {
  const projects = await db.query('SELECT id FROM projects WHERE client_id = ? AND (? IS NULL OR id = ?)', [inv.client_id, inv.project_id, inv.project_id], conn);
  if (!projects.length || (ids && !ids.length)) return [];
  return db.query(
    `SELECT id, minutes FROM time_entries
      WHERE project_id IN (?) AND work_date BETWEEN ? AND ? AND billable = 1 AND invoice_id IS NULL ${ids ? 'AND id IN (?)' : ''} FOR UPDATE`,
    [projects.map((p) => p.id), inv.period_from, inv.period_to, ...(ids ? [ids] : [])],
    conn
  );
}

/** Of some entries, those already on an invoice. */
async function invoicedAmong(ids, conn) {
  const rows = await db.query('SELECT COUNT(*) AS n FROM time_entries WHERE id IN (?) AND invoice_id IS NOT NULL', [ids], conn);
  return Number(rows[0].n);
}

async function attach(invoiceId, ids, conn) {
  if (ids.length) await db.query('UPDATE time_entries SET invoice_id = ? WHERE id IN (?) AND invoice_id IS NULL', [invoiceId, ids], conn);
}

/** Releases some of an invoice's time (every entry without `ids`): it may be changed and invoiced again. */
async function release(invoiceId, ids, conn) {
  if (ids && !ids.length) return 0;
  const res = await db.query(
    `UPDATE time_entries SET invoice_id = NULL, invoice_line_id = NULL WHERE invoice_id = ? ${ids ? 'AND id IN (?)' : ''}`,
    ids ? [invoiceId, ids] : [invoiceId],
    conn
  );
  return res.affectedRows;
}

async function setEntryLine(ids, lineId, conn) {
  await db.query('UPDATE time_entries SET invoice_line_id = ? WHERE id IN (?)', [lineId, ids], conn);
}

/** Every billable entry on no invoice, of one client or project when given (the billing report). */
async function unbilledEntries(clientId) {
  return db.query(
    `SELECT e.id, e.user_id, e.work_date, e.minutes, e.project_id, p.name AS project_name, p.client_id, c.name AS client_name
       FROM time_entries e JOIN projects p ON p.id = e.project_id JOIN clients c ON c.id = p.client_id
      WHERE e.billable = 1 AND e.invoice_id IS NULL AND (? IS NULL OR p.client_id = ?)
      ORDER BY c.name, c.id, p.name, p.id, e.id`,
    [clientId, clientId]
  );
}

// ---------------------------------------------------------------------------------------------------- payments

const PAYMENT_COLUMNS = `y.id, y.invoice_id, y.paid_on, ${MINOR('y.amount')} AS amount, y.reference, m.name AS method_name`;

async function countPayments(invoiceId, conn = null) {
  const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM invoice_payments WHERE invoice_id = ?', [invoiceId], conn);
  return Number(n);
}

async function payments(invoiceId, page = null) {
  return db.query(
    `SELECT ${PAYMENT_COLUMNS} FROM invoice_payments y JOIN ref_payment_method m ON m.id = y.method_id
      WHERE y.invoice_id = ? ORDER BY y.paid_on, y.id ${page ? 'LIMIT ? OFFSET ?' : ''}`,
    page ? [invoiceId, page.pageSize, (page.page - 1) * page.pageSize] : [invoiceId]
  );
}

/** Every payment of the invoices the filters match, by date (the export). */
async function paymentsOfInvoices(f, today) {
  const w = invoiceWhere(f, today);
  return db.query(
    `SELECT x.paid_on, ${MINOR('x.amount')} AS amount, x.reference, m.name AS method_name, i.number, i.currency ${INVOICE_FROM}
       JOIN invoice_payments x ON x.invoice_id = i.id JOIN ref_payment_method m ON m.id = x.method_id
       ${w.sql} ORDER BY x.paid_on, x.id`,
    w.params
  );
}

async function findPayment(invoiceId, id, conn) {
  const rows = await db.query(
    `SELECT ${PAYMENT_COLUMNS} FROM invoice_payments y JOIN ref_payment_method m ON m.id = y.method_id WHERE y.id = ? AND y.invoice_id = ? LIMIT 1`,
    [id, invoiceId],
    conn
  );
  return rows[0] || null;
}

async function insertPayment(invoiceId, f, by, conn) {
  const res = await db.query(
    'INSERT INTO invoice_payments (invoice_id, paid_on, amount, method_id, reference, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [invoiceId, f.date, toDecimal(f.amount), f.methodId, f.reference, by, by],
    conn
  );
  return res.insertId;
}

async function deletePayment(id, conn) {
  await db.query('DELETE FROM invoice_payments WHERE id = ?', [id], conn);
}

async function activeMethod(id, conn = null) {
  const rows = await db.query('SELECT id, name FROM ref_payment_method WHERE id = ? AND is_active = 1 LIMIT 1', [id], conn);
  return rows[0] || null;
}

// ---------------------------------------------------------------------------------------------------- the history

const HISTORY = `((h.table_name = 'invoices' AND h.record_id = ? AND h.action IN ('INSERT', 'ISSUE', 'EMAIL', 'VOID'))
  OR (h.table_name = 'invoice_payments' AND h.record_id LIKE ? AND h.action IN ('INSERT', 'DELETE')))`;

/** What happened to an invoice, newest first, a page of it, read from the audit trail. */
async function history(invoiceId, { page, pageSize }) {
  const params = [String(invoiceId), `${invoiceId}/%`];
  const [{ total }] = await db.query(`SELECT COUNT(*) AS total FROM audit_trail h WHERE ${HISTORY}`, params);
  const items = await db.query(
    `SELECT h.id, h.created_at, h.username, h.action, h.table_name, h.changes, ${PERSON('u', 'person_')}
       FROM audit_trail h LEFT JOIN users u ON u.id = h.user_id WHERE ${HISTORY} ORDER BY h.created_at DESC, h.id DESC LIMIT ? OFFSET ?`,
    [...params, pageSize, (page - 1) * pageSize]
  );
  return { items, total: Number(total) };
}

// ---------------------------------------------------------------------------------------------------- clients and rates

async function client(id, conn = null) {
  const rows = await db.query(
    'SELECT c.id, c.name, b.id AS details_id, b.bill_to, b.invoice_email FROM clients c LEFT JOIN billing_clients b ON b.client_id = c.id WHERE c.id = ? LIMIT 1',
    [id],
    conn
  );
  return rows[0] || null;
}

async function lockClient(id, conn) {
  const rows = await db.query('SELECT id FROM clients WHERE id = ? LIMIT 1 FOR UPDATE', [id], conn);
  return rows[0] || null;
}

async function listClients(page = null) {
  return db.query(
    `SELECT c.id, c.name, b.id AS details_id, b.bill_to, b.invoice_email FROM clients c LEFT JOIN billing_clients b ON b.client_id = c.id
      ORDER BY c.name, c.id ${page ? 'LIMIT ? OFFSET ?' : ''}`,
    page ? [page.pageSize, (page.page - 1) * page.pageSize] : []
  );
}

async function countClients() {
  const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM clients');
  return Number(n);
}

/** The projects of some clients that are not deleted, by name. */
async function projectsOf(clientIds, conn = null) {
  if (!clientIds.length) return [];
  return db.query('SELECT p.id, p.name, p.client_id, p.task_prefix, p.logo_file, p.logo_updated_at FROM projects p WHERE p.client_id IN (?) AND p.deleted_at IS NULL ORDER BY p.name, p.id', [clientIds], conn);
}

/** Who a project may have a rate for: its leads and members, and anyone who logged time on it. */
async function projectPeople(projectIds) {
  if (!projectIds.length) return [];
  return db.query(
    `SELECT x.project_id, u.id, u.full_name, u.username FROM (
        SELECT project_id, user_id FROM project_members WHERE project_id IN (?)
        UNION SELECT project_id, user_id FROM time_entries WHERE project_id IN (?)
      ) x JOIN users u ON u.id = x.user_id ORDER BY u.full_name, u.id`,
    [projectIds, projectIds]
  );
}

async function saveDetails(clientId, f, by, conn) {
  await db.query(
    `INSERT INTO billing_clients (client_id, bill_to, invoice_email, created_by, updated_by) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE bill_to = VALUES(bill_to), invoice_email = VALUES(invoice_email), updated_by = VALUES(updated_by)`,
    [clientId, f.billTo, f.email, by, by],
    conn
  );
}

/** Every rate of some clients: their own, their projects' and the people's on those projects, newest first. */
async function ratesOf(clientIds, conn = null) {
  if (!clientIds.length) return [];
  return db.query(
    `SELECT r.id, COALESCE(r.client_id, p.client_id) AS owner_id, r.client_id, r.project_id, r.user_id, ${MINOR('r.hourly_rate')} AS rate, r.valid_from,
            p.name AS project_name, p.task_prefix AS project_task_prefix, p.logo_file AS project_logo_file, p.logo_updated_at AS project_logo_updated_at,
            u.id AS person_id, u.full_name AS person_full_name, u.username AS person_username, u.photo_file AS person_photo_file, u.photo_updated_at AS person_photo_updated_at
       FROM billing_rates r LEFT JOIN projects p ON p.id = r.project_id LEFT JOIN users u ON u.id = r.user_id
      WHERE r.client_id IN (?) OR p.client_id IN (?)
      ORDER BY r.valid_from DESC, r.id DESC`,
    [clientIds, clientIds],
    conn
  );
}

async function findRate(f, conn) {
  const rows = await db.query(
    `SELECT id, ${MINOR('hourly_rate')} AS rate FROM billing_rates WHERE client_id <=> ? AND project_id <=> ? AND user_id <=> ? AND valid_from = ? LIMIT 1`,
    [f.clientId, f.projectId, f.userId, f.from],
    conn
  );
  return rows[0] || null;
}

async function insertRate(f, by, conn) {
  const res = await db.query(
    'INSERT INTO billing_rates (client_id, project_id, user_id, hourly_rate, valid_from, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [f.clientId, f.projectId, f.userId, toDecimal(f.rate), f.from, by, by],
    conn
  );
  return res.insertId;
}

async function updateRate(id, rate, by, conn) {
  await db.query('UPDATE billing_rates SET hourly_rate = ?, updated_by = ? WHERE id = ?', [toDecimal(rate), by, id], conn);
}

// ---------------------------------------------------------------------------------------------------- the daily job

/** The invoices with a balance whose due date is from one day up to (not on) another. */
async function owedDueBetween(from, before, conn) {
  return db.query(
    `SELECT ${INVOICE_COLUMNS} ${INVOICE_FROM} WHERE ${OWED} AND i.due_date >= ? AND i.due_date < ? ORDER BY i.due_date, i.id`,
    [from, before],
    conn
  );
}

/** The last day before `today` on which a job finished, or null. */
async function lastRun(jobName, today, conn) {
  const [r] = await db.query("SELECT DATE_FORMAT(MAX(run_date), '%Y-%m-%d') AS day FROM job_runs WHERE job_name = ? AND status = 'done' AND run_date < ?", [jobName, today], conn);
  return r.day || null;
}

/** The active administrators with an e-mail address. */
async function administrators(conn = null) {
  return db.query(
    `SELECT u.id, u.username, u.full_name, u.email FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.full_access = 1 AND u.is_active = 1 AND u.email IS NOT NULL AND u.email <> ''`,
    [],
    conn
  );
}

module.exports = {
  countInvoices, listInvoices, allInvoices, findInvoice, lockInvoice, figures, invoiceYears, insertInvoice, issueInvoice, voidInvoice, deleteDraft,
  takeNumber, peekNumber, lines, insertLine, setLineOrder, deleteLine,
  entriesOn, freeEntries, lockFree, invoicedAmong, attach, release, setEntryLine, unbilledEntries,
  countPayments, payments, paymentsOfInvoices, findPayment, insertPayment, deletePayment, activeMethod, history,
  client, lockClient, listClients, countClients, projectsOf, projectPeople, saveDetails, ratesOf, findRate, insertRate, updateRate,
  owedDueBetween, lastRun, administrators,
};
