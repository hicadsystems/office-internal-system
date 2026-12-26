/*
 * billing-common (WP11): what the Invoices page, an invoice's dialog and Rates and Billing Details share, drawn to the demo
 * (docs/design/demo/85-billing.js).
 *
 *   formatMoney(minor, currency)   'NGN 1,250.50'; money(minor, currency, cls) the same as a node that never wraps
 *   toInput(minor)                 '1250.50', to fill an amount field
 *   amountFor(minutes, rate)       minutes × rate ÷ 60, rounded once, half up (Add Time's running amounts; the server decides)
 *   hoursText(m), hm(m)            '4h 00m' and '4:00'
 *   statusPill(state)              an invoice's state as its pill
 *   pagedTable({ url, head, row, empty })   a table in a dialog, 10 rows a page from the server; .reload({ first })
 *   textArea({ name, value, rows }) and val(form, name)
 *
 * Amounts are whole minor units in every answer: never a float, on the screen either.
 */
import { api } from '../core/api.js';
import { h, cx, toNodes } from '../ui/html.js';
import { INPUT, TH } from '../ui/classes.js';
import { pager } from '../ui/pager.js';
import { pill } from '../ui/pill.js';

const pad = (n) => String(n).padStart(2, '0');

export function formatMoney(minor, currency) {
  const a = Math.abs(minor);
  return `${currency} ${minor < 0 ? '-' : ''}${Math.floor(a / 100).toLocaleString('en-GB')}.${pad(a % 100)}`;
}
export const money = (minor, currency, className = '') => h('span', { className: cx('whitespace-nowrap tabular-nums', className), text: formatMoney(minor, currency) });
export const toInput = (minor) => `${Math.floor(minor / 100)}.${pad(minor % 100)}`;
export const amountFor = (minutes, rate) => Number((BigInt(minutes) * BigInt(rate) + 30n) / 60n);
export const hm = (minutes) => `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
export const hoursText = (minutes) => `${Math.floor(minutes / 60)}h ${pad(minutes % 60)}m`;

export const STATES = {
  draft: ['Draft', 'muted'], issued: ['Issued', 'info'], part_paid: ['Part Paid', 'warning'], paid: ['Paid', 'success'], overdue: ['Overdue', 'error'], void: ['Void', 'error'],
};
export const statusPill = (state) => pill(...(STATES[state] || STATES.draft));

export const na = () => h('span', { className: 'text-muted-foreground', text: 'N/A' });
export const notSet = () => h('span', { className: 'font-normal text-muted-foreground', text: 'Not set' });

export const TABLE_BOX = 'overflow-hidden rounded-card border border-border/70';
export const th = (label, className = '') => h('th', { className: cx(TH, className), scope: 'col', text: label });
export const thHidden = (label, className = '') => h('th', { className: cx(TH, className), scope: 'col' }, h('span', { className: 'sr-only', text: label }));

export function textArea({ name, value = '', rows = 3, maxlength = 500 }) {
  const t = h('textarea', { name, rows: String(rows), maxlength: String(maxlength), className: cx(INPUT, 'phone:h-auto') });
  t.value = value;
  return t;
}
export const val = (form, name) => { const el = form.querySelector(`[name="${name}"]`); return el ? el.value : ''; };

/** `row(item)` gives the row's element; `body(items, res)` instead gives every tbody (Add Time's groups). */
export function pagedTable({ url, head, row = null, body = null, empty = 'Nothing yet.', onLoaded = () => {}, dataset = {} }) {
  let page = 1;
  const table = h('div');
  const bar = pager({ onPage: (n) => { page = n; load(); } });
  const el = h('div', { dataset });
  async function load() {
    let res;
    try {
      res = await api.get(`${url}${url.includes('?') ? '&' : '?'}page=${page}`);
    } catch (err) {
      el.replaceChildren(h('p', { className: 'text-sm text-error', role: 'alert', text: err.message || 'Could not load this list.' }));
      return;
    }
    const { data, meta } = res;
    if (!data.length && page > 1) { page = Math.max(1, meta.totalPages); if (page < meta.page) { await load(); return; } }
    onLoaded(res);
    if (!data.length) { el.replaceChildren(...toNodes(typeof empty === 'string' ? h('p', { className: 'text-sm text-muted-foreground', text: empty }) : empty)); return; }
    table.replaceChildren(h('table', { className: 'w-full table-fixed text-sm' }, [h('thead', {}, h('tr', {}, head())), ...(body ? body(data, res) : [h('tbody', {}, data.map(row))])]));
    bar.update(meta);
    bar.classList.toggle('hidden', meta.totalPages <= 1);
    el.replaceChildren(h('div', { className: TABLE_BOX }, [table, bar]));
  }
  el.reload = ({ first = false } = {}) => { if (first) page = 1; return load(); };
  el.ready = load();
  return el;
}
