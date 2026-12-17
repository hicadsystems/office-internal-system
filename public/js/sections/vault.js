/*
 * vault (vault.secrets, vault.company): the Vault module's My Secrets and Company Secrets pages, drawn to the demo
 * (docs/design/demo/50-vault.js, viewVault and viewCompanySecrets).
 *
 *   mountVault(outlet, { info, query })          (#vault) the three promises, then every project, environment and server
 *                                                secret, 10 a page: those the person reaches open their dialog; the
 *                                                rest show "Not allowed" (they exist; their value never shows).
 *                                                Search by label; filters Scope, Type, Project. ?filter=rotation lists
 *                                                the secrets not rotated within vault.rotation_days, under the demo's
 *                                                filter strip (the Dashboard's tile, WP12), company ones too for
 *                                                administrators
 *   mountCompanySecrets(outlet, { info })        (#vault/company) administrators: the registrar, the cloud root, the app
 *                                                stores; Add Secret with vault.company add
 *
 * A secret is added where it belongs (a project's Secrets tab, an environment's card, a server's record); this page
 * says so. Never a value in a list: see vault-common.js.
 */
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { h, cx } from '../ui/html.js';
import { CARD } from '../ui/classes.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { pager } from '../ui/pager.js';
import { emptyState } from '../ui/empty-state.js';
import { loadVaultMeta, secretList, notAllowedNote, openSecret, promises, secretsCard } from './vault-common.js';

export async function mountVault(outlet, { info, query = {} } = {}) {
  const meta = await loadVaultMeta();
  const stale = query.filter === 'rotation';
  const header = pageHeader({ title: info ? info.title : 'Vault', subtitle: info ? info.subtitle : '' });

  const tb = toolbar({
    search: { placeholder: 'Search secrets by label', name: 'q' },
    filters: [
      { name: 'scope', label: 'Scope', options: ['Project', 'Environment', 'Server'], placeholder: 'All Scopes' },
      { name: 'template', label: 'Type', options: meta.templates.map((t) => ({ value: t.code, label: t.label })), placeholder: 'All Types' },
      { name: 'project', label: 'Project', options: meta.projects, placeholder: 'All Projects' },
    ],
    noun: ['secret', 'secrets'],
    onChange: () => load(1),
  });

  const note = h('div');
  const list = h('div');
  const pg = pager({ meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 }, onPage: (n) => load(n) });
  // the demo's filter strip (docs/design/demo/26-filters.js): the Dashboard's tile opens #vault?filter=rotation
  const staleNote = stale
    ? h('div', { className: 'mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-info/30 bg-info-soft px-3.5 py-2.5 text-sm text-info', role: 'status', dataset: { filterStrip: 'rotation' } }, [
      icon('funnel', 'icon flex-none'),
      h('span', { className: 'min-w-0 flex-1' }, [h('b', { text: 'Filtered:' }), ` Secrets not rotated in ${meta.rotationDays} days (the setting vault.rotation_days)`]),
      h('a', { href: '#vault', className: 'font-semibold underline', text: 'Clear Filter' }),
    ])
    : null;
  let page = 1;

  async function load(n = page) {
    page = n;
    const v = tb.values();
    const qs = new URLSearchParams({ page: String(n) });
    ['q', 'scope', 'template', 'project'].forEach((k) => { if (v[k]) qs.set(k, v[k]); });
    if (stale) qs.set('filter', 'rotation');
    try {
      const r = await api.get(`/api/vault/secrets?${qs}`);
      tb.setCount(r.meta.total);
      note.replaceChildren(...(r.data.some((s) => !s.allowed) ? [notAllowedNote()] : []));
      list.replaceChildren(r.data.length
        ? secretList(r.data, { onOpen: (s) => openSecret(s.id, { onChanged: () => load() }) })
        : emptyState({ icon: 'key-round', title: stale ? 'Nothing Overdue' : 'No Secrets Yet', text: stale ? 'Every secret was rotated in time.' : 'Secrets are added on a project, an environment or a server.' }));
      pg.update(r.meta);
      pg.classList.toggle('hidden', r.meta.totalPages <= 1);
    } catch (err) {
      list.replaceChildren(emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The secrets could not be loaded.' }));
    }
  }

  outlet.replaceChildren(
    header,
    promises(),
    staleNote || '',
    note,
    tb.el,
    h('section', { className: cx(CARD, 'overflow-hidden'), dataset: { vaultList: '' } }, [list, pg]),
    h('p', { className: 'mt-3 text-sm text-muted-foreground' }, [
      icon('info', 'icon mr-1 inline'),
      'Add a secret where it belongs: on its project\'s Secrets tab, or on its server.',
    ]),
  );
  await load(1);
  return null;
}

export async function mountCompanySecrets(outlet, { info } = {}) {
  const header = pageHeader({ title: info ? info.title : 'Company Secrets', subtitle: info ? info.subtitle : '' });
  outlet.replaceChildren(header, secretsCard({
    title: 'Company Secrets',
    scope: { scopeType: 'company', scopeId: null, label: 'Company' },
    load: async (n) => {
      const r = await api.get(`/api/vault/company?page=${n}`);
      return { data: r.data, meta: r.meta };
    },
  }));
  return null;
}
