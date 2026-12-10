/*
 * Filtered lists. A tile on the Dashboard opens "its filtered list": the same list page, with ?filter=... on the hash.
 * The list shows a strip that names the filter (with Clear), and the rows it shows are the filtered ones. Pages that
 * read the filter themselves call activeFilter(); for the invoices (the billing file belongs to another branch) the
 * strip's rows are cut after drawing by applyFilterRows below, a demo-only stand-in.
 */
const FILTERS = {
  projects: {
    active: { label: 'Active projects: In Progress and In QA' },
    deployed7: { label: 'Projects deployed in the last 7 days' },
  },
  domains: { due30: { label: 'Domains and hand-renewed SSL due within 30 days', also: { href: 'servers?filter=due30', label: 'Servers due within 30 days' } } },
  servers: { due30: { label: 'Servers renewing within 30 days', also: { href: 'domains?filter=due30', label: 'Domains and SSL due within 30 days' } } },
  'tasks/mine': { open: { label: 'My open tasks' }, overdue: { label: 'My overdue tasks' } },
  sprints: { mine: { label: 'Active sprints of the projects I belong to' } },
  vault: { rotation: { label: 'Secrets not rotated in 180 days (the setting vault.rotation_days)' } },
  'time/team': { unbilled: { label: 'Billable time not yet on an invoice' } },
  'billing/invoices': { outstanding: { label: 'Outstanding: issued invoices with a balance' }, overdue: { label: 'Overdue invoices' } },
};
/** The filter named in the hash for this path, or null. */
function activeFilter(path = currentPath()) {
  const f = currentQuery().get('filter');
  return f && FILTERS[path] && FILTERS[path][f] ? f : null;
}
/** The strip above a filtered list. */
function filterBanner(path) {
  const f = activeFilter(path);
  if (!f) return '';
  const x = FILTERS[path][f];
  return `<div class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-info/30 bg-info-soft px-3.5 py-2.5 text-sm text-info" role="status">${ic('funnel', 'icon flex-none')}<span class="min-w-0 flex-1"><b>Filtered:</b> ${esc(x.label)}${x.also ? ` · <a href="#${x.also.href}" class="font-semibold underline">${esc(x.also.label)}</a>` : ''}</span><a href="#${path}" class="font-semibold underline">Clear Filter</a></div>`;
}
/** Invoices only: drop the rows the filter excludes and correct the page's count. */
function applyFilterRows(path) {
  const f = activeFilter(path);
  if (path !== 'billing/invoices' || !f || state.data !== 'normal') return;
  const keep = (inv) => { const t = totals(inv); return f === 'overdue' ? invoiceState(inv)[0] === 'Overdue' : inv.status === 'issued' && t.balance > 0; };
  let n = 0;
  $$('#view [data-act="open-invoice"]').forEach((el) => { const inv = invoiceById(el.dataset.id); if (!keep(inv)) el.remove(); else n += 1; });
  $$('#view span').forEach((sp) => { if (/^1-\d+ of \d+$/.test(sp.textContent.trim())) sp.textContent = n ? `1-${n} of ${n}` : '0'; if (/^\d+ invoices$/.test(sp.textContent.trim())) sp.textContent = `${n} invoices`; });
}
