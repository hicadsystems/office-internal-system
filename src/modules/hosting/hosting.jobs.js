'use strict';

/*
 * The hosting module's daily job (loaded by src/shared/jobs, run by scripts/cron/daily.js):
 *
 *   hosting.renewals   e-mails the administrators and the leads of the projects concerned 30 and 7 days before a
 *                      domain, a hand-renewed SSL certificate or a server renews (the settings hosting.reminder_days and
 *                      hosting.reminder_days_final). Items reaching the same threshold go in one message per person
 *                      (D5's design, docs/design/demo/88-emails.js: "Renews in 7 days: khb.example (domain) and 1
 *                      more"). A reminder is sent once: a reminders_sent row per item, due date and threshold, written
 *                      only when a message about the item went out, so an item nobody could be told about is tried
 *                      again the next day. The job_runs row (src/shared/jobs) keeps a second run the same day from
 *                      doing anything; the reminders_sent rows keep the next day from sending it again.
 *
 * The message is plain HTML a mail client can show (one 600 px column, a table layout, inline styles with the light
 * palette's values, as auth.mail.js; no script, no web font) and a text part beside it. It never holds a secret.
 */
const { register } = require('../../shared/jobs');
const mail = require('../../shared/mail');
const service = require('./hosting.service');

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
const firstName = (u) => String(u.full_name || '').trim().split(/\s+/)[0] || u.username;
const kindWord = (item) => ({ domain: 'domain', ssl: 'SSL certificate', server: 'server' }[item.kind]);
const itemName = (item) => `${item.name} (${kindWord(item)})`;
const daysText = (n) => (n === 0 ? 'today' : `in ${n} ${n === 1 ? 'day' : 'days'}`);

/** { subject, text, html } for one person and the items that reached one threshold. */
function reminderMail(person, threshold, items, finalDays) {
  const one = items.length === 1;
  const first = items[0];
  const subject = `Renews in ${threshold} ${threshold === 1 ? 'day' : 'days'}: ${itemName(first)}${one ? '' : ` and ${items.length - 1} more`}`;
  const lead = one
    ? `This renewal is ${threshold} ${threshold === 1 ? 'day' : 'days'} away or less.`
    : `These renewals are ${threshold} ${threshold === 1 ? 'day' : 'days'} away or less. After the date the site or the service stops.`;
  const details = (item) => [
    ['Item', itemName(item)],
    [item.kind === 'server' ? 'Provider' : 'Registrar', item.who],
    [item.kind === 'server' ? 'Renews' : 'Expires', `${service.dmy(item.dueDate)} (${daysText(item.days)})`],
    ...(item.kind === 'domain' ? [['Auto-renew', item.autoRenew ? 'Yes' : 'No: renew it by hand']] : []),
    ['Used by', item.projects.join(', ') || 'Nothing recorded'],
  ];
  const foot = threshold > finalDays && finalDays
    ? `You get this because you are an administrator or lead a project it serves. A second reminder comes ${finalDays} days before.`
    : 'You get this because you are an administrator or lead a project it serves.';

  const text = [
    `Hello ${firstName(person)},`,
    '',
    lead,
    '',
    ...items.flatMap((item) => [...details(item).map(([k, v]) => `  ${k}: ${v}`), '']),
    'Once it is renewed, update its date in the app (Hosting: Domains or Servers).',
    '',
    foot,
    `This is an automatic message from the ${NAME}. Please do not reply.`,
    '',
  ].join('\n');

  const p = (t) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:${INK};">${t}</p>`;
  const box = (item) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px;border:1px solid ${BORDER};border-radius:8px;">${
    details(item).map(([k, v], i) => `<tr><td style="padding:8px 12px;width:35%;font-size:13px;color:${MUTED};${i ? `border-top:1px solid ${BORDER};` : ''}background:${SUBTLE};">${escapeHtml(k)}</td><td style="padding:8px 12px;font-size:13px;color:${INK};${i ? `border-top:1px solid ${BORDER};` : ''}">${escapeHtml(v)}</td></tr>`).join('')
  }</table>`;
  const html = [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:${INK};">`,
    '<tr><td align="center">',
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="border-collapse:collapse;max-width:600px;width:100%;">',
    `<tr><td style="border-bottom:4px solid ${BRAND};padding:16px 24px;font-size:16px;font-weight:bold;">${NAME}</td></tr>`,
    '<tr><td style="padding:20px 24px;">',
    `<h2 style="margin:0 0 12px;font-size:18px;">${one ? 'Renewal' : 'Renewals'} in ${threshold} ${threshold === 1 ? 'day' : 'days'}</h2>`,
    p(`Hello ${escapeHtml(firstName(person))},`),
    p(escapeHtml(lead)),
    items.map(box).join(''),
    p('Once it is renewed, update its date in the app (Hosting: Domains or Servers).'),
    `<p style="margin:20px 0 0;padding-top:12px;border-top:1px solid ${BORDER};font-size:12px;color:${MUTED};">${escapeHtml(foot)} This is an automatic message from the ${NAME}. Please do not reply.</p>`,
    '</td></tr></table>',
    '</td></tr></table>',
  ].join('\n');
  return { subject, text, html };
}

/** The job: send what is due today, record each item reminded. Returns a short note for the log. */
async function renewals({ today, tx, actor }) {
  const groups = await service.dueReminders(today, tx.connection);
  if (!groups.length) return 'nothing due';
  const thresholds = await service.reminderDays(tx.connection);
  const finalDays = thresholds.length > 1 ? thresholds[thresholds.length - 1] : 0;
  let messages = 0;
  let items = 0;
  let unsent = 0;
  for (const { threshold, items: due } of groups) {
    // one message per person, holding every item of this threshold they are told about
    const people = new Map();
    for (const item of due) {
      for (const u of item.recipients) {
        if (!people.has(Number(u.id))) people.set(Number(u.id), { person: u, items: [] });
        people.get(Number(u.id)).items.push(item);
      }
    }
    const told = new Map(due.map((item) => [item.itemKey, 0]));
    for (const { person, items: theirs } of people.values()) {
      const msg = reminderMail(person, threshold, theirs, finalDays);
      const r = await mail.send({ to: person.email, ...msg });
      if (!r.sent) continue;
      messages += 1;
      for (const item of theirs) told.set(item.itemKey, told.get(item.itemKey) + 1);
    }
    for (const item of due) {
      const n = told.get(item.itemKey);
      if (!n) { unsent += 1; continue; }
      if (await service.recordReminder(tx, actor, item, threshold, today, n)) items += 1;
    }
  }
  const note = `${items} ${items === 1 ? 'reminder' : 'reminders'} in ${messages} ${messages === 1 ? 'message' : 'messages'}`;
  if (unsent && !items) throw new Error(`${unsent} renewal ${unsent === 1 ? 'reminder' : 'reminders'} could not be e-mailed to anyone`);
  return unsent ? `${note}; ${unsent} not sent (no one could be e-mailed), tried again tomorrow` : note;
}

register('hosting.renewals', renewals);

module.exports = { renewals, reminderMail };
