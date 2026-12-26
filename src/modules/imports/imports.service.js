'use strict';

/*
 * Imports (WP5): clients, projects and servers from Excel, administrators only (D5's design: Administration →
 * Imports). The rules:
 *
 *   types(can)                       the imports the person may run, with their template columns (the page reads them)
 *   template(type)                   the template: one .xlsx with the columns in order, headers only
 *   review(type, bytes)              every row read and checked first; nothing is saved. Resolves the counts, the
 *                                    problem rows (row, field, problem) and the ready rows
 *   problemsFile(type, bytes)        the problem rows as an .xlsx: the row number, the row as the file had it, and
 *                                    its problems, so it can be fixed and imported again (the extra columns are
 *                                    ignored then)
 *   importRows(type, bytes, expect, ctx)   reads and checks the file again, then writes the ready rows in ONE
 *                                    transaction, each with its audit row, as New Client, New Project and New Server
 *                                    write them. Problem rows are left out; either every ready row is saved or none.
 *                                    `expect` is the ready count the person confirmed: when the file or the records
 *                                    have changed since the review the count differs, and nothing is saved (409
 *                                    IMPORT_CHANGED)
 *
 * The file: an .xlsx up to MAX_FILE_BYTES (a placeholder, from the design), sent as the request's raw bytes. It is
 * written to storage/imports/ under a random name, read once there, and deleted as soon as it has been read, whatever
 * the outcome. Nothing of it is kept: the browser keeps the chosen file and sends it again to import it.
 *
 * Lookups are matched by code or name (any letter case); one that is not found, or not active, is a problem row, never
 * a guess. A value longer than its column allows is a problem row, never cut. A duplicate is checked against the
 * records on file and within the file itself (the later row is the problem). The checks are the dialogs' own (the
 * services of WP3 and WP4), with the design's wording.
 *
 * `ctx` is { actor: req.actor, userId }.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ExcelJS = require('exceljs');
const config = require('../../config');
const db = require('../../db');
const audit = require('../../shared/audit');
const { cellText, buildWorkbook } = require('../../shared/excel');
const { AppError, validationError, conflict, notFound } = require('../../shared/errors');
const projectsRepo = require('../projects/projects.repo');
const hostingRepo = require('../hosting/hosting.repo');
const repo = require('./imports.repo');
const { TYPES, typeOf, headerKey } = require('./imports.types');

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const IMPORT_DIR = path.join(config.rootDir, 'storage', 'imports');
const XLSX_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // an .xlsx is a zip file

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+()\-.\s]{5,40}$/;
const PREFIX = /^[A-Z]{2,6}$/;
const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

// a value from the file, quoted in a problem: never more than 60 characters of it
const q = (s) => {
  const t = String(s ?? '');
  return t.length > 60 ? `${t.slice(0, 57)}...` : t;
};
// a column's header in a sentence: "IP or panel URL", "task key prefix"
const inSentence = (header) => header.split(' ').map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ');

// ---------------------------------------------------------------------------------------------------- the file

function requireType(name) {
  const t = typeOf(name);
  if (!t) throw notFound('There is no such import.', 'NO_SUCH_IMPORT');
  return t;
}

const pad = (n) => String(n).padStart(2, '0');
const dmyOf = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** A date cell's value: an ISO date from a real Excel date, or the text as typed. */
function dateCell(value) {
  const v = value && typeof value === 'object' && value.result !== undefined ? value.result : value;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return { iso: `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}` };
  }
  return { text: cellText(value) };
}

async function removeQuietly(file) {
  try {
    await fs.promises.unlink(file);
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn(`[OIS] An import file could not be deleted (${err.code}).`);
  }
}

/** The rows of the file's first sheet, by the template's columns: [{ n, values, dates }]. */
function rowsOf(workbook, t) {
  const ws = workbook.worksheets[0];
  if (!ws) throw validationError('The file has no sheet. Download the template and fill it in.', { file: 'The file has no sheet.' });

  // the header row: which column of the file holds which template column (a column the template lacks is ignored)
  const byHeader = new Map(t.columns.map((c) => [headerKey(c.header), c]));
  const at = new Map();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const col = byHeader.get(headerKey(cellText(cell.value)));
    if (col && ![...at.values()].includes(col)) at.set(colNumber, col);
  });
  const found = new Set(at.values());
  const missing = t.columns.filter((c) => c.required && !found.has(c));
  if (missing.length) {
    const names = missing.map((c) => c.header).join(', ');
    throw validationError(
      `The file's first row must hold the template's columns. Missing: ${names}. Download the template and copy your rows into it.`,
      { file: `Missing columns: ${names}.` }
    );
  }

  const rows = [];
  for (let n = 2; n <= ws.rowCount; n += 1) {
    const row = ws.getRow(n);
    const values = {};
    const dates = {};
    let any = false;
    for (const [colNumber, col] of at) {
      const raw = row.getCell(colNumber).value;
      if (col.date) {
        const d = dateCell(raw);
        if (d.iso) {
          dates[col.key] = d.iso;
          values[col.key] = dmyOf(d.iso);
        } else {
          values[col.key] = d.text;
        }
      } else {
        values[col.key] = cellText(raw);
      }
      if (values[col.key] !== '') any = true;
    }
    if (any) rows.push({ n, values, dates });
  }
  return rows;
}

/**
 * Reads an uploaded workbook: written to storage/imports/ under a random name, read there, and deleted once read
 * (whatever happens). Resolves the rows of its first sheet.
 */
async function readUpload(t, bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) {
    throw validationError('Choose a file to import.', { file: 'Choose an .xlsx file.' });
  }
  if (bytes.length > MAX_FILE_BYTES) {
    throw new AppError(413, 'IMPORT_TOO_LARGE', 'The file is larger than 5 MB. Split it into smaller files.');
  }
  if (bytes.length < XLSX_MAGIC.length || !bytes.subarray(0, XLSX_MAGIC.length).equals(XLSX_MAGIC)) {
    throw validationError('That file is not an Excel workbook (.xlsx). Download the template and fill it in.', { file: 'Choose an .xlsx file.' });
  }
  await fs.promises.mkdir(IMPORT_DIR, { recursive: true, mode: 0o700 });
  const file = path.join(IMPORT_DIR, `${crypto.randomBytes(16).toString('hex')}.xlsx`);
  await fs.promises.writeFile(file, bytes, { mode: 0o600, flag: 'wx' });
  try {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.readFile(file);
    } catch (_) {
      throw validationError('The file could not be read as an Excel workbook (.xlsx). Save it again from Excel and retry.', { file: 'The file could not be read.' });
    }
    return rowsOf(wb, t);
  } finally {
    await removeQuietly(file);
  }
}

// ---------------------------------------------------------------------------------------------------- checking

/** A lookup table matched by code or name, any letter case. */
function lookupMap(rows) {
  const map = new Map();
  for (const r of rows) {
    if (r.code) map.set(String(r.code).toLowerCase(), r);
  }
  for (const r of rows) {
    const k = String(r.name).toLowerCase();
    if (!map.has(k)) map.set(k, r);
  }
  return map;
}

/** Parses a dd/mm/yyyy text or takes an Excel date: { iso } or { problem }. */
function parseDate(row, key) {
  if (row.dates[key]) return { iso: row.dates[key] };
  const s = row.values[key];
  if (!s) return { iso: null };
  const m = DMY.exec(s);
  if (!m) return { problem: `"${q(s)}" is not a date (use dd/mm/yyyy).` };
  const iso = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return { problem: `"${s}" is not a real date (use dd/mm/yyyy).` };
  return { iso };
}

function validAddress(address) {
  if (/\s/.test(address)) return false;
  // dotted numbers are an IPv4 address: four parts, each 0 to 255
  if (/^[\d.]+$/.test(address)) {
    const parts = address.split('.');
    return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
  }
  return true;
}

/** Remembers the first row of each key, to name both rows of a duplicate in the file. */
function firstSeen() {
  const seen = new Map();
  return (key, n) => {
    const k = String(key).toLowerCase();
    if (seen.has(k)) return seen.get(k);
    seen.set(k, n);
    return null;
  };
}

/** The lists the rows of a type are checked against. */
async function contextFor(type, conn) {
  if (type === 'clients') return { clients: lookupMap(await repo.clients(conn)) };
  if (type === 'servers') return { servers: lookupMap(await repo.serverNames(conn)), providers: lookupMap(await repo.serverProviders(conn)) };
  const [clients, prefixes, users, statuses, types, engagements] = await Promise.all([
    repo.clients(conn), repo.taskPrefixes(conn), repo.users(conn), repo.projectStatuses(conn), repo.projectTypes(conn), repo.engagementTypes(conn),
  ]);
  return {
    clients: lookupMap(clients),
    prefixes: new Map(prefixes.map((p) => [String(p.task_prefix).toUpperCase(), p])),
    users: new Map(users.map((u) => [String(u.username).toLowerCase(), u])),
    statuses: lookupMap(statuses),
    types: lookupMap(types),
    engagements: lookupMap(engagements),
  };
}

/** The active lookup row a value names; a value not found, or not active, is a problem and gives null. */
function refOf(v, key, map, noun, problem) {
  if (!v[key]) return null;
  const r = map.get(v[key].toLowerCase());
  if (!r) problem(key, `"${q(v[key])}" is not ${noun}.`);
  else if (!r.is_active) problem(key, `"${q(v[key])}" is ${noun.replace(/^an? /, 'an inactive ')}. Choose an active one.`);
  return r && r.is_active ? r : null;
}

const CHECKS = {
  clients(row, v, ctx, problem) {
    if (v.name && ctx.clients.has(v.name.toLowerCase())) problem('name', `${q(v.name)} already exists (a duplicate of a client on file).`);
    else if (v.name) {
      const first = ctx.firstName(v.name, row.n);
      if (first) problem('name', `${q(v.name)} is in the file twice (rows ${first} and ${row.n}).`);
    }
    const contact = v.contactName || v.contactRole || v.contactEmail || v.contactPhone;
    if (contact && !v.contactName) problem('contactName', 'Empty: a contact needs a name (the row has a contact\'s role, e-mail or phone).');
    if (v.contactEmail && !EMAIL.test(v.contactEmail)) problem('contactEmail', `"${q(v.contactEmail)}" is not a valid e-mail address.`);
    if (v.contactPhone && !PHONE.test(v.contactPhone)) problem('contactPhone', `"${q(v.contactPhone)}" is not a phone number: use digits, spaces and + ( ) - only.`);
    return {
      f: {
        name: v.name,
        notes: v.notes || null,
        contact: v.contactName ? { name: v.contactName, role: v.contactRole || null, email: v.contactEmail || null, phone: v.contactPhone || null } : null,
      },
      title: v.name,
      subtitle: v.contactName ? `Contact: ${v.contactName}` : '',
    };
  },

  projects(row, v, ctx, problem) {
    const client = v.client ? ctx.clients.get(v.client.toLowerCase()) : null;
    if (v.client && !client) problem('client', `"${q(v.client)}" is not a client on file. Add it first or fix the spelling.`);

    const prefix = v.taskPrefix ? v.taskPrefix.toUpperCase() : '';
    if (prefix && !PREFIX.test(prefix)) problem('taskPrefix', `"${q(v.taskPrefix)}" is not a task key prefix: use 2 to 6 capital letters (A to Z), e.g. FLT.`);
    else if (prefix && ctx.prefixes.has(prefix)) problem('taskPrefix', `${prefix} is already used by ${ctx.prefixes.get(prefix).name}.`);
    else if (prefix) {
      const first = ctx.firstPrefix(prefix, row.n);
      if (first) problem('taskPrefix', `${prefix} is in the file twice (rows ${first} and ${row.n}).`);
    }

    const ref = (key, map, noun) => refOf(v, key, map, noun, problem);
    const type = ref('projectType', ctx.types, 'a project type');
    const engagement = ref('engagementType', ctx.engagements, 'an engagement type');
    const status = ref('status', ctx.statuses, 'a project status');

    const lead = v.lead ? ctx.users.get(v.lead.toLowerCase()) : null;
    if (v.lead && !lead) problem('lead', `"${q(v.lead)}" is not a user.`);
    else if (lead && !lead.is_active) problem('lead', `"${q(v.lead)}" is not an active user.`);

    const start = parseDate(row, 'startDate');
    const end = parseDate(row, 'endDate');
    if (start.problem) problem('startDate', start.problem);
    if (end.problem) problem('endDate', end.problem);
    if (start.iso && end.iso && end.iso < start.iso) problem('endDate', 'The end date is before the start date.');

    return {
      f: {
        name: v.name,
        clientId: client ? client.id : null,
        typeId: type ? type.id : null,
        engagementId: engagement ? engagement.id : null,
        statusId: status ? status.id : null,
        completed: !!status && status.category === 'completed',
        description: v.description || null,
        taskPrefix: prefix || null,
        startDate: start.iso || null,
        endDate: end.iso || null,
        lead,
      },
      title: v.name,
      subtitle: client ? client.name : '',
    };
  },

  servers(row, v, ctx, problem) {
    if (v.name && ctx.servers.has(v.name.toLowerCase())) problem('name', `${q(v.name)} already exists (a duplicate of a server on file).`);
    else if (v.name) {
      const first = ctx.firstName(v.name, row.n);
      if (first) problem('name', `${q(v.name)} is in the file twice (rows ${first} and ${row.n}).`);
    }
    const provider = refOf(v, 'provider', ctx.providers, 'a server provider', problem);
    if (v.address && !validAddress(v.address)) problem('address', `"${q(v.address)}" is not a valid address.`);
    const renewal = parseDate(row, 'renewalDate');
    if (renewal.problem) problem('renewalDate', renewal.problem);
    return {
      f: { name: v.name, providerId: provider ? provider.id : null, address: v.address, os: v.os || null, renewalDate: renewal.iso || null, notes: v.notes || null },
      title: v.name,
      subtitle: provider ? provider.name : '',
    };
  },
};

/**
 * Checks every row of a type: { problems: [{ row, field, problem }], ready: [{ n, f, title, subtitle }], rowsRead,
 * problemRows: [{ n, values, problems }] }.
 */
async function check(t, rows, conn = null) {
  const ctx = { ...(await contextFor(t.type, conn)), firstName: firstSeen(), firstPrefix: firstSeen() };
  const header = new Map(t.columns.map((c) => [c.key, c.header]));
  const order = new Map(t.columns.map((c, i) => [c.header, i]));
  const noun = t.noun[0];
  const problems = [];
  const ready = [];
  const problemRows = [];
  for (const row of rows) {
    const mine = [];
    const problem = (key, text) => mine.push({ row: row.n, field: header.get(key), problem: text });
    const v = row.values;
    for (const col of t.columns) {
      const value = v[col.key] || '';
      if (col.required && !value) problem(col.key, `Empty: every ${noun} needs ${/^[AEIOU]/i.test(col.header) ? 'an' : 'a'} ${inSentence(col.header)}.`);
      else if (col.max && value.length > col.max) problem(col.key, `Longer than ${col.max} characters.`);
    }
    const out = CHECKS[t.type](row, v, ctx, problem);
    if (mine.length) {
      mine.sort((a, b) => order.get(a.field) - order.get(b.field));
      problems.push(...mine);
      problemRows.push({ n: row.n, values: v, problems: mine });
    } else {
      ready.push({ n: row.n, ...out });
    }
  }
  return { rowsRead: rows.length, problems, ready, problemRows };
}

// ---------------------------------------------------------------------------------------------------- the routes' work

/** The imports the person may run, with their columns. */
function types(can) {
  return Object.values(TYPES)
    .filter((t) => can(`imports.${t.type}`, 'add'))
    .map((t) => ({
      type: t.type,
      label: t.label,
      noun: t.noun,
      list: t.list,
      maxFileBytes: MAX_FILE_BYTES,
      columns: t.columns.map((c) => ({ header: c.header, required: c.required, help: c.help || '' })),
    }));
}

/** The template: the columns in order, bold and frozen, the text columns formatted as text. */
async function template(typeName) {
  const t = requireType(typeName);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Office Internal System';
  wb.created = new Date();
  const ws = wb.addWorksheet(t.label, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = t.columns.map((c) => ({ header: c.header, key: c.key, width: Math.max(16, c.header.length + 4), style: c.text ? { numFmt: '@' } : {} }));
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.eachCell((cell) => { cell.border = { bottom: { style: 'thin' } }; });
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `${t.type}-template.xlsx` };
}

const reviewDto = (t, r) => ({
  type: t.type,
  rowsRead: r.rowsRead,
  readyCount: r.ready.length,
  problemRowCount: r.problemRows.length,
  problems: r.problems,
  ready: r.ready.map((x) => ({ row: x.n, title: x.title, subtitle: x.subtitle || '' })),
});

async function review(typeName, bytes) {
  const t = requireType(typeName);
  const rows = await readUpload(t, bytes);
  return reviewDto(t, await check(t, rows));
}

async function problemsFile(typeName, bytes) {
  const t = requireType(typeName);
  const r = await check(t, await readUpload(t, bytes));
  const columns = [
    { key: 'row', header: 'Row', width: 8 },
    ...t.columns.map((c) => ({ key: c.key, header: c.header, width: Math.max(16, c.header.length + 4) })),
    { key: 'problems', header: 'Problems', width: 60 },
  ];
  const rows = r.problemRows.map((p) => ({
    ...p.values,
    row: p.n,
    problems: p.problems.map((x) => `${x.field}: ${x.problem}`).join(' '),
  }));
  return { buffer: await buildWorkbook({ sheet: 'Problem Rows', columns, rows }), filename: `${t.type}-problem-rows.xlsx` };
}

// ---------------------------------------------------------------------------------------------------- writing

const plainDate = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);

/** One ready row written, with its audit rows, as the owning module's New dialog writes it. */
const WRITERS = {
  async clients(x, tx, ctx) {
    const conn = tx.connection;
    const id = await projectsRepo.insertClient({ name: x.f.name, notes: x.f.notes }, ctx.userId, conn);
    await audit.record(tx, ctx.actor, { action: 'INSERT', table: 'clients', recordId: id, after: { name: x.f.name, notes: x.f.notes } });
    const k = x.f.contact;
    if (k) {
      const contactId = await projectsRepo.insertContact(id, k, ctx.userId, conn);
      await audit.record(tx, ctx.actor, {
        action: 'INSERT', table: 'client_contacts', recordId: `${id}/${contactId}`,
        after: { contact: k.name, role: k.role, email: k.email, phone: k.phone },
      });
    }
    return { row: x.n, id, title: x.title, subtitle: x.subtitle, href: `clients?open=${id}` };
  },

  async projects(x, tx, ctx) {
    const conn = tx.connection;
    const { lead, ...f } = x.f;
    const id = await projectsRepo.insertProject(f, ctx.userId, conn);
    const r = await projectsRepo.findProject(id, conn);
    // the fields projects.service.js keeps for a project: readable names, never ids
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'projects', recordId: id,
      after: {
        name: r.name,
        client: r.client_name,
        project_type: r.type_name,
        engagement_type: r.engagement_name,
        status: r.status_name,
        description: r.description,
        start_date: plainDate(r.start_date),
        end_date: plainDate(r.end_date),
        completed_on: r.completed_on,
        task_prefix: r.task_prefix,
      },
    });
    const memberId = await projectsRepo.insertMember(id, lead.id, 'lead', ctx.userId, conn);
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'project_members', recordId: `${id}/${memberId}`,
      changes: [{ field: 'member', from: null, to: lead.full_name }, { field: 'role', from: null, to: 'Lead' }],
    });
    return { row: x.n, id, title: x.title, subtitle: x.subtitle, href: `projects/${id}` };
  },

  async servers(x, tx, ctx) {
    const conn = tx.connection;
    const id = await hostingRepo.insertServer(x.f, ctx.userId, conn);
    const r = await hostingRepo.findServer(id, conn);
    // the fields hosting.service.js keeps for a server
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'servers', recordId: id,
      after: { name: r.name, provider: r.provider, address: r.address, os: r.os, renewal_date: plainDate(r.renewal_date), notes: r.notes },
    });
    return { row: x.n, id, title: x.title, subtitle: x.subtitle, href: `servers/${id}` };
  },
};

const CHANGED = 'The file or the records on file changed since the review, so nothing was imported. Review the file again.';

async function importRows(typeName, bytes, expectRaw, ctx) {
  const t = requireType(typeName);
  const expect = expectRaw === undefined || expectRaw === null || expectRaw === '' ? null : Number.parseInt(expectRaw, 10);
  const rows = await readUpload(t, bytes);
  let result;
  try {
    result = await db.transaction(async (tx) => {
      const r = await check(t, rows, tx.connection);
      if (!r.ready.length) {
        throw validationError('No row is ready to import: fix the problem rows in the file and review it again.', { file: 'No row is ready to import.' });
      }
      if (expect !== null && expect !== r.ready.length) throw conflict(CHANGED, 'IMPORT_CHANGED');
      const records = [];
      for (const x of r.ready) records.push(await WRITERS[t.type](x, tx, ctx));
      return { r, records };
    });
  } catch (err) {
    // another person saved the same name or prefix between the check and the write: the unique key refused it
    if (err && err.code === 'ER_DUP_ENTRY') throw conflict(CHANGED, 'IMPORT_CHANGED');
    throw err;
  }
  return {
    type: t.type,
    rowsRead: result.r.rowsRead,
    imported: result.records.length,
    problemRowCount: result.r.problemRows.length,
    records: result.records,
  };
}

module.exports = { types, template, review, problemsFile, importRows, MAX_FILE_BYTES };
