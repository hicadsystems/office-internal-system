'use strict';

/*
 * The e-mail that carries a Forgot Password code (CIRERMS's auth.mail.js, in D5's design: docs/design/demo/88-emails.js,
 * "Forgot Password code"). Plain HTML a mail client can show (one 600 px column, a table layout, inline styles with the
 * light palette's values, since a mail client reads no tokens; no script, no web font, no link) and a text part
 * beside it. The code is in the body only, never in the subject.
 */

const NAME = 'Office Internal System';
// the light palette (docs/design/tokens.css): foreground, muted text, border, subtle band, brand
const INK = '#1f2328';
const MUTED = '#5b6169';
const BORDER = '#d6d8dc';
const SUBTLE = '#f0f1f2';
const BRAND = '#374151';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const firstName = (fullName, username) => String(fullName || '').trim().split(/\s+/)[0] || username;

/** { subject, text, html } for the code e-mailed to an account. */
function resetMail({ fullName, username, code, minutes }) {
  const hello = firstName(fullName, username);
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const subject = 'Your OIS password reset code';
  const text = [
    `Hello ${hello},`,
    '',
    `Someone asked to reset the password of your OIS account (${username}). Enter this code on the Forgot Password page within ${minutes} minutes:`,
    '',
    `    ${spaced}`,
    '',
    'The code works once. If you did not ask for it, ignore this e-mail: your password has not changed.',
    '',
    'Resetting your password does not turn off two-step sign-in. You still need the code from your authenticator app. Nobody from the office will ever ask you for this code.',
    '',
    `This is an automatic message from the ${NAME}. Please do not reply.`,
    '',
  ].join('\n');
  const p = (t) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:${INK};">${t}</p>`;
  const html = [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:${INK};">`,
    '<tr><td align="center">',
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="border-collapse:collapse;max-width:600px;width:100%;">`,
    `<tr><td style="border-bottom:4px solid ${BRAND};padding:16px 24px;font-size:16px;font-weight:bold;">${NAME}</td></tr>`,
    '<tr><td style="padding:20px 24px;">',
    `<h2 style="margin:0 0 12px;font-size:18px;">Reset your password</h2>`,
    p(`Hello ${escapeHtml(hello)},`),
    p(`Someone asked to reset the password of your OIS account (${escapeHtml(username)}). Enter this code on the Forgot Password page within ${minutes} minutes:`),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;"><tr><td style="border:1px solid ${BORDER};background:${SUBTLE};border-radius:8px;padding:16px 0;text-align:center;font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:bold;letter-spacing:0.3em;">${escapeHtml(spaced)}</td></tr></table>`,
    p('The code works once. If you did not ask for it, ignore this e-mail: your password has not changed.'),
    p('Resetting your password does not turn off two-step sign-in. You still need the code from your authenticator app. Nobody from the office will ever ask you for this code.'),
    `<p style="margin:20px 0 0;padding-top:12px;border-top:1px solid ${BORDER};font-size:12px;color:${MUTED};">This is an automatic message from the ${NAME}. Please do not reply.</p>`,
    '</td></tr></table>',
    '</td></tr></table>',
  ].join('\n');
  return { subject, text, html };
}

module.exports = { resetMail };
