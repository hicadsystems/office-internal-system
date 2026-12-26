/*
 * domains (hosting.domains): the Domains page, drawn to the demo (docs/design/demo/30-hosting.js, viewDomains,
 * openDomain and openDomainForm).
 *
 *   mountDomains(outlet, { info, query })   (#domains; ?open=<id> opens that domain's dialog;
 *                                           ?filter=due30, the dashboard's: due within 30 days or expired)
 *
 * Domain names and the SSL certificates renewed by hand, soonest first, 10 a page: the domain and its registrar, the
 * domain expiry pill, the SSL pill (only for a certificate renewed by hand; "Automatic" otherwise) and how many
 * environments use it. A legend explains the pills (the 30 and 7 day reminders). Search and the Expires filter
 * (within 7 days, within 30 days, expired). Print is the Renewals Report (the filter's window, else 90 days).
 * A row opens the domain's dialog: registrar, expiry, auto-renew, SSL expiry and the linked environments (each a link to
 * its project's Environments tab), with Mark Renewed (the expiry moves on a year, after a confirmation), Edit and Delete
 * (with the grant; the record only, never the domain at its registrar; not in the demo, the owner's request 14/12/2026).
 * New Domain and Edit: Domain, Registrar, Expiry, Renews automatically, SSL Expiry and the Linked Environments (a domain
 * may serve several: chips to pick, not the demo's single select).
 * Export (Excel and CSV, WP12) holds every domain the filters on show match.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups, optionsWithHeld } from '../core/lookups.js';
import { formatDisplayDate, parseDisplayDate } from '../core/dates.js';
import { h, cx } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { field, textInput, toggleInput, setFieldErrors, setFieldError, clearFieldErrors, dateInput, selectInput } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { exportButton } from '../ui/export-dialog.js';
import { filterStrip } from '../ui/filter-strip.js';
import { rowTooltip } from './admin-common.js';
import { expiryPill, tileIcon, printRenewals } from './hosting-common.js';

const DUE = [{ value: '7', label: 'Within 7 days' }, { value: '30', label: 'Within 30 days' }, { value: 'past', label: 'Expired' }];

export async function mountDomains(outlet, { info, query = {} } = {}) {
  const filter = query.filter === 'due30' ? 'due30' : '';
  const params = (extra = {}) => {
    const qs = new URLSearchParams(extra);
    Object.entries({ ...tb.values(), filter }).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return qs;
  };
  const allow = { add: can('hosting.domains', 'add'), edit: can('hosting.domains', 'edit'), del: can('hosting.domains', 'delete') };
  const actions = [
    button({ label: 'Renewals Report', icon: 'printer', variant: 'blue', onClick: () => { const due = tb.values().due; printRenewals({ within: due === '7' || due === '30' ? due : due === 'past' ? 0 : filter ? 30 : 90 }); } }),
    exportButton({ what: 'Domains', columns: 'Domain, registrar, expiry, auto-renew, SSL expiry, environments', url: () => `/api/hosting/domains/export?${params()}` }),
    allow.add ? button({ label: 'New Domain', icon: 'plus', variant: 'primary', onClick: () => openDomainForm(null) }) : null,
  ].filter(Boolean);
  const header = pageHeader({ title: info ? info.title : 'Domains', subtitle: info ? info.subtitle : '', actions });

  const legend = h('div', { className: 'mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground', dataset: { legend: '' } }, [
    pill('More than 30 days', 'success'),
    pill('30 days or less', 'warning', 'clock'),
    pill('7 days or less, or expired', 'error', 'clock'),
    h('span', { text: 'Reminders e-mail the administrators and the projects\' leads 30 and 7 days before.' }),
  ]);

  const tb = toolbar({
    search: { placeholder: 'Search domains', name: 'q' },
    filters: [{ name: 'due', label: 'Expires', options: DUE, placeholder: 'Any Time', width: 'w-44', value: DUE.some((d) => d.value === query.due) ? query.due : '' }],
    noun: ['domain', 'domains'],
    onChange: () => lv.reload({ resetPage: true }),
  });

  const usedBy = (x) => `${x.envCount} ${x.envCount === 1 ? 'environment' : 'environments'}`;
  const lv = listView({
    columns: [
      {
        key: 'name',
        label: 'Domain',
        headClassName: 'w-[30%]',
        className: 'text-foreground',
        render: (x) => h('span', { className: 'block min-w-0' }, [
          h('b', { className: 'block truncate font-semibold', text: x.name }),
          h('span', { className: 'block truncate text-xs text-muted-foreground', text: `${x.registrar}${x.autoRenew ? ' · auto-renews' : ''}` }),
        ]),
      },
      { key: 'expiry', label: 'Domain Expiry', headClassName: 'w-[24%]', className: 'font-normal', render: (x) => expiryPill(x.expiryDate) },
      { key: 'ssl', label: 'SSL (by Hand)', headClassName: 'w-[24%]', className: 'font-normal', render: (x) => (x.sslExpiryDate ? expiryPill(x.sslExpiryDate) : h('span', { className: 'text-muted-foreground', text: 'Automatic' })) },
      { key: 'used', label: 'Used By', headClassName: 'w-[22%]', className: 'font-normal', render: usedBy },
    ],
    load: ({ page }) => api.get(`/api/hosting/domains?${params({ page: String(page) })}`),
    onPick: (x) => openDomain(x.id),
    card: {
      avatarNode: () => tileIcon('globe'),
      title: (x) => x.name,
      subtitle: (x) => `${x.registrar} · expires ${formatDisplayDate(x.expiryDate)}`,
      aside: (x) => expiryPill(x.expiryDate),
    },
    empty: { icon: 'globe', title: 'No Domains Found', text: 'Add the domain names the projects use, and the SSL certificates renewed by hand.' },
    onLoaded: ({ meta }) => tb.setCount(meta.total),
  });
  rowTooltip(lv.el);
  const strip = filter ? filterStrip({
    name: filter,
    label: 'Domains and hand-renewed SSL due within 30 days, or expired',
    clear: '#domains',
    also: can('hosting.servers', 'view') ? { href: '#servers?filter=due30', label: 'Servers due within 30 days' } : null,
  }) : null;
  outlet.replaceChildren(...[header, strip, legend, tb.el, lv.el].filter(Boolean));
  if (query.open) openDomain(query.open);

  // ---- a domain's dialog
  async function openDomain(id) {
    let x;
    try {
      x = (await api.get(`/api/hosting/domains/${id}`)).data;
    } catch (err) {
      toast(err.message || 'Could not open the domain.', 'error');
      return;
    }
    const dlg = openDialog({ title: x.name, size: 'md', body: body(x) });
    function body(d) {
      const date = (iso, note) => h('span', { className: 'inline-flex flex-wrap items-center gap-1' }, [expiryPill(iso), h('span', { className: 'ml-1 text-xs text-muted-foreground', text: note || formatDisplayDate(iso) })]);
      const envs = d.environments.length
        ? h('span', { className: 'block space-y-1' }, d.environments.map((e) => h('a', {
          href: `#projects/${e.project.id}/environments`,
          className: 'block text-brand hover:underline',
          onClick: () => dlg.close(),
          text: `${e.project.name} · ${e.type.name}${e.lifecycle === 'decommissioned' ? ' (decommissioned)' : ''}`,
        })))
        : null;
      return facts([
        ['Registrar', d.registrar],
        ['Domain Expiry', date(d.expiryDate)],
        ['Auto-Renew', d.autoRenew ? 'Yes' : 'No'],
        ['SSL Expiry', d.sslExpiryDate ? date(d.sslExpiryDate, `${formatDisplayDate(d.sslExpiryDate)}, renewed by hand`) : 'Automatic'],
        ['Linked Environments', envs],
      ]);
    }
    const redraw = (next) => { x = next; dlg.setTitle(x.name); dlg.setBody(body(x)); lv.reload(); };
    dlg.setFooter([
      allow.del ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => removeDomain(x, dlg) }) : null,
      button({ label: 'Close', variant: 'outline', onClick: () => dlg.close() }),
      allow.edit ? button({ label: 'Mark Renewed', icon: 'calendar-check', onClick: () => markRenewed(x, redraw) }) : null,
      allow.edit ? button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => openDomainForm(x, redraw) }) : null,
    ].filter(Boolean));
  }

  async function removeDomain(x, dlg) {
    const linked = x.environments.length;
    const ok = await confirmDialog({
      title: 'Delete Domain',
      message: `Delete ${x.name} from the app?${linked ? ` It is unlinked from its ${linked === 1 ? 'environment' : `${linked} environments`}.` : ''} No more reminders go out for it. The domain itself, at ${x.registrar}, is not touched, and the audit trail keeps its record.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/hosting/domains/${x.id}`);
      dlg.close('deleted');
      lv.reload();
      toast(`${x.name} deleted.`);
    } catch (err) {
      toast(err.message || 'Could not delete the domain.', 'error');
    }
  }

  async function markRenewed(x, after) {
    const [y, m, d] = x.expiryDate.split('-').map(Number);
    const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
    const next = `${String(Math.min(d, last)).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y + 1}`;
    const ok = await confirmDialog({
      title: 'Mark Renewed',
      message: `Mark ${x.name} renewed? Its expiry moves a year on, from ${formatDisplayDate(x.expiryDate)} to ${next}. For another date, use Edit.`,
      confirmLabel: 'Mark Renewed',
      icon: 'calendar-check',
    });
    if (!ok) return;
    try {
      after((await api.post(`/api/hosting/domains/${x.id}/renew`)).data);
      toast(`${x.name} marked renewed: it now expires ${next}.`);
    } catch (err) {
      toast(err.message || 'Could not mark the domain renewed.', 'error');
    }
  }

  // ---- New Domain and Edit Domain
  async function openDomainForm(x, after) {
    let choices;
    let lookups;
    try {
      [choices, lookups] = await Promise.all([api.get('/api/hosting/domains/environment-choices').then((r) => r.data), getLookups()]);
    } catch (err) {
      toast(err.message || 'Could not load the choices.', 'error');
      return;
    }
    const chosen = new Set(x ? x.environments.map((e) => e.id) : []);
    const chip = (c) => {
      const b = h('button', { type: 'button', dataset: { env: c.url }, title: c.url }, c.decommissioned ? `${c.label} (decommissioned)` : c.label);
      const paint = () => {
        const on = chosen.has(c.id);
        b.setAttribute('aria-pressed', String(on));
        b.className = cx('inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full px-3 text-sm ring-1 transition-colors phone:h-tap', on ? 'bg-brand text-brand-foreground ring-brand' : 'bg-background ring-input hover:bg-subtle');
      };
      b.addEventListener('click', () => { if (chosen.has(c.id)) chosen.delete(c.id); else chosen.add(c.id); paint(); });
      paint();
      return b;
    };
    const envPicker = h('div', { className: 'flex max-h-48 flex-wrap gap-2 overflow-y-auto p-px', dataset: { envPicker: '' } }, choices.length ? choices.map(chip) : h('span', { className: 'text-sm text-muted-foreground', text: 'No environments recorded yet.' }));
    envPicker.setAttribute('name', 'environmentIds');
    const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Domain *', control: textInput({ name: 'name', value: x ? x.name : '', placeholder: 'example.com', maxlength: '253', spellcheck: 'false', autocapitalize: 'none' }) }),
      field({ label: 'Registrar *', control: selectInput({ name: 'registrarId', options: optionsWithHeld(lookups, 'registrars', x && x.registrarId), value: x ? x.registrarId : '' }) }),
      field({ label: 'Domain Expiry *', control: dateInput({ name: 'expiryDate', value: x && x.expiryDate }) }),
      h('div', { className: 'flex items-end pb-2' }, toggleInput({ name: 'autoRenew', checked: x ? x.autoRenew : false, label: 'Renews automatically' })),
      field({ label: 'SSL Expiry', optional: true, control: dateInput({ name: 'sslExpiryDate', value: x && x.sslExpiryDate }), hint: 'Only for a certificate renewed by hand; leave empty when it renews itself.' }),
      field({ label: 'Linked Environments', optional: true, className: 'col-span-2 phone:col-span-1', control: envPicker, hint: 'The environments this domain serves. Pick as many as apply.' }),
    ]);
    const dlg = openDialog({ title: x ? 'Edit Domain' : 'New Domain', size: 'lg', body: form, initialFocus: 'input[name="name"]' });
    const save = button({ label: x ? 'Save' : 'Add Domain', icon: x ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    const val = (n) => form.querySelector(`[name="${n}"]`);

    async function submit() {
      clearFieldErrors(form);
      const expiry = parseDisplayDate(val('expiryDate').value);
      const ssl = parseDisplayDate(val('sslExpiryDate').value);
      if (expiry === null || ssl === null) {
        if (expiry === null) setFieldError(form, 'expiryDate', 'Enter a real date (dd/mm/yyyy).');
        if (ssl === null) setFieldError(form, 'sslExpiryDate', 'Enter a real date (dd/mm/yyyy).');
        return;
      }
      const body = {
        name: val('name').value,
        registrarId: val('registrarId').value,
        expiryDate: expiry || null,
        autoRenew: val('autoRenew').checked,
        sslExpiryDate: ssl || null,
        environmentIds: [...chosen],
      };
      save.disabled = true;
      try {
        const next = (x ? await api.put(`/api/hosting/domains/${x.id}`, body) : await api.post('/api/hosting/domains', body)).data;
        dlg.close('saved');
        toast(x ? 'Domain saved.' : `${next.name} added.`);
        if (after) after(next);
        else lv.reload();
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not save the domain.', 'error');
      }
    }
  }
}
