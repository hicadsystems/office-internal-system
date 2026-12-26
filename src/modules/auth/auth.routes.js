'use strict';

/*
 * Sign in (the password, then the 2FA code), sign out, who am I, the session lock, enrolment in two-step sign-in,
 * re-authentication and Forgot Password. Public module: these routes guard themselves (sign in and Forgot Password
 * need no session; the rest need one, locked or not). The session token travels only in its HttpOnly cookie, and the
 * sign-in ticket between the password and the code in its own (middleware/auth.js); neither is ever in a response
 * body.
 *
 * Two limits on the routes anyone can call: CIRERMS's throttle of failed attempts per client address (auth.throttle.js),
 * and a cap on all requests per address (express-rate-limit). The account lockout (auth.service.js) sits on top.
 */
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const authService = require('./auth.service');
const reset = require('./auth.reset');
const throttle = require('./auth.throttle');
const {
  requireAuth, setSessionCookie, clearSessionCookie, setTicketCookie, clearTicketCookie, readTicket,
} = require('../../middleware/auth');

const router = express.Router();

const clientKey = (req) => req.ip || 'unknown';
const meta = (req) => ({ ip: req.ip, userAgent: req.headers['user-agent'] || null });
// codes, recovery codes and one-time keys are in an answer once and must not be kept by a cache
const noStore = (res) => res.set('Cache-Control', 'no-store');

// every request to the public sign-in routes, per client address: far above a person's use, a wall for a script
const publicLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many requests. Please wait 15 minutes and try again.' },
  }),
});

/** Runs a step that counts a wrong answer against the client's address. */
async function throttled(req, wrongCodes, work) {
  const key = clientKey(req);
  await throttle.checkAddress(key);
  try {
    const result = await work();
    throttle.clear(key);
    return result;
  } catch (err) {
    if (err && wrongCodes.includes(err.code)) throttle.fail(key);
    throw err;
  }
}

// Step 1: username and password. With 2FA on, the answer is the ticket for step 2 (no session yet); without (a new
// account, or after Reset 2FA), a session that opens only the setup steps.
router.post('/login', publicLimit, async (req, res) => {
  const result = await throttled(req, ['INVALID_CREDENTIALS'], () => authService.login(
    { username: req.body?.username, password: req.body?.password },
    meta(req)
  ));
  noStore(res);
  if (result.step === '2fa') {
    setTicketCookie(req, res, result.ticket);
    return res.json({ data: { step: '2fa', who: result.who } });
  }
  clearTicketCookie(req, res);
  setSessionCookie(req, res, result.token);
  return res.json({ data: { step: result.step, user: result.user } });
});

// Step 2: the 6-digit code or a recovery code. The session row is made only now.
router.post('/login/verify', publicLimit, async (req, res) => {
  const result = await throttled(req, ['INVALID_CODE'], () => authService.verifyCode(
    readTicket(req),
    { code: req.body?.code, recoveryCode: req.body?.recoveryCode },
    meta(req)
  ));
  noStore(res);
  clearTicketCookie(req, res);
  setSessionCookie(req, res, result.token);
  res.json({ data: { step: result.step, user: result.user, recoveryCodesLeft: result.recoveryCodesLeft } });
});

// Who the 2FA step is for, from the ticket (a reload of the sign-in page in the middle of signing in)
router.get('/login/ticket', async (req, res) => {
  noStore(res);
  try {
    res.json({ data: { who: await authService.ticketWho(readTicket(req)) } });
  } catch (_) {
    res.json({ data: { who: null } });
  }
});

// Sign Out works from the lock screen too; an expired session just clears the cookie.
router.post('/logout', (req, res, next) => {
  requireAuth.allowLocked(req, res, async (err) => {
    try {
      if (!err && req.user) await authService.signOut(req.user, req.actor);
      clearSessionCookie(req, res);
      clearTicketCookie(req, res);
      res.json({ data: { loggedOut: true } });
    } catch (e) {
      next(e);
    }
  });
});

// For the sign-in page: is a session open, and has it a setup step left? Always 200, so a signed-out visit logs no
// error.
router.get('/status', (req, res, next) => {
  requireAuth.allowLocked(req, res, (err) => {
    if (err && !(err.status === 401)) return next(err);
    const signedIn = !err && !!req.user;
    return res.json({ data: { signedIn, setupStep: signedIn ? req.user.setupStep : null } });
  });
});

router.get(
  '/me',
  requireAuth.allowLocked,
  async (req, res) => {
    res.json({ data: authService.describeSession(req.user) });
  }
);

// Keeps an active session open while the person works without calling the server.
router.post(
  '/ping',
  requireAuth.allowSetup,
  (_req, res) => {
    res.json({ data: { ok: true } });
  }
);

// Change Password (account menu, and the first step of a new or reset account's setup).
// Open to a session that must change its password, since that is how it stops having to.
router.post(
  '/change-password',
  requireAuth.allowSetup,
  async (req, res) => {
    const result = await throttled(req, ['WRONG_PASSWORD'], () => authService.changePassword(req.user, req.actor, req.body || {}));
    res.json({ data: result });
  }
);

// Enrolment in two-step sign-in: the key and its QR picture, then the first code turns it on and returns the ten
// recovery codes, once.
router.post(
  '/enrol/start',
  requireAuth.allowSetup,
  async (req, res) => {
    noStore(res);
    res.json({ data: await authService.startEnrolment(req.user, req.actor) });
  }
);

router.post(
  '/enrol',
  requireAuth.allowSetup,
  async (req, res) => {
    const result = await throttled(req, ['INVALID_CODE'], () => authService.confirmEnrolment(req.user, req.actor, req.body || {}));
    noStore(res);
    res.json({ data: result });
  }
);

// Re-authentication (the vault's reveal, WP6): the password or a 2FA code stamps the session.
router.post(
  '/confirm',
  publicLimit,
  requireAuth,
  async (req, res) => {
    const result = await throttled(req, ['WRONG_PASSWORD', 'INVALID_CODE'], () => authService.confirmIdentity(req.user, req.actor, req.body || {}));
    noStore(res);
    res.json({ data: result });
  }
);

router.post(
  '/lock',
  requireAuth.allowLocked,
  async (req, res) => {
    const result = await authService.lockSession(req.user, req.body?.reason, req.actor);
    res.json({ data: result });
  }
);

router.post(
  '/unlock',
  requireAuth.allowLocked,
  async (req, res) => {
    const key = clientKey(req);
    throttle.check(key);
    try {
      const result = await authService.unlockSession(req.user, req.body?.password, req.actor);
      throttle.clear(key);
      res.json({ data: result });
    } catch (err) {
      if (err && err.code === 'WRONG_PASSWORD' && req.body?.password) throttle.fail(key);
      throw err;
    }
  }
);

// Forgot Password (CIRERMS's K2): ask for a code (the same answer for every username), then the code and a new
// password. Public and throttled; a stopped client gets the same answer with nothing sent.
router.post('/forgot-password', publicLimit, async (req, res) => {
  const key = clientKey(req);
  noStore(res);
  try {
    throttle.check(key);
  } catch (err) {
    if (err && err.code === 'TOO_MANY_ATTEMPTS') {
      return res.json({ data: await reset.throttledAnswer() });
    }
    throw err;
  }
  throttle.fail(key);
  const result = await reset.requestCode(req.body?.username, meta(req));
  return res.json({ data: result });
});

router.post('/reset-password', publicLimit, async (req, res) => {
  const result = await throttled(req, ['INVALID_CODE'], () => reset.resetPassword(req.body || {}, meta(req)));
  noStore(res);
  res.json({ data: result });
});

module.exports = router;
