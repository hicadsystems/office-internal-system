'use strict';

/*
 * Rates and Billing Details (WP11; screen billing.rates): the rules.
 *
 *   - a client's details are its bill-to text (printed as written) and one invoice e-mail; both are needed before an
 *     invoice is drafted for it;
 *   - a rate is for the client, one of its projects, or a person on one of its projects, from a day on. The next rate of the
 *     same scope ends it, so nothing about the past is rewritten: time before the new rate keeps the old one;
 *   - one rate a scope and day: adding one for a day that has one corrects its amount (audited as an UPDATE). An issued
 *     invoice is frozen, so no rate ever changes it; a draft is priced with the rates as they are when it is read.
 *
 * Every write runs in one transaction with its audit row: billing_clients '<clientId>' and billing_rates '<id>'.
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const printouts = require('../../shared/printouts');
const { personDto } = require('../../shared/person');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { validationError, notFound } = require('../../shared/errors');
const money = require('./billing.money');
const { idOf, addDays, dateOf, amountOf, config } = require('./billing.common');
const repo = require('./billing.repo');

const EMAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
const scopeKey = (r) => `${r.client_id || ''}/${r.project_id || ''}/${r.user_id || ''}`;
const rank = (r) => (r.client_id ? 0 : r.user_id ? 2 : 1);
const nameOf = (r) => r.person_full_name || r.person_username;

/** The rates with their end and whether each is in force today; `rows` newest first. */
function withEnds(rows, today) {
  const next = new Map(); // scope -> the start of the rate after this one
  return rows.map((r) => {
    const key = scopeKey(r);
    const after = next.get(key);
    next.set(key, r.valid_from);
    const to = after ? addDays(after, -1) : null;
    return { ...r, to, status: r.valid_from > today ? 'upcoming' : to && to < today ? 'ended' : 'current' };
  });
}

const detailsDto = (c) => (c.details_id ? { billTo: c.bill_to, email: c.invoice_email } : null);

/** The table: every client with its e-mail, its rate in force, how many project and person rates are, the last change. */
async function list(query) {
  const p = pageOf(query);
  const today = await printouts.todayIso();
  const [total, clients, cfg] = await Promise.all([repo.countClients(), repo.listClients(p), config()]);
  const rates = withEnds(await repo.ratesOf(clients.map((c) => c.id)), today);
  return {
    items: clients.map((c) => {
      const mine = rates.filter((r) => Number(r.owner_id) === Number(c.id));
      const now = mine.filter((r) => r.status === 'current');
      const own = now.find((r) => r.client_id);
      return {
        id: c.id,
        name: c.name,
        email: c.invoice_email || null,
        clientRate: own ? Number(own.rate) : null,
        inForce: now.filter((r) => !r.client_id).length,
        changed: mine.length ? mine[0].valid_from : null,
      };
    }),
    total,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: Math.max(1, Math.ceil(total / p.pageSize)),
    summary: { currency: cfg.currency },
  };
}

async function requireClient(idRaw, conn = null) {
  const id = idOf(idRaw);
  const c = id ? await repo.client(id, conn) : null;
  if (!c) throw notFound('Client not found.', 'CLIENT_NOT_FOUND');
  return c;
}

/** A client's dialog: its details, and what Add Rate may apply to. */
async function get(clientId) {
  const c = await requireClient(clientId);
  const [projects, cfg, today] = await Promise.all([repo.projectsOf([c.id]), config(), printouts.todayIso()]);
  const people = await repo.projectPeople(projects.map((p) => p.id));
  return {
    id: c.id,
    name: c.name,
    details: detailsDto(c),
    currency: cfg.currency,
    today,
    scopes: [
      { value: 'client', label: `The client: ${c.name}` },
      ...projects.flatMap((p) => [
        { value: `p${p.id}`, label: `Project: ${p.name}` },
        ...people.filter((u) => Number(u.project_id) === Number(p.id)).map((u) => ({ value: `p${p.id}u${u.id}`, label: `${p.name}: ${u.full_name || u.username}` })),
      ]),
    ],
  };
}

/** Every rate of a client with its history, 10 a page: the client's, then each project's and its people's, newest first. */
async function rates(clientId, query) {
  const c = await requireClient(clientId);
  const p = pageOf(query);
  const all = withEnds(await repo.ratesOf([c.id]), await printouts.todayIso());
  all.sort((a, b) => rank(a) - rank(b) || String(a.project_name || '').localeCompare(String(b.project_name || '')) || Number(a.project_id) - Number(b.project_id)
    || String(nameOf(a) || '').localeCompare(String(nameOf(b) || '')) || Number(a.user_id) - Number(b.user_id) || (a.valid_from < b.valid_from ? 1 : -1));
  return {
    items: all.slice((p.page - 1) * p.pageSize, p.page * p.pageSize).map((r) => ({
      id: r.id,
      project: projectDto(r, { prefix: 'project_' }),
      person: personDto(r, { prefix: 'person_' }),
      rate: Number(r.rate),
      from: r.valid_from,
      to: r.to,
      status: r.status,
    })),
    total: all.length,
    page: p.page,
    pageSize: p.pageSize,
    totalPages: Math.max(1, Math.ceil(all.length / p.pageSize)),
  };
}

async function saveDetails(clientId, body, ctx) {
  const errors = {};
  const billTo = String(body.billTo ?? '').replace(/\r\n?/g, '\n').trim();
  if (!billTo) errors.billTo = 'Enter who the invoice is addressed to.';
  else if (billTo.length > 1000) errors.billTo = 'At most 1,000 characters.';
  const email = String(body.email ?? '').trim();
  if (!EMAIL.test(email) || email.length > 150) errors.email = 'Enter one e-mail address.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  const id = idOf(clientId);
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    if (!id || !(await repo.lockClient(id, conn))) throw notFound('Client not found.', 'CLIENT_NOT_FOUND');
    const before = await repo.client(id, conn);
    await repo.saveDetails(id, { billTo, email }, ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: before.details_id ? 'UPDATE' : 'INSERT', table: 'billing_clients', recordId: id,
      before: before.details_id ? { client: before.name, bill_to: before.bill_to, invoice_email: before.invoice_email } : null,
      after: { client: before.name, bill_to: billTo, invoice_email: email },
    });
  });
  return get(id);
}

/** What a rate applies to: 'client', 'p<project>' or 'p<project>u<person>' of this client, as Add Rate lists them. */
async function parseScope(client, value, errors, conn) {
  if (value === 'client') return { clientId: client.id, projectId: null, userId: null, label: `The client: ${client.name}` };
  const m = /^p(\d+)(?:u(\d+))?$/.exec(String(value ?? ''));
  const project = m ? (await repo.projectsOf([client.id], conn)).find((p) => Number(p.id) === Number(m[1])) : null;
  const person = project && m[2] ? (await repo.projectPeople([project.id])).find((u) => Number(u.id) === Number(m[2])) : null;
  if (!project || (m[2] && !person)) { errors.appliesTo = 'Choose from the list.'; return null; }
  return {
    clientId: null, projectId: project.id, userId: person ? person.id : null,
    label: person ? `${project.name}: ${person.full_name || person.username}` : `Project: ${project.name}`,
  };
}

async function addRate(clientId, body, ctx) {
  const id = idOf(clientId);
  const { currency } = await config();
  let corrected = false;
  await db.transaction(async (tx) => {
    const conn = tx.connection;
    // the client's row is the lock for its rates: two saves of one scope and day never make two rows
    if (!id || !(await repo.lockClient(id, conn))) throw notFound('Client not found.', 'CLIENT_NOT_FOUND');
    const client = await repo.client(id, conn);
    const errors = {};
    const scope = await parseScope(client, body.appliesTo, errors, conn);
    const rate = amountOf(body.rate, 'rate', errors);
    const from = dateOf(body.from, 'from', errors, 'Enter the day it starts.');
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
    const f = { ...scope, rate, from };
    const row = { applies_to: scope.label, client: client.name, valid_from: from };
    const same = await repo.findRate(f, conn);
    if (same) {
      corrected = true;
      await repo.updateRate(same.id, rate, ctx.userId, conn);
      await audit.record(tx, ctx.actor, {
        action: 'UPDATE', table: 'billing_rates', recordId: same.id,
        before: { ...row, hourly_rate: money.format(Number(same.rate), currency) }, after: { ...row, hourly_rate: money.format(rate, currency) },
      });
      return;
    }
    const newId = await repo.insertRate(f, ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'billing_rates', recordId: newId, after: { ...row, hourly_rate: money.format(rate, currency) } });
  });
  return { ...(await get(id)), corrected };
}

module.exports = { list, get, rates, saveDetails, addRate };
