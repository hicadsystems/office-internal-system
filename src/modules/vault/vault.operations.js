'use strict';

/*
 * Restore Drill and Keys (WP7; plan, sections 2 and 10; D5's design, Vault > Restore Drill and Keys). Administrators
 * only (vault.operations view and add, on the routes). Names, dates and results only: never a secret, a password or
 * a key, here or in the audit rows.
 *
 *   status(ctx)                  the page's head: the last drill, its age, whether one is due (vault.drill_days, or
 *                                none recorded), the next due day, the key custodians, and what the person may do
 *   listDrills(query)            the drill history, newest first, 10 a page
 *   drillChoices(ctx)            Record Drill's Done By: the active administrators (the person asking marked `me`)
 *   recordDrill(body, ctx)       Record Drill: { drilledOn: 'YYYY-MM-DD', doneBy, result, notes } (INSERT audited)
 *   checkCustodian(id, body, ctx)   Record a Check: { checkedOn } (UPDATE audited)
 *   setCustodian(body, ctx)      Name Custodian and Change: { copy, userId, holdsSince } (INSERT or UPDATE audited)
 *   nameCustodian({ copy, username, since }, actor)   the same from scripts/vault/custodian.js (by SYSTEM)
 *   drillDue(today)              for the daily reminder: { due, lastDrill, ageDays, days }
 *
 * The restore drill's own checks (scripts/vault/restore-drill.js; docs/runbooks/restore-drill.md):
 *   makeCanary(actor)            a company secret made for the drill: a random value that is NOT a credential, its
 *                                label ending with the first 12 hexadecimal characters of the value's SHA-256. Made
 *                                once, before the backup the drill restores; nobody needs to see its value
 *   readCanary()                 decrypts the newest canary with the key provider's key and checks the value against its
 *                                label: { label, keyVersion, ok } (never the value)
 *   checkPictures(storageRoot)   every photo and logo the restored records name, read from storageRoot and decoded
 *                                as the app decodes an upload: { photos: { named, shown, problems }, logos: { ... } }
 *
 * A day is the company's (system.time_zone): a drill or a check is never in the future.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../../db');
const aesGcm = require('../../shared/crypto/aes-gcm');
const image = require('../../shared/image');
const audit = require('../../shared/audit');
const settings = require('../../shared/settings');
const printouts = require('../../shared/printouts');
const { personDto } = require('../../shared/person');
const { pageOf } = require('../../shared/paging');
const { validationError, notFound } = require('../../shared/errors');
const repo = require('./vault.ops.repo');
const vaultRepo = require('./vault.repo');

const RESULTS = { passed: 'Passed', partial: 'Partly', failed: 'Failed' };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const NOTES_MAX = 2000;

const idOf = (v) => {
  const n = Number.parseInt(v, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const plainDate = (v) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);
const dayNumber = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86400000);
const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 86400000).toISOString().slice(0, 10);
const realDay = (iso) => ISO_DATE.test(String(iso || '')) && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;

function drillDto(r) {
  return {
    id: Number(r.id),
    drilledOn: plainDate(r.drilled_on),
    result: r.result,
    resultLabel: RESULTS[r.result] || r.result,
    notes: r.notes || '',
    by: personDto(r, { prefix: 'by_' }),
  };
}

function custodianDto(r) {
  return {
    id: Number(r.id),
    copy: r.copy_code,
    person: personDto(r, { prefix: 'user_' }),
    active: !!Number(r.user_active),
    // the holder is no longer an active administrator: the page asks for a new one
    needsNewHolder: !Number(r.user_active) || !Number(r.user_full_access),
    holdsSince: plainDate(r.holds_since),
    lastCheckedOn: plainDate(r.last_checked_on),
  };
}

/** Whether a drill is due on `today`: none recorded, or the last one older than vault.drill_days. */
async function drillDue(today, conn = null) {
  const days = await settings.number('vault.drill_days', conn);
  const last = await repo.lastDrill(conn);
  if (!last) return { due: true, lastDrill: null, ageDays: null, days, nextDueOn: null };
  const on = plainDate(last.drilled_on);
  const ageDays = dayNumber(today) - dayNumber(on);
  return { due: ageDays > days, lastDrill: drillDto(last), ageDays, days, nextDueOn: addDays(on, days) };
}

async function status(ctx) {
  const today = await printouts.todayIso();
  const due = await drillDue(today);
  return {
    today,
    drillDays: due.days,
    lastDrill: due.lastDrill,
    ageDays: due.ageDays,
    overdue: due.due,
    nextDueOn: due.nextDueOn,
    custodians: (await repo.listCustodians()).map(custodianDto),
    canAdd: ctx.can('vault.operations', 'add'),
  };
}

async function listDrills(query = {}) {
  const p = pageOf(query);
  const { items, total } = await repo.listDrills(p);
  return { items: items.map(drillDto), total, page: p.page, pageSize: p.pageSize, totalPages: Math.max(1, Math.ceil(total / p.pageSize)) };
}

/** Done By's choices: the active administrators, the person asking marked `me` (Done By starts on them). */
async function drillChoices(ctx) {
  return (await repo.activeAdministrators()).map((u) => ({ ...personDto(u), me: Number(u.id) === Number(ctx.userId) }));
}

async function recordDrill(body = {}, ctx) {
  const today = await printouts.todayIso();
  const errors = {};
  const drilledOn = String(body.drilledOn || '').trim();
  if (!drilledOn) errors.drilledOn = 'Enter the day the drill was done.';
  else if (!realDay(drilledOn)) errors.drilledOn = 'Enter a real date (dd/mm/yyyy).';
  else if (drilledOn > today) errors.drilledOn = 'The drill cannot be in the future.';
  const result = String(body.result || '');
  if (!RESULTS[result]) errors.result = 'Choose the result.';
  const notes = String(body.notes ?? '').trim();
  if (notes.length > NOTES_MAX) errors.notes = `At most ${NOTES_MAX} characters.`;
  const doneById = idOf(body.doneBy);

  const id = await db.transaction(async (tx) => {
    const admins = await repo.activeAdministrators(tx.connection);
    const by = admins.find((u) => Number(u.id) === doneById);
    if (!by) errors.doneBy = 'Choose the administrator who did the drill.';
    if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
    const newId = await repo.insertDrill({ drilledOn, doneBy: by.id, result, notes: notes || null }, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'INSERT', table: 'restore_drills', recordId: newId,
      after: { drilled_on: drilledOn, done_by: by.full_name, result: RESULTS[result], notes: notes || null },
    });
    return newId;
  });
  return drillDto(await repo.findDrill(id));
}

async function checkCustodian(idRaw, body = {}, ctx) {
  const today = await printouts.todayIso();
  const id = idOf(idRaw);
  return db.transaction(async (tx) => {
    const k = id ? await repo.findCustodian(id, tx.connection, { lock: true }) : null;
    if (!k) throw notFound('There is no such key custodian.');
    const checkedOn = String(body.checkedOn || '').trim();
    const since = plainDate(k.holds_since);
    let error = null;
    if (!checkedOn) error = 'Enter the day the copy was checked.';
    else if (!realDay(checkedOn)) error = 'Enter a real date (dd/mm/yyyy).';
    else if (checkedOn > today) error = 'The check cannot be in the future.';
    else if (checkedOn < since) error = 'The check cannot be before the custodian took the copy.';
    if (error) throw validationError(error, { checkedOn: error });
    await repo.checkCustodian(k.id, checkedOn, ctx.userId, tx.connection);
    await audit.record(tx, ctx.actor, {
      action: 'UPDATE', table: 'key_custodians', recordId: k.id,
      changes: [
        { field: 'copy', from: k.copy_code, to: k.copy_code },
        { field: 'custodian', from: k.user_full_name, to: k.user_full_name },
        { field: 'last_checked_on', from: plainDate(k.last_checked_on), to: checkedOn },
      ],
    });
    return custodianDto(await repo.findCustodian(k.id, tx.connection));
  });
}

/**
 * Names the holder of copy A or B (owner, 17/12/2026: on the page, Name Custodian and Change; and
 * scripts/vault/custodian.js for a server nobody can sign in to yet). The holder must be an active administrator, the
 * two copies are held by two different people, and the day they took it is a real day, not in the future. Naming
 * someone else for a copy replaces its holder, and the new holder's last check starts again (never checked). Audited:
 * INSERT for a copy's first holder, UPDATE for a change. Errors are keyed by the dialog's fields (copy, userId,
 * holdsSince).
 */
async function assignCustodian(tx, { copy, user, since }, actor, by) {
  const code = String(copy || '').toUpperCase();
  const fail = (field, message) => { throw validationError(message, { [field]: message }); };
  if (!['A', 'B'].includes(code)) fail('copy', 'The copy is A or B.');
  if (!user || !Number(user.is_active) || !Number(user.full_access)) fail('userId', 'A custodian must be an active administrator.');
  if (!realDay(since)) fail('holdsSince', 'Enter a real date (dd/mm/yyyy).');
  if (since > await printouts.todayIso()) fail('holdsSince', 'The day cannot be in the future.');
  const other = await repo.findCustodianByCopy(code === 'A' ? 'B' : 'A', tx.connection);
  if (other && Number(other.user_id) === Number(user.id)) fail('userId', 'The two copies are held by two different administrators: this one holds the other copy.');
  const was = await repo.findCustodianByCopy(code, tx.connection);
  if (was) {
    await repo.replaceCustodian(was.id, { userId: user.id, since }, by, tx.connection);
    await audit.record(tx, actor, {
      action: 'UPDATE', table: 'key_custodians', recordId: was.id,
      changes: [
        { field: 'copy', from: code, to: code },
        { field: 'custodian', from: was.user_full_name, to: user.full_name },
        { field: 'holds_since', from: plainDate(was.holds_since), to: since },
        { field: 'last_checked_on', from: plainDate(was.last_checked_on), to: null },
      ],
    });
    return custodianDto(await repo.findCustodian(was.id, tx.connection));
  }
  const newId = await repo.insertCustodian({ copy: code, userId: user.id, since }, by, tx.connection);
  await audit.record(tx, actor, {
    action: 'INSERT', table: 'key_custodians', recordId: newId,
    after: { copy: code, custodian: user.full_name, holds_since: since },
  });
  return custodianDto(await repo.findCustodian(newId, tx.connection));
}

/** Name Custodian and Change, on the page: { copy, userId, holdsSince: 'YYYY-MM-DD' }. */
async function setCustodian(body = {}, ctx) {
  return db.transaction(async (tx) => {
    const id = idOf(body.userId);
    const user = id ? await repo.findUser(id, tx.connection) : null;
    return assignCustodian(tx, { copy: body.copy, user, since: String(body.holdsSince || '').trim() }, ctx.actor, ctx.userId);
  });
}

/** scripts/vault/custodian.js: the same, by username, audited by SYSTEM. */
async function nameCustodian({ copy, username, since }, actor) {
  return db.transaction(async (tx) => {
    const user = await repo.findUserByUsername(String(username || ''), tx.connection);
    return assignCustodian(tx, { copy, user, since }, actor, null);
  });
}

// ---------------------------------------------------------------------------------------------------- the restore drill

const CANARY_PREFIX = 'Restore drill canary ';
const fingerprint = (value) => crypto.createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 12);

/** Makes the drill's canary once: { made, label } (made false when one is already on file). */
async function makeCanary(actor) {
  return db.transaction(async (tx) => {
    const [have] = await repo.canaries(CANARY_PREFIX, tx.connection);
    if (have) return { made: false, label: have.label };
    const value = crypto.randomBytes(24).toString('hex');
    const label = `${CANARY_PREFIX}${fingerprint(value)}`;
    const payload = {
      fields: {},
      pairs: [{ key: 'CANARY', value }],
      notes: 'Made for the restore drill: not a credential. Its label ends with the first 12 characters of the SHA-256 of this value, so a drill confirms it reads correctly without anyone seeing it.',
    };
    const box = aesGcm.encrypt(JSON.stringify(payload));
    const id = await vaultRepo.insertSecret({ scopeType: 'company', projectId: null, environmentId: null, serverId: null, template: 'GENERIC', label }, box, null, tx.connection);
    await audit.record(tx, actor, {
      action: 'INSERT', table: 'secrets', recordId: id,
      after: { label, template: 'GENERIC', scope: 'Company', scope_type: 'company', key_version: box.keyVersion, source: 'Restore drill canary' },
    });
    return { made: true, label };
  });
}

/** Reads the newest canary: { found, label, keyVersion, ok, problem }. Never the value. */
async function readCanary() {
  const [c] = await repo.canaries(CANARY_PREFIX);
  if (!c) return { found: false, ok: false, problem: 'No canary secret is in this database: make one (--make-canary) on the live system, then take a new backup.' };
  const row = await vaultRepo.findPayload(c.id);
  let payload;
  try {
    payload = JSON.parse(aesGcm.decrypt({ keyVersion: row.key_version, iv: row.iv, tag: row.auth_tag, ciphertext: row.ciphertext }));
  } catch (_) {
    return { found: true, label: c.label, keyVersion: Number(c.key_version), ok: false, problem: `The canary could not be decrypted with key version ${c.key_version}: this key file is not the one the secrets were encrypted with, or it lacks that version.` };
  }
  const pair = (payload.pairs || []).find((p) => p.key === 'CANARY');
  const ok = !!pair && c.label === `${CANARY_PREFIX}${fingerprint(String(pair.value))}`;
  return { found: true, label: c.label, keyVersion: Number(c.key_version), ok, problem: ok ? null : 'The canary decrypted, but its value does not match its label.' };
}

/** Each stored picture the records name: there, and readable as the app reads an upload. */
async function checkPictures(storageRoot) {
  const { photos, logos } = await repo.pictures();
  const one = async (folder, list) => {
    const out = { named: list.length, shown: 0, problems: [] };
    for (const r of list) {
      const base = path.basename(String(r.file));
      const file = path.join(storageRoot, folder, base);
      let buf;
      try {
        buf = fs.readFileSync(file);
      } catch (_) {
        out.problems.push(`${r.name}: its file is missing from ${folder}/.`);
        continue;
      }
      try {
        await image.processSquare(buf, { size: 16, format: 'png', codePrefix: 'DRILL', noun: 'picture' });
        out.shown += 1;
      } catch (_) {
        out.problems.push(`${r.name}: its file is there but cannot be read as a picture.`);
      }
    }
    return out;
  };
  return { photos: await one('photos', photos), logos: await one('logos', logos) };
}

module.exports = { makeCanary, readCanary, checkPictures, CANARY_PREFIX, status, listDrills, drillChoices, recordDrill, checkCustodian, setCustodian, nameCustodian, drillDue, RESULTS };
