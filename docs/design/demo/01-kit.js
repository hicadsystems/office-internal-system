/*
 * The demo's kit: the same parts as public/js/ui/ (docs/design/components.md names each one), written as HTML
 * strings for the demo. Every colour is a token class. Text from the data is always escaped.
 */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (name, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;

/* the demo's switches: who is signed in, the state of a page's data, the banners */
const state = {
  role: 'Administrator',     // or 'Developer'
  data: 'normal',            // normal | empty | loading | error
  collapsed: false,
  railOpen: false,
  guide: false,
  fromGuide: false,
};
// actions the later demo files add (merged into ACTIONS by demo/90-boot.js)
const ACTIONS_EXTRA = {};
const me = () => (state.role === 'Administrator' ? USERS[0] : USERS[2]);
const can = (screen, action = 'view') => state.role === 'Administrator' || DEV_GRANTS.has(`${screen}:${action}`);

/* ---- buttons (ui/button.js) ---- */
const BTN = 'inline-flex h-control items-center justify-center gap-1.5 whitespace-nowrap rounded-ctl px-3.5 text-sm font-medium transition-all active:translate-y-px focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/20 disabled:pointer-events-none disabled:opacity-60 phone:h-tap';
const BTN_VARIANT = {
  primary: 'bg-gradient-to-b from-primary to-primary-hover text-primary-foreground shadow-btn hover:brightness-105',
  blue: 'bg-gradient-to-b from-secondary to-secondary-hover text-secondary-foreground shadow-btn hover:brightness-105',
  danger: 'bg-gradient-to-b from-destructive to-destructive-hover text-destructive-foreground shadow-btn hover:brightness-105',
  outline: 'border border-input bg-background text-foreground shadow-sm hover:bg-subtle',
  ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
};
function button(label, { icon, variant = 'outline', act, data = {}, cls = '', aria, href, disabled } = {}) {
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  const inner = `${icon ? ic(icon) : ''}${label ? `<span>${esc(label)}</span>` : ''}`;
  const c = `${BTN} ${BTN_VARIANT[variant]} ${label ? '' : 'w-control px-0 phone:w-tap'} ${cls}`;
  const a = aria || (label ? '' : '');
  if (href) return `<a href="${esc(href)}" class="${c}"${a ? ` aria-label="${esc(a)}"` : ''}${attrs}>${inner}</a>`;
  return `<button type="button" class="${c}"${act ? ` data-act="${act}"` : ''}${attrs}${a ? ` aria-label="${esc(a)}"` : ''}${disabled ? ' disabled' : ''}>${inner}</button>`;
}

/* ---- pills (ui/pill.js): a colour token name to its soft fill ---- */
const TONE = {
  success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning', info: 'bg-info-soft text-info',
  error: 'bg-error-soft text-error', brand: 'bg-brand/10 text-brand', muted: 'bg-muted text-muted-foreground', neutral: 'bg-muted text-muted-foreground',
};
const PILL = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-2xs font-semibold';
const pill = (text, tone = 'neutral', icon) => `<span class="${PILL} ${TONE[tone] || TONE.neutral}">${icon ? ic(icon, 'icon h-3 w-3') : ''}${esc(text)}</span>`;
const statusPill = (p) => { const s = statusOf(p); return pill(s.name, s.color); };
// expiry: red when passed or within 7 days, amber within 30, green beyond (the 30 and 7 day reminders)
function expiryPill(date) {
  if (!date) return pill('N/A', 'muted');
  const n = daysUntil(date);
  if (n < 0) return pill(`Expired ${-n} ${-n === 1 ? 'day' : 'days'} ago`, 'error', 'triangle-alert');
  if (n <= 7) return pill(n === 0 ? 'Expires today' : `${n} ${n === 1 ? 'day' : 'days'} left`, 'error', 'clock');
  if (n <= 30) return pill(`${n} days left`, 'warning', 'clock');
  return pill(fmt(date), 'success');
}

/* ---- surfaces ---- */
const CARD = 'rounded-card border border-border/60 bg-card/80 shadow-card backdrop-blur-md';
const INPUT = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm transition placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-4 focus:ring-ring/15 phone:h-tap';
const LABEL = 'mb-1 block text-xs font-semibold text-muted-foreground';
const TH = 'bg-subtle/70 px-4 py-2.5 text-left text-2xs font-semibold uppercase tracking-wider text-muted-foreground';

const card = (body, { title, actions = '', cls = '', padded = true } = {}) => `<section class="${CARD} min-w-0 ${cls}">${title ? `<header class="flex items-center gap-2 border-b border-border/60 px-4 py-3"><h2 class="min-w-0 flex-1 truncate text-sm font-semibold">${esc(title)}</h2>${actions}</header>` : ''}<div class="${padded ? 'p-4' : ''}">${body}</div></section>`;

function pageHeader(title, subtitle = '', actions = '') {
  return `<div class="mb-4 flex items-start gap-3 phone:mb-3 phone:flex-col phone:items-stretch">
    <div class="min-w-0 flex-1"><h1 class="text-2xl font-bold tracking-tight phone:font-semibold">${esc(title)}</h1>${subtitle ? `<p class="mt-0.5 text-sm text-muted-foreground phone:hidden">${esc(subtitle)}</p>` : ''}</div>
    ${actions ? `<div class="flex flex-none flex-wrap items-center gap-2 phone:[&>*]:flex-1">${actions}</div>` : ''}
  </div>`;
}

/* ---- fields (ui/field.js) ---- */
const field = (label, control, { optional, hint, error, span = '' } = {}) => `<label class="block min-w-0 ${span}"><span class="${LABEL}">${esc(label)}${optional ? ' <span class="font-normal">(Optional)</span>' : ''}</span>${control}${hint ? `<span class="mt-1 block text-xs text-muted-foreground">${esc(hint)}</span>` : ''}${error ? `<span class="mt-1 block text-xs font-medium text-error" role="alert">${esc(error)}</span>` : ''}</label>`;
const input = (name, value = '', { type = 'text', placeholder = '', cls = '', attrs = '' } = {}) => `<input type="${type}" name="${name}" value="${esc(value)}" placeholder="${esc(placeholder)}" class="${INPUT} ${cls}" ${attrs} />`;
const textarea = (name, value = '', rows = 3) => `<textarea name="${name}" rows="${rows}" class="${INPUT}">${esc(value)}</textarea>`;
function select(name, opts, chosen = '', placeholder = '-- Select --') {
  const list = opts.map((o) => (typeof o === 'object' ? o : { value: o, label: o }));
  return `<select name="${name}" class="${INPUT}">${placeholder !== null ? `<option value="">${esc(placeholder)}</option>` : ''}${list.map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(chosen) ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
}
const toggle = (name, on, label) => `<label class="flex items-center gap-3 text-sm"><input type="checkbox" name="${name}" class="peer sr-only"${on ? ' checked' : ''} /><span class="relative h-6 w-11 flex-none rounded-full bg-muted ring-1 ring-input transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-background after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-4 peer-focus-visible:ring-ring/20"></span><span>${esc(label)}</span></label>`;

/* ---- details: label and value on one row with a divider (ui/facts.js), "N/A" when empty ---- */
const facts = (rows) => `<dl class="divide-y divide-border/70">${rows.filter(Boolean).map(([k, v, raw]) => `<div class="flex items-start gap-4 py-2.5 text-sm phone:flex-col phone:gap-0.5"><dt class="w-[38%] max-w-40 flex-none text-muted-foreground phone:w-auto phone:max-w-none phone:text-xs">${esc(k)}</dt><dd class="min-w-0 flex-1 break-words font-medium">${raw ? v : (v === null || v === undefined || v === '' ? '<span class="font-normal text-muted-foreground">N/A</span>' : esc(v))}</dd></div>`).join('')}</dl>`;

/* ---- avatars (ui/avatar.js) ---- */
const avatar = (name, size = 'h-9 w-9 text-xs') => `<span class="flex ${size} flex-none items-center justify-center rounded-full bg-gradient-to-br from-brand-fill to-brand-deep font-semibold text-on-fill shadow-sm ring-2 ring-background">${esc(initials(name))}</span>`;

/* ---- states (ui/empty-state.js): empty, loading, error ---- */
const emptyState = (icon, title, text = '', action = '') => `<div class="flex flex-col items-center gap-3 px-4 py-12 text-center">
  <span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">${ic(icon, 'icon h-7 w-7')}</span>
  <div><p class="font-semibold">${esc(title)}</p>${text ? `<p class="mt-1 max-w-sm text-sm text-muted-foreground">${esc(text)}</p>` : ''}</div>${action}</div>`;
const loadingState = () => `<div class="flex items-center justify-center gap-2 px-4 py-12 text-sm text-muted-foreground" role="status">${ic('loader-circle', 'icon animate-spin')}Loading</div>`;
const errorState = () => emptyState('wifi-off', 'Cannot Reach the Server', 'Check your connection and try again. Nothing on this page was changed.', button('Try Again', { icon: 'refresh-cw', act: 'retry' }));
/** The data part of a page in the demo's chosen state. */
function dataState(normal, empty) {
  if (state.data === 'loading') return loadingState();
  if (state.data === 'error') return errorState();
  if (state.data === 'empty') return empty;
  return normal;
}

/* ---- toasts (ui/toast.js): bottom right, above the bottom bar on a phone; never over a dialog's buttons ---- */
function toast(message, tone = 'success') {
  const t = document.createElement('div');
  const icons = { success: 'circle-check', error: 'circle-alert', info: 'info', warning: 'triangle-alert' };
  t.className = `pointer-events-auto flex animate-rise items-start gap-2.5 rounded-card border border-border/60 bg-popover px-3.5 py-3 text-sm text-popover-foreground shadow-pop`;
  t.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  t.innerHTML = `<span class="mt-0.5 ${tone === 'error' ? 'text-error' : tone === 'warning' ? 'text-warning' : tone === 'info' ? 'text-info' : 'text-success'}">${ic(icons[tone] || 'circle-check')}</span><span class="min-w-0 flex-1">${esc(message)}</span><button type="button" class="-m-1 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Dismiss">${ic('x', 'icon h-3.5 w-3.5')}</button>`;
  t.querySelector('button').addEventListener('click', () => t.remove());
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 4500);
}

/* ---- the dialog (ui/dialog.js): centred on desktop, a bottom sheet on a phone ---- */
const SIZES = { sm: 'desk:max-w-md', md: 'desk:max-w-xl', lg: 'desk:max-w-3xl', xl: 'desk:max-w-5xl' };
let lastFocus = null;
let onDialogClose = null;
function openDialog({ title, body, foot = '', size = 'md', onClose = null }) {
  lastFocus = document.activeElement;
  onDialogClose = onClose;
  const dlg = $('#dialog');
  dlg.className = `pointer-events-auto flex max-h-full w-full flex-col overflow-hidden bg-background shadow-pop desk:rounded-dialog phone:max-h-[92dvh] phone:animate-sheet phone:rounded-t-3xl desk:animate-rise ${SIZES[size] || SIZES.md}`;
  $('#dialog-title').textContent = title;
  $('#dialog-body').innerHTML = body;
  $('#dialog-foot').innerHTML = foot;
  $('#dialog-foot').classList.toggle('hidden', !foot);
  $('#overlay').classList.remove('hidden');
  const first = $('#dialog-body input:not([type=hidden]):not(.sr-only), #dialog-body select, #dialog-body textarea');
  (first || $('#dialog [data-act="close"]')).focus();
}
function closeDialog() {
  $('#overlay').classList.add('hidden');
  if (onDialogClose) { const f = onDialogClose; onDialogClose = null; f(); }
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
const dialogOpen = () => !$('#overlay').classList.contains('hidden');
const saveFoot = (saveLabel = 'Save', { act = 'demo-save', icon = 'check', variant = 'primary', extra = '' } = {}) => `${extra}${button('Cancel', { act: 'close' })}${button(saveLabel, { icon, variant, act })}`;
const demoSave = (msg = 'Saved. (Demo: nothing is stored.)') => { closeDialog(); toast(msg); };

/* ---- confirmations (ui/confirm.js): for anything that removes, closes, resets or reopens ---- */
let confirmYes = null;
function confirmDialog({ title, text, yes = 'Confirm', icon = 'triangle-alert', danger = false, onYes }) {
  confirmYes = onYes;
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-icon').className = `flex h-11 w-11 flex-none items-center justify-center rounded-full ${danger ? 'bg-error-soft text-error' : 'bg-warning-soft text-warning'}`;
  $('#confirm-icon').innerHTML = ic(icon, 'icon h-5 w-5');
  $('#confirm-foot').innerHTML = `${button('Cancel', { act: 'confirm-no' })}${button(yes, { act: 'confirm-yes', variant: danger ? 'danger' : 'primary', icon })}`;
  $('#confirm').classList.remove('hidden');
  $('#confirm-foot [data-act="confirm-no"]').focus();
}
function closeConfirm(ok) {
  $('#confirm').classList.add('hidden');
  const f = confirmYes; confirmYes = null;
  if (ok && f) f();
}

/* ---- lists (ui/list-view.js): about four columns on desktop, a row opens the record in a dialog; 25 a page from the
       server; never a sideways scroll. With a `card` renderer a phone gets cards. With none the list is table-only:
       the table is drawn at every width, and a column marked `phone: false` hides below 760 px (a column's `w`
       may carry a `phone:w-[..]` or a `[@media(min-width:761px)_and_(max-width:1100px)]:w-[..]` too; `narrow: false` hides it below 1100 px, where the rail
       leaves a desktop about 760 px). Table-only is for lists whose rows are short and money-like (billing). ---- */
function listView({ columns, rows, act, idKey = 'id', card: cardOf, empty, total, page = 1 }) {
  const n = total ?? rows.length;
  const only = !cardOf;                                           // table-only mode
  const hide = (c) => `${c.phone === false ? 'phone:hidden' : ''} ${c.narrow === false ? '[@media(max-width:1100px)]:hidden' : ''}`;   // narrow: false hides the column below 1100 px
  const cellPad = only ? 'px-4 [@media(min-width:761px)_and_(max-width:1100px)]:px-3 phone:px-1.5 phone:first:pl-3' : 'px-4';
  const body = dataState(`
    <table class="w-full table-fixed text-sm ${only ? '' : 'phone:hidden'}">
      <thead><tr>${columns.map((c) => `<th class="${TH} ${only ? '[@media(min-width:761px)_and_(max-width:1100px)]:px-3 phone:px-1.5 phone:first:pl-3' : ''} ${c.w || ''} ${hide(c)} ${c.right ? 'text-right' : ''}">${esc(c.label)}</th>`).join('')}<th class="${TH} w-10 ${only ? 'phone:w-4 phone:px-0' : ''}"><span class="sr-only">Open</span></th></tr></thead>
      <tbody>${rows.map((r) => `<tr class="group cursor-pointer border-t border-border transition-colors hover:bg-subtle" data-act="${act}" data-id="${esc(r[idKey])}" tabindex="0" title="View Details">${columns.map((c) => `<td class="truncate ${cellPad} py-3 ${c.cls || ''} ${hide(c)} ${c.right ? 'text-right' : ''}">${c.render ? c.render(r) : esc(r[c.key])}</td>`).join('')}<td class="px-2 text-muted-foreground ${only ? 'phone:px-0' : ''}">${ic('chevron-right', `icon ${only ? 'phone:-ml-1 phone:h-4 phone:w-4 phone:opacity-100' : ''} opacity-0 transition-opacity group-hover:opacity-100`)}</td></tr>`).join('')}</tbody>
    </table>
    ${only ? '' : `<div class="grid gap-2.5 p-3 desk:hidden">${rows.map((r) => { const k = cardOf(r); return `<button type="button" class="flex w-full min-w-0 items-center gap-3 rounded-card border border-border/60 bg-background/70 p-3 text-left shadow-sm active:bg-subtle" data-act="${act}" data-id="${esc(r[idKey])}">${k.lead || ''}<span class="min-w-0 flex-1"><b class="block truncate text-sm font-semibold">${esc(k.title)}</b><span class="block truncate text-xs text-muted-foreground">${esc(k.sub)}</span>${k.aside ? `<span class="mt-1.5 flex flex-wrap gap-1">${k.aside}</span>` : ''}</span>${ic('chevron-right', 'icon flex-none text-muted-foreground')}</button>`; }).join('')}</div>`}
    <div class="flex items-center gap-3 border-t border-border/60 px-4 py-3 text-sm text-muted-foreground">
      <span>${n ? `1-${Math.min(25, n)} of ${n}` : '0'}</span>
      <span class="ml-auto flex items-center gap-1.5">${button('', { icon: 'chevron-left', aria: 'Previous page', disabled: true })}<span>Page ${page} of ${Math.max(1, Math.ceil(n / 25))}</span>${button('', { icon: 'chevron-right', aria: 'Next page', disabled: n <= 25 })}</span>
    </div>`, empty);
  return `<section class="${CARD} overflow-hidden">${body}</section>`;
}

/* ---- the summary strip (ui/summary-strip.js): a few figures on one surface. Side by side on a desktop; on a phone
       each is a label and value row inside the same surface (never stacked cards). tone: a token class on the value ---- */
const summaryStrip = (items) => `<section class="${CARD} mb-4 grid grid-cols-3 divide-x divide-border/60 phone:mb-3 phone:grid-cols-1 phone:divide-x-0 phone:divide-y" aria-label="Summary">${items.map(({ label, value, tone = '' }) => `<div class="flex min-w-0 flex-col gap-1 px-4 py-3 phone:flex-row phone:items-baseline phone:justify-between phone:gap-3 phone:py-2.5"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">${esc(label)}</p><p class="min-w-0 truncate text-xl font-bold phone:text-base ${tone}">${value}</p></div>`).join('')}</section>`;

/* ---- the toolbar (ui/toolbar.js): search and filters; on a phone the filters go in a sheet behind Filter ---- */
function toolbar({ search = 'Search', filters = [], count = '' }) {
  return `<div class="mb-3 flex flex-wrap items-end gap-3">
    <label class="relative min-w-0 flex-1 desk:max-w-xs"><span class="sr-only">${esc(search)}</span>${ic('search', 'icon pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground')}<input type="search" placeholder="${esc(search)}" class="${INPUT} pl-9" data-act="filter-search" /></label>
    ${filters.map((f) => `<div class="w-48 phone:hidden">${select(f.name, f.options, '', f.placeholder)}</div>`).join('')}
    ${filters.length ? `<span class="desk:hidden">${button('Filter', { icon: 'funnel', act: 'filter-sheet' })}</span>` : ''}
    ${count ? `<span class="ml-auto text-sm text-muted-foreground phone:hidden">${esc(count)}</span>` : ''}
  </div>`;
}
function openFilterSheet(filters) {
  openDialog({ title: 'Filters', body: `<div class="grid gap-4">${filters.map((f) => field(f.label, select(f.name, f.options, '', f.placeholder))).join('')}</div>`, foot: `${button('Clear', { act: 'close' })}${button('Show Results', { variant: 'primary', act: 'close', icon: 'check' })}`, size: 'sm' });
}

/* ---- in-page tabs (ui/tabs.js) on a record; a chip row on a phone ---- */
const tabsBar = (items, current, base) => `<div class="mb-4 flex gap-1 overflow-x-auto border-b border-border/70 scrollbar-none phone:-mx-3.5 phone:gap-2 phone:border-0 phone:px-3.5" role="tablist">${items.map(([key, label, count]) => { const on = key === current; return `<a href="#${base}/${key}" role="tab" aria-selected="${on}" class="flex-none whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors desk:-mb-px desk:border-b-2 phone:rounded-full phone:px-3.5 phone:py-1.5 ${on ? 'border-brand text-brand phone:bg-brand phone:text-brand-foreground' : 'border-transparent text-muted-foreground hover:text-foreground phone:bg-muted'}">${esc(label)}${count !== undefined ? ` <span class="ml-0.5 text-2xs opacity-80">${count}</span>` : ''}</a>`; }).join('')}</div>`;
