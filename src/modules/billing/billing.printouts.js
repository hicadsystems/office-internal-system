'use strict';

/*
 * The billing module's printouts (WP11), as P1 says a module adds one (CONVENTIONS.md, Printouts):
 *
 *   printInvoice(id, generatedBy)       D4's `invoice` (portrait): a draft stamped DRAFT, an issued one, or a void one
 *                                       stamped VOID with its reason; the payments, How to Pay, and the time behind the time
 *                                       lines as an appendix on its own page. E-mail Invoice attaches the same PDF.
 *   printReport(query, generatedBy)     D4's `billing-report` (landscape): the invoices the list's filters match, what is owed
 *                                       by age, and the billable time on no invoice.
 *
 * The data shapes are docs/design/printouts/invoice*.sample.json and billing-report.sample.json. The templates print a
 * `money` cell from whole minor units.
 */
const printouts = require('../../shared/printouts');
const money = require('./billing.money');
const { dmy, hm } = require('./billing.common');
const service = require('./billing.service');

/** "Bank: Example Bank" a line as facts; a line with no label goes under Details. */
function payFacts(text, number) {
  const facts = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^([^:]{1,40}):\s*(.+)$/.exec(l);
    if (!m) return { label: 'Details', value: l };
    return { label: m[1].trim(), value: m[2].trim(), ...(/number|sort code|iban|swift/i.test(m[1]) ? { kind: 'code' } : {}) };
  });
  return [...facts, { label: 'Reference', value: number || '' }];
}

async function printInvoice(id, generatedBy) {
  const inv = await service.printData(id);
  const draft = inv.status === 'draft';
  const isVoid = inv.status === 'void';
  const cur = inv.currency;
  const company = String(inv.companyDetails || '').split('\n').map((l) => l.trim()).filter(Boolean).join(' | ');
  const parts = [inv.project ? inv.project.name : null, `Period ${dmy(inv.period.from)} to ${dmy(inv.period.to)}`, draft ? 'A preview: the number is given when it is issued' : null];
  const minutes = inv.time.reduce((a, g) => a + g.minutes, 0);
  const data = {
    title: draft ? 'Invoice (Draft)' : 'Invoice',
    ref: draft ? 'DRAFT' : inv.number,
    ...(draft ? { stamp: 'DRAFT', marking: 'DRAFT: not an invoice' } : {}),
    ...(isVoid ? { stamp: 'VOID', marking: 'VOID', voidedOn: inv.voidedOn, voidReason: inv.voidReason } : {}),
    generatedBy,
    orientation: 'portrait',
    currency: cur,
    taxLabel: inv.taxLabel,
    subtitle: parts.filter(Boolean).join(' | '),
    billTo: inv.billTo || '',
    facts: [
      { label: 'Invoice No', value: inv.number || '', kind: 'code' },
      { label: 'Issued', value: inv.issueDate || '', kind: 'date' },
      { label: 'Due', value: inv.dueDate || '', kind: 'date' },
      { label: 'Status', value: inv.stateLabel },
    ],
    lines: {
      columns: [
        { label: 'No', kind: 'index', w: '6%' },
        { label: 'Description', key: 'desc', kind: 'name', w: '46%' },
        { label: 'Quantity', key: 'qty', kind: 'num', w: '12%' },
        { label: `Rate or Price (${cur})`, key: 'rate', kind: 'money', w: '17%' },
        { label: `Amount (${cur})`, key: 'amount', kind: 'money', w: '19%' },
      ],
      rows: inv.lines.map((l) => ({ desc: l.description, qty: l.kind === 'time' ? `${hm(l.minutes)} h` : l.quantity, rate: l.unitPrice, amount: l.amount })),
      empty: 'No lines yet.',
    },
    totals: inv.totals,
    payments: inv.payments.length ? {
      heading: 'Payments Received',
      columns: [
        { label: 'Date', key: 'date', kind: 'date', w: '18%' },
        { label: 'Method', key: 'method', w: '28%' },
        { label: 'Reference', key: 'ref', kind: 'code', w: '30%' },
        { label: `Amount (${cur})`, key: 'amount', kind: 'money', w: '24%' },
      ],
      rows: inv.payments.map((y) => ({ date: y.date, method: y.method, ref: y.reference || '', amount: y.amount })),
    } : null,
    payTo: payFacts(inv.paymentDetails, isVoid ? '' : inv.number),
    note: isVoid ? company : ['Please quote the invoice number with your payment.', company].filter(Boolean).join(' '),
    appendix: inv.time.length ? {
      heading: 'Appendix: Time Billed',
      note: 'Each time line above is the sum of these entries.',
      dense: true,
      columns: [
        { label: 'Date', key: 'date', kind: 'date', w: '13%' },
        { label: 'Task', key: 'task', kind: 'code', w: '11%' },
        { label: 'Note', key: 'note', w: '48%' },
        { label: 'Time', key: 'minutes', kind: 'hours', w: '12%' },
        { label: `Rate (${cur})`, key: 'rate', kind: 'money', w: '16%' },
      ],
      rows: inv.time.flatMap((g) => [
        { group: `${inv.project ? '' : `${g.project}: `}${g.person} · ${hm(g.minutes)}` },
        ...g.entries.map((e) => ({ date: e.date, task: e.task || '', note: e.note || '', minutes: e.minutes, rate: e.rate })),
      ]),
      totals: { date: 'Total', minutes },
    } : null,
  };
  const buffer = await printouts.renderPdf('invoice', data);
  return { buffer, fileName: `OIS_invoice_${inv.number || `draft_${inv.id}`}.pdf` };
}

const TONE = { paid: 'good', overdue: 'bad', part_paid: 'warn' };
const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);
const daysLate = (due, day) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86400000);

async function printReport(query, generatedBy) {
  const d = await service.reportData(query);
  const f = d.filters;
  const cur = d.currency;
  const live = d.invoices.filter((i) => i.state !== 'void');
  const owed = live.filter((i) => i.balance > 0);

  // what is owed by client and by how late it is
  const aging = [];
  for (const i of owed) {
    let row = aging.find((r) => r.client === i.client);
    if (!row) { row = { client: i.client, a: 0, b: 0, c: 0, dd: 0, t: 0 }; aging.push(row); }
    const late = daysLate(i.dueDate, d.today);
    const col = late <= 0 ? 'a' : late <= 30 ? 'b' : late <= 60 ? 'c' : 'dd';
    row[col] += i.balance;
    row.t += i.balance;
    if (col !== 'a') row[`${col}Tone`] = 'bad';
  }
  aging.sort((x, y) => x.client.localeCompare(y.client));

  const period = f.from || f.to ? `Invoices issued ${f.from ? `from ${dmy(f.from)} ` : ''}${f.to ? `to ${dmy(f.to)}` : ''}`.trim() : f.year ? `Invoices issued in ${f.year}` : 'Every invoice issued';
  const filters = [
    { label: 'Client', value: f.clientName || '' },
    { label: 'Status', value: f.stateLabel || '' },
    ...(f.from || f.to ? [{ label: 'From', value: dmy(f.from) }, { label: 'To', value: dmy(f.to) }] : [{ label: 'Year', value: f.year ? String(f.year) : '' }]),
  ];
  if (f.q) filters.push({ label: 'Search', value: f.q });
  const noRate = sum(d.unbilled, 'noRate');

  const data = {
    title: 'Billing Report',
    generatedBy,
    orientation: 'landscape',
    subtitle: `${period}, as at ${dmy(d.today)} | Amounts in ${cur}`,
    filters,
    summary: [
      { label: 'Invoiced', value: money.format(sum(live, 'total'), cur) },
      { label: 'Received', value: money.format(sum(live, 'paid'), cur) },
      { label: 'Outstanding', value: money.format(sum(owed, 'balance'), cur) },
      { label: 'Overdue', value: money.format(sum(owed.filter((i) => i.state === 'overdue'), 'balance'), cur), tone: 'bad' },
    ],
    invoices: {
      heading: 'Invoices',
      no: 1,
      columns: [
        { label: 'Number', key: 'no', kind: 'code', w: '13%' },
        { label: 'Client', key: 'client', kind: 'name', w: '23%' },
        { label: 'Issued', key: 'issued', kind: 'date', w: '10%' },
        { label: 'Due', key: 'due', kind: 'date', w: '10%' },
        { label: 'Status', key: 'status', w: '10%' },
        { label: 'Total', key: 'total', kind: 'money', w: '12%' },
        { label: 'Paid', key: 'paid', kind: 'money', w: '11%' },
        { label: 'Balance', key: 'bal', kind: 'money', w: '11%' },
      ],
      rows: d.invoices.map((i) => ({ no: i.number, client: i.client, issued: i.issueDate, due: i.dueDate, status: i.stateLabel, statusTone: TONE[i.state] || '', total: i.total, paid: i.paid, bal: i.balance, struck: i.state === 'void' })),
      totals: { no: 'Total (not Void)', total: sum(live, 'total'), paid: sum(live, 'paid'), bal: sum(live, 'balance') },
      empty: 'No invoice matches these filters.',
    },
    aging: {
      heading: 'Outstanding by Age',
      no: 2,
      note: `Days past the due date, as at ${dmy(d.today)}.`,
      columns: [
        { label: 'Client', key: 'client', kind: 'name', w: '28%' },
        { label: 'Not Yet Due', key: 'a', kind: 'money', w: '14%' },
        { label: '1 to 30 Days', key: 'b', kind: 'money', w: '14%' },
        { label: '31 to 60 Days', key: 'c', kind: 'money', w: '14%' },
        { label: 'Over 60 Days', key: 'dd', kind: 'money', w: '14%' },
        { label: 'Total', key: 't', kind: 'money', w: '16%' },
      ],
      rows: aging,
      totals: { client: 'Total', a: sum(aging, 'a'), b: sum(aging, 'b'), c: sum(aging, 'c'), dd: sum(aging, 'dd'), t: sum(aging, 't') },
      empty: 'Nothing is owed.',
    },
    unbilled: {
      heading: 'Billable Time Not Yet Invoiced',
      no: 3,
      note: `Billable entries on no invoice, whatever their date, priced at the rate in force on each entry's day. A draft's entries count as invoiced.${noRate ? ` ${noRate} ${noRate === 1 ? 'entry has' : 'entries have'} no rate and no value here.` : ''}`,
      columns: [
        { label: 'Client', key: 'client', kind: 'name', w: '28%' },
        { label: 'Project', key: 'project', w: '28%' },
        { label: 'Entries', key: 'n', kind: 'num', w: '10%' },
        { label: 'Time', key: 'm', kind: 'hours', w: '14%' },
        { label: 'Value', key: 'v', kind: 'money', w: '20%' },
      ],
      rows: d.unbilled.map((g) => ({ client: g.client, project: g.project, n: g.entries, m: g.minutes, v: g.value })),
      totals: { client: 'Total', n: sum(d.unbilled, 'entries'), m: sum(d.unbilled, 'minutes'), v: sum(d.unbilled, 'value') },
      empty: 'All billable time is on an invoice.',
    },
    note: 'Each line is rounded once to the minor unit, half up. A void invoice is listed, struck through, and left out of the totals.',
  };
  const buffer = await printouts.renderPdf('billing-report', data);
  return { buffer, fileName: `OIS_billing_report_${f.year || d.today}.pdf` };
}

module.exports = { printInvoice, printReport };
