'use strict';

/*
 * Invoices (WP11; screen billing.invoices): the rules. Billing is the Administrator's alone: the privileges, granted to no
 * other role, are the only gate, so there is no record rule by person here.
 *
 *   - A draft bills one client (one of its projects, or all of them) for a period. Its time is the client's billable entries
 *     in that period on no other invoice: attaching one sets its invoice_id, which locks it (time.service refuses any change).
 *     Its time lines are worked out whenever it is read: one a person, project and rate, the minutes × the rate ÷ 60, rounded
 *     once, half up. Its fixed lines are rows. Removing a line or an entry, or deleting the draft, releases the time.
 *   - Issue, in one transaction under a lock on the invoice: every entry must have a rate (409 NO_RATE names those without);
 *     the year's next number from invoice_sequences; the dates; the time lines written as rows; the currency, the tax rate,
 *     the totals and the printed details frozen. An issued invoice never changes (409 NOT_A_DRAFT for every draft's action).
 *   - Void, with a reason: the number and the lines stay, no payment is taken, the time is released. An invoice with payments
 *     is not voided until they are removed (409 HAS_PAYMENTS), so money received is never on an invoice nobody counts.
 *   - A payment is above zero, not in the future and never more than the balance, decided under the same lock.
 *   - Paid, part paid and overdue are worked out from the payments and the due date, never stored. "Today" is the company's.
 *   - E-mail Invoice sends the PDF to the client's address, which the request must name: the one the person confirmed. A send
 *     that fails changes nothing (502 MAIL_FAILED).
 *
 * Every write runs in one transaction with its audit row: invoices '<id>', invoice_lines '<invoiceId>/<lineId>' and
 * invoice_payments '<invoiceId>/<paymentId>'. An invoice's History is read from those rows.
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const mail = require('../../shared/mail');
const printouts = require('../../shared/printouts');
const settings = require('../../shared/settings');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { AppError, validationError, notFound, conflict } = require('../../shared/errors');
const money = require('./billing.money');
const { text, idOf, dmy, hm, hoursText, addDays, dateOf, amountOf, config, pickRate } = require('./billing.common');
const { invoiceMail } = require('./billing.mail');
const repo = require('./billing.repo');

const STATE_LABEL = { draft: 'Draft', issued: 'Issued', part_paid: 'Part Paid', paid: 'Paid', overdue: 'Overdue', void: 'Void' };
const MAX_QUANTITY = 1000000;
const today = () => printouts.todayIso();

const pageOut = (items, total, p, extra = {}) => ({ items, total, page: p.page, pageSize: p.pageSize, totalPages: Math.max(1, Math.ceil(total / p.pageSize)), ...extra });
const entriesText = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

// ---------------------------------------------------------------------------------------------------- working out

/** draft, issued, part_paid, paid, overdue or void. */
function stateOf(inv, day) {
  if (inv.status !== 'issued') return inv.status;
  const balance = Number(inv.total) - Number(inv.paid);
  if (balance <= 0) return 'paid';
  if (inv.due_date < day) return 'overdue';
  return Number(inv.paid) > 0 ? 'part_paid' : 'issued';
}

const lineText = (projectName, personName, minutes) => `${projectName}: ${personName}, ${hoursText(minutes)}`;
const nameOf = (e) => e.person_full_name || e.person_username;

/** Time as lines: one a person, project and rate, in the order the entries come. A line with no rate has no amount. */
function timeLines(entries, rates, clientId, defaultRate) {
  const byKey = new Map();
  for (const e of entries) {
    const rate = pickRate(rates, { ...e, client_id: clientId }, defaultRate);
    const key = `t${e.user_id}-${e.project_id}-${rate === null ? 'none' : rate}`;
    if (!byKey.has(key)) byKey.set(key, { key, kind: 'time', userId: Number(e.user_id), projectId: Number(e.project_id), first: e, minutes: 0, unitPrice: rate, entries: [] });
    const l = byKey.get(key);
    l.minutes += Number(e.minutes);
    l.entries.push(e);
  }
  return [...byKey.values()].map((l) => ({
    ...l,
    description: lineText(l.first.project_name, nameOf(l.first), l.minutes),
    quantity: null,
    amount: l.unitPrice === null ? null : money.amountFor(l.minutes, l.unitPrice),
    entryCount: l.entries.length,
    project: projectDto(l.first, { prefix: 'project_' }),
  }));
}

const storedLine = (l) => ({
  key: `l${l.id}`,
  id: l.id,
  kind: l.kind,
  description: l.description,
  quantity: l.quantity === null ? null : Number(l.quantity),
  minutes: l.minutes === null ? null : Number(l.minutes),
  unitPrice: Number(l.unit_price),
  amount: Number(l.amount),
  entryCount: Number(l.entries),
  project: projectDto(l, { prefix: 'project_' }),
});

/** A draft's lines (its time, then its fixed lines), priced now. */
async function draftLines(inv, cfg, conn = null) {
  const [entries, rates, fixed] = [await repo.entriesOn(inv.id, conn), await repo.ratesOf([inv.client_id], conn), await repo.lines(inv.id, conn)];
  return [...timeLines(entries, rates, inv.client_id, cfg.defaultRate), ...fixed.map(storedLine)];
}

function totalsOf(lines, taxBp) {
  const subtotal = lines.reduce((a, l) => a + (l.amount || 0), 0);
  const tax = money.taxOn(subtotal, taxBp);
  return { subtotal, tax, total: subtotal + tax };
}

/** An invoice's totals: a draft's worked out now, an issued one's as frozen. */
async function totals(inv, cfg) {
  if (inv.status === 'draft') return totalsOf(await draftLines(inv, cfg), cfg.taxBp);
  return { subtotal: Number(inv.subtotal), tax: Number(inv.tax), total: Number(inv.total) };
}

// ---------------------------------------------------------------------------------------------------- reading

/** The list's filters from the query. `filter` is the dashboard's link: outstanding or overdue. */
function parseFilters(query) {
  const errors = {};
  const f = {
    clientId: idOf(query.clientId),
    state: Object.prototype.hasOwnProperty.call(STATE_LABEL, query.status) ? query.status : null,
    filter: ['outstanding', 'overdue'].includes(query.filter) ? query.filter : null,
    year: /^\d{4}$/.test(String(query.year || '')) ? Number(query.year) : null,
    q: text(query.q, 100),
    from: query.from ? dateOf(query.from, 'from', errors) : null,
    to: query.to ? dateOf(query.to, 'to', errors) : null,
  };
  if (f.from && f.to && f.to < f.from) errors.to = 'On or after the from date.';
  if (Object.keys(errors).length) throw validationError('Check the dates.', errors);
  return f;
}

/** What the page and New Invoice need: every client (and whether it has billing details), their projects, the years. */
async function meta() {
  const [clients, years, cfg, day] = [await repo.listClients(), await repo.invoiceYears(), await config(), await today()];
  const projects = await repo.projectsOf(clients.map((c) => c.id));
  return {
    clients: clients.map((c) => ({
      id: c.id, name: c.name, hasDetails: !!c.details_id,
      projects: projects.filter((p) => Number(p.client_id) === Number(c.id)).map((p) => projectDto(p)),
    })),
    years,
    currency: cfg.currency,
    today: day,
  };
}

/** An invoice as a row of the list. */
async function rowDto(r, cfg, day) {
  const t = await totals(r, cfg);
  return {
    id: r.id,
    number: r.number,
    client: { id: r.client_id, name: r.client_name },
    project: projectDto(r, { prefix: 'project_' }),
    state: stateOf(r, day),
    issueDate: r.issue_date,
    dueDate: r.due_date,
    currency: r.currency || cfg.currency,
    total: t.total,
    balance: r.status === 'issued' ? t.total - Number(r.paid) : null,
  };
}

/** Every invoice the list's filters match, with what was paid (the export, WP12; not paged). */
async function exportList(query) {
  const f = parseFilters(query);
  const [day, cfg] = [await today(), await config()];
  const items = [];
  for (const r of await repo.listInvoices(f, day)) {
    const row = await rowDto(r, cfg, day);
    items.push({ ...row, stateLabel: STATE_LABEL[row.state], paid: r.status === 'issued' ? Number(r.paid) : null });
  }
  return items;
}

/** Every payment of those invoices, by date (Export Payments, WP12; not paged). */
async function exportPaymentList(query) {
  return (await repo.paymentsOfInvoices(parseFilters(query), await today())).map((p) => ({
    invoice: p.number, date: p.paid_on, currency: p.currency, amount: Number(p.amount), method: p.method_name, reference: p.reference,
  }));
}

/** What is owed and overdue, and on how many invoices: the dashboard's tiles, counted as the lists they open (WP12). */
async function owed() {
  const day = await today();
  const [sums, outstanding, overdue, currency] = await Promise.all([
    repo.figures(day, day, day), repo.countInvoices({ filter: 'outstanding' }, day), repo.countInvoices({ filter: 'overdue' }, day), settings.get('billing.currency'),
  ]);
  return { currency, outstanding: { amount: sums.outstanding, invoices: outstanding }, overdue: { amount: sums.overdue, invoices: overdue } };
}

async function list(query) {
  const f = parseFilters(query);
  const p = pageOf(query);
  const day = await today();
  const cfg = await config();
  const monthStart = `${day.slice(0, 8)}01`;
  const monthEnd = addDays(addDays(monthStart, 31).slice(0, 8).concat('01'), -1);
  const [total, rows, figures] = [await repo.countInvoices(f, day), await repo.listInvoices(f, day, p), await repo.figures(day, monthStart, monthEnd)];
  const items = [];
  for (const r of rows) items.push(await rowDto(r, cfg, day));
  return pageOut(items, total, p, { summary: { ...figures, currency: cfg.currency } });
}

async function requireInvoice(idRaw) {
  const id = idOf(idRaw);
  const inv = id ? await repo.findInvoice(id) : null;
  if (!inv) throw notFound('Invoice not found.', 'INVOICE_NOT_FOUND');
  return inv;
}

const missingRates = (lines) => lines.filter((l) => l.kind === 'time' && l.unitPrice === null).flatMap((l) => l.entries);
const numberText = (cfg, year, n) => `${cfg.prefix}-${year}-${String(n).padStart(4, '0')}`;

/** An invoice with everything its dialog and its PDF show, but its payments and history (each its own list). */
async function get(idRaw) {
  const inv = await requireInvoice(idRaw);
  const day = await today();
  const cfg = await config();
  const draft = inv.status === 'draft';
  const lines = draft ? await draftLines(inv, cfg) : (await repo.lines(inv.id)).map(storedLine);
  const t = draft ? totalsOf(lines, cfg.taxBp) : await totals(inv, cfg);
  const paid = Number(inv.paid);
  const state = stateOf(inv, day);
  const noRate = draft ? missingRates(lines) : [];
  return {
    id: inv.id,
    number: inv.number,
    status: inv.status,
    state,
    stateLabel: STATE_LABEL[state],
    client: { id: inv.client_id, name: inv.client_name },
    project: projectDto(inv, { prefix: 'project_' }),
    period: { from: inv.period_from, to: inv.period_to },
    issueDate: inv.issue_date,
    dueDate: inv.due_date,
    currency: inv.currency || cfg.currency,
    taxLabel: `VAT (${money.percent(draft ? cfg.taxBp : Number(inv.tax_bp))}%)`,
    lines: lines.map(({ key, kind, description, quantity, minutes, unitPrice, amount, entryCount, project }) => ({ key, kind, description, quantity, minutes, unitPrice, amount, entryCount, project })),
    totals: { ...t, paid, balance: inv.status === 'void' ? 0 : t.total - paid },
    billTo: draft ? inv.client_bill_to : inv.bill_to,
    email: inv.client_email,
    companyDetails: draft ? cfg.company : inv.company_details,
    paymentDetails: draft ? cfg.payment : inv.payment_details,
    voidReason: inv.void_reason,
    voidedOn: inv.voided_on,
    today: day,
    // what Issue would do now, for its confirmation
    issue: draft ? {
      number: numberText(cfg, day.slice(0, 4), await repo.peekNumber(Number(day.slice(0, 4)))),
      date: day,
      dueDate: addDays(day, cfg.paymentDays),
      noRate: noRate.length ? noRateText(noRate) : null,
    } : null,
  };
}

async function paymentsPage(idRaw, query) {
  const inv = await requireInvoice(idRaw);
  const p = pageOf(query);
  const [total, rows] = [await repo.countPayments(inv.id), await repo.payments(inv.id, p)];
  return pageOut(rows.map((r) => ({ id: r.id, date: r.paid_on, amount: Number(r.amount), method: r.method_name, reference: r.reference })), total, p);
}

/** The changes of an audit row as { field: value }: what it became, or what it was for a deletion. */
function fieldsOf(row) {
  let list = row.changes;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch (_) { list = []; } }
  return Object.fromEntries((Array.isArray(list) ? list : []).map((c) => [c.field, c.to ?? c.from]));
}

/** What happened to an invoice, newest first, 10 a page: made, issued, e-mailed (to whom), payments, voided. */
async function historyPage(idRaw, query) {
  const inv = await requireInvoice(idRaw);
  const p = pageOf(query);
  const { items, total } = await repo.history(inv.id, p);
  return pageOut(items.map((r) => {
    const f = fieldsOf(r);
    const payment = [f.amount, f.method ? `by ${f.method}` : null].filter(Boolean).join(' ') + (f.reference ? `, ${f.reference}` : '');
    let event = 'Created';
    let detail = `A draft for ${dmy(f.period_from)} to ${dmy(f.period_to)}`;
    if (r.table_name === 'invoice_payments') {
      event = r.action === 'DELETE' ? 'Payment removed' : 'Payment recorded';
      detail = r.action === 'DELETE' ? `${payment}. ${f.reason || ''}`.trim() : payment;
    } else if (r.action === 'ISSUE') { event = 'Issued'; detail = `As ${f.number}, due ${dmy(f.due_date)}`; } else if (r.action === 'EMAIL') { event = 'E-mailed'; detail = `To ${f.sent_to}`; } else if (r.action === 'VOID') { event = 'Voided'; detail = f.reason || ''; }
    return { id: Number(r.id), event, detail, at: r.created_at, by: personDto(r, { prefix: 'person_' }) || { id: null, fullName: r.username, photoUrl: null } };
  }), total, p);
}

const entryDto = (e, rate) => ({
  id: e.id,
  date: e.work_date,
  minutes: Number(e.minutes),
  note: e.note || null,
  task: e.project_task_prefix && e.task_number ? `${e.project_task_prefix}-${e.task_number}` : null,
  project: projectDto(e, { prefix: 'project_' }),
  rate,
});

/** The entries behind a draft's time line, 10 a page (each can be released). */
async function lineEntries(idRaw, key, query) {
  const inv = await requireInvoice(idRaw);
  if (inv.status !== 'draft') throw notADraft();
  const line = (await draftLines(inv, await config())).find((l) => l.key === key && l.kind === 'time');
  if (!line) throw lineGone();
  const p = pageOf(query);
  return pageOut(line.entries.slice((p.page - 1) * p.pageSize, p.page * p.pageSize).map((e) => entryDto(e, line.unitPrice)), line.entries.length, p);
}

/**
 * Add Time: the client's (and project's) billable time of the period on no invoice, 10 entries a page by person. `people`
 * covers every page: each person's lines (project, rate, minutes) with the ids behind them, so the ticks and the amounts are
 * right whatever page is on show.
 */
async function freeTime(idRaw, query) {
  const inv = await requireInvoice(idRaw);
  if (inv.status !== 'draft') throw notADraft();
  const cfg = await config();
  const p = pageOf(query);
  const [entries, rates] = [await repo.freeEntries(inv), await repo.ratesOf([inv.client_id])];
  const rateOf = (e) => pickRate(rates, e, cfg.defaultRate);
  const people = [];
  for (const e of entries) {
    let person = people.find((x) => x.person.id === Number(e.person_id));
    if (!person) { person = { person: personDto(e, { prefix: 'person_' }), entries: [] }; people.push(person); }
    person.entries.push({ id: e.id, minutes: Number(e.minutes), projectId: Number(e.project_id), projectName: e.project_name, rate: rateOf(e) });
  }
  return pageOut(
    entries.slice((p.page - 1) * p.pageSize, p.page * p.pageSize).map((e) => ({ ...entryDto(e, rateOf(e)), personId: Number(e.person_id) })),
    entries.length, p, { summary: { people, currency: cfg.currency } }
  );
}

// ---------------------------------------------------------------------------------------------------- drafts

const notADraft = () => conflict('This invoice has been issued: it never changes. Void it and issue a new one.', 'NOT_A_DRAFT');
const lineGone = () => conflict('That line has changed since the page was drawn. Look at the draft again.', 'LINE_CHANGED');

/** The invoice locked as this transaction's first read, and still a draft. */
async function lockDraft(idRaw, conn) {
  const id = idOf(idRaw);
  const inv = id ? await repo.lockInvoice(id, conn) : null;
  if (!inv) throw notFound('Invoice not found.', 'INVOICE_NOT_FOUND');
  if (inv.status !== 'draft') throw notADraft();
  return inv;
}

/** A change of a draft's time as an audit row of the invoice: how much, and the entries' ids. */
async function auditTime(tx, ctx, invoiceId, what, rows) {
  if (!rows.length) return;
  const minutes = rows.reduce((a, r) => a + Number(r.minutes), 0);
  await audit.record(tx, ctx.actor, {
    action: 'UPDATE', table: 'invoices', recordId: invoiceId,
    changes: [{ field: what, from: null, to: `${entriesText(rows.length)}, ${hoursText(minutes)}` }, { field: 'entries', from: null, to: rows.map((r) => r.id).join(', ') }],
  });
}

/**
 * New Invoice: a client with billing details, one of its projects or all of them, and a period. With `takeTime` (the
 * screen's way, as the design's journey) it takes the period's billable time that is on no invoice.
 */
async function create(body, ctx) {
  const errors = {};
  const client = idOf(body.clientId) ? await repo.client(idOf(body.clientId)) : null;
  if (!client) errors.clientId = 'Choose a client from the list.';
  else if (!client.details_id) errors.clientId = 'This client has no billing details yet: add them on Rates and Billing Details.';
  let projectId = null;
  if (client && body.projectId) {
    const project = (await repo.projectsOf([client.id])).find((p) => Number(p.id) === idOf(body.projectId));
    if (project) projectId = project.id;
    else errors.projectId = 'Choose one of this client\'s projects.';
  }
  const from = dateOf(body.from, 'from', errors, 'Enter the first day.');
  const to = dateOf(body.to, 'to', errors, 'Enter the last day.');
  if (from && to && to < from) errors.to = 'On or after the first day.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);

  const made = await db.transaction(async (tx) => {
    const conn = tx.connection;
    const id = await repo.insertInvoice({ clientId: client.id, projectId, from, to }, ctx.userId, conn);
    const inv = await repo.lockInvoice(id, conn);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'invoices', recordId: id, after: { client: client.name, period_from: from, period_to: to, status: 'draft' } });
    let taken = [];
    if (body.takeTime === true) {
      taken = await repo.lockFree(inv, null, conn);
      await repo.attach(id, taken.map((r) => r.id), conn);
      await auditTime(tx, ctx, id, 'time_added', taken);
    }
    return { id, entries: taken.length, minutes: taken.reduce((a, r) => a + Number(r.minutes), 0) };
  });
  return { ...(await get(made.id)), taken: { entries: made.entries, minutes: made.minutes } };
}

/** Add Time: the chosen entries, all or none. One already on an invoice, or not this draft's to bill, refuses them all. */
async function addTime(idRaw, body, ctx) {
  const ids = [...new Set((Array.isArray(body.entryIds) ? body.entryIds : []).map(idOf))];
  if (!ids.length || ids.includes(null)) throw validationError('Tick the time to add.', { entryIds: 'Tick the time to add.' });
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockDraft(idRaw, conn);
    const rows = await repo.lockFree(inv, ids, conn);
    if (rows.length !== ids.length) {
      if (await repo.invoicedAmong(ids, conn)) throw conflict('Some of this time is already on an invoice. Open Add Time again.', 'ENTRY_INVOICED');
      throw conflict('Some of this time can no longer be added: it must be this client\'s billable time in the period. Open Add Time again.', 'ENTRY_NOT_AVAILABLE');
    }
    await repo.attach(inv.id, ids, conn);
    await auditTime(tx, ctx, inv.id, 'time_added', rows);
  });
  return get(idRaw);
}

async function addFixedLine(idRaw, body, ctx) {
  const errors = {};
  const description = text(body.description, 500);
  if (!description) errors.description = 'Say what is billed.';
  const quantity = /^\d+$/.test(String(body.quantity ?? '').trim()) ? Number(body.quantity) : 0;
  if (quantity < 1 || quantity > MAX_QUANTITY) errors.quantity = 'A whole number, 1 or more.';
  const unitPrice = amountOf(body.unitPrice, 'unitPrice', errors);
  if (!Object.keys(errors).length && BigInt(quantity) * BigInt(unitPrice) > BigInt(money.MAX_MINOR)) errors.unitPrice = 'The line is too large.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  const { currency } = await config();
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockDraft(idRaw, conn);
    const last = (await repo.lines(inv.id, conn)).length;
    const amount = quantity * unitPrice;
    const lineId = await repo.insertLine(inv.id, { sortOrder: last + 1, kind: 'fixed', description, quantity, unitPrice, amount }, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'invoice_lines', recordId: `${inv.id}/${lineId}`,
      after: { description, quantity, unit_price: money.format(unitPrice, currency), amount: money.format(amount, currency) },
    });
  });
  return get(idRaw);
}

/** Remove a draft's line: a fixed one goes; a time line's entries are released. */
async function removeLine(idRaw, key, ctx) {
  const cfg = await config();
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockDraft(idRaw, conn);
    const line = (await draftLines(inv, cfg, conn)).find((l) => l.key === key);
    if (!line) throw lineGone();
    if (line.kind === 'time') {
      await repo.release(inv.id, line.entries.map((e) => e.id), conn);
      await auditTime(tx, ctx, inv.id, 'time_released', line.entries);
      return;
    }
    await repo.deleteLine(inv.id, line.id, conn);
    await audit.record(tx, ctx.actor, {
      action: 'DELETE', table: 'invoice_lines', recordId: `${inv.id}/${line.id}`,
      before: { description: line.description, quantity: line.quantity, amount: money.format(line.amount, cfg.currency) },
    });
  });
  return get(idRaw);
}

/** Release one entry of a draft. */
async function removeEntry(idRaw, entryIdRaw, ctx) {
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockDraft(idRaw, conn);
    const entry = (await repo.entriesOn(inv.id, conn)).find((e) => Number(e.id) === idOf(entryIdRaw));
    if (!entry) throw lineGone();
    await repo.release(inv.id, [entry.id], conn);
    await auditTime(tx, ctx, inv.id, 'time_released', [entry]);
  });
  return get(idRaw);
}

async function removeDraft(idRaw, ctx) {
  let out = null;
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockDraft(idRaw, conn);
    const client = await repo.client(inv.client_id, conn);
    const released = await repo.release(inv.id, null, conn);
    await repo.deleteDraft(inv.id, conn);
    await audit.record(tx, ctx.actor, {
      action: 'DELETE', table: 'invoices', recordId: inv.id,
      before: { client: client.name, period_from: inv.period_from, period_to: inv.period_to, status: 'draft', time_released: entriesText(released) },
    });
    out = { id: inv.id, deleted: true, released };
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------- issue and void

function noRateText(entries) {
  const named = entries.slice(0, 5).map((e) => `${nameOf(e)} on ${e.project_name}, ${dmy(e.work_date)} (${hm(Number(e.minutes))})`);
  const more = entries.length > 5 ? ` and ${entries.length - 5} more` : '';
  return `${entries.length === 1 ? 'One time entry has' : `${entries.length} time entries have`} no rate: ${named.join('; ')}${more}. Add a rate for the client, the project or the person that starts on or before that day, then issue.`;
}

/**
 * Issue. `expectedTotal` (minor units) is the total the person confirmed: when a rate, the tax or the time changed since,
 * nothing is issued (409 DRAFT_CHANGED) and they look again, because an issued invoice cannot be put right.
 */
async function issue(idRaw, body, ctx) {
  const day = await today();
  const year = Number(day.slice(0, 4));
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockDraft(idRaw, conn);
    const cfg = await config(conn);
    const client = await repo.client(inv.client_id, conn);
    if (!client.details_id) throw conflict('This client has no billing details: add them on Rates and Billing Details, then issue.', 'NO_BILLING_DETAILS');
    const lines = await draftLines(inv, cfg, conn);
    if (!lines.length) throw conflict('A draft with no lines cannot be issued.', 'NO_LINES');
    const noRate = missingRates(lines);
    if (noRate.length) throw conflict(noRateText(noRate), 'NO_RATE');
    const t = totalsOf(lines, cfg.taxBp);
    if (t.total <= 0 || t.total > money.MAX_MINOR) throw conflict('The total must be above zero and below 1,000,000,000,000.00.', 'BAD_TOTAL');
    if (Number.isInteger(body.expectedTotal) && body.expectedTotal !== t.total) {
      throw conflict(`The total is now ${money.format(t.total, cfg.currency)}, not ${money.format(body.expectedTotal, cfg.currency)}. Look at the draft again before you issue it.`, 'DRAFT_CHANGED');
    }
    let order = 0;
    for (const l of lines) {
      order += 1;
      if (l.kind === 'time') {
        const lineId = await repo.insertLine(inv.id, { sortOrder: order, kind: 'time', description: l.description, minutes: l.minutes, unitPrice: l.unitPrice, amount: l.amount, userId: l.userId, projectId: l.projectId }, ctx.userId, conn);
        await repo.setEntryLine(l.entries.map((e) => e.id), lineId, conn);
      } else await repo.setLineOrder(l.id, order, conn);
    }
    const number = numberText(cfg, year, await repo.takeNumber(year, ctx.userId, conn));
    const f = { number, issueDate: day, dueDate: addDays(day, cfg.paymentDays), currency: cfg.currency, taxBp: cfg.taxBp, ...t, billTo: client.bill_to, company: cfg.company, payment: cfg.payment };
    if (!(await repo.issueInvoice(inv.id, f, ctx.userId, conn))) throw notADraft();
    await audit.record(tx, ctx.actor, {
      action: 'ISSUE', table: 'invoices', recordId: inv.id,
      changes: [['number', number], ['issue_date', day], ['due_date', f.dueDate], ['client', client.name], ['tax_rate', `${money.percent(cfg.taxBp)}%`],
        ['total', money.format(t.total, cfg.currency)], ['lines', String(lines.length)]].map(([field, to]) => ({ field, from: null, to })),
    });
  });
  return get(idRaw);
}

/** The invoice locked as this transaction's first read, and issued (not a draft, not void). */
async function lockIssued(idRaw, conn) {
  const id = idOf(idRaw);
  const locked = id ? await repo.lockInvoice(id, conn) : null;
  if (!locked) throw notFound('Invoice not found.', 'INVOICE_NOT_FOUND');
  if (locked.status === 'draft') throw conflict('This is a draft: issue it first.', 'NOT_ISSUED');
  if (locked.status === 'void') throw conflict('This invoice is void: it takes no payments and is not sent.', 'INVOICE_VOID');
  return repo.findInvoice(id, conn);
}

function reasonOf(body) {
  const reason = text(body.reason, 500);
  if (!reason) throw validationError('Give the reason.', { reason: 'Give the reason.' });
  return reason;
}

async function voidInvoice(idRaw, body, ctx) {
  const reason = reasonOf(body);
  const day = await today();
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockIssued(idRaw, conn);
    if (await repo.countPayments(inv.id, conn)) {
      throw conflict('This invoice has payments. Remove them first (each with its reason), then void it and record them on the new invoice.', 'HAS_PAYMENTS');
    }
    await repo.voidInvoice(inv.id, reason, day, ctx.userId, conn);
    const released = await repo.release(inv.id, null, conn);
    await audit.record(tx, ctx.actor, {
      action: 'VOID', table: 'invoices', recordId: inv.id,
      changes: [{ field: 'reason', from: null, to: reason }, { field: 'status', from: 'issued', to: 'void' }, { field: 'time_released', from: null, to: entriesText(released) }],
    });
  });
  return get(idRaw);
}

// ---------------------------------------------------------------------------------------------------- payments

async function addPayment(idRaw, body, ctx) {
  const errors = {};
  const date = dateOf(body.date, 'date', errors);
  if (date && date > await today()) errors.date = 'No future dates: record a payment once it has arrived.';
  const amount = amountOf(body.amount, 'amount', errors);
  const method = idOf(body.methodId) ? await repo.activeMethod(idOf(body.methodId)) : null;
  if (!method) errors.methodId = 'Choose how it was paid.';
  const reference = text(body.reference, 100);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockIssued(idRaw, conn);
    const balance = Number(inv.total) - Number(inv.paid);
    if (amount && amount > balance) errors.amount = `A payment can be no more than the balance, ${money.format(balance, inv.currency)}.`;
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
    const id = await repo.insertPayment(inv.id, { date, amount, methodId: method.id, reference }, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'invoice_payments', recordId: `${inv.id}/${id}`,
      after: { invoice: inv.number, paid_on: date, amount: money.format(amount, inv.currency), method: method.name, reference },
    });
  });
  return get(idRaw);
}

/** A wrong payment is removed, with a reason the audit trail keeps. */
async function removePayment(idRaw, paymentIdRaw, body, ctx) {
  const reason = reasonOf(body);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    const inv = await lockIssued(idRaw, conn);
    const y = idOf(paymentIdRaw) ? await repo.findPayment(inv.id, idOf(paymentIdRaw), conn) : null;
    if (!y) throw notFound('Payment not found.', 'PAYMENT_NOT_FOUND');
    await repo.deletePayment(y.id, conn);
    await audit.record(tx, ctx.actor, {
      action: 'DELETE', table: 'invoice_payments', recordId: `${inv.id}/${y.id}`,
      changes: [['invoice', inv.number, null], ['paid_on', y.paid_on, null], ['amount', money.format(Number(y.amount), inv.currency), null], ['method', y.method_name, null], ['reference', y.reference, null], ['reason', null, reason]]
        .map(([field, from, to]) => ({ field, from, to })),
    });
  });
  return get(idRaw);
}

// ---------------------------------------------------------------------------------------------------- the PDF and the e-mail

/** What the invoice printout reads (billing.printouts.js): the invoice, all its payments and the time behind its lines. */
async function printData(idRaw) {
  const inv = await get(idRaw);
  const cfg = await config();
  const entries = await repo.entriesOn(inv.id);
  printouts.checkLines(entries.length + inv.lines.length);
  const line = inv.status === 'draft' ? null : new Map((await repo.lines(inv.id)).map((l) => [Number(l.id), l]));
  const groups = inv.status === 'draft'
    ? timeLines(entries, await repo.ratesOf([inv.client.id]), inv.client.id, cfg.defaultRate)
    : [...new Set(entries.map((e) => Number(e.invoice_line_id)))].filter((id) => line.has(id)).map((id) => ({ unitPrice: Number(line.get(id).unit_price), entries: entries.filter((e) => Number(e.invoice_line_id) === id) }));
  return {
    ...inv,
    payments: (await repo.payments(inv.id)).map((r) => ({ date: r.paid_on, amount: Number(r.amount), method: r.method_name, reference: r.reference })),
    time: groups.map((g) => ({
      person: nameOf(g.entries[0]),
      project: g.entries[0].project_name,
      minutes: g.entries.reduce((a, e) => a + Number(e.minutes), 0),
      entries: g.entries.map((e) => entryDto(e, g.unitPrice)),
    })),
  };
}

/** E-mail Invoice. `render` makes the PDF (the routes pass billing.printouts.printInvoice). */
async function email(idRaw, body, ctx, render) {
  const inv = await get(idRaw);
  if (inv.status === 'draft') throw conflict('This is a draft: issue it first.', 'NOT_ISSUED');
  if (inv.status === 'void') throw conflict('This invoice is void: it takes no payments and is not sent.', 'INVOICE_VOID');
  if (!inv.email) throw conflict('This client has no invoice e-mail: add it on Rates and Billing Details.', 'NO_BILLING_DETAILS');
  if (String(body.to ?? '').trim() !== inv.email) throw conflict(`The client's invoice e-mail is now ${inv.email}. Confirm that address and send again.`, 'ADDRESS_CHANGED');
  const { buffer } = await render(idRaw);
  const sent = await mail.send({ to: inv.email, ...invoiceMail(inv), attachments: [{ filename: `${inv.number}.pdf`, content: buffer, contentType: 'application/pdf' }] });
  if (!sent.sent) throw new AppError(502, 'MAIL_FAILED', `${inv.number} could not be e-mailed to ${inv.email}. Nothing was sent or changed. Try again, or check the mail server.`);
  await db.transaction((tx) => audit.record(tx, ctx.actor, {
    action: 'EMAIL', table: 'invoices', recordId: inv.id,
    changes: [{ field: 'sent_to', from: null, to: inv.email }, { field: 'number', from: null, to: inv.number }],
  }));
  return { id: inv.id, number: inv.number, to: inv.email };
}

// ---------------------------------------------------------------------------------------------------- the billing report

/**
 * The billing report's data, not paged: the invoices the list's filters match (a draft is not billed yet, so never one),
 * what is owed by age, and the billable time on no invoice priced at each entry's own rate.
 */
async function reportData(query) {
  const f = { ...parseFilters(query), issuedOnly: true };
  const day = await today();
  const cfg = await config();
  printouts.checkLines(await repo.countInvoices(f, day));
  const rows = await repo.allInvoices(f, day);
  const client = f.clientId ? await repo.client(f.clientId) : null;
  const unbilled = await repo.unbilledEntries(f.clientId);
  const rates = await repo.ratesOf([...new Set(unbilled.map((e) => e.client_id))]);
  const byProject = new Map();
  for (const e of unbilled) {
    if (!byProject.has(e.project_id)) byProject.set(e.project_id, { client: e.client_name, project: e.project_name, entries: 0, minutes: 0, noRate: 0, lines: new Map() });
    const g = byProject.get(e.project_id);
    const rate = pickRate(rates, e, cfg.defaultRate);
    g.entries += 1;
    g.minutes += Number(e.minutes);
    if (rate === null) g.noRate += 1;
    else g.lines.set(`${e.user_id}-${rate}`, { rate, minutes: ((g.lines.get(`${e.user_id}-${rate}`) || {}).minutes || 0) + Number(e.minutes) });
  }
  return {
    filters: { ...f, clientName: client ? client.name : null, stateLabel: f.state ? STATE_LABEL[f.state] : f.filter ? { outstanding: 'Outstanding', overdue: 'Overdue' }[f.filter] : null },
    today: day,
    currency: cfg.currency,
    invoices: rows.map((r) => {
      const state = stateOf(r, day);
      return {
        number: r.number, client: r.client_name, issueDate: r.issue_date, dueDate: r.due_date, state, stateLabel: STATE_LABEL[state],
        total: Number(r.total), paid: Number(r.paid), balance: state === 'void' ? 0 : Number(r.total) - Number(r.paid),
      };
    }),
    unbilled: [...byProject.values()].map((g) => ({ ...g, lines: undefined, value: [...g.lines.values()].reduce((a, l) => a + money.amountFor(l.minutes, l.rate), 0) })),
  };
}

// ---------------------------------------------------------------------------------------------------- the daily job

/**
 * The invoices that became overdue on `day` (YYYY-MM-DD): due the day before and still owed. After days the job did not
 * finish, those of the missed days too, so none is passed over; a day's own job_runs row keeps a second run from sending again.
 */
async function becameOverdue(day, jobName, conn) {
  const last = await repo.lastRun(jobName, day, conn);
  const from = last && last < addDays(day, -1) ? last : addDays(day, -1);
  const rows = await repo.owedDueBetween(from, day, conn);
  return rows.map((r) => ({ number: r.number, client: r.client_name, dueDate: r.due_date, balance: money.format(Number(r.total) - Number(r.paid), r.currency) }));
}

module.exports = {
  meta, list, exportList, exportPaymentList, owed, get, paymentsPage, historyPage, lineEntries, freeTime,
  create, addTime, addFixedLine, removeLine, removeEntry, removeDraft,
  issue, voidInvoice, addPayment, removePayment, printData, email, reportData, becameOverdue,
  administrators: repo.administrators,
};
