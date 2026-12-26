/*
 * billing-rates (WP11): Rates and Billing Details (billing.rates), drawn to the demo (docs/design/demo/85-billing.js:
 * viewRates, openRates).
 *
 *   mountRates(outlet, { info, query })   #billing/rates; ?open=<clientId> opens a client
 *
 * A table of every client at every width, 10 a page: its invoice e-mail, the client's rate in force today, how many project
 * and person rates are in force, and when a rate last started; "Not set" where there is none. A row opens the client's
 * dialog: the bill-to text and e-mail, and every rate with its history; Edit Details (Add Details without any) and Add Rate.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate as dmy, parseDisplayDate, wireDateField } from '../core/dates.js';
import { h } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { pageHeader } from '../ui/page-header.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { pill } from '../ui/pill.js';
import { field, textInput, selectInput, setFieldError, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { listView } from '../ui/list-view.js';
import { toast } from '../ui/toast.js';
import { rowTooltip } from './admin-common.js';
import { money, na, notSet, th, textArea, val, pagedTable } from './billing-common.js';

const perHour = () => h('span', { className: 'text-xs text-muted-foreground', text: '/h' });
const STATUS = { current: ['Current', 'success'], ended: ['Ended', 'muted'], upcoming: ['Upcoming', 'info'] };

export async function mountRates(outlet, { info, query = {} } = {}) {
  let currency = '';
  const lv = listView({
    columns: [
      { key: 'name', label: 'Client', w: 'w-[22%] phone:w-[56%]', render: (r) => h('b', { className: 'font-semibold', text: r.name }) },
      { key: 'email', label: 'Invoice E-mail', w: 'w-[24%]', phone: false, render: (r) => r.email || notSet() },
      { key: 'rate', label: 'Client Rate', w: 'w-[19%] phone:w-[44%]', right: true, render: (r) => (r.clientRate === null ? notSet() : [money(r.clientRate, currency, 'font-semibold'), perHour()]) },
      { key: 'inForce', label: 'Project and Person Rates', w: 'w-[22%]', phone: false, render: (r) => (r.inForce ? `${r.inForce} in force` : h('span', { className: 'text-muted-foreground', text: 'None' })) },
      { key: 'changed', label: 'Changed', w: 'w-[13%]', phone: false, render: (r) => (r.changed ? dmy(r.changed) : na()) },
    ],
    load: async ({ page }) => {
      const res = await api.get(`/api/billing/rates?page=${page}`);
      currency = res.summary.currency;
      return res;
    },
    onPick: (r) => openClient(r.id, { onChanged: () => lv.reload() }),
    empty: { icon: 'landmark', title: 'No Clients Yet', text: 'Add a client first; its billing details and rates are kept here.' },
  });
  rowTooltip(lv.el);
  outlet.replaceChildren(
    pageHeader({ title: info ? info.title : 'Rates and Billing Details', subtitle: info ? info.subtitle : '' }),
    lv.el,
    h('p', { className: 'mt-3 text-sm text-muted-foreground' }, [icon('info', 'icon mr-1 inline'), 'Client Rate is the rate in force today. A new rate starts on a date; the old one keeps its history and still prices the time before it.'])
  );
  if (/^\d+$/.test(query.open || '')) openClient(query.open, { onChanged: () => lv.reload() });
  return null;
}

async function openClient(id, { onChanged }) {
  let c;
  try {
    c = (await api.get(`/api/billing/rates/${id}`)).data;
  } catch (err) {
    toast(err.message || 'Could not open the client.', 'error');
    return;
  }
  const appliesTo = (r) => (r.person ? `${r.person.fullName} on ${r.project.name}` : r.project ? `Everyone on ${r.project.name}` : 'The client\'s rate');
  const face = (r) => (r.person ? avatar({ person: r.person, size: 'xs', className: 'h-6 w-6 flex-none text-2xs' }) : r.project ? avatar({ project: r.project, size: 'xs', className: 'h-6 w-6 flex-none text-2xs' }) : null);
  const rates = pagedTable({
    url: `/api/billing/rates/${id}/rates`,
    dataset: { clientRates: '' },
    empty: 'No rates yet. Until one is added or a default rate is set, an entry for this client has no rate and stops Issue.',
    head: () => [th('Applies To', 'phone:px-2.5'), th('Rate per Hour', 'w-44 text-right phone:w-[8.5rem] phone:px-1.5'), th('From', 'w-28 phone:hidden'), th('To', 'w-28 phone:hidden'), th('Status', 'w-28 phone:hidden')],
    row: (r) => h('tr', { className: 'border-t border-border/70 align-top', dataset: { rate: r.id } }, [
      h('td', { className: 'px-4 py-2.5 phone:px-2.5' }, [
        h('span', { className: 'flex min-w-0 items-start gap-2' }, [face(r), h('span', { className: 'min-w-0', text: appliesTo(r) })]),
        h('span', { className: 'block text-xs text-muted-foreground desk:hidden', text: `From ${dmy(r.from)}${r.to ? ` to ${dmy(r.to)}` : ''}` }),
        h('span', { className: 'mt-1 block desk:hidden' }, pill(...STATUS[r.status])),
      ]),
      h('td', { className: 'px-4 py-2.5 text-right phone:px-1.5' }, [money(r.rate, c.currency, r.status === 'ended' ? 'text-muted-foreground' : 'font-semibold'), perHour()]),
      h('td', { className: 'px-4 py-2.5 phone:hidden', text: dmy(r.from) }),
      h('td', { className: 'px-4 py-2.5 phone:hidden' }, r.to ? dmy(r.to) : na()),
      h('td', { className: 'px-4 py-2.5 phone:hidden' }, pill(...STATUS[r.status])),
    ]),
  });
  const dlg = openDialog({ title: c.name, size: 'xl' }); // one size up from the demo: the avatars need the room
  const edit = can('billing.rates', 'edit');
  function draw() {
    const d = c.details;
    dlg.setBody([
      facts([
        ['Bill To', d ? h('span', { className: 'whitespace-pre-line', text: d.billTo }) : notSet()],
        ['Invoice E-mail', d ? d.email : notSet()],
      ]),
      h('h3', { className: 'mb-2 mt-5 text-sm font-semibold', text: 'Rates' }),
      rates,
      h('p', { className: 'mt-3 text-xs text-muted-foreground', text: 'The most specific rate in force on an entry\'s date prices it: the person\'s on the project, then the project\'s, then the client\'s, then the default.' }),
    ]);
    dlg.setFooter([
      button({ label: 'Close', onClick: () => dlg.close() }),
      edit ? button({ label: d ? 'Edit Details' : 'Add Details', icon: d ? 'pencil' : 'plus', onClick: () => editDetails() }) : null,
      edit ? button({ label: 'Add Rate', icon: 'plus', variant: 'primary', onClick: () => addRate() }) : null,
    ].filter(Boolean));
  }

  /** A form over the client's dialog; `send(form)` returns the request, or null when a field was wrong. */
  function form({ title, body, className, label, iconName, send, done }) {
    const f = h('form', { className, novalidate: true, autocomplete: 'off' }, body);
    const sub = openDialog({ title, size: 'md', body: f });
    const save = button({ label, icon: iconName, variant: 'primary', onClick: () => submit() });
    sub.setFooter([button({ label: 'Cancel', onClick: () => sub.close() }), save]);
    f.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    async function submit() {
      if (save.disabled) return;
      clearFieldErrors(f);
      const p = send(f);
      if (!p) return;
      save.disabled = true;
      try {
        c = (await p).data;
        sub.close('saved');
        draw();
        rates.reload({ first: true });
        toast(done(c));
        onChanged();
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(f, err.fields);
        toast(err.message || 'Could not save.', 'error');
      }
    }
  }

  const editDetails = () => form({
    title: 'Billing Details',
    className: 'grid gap-4',
    body: [
      field({ label: 'Bill-To Text *', control: textArea({ name: 'billTo', value: c.details ? c.details.billTo : '', rows: 4, maxlength: 1000 }), hint: 'Printed on the invoice as written.' }),
      field({ label: 'Invoice E-mail *', control: textInput({ name: 'email', type: 'email', value: c.details ? c.details.email : '', maxlength: '150' }) }),
    ],
    label: 'Save', iconName: 'check',
    send: (f) => api.put(`/api/billing/rates/${id}/details`, { billTo: val(f, 'billTo'), email: val(f, 'email') }),
    done: () => 'Billing details saved.',
  });

  const addRate = () => form({
    title: 'Add Rate',
    className: 'grid grid-cols-2 gap-4 phone:grid-cols-1',
    body: [
      field({ label: 'Applies To *', className: 'col-span-2 phone:col-span-1', control: selectInput({ name: 'appliesTo', options: c.scopes, value: 'client', placeholder: null }) }),
      field({ label: `Hourly Rate (${c.currency}) *`, control: textInput({ name: 'rate', placeholder: '0.00', inputmode: 'decimal', maxlength: '20' }) }),
      field({ label: 'Valid From *', control: wireDateField(textInput({ name: 'from', value: dmy(c.today), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' })), hint: 'The same day as a rate already there corrects that rate.' }),
    ],
    label: 'Add Rate', iconName: 'plus',
    send: (f) => {
      const from = parseDisplayDate(val(f, 'from'));
      if (!from) { setFieldError(f, 'from', from === '' ? 'Enter the day it starts.' : 'Enter a real date (dd/mm/yyyy).'); return null; }
      return api.post(`/api/billing/rates/${id}/rates`, { appliesTo: val(f, 'appliesTo'), rate: val(f, 'rate'), from });
    },
    done: (r) => (r.corrected ? 'Rate corrected.' : 'Rate added.'),
  });

  draw();
}
