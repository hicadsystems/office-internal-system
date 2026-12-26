/*
 * billing-invoice (WP11): an invoice's dialog and every dialog it opens, drawn to the demo (docs/design/demo/85-billing.js:
 * openInvoice, openAddTime and the actions; 86-flows.js: the draft that takes the time).
 *
 *   openInvoice(id, { onChanged })   the dialog: facts, lines, payments, history. A draft: Add Time, Add Fixed Line, Preview,
 *                                    Issue, Delete Draft. Issued: Record Payment, E-mail Invoice, Print, Void. Void: Print.
 *   openNewInvoice({ projectId, from, to, onChanged })   New Invoice (also Team Time's Draft an Invoice), then the draft
 *
 * `onChanged` runs after anything changed, for the page under the dialog. Buttons follow can('billing.invoices', ...); the
 * server decides again. A person is the shared avatar and a project its logo through the same component.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { getLookups, optionsWithHeld } from '../core/lookups.js';
import { formatDisplayDate as dmy, parseDisplayDate, wireDateField } from '../core/dates.js';
import { h, cx } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { emptyState } from '../ui/empty-state.js';
import { field, textInput, selectInput, setFieldError, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { personLine, projectLine } from './time-common.js';
import {
  formatMoney, money, toInput, amountFor, hm, hoursText, statusPill, na, notSet, TABLE_BOX, th, thHidden, textArea, val, pagedTable,
} from './billing-common.js';

const may = (action) => can('billing.invoices', action);
const url = (id, rest = '') => `/api/billing/invoices/${id}${rest}`;
const dateInput = (name, iso) => wireDateField(textInput({ name, value: dmy(iso), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
const heading = (text) => h('h3', { className: 'mb-2 mt-5 text-sm font-semibold', text });
const small = (text, className = '') => h('span', { className: cx('block text-xs text-muted-foreground', className), text });
const note = (text) => h('p', { className: 'mt-3 text-xs text-muted-foreground', text });

/** Reads a dd/mm/yyyy field, showing its error under it; null when it is not a date. */
function readDate(form, name) {
  const d = parseDisplayDate(val(form, name));
  if (d) return d;
  setFieldError(form, name, d === '' ? 'Enter the date.' : 'Enter a real date (dd/mm/yyyy).');
  return null;
}

/** A small form in a dialog: Cancel and one action. `send(form)` returns a promise, or null when a field was wrong. */
function formDialog({ title, size = 'md', form, intro = null, label, iconName, danger = false, send, onDone }) {
  const dlg = openDialog({ title, size, body: [intro, form], initialFocus: null });
  const go = button({ label, icon: iconName, variant: danger ? 'danger' : 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), go]);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  async function submit() {
    if (go.disabled) return;
    clearFieldErrors(form);
    const p = send(form);
    if (!p) return;
    go.disabled = true;
    try {
      const res = await p;
      dlg.close('saved');
      onDone(res.data);
    } catch (err) {
      go.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not save.', 'error');
    }
  }
  return dlg;
}
const formOf = (className, fields) => h('form', { className, novalidate: true, autocomplete: 'off' }, fields);

// ---------------------------------------------------------------------------------------------------- New Invoice

export async function openNewInvoice({ projectId = '', from = '', to = '', onChanged = () => {} } = {}) {
  let meta;
  try {
    meta = (await api.get('/api/billing/invoices/meta')).data;
  } catch (err) {
    toast(err.message || 'Could not open New Invoice.', 'error');
    return null;
  }
  const clients = meta.clients.filter((c) => c.hasDetails);
  if (!clients.length) {
    toast('No client has billing details yet: add them on Rates and Billing Details first.', 'warning');
    return null;
  }
  const byProject = meta.clients.find((c) => c.projects.some((p) => String(p.id) === String(projectId)));
  if (byProject && !byProject.hasDetails) toast(`${byProject.name} has no billing details yet: add them on Rates and Billing Details first.`, 'warning');
  let client = byProject && byProject.hasDetails ? byProject : clients[0];
  const month = meta.today.slice(0, 8);
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const projectHolder = h('div', { className: 'col-span-2 min-w-0 phone:col-span-1' });
  const drawProjects = (chosen) => projectHolder.replaceChildren(field({
    label: 'Project', optional: true,
    control: selectInput({ name: 'projectId', options: client.projects.map((p) => ({ value: p.id, label: p.name })), value: chosen, placeholder: 'All of the client\'s projects' }),
  }));
  drawProjects(client === byProject ? projectId : '');
  const form = formOf('grid grid-cols-2 gap-4 phone:grid-cols-1', [
    field({ label: 'Client *', className: 'col-span-2 phone:col-span-1', control: selectInput({ name: 'clientId', options: clients.map((c) => ({ value: c.id, label: c.name })), value: client.id, placeholder: null }) }),
    projectHolder,
    field({ label: 'Period From *', control: dateInput('from', from || `${month}01`) }),
    field({ label: 'Period To *', control: dateInput('to', to || lastDay) }),
    h('p', { className: 'col-span-2 text-xs text-muted-foreground phone:col-span-1', text: 'The draft takes the period\'s billable time that is on no invoice. It has no number until it is issued.' }),
  ]);
  form.addEventListener('change', (e) => {
    const picked = e.target && e.target.getAttribute && e.target.getAttribute('name') === 'clientId' ? clients.find((c) => String(c.id) === String(e.target.value)) : null;
    if (picked && picked !== client) { client = picked; drawProjects(''); }
  });
  return formDialog({
    title: 'New Invoice', form, label: 'Create Draft', iconName: 'plus',
    send: (f) => {
      const a = readDate(f, 'from');
      const b = readDate(f, 'to');
      return a && b ? api.post('/api/billing/invoices', { clientId: val(f, 'clientId'), projectId: val(f, 'projectId') || null, from: a, to: b, takeTime: true }) : null;
    },
    onDone: (inv) => {
      const t = inv.taken;
      toast(t.entries ? `Draft made with ${t.entries} time ${t.entries === 1 ? 'entry' : 'entries'}, ${hoursText(t.minutes)}. ${t.entries === 1 ? 'It is' : 'They are'} locked to it.` : 'Draft made. No billable time was left in that period: add a fixed line.', t.entries ? 'success' : 'info');
      onChanged();
      openInvoice(inv.id, { onChanged });
    },
  });
}

// ---------------------------------------------------------------------------------------------------- the invoice

const cell = (className, content) => h('td', { className }, content);

function linesTable(inv, { onRemove, onEntries }) {
  const cur = inv.currency;
  const edit = !!onRemove;
  const total = (label, minor, cls = '') => h('tr', {}, [
    h('td', { className: 'px-4 py-1.5 text-right text-muted-foreground phone:hidden', colspan: '3', text: label }),
    h('td', { className: 'px-4 py-1.5 text-muted-foreground desk:hidden phone:px-2.5', text: label }),
    cell(cx('px-4 py-1.5 text-right phone:px-2.5', cls), money(minor, cur)),
    edit ? h('td') : null,
  ]);
  return h('div', { className: TABLE_BOX, dataset: { invoiceLines: '' } }, h('table', { className: 'w-full table-fixed text-sm' }, [
    h('thead', {}, h('tr', {}, [
      th('Description', 'phone:px-2.5'), th('Quantity', 'w-24 text-right phone:hidden'), th('Rate or Price', 'w-44 text-right phone:hidden'),
      th('Amount', 'w-44 text-right phone:w-36 phone:px-2.5'), edit ? thHidden('Remove', 'w-12 phone:w-11 phone:px-0') : null,
    ])),
    h('tbody', {}, inv.lines.length ? inv.lines.map((l) => {
      const time = l.kind === 'time';
      const rate = l.unitPrice === null ? h('b', { className: 'text-error', text: 'No rate' }) : money(l.unitPrice, cur);
      const kind = `Time · ${hoursText(l.minutes || 0)}`;
      return h('tr', { className: 'border-t border-border/70', dataset: { line: l.key } }, [
        cell('px-4 py-2.5 phone:px-2.5', h('div', { className: 'flex min-w-0 items-start gap-2' }, [
          l.project ? avatar({ project: l.project, size: 'xs', className: 'h-6 w-6 flex-none text-2xs phone:hidden' }) : null,
          h('div', { className: 'min-w-0' }, [
            h('span', { className: 'block', text: l.description }),
            time && edit
              ? h('button', { type: 'button', className: 'text-left text-xs text-secondary underline underline-offset-2', dataset: { lineEntries: '' }, onClick: () => onEntries(l), text: `${kind} · ${l.entryCount} ${l.entryCount === 1 ? 'entry' : 'entries'}` })
              : small(time ? kind : 'Fixed'),
            h('span', { className: 'block text-xs text-muted-foreground desk:hidden' }, time
              ? (l.unitPrice === null ? [rate] : [`${hm(l.minutes)} h × ${formatMoney(l.unitPrice, cur)}/h`])
              : [`${l.quantity} × ${formatMoney(l.unitPrice, cur)}`]),
          ]),
        ])),
        cell('px-4 py-2.5 text-right font-mono phone:hidden', time ? `${hm(l.minutes)} h` : String(l.quantity)),
        cell('px-4 py-2.5 text-right phone:hidden', time && l.unitPrice !== null ? [rate, h('span', { className: 'text-xs text-muted-foreground', text: '/h' })] : rate),
        cell('px-4 py-2.5 text-right phone:px-2.5', l.amount === null ? na() : money(l.amount, cur, 'font-semibold')),
        edit ? cell('px-1 text-center phone:px-0', button({ icon: 'x', variant: 'ghost', ariaLabel: 'Remove line', onClick: () => onRemove(l) })) : null,
      ]);
    }) : h('tr', { className: 'border-t border-border/70' }, h('td', { className: 'px-4 py-6 text-center text-muted-foreground', colspan: edit ? '5' : '4', text: 'No lines yet: add time or a fixed line.' }))),
    h('tfoot', { className: 'bg-subtle/70 text-sm', dataset: { invoiceTotals: '' } }, [
      total('Subtotal', inv.totals.subtotal), total(inv.taxLabel, inv.totals.tax), total('Total', inv.totals.total, 'text-base font-bold phone:text-sm'),
    ]),
  ]));
}

function factsOf(inv) {
  const cur = inv.currency;
  const t = inv.totals;
  const isVoid = inv.status === 'void';
  return h('div', { className: 'mb-5 grid grid-cols-2 gap-x-8 phone:mb-4 phone:grid-cols-1', dataset: { invoiceFacts: '' } }, [
    facts([
      ['Client', inv.client.name],
      ['Project', inv.project ? projectLine(inv.project) : 'All of the client\'s projects'],
      ['Period', `${dmy(inv.period.from)} to ${dmy(inv.period.to)}`],
      ['Issued', dmy(inv.issueDate)],
      ['Due', inv.state === 'overdue' ? h('span', { className: 'font-semibold text-error', text: dmy(inv.dueDate) }) : dmy(inv.dueDate)],
    ]),
    facts([
      ['Total', money(t.total, cur, isVoid ? 'text-muted-foreground line-through' : 'font-semibold')],
      ['Paid', money(t.paid, cur)],
      ['Balance', isVoid ? null : money(t.balance, cur, inv.state === 'overdue' ? 'font-semibold text-error' : 'font-semibold')],
      ['Bill To', inv.billTo ? h('span', { className: 'whitespace-pre-line', text: inv.billTo }) : notSet()],
      ['Invoice E-mail', inv.email || notSet()],
    ]),
  ]);
}

export async function openInvoice(id, { onChanged = () => {} } = {}) {
  let inv;
  try {
    inv = (await api.get(url(id))).data;
  } catch (err) {
    toast(err.message || 'Could not open the invoice.', 'error');
    return null;
  }
  const dlg = openDialog({ title: 'Invoice', size: 'xl' });
  const history = pagedTable({
    url: url(id, '/history'),
    dataset: { invoiceHistory: '' },
    head: () => [th('Event', 'phone:px-2.5'), th('By', 'w-48 phone:hidden'), th('When', 'w-44 phone:w-28 phone:px-2.5')],
    row: (e) => {
      const at = new Date(e.at);
      const iso = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
      return h('tr', { className: 'border-t border-border/70 align-top' }, [
        cell('px-4 py-2.5 phone:px-2.5', [h('b', { className: 'font-semibold', text: e.event }), e.detail ? small(e.detail) : null, small(`By ${e.by.fullName}`, 'desk:hidden')]),
        cell('px-4 py-2.5 phone:hidden', personLine(e.by)),
        cell('px-4 py-2.5 phone:px-2.5', [h('span', { className: 'whitespace-nowrap', text: dmy(iso) }), ' ', h('span', { className: 'whitespace-nowrap text-muted-foreground phone:block phone:text-xs', text: `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` })]),
      ]);
    },
  });
  const canRemovePayment = () => inv.status === 'issued' && may('delete');
  const payments = pagedTable({
    url: url(id, '/payments'),
    empty: 'No payments yet.',
    dataset: { invoicePayments: '' },
    head: () => [th('Date', 'w-32 phone:w-auto phone:px-2.5'), th('Method', 'w-40 phone:hidden'), th('Reference', 'phone:hidden'), th('Amount', 'w-48 text-right phone:w-36 phone:px-2.5'), canRemovePayment() ? thHidden('Remove', 'w-12 phone:w-11 phone:px-0') : null],
    row: (y) => h('tr', { className: 'border-t border-border/70', dataset: { payment: y.id } }, [
      cell('px-4 py-2.5 phone:px-2.5', [dmy(y.date), small([y.method, y.reference].filter(Boolean).join(' · '), 'desk:hidden')]),
      cell('px-4 py-2.5 phone:hidden', y.method),
      cell('truncate px-4 py-2.5 font-mono text-xs phone:hidden', y.reference || na()),
      cell('px-4 py-2.5 text-right phone:px-2.5', money(y.amount, inv.currency, 'font-semibold')),
      canRemovePayment() ? cell('px-1 text-center phone:px-0', button({ icon: 'trash-2', variant: 'ghost', ariaLabel: 'Remove payment', onClick: () => removePayment(y) })) : null,
    ]),
  });

  /** After a change: the invoice as the server now has it, its lists, and the page under it. */
  function changed(next) {
    inv = next;
    draw();
    payments.reload({ first: true });
    history.reload({ first: true });
    onChanged();
  }
  async function act(promise, message) {
    try {
      changed((await promise).data);
      if (message) toast(typeof message === 'function' ? message() : message);
      return true;
    } catch (err) {
      toast(err.message || 'Could not save.', 'error');
      if (['LINE_CHANGED', 'DRAFT_CHANGED', 'NOT_A_DRAFT', 'ADDRESS_CHANGED', 'INVOICE_VOID'].includes(err.code)) {
        await api.get(url(id)).then((r) => changed(r.data)).catch(() => {});
      }
      return false;
    }
  }

  const print = () => openPdfPreview({
    url: url(id, '/print'),
    title: inv.status === 'draft' ? 'Invoice (DRAFT)' : `Invoice ${inv.number}${inv.status === 'void' ? ' (VOID)' : ''}`,
    filename: `OIS_invoice_${inv.number || 'draft'}.pdf`,
  });

  function draw() {
    const draft = inv.status === 'draft';
    const isVoid = inv.status === 'void';
    dlg.setTitle(draft ? 'Draft Invoice' : `Invoice ${inv.number}`);
    const parts = [
      h('div', { className: 'mb-3 flex flex-wrap items-center gap-2', dataset: { invoiceHead: '' } }, [h('b', { className: 'font-mono text-lg', text: inv.number || 'Draft (no number yet)' }), statusPill(inv.state)]),
      factsOf(inv),
    ];
    if (draft) {
      const edit = may('edit');
      parts.push(
        h('div', { className: 'mb-2 flex flex-wrap items-center gap-2' }, [
          h('h3', { className: 'mr-auto text-sm font-semibold', text: 'Lines' }),
          edit ? button({ label: 'Add Time', icon: 'timer', onClick: () => openAddTime(inv, { onAdded: (n, count) => { changed(n); toast(`${count} time ${count === 1 ? 'entry' : 'entries'} added.`); } }) }) : null,
          edit ? button({ label: 'Add Fixed Line', icon: 'plus', onClick: () => addFixedLine() }) : null,
        ]),
        linesTable(inv, edit ? { onRemove: removeLine, onEntries: openEntries } : {}),
        inv.issue && inv.issue.noRate ? h('p', { className: 'mt-3 flex items-start gap-2 rounded-card bg-warning-soft px-3.5 py-2.5 text-sm text-warning', dataset: { noRate: '' } }, [icon('triangle-alert', 'icon mt-0.5 flex-none'), h('span', { className: 'min-w-0', text: inv.issue.noRate })]) : null,
        note('Time lines: one per person, project and rate; minutes × rate ÷ 60, rounded once, half up. The time entries on a draft are locked; deleting the draft releases them.')
      );
    } else {
      parts.push(h('h3', { className: 'mb-2 text-sm font-semibold', text: 'Lines' }), linesTable(inv, {}));
      if (isVoid) {
        parts.push(h('p', { className: 'mt-3 flex items-start gap-2 rounded-card bg-error-soft px-3.5 py-2.5 text-sm text-error', dataset: { voidNote: '' } }, [
          icon('ban', 'icon mt-0.5 flex-none'),
          h('span', { className: 'min-w-0' }, [h('b', { text: 'Void.' }), ` ${inv.voidReason} The number is kept and never reused; its time entries were released.`]),
        ]));
      }
      parts.push(heading('Payments'), payments, note('An issued invoice never changes. A mistake is voided and a new invoice issued.'));
    }
    parts.push(heading('History'), history);
    dlg.setBody(parts);

    const left = 'mr-auto text-destructive phone:mr-0';
    dlg.setFooter((draft ? [
      may('delete') ? button({ label: 'Delete Draft', icon: 'trash-2', variant: 'ghost', className: left, onClick: () => deleteDraft() }) : null,
      button({ label: 'Preview', icon: 'eye', variant: 'blue', onClick: print }),
      may('approve') ? button({ label: 'Issue', icon: 'file-check-2', variant: 'primary', onClick: () => issue() }) : null,
    ] : isVoid ? [
      button({ label: 'Close', onClick: () => dlg.close() }),
      button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: print }),
    ] : [
      may('approve') ? button({ label: 'Void', icon: 'ban', variant: 'ghost', className: left, onClick: () => voidIt() }) : null,
      button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: print }),
      may('edit') ? button({ label: 'E-mail Invoice', icon: 'mail', onClick: () => emailIt() }) : null,
      may('edit') && inv.totals.balance > 0 ? button({ label: 'Record Payment', icon: 'banknote', variant: 'primary', onClick: () => recordPayment() }) : null,
    ]).filter(Boolean));
  }

  // ---- a draft
  const removeLine = (l) => act(api.del(url(id, `/lines/${encodeURIComponent(l.key)}`)), l.kind === 'time' ? 'Line removed; its time entries are released.' : 'Line removed.');

  function openEntries(line) {
    const entries = openDialog({ title: 'Time on This Line', size: 'lg' });
    const list = pagedTable({
      url: url(id, `/lines/${encodeURIComponent(line.key)}/entries`),
      head: () => [th('Entry', 'phone:px-2.5'), th('Time', 'w-24 text-right phone:w-20 phone:px-2'), thHidden('Remove', 'w-12 phone:w-11 phone:px-0')],
      row: (e) => h('tr', { className: 'border-t border-border/70', dataset: { entry: e.id } }, [
        cell('min-w-0 px-4 py-2.5 phone:px-2.5', [h('span', { className: 'block', text: dmy(e.date) }), small([e.task, e.note].filter(Boolean).join(' · '), 'truncate')]),
        cell('px-4 py-2.5 text-right font-mono phone:px-2', hm(e.minutes)),
        cell('px-1 text-center phone:px-0', button({
          icon: 'x', variant: 'ghost', ariaLabel: 'Remove entry',
          onClick: async () => {
            if (!(await act(api.del(url(id, `/time/${e.id}`)), 'Entry removed from the draft and released.'))) { entries.close(); return; }
            // the line keeps its key while it has time at this rate; without any, its list closes
            if (inv.lines.some((l) => l.key === line.key)) list.reload(); else entries.close();
          },
        })),
      ]),
    });
    entries.setBody([h('p', { className: 'mb-3 text-sm text-muted-foreground', text: `${line.description}. Removing an entry releases it for another invoice.` }), list]);
    entries.setFooter([button({ label: 'Close', onClick: () => entries.close() })]);
  }

  function addFixedLine() {
    formDialog({
      title: 'Add Fixed Line',
      form: formOf('grid grid-cols-2 gap-4 phone:grid-cols-1', [
        field({ label: 'Description *', className: 'col-span-2 phone:col-span-1', control: textInput({ name: 'description', maxlength: '500' }) }),
        field({ label: 'Quantity *', control: textInput({ name: 'quantity', value: '1', inputmode: 'numeric', maxlength: '7' }) }),
        field({ label: `Unit Price (${inv.currency}) *`, control: textInput({ name: 'unitPrice', placeholder: '0.00', inputmode: 'decimal', maxlength: '20' }), hint: 'Two decimals at most.' }),
      ]),
      label: 'Add Line', iconName: 'plus',
      send: (f) => api.post(url(id, '/lines'), { description: val(f, 'description'), quantity: val(f, 'quantity'), unitPrice: val(f, 'unitPrice') }),
      onDone: (n) => { changed(n); toast('Line added.'); },
    });
  }

  async function deleteDraft() {
    const ok = await confirmDialog({ title: 'Delete Draft', message: 'Delete this draft? Its time entries are released for another invoice. A draft has no number, so none is lost.', confirmLabel: 'Delete Draft', icon: 'trash-2', danger: true });
    if (!ok) return;
    try {
      await api.del(url(id));
      dlg.close('deleted');
      toast('Draft deleted.');
      onChanged();
    } catch (err) { toast(err.message || 'Could not delete the draft.', 'error'); }
  }

  async function issue() {
    // the figures as they are now: a rate or a setting may have changed since the dialog opened
    try { inv = (await api.get(url(id))).data; draw(); } catch (err) { toast(err.message, 'error'); return; }
    if (inv.status !== 'draft') return;
    if (!inv.lines.length) { toast('A draft with no lines cannot be issued.', 'error'); return; }
    if (inv.issue.noRate) { toast('Some time has no rate: the draft names it. Add a rate, then issue.', 'error'); return; }
    const total = inv.totals.total;
    const ok = await confirmDialog({
      title: 'Issue Invoice',
      message: `Issue it as ${inv.issue.number} for ${formatMoney(total, inv.currency)}, dated ${dmy(inv.issue.date)} and due ${dmy(inv.issue.dueDate)}? Once issued it never changes: a mistake is voided and a new invoice issued.`,
      confirmLabel: 'Issue', icon: 'file-check-2',
    });
    if (ok) await act(api.post(url(id, '/issue'), { expectedTotal: total }), () => `${inv.number} issued. Record the payment when it arrives, or e-mail it to the client.`);
  }

  // ---- issued
  function voidIt() {
    formDialog({
      title: `Void ${inv.number}`, size: 'sm',
      intro: h('p', { className: 'mb-3 text-sm text-muted-foreground', text: 'It keeps its number and lines, shows VOID, takes no more payments, and releases its time entries for a new invoice.' }),
      form: formOf('grid gap-4', [field({ label: 'Reason *', control: textArea({ name: 'reason' }) })]),
      label: 'Void Invoice', iconName: 'ban', danger: true,
      send: (f) => api.post(url(id, '/void'), { reason: val(f, 'reason') }),
      onDone: (n) => { changed(n); toast(`${n.number} voided.`); },
    });
  }

  async function emailIt() {
    if (!inv.email) { toast('This client has no invoice e-mail: add it on Rates and Billing Details.', 'warning'); return; }
    const to = inv.email;
    const ok = await confirmDialog({
      title: 'E-mail Invoice',
      message: h('p', { className: 'text-sm leading-relaxed' }, [`Send ${inv.number} as a PDF to `, h('b', { className: '[overflow-wrap:anywhere]', text: to }), ', from the company mailbox? It is recorded who sent it, when and to which address.']),
      confirmLabel: to.length <= 34 ? `Send to ${to}` : 'Send', icon: 'mail',
    });
    if (!ok) return;
    toast(`Sending ${inv.number}...`, 'info');
    try {
      await api.post(url(id, '/email'), { to });
      toast(`${inv.number} sent to ${to}.`);
      history.reload({ first: true });
    } catch (err) {
      toast(err.message || 'The invoice could not be sent.', 'error');
      if (err.code === 'ADDRESS_CHANGED') await api.get(url(id)).then((r) => changed(r.data)).catch(() => {});
    }
  }

  async function recordPayment() {
    let options;
    try { options = optionsWithHeld(await getLookups(), 'paymentMethods', null); } catch (err) { toast(err.message, 'error'); return; }
    const b = inv.totals.balance;
    formDialog({
      title: `Record Payment: ${inv.number}`, size: 'sm',
      form: formOf('grid gap-4', [
        field({ label: 'Date *', control: dateInput('date', inv.today) }),
        field({ label: `Amount (${inv.currency}) *`, control: textInput({ name: 'amount', value: toInput(b), inputmode: 'decimal', maxlength: '20' }), hint: `The balance is ${formatMoney(b, inv.currency)}: a payment can be no more.` }),
        field({ label: 'Method *', control: selectInput({ name: 'methodId', options, value: options.length ? options[0].value : '', placeholder: null }) }),
        field({ label: 'Reference', optional: true, control: textInput({ name: 'reference', maxlength: '100' }) }),
      ]),
      label: 'Record Payment', iconName: 'banknote',
      send: (f) => {
        const date = readDate(f, 'date');
        return date ? api.post(url(id, '/payments'), { date, amount: val(f, 'amount'), methodId: val(f, 'methodId'), reference: val(f, 'reference') }) : null;
      },
      onDone: (n) => { changed(n); toast(`Payment recorded: the invoice is ${n.stateLabel}.`); },
    });
  }

  function removePayment(y) {
    formDialog({
      title: 'Remove Payment', size: 'sm',
      intro: h('p', { className: 'mb-3 text-sm text-muted-foreground', text: `${formatMoney(y.amount, inv.currency)} of ${dmy(y.date)}. Only a wrong payment is removed. The reason is kept in the Audit Trail.` }),
      form: formOf('grid gap-4', [field({ label: 'Reason *', control: textArea({ name: 'reason', rows: 2 }) })]),
      label: 'Remove Payment', iconName: 'trash-2', danger: true,
      send: (f) => api.del(url(id, `/payments/${y.id}`), { body: { reason: val(f, 'reason') } }),
      onDone: (n) => { changed(n); toast('Payment removed.'); },
    });
  }

  draw();
  return dlg;
}

// ---------------------------------------------------------------------------------------------------- Add Time

/**
 * One table: a header row per person (tick, name, hours × rate, amount) with their entries under it, 10 entries a page.
 * Everything starts ticked, on every page; a person's hours and amount follow the ticks.
 */
function openAddTime(inv, { onAdded }) {
  const cur = inv.currency;
  const off = new Set(); // the entries unticked, whatever page is on show
  let people = [];
  const dlg = openDialog({ title: 'Add Time', size: 'lg' });
  const add = button({ label: 'Add to Invoice', icon: 'plus', variant: 'primary', disabled: true, onClick: () => submit() });
  const chosen = () => people.flatMap((p) => p.entries).filter((e) => !off.has(e.id));

  /** A person's ticked time as its lines: a project and rate each. */
  function partsOf(p) {
    const parts = new Map();
    p.entries.filter((e) => !off.has(e.id)).forEach((e) => {
      const key = `${e.projectId}-${e.rate}`;
      const x = parts.get(key) || { project: e.projectName, rate: e.rate, minutes: 0 };
      x.minutes += e.minutes;
      parts.set(key, x);
    });
    return [...parts.values()];
  }
  const tick = (label, checked, some, onChange) => {
    const box = h('input', { type: 'checkbox', className: 'h-4 w-4 accent-primary', 'aria-label': label, onChange: (e) => onChange(e.target.checked) });
    box.checked = checked;
    box.indeterminate = some;
    return box;
  };

  function personRow(p, redraw) {
    const parts = partsOf(p);
    const minutes = parts.reduce((a, x) => a + x.minutes, 0);
    const noRate = parts.some((x) => x.rate === null);
    const amount = parts.reduce((a, x) => a + (x.rate === null ? 0 : amountFor(x.minutes, x.rate)), 0);
    const n = p.entries.filter((e) => !off.has(e.id)).length;
    return h('tr', { className: 'bg-subtle', dataset: { person: p.person.id } }, [
      cell('px-3 py-2.5 phone:px-2', tick(`Include everything of ${p.person.fullName}`, n === p.entries.length, n > 0 && n < p.entries.length, (on) => { p.entries.forEach((e) => (on ? off.delete(e.id) : off.add(e.id))); redraw(); })),
      cell('px-3 py-2.5 phone:px-2.5', [
        personLine(p.person, 'font-semibold'),
        ...(parts.length ? parts.map((x) => h('span', { className: 'mt-0.5 block text-xs text-muted-foreground' }, [
          inv.project ? null : `${x.project}: `,
          ...(x.rate === null ? [`${hoursText(x.minutes)}, `, h('b', { className: 'text-error', text: 'no rate' }), ': this stops Issue until one is set'] : [`${hoursText(x.minutes)} × ${formatMoney(x.rate, cur)}/h`]),
        ])) : [small('Nothing ticked')]),
      ]),
      cell('px-3 py-2.5 text-right align-top font-mono font-semibold phone:hidden', hm(minutes)),
      cell('px-3 py-2.5 text-right align-top phone:px-2', [noRate && !amount ? na() : money(amount, cur, 'font-semibold phone:text-xs'), h('span', { className: 'block font-mono text-xs font-semibold text-muted-foreground desk:hidden', text: hm(minutes) })]),
    ]);
  }

  const list = pagedTable({
    url: url(inv.id, '/time'),
    dataset: { addTime: '' },
    empty: emptyState({ icon: 'timer', title: 'No Billable Time', text: 'Nothing in this period is waiting to be invoiced.' }),
    head: () => [thHidden('Include', 'w-11 px-3 phone:w-9 phone:px-2'), th('Person and Entries', 'px-3 phone:px-2.5'), th('Time', 'w-20 px-3 text-right phone:hidden'), th('Amount', 'w-44 px-3 text-right phone:w-[8.5rem] phone:px-2')],
    onLoaded: (res) => { people = res.summary.people; sync(); },
    body: (entries) => people.filter((p) => entries.some((e) => e.personId === p.person.id)).map((p) => {
      const body = h('tbody', { className: 'border-t border-border/70' });
      const redraw = () => {
        body.replaceChildren(personRow(p, redraw), ...entries.filter((e) => e.personId === p.person.id).map((e) => h('tr', { className: 'border-t border-border/50', dataset: { entry: e.id } }, [
          cell('px-3 py-2 phone:px-2', tick('Include this entry', !off.has(e.id), false, (on) => { if (on) off.delete(e.id); else off.add(e.id); redraw(); })),
          cell('min-w-0 px-3 py-2 phone:px-2.5', [h('span', { className: 'block', text: dmy(e.date) }), small([inv.project ? null : e.project.name, e.task, e.note].filter(Boolean).join(' · '), 'truncate')]),
          cell('px-3 py-2 text-right font-mono phone:hidden', hm(e.minutes)),
          cell('px-3 py-2 text-right font-mono phone:px-2', h('span', { className: 'desk:hidden', text: hm(e.minutes) })),
        ])));
        sync();
      };
      redraw();
      return body;
    }),
  });
  const count = h('p', { className: 'mt-3 text-sm font-medium', dataset: { chosen: '' } });
  function sync() {
    const c = chosen();
    add.disabled = !c.length;
    count.textContent = people.length ? `${c.length} of ${people.reduce((a, p) => a + p.entries.length, 0)} entries ticked, ${hoursText(c.reduce((a, e) => a + e.minutes, 0))}.` : '';
  }

  dlg.setBody([
    h('p', { className: 'mb-3 text-sm text-muted-foreground', text: `${inv.client.name}${inv.project ? ` · ${inv.project.name}` : ''}: billable entries from ${dmy(inv.period.from)} to ${dmy(inv.period.to)} on no invoice.` }),
    list, count,
    note('Rates: the project\'s rate for the person, then the project\'s, then the client\'s, then the default. An entry with no rate stops Issue and is named.'),
  ]);
  dlg.setFooter([button({ label: 'Cancel', onClick: () => dlg.close() }), add]);

  async function submit() {
    const ids = chosen().map((e) => e.id);
    add.disabled = true;
    try {
      const res = await api.post(url(inv.id, '/time'), { entryIds: ids });
      dlg.close('added');
      onAdded(res.data, ids.length);
    } catch (err) {
      toast(err.message || 'Could not add the time.', 'error');
      off.clear();
      list.reload({ first: true });
    }
  }
}
