/*
 * Billing (D4), administrators only: Invoices (a summary strip and a table; a row opens the invoice's dialog with
 * its facts, lines, payments and history), the invoice as a draft (Add Time as one table grouped by person, fixed
 * lines, Preview, Issue) and once issued (Record Payment, E-mail Invoice with its address confirmation, Void with a
 * reason), and Rates and Billing Details (a table of every client; a row opens its details and every rate with its
 * history). No cards: lists are tables (the kit's table-only listView) and details are label and value rows.
 * Money is right-aligned, with the currency code, two decimals and thousands separators; it is integers underneath.
 */
const M = (minor, cls = '') => `<span class="whitespace-nowrap tabular-nums ${cls}">${money(minor)}</span>`;
const notAllowedBilling = (title) => pageHeader(title) + card(emptyState('lock', 'You Do Not Have Access to This Page', 'Billing is the Administrator\'s alone.'), { padded: false });

const NA = '<span class="text-muted-foreground">N/A</span>';
function viewInvoices() {
  if (!can('billing.invoices')) return notAllowedBilling('Invoices');
  const filters = [
    { name: 'client', label: 'Client', options: CLIENTS.map((c) => ({ value: c.id, label: c.name })), placeholder: 'All Clients' },
    { name: 'status', label: 'Status', options: ['Draft', 'Issued', 'Part Paid', 'Paid', 'Overdue', 'Void'], placeholder: 'All Statuses' },
    { name: 'year', label: 'Year', options: ['2026', '2025'], placeholder: 'All Years' },
  ];
  window.currentFilters = filters;
  const live = INVOICES.filter((x) => x.status === 'issued');
  const out = live.reduce((a, x) => a + totals(x).balance, 0);
  const overdue = live.filter((x) => invoiceState(x)[0] === 'Overdue').reduce((a, x) => a + totals(x).balance, 0);
  const paidMonth = INVOICES.flatMap((x) => x.payments || []).filter((p) => p.date.getMonth() === 11).reduce((a, p) => a + p.amount, 0);
  const fig = (v) => (state.data === 'loading' ? '--' : M(v));
  return pageHeader('Invoices', 'Drafted from logged time and fixed lines; an issued invoice never changes', `${printBtn('Billing Report: December 2026')}${exportBtn('Invoices')}${button('Export Payments', { icon: 'file-spreadsheet', act: 'export', data: { what: 'Payments' } })}${button('New Invoice', { icon: 'plus', variant: 'primary', act: 'invoice-new' })}`)
    + summaryStrip([{ label: 'Outstanding', value: fig(out) }, { label: 'Overdue', value: fig(overdue), tone: 'text-error' }, { label: 'Paid This Month', value: fig(paidMonth), tone: 'text-success' }])
    + toolbar({ search: 'Search by number or client', filters, count: `${INVOICES.length} invoices` })
    + listView({
      act: 'open-invoice', rows: INVOICES,
      columns: [
        { label: 'Invoice', w: 'w-[15%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[23%] phone:w-[34%]', render: (x) => `<b class="font-mono font-semibold phone:text-xs">${esc(x.number || 'Draft')}</b><span class="block truncate text-xs text-muted-foreground min-[1101px]:hidden">${esc(clientById(x.clientId).name)}</span>` },
        { label: 'Client', w: 'w-[21%]', phone: false, narrow: false, render: (x) => esc(clientById(x.clientId).name) },
        { label: 'Issued', w: 'w-[10.5%]', phone: false, narrow: false, render: (x) => (x.issued ? fmt(x.issued) : NA) },
        { label: 'Due', w: 'w-[10.5%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[14%]', phone: false, render: (x) => (x.due ? `<span class="${invoiceState(x)[0] === 'Overdue' ? 'font-semibold text-error' : ''}">${fmt(x.due)}</span>` : NA) },
        { label: 'Status', w: 'w-[11%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[14%] phone:w-[24%]', render: (x) => { const [l, t] = invoiceState(x); return pill(l, t); } },
        { label: 'Total', w: 'w-[16%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[24%] phone:w-[37%]', right: true, render: (x) => M(totals(x).total, `phone:text-xs ${x.status === 'void' ? 'text-muted-foreground line-through' : 'font-semibold'}`) },
        { label: 'Balance', w: 'w-[16%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[25%]', right: true, phone: false, render: (x) => (x.status === 'draft' || x.status === 'void' ? NA : M(totals(x).balance, totals(x).balance > 0 && invoiceState(x)[0] === 'Overdue' ? 'font-semibold text-error' : '')) },
      ],
      empty: emptyState('receipt', 'No Invoices Yet', 'Draft one from a client\'s logged time.', button('New Invoice', { icon: 'plus', variant: 'primary', act: 'invoice-new' })),
    });
}

function linesTable(inv, editable) {
  const t = totals(inv);
  return `<div class="overflow-hidden rounded-card border border-border/70"><table class="w-full table-fixed text-sm">
    <thead><tr><th class="${TH} phone:px-2.5">Description</th><th class="${TH} w-24 text-right phone:hidden">Quantity</th><th class="${TH} w-44 text-right phone:hidden">Rate or Price</th><th class="${TH} w-44 text-right phone:w-36 phone:px-2.5">Amount</th>${editable ? `<th class="${TH} w-12 phone:w-11 phone:px-0"><span class="sr-only">Remove</span></th>` : ''}</tr></thead>
    <tbody>${inv.lines.map((l) => `<tr class="border-t border-border/70"><td class="px-4 py-2.5 phone:px-2.5"><span class="block">${esc(l.desc)}</span>${l.kind === 'time' ? `<span class="text-xs text-muted-foreground">Time · ${hm(l.minutes)}</span>` : '<span class="text-xs text-muted-foreground">Fixed</span>'}<span class="block text-xs text-muted-foreground desk:hidden">${l.kind === 'time' ? `${hours(l.minutes)} h × ${money(l.rate)}/h` : `${l.qty} × ${money(l.unit)}`}</span></td>
      <td class="px-4 py-2.5 text-right font-mono phone:hidden">${l.kind === 'time' ? `${hours(l.minutes)} h` : l.qty}</td><td class="px-4 py-2.5 text-right phone:hidden">${M(l.kind === 'time' ? l.rate : l.unit)}${l.kind === 'time' ? '<span class="text-xs text-muted-foreground">/h</span>' : ''}</td><td class="px-4 py-2.5 text-right phone:px-2.5">${M(lineAmount(l), 'font-semibold')}</td>${editable ? `<td class="px-1 text-center phone:px-0">${button('', { icon: 'x', variant: 'ghost', aria: 'Remove line', act: 'line-remove' })}</td>` : ''}</tr>`).join('')}</tbody>
    <tfoot class="bg-subtle/70 text-sm">${[['Subtotal', t.subtotal, ''], [`VAT (${TAX_RATE_BP / 100}%)`, t.tax, ''], ['Total', t.total, 'text-base font-bold phone:text-sm']].map(([l, v, c]) => `<tr><td class="px-4 py-1.5 text-right text-muted-foreground phone:hidden" colspan="3">${l}</td><td class="px-4 py-1.5 text-muted-foreground desk:hidden phone:px-2.5">${l}</td><td class="px-4 py-1.5 text-right phone:px-2.5 ${c}">${M(v)}</td>${editable ? '<td></td>' : ''}</tr>`).join('')}</tfoot>
  </table></div>`;
}
/** the invoice's payments as a table: date, method, reference, amount (a phone folds method and reference under the date) */
function paymentsTable(inv) {
  const list = inv.payments || [];
  if (!list.length) return '<p class="text-sm text-muted-foreground">No payments yet.</p>';
  const canRemove = inv.status === 'issued';
  return `<div class="overflow-hidden rounded-card border border-border/70"><table class="w-full table-fixed text-sm">
    <thead><tr><th class="${TH} w-32 phone:w-auto phone:px-2.5">Date</th><th class="${TH} w-40 phone:hidden">Method</th><th class="${TH} phone:hidden">Reference</th><th class="${TH} w-48 text-right phone:w-36 phone:px-2.5">Amount</th>${canRemove ? `<th class="${TH} w-12 phone:w-11 phone:px-0"><span class="sr-only">Remove</span></th>` : ''}</tr></thead>
    <tbody>${list.map((p) => `<tr class="border-t border-border/70"><td class="px-4 py-2.5 phone:px-2.5">${fmt(p.date)}<span class="block text-xs text-muted-foreground desk:hidden">${esc(p.method)} · <span class="font-mono">${esc(p.ref)}</span></span></td><td class="px-4 py-2.5 phone:hidden">${esc(p.method)}</td><td class="px-4 py-2.5 font-mono text-xs phone:hidden">${esc(p.ref)}</td><td class="px-4 py-2.5 text-right phone:px-2.5">${M(p.amount, 'font-semibold')}</td>${canRemove ? `<td class="px-1 text-center phone:px-0">${button('', { icon: 'trash-2', variant: 'ghost', aria: 'Remove payment', act: 'payment-remove' })}</td>` : ''}</tr>`).join('')}</tbody>
  </table></div>`;
}
/** what happened to the invoice, newest first: created, issued, e-mailed (to whom), payments, voided; who and when */
function historyTable(inv) {
  const list = [...(inv.history || [])].sort((a, b) => b.at - a.at);
  return `<div class="overflow-hidden rounded-card border border-border/70"><table class="w-full table-fixed text-sm">
    <thead><tr><th class="${TH} phone:px-2.5">Event</th><th class="${TH} w-44 phone:hidden">By</th><th class="${TH} w-44 phone:w-28 phone:px-2.5">When</th></tr></thead>
    <tbody>${list.map((h) => `<tr class="border-t border-border/70 align-top"><td class="px-4 py-2.5 phone:px-2.5"><b class="font-semibold">${esc(h.event)}</b>${h.detail ? `<span class="block break-words text-xs text-muted-foreground">${esc(h.detail)}</span>` : ''}<span class="block text-xs text-muted-foreground desk:hidden">By ${esc(userName(h.who))}</span></td><td class="px-4 py-2.5 phone:hidden">${esc(userName(h.who))}</td><td class="px-4 py-2.5 phone:px-2.5"><span class="whitespace-nowrap">${fmt(h.at)}</span> <span class="whitespace-nowrap text-muted-foreground phone:block phone:text-xs">${pad(h.at.getHours())}:${pad(h.at.getMinutes())}</span></td></tr>`).join('')}</tbody>
  </table></div>`;
}
function openInvoice(id) {
  const inv = invoiceById(id);
  const c = clientById(inv.clientId);
  const [label, tone] = invoiceState(inv);
  const t = totals(inv);
  const bt = BILL_TO[c.id];
  const notSet = '<span class="font-normal text-muted-foreground">Not set</span>';
  const head = `<div class="mb-3 flex flex-wrap items-center gap-2"><b class="font-mono text-lg">${esc(inv.number || 'Draft (no number yet)')}</b>${pill(label, tone)}</div>
    <div class="mb-5 grid grid-cols-2 gap-x-8 phone:mb-4 phone:grid-cols-1">
      ${facts([['Client', c.name], ['Project', inv.projectId ? projectById(inv.projectId).name : 'Several projects'], ['Period', `${fmt(inv.period[0])} to ${fmt(inv.period[1])}`], ['Issued', inv.issued ? fmt(inv.issued) : null], ['Due', inv.due ? fmt(inv.due) : null]])}
      <div class="phone:border-t phone:border-border/70">${facts([
        ['Total', M(t.total, inv.status === 'void' ? 'text-muted-foreground line-through' : 'font-semibold'), true],
        ['Paid', M(t.paid), true],
        ['Balance', inv.status === 'void' ? null : M(Math.max(0, t.balance), t.balance > 0 && label === 'Overdue' ? 'font-semibold text-error' : 'font-semibold'), inv.status !== 'void'],
        ['Bill To', bt ? `<span class="whitespace-pre-line font-normal">${esc(bt.text)}</span>` : notSet, true],
        ['Invoice E-mail', bt ? esc(bt.email) : notSet, true],
      ])}</div>
    </div>`;
  let body = head;
  let foot;
  if (inv.status === 'draft') {
    body += `<div class="mb-2 flex flex-wrap items-center gap-2"><h3 class="mr-auto text-sm font-semibold">Lines</h3>${button('Add Time', { icon: 'timer', act: 'invoice-add-time', data: { id: inv.id } })}${button('Add Fixed Line', { icon: 'plus', act: 'invoice-add-fixed' })}</div>${linesTable(inv, true)}
      <p class="mt-3 text-xs text-muted-foreground">Time lines: one per person, project and rate; minutes × rate ÷ 60, rounded once, half up. The time entries on a draft are locked; deleting the draft releases them.</p>`;
    foot = `${button('Delete Draft', { icon: 'trash-2', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'invoice-delete' })}${button('Preview', { icon: 'eye', variant: 'blue', act: 'print', data: { what: 'Invoice (DRAFT)' } })}${button('Issue', { icon: 'file-check-2', variant: 'primary', act: 'invoice-issue', data: { id: inv.id } })}`;
  } else {
    body += `<h3 class="mb-2 text-sm font-semibold">Lines</h3>${linesTable(inv, false)}`;
    if (inv.status === 'void') body += `<p class="mt-3 flex items-start gap-2 rounded-card bg-error-soft px-3.5 py-2.5 text-sm text-error">${ic('ban', 'icon mt-0.5 flex-none')}<span><b>Void.</b> ${esc(inv.voidReason)} The number is kept and never reused; its time entries were released.</span></p>`;
    body += `<h3 class="mb-2 mt-5 text-sm font-semibold">Payments</h3>${paymentsTable(inv)}
      <p class="mt-3 text-xs text-muted-foreground">An issued invoice never changes. A mistake is voided and a new invoice issued.</p>`;
    foot = inv.status === 'void' ? `${button('Close', { act: 'close' })}${button('Print', { icon: 'printer', variant: 'blue', act: 'print', data: { what: `Invoice ${inv.number} (VOID)` } })}`
      : `${button('Void', { icon: 'ban', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'invoice-void', data: { id: inv.id } })}${button('Print', { icon: 'printer', variant: 'blue', act: 'print', data: { what: `Invoice ${inv.number}` } })}${button('E-mail Invoice', { icon: 'mail', act: 'invoice-email', data: { id: inv.id } })}${t.balance > 0 ? button('Record Payment', { icon: 'banknote', variant: 'primary', act: 'payment-new', data: { id: inv.id } }) : ''}`;
  }
  body += `<h3 class="mb-2 mt-5 text-sm font-semibold">History</h3>${historyTable(inv)}`;
  openDialog({ title: inv.number ? `Invoice ${inv.number}` : 'Draft Invoice', size: 'xl', body, foot });
}
/** Add Time: one table, a header row per person (tick, name, hours × rate, amount) with their entries under it */
function openAddTime(id) {
  const inv = invoiceById(id);
  const free = TIME.filter((x) => !x.invoiceId && x.billable && projectById(x.project).clientId === inv.clientId && (!inv.projectId || x.project === inv.projectId));
  const people = [...new Set(free.map((x) => x.who))];
  const tick = (label) => `<input type="checkbox" checked class="h-4 w-4 accent-primary" aria-label="${esc(label)}" />`;
  const group = (w) => {
    const list = free.filter((x) => x.who === w);
    const rate = rateFor(w, list[0].project);
    const mins = list.reduce((a, x) => a + x.minutes, 0);
    return `<tbody class="border-t border-border/70">
      <tr class="bg-subtle"><td class="px-3 py-2.5 phone:px-2">${tick(`Include everything of ${userName(w)}`)}</td>
        <td class="px-3 py-2.5 phone:px-2.5"><b class="font-semibold">${esc(userName(w))}</b><span class="block text-xs text-muted-foreground">${rate ? `${hm(mins)} × ${money(rate)}/h` : '<b class="text-error">No rate</b>: this stops Issue until one is set'}</span></td>
        <td class="px-3 py-2.5 text-right font-mono font-semibold phone:hidden">${hours(mins)}</td>
        <td class="px-3 py-2.5 text-right phone:px-1.5">${rate ? M(amountFor(mins, rate), 'font-semibold') : NA}<span class="block font-mono text-xs font-semibold text-muted-foreground desk:hidden">${hours(mins)}</span></td></tr>
      ${list.map((x) => `<tr class="border-t border-border/50"><td class="px-3 py-2 phone:px-2">${tick('Include this entry')}</td><td class="min-w-0 px-3 py-2 phone:px-2.5"><span class="block">${fmt(x.date)}</span><span class="block truncate text-xs text-muted-foreground">${x.task ? `${esc(x.task)} · ` : ''}${esc(x.note)}</span></td><td class="px-3 py-2 text-right font-mono phone:hidden">${hours(x.minutes)}</td><td class="px-3 py-2 text-right font-mono phone:px-1.5"><span class="desk:hidden">${hours(x.minutes)}</span></td></tr>`).join('')}
    </tbody>`;
  };
  openDialog({ title: 'Add Time', size: 'lg', body: `<p class="mb-3 text-sm text-muted-foreground">${esc(clientById(inv.clientId).name)}${inv.projectId ? ` · ${esc(projectById(inv.projectId).name)}` : ''}: billable entries from ${fmt(inv.period[0])} to ${fmt(inv.period[1])} on no invoice.</p>
    ${people.length ? `<div class="overflow-hidden rounded-card border border-border/70"><table class="w-full table-fixed text-sm">
      <thead><tr><th class="${TH} w-11 px-3 phone:w-9 phone:px-2"><span class="sr-only">Include</span></th><th class="${TH} px-3 phone:px-2.5">Person and Entries</th><th class="${TH} w-20 px-3 text-right phone:hidden">Time</th><th class="${TH} w-44 px-3 text-right phone:w-[7.75rem] phone:px-1.5">Amount</th></tr></thead>
      ${people.map(group).join('')}
    </table></div>` : emptyState('timer', 'No Billable Time', 'Nothing in this period is waiting to be invoiced.')}
    <p class="mt-3 text-xs text-muted-foreground">Rates: the project's rate for the person, then the project's, then the client's, then the default. An entry with no rate stops Issue and is named.</p>`, foot: saveFoot('Add to Invoice', { icon: 'plus', act: 'demo-save' }) });
}

/** every rate that belongs to a client: its own, its projects' and the people's on those projects */
const ratesOfClient = (cid) => RATES.filter((r) => r.clientId === cid || (r.projectId && projectById(r.projectId).clientId === cid));
const RATE_RANK = { Client: 0, Project: 1, Person: 2 };
const rateAppliesTo = (r) => (r.level === 'Person' ? `${userName(r.userId)} on ${projectById(r.projectId).name}` : r.level === 'Project' ? `Everyone on ${projectById(r.projectId).name}` : 'The client\'s rate');
const NOT_SET = '<span class="text-muted-foreground">Not set</span>';

function viewRates() {
  if (!can('billing.rates')) return notAllowedBilling('Rates and Billing Details');
  const rows = CLIENTS.map((c) => {
    const all = ratesOfClient(c.id);
    const now = all.filter((r) => !r.ended);
    const own = now.find((r) => r.level === 'Client');
    return { id: c.id, name: c.name, email: BILL_TO[c.id] ? BILL_TO[c.id].email : null, clientRate: own ? own.rate : null, inForce: now.filter((r) => r.level !== 'Client').length, changed: all.length ? new Date(Math.max(...all.map((r) => r.from))) : null };
  });
  return pageHeader('Rates and Billing Details', 'Who an invoice is addressed to, where it is e-mailed, and the hourly rates with their history')
    + listView({
      act: 'open-rates', rows,
      columns: [
        { label: 'Client', w: 'w-[22%] phone:w-[62%]', render: (r) => `<b class="font-semibold">${esc(r.name)}</b>` },
        { label: 'Invoice E-mail', w: 'w-[24%]', phone: false, render: (r) => (r.email ? esc(r.email) : NOT_SET) },
        { label: 'Client Rate', w: 'w-[17%] phone:w-[38%]', right: true, render: (r) => (r.clientRate ? `${M(r.clientRate, 'font-semibold')}<span class="text-xs text-muted-foreground">/h</span>` : NOT_SET) },
        { label: 'Project and Person Rates', w: 'w-[22%]', phone: false, render: (r) => (r.inForce ? `${r.inForce} in force` : '<span class="text-muted-foreground">None</span>') },
        { label: 'Changed', w: 'w-[15%]', phone: false, render: (r) => (r.changed ? fmt(r.changed) : NA) },
      ],
      empty: emptyState('landmark', 'No Clients Yet', 'Add a client first; its billing details and rates are kept here.'),
    })
    + `<p class="mt-3 text-sm text-muted-foreground">${ic('info', 'icon mr-1 inline')}Client Rate is the rate in force today. A new rate starts on a date; the old one keeps its history and still prices the time before it.</p>`;
}
function openRates(id) {
  const c = clientById(Number(id));
  const bt = BILL_TO[c.id];
  const list = ratesOfClient(c.id).sort((a, b) => RATE_RANK[a.level] - RATE_RANK[b.level] || (a.projectId || 0) - (b.projectId || 0) || b.from - a.from);
  const body = `${facts([
    ['Bill To', bt ? `<span class="whitespace-pre-line font-normal">${esc(bt.text)}</span>` : NOT_SET, true],
    ['Invoice E-mail', bt ? esc(bt.email) : NOT_SET, true],
  ])}
    <h3 class="mb-2 mt-5 text-sm font-semibold">Rates</h3>
    ${list.length ? `<div class="overflow-hidden rounded-card border border-border/70"><table class="w-full table-fixed text-sm">
      <thead><tr><th class="${TH} phone:px-2.5">Applies To</th><th class="${TH} w-44 text-right phone:w-[8.5rem] phone:px-1.5">Rate per Hour</th><th class="${TH} w-28 phone:hidden">From</th><th class="${TH} w-28 phone:hidden">To</th><th class="${TH} w-28 phone:hidden">Status</th></tr></thead>
      <tbody>${list.map((r) => `<tr class="border-t border-border/70 align-top"><td class="px-4 py-2.5 phone:px-2.5"><span class="block break-words">${esc(rateAppliesTo(r))}</span><span class="block text-xs text-muted-foreground desk:hidden">From ${fmt(r.from)}${r.ended ? ` to ${fmt(r.ended)}` : ''}</span><span class="mt-1 block desk:hidden">${r.ended ? pill('Ended', 'muted') : pill('Current', 'success')}</span></td><td class="px-4 py-2.5 text-right phone:px-1.5">${M(r.rate, r.ended ? 'text-muted-foreground' : 'font-semibold')}<span class="text-xs text-muted-foreground">/h</span></td><td class="px-4 py-2.5 phone:hidden">${fmt(r.from)}</td><td class="px-4 py-2.5 phone:hidden">${r.ended ? fmt(r.ended) : NA}</td><td class="px-4 py-2.5 phone:hidden">${r.ended ? pill('Ended', 'muted') : pill('Current', 'success')}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="mt-3 text-xs text-muted-foreground">The most specific rate in force on an entry's date prices it: the person's on the project, then the project's, then the client's.</p>`
      : '<p class="text-sm text-muted-foreground">No rates yet. Until one is added or a default rate is set, an entry for this client has no rate and stops Issue.</p>'}`;
  openDialog({ title: c.name, size: 'lg', body, foot: `${button('Close', { act: 'close' })}${button(bt ? 'Edit Details' : 'Add Details', { icon: bt ? 'pencil' : 'plus', act: 'billto-edit', data: { client: c.id } })}${button('Add Rate', { icon: 'plus', variant: 'primary', act: 'rate-new', data: { client: c.id } })}` });
}

Object.assign(ACTIONS_EXTRA, {
  'open-invoice': (el) => openInvoice(el.dataset.id),
  'open-rates': (el) => openRates(el.dataset.id),
  'invoice-new': () => openDialog({ title: 'New Invoice', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1">${field('Client *', select('client', CLIENTS.filter((c) => BILL_TO[c.id]).map((c) => ({ value: c.id, label: c.name })), 1), { span: 'col-span-2 phone:col-span-1' })}${field('Project', select('project', PROJECTS.filter((p) => p.clientId === 1).map((p) => ({ value: p.id, label: p.name })), '', 'All of the client\'s projects'), { optional: true, span: 'col-span-2 phone:col-span-1' })}${field('Period From *', input('from', '01/12/2026'))}${field('Period To *', input('to', '31/12/2026'))}</form><p class="mt-3 text-xs text-muted-foreground">A draft has no number until it is issued.</p>`, foot: saveFoot('Create Draft', { icon: 'plus', act: 'invoice-draft-made' }) }),
  'invoice-draft-made': () => { closeDialog(); openInvoice(1); },
  'invoice-add-time': (el) => openAddTime(el.dataset.id),
  'invoice-add-fixed': () => openDialog({ title: 'Add Fixed Line', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1">${field('Description *', input('desc', ''), { span: 'col-span-2 phone:col-span-1' })}${field('Quantity *', input('qty', '1', { type: 'number', attrs: 'min="1"' }))}${field(`Unit Price (${CURRENCY}) *`, input('unit', '', { placeholder: '0.00', attrs: 'inputmode="decimal"' }), { hint: 'Two decimals at most.' })}</form>`, foot: saveFoot('Add Line', { icon: 'plus' }) }),
  'line-remove': () => toast('Line removed; its time entries are released. (Demo)'),
  'invoice-delete': () => confirmDialog({ title: 'Delete Draft', text: 'Delete this draft? Its time entries are released for another invoice. A draft has no number, so none is lost.', yes: 'Delete Draft', icon: 'trash-2', danger: true, onYes: () => { closeDialog(); toast('Draft deleted. (Demo)'); } }),
  'invoice-issue': (el) => { const inv = invoiceById(el.dataset.id); const t = totals(inv); confirmDialog({ title: 'Issue Invoice', text: `Issue it as INV-2026-0016 for ${money(t.total)}, dated 10/12/2026 and due 09/01/2027? Once issued it never changes: a mistake is voided and a new invoice issued.`, yes: 'Issue', icon: 'file-check-2', onYes: () => { closeDialog(); toast('INV-2026-0016 issued. (Demo)'); } }); },
  'invoice-void': (el) => { const inv = invoiceById(el.dataset.id); openDialog({ title: `Void ${inv.number}`, size: 'sm', body: `<p class="mb-3 text-sm text-muted-foreground">It keeps its number and lines, shows VOID, takes no more payments, and releases its time entries for a new invoice.</p>${field('Reason *', textarea('reason', '', 3))}`, foot: `${button('Cancel', { act: 'close' })}${button('Void Invoice', { icon: 'ban', variant: 'danger', act: 'demo-save', data: { msg: `${inv.number} voided. (Demo)` } })}` }); },
  'invoice-email': (el) => { const inv = invoiceById(el.dataset.id); const to = BILL_TO[inv.clientId].email; confirmDialog({ title: 'E-mail Invoice', text: `Send ${inv.number} as a PDF to ${to}, from the company mailbox? It is recorded who sent it, when and to which address.`, yes: `Send to ${to}`, icon: 'mail', onYes: () => toast(`${inv.number} sent to ${to}. (Demo)`) }); },
  'payment-new': (el) => { const inv = invoiceById(el.dataset.id); const b = totals(inv).balance; openDialog({ title: `Record Payment: ${inv.number}`, size: 'sm', body: `<form class="grid gap-4">${field('Date *', input('date', fmt(TODAY)))}${field(`Amount (${CURRENCY}) *`, input('amount', (b / 100).toFixed(2), { attrs: 'inputmode="decimal"' }), { hint: `The balance is ${money(b)}: a payment can be no more.` })}${field('Method *', select('method', STATIC.find((t) => t.slug === 'payment-methods').rows.map((r) => r.name), 'Bank Transfer', null))}${field('Reference', input('ref', ''), { optional: true })}</form>`, foot: saveFoot('Record Payment', { icon: 'banknote' }) }); },
  'payment-remove': () => openDialog({ title: 'Remove Payment', size: 'sm', body: `<p class="mb-3 text-sm text-muted-foreground">Only a wrong payment is removed. The reason is kept in the Audit Trail.</p>${field('Reason *', textarea('reason', '', 2))}`, foot: `${button('Cancel', { act: 'close' })}${button('Remove Payment', { icon: 'trash-2', variant: 'danger', act: 'demo-save', data: { msg: 'Payment removed. (Demo)' } })}` }),
  'rate-new': (el) => openDialog({ title: 'Add Rate', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1">${field('Applies To *', select('level', [{ value: 'client', label: `The client: ${clientById(Number(el.dataset.client)).name}` }, ...PROJECTS.filter((p) => p.clientId === Number(el.dataset.client)).flatMap((p) => [{ value: `p${p.id}`, label: `Project: ${p.name}` }, ...[p.leadId, ...p.memberIds].map((u) => ({ value: `p${p.id}u${u}`, label: `${p.name}: ${userName(u)}` }))])], 'client', null), { span: 'col-span-2 phone:col-span-1' })}${field(`Hourly Rate (${CURRENCY}) *`, input('rate', '', { placeholder: '0.00', attrs: 'inputmode="decimal"' }))}${field('Valid From *', input('from', '01/01/2027'))}</form>`, foot: saveFoot('Add Rate', { icon: 'plus' }) }),
  'billto-edit': (el) => { const b = BILL_TO[el.dataset.client] || { text: '', email: '' }; openDialog({ title: 'Billing Details', body: `<form class="grid gap-4">${field('Bill-To Text *', textarea('billto', b.text, 4), { hint: 'Printed on the invoice as written.' })}${field('Invoice E-mail *', input('email', b.email, { type: 'email' }))}</form>`, foot: saveFoot('Save') }); },
});
