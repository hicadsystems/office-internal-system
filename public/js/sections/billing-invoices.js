/*
 * billing-invoices (WP11): the Invoices page (billing.invoices), drawn to the demo (docs/design/demo/85-billing.js:
 * viewInvoices).
 *
 *   mountInvoices(outlet, { info, query })   #billing/invoices; ?filter=outstanding | overdue (the dashboard's links) shows a
 *                                            strip with Clear Filter; ?open=<id> opens an invoice
 *
 * One summary strip (Outstanding, Overdue, Paid This Month: over every invoice, whatever the filters), the filters (client,
 * status, year) and a search, and a table at every width (never cards), 10 a page: drafts first, then the newest. A row opens
 * the invoice's dialog (billing-invoice.js). Print is the billing report for the filters on show.
 * Export (the invoices) and Export Payments (every payment of those invoices) are WP12's, Excel or CSV, as filtered.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate as dmy } from '../core/dates.js';
import { h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { emptyState } from '../ui/empty-state.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { summaryStrip } from '../ui/summary-strip.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { exportButton } from '../ui/export-dialog.js';
import { rowTooltip } from './admin-common.js';
import { formatMoney, money, statusPill, na, STATES } from './billing-common.js';
import { openInvoice, openNewInvoice } from './billing-invoice.js';

const FILTERS = { outstanding: 'Outstanding: issued invoices with a balance', overdue: 'Overdue invoices' };

export async function mountInvoices(outlet, { info, query = {} } = {}) {
  const filter = FILTERS[query.filter] ? query.filter : '';
  let meta;
  try {
    meta = (await api.get('/api/billing/invoices/meta')).data;
  } catch (err) {
    outlet.replaceChildren(card({ body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The invoices could not be loaded.' }), padded: false }));
    return null;
  }
  const figures = (s) => [
    { label: 'Outstanding', value: s ? formatMoney(s.outstanding, s.currency) : '--' },
    { label: 'Overdue', value: s ? formatMoney(s.overdue, s.currency) : '--', tone: 'text-error' },
    { label: 'Paid This Month', value: s ? formatMoney(s.paidThisMonth, s.currency) : '--', tone: 'text-success' },
  ];
  const strip = summaryStrip(figures(null));
  const tb = toolbar({
    search: { placeholder: 'Search by number or client', name: 'q' },
    filters: [
      { name: 'clientId', label: 'Client', options: meta.clients.map((c) => ({ value: c.id, label: c.name })), placeholder: 'All Clients', width: 'w-48' },
      { name: 'status', label: 'Status', options: Object.entries(STATES).map(([value, [label]]) => ({ value, label })), placeholder: 'All Statuses', width: 'w-44' },
      { name: 'year', label: 'Year', options: meta.years.map(String), placeholder: 'All Years', width: 'w-36' },
    ],
    noun: ['invoice', 'invoices'],
    onChange: () => lv.reload({ resetPage: true }),
  });
  const params = (extra = {}) => {
    const qs = new URLSearchParams(extra);
    Object.entries({ ...tb.values(), filter }).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return qs;
  };
  const changed = () => lv.reload();
  const newInvoice = () => button({ label: 'New Invoice', icon: 'plus', variant: 'primary', onClick: () => openNewInvoice({ onChanged: changed }) });

  let summary = null; // the figures the list's response carries beside its page
  const overdue = (x) => x.state === 'overdue';
  const lv = listView({
    columns: [
      {
        key: 'number', label: 'Invoice', w: 'w-[15%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[23%] phone:w-[34%]',
        render: (x) => [
          h('b', { className: 'font-mono font-semibold phone:text-xs', text: x.number || 'Draft' }),
          h('span', { className: 'block truncate text-xs text-muted-foreground [@media(min-width:1101px)]:hidden', text: x.client.name }),
        ],
      },
      { key: 'client', label: 'Client', w: 'w-[21%]', phone: false, narrow: false, render: (x) => x.client.name },
      { key: 'issued', label: 'Issued', w: 'w-[10.5%]', phone: false, narrow: false, render: (x) => (x.issueDate ? dmy(x.issueDate) : na()) },
      { key: 'due', label: 'Due', w: 'w-[10.5%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[14%]', phone: false, render: (x) => (x.dueDate ? h('span', { className: overdue(x) ? 'font-semibold text-error' : '', text: dmy(x.dueDate) }) : na()) },
      { key: 'state', label: 'Status', w: 'w-[11%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[14%] phone:w-[24%]', render: (x) => statusPill(x.state) },
      { key: 'total', label: 'Total', w: 'w-[16%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[24%] phone:w-[37%]', right: true, render: (x) => money(x.total, x.currency, `phone:text-xs ${x.state === 'void' ? 'text-muted-foreground line-through' : 'font-semibold'}`) },
      { key: 'balance', label: 'Balance', w: 'w-[16%] [@media(min-width:761px)_and_(max-width:1100px)]:w-[25%]', right: true, phone: false, render: (x) => (x.balance === null ? na() : money(x.balance, x.currency, overdue(x) ? 'font-semibold text-error' : '')) },
    ],
    load: async ({ page }) => {
      const res = await api.get(`/api/billing/invoices?${params({ page: String(page) })}`);
      summary = res.summary;
      return res;
    },
    onPick: (x) => openInvoice(x.id, { onChanged: changed }),
    empty: { icon: 'receipt', title: 'No Invoices to Show', text: 'Draft one from a client\'s logged time, or change the filters.' },
    onLoaded: ({ meta: m, error }) => { tb.setCount(m.total); strip.update(figures(error ? null : summary)); },
  });
  rowTooltip(lv.el);

  const exports = [
    exportButton({ what: 'Invoices', columns: 'Number, client, project, status, issued, due, currency, total, paid, balance', url: () => `/api/billing/invoices/export?${params()}` }),
    exportButton({ label: 'Export Payments', what: 'Payments', columns: 'Invoice, date, currency, amount, method, reference', url: () => `/api/billing/invoices/payments/export?${params()}` }),
  ];
  const report = () => {
    const { year } = tb.values();
    openPdfPreview({ url: `/api/billing/invoices/print?${params()}`, title: `Billing Report${year ? `: ${year}` : ''}`, filename: 'OIS_billing_report.pdf' });
  };
  outlet.replaceChildren(...[
    pageHeader({
      title: info ? info.title : 'Invoices',
      subtitle: info ? info.subtitle : '',
      actions: [button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: report }), ...exports, can('billing.invoices', 'add') ? newInvoice() : null].filter(Boolean),
    }),
    filter ? h('div', { className: 'mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-info/30 bg-info-soft px-3.5 py-2.5 text-sm text-info', role: 'status', dataset: { filterStrip: filter } }, [
      icon('funnel', 'icon flex-none'),
      h('span', { className: 'min-w-0 flex-1' }, [h('b', { text: 'Filtered:' }), ` ${FILTERS[filter]}`]),
      h('a', { href: '#billing/invoices', className: 'font-semibold underline', text: 'Clear Filter' }),
    ]) : null,
    strip, tb.el, lv.el,
  ].filter(Boolean));
  if (/^\d+$/.test(query.open || '')) openInvoice(query.open, { onChanged: changed });
  return null;
}
