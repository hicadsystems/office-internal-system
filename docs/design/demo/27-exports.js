/*
 * Exports (WP12, D5): the Export button on a list opens one small dialog (a sheet on a phone): Excel or CSV, from the
 * list's own filters and search. Which lists carry the button: Projects, Works Done, Clients, Servers, Domains, a
 * project's Environments, Tasks, My Time, Team Time; and for administrators Invoices and Payments (the billing file
 * adds those two buttons). A list's export holds what the list shows, never a secret: the vault exports nothing.
 */
const EXPORT_INFO = {
  Projects: ['Name, client, type, engagement, status, lead, start and end dates', 'projects.list'],
  'Works Done': ['Name, client, type, completion date, description', 'projects.works-done'],
  Clients: ['Name, notes, main contact, number of projects', 'projects.clients'],
  Servers: ['Name, provider, IP or panel URL, operating system, renewal date, notes (never a credential)', 'hosting.servers'],
  Domains: ['Domain, registrar, expiry, auto-renew, SSL expiry, environments', 'hosting.domains'],
  Environments: ['Project, type, URL, server, lifecycle, last deployment', 'projects.list'],
  Tasks: ['Key, project, title, type, status, priority, assignee, due date, sprint, points', 'tasks.board'],
  'My Time': ['Date, project, task, minutes, billable, note', 'time.mine'],
  'Team Time': ['Date, person, project, task, minutes, billable, invoice number', 'time.team'],
  Invoices: ['Number, client, project, status, issued, due, total, paid, balance', 'billing.invoices'],
  Payments: ['Invoice, date, amount, method, reference', 'billing.invoices'],
};
let EXPORT_FORMAT = 'xlsx';
function openExport(what) {
  const info = EXPORT_INFO[what];
  if (info && !can(info[1])) { toast('You do not have access to that export.', 'error'); return; }
  const seg = (k, label, icon) => `<button type="button" data-act="export-format" data-format="${k}" aria-pressed="${k === EXPORT_FORMAT}" class="flex h-control flex-1 items-center justify-center gap-2 rounded-ctl px-3 text-sm font-medium phone:h-tap ${k === EXPORT_FORMAT ? 'bg-brand text-brand-foreground shadow-btn' : 'border border-input bg-background hover:bg-subtle'}">${ic(icon)}${label}</button>`;
  openDialog({
    title: `Export ${what}`,
    size: 'sm',
    body: `<div class="grid gap-4"><div><span class="${LABEL}">Format *</span><div class="flex gap-2">${seg('xlsx', 'Excel (.xlsx)', 'file-spreadsheet')}${seg('csv', 'CSV (.csv)', 'file-text')}</div></div>
      ${facts([['Rows', 'The list as filtered: its search and filters, every page, not only the 25 on screen'], ['Columns', info ? info[0] : 'The columns of the list']])}
      <p class="flex items-start gap-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info">${ic('shield-check', 'icon mt-0.5 flex-none')}<span>An export is the list's own query, so it holds only what you may already see. No secret is ever in an export.</span></p></div>`,
    foot: `${button('Cancel', { act: 'close' })}${button('Download', { icon: 'download', variant: 'primary', act: 'export-go', data: { what } })}`,
  });
}
Object.assign(ACTIONS_EXTRA, {
  export: (el) => openExport(el.dataset.what),
  'export-format': (el) => { EXPORT_FORMAT = el.dataset.format; const w = $('#dialog-title').textContent.replace(/^Export /, ''); openExport(w); },
  'export-go': (el) => { closeDialog(); toast(`${el.dataset.what.toLowerCase().replace(/\s+/g, '-')}.${EXPORT_FORMAT} downloaded: the list as filtered. (Demo)`); },
});
