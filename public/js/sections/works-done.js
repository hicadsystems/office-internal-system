/*
 * works-done (projects.works-done): Works Done, drawn to the demo (docs/design/demo/20-projects.js, viewWorksDone).
 * Every project in the completed category, newest completion first, 10 a page from the server: the project (its
 * avatar: the logo, else its own; name and description), client, type and completion date. Search and the Year,
 * Client and Type filters (a Filter sheet on a phone). Cancelled projects and Legacy stubs never show. Print is D3's
 * works done report with the filters on screen, in the app's preview. A row opens the project's record.
 *
 *   mountWorksDone(outlet, { info })      (the page's `view` in core/nav.js)
 *
 * Export (Excel and CSV, WP12) holds every project the filters on show match.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups } from '../core/lookups.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { pill } from '../ui/pill.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { exportButton } from '../ui/export-dialog.js';
import { rowTooltip } from './admin-common.js';
import { projectName, dmy } from './projects-common.js';

export async function mountWorksDone(outlet, { info } = {}) {
  const [meta, lookups] = await Promise.all([api.get('/api/projects/meta').then((r) => r.data).catch(() => null), getLookups()]);
  const clients = meta ? meta.clients : [];
  const years = meta ? meta.years : [];

  const filtersQuery = () => {
    const v = tb.values();
    const qs = new URLSearchParams();
    ['q', 'year', 'clientId', 'typeId'].forEach((k) => { if (v[k]) qs.set(k, v[k]); });
    return qs;
  };
  const printBtn = button({
    label: 'Print',
    icon: 'printer',
    variant: 'blue',
    onClick: () => openPdfPreview({ url: `/api/projects/works-done/print?${filtersQuery()}`, title: 'Works Done Report', filename: 'OIS_works_done.pdf' }),
  });
  const exportBtn = exportButton({ what: 'Works Done', columns: 'Name, client, type, completion date, description', url: () => `/api/projects/works-done/export?${filtersQuery()}` });
  const header = pageHeader({ title: info ? info.title : 'Works Done', subtitle: info ? info.subtitle : '', actions: [printBtn, exportBtn] });

  const tb = toolbar({
    search: { placeholder: 'Search works done', name: 'q' },
    filters: [
      { name: 'year', label: 'Year', options: years.map((y) => String(y)), placeholder: 'All Years', width: 'w-40' },
      { name: 'clientId', label: 'Client', options: clients.map((c) => ({ value: c.id, label: c.name })), placeholder: 'All Clients', width: 'w-52' },
      { name: 'typeId', label: 'Type', options: (lookups.projectTypes || []).map((t) => ({ value: t.id, label: t.name })), placeholder: 'All Types', width: 'w-44' },
    ],
    noun: ['project', 'projects'],
    onChange: () => lv.reload({ resetPage: true }),
  });

  const open = can('projects.list', 'view');
  const lv = listView({
    columns: [
      { key: 'name', label: 'Project', shrink: true, headClassName: 'w-[38%]', className: 'text-foreground', render: (p) => projectName(p, { sub: p.description || '' }) },
      { key: 'client', label: 'Client', shrink: true, headClassName: 'w-[26%]', className: 'font-normal text-muted-foreground', render: (p) => (p.client ? p.client.name : '-') },
      { key: 'type', label: 'Type', headClassName: 'w-[18%]', className: 'font-normal', render: (p) => (p.type ? p.type.name : '-') },
      { key: 'completedOn', label: 'Completed', headClassName: 'w-[18%]', className: 'font-normal', render: (p) => dmy(p.completedOn) || '-' },
    ],
    load: ({ page }) => {
      const qs = filtersQuery();
      qs.set('page', String(page));
      return api.get(`/api/projects/works-done?${qs}`);
    },
    onPick: open ? (p) => { window.location.hash = `#projects/${p.id}`; } : null,
    card: {
      avatarNode: (p) => avatar({ project: p, size: 'md' }),
      title: (p) => p.name,
      subtitle: (p) => [p.client && p.client.name, dmy(p.completedOn)].filter(Boolean).join(' · '),
      aside: (p) => (p.type ? pill(p.type.name, 'brand') : null),
    },
    empty: { icon: 'circle-check', title: 'No Completed Projects', text: 'A project appears here when its status enters the Completed category.' },
    onLoaded: ({ meta: m }) => tb.setCount(m.total),
  });
  if (open) rowTooltip(lv.el);
  outlet.replaceChildren(header, tb.el, lv.el);
}
