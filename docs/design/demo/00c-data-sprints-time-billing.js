/*
 * D4's data: sprints with daily snapshots and carryovers, time entries and a running timer, rates, invoices and
 * payments. All invented. Money is whole minor units (kobo), never a float; time is whole minutes.
 */
STATIC.push({ slug: 'payment-methods', tab: 'Payment Methods', title: 'Payment Methods', item: 'Method', rows: [
  T('TRANSFER', 'Bank Transfer', 'brand', { system: true }), T('CHEQUE', 'Cheque', 'info'), T('CASH', 'Cash', 'muted'), T('POS', 'POS / Card', 'info'),
] });
STATIC.forEach((t) => t.rows.forEach((r, i) => { r.id = i + 1; r.sort = (i + 1) * 10; }));
CATALOGUE[0].screens.push(['sprints.backlog', 'Backlog and Sprints', ['view', 'add', 'edit', 'delete']], ['time.mine', 'My Time', ['view', 'add', 'edit', 'delete']], ['time.team', 'Team Time', ['view']]);
CATALOGUE.splice(3, 0, { module: 'Billing (administrators only)', screens: [['billing.invoices', 'Invoices', ['view', 'add', 'edit', 'delete', 'approve']], ['billing.rates', 'Rates and Billing Details', ['view', 'edit']]] });
['sprints.backlog:view', 'sprints.backlog:add', 'sprints.backlog:edit', 'time.mine:view', 'time.mine:add', 'time.mine:edit', 'time.mine:delete', 'time.team:view'].forEach((k) => DEV_GRANTS.add(k));
SETTINGS.push(
  { key: 'time', label: 'Time', items: [{ key: 'time.edit_days', label: 'Entries may be changed for', value: 31, unit: 'days', help: 'After this, only an administrator adds or changes an entry. An entry on an invoice never changes.' }] },
  { key: 'billing', label: 'Billing', items: [
    { key: 'billing.currency', label: 'Currency', value: 'NGN', unit: '', help: 'One currency for every invoice.' },
    { key: 'billing.tax_rate', label: 'VAT', value: '0', unit: '%', help: 'Applied to the subtotal, rounded once. 0 until the owner sets it.' },
    { key: 'billing.payment_days', label: 'Payment terms', value: 30, unit: 'days', help: 'The due date is the issue date plus this.' },
    { key: 'billing.invoice_prefix', label: 'Invoice prefix', value: 'INV', unit: '', help: 'Numbers read INV-2026-0001, one sequence a year, never reused.' },
    { key: 'billing.default_rate', label: 'Default hourly rate', value: '', unit: 'NGN', help: 'Used when no client, project or person rate applies. Empty: an entry with no rate stops Issue.' },
    { key: 'billing.bank_details', label: 'Bank details on invoices', value: 'Example Bank Plc, HICAD Systems Limited, 0000000000', unit: '', help: 'Printed under How to Pay. Bank, account name, account number.' },
  ] },
);

/* ---- money and time helpers: integers only ---- */
const CURRENCY = 'NGN';
const money = (minor) => `${CURRENCY} ${(minor < 0 ? '-' : '')}${Math.floor(Math.abs(minor) / 100).toLocaleString('en-GB')}.${pad(Math.abs(minor) % 100)}`;
const hm = (minutes) => `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;
const hours = (minutes) => `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
/** amount for minutes at an hourly rate (minor units): minutes × rate ÷ 60, rounded once, half up */
const amountFor = (minutes, rateMinor) => Math.floor((minutes * rateMinor + 30) / 60);

/* ---- sprints (project 1, Fleet Tracker) ---- */
const SPRINTS = [
  { id: 1, projectId: 1, name: 'Sprint 11', goal: 'Trip totals and the driver receipts', start: d(2026, 11, 16), end: d(2026, 11, 27), status: 'closed', closedAt: d(2026, 11, 27),
    committed: { tasks: 8, points: 26 }, done: { tasks: 6, points: 19 }, carried: [{ id: 'FLT-43', title: 'Drivers cannot upload receipts over 5 MB', points: 5, to: 'Sprint 12' }, { id: 'FLT-38', title: 'Receipt OCR spike', points: 2, to: 'Backlog' }],
    burn: [26, 26, 24, 21, 21, 18, 15, 12, 10, 7] },
  { id: 2, projectId: 1, name: 'Sprint 12', goal: 'The fuel report, map clustering and receipts', start: d(2026, 11, 30), end: d(2026, 12, 11), status: 'active',
    committed: { tasks: 7, points: 24 }, done: { tasks: 2, points: 10 }, burn: [24, 24, 22, 22, 19, 14, 14, 14] },
  { id: 3, projectId: 1, name: 'Sprint 13', goal: 'Nightly summaries and the Node upgrade', start: d(2026, 12, 14), end: d(2026, 12, 25), status: 'planned' },
];
const SPRINT_OF = { 'FLT-41': 2, 'FLT-42': 2, 'FLT-43': 2, 'FLT-46': 2, 'FLT-45': 3, 'FLT-44': null };
const POINTS = { 'FLT-41': 8, 'FLT-42': 3, 'FLT-43': 5, 'FLT-44': 3, 'FLT-45': 2, 'FLT-46': 5, 'WHP-12': 5, 'WHP-13': 2, 'CLB-7': 5, 'CLB-8': 3, 'OIS-3': 8, 'OIS-4': 3 };
TASKS.forEach((t) => { t.points = POINTS[t.id] ?? null; t.sprintId = SPRINT_OF[t.id] ?? null; });
TASKS.push(
  TK(50, 1, 'Map clustering for 140 trucks', 'FEATURE', 'DONE', 'HIGH', 4, 3, d(2026, 12, 5), { points: 5, sprintId: 2 }),
  TK(51, 1, 'Driver app: show the receipt upload progress', 'FEATURE', 'TODO', 'NORMAL', 5, 3, d(2026, 12, 11), { points: 3, sprintId: 2 }),
  TK(52, 1, 'Export trips as CSV', 'FEATURE', 'BACKLOG', 'LOW', null, 1, null, { points: 2, sprintId: null }),
  TK(53, 1, 'Speed alerts for drivers', 'FEATURE', 'BACKLOG', 'NORMAL', null, 1, null, { points: null, sprintId: null }),
);
const sprintById = (id) => SPRINTS.find((s) => s.id === Number(id));

/* ---- time: entries (whole minutes) and the running timer ---- */
const E = (who, project, task, day, minutes, note, billable = true, invoiceId = null) => ({ who, project, task, date: d(2026, 12, day), minutes, note, billable, invoiceId });
const TIME = [
  E(3, 1, 'FLT-41', 7, 210, 'Fuel query and index'), E(3, 1, 'FLT-42', 7, 90, 'Review'), E(3, 10, 'OIS-3', 7, 120, 'Design review', false),
  E(3, 1, 'FLT-41', 8, 300, 'Report page'), E(3, 2, 'WHP-13', 8, 150, 'Client QA call'),
  E(3, 1, 'FLT-41', 9, 240, 'Filters and totals'), E(3, 1, null, 9, 60, 'Sprint planning', false),
  E(3, 2, 'WHP-13', 10, 105, 'QA fixes'),
  E(1, 10, 'OIS-3', 7, 120, 'Design review', false), E(1, 1, null, 8, 45, 'Client call: fuel report'), E(1, 2, null, 9, 60, 'Client QA call'), E(1, 10, null, 10, 90, 'Release planning', false),
  E(4, 1, 'FLT-42', 8, 180, 'Clustering'), E(4, 1, 'FLT-50', 8, 240, 'Clustering'), E(4, 2, 'WHP-12', 9, 270, 'Pick list'), E(4, 1, 'FLT-45', 10, 90, 'Upgrade test'),
  E(5, 1, 'FLT-43', 9, 200, 'Resize on the phone'), E(5, 3, 'CLB-7', 9, 240, 'SMS reminders'), E(5, 3, 'CLB-7', 10, 180, 'Termii'),
  E(3, 1, 'FLT-46', 1, 240, 'Trip totals fix', true, 2), E(4, 1, 'FLT-46', 2, 180, 'Tests', true, 2), E(5, 1, null, 2, 120, 'Deploy', true, 2),
];
const TIMER = { userId: 3, projectId: 1, task: 'FLT-41', startedAt: new Date(2026, 11, 10, 9, 14), note: 'Excel export' };

/* ---- billing: details, rates (minor units an hour), invoices, payments ---- */
const BILL_TO = {
  1: { text: 'Lagoon Logistics Ltd\nAttn: Accounts Payable\n14 Wharf Road, Apapa, Lagos', email: 'accounts@lagoon.example' },
  2: { text: 'Kano State Health Board\nDirectorate of Planning\nPMB 3012, Kano', email: 'planning@khb.example' },
  3: { text: 'Riverside Microfinance Bank\n2 Marina, Lagos Island', email: 'ap@riverside.example' },
  4: { text: 'Greenfield Schools\nThe Bursar, 7 College Road, Ibadan', email: 'bursar@greenfield.example' },
};
const RATES = [
  { level: 'Client', clientId: 1, rate: 2500000, from: d(2026, 1, 1) },
  { level: 'Client', clientId: 1, rate: 2200000, from: d(2025, 1, 1), ended: d(2025, 12, 31) },
  { level: 'Project', projectId: 1, rate: 2800000, from: d(2026, 6, 1) },
  { level: 'Person', projectId: 1, userId: 3, rate: 3200000, from: d(2026, 6, 1) },
  { level: 'Client', clientId: 2, rate: 2000000, from: d(2026, 1, 1) },
  { level: 'Client', clientId: 3, rate: 3000000, from: d(2026, 1, 1) },
];
const rateFor = (who, projectId) => { const p = projectById(projectId); const r = RATES.find((x) => x.level === 'Person' && x.projectId === projectId && x.userId === who && !x.ended) || RATES.find((x) => x.level === 'Project' && x.projectId === projectId && !x.ended) || RATES.find((x) => x.level === 'Client' && x.clientId === p.clientId && !x.ended); return r ? r.rate : null; };
/** an entry of an invoice's history: who did it and when (the invoice's own record, newest last in the data) */
const HX = (who, day, hh, mm, event, detail = '', month = 12, year = 2026) => ({ who, at: new Date(year, month - 1, day, hh, mm), event, detail });
const INVOICES = [
  { id: 1, number: null, clientId: 1, projectId: 1, period: [d(2026, 12, 1), d(2026, 12, 31)], status: 'draft', lines: [
    { kind: 'time', desc: 'Fleet Tracker: Ifeoma Nwachukwu, 12h 30m', who: 3, minutes: 750, rate: 3200000 },
    { kind: 'time', desc: 'Fleet Tracker: Musa Abdullahi, 7h 00m', who: 4, minutes: 420, rate: 2800000 },
    { kind: 'fixed', desc: 'Hosting, December 2026 (vps-lagos-01)', qty: 1, unit: 4500000 },
  ], history: [HX(1, 8, 10, 20, 'Created', 'A draft for 01/12/2026 to 31/12/2026')] },
  { id: 2, number: 'INV-2026-0014', clientId: 1, projectId: 1, period: [d(2026, 11, 1), d(2026, 11, 30)], status: 'issued', issued: d(2026, 11, 30), due: d(2026, 12, 30), lines: [
    { kind: 'time', desc: 'Fleet Tracker: Ifeoma Nwachukwu, 4h 00m', who: 3, minutes: 240, rate: 3200000 },
    { kind: 'time', desc: 'Fleet Tracker: Musa Abdullahi, 3h 00m', who: 4, minutes: 180, rate: 2800000 },
    { kind: 'time', desc: 'Fleet Tracker: Kemi Adeyemi, 2h 00m', who: 5, minutes: 120, rate: 2800000 },
    { kind: 'fixed', desc: 'Retainer, November 2026', qty: 1, unit: 150000000 },
  ], payments: [{ date: d(2026, 12, 5), amount: 100000000, method: 'Bank Transfer', ref: 'LAG-TRF-88213' }], history: [
    HX(1, 28, 14, 5, 'Created', 'A draft for 01/11/2026 to 30/11/2026', 11), HX(1, 30, 9, 12, 'Issued', 'As INV-2026-0014, due 30/12/2026', 11), HX(1, 30, 9, 14, 'E-mailed', 'To accounts@lagoon.example', 11),
    HX(2, 5, 11, 40, 'Payment recorded', 'NGN 1,000,000.00 by Bank Transfer, LAG-TRF-88213')] },
  { id: 3, number: 'INV-2026-0012', clientId: 2, projectId: 3, period: [d(2026, 10, 1), d(2026, 10, 31)], status: 'issued', issued: d(2026, 10, 31), due: d(2026, 11, 30), lines: [{ kind: 'fixed', desc: 'Clinic Bookings: milestone 2 of 4 (design approved)', qty: 1, unit: 450000000 }], payments: [], history: [
    HX(1, 29, 16, 30, 'Created', 'A draft for 01/10/2026 to 31/10/2026', 10), HX(1, 31, 9, 0, 'Issued', 'As INV-2026-0012, due 30/11/2026', 10), HX(1, 31, 9, 2, 'E-mailed', 'To planning@khb.example', 10)] },
  { id: 4, number: 'INV-2026-0011', clientId: 4, projectId: 7, period: [d(2026, 9, 1), d(2026, 9, 30)], status: 'issued', issued: d(2026, 9, 30), due: d(2026, 10, 30), lines: [{ kind: 'fixed', desc: 'Greenfield Results: support, Q3 2026', qty: 3, unit: 35000000 }], payments: [{ date: d(2026, 10, 21), amount: 105000000, method: 'Cheque', ref: 'CHQ 004512' }], history: [
    HX(1, 28, 15, 10, 'Created', 'A draft for 01/09/2026 to 30/09/2026', 9), HX(1, 30, 10, 5, 'Issued', 'As INV-2026-0011, due 30/10/2026', 9), HX(1, 30, 10, 7, 'E-mailed', 'To bursar@greenfield.example', 9),
    HX(2, 21, 14, 22, 'Payment recorded', 'NGN 1,050,000.00 by Cheque, CHQ 004512', 10)] },
  { id: 5, number: 'INV-2026-0013', clientId: 3, projectId: 6, period: [d(2026, 11, 1), d(2026, 11, 30)], status: 'void', issued: d(2026, 11, 3), due: d(2026, 12, 3), voidReason: 'Billed the wrong project; reissued as INV-2026-0015.', lines: [{ kind: 'fixed', desc: 'Mobile Banking API: discovery', qty: 1, unit: 80000000 }], payments: [], history: [
    HX(1, 2, 11, 45, 'Created', 'A draft for 01/11/2026 to 30/11/2026', 11), HX(1, 3, 9, 30, 'Issued', 'As INV-2026-0013, due 03/12/2026', 11), HX(1, 3, 9, 32, 'E-mailed', 'To ap@riverside.example', 11),
    HX(1, 4, 8, 55, 'Voided', 'Billed the wrong project; reissued as INV-2026-0015.')] },
  { id: 6, number: 'INV-2026-0015', clientId: 3, projectId: 5, period: [d(2026, 11, 1), d(2026, 11, 30)], status: 'issued', issued: d(2026, 12, 4), due: d(2027, 1, 3), lines: [{ kind: 'fixed', desc: 'Loan Origination: discovery', qty: 1, unit: 80000000 }], payments: [], history: [
    HX(1, 3, 17, 10, 'Created', 'A draft for 01/11/2026 to 30/11/2026'), HX(1, 4, 9, 20, 'Issued', 'As INV-2026-0015, due 03/01/2027'), HX(2, 4, 9, 25, 'E-mailed', 'To ap@riverside.example')] },
];
const invoiceById = (id) => INVOICES.find((x) => x.id === Number(id));
const lineAmount = (l) => (l.kind === 'time' ? amountFor(l.minutes, l.rate) : l.qty * l.unit);
const TAX_RATE_BP = 0; // basis points (0 until the owner sets VAT); 750 would be 7.5%
function totals(inv) {
  const subtotal = inv.lines.reduce((a, l) => a + lineAmount(l), 0);
  const tax = Math.floor((subtotal * TAX_RATE_BP + 5000) / 10000);
  const total = subtotal + tax;
  const paid = (inv.payments || []).reduce((a, p) => a + p.amount, 0);
  return { subtotal, tax, total, paid, balance: total - paid };
}
/** draft, issued, part paid, paid, overdue, void: worked out, never stored */
function invoiceState(inv) {
  if (inv.status === 'draft') return ['Draft', 'muted'];
  if (inv.status === 'void') return ['Void', 'error'];
  const t = totals(inv);
  if (t.balance <= 0) return ['Paid', 'success'];
  if (inv.due < TODAY) return ['Overdue', 'error'];
  if (t.paid > 0) return ['Part Paid', 'warning'];
  return ['Issued', 'info'];
}
