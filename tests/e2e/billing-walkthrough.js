#!/usr/bin/env node
'use strict';

/*
 * Walkthrough of billing (WP11).
 *
 * Through the API, on a client, projects and time of its own: a Developer refused every billing route (403) and granted no
 * billing privilege; billing details and rates (checked, audited, a new rate ending the old one, the same day correcting it);
 * the rate order on four entries (a person on a project, the project, the client, the default) and by date; amounts exact to
 * the minor unit on awkward minutes (7 and 50 at an odd rate) and the tax rounded once; an entry on one invoice refused for
 * a second, also when two take it at once; an invoiced entry locked; removing an entry or a line, and deleting a draft,
 * releasing the time; Issue refused with no line, with an entry that has no rate (named) and when the total changed since it
 * was confirmed; two invoices issued at once getting consecutive numbers; an issued invoice refused every change and unmoved
 * by later rates, settings and details; payments (over the balance, in the future, two at once, removed with a reason);
 * issued, part paid, paid and overdue worked out; Void keeping the number and the lines, releasing the time, refused with
 * payments; E-mail Invoice (the address confirmed, the PDF attached, audited); the overdue job run twice on one day sending
 * once, and catching up after a missed day; the invoice and the billing report as PDFs; the settings; the audit rows.
 * On screen at 1440 px light, every action once, from Team Time's Draft an Invoice to a paid invoice, a void one, a rate and
 * the details. At 1440 dark and 390 light and dark: each page and its dialogs. The layout rules hold and no browser errors.
 *
 *   npm run migrate:fresh                       # a fresh demo database
 *   npm start                                   # the app on :3000
 *   NODE_PATH=$(npm root -g) node tests/e2e/billing-walkthrough.js
 *
 * BASE changes the address; SHOTS=<dir> saves screenshots; CHROME=<path> picks the browser. Its rows start "wt<n>" and stay:
 * an issued invoice is never deleted. It prints its time and fails over 5 minutes, or on any browser error.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const mysql = require('mysql2/promise');
const t = require('./helpers');

const { check, section, BASE, DESKTOP, PHONE } = t;
const ROOT = path.join(__dirname, '..', '..');
const MAIL_DIR = process.env.MAIL_DIR ? path.resolve(ROOT, process.env.MAIL_DIR) : path.join(ROOT, 'storage', 'mail');
const ADMIN = { username: 'admin', password: 'Admin123' };
const DEV = { username: 'dev1', password: 'Dev12345' };
const TAG = `wt${String(Date.now()).slice(-5)}`;
const INV = '/api/billing/invoices';

const connect = () => mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER,
  password: process.env.DB_PASSWORD, database: process.env.DB_NAME, dateStrings: true,
});
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dmy = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const money = (minor) => `NGN ${Math.floor(minor / 100).toLocaleString('en-GB')}.${String(minor % 100).padStart(2, '0')}`;
const code = (r) => r.body && r.body.error && r.body.error.code;

/** GET a PDF from the page: its headers checked, its pages and text read. */
let pdfjs = null;
async function readPdf(page, url, what) {
  const r = await page.evaluate(async (u) => {
    const res = await fetch(u, { credentials: 'same-origin' });
    const buf = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { status: res.status, type: res.headers.get('content-type') || '', nosniff: res.headers.get('x-content-type-options'), disposition: res.headers.get('content-disposition') || '', b64: btoa(bin) };
  }, url);
  const bytes = Buffer.from(r.b64, 'base64');
  const ok = r.status === 200 && r.type.startsWith('application/pdf') && r.nosniff === 'nosniff' && /^inline/.test(r.disposition) && bytes.subarray(0, 5).toString() === '%PDF-';
  check(ok, `${what} answers an inline PDF (nosniff)`, `${r.status} ${r.type}`);
  if (!ok) return { pages: 0, text: '' };
  if (!pdfjs) pdfjs = await import(path.join(path.dirname(require.resolve('pdfjs-dist/package.json')), 'legacy', 'build', 'pdf.mjs'));
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false }).promise;
  const texts = [];
  for (let n = 1; n <= doc.numPages; n += 1) texts.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' '));
  const pages = doc.numPages;
  await doc.destroy();
  return { pages, text: texts.join(' ') };
}

const mails = () => (fs.existsSync(MAIL_DIR) ? fs.readdirSync(MAIL_DIR).filter((f) => f.endsWith('.eml')) : []);
const readMail = (f) => fs.readFileSync(path.join(MAIL_DIR, f), 'utf8');
const cron = (day) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'cron', 'daily.js'), '--today', day], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });

// ---------------------------------------------------------------------------------------------------- the API
async function apiChecks(admin, dev, db) {
  const call = (method, url, body) => t.api(admin, method, url, body);
  const meta = (await call('GET', `${INV}/meta`)).body.data;
  const today = meta.today;
  const from = addDays(today, -20);
  const user = async (name) => (await db.query('SELECT id FROM users WHERE username = ?', [name]))[0][0].id;
  const dev1 = await user('dev1');
  const lead1 = await user('lead1');
  const dev2 = await user('dev2');
  const newClient = async (name) => (await db.query('INSERT INTO clients (name) VALUES (?)', [`${TAG} ${name}`]))[0].insertId;
  const newProject = async (clientId, name, prefix) => (await db.query(
    "INSERT INTO projects (name, client_id, status_id, task_prefix) SELECT ?, ?, id, ? FROM ref_project_status WHERE code = 'IN_PROGRESS'", [`${TAG} ${name}`, clientId, prefix]
  ))[0].insertId;
  const letters = (n) => String.fromCharCode(65 + (n % 26), 65 + (Math.floor(n / 26) % 26), 65 + (Math.floor(n / 676) % 26));
  const seed = Number(TAG.slice(2));
  const client = await newClient('Client');
  const one = await newProject(client, 'One', `X${letters(seed)}`);
  const two = await newProject(client, 'Two', `Y${letters(seed)}`);
  const entry = async (userId, projectId, ago, minutes, extra = {}) => (await db.query(
    'INSERT INTO time_entries (user_id, project_id, work_date, minutes, note, billable) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, projectId, addDays(today, -ago), minutes, `${TAG} ${extra.note || 'work'}`, extra.billable === false ? 0 : 1]
  ))[0].insertId;
  for (const u of [dev1, lead1]) await db.query("INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'member')", [one, u]);
  const draft = async (over = {}) => call('POST', INV, { clientId: client, projectId: null, from, to: today, ...over });
  const invoiceOf = async (id) => (await db.query('SELECT invoice_id FROM time_entries WHERE id = ?', [id]))[0][0].invoice_id;

  section('Money and the rate order, without a database');
  const unit = spawnSync(process.execPath, ['--test', path.join(ROOT, 'tests', 'unit', 'billing-money.test.js')], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  check(unit.status === 0, 'tests/unit/billing-money.test.js passes', unit.stdout.slice(-400));

  section('Administrators only');
  const [grants] = await db.query("SELECT 1 FROM role_privileges rp JOIN roles r ON r.id = rp.role_id JOIN privileges p ON p.id = rp.privilege_id WHERE r.full_access = 0 AND p.screen LIKE 'billing.%'");
  check(grants.length === 0, 'no other role is granted a billing privilege');
  const routes = [
    ['GET', `${INV}/meta`], ['GET', INV], ['GET', `${INV}/print`], ['POST', INV], ['GET', `${INV}/1`], ['DELETE', `${INV}/1`], ['GET', `${INV}/1/print`], ['GET', `${INV}/1/payments`],
    ['GET', `${INV}/1/history`], ['GET', `${INV}/1/time`], ['POST', `${INV}/1/time`], ['DELETE', `${INV}/1/time/1`], ['POST', `${INV}/1/lines`], ['GET', `${INV}/1/lines/l1/entries`], ['DELETE', `${INV}/1/lines/l1`],
    ['POST', `${INV}/1/issue`], ['POST', `${INV}/1/void`], ['POST', `${INV}/1/payments`], ['DELETE', `${INV}/1/payments/1`], ['POST', `${INV}/1/email`],
    ['GET', '/api/billing/rates'], ['GET', '/api/billing/rates/1'], ['GET', '/api/billing/rates/1/rates'], ['POST', '/api/billing/rates/1/rates'], ['PUT', '/api/billing/rates/1/details'],
  ];
  const answers = [];
  for (const [m, u] of routes) answers.push((await t.api(dev, m, u, m === 'GET' ? undefined : {})).status);
  check(answers.every((s) => s === 403), `a Developer is refused every billing route (${routes.length}, all 403)`, answers.join(' '));
  const devTeam = (await t.api(dev, 'GET', '/api/time/team')).body;
  check(devTeam.summary.unbilled === null, 'and is told nothing of time not yet invoiced');

  section('Billing details and rates');
  const noDetails = await draft();
  check(noDetails.status === 422 && noDetails.body.error.fields.clientId, 'a client with no billing details takes no invoice');
  const rates = `/api/billing/rates/${client}`;
  const badDetails = await call('PUT', `${rates}/details`, { billTo: ' ', email: 'a@b.example, c@d.example' });
  check(badDetails.status === 422 && badDetails.body.error.fields.billTo && badDetails.body.error.fields.email, 'an empty bill-to text and two addresses are refused');
  const details = await call('PUT', `${rates}/details`, { billTo: `${TAG} Client Ltd\n1 Test Road`, email: `${TAG}@client.example` });
  check(details.status === 200 && details.body.data.details.email === `${TAG}@client.example`, 'the bill-to text and e-mail are saved');
  const rate = (appliesTo, r, day) => call('POST', `${rates}/rates`, { appliesTo, rate: r, from: day });
  const badRates = [await rate('client', '12.345', from), await rate('client', '0', from), await rate('client', '1e3', from), await rate('p1', '10', from), await rate('client', '10', '2026-02-30')];
  check(badRates.every((r) => r.status === 422) && badRates[3].body.error.fields.appliesTo, 'three decimals, zero, 1e3, another client\'s project and an impossible date are refused');
  await rate('client', '100.00', addDays(from, -30));
  await rate(`p${one}`, '200.00', addDays(from, -30));
  await rate(`p${one}u${dev1}`, '333.33', addDays(from, -30));
  const table = (await call('GET', `${rates}/rates`)).body;
  check(table.meta.pageSize === 10 && table.data.length === 3 && table.data.every((r) => r.status === 'current') && table.data[2].person.id === dev1 && 'photoUrl' in table.data[2].person && 'logoUrl' in table.data[2].project,
    'the client\'s, the project\'s and the person\'s rates are listed, with the avatar\'s fields');

  section('The rate order, on four entries, and the amounts');
  const other = await newClient('Other');
  const third = await newProject(other, 'Third', `Z${letters(seed)}`);
  await call('PUT', `/api/billing/rates/${other}/details`, { billTo: `${TAG} Other Ltd`, email: `${TAG}o@client.example` });
  const e1 = await entry(dev1, one, 5, 7);
  const e2 = await entry(lead1, one, 5, 60);
  const e3 = await entry(dev1, two, 5, 60);
  const e4 = await entry(dev1, third, 5, 60);
  await entry(dev1, one, 5, 60, { billable: false, note: 'not billable' });
  const d1 = (await draft()).body.data;
  const free = (await call('GET', `${INV}/${d1.id}/time`)).body;
  check(free.meta.total === 3 && free.meta.pageSize === 10 && d1.lines.length === 0, 'Add Time offers the client\'s billable time of the period, 10 a page, and nothing not billable or another client\'s');
  const foreign = await call('POST', `${INV}/${d1.id}/time`, { entryIds: [e1, e4] });
  check(foreign.status === 409 && code(foreign) === 'ENTRY_NOT_AVAILABLE' && (await invoiceOf(e1)) === null, 'another client\'s entry is refused, and nothing of that request is attached');
  const d1b = (await call('POST', `${INV}/${d1.id}/time`, { entryIds: [e1, e2, e3] })).body.data;
  const price = (inv, project, who) => (inv.lines.find((l) => l.description.startsWith(`${TAG} ${project}: ${who}`)) || {});
  check(price(d1b, 'One', 'Demo Developer One').unitPrice === 33333 && price(d1b, 'One', 'Demo Lead').unitPrice === 20000 && price(d1b, 'Two', 'Demo Developer One').unitPrice === 10000,
    'the person\'s rate on the project, then the project\'s, then the client\'s');
  const dOther = (await draft({ clientId: other, takeTime: true })).body.data;
  check(dOther.taken.entries === 1 && dOther.lines[0].unitPrice === null && dOther.issue.noRate.includes(dmy(addDays(today, -5))), 'with none of them and no default the entry has no rate, and is named');
  const noRate = await call('POST', `${INV}/${dOther.id}/issue`, {});
  check(noRate.status === 409 && code(noRate) === 'NO_RATE' && noRate.body.error.message.includes('Demo Developer One') && noRate.body.error.message.includes(`${TAG} Third`), 'and stops Issue, by name');
  const setBilling = (values) => call('PUT', '/api/settings/billing', { values });
  const badSettings = await setBilling({ 'billing.currency': 'N1', 'billing.tax_rate': '7.555', 'billing.default_rate': '-5', 'billing.invoice_prefix': 'IN V' });
  check(badSettings.status === 422 && Object.keys(badSettings.body.error.fields).length === 4, 'the billing settings are checked: a currency, a percentage, an amount and a prefix');
  await setBilling({ 'billing.default_rate': '50.00' });
  const withDefault = (await call('GET', `${INV}/${dOther.id}`)).body.data;
  check(withDefault.lines[0].unitPrice === 5000 && withDefault.issue.noRate === null, 'the default rate prices it once the setting has one');
  await setBilling({ 'billing.default_rate': '' });
  const line7 = price(d1b, 'One', 'Demo Developer One');
  check(line7.minutes === 7 && line7.amount === 3889, '7 minutes at 333.33 is 38.89 (38.8885, rounded once)', String(line7.amount));
  const e50 = await entry(dev1, one, 4, 43);
  const d1c = (await call('POST', `${INV}/${d1.id}/time`, { entryIds: [e50] })).body.data;
  const line50 = price(d1c, 'One', 'Demo Developer One');
  check(line50.minutes === 50 && line50.amount === 27778 && line50.entryCount === 2, '50 minutes at 333.33 is 277.78 (277.775, half up): one line for the person, project and rate', String(line50.amount));
  const badLine = await call('POST', `${INV}/${d1.id}/lines`, { description: '', quantity: '1.5', unitPrice: '1.999' });
  check(badLine.status === 422 && ['description', 'quantity', 'unitPrice'].every((k) => badLine.body.error.fields[k]), 'a fixed line needs a description, a whole quantity and at most two decimals');
  const d1d = (await call('POST', `${INV}/${d1.id}/lines`, { description: `${TAG} Hosting`, quantity: '3', unitPrice: '1,000.05' })).body.data;
  const sub = 27778 + 20000 + 10000 + 300015;
  check(d1d.totals.subtotal === sub && d1d.totals.tax === 0 && d1d.totals.total === sub, 'the subtotal and total add up to the minor unit');
  await setBilling({ 'billing.tax_rate': '7.5' });
  const taxed = (await call('GET', `${INV}/${d1.id}`)).body.data;
  const tax = Math.floor((sub * 750 + 5000) / 10000);
  check(taxed.totals.tax === tax && taxed.totals.total === sub + tax && taxed.taxLabel === 'VAT (7.5%)', 'VAT at 7.5% is the subtotal\'s, rounded once', JSON.stringify(taxed.totals));

  section('An entry is on one invoice only');
  const d2 = (await draft()).body.data;
  const second = await call('POST', `${INV}/${d2.id}/time`, { entryIds: [e2] });
  check(second.status === 409 && code(second) === 'ENTRY_INVOICED', 'an entry on one invoice is refused for a second');
  const locked = await call('DELETE', `/api/time/entries/${e2}`);
  check(locked.status === 409 && code(locked) === 'ENTRY_INVOICED', 'and is locked: an administrator cannot delete it');
  const race = await entry(lead1, one, 3, 30);
  const raced = await Promise.all([call('POST', `${INV}/${d1.id}/time`, { entryIds: [race] }), call('POST', `${INV}/${d2.id}/time`, { entryIds: [race] })]);
  check(raced.filter((r) => r.status === 200).length === 1 && raced.filter((r) => r.status === 409).length === 1, 'two invoices taking the same entry at once: one gets it');
  const holder = raced[0].status === 200 ? d1.id : d2.id;
  const one1 = await call('DELETE', `${INV}/${holder}/time/${race}`);
  check(one1.status === 200 && (await invoiceOf(race)) === null, 'removing an entry releases it');
  await call('POST', `${INV}/${d2.id}/time`, { entryIds: [race] });
  const d2now = (await call('GET', `${INV}/${d2.id}`)).body.data;
  const lineList = (await call('GET', `${INV}/${d2.id}/lines/${d2now.lines[0].key}/entries`)).body;
  check(lineList.meta.total === 1 && lineList.data[0].id === race, 'a time line lists the entries behind it');
  await call('DELETE', `${INV}/${d2.id}/lines/${d2now.lines[0].key}`);
  check((await invoiceOf(race)) === null, 'removing a time line releases its entries');
  const goneLine = await call('DELETE', `${INV}/${d2.id}/lines/${d2now.lines[0].key}`);
  check(goneLine.status === 409 && code(goneLine) === 'LINE_CHANGED', 'and a line that is no longer there is refused');
  const empty = await call('POST', `${INV}/${d2.id}/issue`, {});
  check(empty.status === 409 && code(empty) === 'NO_LINES', 'a draft with no lines cannot be issued');
  await call('POST', `${INV}/${d2.id}/time`, { entryIds: [race] });
  const del = await call('DELETE', `${INV}/${d2.id}`);
  check(del.status === 200 && (await invoiceOf(race)) === null && (await call('GET', `${INV}/${d2.id}`)).status === 404, 'deleting a draft releases its time');

  section('Issue');
  const stale = await call('POST', `${INV}/${d1.id}/issue`, { expectedTotal: sub });
  check(stale.status === 409 && code(stale) === 'DRAFT_CHANGED', 'a total that changed since it was confirmed is not issued');
  await setBilling({ 'billing.tax_rate': '0' });
  const pair = [];
  for (const n of [1, 2]) {
    const d = (await draft()).body.data;
    await call('POST', `${INV}/${d.id}/lines`, { description: `${TAG} fixed ${n}`, quantity: 1, unitPrice: '500.00' });
    pair.push(d.id);
  }
  const issued = await Promise.all(pair.map((id) => call('POST', `${INV}/${id}/issue`, {})));
  const numbers = issued.map((r) => (r.body.data ? r.body.data.number : '')).sort();
  const seqs = numbers.map((n) => Number(n.split('-')[2]));
  check(issued.every((r) => r.status === 200) && new RegExp(`^INV-${today.slice(0, 4)}-\\d{4}$`).test(numbers[0]) && seqs[1] === seqs[0] + 1, 'two invoices issued at once get consecutive numbers', numbers.join(', '));
  await setBilling({ 'billing.tax_rate': '7.5' });
  const twice = await Promise.all([call('POST', `${INV}/${d1.id}/issue`, { expectedTotal: sub + tax }), call('POST', `${INV}/${d1.id}/issue`, { expectedTotal: sub + tax })]);
  check(twice.filter((r) => r.status === 200).length === 1 && twice.some((r) => code(r) === 'NOT_A_DRAFT'), 'one invoice issued twice at once is issued once');
  const inv = (await call('GET', `${INV}/${d1.id}`)).body.data;
  check(Number(inv.number.split('-')[2]) === seqs[1] + 1 && inv.issueDate === today && inv.dueDate === addDays(today, 30) && inv.currency === 'NGN' && inv.totals.total === sub + tax && inv.state === 'issued',
    'it has the next number, today\'s date, the due date 30 days on, the currency and the totals');

  section('An issued invoice never changes');
  const tries = [
    await call('POST', `${INV}/${d1.id}/time`, { entryIds: [race] }), await call('DELETE', `${INV}/${d1.id}/time/${e1}`), await call('POST', `${INV}/${d1.id}/lines`, { description: 'x', quantity: 1, unitPrice: '1' }),
    await call('DELETE', `${INV}/${d1.id}/lines/${inv.lines[0].key}`), await call('DELETE', `${INV}/${d1.id}`), await call('POST', `${INV}/${d1.id}/issue`, {}),
  ];
  check(tries.every((r) => r.status === 409 && code(r) === 'NOT_A_DRAFT'), 'every change is refused (409 NOT_A_DRAFT)', tries.map((r) => `${r.status} ${code(r)}`).join(' '));
  await setBilling({ 'billing.tax_rate': '0', 'billing.payment_details': 'Bank: Another Bank\nAccount Number: 1111111111' });
  const fixed = await rate(`p${one}u${dev1}`, '999.99', addDays(from, -30));
  await rate('client', '150.00', today);
  await call('PUT', `${rates}/details`, { billTo: `${TAG} Moved Ltd`, email: `${TAG}@client.example` });
  const after = (await call('GET', `${INV}/${d1.id}`)).body.data;
  check(fixed.body.data.corrected && JSON.stringify({ ...after, today: 0 }) === JSON.stringify({ ...inv, today: 0 }), 'a corrected rate, a new one, the VAT, the bank details and the bill-to text all changed: the invoice did not');
  const pdf = await readPdf(admin, `${INV}/${d1.id}/print`, 'the issued invoice');
  check(pdf.pages >= 2 && [inv.number, `${TAG} Client Ltd`, 'Example Bank Plc', '277.78', 'VAT (7.5%)', 'Appendix: Time Billed', '333.33', 'Generated by'].every((x) => pdf.text.includes(x)) && !pdf.text.includes('DRAFT') && !pdf.text.includes('999.99'),
    'its PDF holds the number, the frozen bill-to, bank details and VAT, and the appendix at the billed rate');
  await setBilling({ 'billing.payment_details': 'Bank: Example Bank Plc\nAccount Name: HICAD Systems Limited\nAccount Number: 0000000000' });
  const history2 = (await call('GET', `${rates}/rates`)).body.data.filter((r) => !r.project);
  check(history2.length === 2 && history2[0].status === 'current' && history2[1].status === 'ended' && history2[1].to === addDays(today, -1), 'a client\'s new rate ends the old one the day before');

  section('Payments, and paid, part paid and overdue');
  const [[method]] = await db.query("SELECT id FROM ref_payment_method WHERE code = 'TRANSFER'");
  const pay = (id, amount, over = {}) => call('POST', `${INV}/${id}/payments`, { date: today, amount, methodId: method.id, reference: `${TAG}-REF`, ...over });
  const p = pair[0]; // 500.00
  const over = await pay(p, '500.01');
  check(over.status === 422 && over.body.error.fields.amount.includes('NGN 500.00'), 'a payment over the balance is refused, with the balance');
  const later = await pay(p, '1.00', { date: addDays(today, 1) });
  const badMethod = await pay(p, '1.00', { methodId: 999999 });
  check(later.status === 422 && badMethod.status === 422, 'so are one in the future and an unknown method');
  const part = (await pay(p, '200.00')).body.data;
  check(part.state === 'part_paid' && part.totals.balance === 30000, 'part of it: Part Paid, the balance 300.00');
  const both = await Promise.all([pay(p, '300.00'), pay(p, '300.00')]);
  check(both.filter((r) => r.status === 201).length === 1 && both.filter((r) => r.status === 422).length === 1, 'two payments of the whole balance at once: one is refused');
  const paid = (await call('GET', `${INV}/${p}`)).body.data;
  check(paid.state === 'paid' && paid.totals.balance === 0, 'and the invoice is Paid');
  const pays = (await call('GET', `${INV}/${p}/payments`)).body;
  const noReason = await call('DELETE', `${INV}/${p}/payments/${pays.data[1].id}`, {});
  const removed = await call('DELETE', `${INV}/${p}/payments/${pays.data[1].id}`, { reason: `${TAG} wrong invoice` });
  check(pays.meta.total === 2 && noReason.status === 422 && removed.status === 200 && removed.body.data.state === 'part_paid', 'a wrong payment is removed only with a reason, and it is Part Paid again');
  await db.query('UPDATE invoices SET due_date = ? WHERE id = ?', [addDays(today, -1), p]);
  const late = (await call('GET', `${INV}/${p}`)).body.data;
  await db.query('UPDATE invoices SET due_date = ? WHERE id = ?', [today, p]);
  const onDay = (await call('GET', `${INV}/${p}`)).body.data;
  check(late.state === 'overdue' && onDay.state === 'part_paid', 'with a balance it is Overdue the day after its due date, not on it');
  const list = (await call('GET', INV)).body;
  const [[sums]] = await db.query(
    "SELECT CAST(SUM(i.total * 100) - COALESCE((SELECT SUM(y.amount * 100) FROM invoice_payments y JOIN invoices v ON v.id = y.invoice_id WHERE v.status = 'issued'), 0) AS SIGNED) AS owed FROM invoices i WHERE i.status = 'issued'"
  );
  check(list.summary.outstanding === Number(sums.owed) && list.meta.pageSize === 10, 'Outstanding is what the issued invoices still owe; the list is 10 a page');
  const states = {};
  for (const s of ['draft', 'issued', 'part_paid', 'paid', 'overdue', 'void']) states[s] = (await call('GET', `${INV}?status=${s}`)).body;
  check(Object.entries(states).every(([s, r]) => r.meta.total > 0 && r.data.every((x) => x.state === s)) && Object.values(states).reduce((a, r) => a + r.meta.total, 0) === list.meta.total,
    'the status filter gives each state, and together they are the whole list');
  const owedList = (await call('GET', `${INV}?filter=outstanding`)).body;
  const found = (await call('GET', `${INV}?q=${inv.number}`)).body;
  const ofClient = (await call('GET', `${INV}?clientId=${client}&year=${today.slice(0, 4)}`)).body;
  check(owedList.data.every((x) => x.balance > 0) && found.meta.total === 1 && ofClient.meta.total === 3, 'outstanding, a number and a client with a year narrow it');

  section('Void');
  const held = await call('POST', `${INV}/${p}/void`, { reason: 'x' });
  check(held.status === 409 && code(held) === 'HAS_PAYMENTS', 'an invoice with a payment is not voided until it is removed');
  const noWhy = await call('POST', `${INV}/${d1.id}/void`, { reason: ' ' });
  const voided = (await call('POST', `${INV}/${d1.id}/void`, { reason: `${TAG} billed twice` })).body.data;
  check(noWhy.status === 422 && voided.state === 'void' && voided.number === inv.number && JSON.stringify(voided.lines.map((l) => l.amount)) === JSON.stringify(inv.lines.map((l) => l.amount)) && voided.totals.total === inv.totals.total,
    'with a reason it is Void, and keeps its number, its lines and its total');
  check((await Promise.all([e1, e2, e3, e50].map(invoiceOf))).every((x) => x === null), 'its time is released');
  const onVoid = [await pay(d1.id, '1.00'), await call('POST', `${INV}/${d1.id}/void`, { reason: 'again' }), await call('POST', `${INV}/${d1.id}/email`, { to: `${TAG}@client.example` })];
  check(onVoid.every((r) => r.status === 409 && code(r) === 'INVOICE_VOID'), 'it takes no payment, is not voided twice and is not e-mailed');
  const again = (await draft({ takeTime: true })).body.data;
  const reissued = (await call('POST', `${INV}/${again.id}/issue`, {})).body.data;
  check(again.taken.entries === 5 && Number(reissued.number.split('-')[2]) === Number(inv.number.split('-')[2]) + 1, 'a new invoice takes the same time, and the next number: the void one\'s is never reused');
  const voidPdf = await readPdf(admin, `${INV}/${d1.id}/print`, 'the void invoice');
  check(voidPdf.text.includes('VOID') && voidPdf.text.includes(`${TAG} billed twice`), 'its PDF says VOID and why');

  section('E-mail Invoice');
  const before = new Set(mails());
  const wrongTo = await call('POST', `${INV}/${reissued.id}/email`, { to: 'someone@else.example' });
  const draftMail = await call('POST', `${INV}/${dOther.id}/email`, { to: `${TAG}o@client.example` });
  check(wrongTo.status === 409 && code(wrongTo) === 'ADDRESS_CHANGED' && code(draftMail) === 'NOT_ISSUED' && mails().length === before.size, 'an address other than the client\'s, and a draft, are refused and nothing is sent');
  const sent = await call('POST', `${INV}/${reissued.id}/email`, { to: `${TAG}@client.example` });
  const fresh = mails().filter((f) => !before.has(f));
  const eml = fresh.length ? readMail(fresh[0]) : '';
  check(sent.status === 200 && fresh.length === 1 && eml.includes(`To: ${TAG}@client.example`) && eml.includes(`Subject: Invoice ${reissued.number} from HICAD Systems Limited`) && eml.includes(`${reissued.number}.pdf`) && eml.includes('application/pdf'),
    'the PDF goes to the client\'s invoice e-mail');
  const story = (await call('GET', `${INV}/${reissued.id}/history`)).body;
  check(story.data.map((h) => h.event).join() === 'E-mailed,Issued,Created' && story.data[0].detail === `To ${TAG}@client.example` && story.data[0].by.fullName === 'Demo Administrator', 'the history says who e-mailed it, and to which address');
  const storyP = (await call('GET', `${INV}/${p}/history`)).body.data;
  check(storyP[0].event === 'Payment removed' && storyP[0].detail.includes(`${TAG} wrong invoice`) && storyP.filter((h) => h.event === 'Payment recorded').length === 2, 'and what was paid and removed, with the reason');

  section('The daily overdue note');
  // two days no other run used: the first has one invoice that became overdue, the second another, and a day is missed after it
  const d0 = addDays(today, 100);
  await db.query('UPDATE invoices SET due_date = ? WHERE id = ?', [addDays(d0, -1), pair[1]]);
  const b1 = new Set(mails());
  const run1 = cron(d0);
  const run2 = cron(d0);
  const overdueMails = mails().filter((f) => !b1.has(f)).map(readMail).filter((m) => /became overdue/.test(m));
  const [[admins]] = await db.query("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.full_access = 1 AND u.is_active = 1 AND u.email <> ''");
  check(/done\s+billing\.overdue: 1 overdue invoice/.test(run1.stdout) && /skipped\s+billing\.overdue/.test(run2.stdout) && overdueMails.length === Number(admins.n), 'run twice on one day it sends once, to the administrators', `${run1.stdout} ${run2.stdout}`);
  check(overdueMails.every((m) => /Subject: 1 invoice became overdue today/.test(m) && !m.includes('dev1@') && m.includes('NGN 500.00')), 'the note names the invoice and its balance');
  await db.query('UPDATE invoices SET due_date = ? WHERE id = ?', [addDays(d0, 1), pair[0]]);
  const run3 = cron(addDays(d0, 3));
  check(/done\s+billing\.overdue: 1 overdue invoice/.test(run3.stdout), 'after a missed day the next run still tells of that day\'s, and not again of the first', run3.stdout);
  for (const id of pair) await db.query('UPDATE invoices SET due_date = ? WHERE id = ?', [addDays(today, 30), id]);

  section('The billing report');
  const report = await readPdf(admin, `${INV}/print?clientId=${client}`, 'the billing report');
  check(report.pages >= 1 && [`${TAG} Client`, inv.number, reissued.number, 'Outstanding by Age', 'Billable Time Not Yet Invoiced', 'Total (not Void)'].every((x) => report.text.includes(x)) && !report.text.includes('Kano'), 'it holds the client\'s invoices, what is owed by age and the time not invoiced');
  const live = [reissued.totals.total, 50000, 50000].reduce((a, b) => a + b, 0);
  check(report.text.includes(money(live)), 'and the void one is left out of Invoiced', money(live));
  const draftPdf = await readPdf(admin, `${INV}/${dOther.id}/print`, 'a draft\'s preview');
  check(draftPdf.text.includes('DRAFT'), 'marked DRAFT');

  section('Audit rows');
  const [rows] = await db.query("SELECT action, table_name, record_id FROM audit_trail WHERE table_name IN ('invoices', 'invoice_lines', 'invoice_payments', 'billing_clients', 'billing_rates', 'settings')");
  const has = (action, tableName, id) => rows.some((r) => r.action === action && r.table_name === tableName && String(r.record_id).startsWith(String(id)));
  check(['INSERT', 'UPDATE', 'ISSUE', 'VOID'].every((a) => has(a, 'invoices', d1.id)) && has('DELETE', 'invoices', d2.id) && has('EMAIL', 'invoices', reissued.id), 'a draft made, its time, its issue, its void, a deletion and an e-mail');
  check(has('INSERT', 'invoice_lines', `${d1.id}/`) && has('INSERT', 'invoice_payments', `${p}/`) && has('DELETE', 'invoice_payments', `${p}/`), 'lines and payments');
  check(has('INSERT', 'billing_clients', client) && has('UPDATE', 'billing_clients', client) && rows.some((r) => r.table_name === 'billing_rates' && r.action === 'UPDATE') && has('UPDATE', 'settings', 'billing.tax_rate'), 'details, rates and settings');

  // for the screens: this month's time on the client's first project, enough for two pages of Add Time
  await call('DELETE', `${INV}/${dOther.id}`);
  for (let i = 0; i < 12; i += 1) await entry(i % 2 ? dev1 : lead1, one, 1 + (i % 6), 25 + i, { note: `screen ${i}` });
  void dev2;
  return { today, client, one };
}

// ---------------------------------------------------------------------------------------------------- the screens
async function layout(page, what, name) {
  const issues = await t.layoutIssues(page);
  check(await t.noSideScroll(page) && issues.length === 0, `${what} holds the layout rules at ${name}`, issues.join(' | '));
}
const dialogs = (page) => page.locator('#overlay-root [role="dialog"]');
const titled = (page, title) => dialogs(page).filter({ has: page.locator('h2', { hasText: title }) }).last();
async function closeAll(page) {
  for (let i = 0; i < 6 && await dialogs(page).count(); i += 1) { await page.keyboard.press('Escape'); await page.waitForTimeout(80); }
}
async function openInvoices(page, query = '') {
  await page.goto(`${BASE}/app.html#billing/invoices${query}`);
  await page.locator('[data-table-only] tbody tr[tabindex]').first().waitFor();
  await page.waitForFunction(() => !document.querySelector('[data-summary-strip]').textContent.includes('--'));
}
async function preview(page, title, what) {
  await page.waitForSelector('[data-pdf-stage][data-ready="1"]', { timeout: 60000 });
  const dlg = t.dialogOf(page);
  const shown = await dlg.locator('h2').textContent();
  check(title.test(shown) && (await dlg.locator('[data-pdf-page]').count() >= 1 || await dlg.locator('[data-pdf-viewer]').count() === 1), `${what} opens in the app's preview, with its pages`, shown);
  await t.footBtn(dlg, 'Close').click();
}

async function screensActions(browser, { client, one }) {
  section('On screen at 1440 px, light: every action once');
  const name = '1440 px, light';
  const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.useTheme(s.context, 'light');
  await t.signIn(s.page, ADMIN);
  const { page } = s;
  await openInvoices(page);
  check(await page.locator('[data-summary-strip] > div').count() === 3 && await page.locator('[data-table-only] thead th').count() === 8, 'Invoices: one summary strip of three figures, and the seven columns');
  check((await page.locator('[data-table-only] tbody tr', { hasText: 'Riverside' }).first().innerText()).match(/Riverside Microfinance/g).length === 1, 'a wide screen shows the client once, in its own column');
  await layout(page, 'Invoices', name);
  await t.shot(page, 'invoices-1440-light');
  await page.locator('[data-page-header]').getByRole('button', { name: 'Print' }).click();
  await preview(page, /^Billing Report/, 'Print');
  await openInvoices(page, '?filter=overdue');
  await page.locator('[data-filter-strip="overdue"]').waitFor();
  const pills = await page.locator('[data-table-only] tbody tr td:nth-child(5)').allInnerTexts();
  check(pills.length > 0 && pills.every((x) => x.trim() === 'Overdue') && await page.getByRole('link', { name: 'Clear Filter' }).isVisible(), 'the dashboard\'s overdue link shows the overdue ones, with its strip');

  // Team Time: Draft an Invoice
  await page.goto(`${BASE}/app.html#time/team`);
  await page.locator('[data-unbilled-note]').getByRole('button', { name: 'Draft an Invoice' }).click();
  const fromTeam = titled(page, 'New Invoice');
  await fromTeam.locator('input[name="from"]').waitFor();
  check(true, 'Team Time\'s note offers Draft an Invoice');
  await layout(page, 'Team Time\'s note and New Invoice', name);
  await closeAll(page);

  // New Invoice takes the time (the period cut short leaves some for Add Time)
  await openInvoices(page);
  await page.locator('[data-page-header]').getByRole('button', { name: 'New Invoice' }).click();
  const make = titled(page, 'New Invoice');
  await make.locator('input[name="from"]').waitFor();
  const pick = async (dlg, field, value) => {
    await page.waitForFunction((f) => { const x = [...document.querySelectorAll(`#overlay-root [name="${f}"]`)].pop(); return x && x.tagName !== 'SELECT'; }, field);
    await page.evaluate(([f, v]) => { const x = [...document.querySelectorAll(`#overlay-root [name="${f}"]`)].pop(); x.value = String(v); x.dispatchEvent(new Event('change', { bubbles: true })); }, [field, value]);
    void dlg;
  };
  await pick(make, 'clientId', client);
  await page.waitForTimeout(200);
  await pick(make, 'projectId', one);
  const wide = await t.api(page, 'GET', `${INV}/meta`);
  const today = wide.body.data.today;
  await make.locator('input[name="from"]').fill(dmy(addDays(today, -20)));
  await make.locator('input[name="to"]').fill(dmy(today));
  await t.shot(page, 'new-invoice-1440-light');
  await t.footBtn(make, 'Create Draft').click();
  const dlg = titled(page, 'Draft Invoice');
  await dlg.locator('[data-invoice-lines] [data-line]').first().waitFor();
  check(await dlg.locator('[data-invoice-lines] [data-line]').count() === 2, 'New Invoice makes a draft with the period\'s time: a line a person');
  await layout(page, 'the draft', name);
  await t.shot(page, 'draft-1440-light');

  // the entries behind a line; removing one releases it
  await dlg.locator('[data-line-entries]').first().click();
  const behind = titled(page, 'Time on This Line');
  await behind.locator('[data-entry]').first().waitFor();
  const n0 = await behind.locator('[data-entry]').count();
  await behind.getByRole('button', { name: 'Remove entry' }).first().click();
  await page.waitForFunction((n) => { const x = [...document.querySelectorAll('#overlay-root [role="dialog"]')].pop(); return x.querySelectorAll('[data-entry]').length === n - 1; }, n0);
  check(true, 'a time line opens its entries, and one can be removed');
  await layout(page, 'a line\'s entries', name);
  await t.footBtn(behind, 'Close').click();
  while (await dlg.locator('[data-line]').count()) {
    const n = await dlg.locator('[data-line]').count();
    await dlg.getByRole('button', { name: 'Remove line' }).first().click();
    await page.waitForFunction((k) => document.querySelectorAll('[data-invoice-lines] [data-line]').length === k - 1, n);
  }
  check(true, 'Remove line empties the draft, releasing the time');

  // Add Time: the ticks across pages
  await dlg.getByRole('button', { name: 'Add Time' }).click();
  const add = titled(page, 'Add Time');
  await add.locator('[data-person]').first().waitFor();
  check(await add.locator('[data-entry]').count() === 10 && /^12 of 12 entries ticked/.test(await add.locator('[data-chosen]').textContent()), 'Add Time: a header row a person, 10 entries a page, everything ticked');
  const amount0 = await add.locator('[data-person] .tabular-nums').first().textContent();
  await add.locator('[data-entry] input[type="checkbox"]').first().uncheck();
  check(await add.locator('[data-person] .tabular-nums').first().textContent() !== amount0 && /^11 of 12/.test(await add.locator('[data-chosen]').textContent()), 'unticking an entry changes the person\'s hours and amount');
  await layout(page, 'Add Time', name);
  await t.shot(page, 'add-time-1440-light');
  await add.getByRole('button', { name: 'Next Page' }).click();
  await page.waitForFunction(() => document.querySelectorAll('[data-add-time] [data-entry]').length === 2);
  check(/^11 of 12/.test(await add.locator('[data-chosen]').textContent()), 'the ticks hold on the next page');
  await t.footBtn(add, 'Add to Invoice').click();
  await add.waitFor({ state: 'detached' });
  await dlg.locator('[data-line]').first().waitFor();
  check(await dlg.locator('[data-line]').count() === 2, 'Add to Invoice makes a line a person, project and rate');

  // Add Fixed Line, with an error first
  await dlg.getByRole('button', { name: 'Add Fixed Line' }).click();
  const fixed = titled(page, 'Add Fixed Line');
  await fixed.locator('input[name="description"]').fill(`${TAG} Hosting`);
  await fixed.locator('input[name="unitPrice"]').fill('12.345');
  await t.footBtn(fixed, 'Add Line').click();
  await fixed.locator('[data-field-error]:not(.hidden)').first().waitFor();
  check(true, 'a price with three decimals shows its error under the field');
  await fixed.locator('input[name="unitPrice"]').fill('45,000.00');
  await t.footBtn(fixed, 'Add Line').click();
  await fixed.waitFor({ state: 'detached' });
  await dlg.locator('[data-line]', { hasText: `${TAG} Hosting` }).waitFor();
  await t.footBtn(dlg, 'Preview').click();
  await preview(page, /^Invoice \(DRAFT\)$/, 'the draft\'s Preview');

  // Issue
  const total = (await dlg.locator('[data-invoice-totals] tr').last().locator('.tabular-nums').textContent()).trim();
  await t.footBtn(dlg, 'Issue').click();
  const ask = titled(page, 'Issue Invoice');
  await ask.waitFor();
  const said = await ask.textContent();
  check(/INV-\d{4}-\d{4}/.test(said) && said.includes(total) && said.includes('never changes'), 'Issue confirms the number, the total and that it never changes');
  await t.shot(page, 'issue-1440-light');
  await t.footBtn(ask, 'Issue').click();
  const issued = titled(page, /^Invoice INV-/);
  await t.footBtn(issued, 'Record Payment').waitFor();
  const number = (await issued.locator('h2').textContent()).replace('Invoice ', '');
  check(await issued.getByRole('button', { name: 'Add Time' }).count() === 0 && await issued.getByRole('button', { name: 'Remove line' }).count() === 0, `it is issued as ${number}, and nothing on it can be changed`);

  // Record Payment, more than the balance and then part of it; remove it; pay it all
  const record = async (amount) => {
    await t.footBtn(issued, 'Record Payment').click();
    const d = titled(page, 'Record Payment');
    await d.locator('input[name="amount"]').waitFor();
    if (amount) await d.locator('input[name="amount"]').fill(amount);
    return d;
  };
  const pay = await record('999999999.00');
  await layout(page, 'Record Payment', name);
  await t.footBtn(pay, 'Record Payment').click();
  await pay.locator('[data-field-error]:not(.hidden)').first().waitFor();
  check((await pay.locator('[data-field-error]:not(.hidden)').first().textContent()).includes('no more than the balance'), 'more than the balance is refused under the amount');
  await pay.locator('input[name="amount"]').fill('1,000.50');
  await pay.locator('input[name="reference"]').fill(`${TAG}-1`);
  await t.footBtn(pay, 'Record Payment').click();
  await pay.waitFor({ state: 'detached' });
  await issued.locator('[data-invoice-head]', { hasText: 'Part Paid' }).waitFor();
  await issued.locator('[data-payment]').first().waitFor();
  check((await issued.locator('[data-payment]').first().textContent()).includes('NGN 1,000.50'), 'Record Payment: Part Paid, and the payment is listed');
  await issued.locator('[data-invoice-history] tr', { hasText: 'Payment recorded' }).first().waitFor();
  await layout(page, 'the issued invoice', name);
  await t.shot(page, 'invoice-1440-light');
  await issued.getByRole('button', { name: 'Remove payment' }).first().click();
  const rem = titled(page, 'Remove Payment');
  await rem.locator('textarea[name="reason"]').fill(`${TAG} typed twice`);
  await t.footBtn(rem, 'Remove Payment').click();
  await rem.waitFor({ state: 'detached' });
  await issued.locator('[data-invoice-payments]', { hasText: 'No payments yet.' }).waitFor();
  check(true, 'Remove Payment asks why, and removes it');
  const all = await record('');
  await t.footBtn(all, 'Record Payment').click();
  await all.waitFor({ state: 'detached' });
  await issued.locator('[data-invoice-head]', { hasText: 'Paid' }).waitFor();
  await page.waitForFunction(() => ![...document.querySelectorAll('#overlay-root [role="dialog"] button')].some((b) => b.textContent.trim() === 'Record Payment'));
  check(true, 'the whole balance, filled in: Paid, with no more payments offered');

  // E-mail Invoice and Print
  await t.footBtn(issued, 'E-mail Invoice').click();
  const mail = titled(page, 'E-mail Invoice');
  check((await mail.textContent()).includes(`${TAG}@client.example`), 'E-mail Invoice names the address');
  await t.footBtn(mail, `Send to ${TAG}@client.example`).click();
  await issued.locator('[data-invoice-history] tr', { hasText: `To ${TAG}@client.example` }).waitFor({ timeout: 60000 });
  check(true, 'it is sent, and the history says to whom');
  await t.footBtn(issued, 'Print').click();
  await preview(page, new RegExp(`^Invoice ${number}$`), 'the invoice\'s Print');
  await closeAll(page);

  // Void another, and Delete Draft
  await page.locator('[data-table-only] tbody tr', { hasText: 'Riverside' }).first().click();
  const river = titled(page, /^Invoice INV-/);
  await t.footBtn(river, 'Void').click();
  const why = titled(page, /^Void INV-/);
  await t.footBtn(why, 'Void Invoice').click();
  await why.locator('[data-field-error]:not(.hidden)').first().waitFor();
  await why.locator('textarea[name="reason"]').fill(`${TAG} wrong project`);
  await t.footBtn(why, 'Void Invoice').click();
  await river.locator('[data-void-note]').waitFor();
  check((await river.locator('[data-void-note]').textContent()).includes(`${TAG} wrong project`) && await t.footBtn(river, 'Record Payment').count() === 0, 'Void asks why; the invoice shows it and takes no payment');
  await layout(page, 'a void invoice', name);
  await closeAll(page);
  await page.locator('[data-table-only] tbody tr', { hasText: 'Draft' }).first().click();
  const old = titled(page, 'Draft Invoice');
  await t.footBtn(old, 'Delete Draft').click();
  await t.footBtn(titled(page, /^Delete Draft$/), 'Delete Draft').click();
  await old.waitFor({ state: 'detached' });
  check(true, 'Delete Draft removes a draft after a confirmation');

  // Rates and Billing Details
  await page.goto(`${BASE}/app.html#billing/rates`);
  const row = page.locator('[data-table-only] tbody tr', { hasText: 'HICAD Systems (Internal)' });
  await row.waitFor();
  check((await row.textContent()).match(/Not set/g).length === 2, 'Rates and Billing Details lists every client; one with nothing says Not set');
  await layout(page, 'Rates and Billing Details', name);
  await t.shot(page, 'rates-1440-light');
  await row.click();
  const c = titled(page, 'HICAD Systems (Internal)');
  await t.footBtn(c, 'Add Details').click();
  const det = titled(page, 'Billing Details');
  await det.locator('textarea[name="billTo"]').fill('HICAD Systems Limited\nInternal');
  await det.locator('input[name="email"]').fill('internal@hicad.example');
  await t.footBtn(det, 'Save').click();
  await det.waitFor({ state: 'detached' });
  await t.footBtn(c, 'Edit Details').waitFor();
  await t.footBtn(c, 'Add Rate').click();
  const r = titled(page, 'Add Rate');
  await r.locator('input[name="rate"]').fill('15,000.00');
  await layout(page, 'Add Rate', name);
  await t.footBtn(r, 'Add Rate').click();
  await r.waitFor({ state: 'detached' });
  await c.locator('[data-rate]', { hasText: 'NGN 15,000.00' }).waitFor();
  check(await c.locator('[data-rate]', { hasText: 'Current' }).count() === 1, 'Add Details and Add Rate: both show in the client\'s dialog');
  await closeAll(page);
  await page.locator('[data-table-only] tbody tr', { hasText: 'HICAD Systems (Internal)' }).filter({ hasText: 'NGN 15,000.00' }).waitFor();
  check(true, 'and the table under it');
  await page.goto(`${BASE}/app.html#admin/settings`);
  await page.locator('[data-setting="billing.payment_details"]').waitFor();
  check((await page.locator('[data-setting="billing.default_rate"] [data-value]').innerText()) === 'Not set' && (await page.locator('[data-setting="billing.tax_rate"] [data-value]').innerText()) === '0%', 'Settings shows the Billing group');
  await page.getByRole('button', { name: 'Edit Billing settings' }).click();
  await t.dialogOf(page).locator('textarea[name="billing.company_details"]').waitFor();
  await layout(page, 'the Billing settings', name);
  check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
  await s.context.close();

  const d = await t.open(browser, { viewport: DESKTOP, theme: 'light' });
  await t.signIn(d.page, DEV);
  await d.page.goto(`${BASE}/app.html#billing/invoices`);
  await d.page.getByText('You Do Not Have Access').first().waitFor({ timeout: 10000 }).catch(() => {});
  check(await d.page.locator('a[href="#billing/invoices"]').count() === 0 && await d.page.locator('[data-table-only]').count() === 0, 'a Developer has no Billing in the menu, and its page does not open');
  await d.page.goto(`${BASE}/app.html#time/team`);
  await d.page.locator('[data-team-dates]').waitFor();
  check(await d.page.getByRole('button', { name: 'Draft an Invoice' }).count() === 0, 'nor Draft an Invoice on Team Time');
  await d.context.close();
}

async function screensLook(browser) {
  section('Each page and its dialogs: 820 px, 1440 px dark, 390 px light and dark');
  for (const [viewport, theme] of [[{ width: 820, height: 1000 }, 'light'], [DESKTOP, 'dark'], [PHONE, 'light'], [PHONE, 'dark']]) {
    const name = `${viewport.width} px, ${theme}`;
    const s = await t.open(browser, { viewport, theme });
    await t.useTheme(s.context, theme);
    await t.signIn(s.page, ADMIN);
    const { page } = s;
    await openInvoices(page);
    await layout(page, 'Invoices', name);
    await t.shot(page, `invoices-${viewport.width}-${theme}`);
    if (s.phone) check(await page.locator('[data-table-only] thead th:visible').count() === 4, `a phone keeps the table: Invoice, Status, Total (${name})`);
    await page.locator('[data-table-only] tbody tr', { hasText: 'Part Paid' }).first().click();
    const inv = titled(page, /^Invoice INV-/);
    await inv.locator('[data-payment]').first().waitFor();
    await inv.locator('[data-invoice-history] tbody tr').first().waitFor();
    await layout(page, 'an invoice', name);
    await t.shot(page, `invoice-${viewport.width}-${theme}`);
    await inv.locator('[data-invoice-history]').scrollIntoViewIfNeeded();
    await layout(page, 'its payments and history', name);
    await t.shot(page, `invoice-foot-${viewport.width}-${theme}`);
    await closeAll(page);
    // a draft of Fleet Tracker's month, its Add Time, then gone
    const [flt] = (await t.api(page, 'GET', `${INV}/meta`)).body.data.clients.filter((x) => x.name === 'Lagoon Logistics Ltd');
    const today = (await t.api(page, 'GET', `${INV}/meta`)).body.data.today;
    const made = (await t.api(page, 'POST', INV, { clientId: flt.id, from: addDays(today, -30), to: today })).body.data;
    await page.goto(`${BASE}/app.html#dashboard`);
    await openInvoices(page, `?open=${made.id}`);
    const draft = titled(page, 'Draft Invoice');
    await draft.getByRole('button', { name: 'Add Time' }).click();
    const add = titled(page, 'Add Time');
    await add.locator('[data-person]').first().waitFor();
    await layout(page, 'Add Time', name);
    await t.shot(page, `add-time-${viewport.width}-${theme}`);
    await t.footBtn(add, 'Add to Invoice').click();
    await add.waitFor({ state: 'detached' });
    await draft.locator('[data-line]').first().waitFor();
    await layout(page, 'a draft', name);
    await t.shot(page, `draft-${viewport.width}-${theme}`);
    await t.api(page, 'DELETE', `${INV}/${made.id}`);
    await closeAll(page);
    await page.goto(`${BASE}/app.html#billing/rates`);
    const row = page.locator('[data-table-only] tbody tr', { hasText: 'Lagoon Logistics Ltd' });
    await row.waitFor();
    await layout(page, 'Rates and Billing Details', name);
    await t.shot(page, `rates-${viewport.width}-${theme}`);
    await row.click();
    await titled(page, 'Lagoon Logistics Ltd').locator('[data-rate]').first().waitFor();
    await layout(page, 'a client\'s rates', name);
    await t.shot(page, `client-rates-${viewport.width}-${theme}`);
    check(s.errors.length === 0, `no browser errors at ${name}`, s.errors.join(' | '));
    await s.context.close();
  }
}

async function main() {
  const started = Date.now();
  const db = await connect();
  const browser = await t.launch();
  const ctxs = [];
  try {
    const pages = {};
    for (const [key, who] of [['admin', ADMIN], ['dev', DEV]]) {
      const s = await t.open(browser, { viewport: DESKTOP, theme: 'light' }, [401, 403, 404, 409, 422]);
      check(await t.signIn(s.page, who) === 'app', `${who.username} signs in`);
      await s.page.goto(`${BASE}/app.html#dashboard`);
      pages[key] = s.page;
      ctxs.push(s);
    }
    const made = await apiChecks(pages.admin, pages.dev, db);
    await screensActions(browser, made);
    await screensLook(browser);
  } finally {
    for (const s of ctxs) await s.context.close().catch(() => {});
    await browser.close();
    await db.end();
  }
  t.finish(started);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
