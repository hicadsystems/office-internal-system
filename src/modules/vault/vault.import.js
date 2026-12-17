'use strict';

/*
 * Import Passwords (WP7; plan, section 7: "import current passwords once, then change them"). The one-time move of the
 * passwords kept in spreadsheets into the vault, administrators only (imports.secrets add, on the routes). D5's design:
 * Vault > Import Passwords (docs/design/demo/55-vault-ops.js).
 *
 *   templates()                         the four templates, each with its spreadsheet columns and the targets a
 *                                       column may be mapped to (labels and rules only, never a value)
 *   templateFile(code)                  an empty .xlsx with the template's columns (text cells, so 0123 stays 0123)
 *   columns(code, bytes)                the file's columns (its first row) with the target chosen for each by its
 *                                       name, and how many rows it has. Nothing else of the file is answered
 *   review(code, mapText, bytes)        every row read and checked; nothing saved. The rows (row, label, scope,
 *                                       ready), the counts and the problem rows (row, the file's column, the
 *                                       problem). NEVER a value: a value is only checked for being there
 *   importRows(code, mapText, bytes, expect, ctx)   reads and checks the file again, then writes the ready rows in ONE
 *                                       transaction, each encrypted and audited as Add Secret writes it (INSERT, no
 *                                       value). `expect` is the ready count the person confirmed: a different count
 *                                       saves nothing (409 IMPORT_CHANGED)
 *
 * The file is an .xlsx of at most MAX_FILE_BYTES, sent as the request's raw bytes. It is read IN MEMORY
 * (exceljs from the buffer) and never written anywhere: not storage/imports/, not a temporary file. Once a request
 * ends nothing of it is kept; the browser keeps the chosen file and sends it again for the next step.
 *
 * The column map travels as target codes only (`map=1:label;2:scope;4:field.password`): the column's number in the
 * file and what it holds. Never a header, never a value.
 *
 * A row is checked the way Add Secret checks it (vault.templates.buildPayload) and placed where Add Secret may place
 * it (vault.access.canAddAt). Its Scope names a server, a project, "Project · Environment" (a slash works too) or
 * Company, any letter case; a name that is not found, or that names two places, is a problem row, never a guess. A
 * label already used by a secret in the same scope, on file or earlier in the file, is a problem row.
 *
 * Problems name the file's column and say what is wrong: they quote a label or a scope (never a secret's value).
 */
const ExcelJS = require('exceljs');
const db = require('../../db');
const { AppError, validationError, conflict, notFound } = require('../../shared/errors');
const access = require('./vault.access');
const templates = require('./vault.templates');
const vault = require('./vault.service');
const repo = require('./vault.ops.repo');

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_COLUMNS = 50;
const MAX_ROWS = 2000;
const XLSX_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // an .xlsx is a zip file
const LABEL_MAX = 150;
const TARGET = /^(label|scope|notes|pair|field\.[a-z]+)$/;

// a label or a scope quoted in a problem: never more than 60 characters of it
const q = (s) => {
  const t = String(s ?? '');
  return t.length > 60 ? `${t.slice(0, 57)}...` : t;
};
const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
const article = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

// ---------------------------------------------------------------------------------------------------- templates

// the names a column is recognised by, besides its own label (D5: "the matching names chosen for you")
const NAMES = {
  label: ['label', 'name', 'system', 'title', 'account', 'what'],
  scope: ['scope', 'where', 'belongs to', 'project', 'server', 'environment'],
  notes: ['notes', 'note', 'comments', 'comment', 'remarks'],
  'field.ip': ['ip address', 'ip', 'address', 'server ip'],
  'field.port': ['port', 'ssh port'],
  'field.user': ['user', 'username', 'user name', 'login', 'login name'],
  'field.password': ['password', 'pwd', 'pass', 'passwd', 'passcode'],
  'field.url': ['panel url', 'url', 'link', 'cpanel url', 'login url'],
  'field.host': ['host', 'hostname', 'db host', 'database host'],
  'field.name': ['database name', 'database', 'db name', 'db', 'schema'],
};

function requireTemplate(code) {
  const t = templates.templateOf(code);
  if (!t) throw notFound('There is no such template.', 'NO_SUCH_TEMPLATE');
  return t;
}

/** What a column of this template's file may hold: [{ value, label, required, secret }]. */
function targetsOf(t) {
  return [
    { value: 'label', label: 'Label', required: true, secret: false },
    { value: 'scope', label: 'Scope (the name)', required: true, secret: false },
    ...t.fields.map((f) => ({ value: `field.${f.key}`, label: f.password ? `${f.label} (secret)` : f.label, required: f.required, secret: !!f.password })),
    ...(t.pairs ? [{ value: 'pair', label: 'A key and value (the column\'s name is the key)', required: false, secret: true }] : []),
    { value: 'notes', label: 'Notes', required: false, secret: false },
  ];
}

/** The template's spreadsheet columns, in order: [{ header, target, required, secret, help }]. */
function columnsOf(t) {
  return [
    { header: 'Label', target: 'label', required: true, secret: false, help: 'What the list shows. Never the secret itself.' },
    { header: 'Scope', target: 'scope', required: true, secret: false, help: 'The name of a project, an environment ("Project · Environment"), a server, or Company.' },
    ...t.fields.map((f) => ({ header: f.label, target: `field.${f.key}`, required: f.required, secret: !!f.password, help: '' })),
    ...(t.pairs ? [{ header: 'API_KEY', target: 'pair', required: false, secret: true, help: 'Pairs such as API_KEY: each column\'s name is the key, its cells the values. Add a column per key.' }] : []),
    { header: 'Notes', target: 'notes', required: false, secret: false, help: 'Optional; encrypted with the values.' },
  ];
}

function templates_() {
  return templates.CODES.map((code) => {
    const t = templates.TEMPLATES[code];
    return {
      code: t.code,
      label: t.label,
      icon: t.icon,
      pairs: t.pairs,
      columns: columnsOf(t),
      targets: targetsOf(t),
      maxFileBytes: MAX_FILE_BYTES,
    };
  });
}

async function templateFile(code) {
  const t = requireTemplate(code);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Office Internal System';
  wb.created = new Date();
  const ws = wb.addWorksheet(`${t.label} Secrets`, { views: [{ state: 'frozen', ySplit: 1 }] });
  // every column is text, so a password or a port such as 0123 keeps its leading zero
  ws.columns = columnsOf(t).map((c) => ({ header: c.header, key: c.target, width: Math.max(18, c.header.length + 6), style: { numFmt: '@' } }));
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.eachCell((cell) => { cell.border = { bottom: { style: 'thin' } }; });
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), filename: `${t.label.toLowerCase()}-secrets-template.xlsx` };
}

// ---------------------------------------------------------------------------------------------------- the file

/** A cell's text exactly as typed (rich text, links, formulas' results, numbers); `trim` for plain columns. */
function cellValue(value, trim) {
  let s;
  if (value === null || value === undefined) s = '';
  else if (value instanceof Date) s = Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  else if (typeof value === 'object') {
    if (Array.isArray(value.richText)) s = value.richText.map((x) => x.text).join('');
    else if (value.text !== undefined) s = typeof value.text === 'object' ? cellValue(value.text, false) : String(value.text);
    else if (value.result !== undefined) s = cellValue(value.result, false);
    else s = '';
  } else s = String(value);
  return trim ? s.trim() : s;
}

/**
 * Reads the workbook in memory: { headers: [{ index, header }], rows: [{ n, cells: Map(index -> raw value) }] }.
 * The bytes are never written anywhere.
 */
async function readFile(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw validationError('Choose a file to import.', { file: 'Choose an .xlsx file.' });
  if (bytes.length > MAX_FILE_BYTES) throw new AppError(413, 'IMPORT_TOO_LARGE', 'The file is larger than 5 MB. Split it into smaller files.');
  if (bytes.length < XLSX_MAGIC.length || !bytes.subarray(0, XLSX_MAGIC.length).equals(XLSX_MAGIC)) {
    throw validationError('That file is not an Excel workbook (.xlsx). Download the template and fill it in.', { file: 'Choose an .xlsx file.' });
  }
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes);
  } catch (_) {
    throw validationError('The file could not be read as an Excel workbook (.xlsx). Save it again from Excel and retry.', { file: 'The file could not be read.' });
  }
  const ws = wb.worksheets[0];
  if (!ws) throw validationError('The file has no sheet. Download the template and fill it in.', { file: 'The file has no sheet.' });

  const headers = [];
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, index) => {
    const header = cellValue(cell.value, true).replace(/\s+/g, ' ');
    if (header) headers.push({ index, header: header.slice(0, 100) });
  });
  if (!headers.length) {
    throw validationError('The file\'s first row must name its columns (Label, Scope and the values). Download the template and copy your rows into it.', { file: 'The first row names no column.' });
  }
  if (headers.length > MAX_COLUMNS) throw validationError(`The file has more than ${MAX_COLUMNS} columns. Keep only the ones to import.`, { file: 'Too many columns.' });

  const rows = [];
  for (let n = 2; n <= ws.rowCount; n += 1) {
    const row = ws.getRow(n);
    const cells = new Map();
    let any = false;
    for (const { index } of headers) {
      const v = row.getCell(index).value;
      cells.set(index, v);
      if (cellValue(v, true) !== '') any = true;
    }
    if (any) rows.push({ n, cells });
    if (rows.length > MAX_ROWS) throw validationError(`The file has more than ${MAX_ROWS} rows. Split it into smaller files.`, { file: 'Too many rows.' });
  }
  return { headers, rows };
}

/** The target each column is given by its name: the first column with a recognised name wins each target. */
function suggest(t, headers) {
  const targets = targetsOf(t);
  const taken = new Set();
  return headers.map(({ index, header }) => {
    const h = norm(header);
    let target = '';
    for (const x of targets) {
      if (x.value === 'pair' || taken.has(x.value)) continue;
      const names = [norm(x.label.replace(/ \((secret|the name)\)$/, '')), ...(NAMES[x.value] || [])];
      if (names.includes(h)) { target = x.value; break; }
    }
    if (!target && t.pairs && /^[A-Za-z0-9_.\- ]+$/.test(header) && !Object.values(NAMES).flat().includes(h)) target = 'pair';
    if (target && target !== 'pair') taken.add(target);
    return { index, header, target };
  });
}

/** A Generic secret's key from a column's name: letters, digits, _ . and - (anything else becomes _). */
const pairKey = (header) => (String(header).trim().replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 100) || 'VALUE');

/**
 * Reads `map` ("1:label;2:scope;4:field.password") against the file's columns: { byTarget, pairs: [{ index, header,
 * key }], notes, used }. Every required target must be mapped once; a target other than a pair, once at most.
 */
function parseMap(t, mapText, headers) {
  const byIndex = new Map(headers.map((x) => [x.index, x.header]));
  const allowed = new Map(targetsOf(t).map((x) => [x.value, x]));
  const byTarget = new Map();
  const pairs = [];
  const fail = (message) => { throw validationError(message, { map: message }); };
  const parts = String(mapText || '').split(';').map((s) => s.trim()).filter(Boolean);
  if (parts.length > MAX_COLUMNS) fail('Too many columns in the map.');
  for (const part of parts) {
    const m = /^(\d{1,3}):(.*)$/.exec(part);
    if (!m) fail('The column map could not be read. Map the columns again.');
    const index = Number(m[1]);
    const target = m[2];
    if (!target) continue; // ignored
    if (!byIndex.has(index)) fail('The column map names a column the file does not have. Map the columns again.');
    if (!TARGET.test(target) || !allowed.has(target)) fail(`A column is mapped to something the ${t.label} template does not hold. Map the columns again.`);
    if (target === 'pair') {
      pairs.push({ index, header: byIndex.get(index), key: pairKey(byIndex.get(index)) });
      continue;
    }
    if (byTarget.has(target)) fail(`Two columns are mapped to ${allowed.get(target).label.replace(/ \(.*\)$/, '')}. Each goes to one column.`);
    byTarget.set(target, { index, header: byIndex.get(index) });
  }
  for (const x of allowed.values()) {
    if (x.required && !byTarget.has(x.value)) fail(`Choose the column that holds the ${x.label.replace(/ \(.*\)$/, '').toLowerCase()}.`);
  }
  if (t.pairs && !pairs.length) fail('Choose at least one column that holds a key and value.');
  const keys = new Set();
  for (const p of pairs) {
    if (keys.has(p.key)) fail(`Two columns give the same key (${p.key}). Rename one in the file.`);
    keys.add(p.key);
  }
  return { byTarget, pairs };
}

// ---------------------------------------------------------------------------------------------------- the scope

/** The places a secret can go, by the names a file may use. */
async function scopeIndex(conn) {
  const { projects, environments, servers } = await repo.importScopes(conn);
  const add = (map, key, place) => {
    const k = norm(key);
    if (!k) return;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(place);
  };
  const named = new Map(); // a project's or a server's name
  const envs = new Map(); // "project|environment type"
  for (const p of projects) add(named, p.name, { scopeType: 'project', projectId: Number(p.id), environmentId: null, serverId: null, isProduction: false, label: `Project · ${p.name}`, key: `p${p.id}` });
  for (const s of servers) add(named, s.name, { scopeType: 'server', projectId: null, environmentId: null, serverId: Number(s.id), isProduction: false, label: `Server · ${s.name}`, key: `s${s.id}` });
  for (const e of environments) {
    const place = {
      scopeType: 'environment', projectId: Number(e.project_id), environmentId: Number(e.id), serverId: null,
      isProduction: !!Number(e.is_production), label: `${e.project_name} · ${e.type_name}`, key: `e${e.id}`,
    };
    add(envs, `${e.project_name}|${e.type_name}`, place);
    if (norm(e.type_code) !== norm(e.type_name)) add(envs, `${e.project_name}|${e.type_code}`, place);
  }
  return { named, envs };
}

const COMPANY = { scopeType: 'company', projectId: null, environmentId: null, serverId: null, isProduction: false, label: 'Company', key: 'c' };

/** { place } or { problem } for a scope as the file names it. */
function resolveScope(text, index) {
  const s = String(text || '').trim();
  if (norm(s) === 'company') return { place: COMPANY };
  const split = /^(.+?)\s*[·/]\s*(.+)$/.exec(s);
  let found = [];
  if (split) found = index.envs.get(`${norm(split[1])}|${norm(split[2])}`) || [];
  if (!found.length) found = index.named.get(norm(s)) || [];
  if (found.length === 1) return { place: found[0] };
  if (found.length > 1) return { problem: `"${q(s)}" names more than one place on file. Use "Project · Environment" or rename one.` };
  return { problem: `"${q(s)}" is not a server, project or environment on file.` };
}

const scopeKeyOf = (r) => {
  if (r.scope_type === 'company') return 'c';
  if (r.scope_type === 'server') return `s${r.server_id}`;
  if (r.scope_type === 'environment') return `e${r.environment_id}`;
  return `p${r.project_id}`;
};

// ---------------------------------------------------------------------------------------------------- checking

/**
 * Checks every row: { rowsRead, rows: [{ row, label, scope, ready }], problems: [{ row, field, problem }],
 * ready: [{ n, label, place, payload }] }. `ready` holds the values to encrypt and never leaves this file's callers.
 */
async function check(t, file, map, user, conn = null) {
  const index = await scopeIndex(conn);
  const onFile = new Set((await repo.labelsInScopes(conn)).map((r) => `${scopeKeyOf(r)}|${norm(r.label)}`));
  const inFile = new Map();
  const col = (target) => map.byTarget.get(target);
  const header = (target) => (col(target) ? col(target).header : '');
  const fieldsByKey = new Map(t.fields.map((f) => [f.key, f]));

  const rows = [];
  const problems = [];
  const ready = [];
  for (const r of file.rows) {
    const mine = [];
    const problem = (field, text) => mine.push({ row: r.n, field, problem: text });
    const value = (target, trim = true) => (col(target) ? cellValue(r.cells.get(col(target).index), trim) : '');

    const label = value('label');
    if (!label) problem(header('label'), 'Empty: every secret needs a label.');
    else if (label.length > LABEL_MAX) problem(header('label'), `Longer than ${LABEL_MAX} characters.`);

    const scopeText = value('scope');
    let place = null;
    if (!scopeText) problem(header('scope'), 'Empty: every secret needs a scope (a server, a project, "Project · Environment" or Company).');
    else {
      const s = resolveScope(scopeText, index);
      if (s.problem) problem(header('scope'), s.problem);
      else if (!(await access.canAddAt(user, s.place))) problem(header('scope'), `You may not add a secret to ${q(s.place.label)}.`);
      else place = s.place;
    }

    if (label && place) {
      const k = `${place.key}|${norm(label)}`;
      if (onFile.has(k)) problem(header('label'), `A secret called "${q(label)}" already exists in this scope.`);
      else if (inFile.has(k)) problem(header('label'), `A secret called "${q(label)}" already exists in this scope (row ${inFile.get(k)}).`);
      else inFile.set(k, r.n);
    }

    // the values, checked as Add Secret checks them; a password or a pair's value is taken exactly as typed
    const fields = {};
    for (const f of t.fields) fields[f.key] = value(`field.${f.key}`, !f.password);
    const pairs = map.pairs
      .map((p) => ({ key: p.key, value: cellValue(r.cells.get(p.index), false) }))
      .filter((p) => p.value !== '');
    const notes = value('notes');
    if (t.pairs && !pairs.length) {
      problem(map.pairs[0].header, 'Empty: there is nothing to store.');
    } else {
      const built = templates.buildPayload(t.code, { fields, pairs, notes }, null);
      for (const key of Object.keys(built.errors)) {
        const m = /^fields\.(.+)$/.exec(key);
        if (m) {
          const f = fieldsByKey.get(m[1]);
          const tooLong = fields[m[1]].length > templates.LIMITS.value;
          problem(header(`field.${m[1]}`), tooLong
            ? `Longer than ${templates.LIMITS.value} characters.`
            : f.password ? 'Empty: there is nothing to store.' : `Empty: every ${t.label} secret needs ${article(f.label)} ${f.label.toLowerCase()}.`);
        } else if (key === 'notes') {
          problem(header('notes'), `Longer than ${templates.LIMITS.notes} characters.`);
        } else {
          const pm = /^pairs\.(\d+)\.(key|value)$/.exec(key);
          const p = pm ? map.pairs.find((x) => x.key === pairs[Number(pm[1])].key) : null;
          problem(p ? p.header : map.pairs[0].header, pm && pm[2] === 'value' ? `Longer than ${templates.LIMITS.value} characters.` : 'The column\'s name cannot be a key.');
        }
      }
      if (!mine.length) ready.push({ n: r.n, label, place, payload: built.payload });
    }

    rows.push({ row: r.n, label, scope: place ? place.label : scopeText, ready: !mine.length });
    problems.push(...mine);
  }
  return { rowsRead: file.rows.length, rows, problems, ready };
}

const userOf = (ctx) => ({ id: ctx.userId, fullAccess: ctx.fullAccess });

// ---------------------------------------------------------------------------------------------------- the routes' work

async function columns(code, bytes) {
  const t = requireTemplate(code);
  const file = await readFile(bytes);
  return { template: t.code, rowCount: file.rows.length, columns: suggest(t, file.headers) };
}

async function review(code, mapText, bytes, ctx) {
  const t = requireTemplate(code);
  const file = await readFile(bytes);
  const map = parseMap(t, mapText, file.headers);
  const r = await check(t, file, map, userOf(ctx));
  const problemRows = new Set(r.problems.map((p) => p.row));
  return {
    template: t.code,
    rowsRead: r.rowsRead,
    readyCount: r.ready.length,
    problemRowCount: problemRows.size,
    rows: r.rows,
    problems: r.problems,
  };
}

const CHANGED = 'The file or the secrets on file changed since the preview, so nothing was imported. Preview the file again.';

async function importRows(code, mapText, bytes, expectRaw, ctx) {
  const t = requireTemplate(code);
  const expect = expectRaw === undefined || expectRaw === null || expectRaw === '' ? null : Number.parseInt(expectRaw, 10);
  const file = await readFile(bytes);
  const map = parseMap(t, mapText, file.headers);
  const result = await db.transaction(async (tx) => {
    const r = await check(t, file, map, userOf(ctx), tx.connection);
    if (!r.ready.length) {
      throw validationError('No row is ready to import: fix the problem rows in the file and preview it again.', { file: 'No row is ready to import.' });
    }
    if (expect !== null && expect !== r.ready.length) throw conflict(CHANGED, 'IMPORT_CHANGED');
    const secrets = [];
    for (const x of r.ready) {
      const id = await vault.insertImported(tx, ctx, { place: x.place, template: t.code, label: x.label, payload: x.payload });
      secrets.push({ row: x.n, id, label: x.label, scope: x.place.label });
    }
    return { r, secrets };
  });
  return {
    template: t.code,
    rowsRead: result.r.rowsRead,
    imported: result.secrets.length,
    problemRowCount: new Set(result.r.problems.map((p) => p.row)).size,
    secrets: result.secrets,
  };
}

module.exports = { templates: templates_, templateFile, columns, review, importRows, MAX_FILE_BYTES, cellValue, pairKey };
