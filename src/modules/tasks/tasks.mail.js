'use strict';

/*
 * The tasks module's e-mails (D5's design, docs/design/demo/88-emails.js: "Task assigned", "Mentioned in a comment" and
 * "Tasks due and overdue"). Plain HTML a mail client can show (one 600 px column, a table layout, inline styles with the
 * light palette's values, as auth.mail.js and hosting.jobs.js; no script, no web font) and a text part beside it.
 *
 *   assignedMail({ person, task, by })            a task was assigned to the person
 *   mentionMail({ person, task, by, body })       the person was mentioned in a comment (the comment quoted as written)
 *   dueMail({ person, overdue, tomorrow })        the daily job tasks.due: the person's overdue tasks and those due tomorrow
 *
 * person { full_name, username }; task { key, title, projectName, priorityName, dueDate }; by: the full name of who did
 * it. The app's address is not a setting, so a message names where to find the task in the app instead of linking to it.
 * Never a secret: a task carries none.
 */

const NAME = 'Office Internal System';
// the light palette (docs/design/tokens.css): foreground, muted text, border, subtle band, brand, error
const INK = '#1f2328';
const MUTED = '#5b6169';
const BORDER = '#d6d8dc';
const SUBTLE = '#f0f1f2';
const BRAND = '#374151';
const ERROR = '#a94442';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const firstName = (u) => String(u.full_name || '').trim().split(/\s+/)[0] || u.username;
const dmy = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const named = (task) => `${task.key} · ${task.title}`;

const p = (t) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:${INK};">${t}</p>`;
const foot = (t) => `<p style="margin:20px 0 0;padding-top:12px;border-top:1px solid ${BORDER};font-size:12px;color:${MUTED};">${escapeHtml(t)} This is an automatic message from the ${NAME}. Please do not reply.</p>`;

function box(rows) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px;border:1px solid ${BORDER};border-radius:8px;">${
    rows.map(([k, v], i) => `<tr><td style="padding:8px 12px;width:30%;font-size:13px;color:${MUTED};${i ? `border-top:1px solid ${BORDER};` : ''}background:${SUBTLE};">${escapeHtml(k)}</td><td style="padding:8px 12px;font-size:13px;color:${INK};${i ? `border-top:1px solid ${BORDER};` : ''}">${escapeHtml(v)}</td></tr>`).join('')
  }</table>`;
}

function list(items) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 12px;">${
    items.map((x) => `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid ${BORDER};font-size:13px;font-weight:bold;white-space:nowrap;">${escapeHtml(x.key)}</td><td style="padding:8px 12px 8px 0;border-bottom:1px solid ${BORDER};font-size:13px;color:${MUTED};">${escapeHtml(x.title)} (${escapeHtml(x.projectName)})</td><td style="padding:8px 0;border-bottom:1px solid ${BORDER};font-size:13px;font-weight:bold;text-align:right;white-space:nowrap;">Due ${escapeHtml(dmy(x.dueDate))}</td></tr>`).join('')
  }</table>`;
}

function shell(title, inner) {
  return [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:${INK};">`,
    '<tr><td align="center">',
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="border-collapse:collapse;max-width:600px;width:100%;">',
    `<tr><td style="border-bottom:4px solid ${BRAND};padding:16px 24px;font-size:16px;font-weight:bold;">${NAME}</td></tr>`,
    '<tr><td style="padding:20px 24px;">',
    `<h2 style="margin:0 0 12px;font-size:18px;">${escapeHtml(title)}</h2>`,
    inner,
    '</td></tr></table>',
    '</td></tr></table>',
  ].join('\n');
}

const facts = (task) => [
  ['Task', named(task)],
  ['Project', task.projectName],
  ['Priority', task.priorityName],
  ['Due', task.dueDate ? dmy(task.dueDate) : 'No due date'],
];
const findIt = (task) => `Open it in the app: Tasks, then search for ${task.key} (Ctrl K).`;

/** { subject, text, html }: a task was assigned to the person. */
function assignedMail({ person, task, by }) {
  const subject = `${task.key} assigned to you: ${task.title}`;
  const why = 'You get this because the task was assigned to you.';
  const text = [
    `Hello ${firstName(person)},`,
    '',
    `${by} assigned you a task.`,
    '',
    ...facts(task).map(([k, v]) => `  ${k}: ${v}`),
    '',
    findIt(task),
    '',
    why,
    `This is an automatic message from the ${NAME}. Please do not reply.`,
    '',
  ].join('\n');
  const html = shell('A task was assigned to you', [
    p(`Hello ${escapeHtml(firstName(person))},`),
    p(`<b>${escapeHtml(by)}</b> assigned you a task.`),
    box(facts(task)),
    p(escapeHtml(findIt(task))),
    foot(why),
  ].join('\n'));
  return { subject, text, html };
}

/** { subject, text, html }: the person was mentioned in a comment on the task. */
function mentionMail({ person, task, by, body }) {
  const subject = `${by} mentioned you on ${task.key}`;
  const why = 'Sent because you were mentioned. Replying to this e-mail does not add a comment: open the task to answer.';
  const text = [
    `Hello ${firstName(person)},`,
    '',
    `${by} mentioned you in a comment on ${named(task)}:`,
    '',
    ...String(body).split('\n').map((line) => `  > ${line}`),
    '',
    findIt(task),
    '',
    why,
    `This is an automatic message from the ${NAME}. Please do not reply.`,
    '',
  ].join('\n');
  const html = shell('You were mentioned', [
    p(`Hello ${escapeHtml(firstName(person))},`),
    p(`<b>${escapeHtml(by)}</b> mentioned you in a comment on <b>${escapeHtml(named(task))}</b>:`),
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 12px;"><tr><td style="border-left:4px solid ${BRAND};background:${SUBTLE};padding:12px 16px;font-size:14px;line-height:1.6;white-space:pre-line;">${escapeHtml(body)}</td></tr></table>`,
    p(escapeHtml(findIt(task))),
    foot(why),
  ].join('\n'));
  return { subject, text, html };
}

/** { subject, text, html }: the daily job tasks.due, one message a person with something overdue or due tomorrow. */
function dueMail({ person, overdue, tomorrow }) {
  const parts = [overdue.length ? `${overdue.length} overdue` : null, tomorrow.length ? `${tomorrow.length} due tomorrow` : null].filter(Boolean);
  const subject = `Your tasks: ${parts.join(', ')}`;
  const why = 'Sent once a day on the days you have tasks overdue or due tomorrow. Nothing is sent when you have none.';
  const lines = (items) => items.map((x) => `  ${x.key}  ${x.title} (${x.projectName})  Due ${dmy(x.dueDate)}`);
  const text = [
    `Hello ${firstName(person)}, here is what is late or due tomorrow.`,
    '',
    ...(overdue.length ? ['OVERDUE', ...lines(overdue), ''] : []),
    ...(tomorrow.length ? ['DUE TOMORROW', ...lines(tomorrow), ''] : []),
    'Open My Tasks in the app to see them all.',
    '',
    why,
    `This is an automatic message from the ${NAME}. Please do not reply.`,
    '',
  ].join('\n');
  const heading = (label, color) => `<p style="margin:12px 0 4px;font-size:11px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:${color};">${label}</p>`;
  const html = shell('Your tasks that need you', [
    p(`Hello ${escapeHtml(firstName(person))}, here is what is late or due tomorrow.`),
    overdue.length ? heading('Overdue', ERROR) + list(overdue) : '',
    tomorrow.length ? heading('Due tomorrow', MUTED) + list(tomorrow) : '',
    p('Open My Tasks in the app to see them all.'),
    foot(why),
  ].join('\n'));
  return { subject, text, html };
}

module.exports = { assignedMail, mentionMail, dueMail };
