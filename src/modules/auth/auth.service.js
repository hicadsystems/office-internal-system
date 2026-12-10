'use strict';

/*
 * Sign in, the session and its lock, two-step sign-in (TOTP), the lockout and re-authentication.
 *
 *   login({ username, password }, meta)          step 1. An account with 2FA on gets a short-lived sign-in ticket (its
 *                                                own HttpOnly cookie, see auth.routes.js) and no session yet; an account
 *                                                that has still to enrol gets a session that opens only the setup steps
 *   verifyCode(ticket, { code | recoveryCode }, meta)   step 2. The session row is made only now, after both
 *   startEnrolment(user, actor)                  the secret (kept encrypted, not on yet), its key as text and its QR picture
 *   confirmEnrolment(user, actor, { code })      turns 2FA on; returns the ten recovery codes, shown once
 *   confirmIdentity(user, actor, { password | code })   re-authentication: stamps user_sessions.confirmed_at
 *   resolveSession(payload, meta)                the signed-in user for a request (requireAuth)
 *
 * The lockout: a wrong password or a wrong code counts against the account; at auth.lockout_attempts in a row it locks
 * for auth.lockout_minutes, and a locked account says when it opens again (an administrator can unlock it sooner). A
 * correct password does not clear the count until the code is right too, so the password cannot be used to guess codes
 * without limit. A wrong username and a wrong password get the same answer. Failed sign-ins, lockouts and every use of
 * a recovery code are audited; no password, code or secret is ever in an audit row, a response or a log.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../../config');
const db = require('../../db');
const audit = require('../../shared/audit');
const settings = require('../../shared/settings');
const passwords = require('../../shared/password');
const { photoUrl } = require('../../shared/person');
const authRepo = require('./auth.repo');
const twoFactor = require('./auth.twofactor');
const { validationError, unauthorized, forbidden, conflict, AppError } = require('../../shared/errors');

// Dummy hash so unknown-username checks spend similar CPU time to real bcrypt checks
const DUMMY_BCRYPT_HASH = '$2a$10$DPILpLh/fazxj74u1LMyd.vUIgQbxiAqrYUXzz8C9DZpgh2bJhT42';
// how often an active session's last-seen time is written (seconds)
const TOUCH_EVERY_SECONDS = 30;
const LOCK_REASONS = ['idle', 'manual'];
// the sign-in ticket between the password and the code
const TICKET_MINUTES = 5;
const TICKET_PURPOSE = 'sign-in-2fa';
const INVALID_CREDENTIALS = 'Invalid username or password.';
const BAD_CODE = 'That code is not right. Codes change every 30 seconds.';
const BAD_RECOVERY = 'That recovery code is not right, or it has been used.';

/** Up to two initials from a full name ("Ada Lovelace" → "AL"), or from the username. */
function initialsOf(fullName, username) {
  const words = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return String(username || '?').slice(0, 2).toUpperCase();
}

/** The setup step a session must finish before anything else opens: 'password', 'enrol' or null. */
function setupStep(row) {
  if (row.must_change_password) return 'password';
  if (!row.totp_enabled_at) return 'enrol';
  return null;
}

function formatUserDto(row) {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name || row.username,
    photoUrl: photoUrl(row.id, row.photo_file, row.photo_updated_at),
    initials: initialsOf(row.full_name, row.username),
    email: row.email || null,
    role: row.role_name,
    roleId: row.role_id,
    fullAccess: !!row.full_access,
    lastLoginAt: row.last_login_at || null,
    mustChangePassword: !!row.must_change_password,
    twoFactorEnabled: !!row.totp_enabled_at,
    setupStep: setupStep(row),
  };
}

/** { screen: [actions] } from privilege rows. */
function privilegeMap(rows) {
  const map = {};
  for (const { screen, action } of rows) {
    (map[screen] = map[screen] || []).push(action);
  }
  return map;
}

function sessionSettings() {
  return {
    idleMinutes: config.session.idleMinutes,
  };
}

function lockedError(reason) {
  const err = new AppError(423, 'SESSION_LOCKED', 'This session is locked. Enter your password to unlock it.');
  err.fields = { reason: reason || 'idle' };
  return err;
}

/**
 * The answer for an account that is locked out: when it opens again, as the seconds left (by the database clock, so
 * no time zone can shift it; the sign-in page shows the time on the person's own clock).
 */
function accountLockedError(secondsLeft) {
  const seconds = Math.max(1, Number(secondsLeft) || 0);
  const minutes = Math.ceil(seconds / 60);
  const err = new AppError(
    423,
    'ACCOUNT_LOCKED',
    `Too many failed attempts. This account is locked for ${minutes === 1 ? 'one more minute' : `${minutes} more minutes`}. Try again then, or ask an administrator to unlock it.`
  );
  err.fields = { retryAfterSeconds: seconds };
  return err;
}

function actorFor(row, typedUsername, meta) {
  return {
    userId: row ? row.id : null,
    username: row ? row.username : String(typedUsername || 'unknown').slice(0, 50) || 'unknown',
    ip: meta.ip || null,
    userAgent: meta.userAgent || null,
  };
}

async function lockoutRules(conn = null) {
  const v = await settings.numbers(['auth.lockout_attempts', 'auth.lockout_minutes'], conn);
  return { attempts: Math.max(1, v['auth.lockout_attempts']), minutes: Math.max(1, v['auth.lockout_minutes']) };
}

/**
 * Records a failed sign-in in its own transaction (it must be kept even though the request fails): the audit row,
 * one more failure for a known account, and the lockout when the limit is reached. Resolves the lockout time when
 * this failure locked the account (the seconds it stays locked), else null.
 */
async function recordFailedSignIn(row, typedUsername, why, meta) {
  const rules = await lockoutRules();
  return db.transaction(async (tx) => {
    const actor = actorFor(row, typedUsername, meta);
    let lockedUntil = null;
    if (row) {
      await authRepo.lockUser(row.id, tx.connection);
      const after = await authRepo.recordFailure(row.id, rules.attempts, rules.minutes, tx.connection);
      if (after && after.is_locked_out && Number(after.failed_attempts) === 0) lockedUntil = Number(after.locked_seconds);
    }
    await audit.record(tx, actor, {
      action: 'SIGN IN FAILED',
      table: 'users',
      recordId: actor.username,
      changes: [{ field: 'Sign in', from: null, to: `Refused: ${why}` }],
    });
    if (lockedUntil) {
      await audit.record(tx, actor, {
        action: 'LOCKOUT',
        table: 'users',
        recordId: row.username,
        changes: [{ field: 'Account', from: 'Open', to: `Locked for ${rules.minutes} minutes after ${rules.attempts} failed attempts` }],
      });
    }
    return lockedUntil;
  });
}

/** Opens the session row (after the password, and the code where 2FA is on) and signs the session's token. */
async function openSession(row, meta, { how, onOpen = null } = {}) {
  const sessionId = crypto.randomBytes(16).toString('hex');
  const actor = actorFor(row, row.username, meta);
  await db.transaction(async (tx) => {
    if (onOpen) await onOpen(tx);
    await authRepo.clearFailures(row.id, tx.connection);
    await authRepo.touchLastLogin(row.id, tx.connection);
    await authRepo.insertSession({
      id: sessionId,
      userId: row.id,
      ip: meta.ip ? String(meta.ip).slice(0, 45) : null,
      userAgent: meta.userAgent ? String(meta.userAgent).slice(0, 255) : null,
    }, tx.connection);
    const changes = [{ field: 'Session', from: null, to: 'Open' }, { field: 'Two-step check', from: null, to: how }];
    await audit.record(tx, actor, { action: 'SIGN IN', table: 'users', recordId: row.username, changes });
  });
  const token = jwt.sign({ sub: row.id, sid: sessionId, username: row.username }, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
  return token;
}

// ---- step 1: the username and password ----

/**
 * Resolves one of:
 *   { step: '2fa', ticket, who: { username, fullName } }       2FA is on: the code comes next (no session yet)
 *   { step: 'password' | 'enrol', token, user }                 no 2FA yet: a session that opens only the setup steps
 */
async function login({ username, password }, meta = {}) {
  const cleanUsername = String(username || '').trim().slice(0, 50);
  const rawPassword = String(password || '');

  const fields = {};
  if (!cleanUsername) fields.username = 'Username is required.';
  if (!rawPassword) fields.password = 'Password is required.';
  if (Object.keys(fields).length > 0) {
    throw validationError('Please enter both Username and Password.', fields);
  }

  const row = await authRepo.findByUsername(cleanUsername);
  // a locked account is not tried at all: its password cannot be guessed while it is locked
  if (row && row.is_locked_out) throw accountLockedError(row.locked_seconds);

  const matched = await bcrypt.compare(rawPassword, row ? row.password_hash : DUMMY_BCRYPT_HASH);
  if (!row || !matched) {
    const lockedUntil = await recordFailedSignIn(row, cleanUsername, row ? 'wrong password' : 'unknown username', meta);
    if (lockedUntil) throw accountLockedError(lockedUntil);
    throw unauthorized(INVALID_CREDENTIALS, 'INVALID_CREDENTIALS');
  }

  if (!row.is_active) {
    throw forbidden('This user account has been deactivated. Contact an administrator.', 'ACCOUNT_DISABLED');
  }

  if (row.totp_enabled_at) {
    const ticket = jwt.sign(
      { sub: row.id, purpose: TICKET_PURPOSE, n: crypto.randomBytes(8).toString('hex') },
      config.jwt.secret,
      { expiresIn: `${TICKET_MINUTES}m` }
    );
    return { step: '2fa', ticket, who: { username: row.username, fullName: row.full_name || row.username } };
  }

  // not enrolled yet (a new account, or an administrator reset its 2FA): a session for the setup steps only
  const token = await openSession(row, meta, { how: 'Not enrolled yet: setting up two-step sign-in' });
  const fresh = await authRepo.findById(row.id);
  return { step: setupStep(fresh) || 'enrol', token, user: formatUserDto(fresh) };
}

/** The account a sign-in ticket names, or a 401 when the ticket is missing, expired or not a ticket. */
async function ticketAccount(ticket) {
  let payload;
  try {
    payload = jwt.verify(String(ticket || ''), config.jwt.secret);
  } catch (_) {
    payload = null;
  }
  if (!payload || payload.purpose !== TICKET_PURPOSE || !payload.sub) {
    throw unauthorized('The sign-in has expired. Enter your username and password again.', 'SIGN_IN_EXPIRED');
  }
  const row = await authRepo.findById(payload.sub);
  if (!row || !row.totp_enabled_at) {
    throw unauthorized('The sign-in has expired. Enter your username and password again.', 'SIGN_IN_EXPIRED');
  }
  return row;
}

/** Who the 2FA step is for (to show "Signing in as ..."), from the ticket. */
async function ticketWho(ticket) {
  const row = await ticketAccount(ticket);
  return { username: row.username, fullName: row.full_name || row.username };
}

// ---- step 2: the code, or a recovery code ----

/**
 * Resolves { token, user, step, recoveryCodesLeft } once the code is right; the session row is made here. A wrong
 * code counts against the account like a wrong password.
 */
async function verifyCode(ticket, { code, recoveryCode } = {}, meta = {}) {
  const usingRecovery = recoveryCode !== undefined && recoveryCode !== null && String(recoveryCode).trim() !== '';
  if (!usingRecovery && !String(code || '').trim()) {
    throw validationError('Enter the 6-digit code from your authenticator app.', { code: 'Enter the 6-digit code.' });
  }
  const row = await ticketAccount(ticket);
  if (row.is_locked_out) throw accountLockedError(row.locked_seconds);
  if (!row.is_active) throw forbidden('This user account has been deactivated. Contact an administrator.', 'ACCOUNT_DISABLED');

  if (usingRecovery) {
    // checked and used inside one transaction, so the same code cannot sign in twice
    const used = await db.transaction(async (tx) => {
      await authRepo.lockUser(row.id, tx.connection);
      const rows = await authRepo.listUnusedRecoveryCodes(row.id, tx.connection);
      const hit = await twoFactor.matchRecoveryCode(recoveryCode, rows);
      if (!hit) return null;
      if (!(await authRepo.useRecoveryCode(hit.id, tx.connection))) return null;
      return { left: rows.length - 1 };
    });
    if (!used) {
      const lockedUntil = await recordFailedSignIn(row, row.username, 'wrong recovery code', meta);
      if (lockedUntil) throw accountLockedError(lockedUntil);
      throw new AppError(422, 'INVALID_CODE', BAD_RECOVERY, { recoveryCode: BAD_RECOVERY });
    }
    const token = await openSession(row, meta, { how: `Recovery code used (${used.left} left)` });
    const fresh = await authRepo.findById(row.id);
    return { token, user: formatUserDto(fresh), step: setupStep(fresh), recoveryCodesLeft: used.left };
  }

  const totp = await authRepo.findTotp(row.id);
  const result = await twoFactor.checkCode(twoFactor.openSecret(totp), code, totp ? totp.totp_last_step : null);
  if (!result.ok) {
    const lockedUntil = await recordFailedSignIn(row, row.username, 'wrong 2FA code', meta);
    if (lockedUntil) throw accountLockedError(lockedUntil);
    throw new AppError(422, 'INVALID_CODE', BAD_CODE, { code: BAD_CODE });
  }
  const token = await openSession(row, meta, {
    how: 'Authenticator code',
    onOpen: (tx) => authRepo.setTotpLastStep(row.id, result.step, tx.connection),
  });
  const fresh = await authRepo.findById(row.id);
  return { token, user: formatUserDto(fresh), step: setupStep(fresh), recoveryCodesLeft: null };
}

// ---- enrolment (first sign-in, or after Reset 2FA) ----

function assertEnrolling(user) {
  if (user.mustChangePassword) throw forbidden('Choose your own password first.', 'PASSWORD_CHANGE_REQUIRED');
  if (user.twoFactorEnabled) throw conflict('Two-step sign-in is already on for this account.', 'ALREADY_ENROLLED');
}

/**
 * The enrolment step: a new secret is made and kept encrypted (not on until a code confirms it); a reload shows the
 * same one. Resolves { key, qr } (the key in groups of four, the QR picture as a data URL), for this person only.
 */
async function startEnrolment(user, actor) {
  assertEnrolling(user);
  const secret = await db.transaction(async (tx) => {
    await authRepo.lockUser(user.id, tx.connection);
    const current = await authRepo.findTotp(user.id, tx.connection);
    if (current && current.totp_ciphertext && !current.totp_enabled_at) return twoFactor.openSecret(current);
    const made = twoFactor.newSecret();
    await authRepo.setPendingTotp(user.id, made.box, tx.connection);
    await audit.record(tx, actor, {
      action: 'UPDATE',
      table: 'users',
      recordId: user.username,
      changes: [{ field: 'Two-step sign-in', from: 'Off', to: 'Enrolment started' }],
    });
    return made.secret;
  });
  return twoFactor.enrolment(secret, user.username);
}

/** The first code from the app turns 2FA on. Resolves { recoveryCodes }: ten codes, shown once and kept as hashes. */
async function confirmEnrolment(user, actor, { code } = {}) {
  assertEnrolling(user);
  if (!String(code || '').trim()) throw validationError('Enter the 6-digit code from the app.', { code: 'Enter the 6-digit code.' });
  const totp = await authRepo.findTotp(user.id);
  if (!totp || !totp.totp_ciphertext) throw conflict('Start again: open the enrolment step to get your key.', 'ENROLMENT_NOT_STARTED');
  const result = await twoFactor.checkCode(twoFactor.openSecret(totp), code, null);
  if (!result.ok) throw new AppError(422, 'INVALID_CODE', BAD_CODE, { code: BAD_CODE });

  const { codes, hashes } = await twoFactor.newRecoveryCodes();
  await db.transaction(async (tx) => {
    await authRepo.lockUser(user.id, tx.connection);
    const again = await authRepo.findTotp(user.id, tx.connection);
    if (again && again.totp_enabled_at) throw conflict('Two-step sign-in is already on for this account.', 'ALREADY_ENROLLED');
    await authRepo.enableTotp(user.id, result.step, tx.connection);
    await authRepo.replaceRecoveryCodes(user.id, hashes, tx.connection);
    await audit.record(tx, actor, {
      action: 'UPDATE',
      table: 'users',
      recordId: user.username,
      changes: [{ field: 'Two-step sign-in', from: 'Off', to: `On (${codes.length} recovery codes issued, shown once)` }],
    });
  });
  return { recoveryCodes: codes };
}

// ---- re-authentication ----

/**
 * Re-authentication (for the vault's reveal, WP6): the person's password or a current 2FA code stamps the session's
 * confirmed_at. A wrong answer is a 422 the route's throttle counts; nothing is stamped.
 */
async function confirmIdentity(user, actor, { password, code } = {}) {
  const raw = String(password || '');
  const typed = String(code || '').trim();
  if (!raw && !typed) {
    throw validationError('Enter your password or a code from your authenticator app.', { password: 'Enter your password or a code.' });
  }
  const row = await authRepo.findById(user.id);
  let how;
  let step = null;
  if (raw) {
    if (!row || !(await bcrypt.compare(raw, row.password_hash))) {
      throw new AppError(422, 'WRONG_PASSWORD', 'Wrong password.', { password: 'Wrong password.' });
    }
    how = 'password';
  } else {
    const totp = await authRepo.findTotp(user.id);
    const result = totp && totp.totp_enabled_at
      ? await twoFactor.checkCode(twoFactor.openSecret(totp), typed, totp.totp_last_step)
      : { ok: false };
    if (!result.ok) throw new AppError(422, 'INVALID_CODE', BAD_CODE, { code: BAD_CODE });
    how = '2FA code';
    step = result.step;
  }
  await db.transaction(async (tx) => {
    if (step !== null) await authRepo.setTotpLastStep(user.id, step, tx.connection);
    await authRepo.confirmSession(user.sessionId, tx.connection);
    await audit.record(tx, actor, {
      action: 'UPDATE',
      table: 'users',
      recordId: user.username,
      changes: [{ field: 'Session', from: null, to: `Identity confirmed (${how})` }],
    });
  });
  return { confirmed: true };
}

// ---- the session ----

/**
 * The signed-in user for a request, from the session cookie's token payload: who they are,
 * their role and privileges, whether the session is locked, the setup step it must finish and how long ago the
 * person last confirmed who they are. A session idle for longer than the lock time plus the server's grace period is
 * locked here (the tab was closed or asleep). Throws 401 when the session has ended or the account is no longer
 * active.
 */
async function resolveSession(payload, meta = {}) {
  const sessionId = payload && typeof payload.sid === 'string' ? payload.sid : null;
  if (!sessionId) throw unauthorized('Invalid or expired session. Please sign in again.');

  const row = await authRepo.findSession(sessionId);
  if (!row || Number(row.user_id) !== Number(payload.sub) || row.ended_at) {
    throw unauthorized('Your session has ended. Please sign in again.');
  }
  if (!row.is_active) {
    throw unauthorized('This user account has been deactivated. Contact an administrator.');
  }

  const user = {
    ...formatUserDto(row),
    sessionId,
    locked: !!row.locked_at,
    lockReason: row.lock_reason || null,
    confirmedSecondsAgo: row.confirmed_seconds === null || row.confirmed_seconds === undefined ? null : Number(row.confirmed_seconds),
  };

  const idleLimit = config.session.idleMinutes * 60 + config.session.serverGraceSeconds;
  if (!user.locked && Number(row.idle_seconds) >= idleLimit) {
    await lockSession(user, 'idle', { userId: user.id, username: user.username, ip: meta.ip, userAgent: meta.userAgent });
    user.locked = true;
    user.lockReason = 'idle';
  } else if (!user.locked && Number(row.idle_seconds) >= TOUCH_EVERY_SECONDS) {
    await db.transaction((tx) => authRepo.touchSession(sessionId, tx.connection));
  }

  const rows = await authRepo.listRolePrivileges(row.role_id);
  user.privileges = new Set(rows.map((p) => `${p.screen}:${p.action}`));
  user.privilegeMap = privilegeMap(rows);
  return user;
}

/** Locks the session (idle time or Lock Screen) and records it; nothing when already locked. */
async function lockSession(user, reason, actor) {
  const why = LOCK_REASONS.includes(reason) ? reason : 'manual';
  return db.transaction(async (tx) => {
    const changed = await authRepo.lockSession(user.sessionId, why, tx.connection);
    if (changed) {
      await audit.record(tx, actor, {
        action: 'LOCK',
        table: 'users',
        recordId: user.username,
        changes: [{ field: 'Session', from: 'Open', to: why === 'idle' ? 'Locked (idle)' : 'Locked' }],
      });
    }
    return { locked: true, lockReason: changed ? why : user.lockReason || why };
  });
}

/** Unlocks with the account's password only. A wrong password is a 422 the throttle counts. */
async function unlockSession(user, password, actor) {
  const raw = String(password || '');
  if (!raw) {
    throw new AppError(422, 'WRONG_PASSWORD', 'Enter your password.', { password: 'Enter your password' });
  }
  const row = await authRepo.findById(user.id);
  const matched = await bcrypt.compare(raw, row ? row.password_hash : DUMMY_BCRYPT_HASH);
  if (!row || !matched) {
    throw new AppError(422, 'WRONG_PASSWORD', 'Wrong password.', { password: 'Wrong password' });
  }
  await db.transaction(async (tx) => {
    const changed = await authRepo.unlockSession(user.sessionId, tx.connection);
    if (changed) {
      await audit.record(tx, actor, {
        action: 'UNLOCK',
        table: 'users',
        recordId: user.username,
        changes: [{ field: 'Session', from: 'Locked', to: 'Open' }],
      });
    }
  });
  return { locked: false };
}

async function signOut(user, actor) {
  await db.transaction(async (tx) => {
    const changed = await authRepo.endSession(user.sessionId, tx.connection);
    if (changed) {
      await audit.record(tx, actor, {
        action: 'SIGN OUT',
        table: 'users',
        recordId: user.username,
        changes: [{ field: 'Session', from: user.locked ? 'Locked' : 'Open', to: 'Closed' }],
      });
    }
  });
}

/**
 * Change Password: the current one, a new one and its confirmation. The new one follows the
 * rules (shared/password.js); the person's other sessions are signed out, this one stays.
 * Neither password is written to the audit trail.
 */
async function changePassword(user, actor, { currentPassword, newPassword, confirmPassword } = {}) {
  const fields = {};
  if (!currentPassword) fields.currentPassword = 'Enter your current password.';
  if (!newPassword) fields.newPassword = 'Enter a new password.';
  else {
    const bad = passwords.validateNew(newPassword, { current: currentPassword || null });
    if (bad) fields.newPassword = bad;
  }
  if (!confirmPassword) fields.confirmPassword = 'Confirm the new password.';
  else if (newPassword && confirmPassword !== newPassword) fields.confirmPassword = 'The passwords do not match.';
  if (Object.keys(fields).length) throw validationError('Check the highlighted fields.', fields);

  const row = await authRepo.findById(user.id);
  if (!row || !(await passwords.verify(currentPassword, row.password_hash))) {
    throw new AppError(422, 'WRONG_PASSWORD', 'Your current password is wrong.', { currentPassword: 'Wrong password.' });
  }
  const passwordHash = await passwords.hash(newPassword);
  const signedOut = await db.transaction(async (tx) => {
    await authRepo.setPassword(user.id, passwordHash, tx.connection);
    const ended = await authRepo.endOtherSessions(user.id, user.sessionId, tx.connection);
    await audit.record(tx, actor, {
      action: 'UPDATE',
      table: 'users',
      recordId: user.username,
      changes: [
        { field: 'credentials', from: null, to: user.mustChangePassword ? 'Chose own password' : 'Changed by the user' },
        { field: 'other sessions', from: ended ? `${ended} open` : 'None open', to: 'Ended' },
      ],
    });
    return ended;
  });
  const fresh = await authRepo.findById(user.id);
  return { changed: true, otherSessionsEnded: signedOut, setupStep: setupStep(fresh) };
}

/** What the app shell needs: the user, their privileges and the session's lock state and settings. */
function describeSession(user) {
  const { privileges, privilegeMap: map, sessionId, locked, lockReason, confirmedSecondsAgo, ...dto } = user;
  return {
    user: dto,
    privileges: map,
    session: { locked, lockReason, ...sessionSettings() },
  };
}

module.exports = {
  login,
  ticketWho,
  verifyCode,
  startEnrolment,
  confirmEnrolment,
  confirmIdentity,
  resolveSession,
  lockSession,
  unlockSession,
  signOut,
  changePassword,
  describeSession,
  lockedError,
  setupStep,
  TICKET_MINUTES,
};
