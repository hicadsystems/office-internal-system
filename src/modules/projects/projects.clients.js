'use strict';

/*
 * Clients and their contacts (WP3; screen projects.clients): the rules. A client's name is unique; a client with
 * projects is never deleted (409 CLIENT_HAS_PROJECTS); a contact belongs to one client, and the first is its main
 * contact. Every write runs in one transaction with its audit row (table clients, record id the client's id; a
 * contact: table client_contacts, record id '<clientId>/<contactId>').
 */
const db = require('../../db');
const audit = require('../../shared/audit');
const { projectDto } = require('../../shared/project');
const { pageOf } = require('../../shared/paging');
const { validationError, notFound, conflict } = require('../../shared/errors');
const repo = require('./projects.repo');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+()\-.\s]{5,40}$/;

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function listItem(r) {
  return {
    id: r.id,
    name: r.name,
    notes: r.notes || null,
    projectCount: Number(r.project_count) || 0,
    activeCount: Number(r.active_count) || 0,
    mainContact: r.contact_name ? { name: r.contact_name, role: r.contact_role || null } : null,
  };
}

const contactDto = (c) => ({ id: c.id, name: c.name, role: c.role || null, email: c.email || null, phone: c.phone || null });
const clientAudit = (c) => ({ name: c.name, notes: c.notes });
const contactAudit = (c) => ({ contact: c.name, role: c.role, email: c.email, phone: c.phone });

async function list(query = {}) {
  const { page, pageSize } = pageOf(query);
  const { items, total } = await repo.listClients({ q: text(query.q, 100) }, { page, pageSize });
  return { items: items.map(listItem), page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

async function get(idRaw) {
  const id = idOf(idRaw);
  const c = id ? await repo.findClient(id) : null;
  if (!c) throw notFound('Client not found.');
  const [contacts, projects] = await Promise.all([repo.listContacts(id), repo.clientProjects(id)]);
  return {
    ...listItem(c),
    contacts: contacts.map(contactDto),
    projects: projects.map((p) => ({ ...projectDto(p), status: { name: p.status_name, color: p.status_color, category: p.status_category } })),
  };
}

async function parseClient(body, exceptId, conn) {
  const f = { name: text(body.name, 150), notes: text(body.notes, 5000) };
  if (!f.name) throw validationError('Check the highlighted fields.', { name: 'Enter the client\'s name.' });
  const same = await repo.findClientByName(f.name, conn);
  if (same && same.id !== exceptId) {
    const msg = 'A client with that name already exists.';
    throw conflict(msg, 'DUPLICATE_CLIENT', { name: msg });
  }
  return f;
}

async function create(body, ctx) {
  const id = await db.transaction(async (tx) => {
    const f = await parseClient(body, null, tx.connection);
    const newId = await repo.insertClient(f, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'clients', recordId: newId, after: clientAudit(f) });
    return newId;
  });
  return get(id);
}

async function update(idRaw, body, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findClient(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Client not found.');
    const f = await parseClient(body, id, tx.connection);
    await repo.updateClient(id, f, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'clients', recordId: id, before: clientAudit(before), after: clientAudit(f) });
  });
  return get(id);
}

async function remove(idRaw, ctx) {
  const id = idOf(idRaw);
  await db.transaction(async (tx) => {
    const before = id ? await repo.findClient(id, tx.connection, { lock: true }) : null;
    if (!before) throw notFound('Client not found.');
    const n = await repo.countClientProjectsAll(id, tx.connection);
    if (n) {
      throw conflict(`${before.name} has projects, so it cannot be deleted. A client with no projects can be.`, 'CLIENT_HAS_PROJECTS');
    }
    const contacts = await repo.listContacts(id, tx.connection);
    try {
      await repo.deleteClient(id, tx.connection);
    } catch (err) {
      if (err.code !== 'ER_ROW_IS_REFERENCED_2') throw err;
      throw conflict(`${before.name} has rates or invoices, so it cannot be deleted.`, 'CLIENT_HAS_BILLING');
    }
    await audit.record(tx, ctx.actor, {
      action: 'DELETE', table: 'clients', recordId: id,
      before: { ...clientAudit(before), contacts: contacts.map((c) => c.name).join(', ') || null },
    });
  });
  return { id, deleted: true };
}

function parseContact(body) {
  const errors = {};
  const f = { name: text(body.name, 150), role: text(body.role, 100), email: text(body.email, 150), phone: text(body.phone, 40) };
  if (!f.name) errors.name = 'Enter the contact\'s name.';
  if (f.email && !EMAIL.test(f.email)) errors.email = 'Enter a valid e-mail address.';
  if (f.phone && !PHONE.test(f.phone)) errors.phone = 'Use digits, spaces and + ( ) - only.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return f;
}

async function saveContact(clientIdRaw, contactIdRaw, body, ctx) {
  const clientId = idOf(clientIdRaw);
  const contactId = contactIdRaw === null ? null : idOf(contactIdRaw);
  await db.transaction(async (tx) => {
    const client = clientId ? await repo.findClient(clientId, tx.connection, { lock: true }) : null;
    if (!client) throw notFound('Client not found.');
    const f = parseContact(body);
    if (contactId === null) {
      const newId = await repo.insertContact(clientId, f, ctx.userId, tx.connection);
      await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'client_contacts', recordId: `${clientId}/${newId}`, after: contactAudit(f) });
    } else {
      const before = contactId ? await repo.findContact(clientId, contactId, tx.connection) : null;
      if (!before) throw notFound('Contact not found.');
      await repo.updateContact(contactId, f, ctx.userId, tx.connection);
      await audit.record(tx, ctx.actor, { action: 'UPDATE', table: 'client_contacts', recordId: `${clientId}/${contactId}`, before: contactAudit(before), after: contactAudit(f) });
    }
  });
  return get(clientId);
}

async function removeContact(clientIdRaw, contactIdRaw, ctx) {
  const clientId = idOf(clientIdRaw);
  const contactId = idOf(contactIdRaw);
  await db.transaction(async (tx) => {
    const before = clientId && contactId ? await repo.findContact(clientId, contactId, tx.connection) : null;
    if (!before) throw notFound('Contact not found.');
    await repo.deleteContact(contactId, tx.connection);
    await audit.record(tx, ctx.actor, { action: 'DELETE', table: 'client_contacts', recordId: `${clientId}/${contactId}`, before: contactAudit(before) });
  });
  return get(clientId);
}

/** Every client the search matches (the export; not paged). */
async function exportList(query = {}) {
  return (await repo.listClients({ q: text(query.q, 100) })).items.map(listItem);
}

module.exports = { list, exportList, get, create, update, remove, saveContact, removeContact };
