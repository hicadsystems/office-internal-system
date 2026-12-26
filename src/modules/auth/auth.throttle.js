'use strict';

/*
 * The sign-in throttle: failed password attempts per client address, shared by sign in and
 * by unlocking a locked session, so the lock screen cannot be used to guess a password faster
 * than the sign-in page. Kept in memory (one server process); a public sign-in route also counts the refused sign-ins the
 * audit trail holds for the address (checkAddress), so a restart of the app does not start them again.
 */
const { AppError } = require('../../shared/errors');
const authRepo = require('./auth.repo');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 25;
const attempts = new Map();
const tooMany = () => new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many failed password attempts. Please wait 15 minutes and try again.');

function check(key) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry) return;
  if (now - entry.firstAt > WINDOW_MS) {
    attempts.delete(key);
    return;
  }
  if (entry.count >= MAX_FAILURES) {
    throw tooMany();
  }
}

async function checkAddress(key) {
  check(key);
  if (await authRepo.countRefusedFrom(key, WINDOW_MS / 60000) >= MAX_FAILURES) throw tooMany();
}

function fail(key) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now - entry.firstAt > WINDOW_MS) attempts.set(key, { count: 1, firstAt: now });
  else entry.count += 1;
}

function clear(key) {
  attempts.delete(key);
}

module.exports = { check, checkAddress, fail, clear, WINDOW_MS, MAX_FAILURES };
