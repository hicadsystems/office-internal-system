'use strict';

/*
 * The billing module's e-mails (D5's design, docs/design/demo/88-emails.js: "Invoice" and "An invoice became overdue").
 * Plain HTML a mail client can show (one 600 px column, a table layout, inline styles with the light palette's values, as
 * tasks.mail.js; no script, no web font) and a text part beside it.
 *
 *   invoiceMail(invoice)               to the client, with the PDF attached by the caller. It carries the company's name, not
 *                                      the system's, and what the invoice itself prints (its frozen payment details)
 *   overdueMail({ person, invoices, today })   the daily job billing.overdue, to one administrator; never to the client
 */
const money = require('./billing.money');
const { dmy } = require('./billing.common');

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
const linesOf = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean);
const firstName = (u) => String(u.full_name || '').trim().split(/\s+/)[0] || u.username;

const p = (t) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:${INK};">${t}</p>`;
const foot = (t) => `<p style="margin:20px 0 0;padding-top:12px;border-top:1px solid ${BORDER};font-size:12px;color:${MUTED};">${t}</p>`;
const box = (rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px;border:1px solid ${BORDER};border-radius:8px;">${
  rows.map(([k, v], i) => `<tr><td style="padding:8px 12px;width:30%;font-size:13px;color:${MUTED};${i ? `border-top:1px solid ${BORDER};` : ''}background:${SUBTLE};">${escapeHtml(k)}</td><td style="padding:8px 12px;font-size:13px;color:${INK};${i ? `border-top:1px solid ${BORDER};` : ''}">${escapeHtml(v)}</td></tr>`).join('')
}</table>`;

function shell(brand, title, inner) {
  return [
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;color:${INK};">`,
    '<tr><td align="center">',
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="border-collapse:collapse;max-width:600px;width:100%;">',
    `<tr><td style="border-bottom:4px solid ${BRAND};padding:16px 24px;font-size:16px;font-weight:bold;">${escapeHtml(brand)}</td></tr>`,
    '<tr><td style="padding:20px 24px;">',
    `<h2 style="margin:0 0 12px;font-size:18px;">${escapeHtml(title)}</h2>`,
    inner,
    '</td></tr></table>',
    '</td></tr></table>',
  ].join('\n');
}

function invoiceMail(inv) {
  const company = linesOf(inv.companyDetails);
  const brand = company[0] || NAME;
  const pay = linesOf(inv.paymentDetails);
  const lead = `Please find attached our invoice for the period ${dmy(inv.period.from)} to ${dmy(inv.period.to)}.`;
  const rows = [['Invoice', inv.number], ['Issued', dmy(inv.issueDate)], ['Due', dmy(inv.dueDate)], ['Amount', money.format(inv.totals.total, inv.currency)]];
  if (inv.totals.paid) rows.push(['Balance due', money.format(inv.totals.balance, inv.currency)]);
  const quote = 'Please quote the invoice number with your payment.';
  const subject = `Invoice ${inv.number} from ${brand}`;
  const text = [
    `Dear ${inv.client.name},`, '', lead, '', ...rows.map(([k, v]) => `  ${k}: ${v}`), '',
    ...(pay.length ? ['HOW TO PAY', ...pay.map((l) => `  ${l}`), ''] : []),
    quote, '', ...company, '',
  ].join('\n');
  const html = shell(brand, `Invoice ${inv.number}`, [
    p(`Dear ${escapeHtml(inv.client.name)},`),
    p(escapeHtml(lead)),
    box(rows),
    pay.length ? `<p style="margin:12px 0 4px;font-size:11px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:${MUTED};">How to pay</p>${p(pay.map(escapeHtml).join('<br>'))}` : '',
    p(quote),
    foot(company.map(escapeHtml).join(' &middot; ')),
  ].join('\n'));
  return { subject, text, html };
}

function overdueMail({ person, invoices, yesterday }) {
  const one = invoices.length === 1;
  const isToday = invoices.every((i) => i.dueDate === yesterday);
  const subject = `${invoices.length} ${one ? 'invoice' : 'invoices'} became overdue${isToday ? ' today' : ''}: ${invoices[0].number}${one ? '' : ` and ${invoices.length - 1} more`}`;
  const title = one ? 'An invoice became overdue' : 'Invoices became overdue';
  const lead = one ? 'This invoice passed its due date and is still unpaid.' : 'These invoices passed their due dates and are still unpaid.';
  const rows = (i) => [['Invoice', i.number], ['Client', i.client], ['Due', dmy(i.dueDate)], ['Balance', i.balance]];
  const find = 'Open it in the app: Billing, Invoices.';
  const why = 'To chase the client, e-mail them from the invoice (E-mail Invoice). This note does not go to the client.';
  const auto = `This is an automatic message from the ${NAME}. Please do not reply.`;
  const text = [
    `Hello ${firstName(person)},`, '', lead, '',
    ...invoices.flatMap((i) => [...rows(i).map(([k, v]) => `  ${k}: ${v}`), '']),
    find, '', why, auto, '',
  ].join('\n');
  const html = shell(NAME, title, [p(`Hello ${escapeHtml(firstName(person))},`), p(lead), invoices.map((i) => box(rows(i))).join(''), p(find), foot(`${why} ${auto}`)].join('\n'));
  return { subject, text, html };
}

module.exports = { invoiceMail, overdueMail };
