'use strict';

const db = require('../../db');
const audit = require('../../shared/audit');
const password = require('../../shared/password');
const usersRepo = require('./users.repo');
const { validationError, notFound, conflict } = require('../../shared/errors');

const PAGE_SIZE = 25;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// letters, digits, dot, dash and underscore; starts with a letter or digit
const USERNAME = /^[A-Za-z0-9][A-Za-z0-9._-]{2,49}$/;

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};

function toDto(r) {
  return {
    id: r.id,
    username: r.username,
    fullName: r.full_name,
    roleId: r.role_id,
    role: r.role_name,
    fullAccess: !!r.full_access,
    email: r.email || null,
    isActive: !!r.is_active,
    mustChangePassword: !!r.must_change_password,
    lastLoginAt: r.last_login_at || null,
    passwordChangedAt: r.password_changed_at || null,
    createdAt: r.created_at,
  };
}

/** The row as the audit trail keeps it: readable names, never the hash. */
function auditRow(r) {
  return {
    username: r.username,
    full_name: r.full_name,
    role: r.role_name,
    email: r.email,
    status: r.is_active ? 'Active' : 'Inactive',
  };
}

async function list(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.pageSize, 10) || PAGE_SIZE));
  const roleId = Number.parseInt(query.roleId, 10) || null;
  let active = null;
  if (query.active === '1' || query.active === 'true') active = true;
  if (query.active === '0' || query.active === 'false') active = false;
  const { items, total } = await usersRepo.list({ q: text(query.q, 100), roleId, active }, { page, pageSize });
  return { items: items.map(toDto), page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

async function get(idRaw) {
  const row = await usersRepo.findById(Number.parseInt(idRaw, 10) || 0);
  if (!row) throw notFound('Account not found.');
  return toDto(row);
}

/** The choices for the dialogs and filters: the roles. */
async function meta() {
  const roles = await usersRepo.listRoles();
  return { roles: roles.map((r) => ({ id: r.id, name: r.name, fullAccess: !!r.full_access })) };
}

/**
 * Checks and cleans the fields of an add or an edit; `current` is the account being edited. Accounts stand alone:
 * the username is chosen on an add (unique, and fixed after), the full name is required, the e-mail is optional.
 */
async function parseFields(body, { current = null } = {}, conn = null) {
  const errors = {};
  const f = {
    username: current ? current.username : text(body.username, 50),
    fullName: text(body.fullName, 150),
    email: text(body.email, 150),
    roleId: Number.parseInt(body.roleId, 10) || null,
  };
  if (!current) {
    if (!f.username) errors.username = 'Enter a username.';
    else if (!USERNAME.test(f.username)) errors.username = 'Use 3 to 50 letters, digits, dots, dashes or underscores.';
  }
  if (!f.fullName) errors.fullName = 'Enter the full name.';
  if (!f.roleId) errors.roleId = 'Choose a role.';
  if (f.email && !EMAIL.test(f.email)) errors.email = 'Enter a valid e-mail address.';
  if (f.roleId && !(await usersRepo.findRole(f.roleId, conn))) errors.roleId = 'That role does not exist.';
  if (Object.keys(errors).length) throw validationError('Check the highlighted fields.', errors);
  return f;
}

/** Adds an account with a random one-time password, returned once and kept nowhere in clear. */
async function create(body, actor) {
  const oneTime = password.generateOneTime();
  const passwordHash = await password.hash(oneTime);
  const id = await db.transaction(async (tx) => {
    const f = await parseFields(body, {}, tx.connection);
    if (await usersRepo.findByUsername(f.username, tx.connection)) {
      throw conflict('That username is already in use.', 'DUPLICATE_USERNAME', { username: 'That username is already in use.' });
    }
    const newId = await usersRepo.insert({ ...f, passwordHash, createdBy: actor.userId }, tx.connection);
    const after = await usersRepo.findById(newId, tx.connection);
    const changes = audit.diff(null, auditRow(after));
    changes.push({ field: 'credentials', from: null, to: 'One-time password issued' });
    await audit.record(tx, actor, { action: 'INSERT', table: 'users', recordId: after.username, changes });
    return newId;
  });
  return { user: await get(id), oneTimePassword: oneTime };
}

async function update(idRaw, body, actor) {
  const id = Number.parseInt(idRaw, 10) || 0;
  await db.transaction(async (tx) => {
    const before = await usersRepo.findById(id, tx.connection, { lock: true });
    if (!before) throw notFound('Account not found.');
    const f = await parseFields(body, { current: before }, tx.connection);
    if (f.roleId !== before.role_id) {
      if (id === actor.userId) {
        throw conflict('You cannot change the role of your own account.', 'SELF_ROLE_CHANGE', { roleId: 'You cannot change your own role.' });
      }
      const role = await usersRepo.findRole(f.roleId, tx.connection);
      if (before.full_access && before.is_active && !role.full_access
        && (await usersRepo.countOtherActiveAdministrators(id, tx.connection)) === 0) {
        throw conflict('This is the last active administrator. Make another account an administrator first.', 'LAST_ADMIN', { roleId: 'The last active administrator cannot be moved to another role.' });
      }
    }
    await usersRepo.update(id, f, actor.userId, tx.connection);
    const after = await usersRepo.findById(id, tx.connection);
    await audit.record(tx, actor, { action: 'UPDATE', table: 'users', recordId: before.username, before: auditRow(before), after: auditRow(after) });
  });
  return get(id);
}

/** Deactivates (active = false) or reactivates an account. Deactivating ends its sessions. */
async function setActive(idRaw, active, actor) {
  const id = Number.parseInt(idRaw, 10) || 0;
  await db.transaction(async (tx) => {
    const before = await usersRepo.findById(id, tx.connection, { lock: true });
    if (!before) throw notFound('Account not found.');
    if (!!before.is_active === active) {
      throw conflict(active ? 'This account is already active.' : 'This account is already deactivated.', 'NO_CHANGE');
    }
    if (!active) {
      if (id === actor.userId) throw conflict('You cannot deactivate your own account.', 'SELF_DEACTIVATE');
      if (before.full_access && (await usersRepo.countOtherActiveAdministrators(id, tx.connection)) === 0) {
        throw conflict('This is the last active administrator and cannot be deactivated.', 'LAST_ADMIN');
      }
    }
    await usersRepo.setActive(id, active, actor.userId, tx.connection);
    if (!active) await usersRepo.endSessions(id, tx.connection);
    const after = await usersRepo.findById(id, tx.connection);
    await audit.record(tx, actor, { action: 'UPDATE', table: 'users', recordId: before.username, before: auditRow(before), after: auditRow(after) });
  });
  return get(id);
}

/**
 * An administrator's reset: a new one-time password, shown once; the person's sessions end and they
 * choose their own password at next sign-in. The password is in the response only.
 */
async function resetPassword(idRaw, actor) {
  const id = Number.parseInt(idRaw, 10) || 0;
  const oneTime = password.generateOneTime();
  const passwordHash = await password.hash(oneTime);
  const username = await db.transaction(async (tx) => {
    const target = await usersRepo.findById(id, tx.connection, { lock: true });
    if (!target) throw notFound('Account not found.');
    if (id === actor.userId) throw conflict('Use Change Password in the account menu for your own account.', 'SELF_RESET');
    if (!target.is_active) throw conflict('This account is deactivated. Reactivate it before resetting its password.', 'ACCOUNT_INACTIVE');
    await usersRepo.setOneTimePassword(id, passwordHash, actor.userId, tx.connection);
    const ended = await usersRepo.endSessions(id, tx.connection);
    await audit.record(tx, actor, {
      action: 'UPDATE',
      table: 'users',
      recordId: target.username,
      changes: [
        { field: 'credentials', from: null, to: 'Reset by an administrator: one-time password issued' },
        { field: 'sessions', from: ended ? `${ended} open` : 'None open', to: 'Ended' },
      ],
    });
    return target.username;
  });
  return { user: await get(id), username, oneTimePassword: oneTime };
}

module.exports = { list, get, meta, create, update, setActive, resetPassword };
