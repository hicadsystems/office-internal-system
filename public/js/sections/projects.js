/*
 * projects (projects.list): the Projects page, drawn to the demo (docs/design/demo/20-projects.js, viewProjects).
 * Every project but the Legacy stubs, 10 a page from the server: the project (its avatar: the logo, else its own;
 * name; prefix and type), client, lead and status. Search and the Status, Client, Type and Lead filters (a Filter
 * sheet on a phone); the Status filter's Legacy shows the stubs. New Project (with the grant; the floating button on
 * a phone) opens its dialog, then lands on the new project's Members tab. New Legacy Stub sits with the note under
 * the list (not in the demo: the brief's New Legacy Project). A row opens the project's record.
 *
 *   mountProjects(outlet, { info, query })   (the page's `view` in core/nav.js); ?statusId= presets the Status filter;
 *                                            ?filter=active | deployed7 (the dashboard's tiles) cuts the list, under a strip
 *
 * Export (Excel and CSV, WP12) holds every project the filters on show match.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups } from '../core/lookups.js';
import { icon } from '../core/icons.js';
import { h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { exportButton } from '../ui/export-dialog.js';
import { filterStrip } from '../ui/filter-strip.js';
import { rowTooltip } from './admin-common.js';
import { statusPill, projectName, openProjectForm, openLegacyForm } from './projects-common.js';

const FILTERS = { active: 'Active projects: every status in the Active category', deployed7: 'Projects deployed in the last 7 days' };

export async function mountProjects(outlet, { info, query = {} } = {}) {
  const filter = FILTERS[query.filter] ? query.filter : '';
  const allowAdd = can('projects.list', 'add');
  const [meta, lookups] = await Promise.all([api.get('/api/projects/meta').then((r) => r.data), getLookups()]);
  const legacy = (lookups.projectStatuses || []).find((s) => s.category === 'legacy');

  const openNew = () => openProjectForm({ meta, lookups, onSaved: (p) => { window.location.hash = `#projects/${p.id}/members?new=1`; } });
  // a phone has its own New Project button (below), so only Export shows in its header
  const newBtn = allowAdd ? button({ label: 'New Project', icon: 'plus', variant: 'primary', className: 'phone:hidden', onClick: openNew }) : null;
  const params = (extra = {}) => {
    const qs = new URLSearchParams(extra);
    Object.entries({ ...tb.values(), filter }).forEach(([k, v]) => { if (v) qs.set(k, v); });
    return qs;
  };
  const exportBtn = exportButton({ what: 'Projects', columns: 'Name, client, type, engagement, status, lead, start and end dates', url: () => `/api/projects/export?${params()}` });
  const header = pageHeader({ title: info ? info.title : 'Projects', subtitle: info ? info.subtitle : '', actions: [newBtn, exportBtn].filter(Boolean) });

  const tb = toolbar({
    search: { placeholder: 'Search projects', name: 'q' },
    filters: [
      { name: 'statusId', label: 'Status', options: (lookups.projectStatuses || []).map((s) => ({ value: s.id, label: s.name })), placeholder: 'All Statuses', width: 'w-44', value: query.statusId || '' },
      { name: 'clientId', label: 'Client', options: meta.clients.map((c) => ({ value: c.id, label: c.name })), placeholder: 'All Clients', width: 'w-52' },
      { name: 'typeId', label: 'Type', options: (lookups.projectTypes || []).map((t) => ({ value: t.id, label: t.name })), placeholder: 'All Types', width: 'w-44' },
      { name: 'leadId', label: 'Lead', options: meta.people.map((u) => ({ value: u.id, label: u.fullName })), placeholder: 'All Leads', width: 'w-48' },
    ],
    noun: ['project', 'projects'],
    onChange: () => lv.reload({ resetPage: true }),
  });

  const leadOf = (p) => (p.leads && p.leads[0]) || null;
  const lv = listView({
    columns: [
      {
        key: 'name',
        label: 'Project',
        shrink: true,
        headClassName: 'w-[38%]',
        className: 'text-foreground',
        render: (p) => projectName(p, { sub: [p.taskPrefix, p.type && p.type.name].filter(Boolean).join(' · ') }),
      },
      { key: 'client', label: 'Client', shrink: true, headClassName: 'w-[24%]', className: 'font-normal text-muted-foreground', render: (p) => (p.client ? p.client.name : '-') },
      {
        key: 'lead',
        label: 'Lead',
        shrink: true,
        headClassName: 'w-[22%]',
        render: (p) => {
          const l = leadOf(p);
          if (!l) return '-';
          return h('span', { className: 'flex min-w-0 items-center gap-2' }, [
            avatar({ person: l, size: 'xs', className: 'h-6 w-6 text-2xs' }),
            h('span', { className: 'truncate', text: p.leads.length > 1 ? `${l.fullName} +${p.leads.length - 1}` : l.fullName }),
          ]);
        },
      },
      { key: 'status', label: 'Status', headClassName: 'w-[16%]', render: (p) => statusPill(p.status) },
    ],
    load: ({ page }) => api.get(`/api/projects?${params({ page: String(page) })}`),
    onPick: (p) => { window.location.hash = `#projects/${p.id}`; },
    card: {
      avatarNode: (p) => avatar({ project: p, size: 'md' }),
      title: (p) => p.name,
      subtitle: (p) => [p.client && p.client.name, leadOf(p) && leadOf(p).fullName].filter(Boolean).join(' · '),
      aside: (p) => statusPill(p.status),
    },
    empty: {
      icon: 'folder-kanban',
      title: 'No Projects Found',
      text: 'A project is one record from start to delivery. Change the search or the filters, or add one.',
    },
    onLoaded: ({ meta: m }) => tb.setCount(m.total),
  });
  rowTooltip(lv.el);

  // the Legacy stubs: reached through the Status filter (reports ignore them)
  const note = h('p', { className: 'mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground', dataset: { legacyNote: '' } }, [
    'Legacy stubs (old systems kept on record) are listed with a filter:',
    legacy ? h('a', { href: `#projects?statusId=${legacy.id}`, className: 'font-medium text-brand hover:underline', text: 'Show Legacy Stubs' }) : null,
    allowAdd ? button({ label: 'New Legacy Stub', icon: 'archive', variant: 'ghost', onClick: () => openLegacyForm({ meta, onSaved: (p) => { window.location.hash = `#projects/${p.id}`; } }) }) : null,
  ]);

    // the phone's floating New Project button (the demo's floating button, id "fab")
  const fab = allowAdd
    ? h('button', {
      id: 'fab',
      type: 'button',
      className: 'fixed bottom-24 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-hover text-primary-foreground shadow-lg shadow-primary/30 ring-1 ring-primary-foreground/20 desk:hidden',
      'aria-label': 'New Project',
      onClick: openNew,
    }, icon('plus', 'icon h-6 w-6'))
    : null;

  const strip = filter ? filterStrip({ name: filter, label: FILTERS[filter], clear: '#projects' }) : null;
  outlet.replaceChildren(...[header, strip, tb.el, lv.el, note].filter(Boolean));
  if (fab) document.body.appendChild(fab);
  return () => { if (fab) fab.remove(); };
}
