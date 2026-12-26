'use strict';

/*
 * Invented answers for the pictures of the sign-in side (`answers: <name>` in a picture's spec). The steps after the
 * password show things no picture may hold (a real 2FA key and its QR code, recovery codes) or change an account, so
 * the page is the app's own but these requests never reach the server: the script answers them with what is written
 * here. The key, the codes and the text in the QR code open nothing.
 *
 * Each set: '<METHOD> <path>' -> the `data` of the answer. Anything not listed goes to the server.
 */
const QRCode = require('qrcode');

const who = { username: 'dev1', fullName: 'Demo Developer One' };
const me = { user: { ...who, twoFactorEnabled: false } };
const recoveryCodes = Array.from({ length: 10 }, (_, i) => `DEMO-${String(i + 1).padStart(4, '0')}`);

const qr = () => QRCode.toDataURL('A picture in the user guide of the Office Internal System: this code opens nothing.', { margin: 2, width: 352 });

module.exports = {
  'two-step': async () => ({
    'POST /api/auth/login': { step: '2fa', who },
  }),
  'first-sign-in': async () => ({
    'POST /api/auth/login': { step: 'password' },
    'GET /api/auth/me': me,
    'POST /api/auth/change-password': { setupStep: 'enrol' },
    'POST /api/auth/enrol/start': { key: 'DEMO DEMO DEMO DEMO DEMO DEMO DEMO DEMO', qr: await qr() },
    'POST /api/auth/enrol': { recoveryCodes },
  }),
  'forgot-password': async () => ({
    'POST /api/auth/forgot-password': {},
  }),
};
