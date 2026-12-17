'use strict';

/*
 * The vault's daily job (loaded by src/shared/jobs, run by scripts/cron/daily.js):
 *
 *   vault.drill-reminder   e-mails the active administrators when a restore drill is due: none is recorded, or the
 *                          last one is older than vault.drill_days (90). It is sent on Mondays only (the day the
 *                          daily job runs for), once a week until a drill is recorded on Vault > Restore Drill and
 *                          Keys, so a drill that is due is not lost among daily messages. On the other days, and when
 *                          no drill is due, it sends nothing.
 *
 * The message (no design exists for it in D5's e-mails; it follows hosting.renewals' layout) says when the last drill
 * was, what a drill is, and where to record it. It never holds a secret, a key or a password. The job_runs row keeps a
 * second run the same day from sending it twice.
 */
const { register } = require('../../shared/jobs');
const mail = require('../../shared/mail');
const operations = require('./vault.operations');
const repo = require('./vault.ops.repo');

const NAME = 'Office Internal System';
// the light palette (docs/design/tokens.css), as hosting.jobs.js: foreground, muted text, border, brand
const INK = '#1f2328';
const MUTED = '#5b6169';
const BORDER = '#d6d8dc';
const BRAND = '#374151';
const MONDAY = 1;

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const firstName = (u) => String(u.full_name || '').trim().split(/\s+/)[0] || u.username;
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** { subject, text, html } for one administrator. */
function reminderMail(person, due) {
  const last = due.lastDrill;
  const subject = last
    ? `Restore drill due: the last was ${due.ageDays} days ago`
    : 'Restore drill due: none is recorded';
  const lead = last
    ? `The last restore drill was on ${dmy(last.drilledOn)}, ${due.ageDays} days ago. A drill is due at least every ${due.days} days.`
    : `No restore drill is recorded yet. Do the first one before the vault holds real data, then at least every ${due.days} days.`;
  const steps = 'Restore the latest backup and the vault key onto a clean machine, read the canary secret, check a photo and a logo, then record the drill in the app (Vault: Restore Drill and Keys). The steps are in the restore-drill runbook.';
  const foot = 'You get this because you are an administrator. It comes on Mondays until a drill is recorded.';
  const text = [
    `Hello ${firstName(person)},`,
    '',
    lead,
    '',
    steps,
    '',
    foot,
    `This is an automatic message from the ${NAME}. Please do not reply.`,
    '',
  ].join('\n');
  const p = (t) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:${INK};">${t}</p>`;
  const html = [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:${INK};">`,
    '<tr><td align="center">',
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="border-collapse:collapse;max-width:600px;width:100%;">',
    `<tr><td style="border-bottom:4px solid ${BRAND};padding:16px 24px;font-size:16px;font-weight:bold;">${NAME}</td></tr>`,
    '<tr><td style="padding:20px 24px;">',
    '<h2 style="margin:0 0 12px;font-size:18px;">A restore drill is due</h2>',
    p(`Hello ${escapeHtml(firstName(person))},`),
    p(escapeHtml(lead)),
    p(escapeHtml(steps)),
    `<p style="margin:20px 0 0;padding-top:12px;border-top:1px solid ${BORDER};font-size:12px;color:${MUTED};">${escapeHtml(foot)} This is an automatic message from the ${NAME}. Please do not reply.</p>`,
    '</td></tr></table>',
    '</td></tr></table>',
  ].join('\n');
  return { subject, text, html };
}

async function drillReminder({ today, tx }) {
  const due = await operations.drillDue(today, tx.connection);
  if (!due.due) return 'no drill due';
  if (new Date(`${today}T00:00:00Z`).getUTCDay() !== MONDAY) return 'a drill is due (reminders go on Mondays)';
  const admins = (await repo.activeAdministrators(tx.connection)).filter((u) => u.email);
  let sent = 0;
  for (const person of admins) {
    const r = await mail.send({ to: person.email, ...reminderMail(person, due) });
    if (r.sent) sent += 1;
  }
  if (!sent) throw new Error('A restore drill is due and no administrator could be e-mailed');
  return `a drill is due: ${sent} ${sent === 1 ? 'administrator' : 'administrators'} told`;
}

register('vault.drill-reminder', drillReminder);

module.exports = { drillReminder, reminderMail };
