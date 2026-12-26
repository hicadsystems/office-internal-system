/*
 * servers (hosting.servers): the Servers page and a server's record, drawn to the demo (docs/design/demo/30-hosting.js,
 * viewServers, viewServer and openServerForm).
 *
 *   mountServers(outlet, { info, query })        (#servers; ?filter=due30, the dashboard's: renewing within 30 days) the VPSs and hosting accounts projects share, 10 a page:
 *                                                name and address, provider and OS, What Runs Here (how many active
 *                                                environments, and their projects) and the renewal pill. Search. Print
 *                                                is the Renewals Report; New Server with the grant
 *   mountServerRecord(outlet, { params: { id } })   (#servers/:id) the details, What Runs Here (every environment on
 *                                                it, with its project's avatar, URL, last deployment, type and
 *                                                lifecycle) and the domains pointing here. Print is D3's server sheet;
 *                                                Edit with the grant
 *
 * The server dialog (New Server and Edit): Name, Provider, IP or Panel URL, OS, Renewal Date, Notes, and the reminder
 * that passwords go in the vault. Delete in the Edit dialog (not in the demo: the brief's "a server with active
 * environments cannot be deleted"), refused by the server while an environment names it.
 * Export (Excel and CSV, WP12) holds every server the list matches, never a credential. The server's Secrets card (WP6:
 * vault-common.js) shows under What Runs Here to those who may open the vault; Add Secret there is an administrator's.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate, parseDisplayDate, wireDateField } from '../core/dates.js';
import { h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { facts } from '../ui/facts.js';
import { emptyState } from '../ui/empty-state.js';
import { field, textInput, setFieldErrors, setFieldError, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { exportButton } from '../ui/export-dialog.js';
import { filterStrip } from '../ui/filter-strip.js';
import { rowTooltip, stamp } from './admin-common.js';
import { expiryPill, envTypePill, tileIcon, printRenewals, noScheme } from './hosting-common.js';
import { secretsCard } from './vault-common.js';

const TEXTAREA = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15';

// ---------------------------------------------------------------------------------------------------- the list

export async function mountServers(outlet, { info, query = {} } = {}) {
  const filter = query.filter === 'due30' ? 'due30' : '';
  const params = (extra = {}) => {
    const qs = new URLSearchParams(extra);
    Object.entries({ ...tb.values(), filter }).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return qs;
  };
  const actions = [
    button({ label: 'Renewals Report', icon: 'printer', variant: 'blue', onClick: () => printRenewals(filter ? { within: 30 } : {}) }),
    exportButton({ what: 'Servers', columns: 'Name, provider, IP or panel URL, operating system, renewal date, notes (never a credential)', url: () => `/api/hosting/servers/export?${params()}` }),
    can('hosting.servers', 'add') ? button({ label: 'New Server', icon: 'plus', variant: 'primary', onClick: () => openServerForm({ onSaved: (s) => { window.location.hash = `#servers/${s.id}`; } }) }) : null,
  ].filter(Boolean);
  const header = pageHeader({ title: info ? info.title : 'Servers', subtitle: info ? info.subtitle : '', actions });

  const tb = toolbar({
    search: { placeholder: 'Search servers, providers or IPs', name: 'q' },
    noun: ['server', 'servers'],
    onChange: () => lv.reload({ resetPage: true }),
  });

  const runsLine = (s) => `${s.activeCount} ${s.activeCount === 1 ? 'environment' : 'environments'}`;
  const lv = listView({
    columns: [
      {
        key: 'name',
        label: 'Server',
        shrink: true,
        headClassName: 'w-[28%]',
        className: 'text-foreground',
        render: (s) => h('span', { className: 'block min-w-0' }, [
          h('b', { className: 'block truncate font-semibold', text: s.name }),
          h('span', { className: 'block truncate font-mono text-xs text-muted-foreground', text: s.address }),
        ]),
      },
      {
        key: 'provider',
        label: 'Provider',
        shrink: true,
        headClassName: 'w-[22%]',
        className: 'font-normal',
        render: (s) => h('span', { className: 'block min-w-0' }, [
          h('span', { className: 'block truncate', text: s.provider }),
          h('span', { className: 'block truncate text-xs text-muted-foreground', text: s.os || '' }),
        ]),
      },
      {
        key: 'runs',
        label: 'What Runs Here',
        shrink: true,
        headClassName: 'w-[30%]',
        className: 'font-normal',
        render: (s) => h('span', { className: 'block min-w-0' }, [
          h('span', { className: 'block truncate', text: runsLine(s) }),
          h('span', { className: 'block max-w-[22rem] truncate text-xs text-muted-foreground', text: s.projectNames.join(', ') || 'Nothing' }),
        ]),
      },
      { key: 'renewal', label: 'Renewal', headClassName: 'w-[20%]', render: (s) => expiryPill(s.renewalDate) },
    ],
    load: ({ page }) => api.get(`/api/hosting/servers?${params({ page: String(page) })}`),
    onPick: (s) => { window.location.hash = `#servers/${s.id}`; },
    card: {
      avatarNode: () => tileIcon('server'),
      title: (s) => s.name,
      subtitle: (s) => `${s.provider} · ${runsLine(s)}`,
      aside: (s) => expiryPill(s.renewalDate),
    },
    empty: { icon: 'server', title: 'No Servers Yet', text: 'Add the VPSs and hosting accounts the projects run on.' },
    onLoaded: ({ meta }) => tb.setCount(meta.total),
  });
  rowTooltip(lv.el);
  const strip = filter ? filterStrip({
    name: filter,
    label: 'Servers renewing within 30 days, or past their date',
    clear: '#servers',
    also: can('hosting.domains', 'view') ? { href: '#domains?filter=due30', label: 'Domains and SSL due within 30 days' } : null,
  }) : null;
  outlet.replaceChildren(...[header, strip, tb.el, lv.el].filter(Boolean));
}

// ---------------------------------------------------------------------------------------------------- the record

export async function mountServerRecord(outlet, { params = {} } = {}) {
  const id = Number.parseInt(params.id, 10);
  let s;
  try {
    s = (await api.get(`/api/hosting/servers/${id}`)).data;
  } catch (err) {
    if (err.status !== 404) throw err;
    outlet.replaceChildren(card({ body: emptyState({ icon: 'server', title: 'Server Not Found', text: 'It may have been deleted.', action: button({ label: 'Back to Servers', href: '#servers', variant: 'outline' }) }), padded: false }));
    return null;
  }

  function draw() {
    document.title = `${s.name} · OIS`;
    const head = h('div', { className: 'mb-4 flex items-start gap-4 phone:flex-col', dataset: { serverHead: '' } }, [
      h('span', { className: 'flex h-14 w-14 flex-none items-center justify-center rounded-2xl bg-gradient-to-br from-brand-fill to-brand-deep text-on-fill shadow-md phone:hidden' }, icon('server', 'icon h-7 w-7')),
      h('div', { className: 'min-w-0 flex-1' }, [
        h('div', { className: 'flex flex-wrap items-center gap-2' }, [
          h('h1', { className: 'text-2xl font-bold tracking-tight phone:text-xl', text: s.name }),
          expiryPill(s.renewalDate),
        ]),
        h('p', { className: 'mt-0.5 truncate font-mono text-sm text-muted-foreground', text: s.address }),
      ]),
      h('div', { className: 'flex flex-none flex-wrap gap-2 phone:w-full phone:[&>*]:flex-1' }, [
        button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: () => openPdfPreview({ url: `/api/hosting/servers/${s.id}/print`, title: `Server Sheet: ${s.name}`, filename: `OIS_server_${s.name}.pdf` }) }),
        can('hosting.servers', 'edit') ? button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => openServerForm({ server: s, onSaved: (next) => { s = next; draw(); }, onDeleted: () => { window.location.hash = '#servers'; } }) }) : null,
      ].filter(Boolean)),
    ]);

    const runs = s.runs.length
      ? h('ul', { className: 'divide-y divide-border/70', dataset: { runs: '' } }, s.runs.map((e) => h('li', { className: 'flex items-center gap-3 px-4 py-3 text-sm', dataset: { run: e.url } }, [
        avatar({ project: e.project, size: 'xs', className: 'h-7 w-7 text-2xs' }),
        h('span', { className: 'min-w-0 flex-1' }, [
          h('a', { href: `#projects/${e.project.id}/environments`, className: 'block truncate font-medium hover:underline', text: e.project.name }),
          h('span', { className: 'block truncate text-xs text-muted-foreground', text: `${noScheme(e.url)} · ${e.lastDeployment ? `last deployed ${stamp(e.lastDeployment.deployedAt)}` : 'never deployed'}` }),
        ]),
        envTypePill(e.type),
        e.lifecycle === 'decommissioned' ? pill('Decommissioned', 'muted') : null,
      ])))
      : emptyState({ icon: 'layers', title: 'Nothing Runs Here', text: 'No environment uses this server.' });

    const domains = s.domains.length
      ? h('span', { className: 'flex flex-wrap gap-x-3 gap-y-1' }, s.domains.map((d) => h('a', { href: `#domains?open=${d.id}`, className: 'text-brand hover:underline', text: d.name })))
      : null;

    outlet.replaceChildren(
      head,
      h('div', { className: 'grid grid-cols-5 gap-4 phone:grid-cols-1' }, [
        card({
          title: 'Details',
          className: 'col-span-2 phone:col-span-1',
          body: facts([
            ['Provider', s.provider],
            ['IP or Panel URL', s.address],
            ['Operating System', s.os],
            ['Renewal Date', formatDisplayDate(s.renewalDate) || null],
            ['Notes', s.notes],
            ['Domains Pointing Here', domains],
          ]),
        }),
        card({ title: 'What Runs Here', padded: false, className: 'col-span-3 phone:col-span-1', body: runs }),
      ]),
      // WP6: the server's secrets, kept once for every project on it (the demo's card); without the vault, the note
      can('vault.secrets', 'view')
        ? h('div', { className: 'mt-4' }, secretsCard({
          title: 'Secrets',
          note: 'Kept once for every project on this server. Administrators and the leads of projects that run here reach them.',
          scope: { scopeType: 'server', scopeId: s.id, label: `Server · ${s.name}` },
          load: (n) => api.get(`/api/vault/scopes/server/${s.id}/secrets?page=${n}`),
        }))
        : h('p', { className: 'mt-3 text-sm text-muted-foreground' }, [
          icon('info', 'icon mr-1 inline'),
          'This server\'s credentials are kept once, in the vault, for every project on it. They are never shown or printed here.',
        ]),
    );
  }
  draw();
  return null;
}

// ---------------------------------------------------------------------------------------------------- the dialog

/** New Server (server null) and Edit Server; calls onSaved(server) after a save, onDeleted() after a delete. */
export function openServerForm({ server = null, onSaved = () => {}, onDeleted = () => {} } = {}) {
  const s = server;
  const renewal = wireDateField(textInput({ name: 'renewalDate', value: s ? formatDisplayDate(s.renewalDate) : '', placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
    field({ label: 'Name *', control: textInput({ name: 'name', value: s ? s.name : '', placeholder: 'vps-lagos-03', maxlength: '100' }) }),
    field({ label: 'Provider *', control: textInput({ name: 'provider', value: s ? s.provider : '', maxlength: '100' }) }),
    field({ label: 'IP or Panel URL *', control: textInput({ name: 'address', value: s ? s.address : '', maxlength: '255', spellcheck: 'false' }) }),
    field({ label: 'Operating System', optional: true, control: textInput({ name: 'os', value: s ? s.os || '' : '', maxlength: '100' }) }),
    field({ label: 'Renewal Date', optional: true, control: renewal, hint: 'Reminders go out 30 and 7 days before.' }),
    field({ label: 'Notes', optional: true, className: 'col-span-2 phone:col-span-1', control: h('textarea', { name: 'notes', rows: '3', className: TEXTAREA, maxlength: '5000' }, s ? s.notes || '' : '') }),
    h('p', { className: 'col-span-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info phone:col-span-1' }, [
      icon('info', 'icon mr-1 inline'),
      'No passwords here: add the server\'s credentials in the vault, scoped to the server.',
    ]),
  ]);
  const dlg = openDialog({ title: s ? 'Edit Server' : 'New Server', size: 'lg', body: form, initialFocus: 'input[name="name"]' });
  const save = button({ label: s ? 'Save' : 'Add Server', icon: s ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
  const del = s && can('hosting.servers', 'delete')
    ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => remove() })
    : null;
  dlg.setFooter([del, button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save].filter(Boolean));
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  const val = (n) => form.querySelector(`[name="${n}"]`).value;

  async function submit() {
    clearFieldErrors(form);
    const date = parseDisplayDate(val('renewalDate'));
    if (date === null) { setFieldError(form, 'renewalDate', 'Enter a real date (dd/mm/yyyy).'); return; }
    const body = { name: val('name'), provider: val('provider'), address: val('address'), os: val('os'), renewalDate: date || null, notes: val('notes') };
    save.disabled = true;
    try {
      const next = (s ? await api.put(`/api/hosting/servers/${s.id}`, body) : await api.post('/api/hosting/servers', body)).data;
      dlg.close('saved');
      toast(s ? 'Server saved.' : `${next.name} added. Add its credentials in the vault, scoped to the server.`);
      onSaved(next);
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not save the server.', 'error');
    }
  }

  async function remove() {
    if (s.runs && s.runs.length) {
      const active = s.runs.filter((e) => e.lifecycle === 'active').length;
      await confirmDialog({
        title: 'Delete Server',
        message: active
          ? `${s.name} cannot be deleted: ${active} active ${active === 1 ? 'environment runs' : 'environments run'} on it. Move or decommission ${active === 1 ? 'it' : 'them'} first.`
          : `${s.name} cannot be deleted: decommissioned environments name it, and their history keeps the server.`,
        confirmLabel: 'OK',
        icon: 'circle-alert',
      });
      return;
    }
    const ok = await confirmDialog({ title: 'Delete Server', message: `Delete ${s.name}? Nothing runs on it. This cannot be undone; the audit trail keeps its record.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      await api.del(`/api/hosting/servers/${s.id}`);
      dlg.close('deleted');
      toast(`${s.name} deleted.`);
      onDeleted();
    } catch (err) {
      toast(err.message || 'Could not delete the server.', 'error');
    }
  }
}
