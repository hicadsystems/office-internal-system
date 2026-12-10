'use strict';

/*
 * Who is signed in. The session cookie carries a JWT naming the session
 * row; requireAuth loads the session, the user, their role and privileges on every request
 * (so a role change or a deactivated account takes effect at once) into req.user, and the
 * actor for the audit trail into req.actor.
 *
 *   requireAuth               refuses a locked session with 423 SESSION_LOCKED
 *   requireAuth.allowLocked   lets a locked session through (unlock, sign out, me, lock)
 *   requireAuth.allowSetup    lets a session through that has still to finish its setup: choose its own password
 *                             (a new or reset account) and then enrol in two-step sign-in (a new account, or after
 *                             Reset 2FA). Only Change Password, the enrolment routes and ping use it; every other
 *                             route answers 403 PASSWORD_CHANGE_REQUIRED or TWO_FACTOR_SETUP_REQUIRED until it is done
 *   requireAuth.allowPasswordChange   the same as allowSetup (its earlier name)
 *
 *   requireConfirmed(minutes)  after requireAuth: re-authentication. Refuses with 403 REAUTH_REQUIRED unless the
 *                             person confirmed who they are (POST /api/auth/confirm) within `minutes` (a number, or an
 *                             async function of req that returns one, e.g. the vault.reauth_minutes setting). WP6's
 *                             reveal route uses it.
 */
const jwt = require('jsonwebtoken');
const config = require('../config');
const { unauthorized, forbidden, AppError } = require('../shared/errors');
const { actorFrom } = require('../shared/audit');
const authService = require('../modules/auth/auth.service');

const COOKIE_NAME = 'ois_session';
const EIGHT_HOURS_SECONDS = 8 * 60 * 60;

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch (_) {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

function isSecureRequest(req) {
  if (config.isProduction || req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

// HttpOnly and SameSite=Strict always; Secure in production (and on any HTTPS request)
function cookieParts(req, value, maxAge, { name = COOKIE_NAME, cookiePath = '/' } = {}) {
  const parts = [`${name}=${value}`, `Path=${cookiePath}`, `Max-Age=${maxAge}`, 'HttpOnly', 'SameSite=Strict'];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

// appended, so one answer can set the session and clear the sign-in ticket together
function setSessionCookie(req, res, token) {
  res.append('Set-Cookie', cookieParts(req, encodeURIComponent(token), EIGHT_HOURS_SECONDS));
}

function clearSessionCookie(req, res) {
  res.append('Set-Cookie', cookieParts(req, '', 0));
}

// The sign-in ticket between the password and the 2FA code (WP1): its own short-lived HttpOnly cookie, sent only
// to /api/auth. It names the account; it is not a session and opens nothing else.
const TICKET_COOKIE = 'ois_signin';
const TICKET_SECONDS = 5 * 60;

function setTicketCookie(req, res, ticket) {
  res.append('Set-Cookie', cookieParts(req, encodeURIComponent(ticket), TICKET_SECONDS, { name: TICKET_COOKIE, cookiePath: '/api/auth' }));
}

function clearTicketCookie(req, res) {
  res.append('Set-Cookie', cookieParts(req, '', 0, { name: TICKET_COOKIE, cookiePath: '/api/auth' }));
}

function readTicket(req) {
  return parseCookies(req.headers.cookie)[TICKET_COOKIE] || null;
}

// the session cookie only: no Bearer tokens, so every request is covered by SameSite and the CSRF header check
function extractToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || null;
}

function authenticate({ allowLocked, allowPasswordChange = allowLocked }) {
  return async function authMiddleware(req, _res, next) {
    const token = extractToken(req);
    if (!token) {
      return next(unauthorized('Your session has expired or you are not signed in.'));
    }

    let payload;
    try {
      payload = jwt.verify(token, config.jwt.secret);
    } catch (_) {
      return next(unauthorized('Invalid or expired session. Please sign in again.'));
    }

    try {
      req.user = await authService.resolveSession(payload, {
        ip: req.ip,
        userAgent: req.headers['user-agent'] || null,
      });
      req.actor = actorFrom(req);
      if (req.user.locked && !allowLocked) {
        return next(authService.lockedError(req.user.lockReason));
      }
      // a new or reset account chooses its own password, then enrols in 2FA, before anything else opens
      if (req.user.setupStep && !allowPasswordChange) {
        return next(req.user.setupStep === 'password'
          ? forbidden('You must choose a new password before you continue.', 'PASSWORD_CHANGE_REQUIRED')
          : forbidden('Set up two-step sign-in before you continue.', 'TWO_FACTOR_SETUP_REQUIRED'));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

const requireAuth = authenticate({ allowLocked: false });
requireAuth.allowLocked = authenticate({ allowLocked: true });
// not locked, but may be a session that has still to change its password or enrol in 2FA
requireAuth.allowSetup = authenticate({ allowLocked: false, allowPasswordChange: true });
requireAuth.allowPasswordChange = requireAuth.allowSetup;

/** Re-authentication: the person confirmed who they are within `minutes` (see the header). */
function requireConfirmed(minutes) {
  return async function confirmedMiddleware(req, _res, next) {
    try {
      if (!req.user) return next(unauthorized());
      const limit = typeof minutes === 'function' ? await minutes(req) : minutes;
      const ago = req.user.confirmedSecondsAgo;
      if (ago === null || ago === undefined || ago < 0 || ago > Number(limit) * 60) {
        return next(new AppError(403, 'REAUTH_REQUIRED', 'Confirm your password or a 2FA code to continue.'));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  COOKIE_NAME,
  requireAuth,
  requireConfirmed,
  extractToken,
  setSessionCookie,
  clearSessionCookie,
  setTicketCookie,
  clearTicketCookie,
  readTicket,
};
