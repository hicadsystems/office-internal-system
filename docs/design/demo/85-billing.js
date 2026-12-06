/*
 * Billing (D4), administrators only: Invoices (status pills Draft, Issued, Part Paid, Paid, Overdue, Void), the
 * invoice's dialog as a draft (Add Time grouped by person, fixed lines, Preview, Issue) and once issued (Record
 * Payment, E-mail Invoice with its address confirmation, Void with a reason), and Rates and Billing Details. Money is
 * right-aligned, with the currency code, two decimals and thousands separators; it is integers underneath.
 */
const M = (minor, cls = '') => `<span class="whitespace-nowrap tabular-nums ${cls}">${money(minor)}</span>`;
const notAllowedBilling = (title) => pageHeader(title) + card(emptyState('lock', 'You Do Not Have Access to This Page', 'Billing is the Administrator\'s alone.'), { padded: false });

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
  return pageHeader('Invoices', 'Drafted from logged time and fixed lines; an issued invoice never changes', `${printBtn('Billing Report: December 2026')}${button('New Invoice', { icon: 'plus', variant: 'primary', act: 'invoice-new' })}`)
    + `<div class="mb-4 grid grid-cols-3 gap-3 phone:grid-cols-1">${[['Outstanding', out, ''], ['Overdue', overdue, 'text-error'], ['Paid This Month', paidMonth, 'text-success']].map(([l, v, c]) => `<div class="${CARD} p-3.5"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">${l}</p><p class="mt-1 text-xl font-bold ${c}">${dataState(M(v), M(0)).includes('Loading') ? '--' : M(v)}</p></div>`).join('')}</div>`
    + toolbar({ search: 'Search by number or client', filters, count: `${INVOICES.length} invoices` })
    + listView({
      act: 'open-invoice', rows: INVOICES,
      columns: [
        { label: 'Invoice', w: 'w-[22%]', render: (x) => `<b class="font-mono font-semibold">${esc(x.number || 'Draft')}</b><span class="block text-xs text-muted-foreground">${x.issued ? `Issued ${fmt(x.issued)}` : `${fmt(x.period[0])} to ${fmt(x.period[1])}`}</span>` },
        { label: 'Client', w: 'w-[32%]', render: (x) => `${esc(clientById(x.clientId).name)}<span class="block truncate text-xs text-muted-foreground">${x.projectId ? esc(projectById(x.projectId).name) : 'Several projects'}</span>` },
        { label: 'Status', w: 'w-[16%]', render: (x) => { const [l, t] = invoiceState(x); return pill(l, t); } },
        { label: 'Total', w: 'w-[22%]', right: true, render: (x) => { const t = totals(x); return `${M(t.total, x.status === 'void' ? 'text-muted-foreground line-through' : 'font-semibold')}${x.status === 'issued' && t.balance > 0 && t.paid > 0 ? `<span class="block text-xs text-muted-foreground">${money(t.balance)} due</span>` : ''}${x.due && x.status === 'issued' ? `<span class="block text-xs text-muted-foreground">Due ${fmt(x.due)}</span>` : ''}`; } },
      ],
      card: (x) => { const [l, t] = invoiceState(x); return { title: `${x.number || 'Draft'} · ${clientById(x.clientId).name}`, sub: `${money(totals(x).total)}${x.due ? ` · due ${fmt(x.due)}` : ''}`, aside: pill(l, t) }; },
      empty: emptyState('receipt', 'No Invoices Yet', 'Draft one from a client\'s logged time.', button('New Invoice', { icon: 'plus', variant: 'primary', act: 'invoice-new' })),
    });
}

function linesTable(inv, editable) {
  const t = totals(inv);
  return `<div class="overflow-hidden rounded-card border border-border/70"><table class="w-full table-fixed text-sm">
    <thead><tr><th class="${TH}">Description</th><th class="${TH} w-24 text-right phone:hidden">Quantity</th><th class="${TH} w-44 text-right phone:hidden">Rate or Price</th><th class="${TH} w-44 text-right phone:w-40">Amount</th>${editable ? `<th class="${TH} w-10"><span class="sr-only">Remove</span></th>` : ''}</tr></thead>
    <tbody>${inv.lines.map((l) => `<tr class="border-t border-border/70"><td class="px-4 py-2.5"><span class="block break-words">${esc(l.desc)}</span>${l.kind === 'time' ? `<span class="text-xs text-muted-foreground">Time · ${hm(l.minutes)}</span>` : '<span class="text-xs text-muted-foreground">Fixed</span>'}<span class="block text-xs text-muted-foreground desk:hidden">${l.kind === 'time' ? `${hours(l.minutes)} h × ${money(l.rate)}/h` : `${l.qty} × ${money(l.unit)}`}</span></td>
      <td class="px-4 py-2.5 text-right font-mono phone:hidden">${l.kind === 'time' ? `${hours(l.minutes)} h` : l.qty}</td><td class="px-4 py-2.5 text-right phone:hidden">${M(l.kind === 'time' ? l.rate : l.unit)}${l.kind === 'time' ? '<span class="text-xs text-muted-foreground">/h</span>' : ''}</td><td class="px-4 py-2.5 text-right">${M(lineAmount(l), 'font-semibold')}</td>${editable ? `<td class="px-1 text-center">${button('', { icon: 'x', variant: 'ghost', aria: 'Remove line', act: 'line-remove' })}</td>` : ''}</tr>`).join('')}</tbody>
    <tfoot class="bg-subtle/70 text-sm">${[['Subtotal', t.subtotal, ''], [`VAT (${TAX_RATE_BP / 100}%)`, t.tax, ''], ['Total', t.total, 'text-base font-bold']].map(([l, v, c]) => `<tr><td class="px-4 py-1.5 text-right text-muted-foreground" colspan="3"><span class="phone:hidden">${l}</span></td><td class="px-4 py-1.5 text-right ${c}"><span class="mr-2 font-normal text-muted-foreground desk:hidden">${l}</span>${M(v)}</td>${editable ? '<td></td>' : ''}</tr>`).join('')}</tfoot>
  </table></div>`;
}
function openInvoice(id) {
  const inv = invoiceById(id);
  const c = clientById(inv.clientId);
  const [label, tone] = invoiceState(inv);
  const t = totals(inv);
  const head = `<div class="mb-4 flex flex-wrap items-start gap-4 phone:flex-col"><div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-2"><b class="font-mono text-lg">${esc(inv.number || 'Draft (no number yet)')}</b>${pill(label, tone)}</div><p class="text-sm text-muted-foreground">${esc(c.name)}${inv.projectId ? ` · ${esc(projectById(inv.projectId).name)}` : ''} · ${fmt(inv.period[0])} to ${fmt(inv.period[1])}</p></div>
    <dl class="grid grid-cols-2 gap-x-6 gap-y-1 text-sm phone:w-full"><dt class="text-muted-foreground">Issued</dt><dd>${inv.issued ? fmt(inv.issued) : 'N/A'}</dd><dt class="text-muted-foreground">Due</dt><dd>${inv.due ? fmt(inv.due) : 'N/A'}</dd><dt class="text-muted-foreground">Paid</dt><dd>${M(t.paid)}</dd><dt class="text-muted-foreground">Balance</dt><dd>${M(Math.max(0, t.balance), t.balance > 0 && label === 'Overdue' ? 'text-error font-semibold' : 'font-semibold')}</dd></dl></div>`;
  const billTo = BILL_TO[c.id] ? `<div class="mb-4 grid grid-cols-2 gap-4 phone:grid-cols-1"><div class="rounded-card bg-subtle px-3.5 py-2.5 text-sm"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Bill To</p><p class="mt-1 whitespace-pre-line">${esc(BILL_TO[c.id].text)}</p></div><div class="rounded-card bg-subtle px-3.5 py-2.5 text-sm"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Invoice E-mail</p><p class="mt-1">${esc(BILL_TO[c.id].email)}</p></div></div>` : '';
  let body = head + billTo;
  let foot;
  if (inv.status === 'draft') {
    body += `<div class="mb-2 flex flex-wrap items-center gap-2"><h3 class="mr-auto text-sm font-semibold">Lines</h3>${button('Add Time', { icon: 'timer', act: 'invoice-add-time', data: { id: inv.id } })}${button('Add Fixed Line', { icon: 'plus', act: 'invoice-add-fixed' })}</div>${linesTable(inv, true)}
      <p class="mt-3 text-xs text-muted-foreground">Time lines: one per person, project and rate; minutes × rate ÷ 60, rounded once, half up. The time entries on a draft are locked; deleting the draft releases them.</p>`;
    foot = `${button('Delete Draft', { icon: 'trash-2', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'invoice-delete' })}${button('Preview', { icon: 'eye', variant: 'blue', act: 'print', data: { what: 'Invoice (DRAFT)' } })}${button('Issue', { icon: 'file-check-2', variant: 'primary', act: 'invoice-issue', data: { id: inv.id } })}`;
  } else {
    body += `<h3 class="mb-2 text-sm font-semibold">Lines</h3>${linesTable(inv, false)}`;
    if (inv.status === 'void') body += `<p class="mt-3 flex items-start gap-2 rounded-card bg-error-soft px-3.5 py-2.5 text-sm text-error">${ic('ban', 'icon mt-0.5 flex-none')}<span><b>Void.</b> ${esc(inv.voidReason)} The number is kept and never reused; its time entries were released.</span></p>`;
    body += `<h3 class="mb-2 mt-4 text-sm font-semibold">Payments</h3>${(inv.payments || []).length ? `<ul class="divide-y divide-border/70 rounded-card border border-border/70">${inv.payments.map((p) => `<li class="flex flex-wrap items-center gap-3 px-3.5 py-2.5 text-sm"><span class="w-24">${fmt(p.date)}</span><span class="min-w-0 flex-1">${esc(p.method)} · <span class="font-mono text-xs">${esc(p.ref)}</span></span>${M(p.amount, 'font-semibold')}${button('', { icon: 'trash-2', variant: 'ghost', aria: 'Remove payment', act: 'payment-remove' })}</li>`).join('')}</ul>` : '<p class="text-sm text-muted-foreground">No payments yet.</p>'}
      <p class="mt-3 text-xs text-muted-foreground">An issued invoice never changes. A mistake is voided and a new invoice issued.</p>`;
    foot = inv.status === 'void' ? `${button('Close', { act: 'close' })}${button('Print', { icon: 'printer', variant: 'blue', act: 'print', data: { what: `Invoice ${inv.number} (VOID)` } })}`
      : `${button('Void', { icon: 'ban', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'invoice-void', data: { id: inv.id } })}${button('Print', { icon: 'printer', variant: 'blue', act: 'print', data: { what: `Invoice ${inv.number}` } })}${button('E-mail Invoice', { icon: 'mail', act: 'invoice-email', data: { id: inv.id } })}${t.balance > 0 ? button('Record Payment', { icon: 'banknote', variant: 'primary', act: 'payment-new', data: { id: inv.id } }) : ''}`;
  }
  openDialog({ title: inv.number ? `Invoice ${inv.number}` : 'Draft Invoice', size: 'xl', body, foot });
}
function openAddTime(id) {
  const inv = invoiceById(id);
  const free = TIME.filter((x) => !x.invoiceId && x.billable && projectById(x.project).clientId === inv.clientId && (!inv.projectId || x.project === inv.projectId));
  const people = [...new Set(free.map((x) => x.who))];
  openDialog({ title: 'Add Time', size: 'lg', body: `<p class="mb-3 text-sm text-muted-foreground">${esc(clientById(inv.clientId).name)}${inv.projectId ? ` · ${esc(projectById(inv.projectId).name)}` : ''}: billable entries from ${fmt(inv.period[0])} to ${fmt(inv.period[1])} on no invoice.</p>
    ${people.map((w) => { const list = free.filter((x) => x.who === w); const rate = rateFor(w, list[0].project); const mins = list.reduce((a, x) => a + x.minutes, 0); return `<section class="mb-3 overflow-hidden rounded-card border border-border/70"><header class="flex flex-wrap items-center gap-3 bg-subtle px-3.5 py-2 text-sm"><label class="flex min-w-0 flex-1 items-center gap-2 font-semibold"><input type="checkbox" checked class="h-4 w-4 accent-primary" />${esc(userName(w))}</label><span class="text-xs text-muted-foreground">${hm(mins)} × ${rate ? `${money(rate)}/h` : '<b class="text-error">no rate</b>'}</span>${rate ? M(amountFor(mins, rate), 'font-semibold') : ''}</header>
      <ul class="divide-y divide-border/70">${list.map((x) => `<li class="flex items-center gap-3 px-3.5 py-2 text-sm"><input type="checkbox" checked class="h-4 w-4 flex-none accent-primary" aria-label="Include" /><span class="w-24 flex-none">${fmt(x.date)}</span><span class="min-w-0 flex-1 truncate">${x.task ? `${esc(x.task)} · ` : ''}${esc(x.note)}</span><b class="font-mono">${hours(x.minutes)}</b></li>`).join('')}</ul></section>`; }).join('') || emptyState('timer', 'No Billable Time', 'Nothing in this period is waiting to be invoiced.')}
    <p class="text-xs text-muted-foreground">Rates: the project's rate for the person, then the project's, then the client's, then the default. An entry with no rate stops Issue and is named.</p>`, foot: saveFoot('Add to Invoice', { icon: 'plus', act: 'demo-save' }) });
}

function viewRates() {
  if (!can('billing.rates')) return notAllowedBilling('Rates and Billing Details');
  const rateRows = (list) => `<ul class="divide-y divide-border/70">${list.map((r) => `<li class="flex flex-wrap items-center gap-3 px-4 py-2 text-sm"><span class="min-w-0 flex-1">${r.level === 'Person' ? `${esc(userName(r.userId))} on this project` : r.level === 'Project' ? 'Everyone on this project' : 'The client\'s rate'}</span><span class="text-xs text-muted-foreground">from ${fmt(r.from)}${r.ended ? ` to ${fmt(r.ended)}` : ''}</span>${M(r.rate, r.ended ? 'text-muted-foreground line-through' : 'font-semibold')}<span class="text-xs text-muted-foreground">/h</span></li>`).join('')}</ul>`;
  return pageHeader('Rates and Billing Details', 'Who an invoice is addressed to, where it is e-mailed, and the hourly rates with their history')
    + dataState(`<div class="grid gap-4">${CLIENTS.filter((c) => BILL_TO[c.id]).map((c) => card(`<div class="grid grid-cols-2 gap-4 p-4 phone:grid-cols-1"><div><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Bill To</p><p class="mt-1 whitespace-pre-line text-sm">${esc(BILL_TO[c.id].text)}</p></div><div><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">Invoice E-mail</p><p class="mt-1 text-sm">${esc(BILL_TO[c.id].email)}</p></div></div>
      <div class="border-t border-border/60"><p class="px-4 pt-3 text-xs font-semibold text-muted-foreground">Client Rate</p>${rateRows(RATES.filter((r) => r.level === 'Client' && r.clientId === c.id))}</div>
      ${PROJECTS.filter((p) => p.clientId === c.id && RATES.some((r) => r.projectId === p.id)).map((p) => `<div class="border-t border-border/60"><p class="px-4 pt-3 text-xs font-semibold text-muted-foreground">${esc(p.name)}</p>${rateRows(RATES.filter((r) => r.projectId === p.id))}</div>`).join('')}`,
      { title: c.name, padded: false, actions: `${button('Add Rate', { icon: 'plus', act: 'rate-new', data: { client: c.id } })}${button('Edit Details', { icon: 'pencil', act: 'billto-edit', data: { client: c.id } })}` })).join('')}</div>
      <p class="mt-3 text-sm text-muted-foreground">${ic('info', 'icon mr-1 inline')}A new rate starts on a date; the old one keeps its history and still prices the time before it.</p>`, card(emptyState('landmark', 'No Billing Details Yet'), { padded: false }));
}

Object.assign(ACTIONS_EXTRA, {
  'open-invoice': (el) => openInvoice(el.dataset.id),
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
  'billto-edit': (el) => { const b = BILL_TO[el.dataset.client]; openDialog({ title: 'Billing Details', body: `<form class="grid gap-4">${field('Bill-To Text *', textarea('billto', b.text, 4), { hint: 'Printed on the invoice as written.' })}${field('Invoice E-mail *', input('email', b.email, { type: 'email' }))}</form>`, foot: saveFoot('Save') }); },
});
