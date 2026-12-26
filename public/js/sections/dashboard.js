/*
 * dashboard (dashboard.home): the Dashboard, drawn to the demo (docs/design/demo/25-dashboard.js, viewDashboard).
 *
 *   mountDashboard(outlet, { info })      (the page's `view` in core/nav.js)
 *
 * Two dense surfaces of tiles, each tile a link to its filtered list: At a Glance (active projects, renewals due,
 * deployments in 7 days, my open and overdue tasks, my hours this week) and, for administrators only, secrets not rotated,
 * the last restore drill, billable time not invoiced, the amount outstanding and the overdue invoices. Six and five tiles
 * across on a desktop, three on a tablet, two on a phone. Under them four short lists: My Sprints, My Tasks Due Soon,
 * Recent Deployments and Renewals Due, side by side from 1000 px (where the menu stops folding) and stacked below it.
 *
 * GET /api/dashboard/summary leaves out what the person may not open, and a tile or list with nothing in the answer is not
 * drawn. Projects and people are the shared avatar.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups } from '../core/lookups.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate } from '../core/dates.js';
import { getUser } from '../shell/session.js';
import { cx, h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { card } from '../ui/card.js';
import { button } from '../ui/button.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { emptyState } from '../ui/empty-state.js';
import { toast } from '../ui/toast.js';
import { stamp } from './admin-common.js';
import { formatMoney } from './billing-common.js';
import { expiryPill } from './hosting-common.js';
import { openProjectForm } from './projects-common.js';
import { duePill } from './tasks-common.js';
import { hm } from './time-common.js';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------------------------------- the tiles

/** An amount's size: the longer it is the smaller, so it is never cut off (five tiles are narrowest from 1130 to 1279 px). */
function moneySize(text) {
  if (text.length <= 14) return 'text-xl phone:text-base [@media(min-width:1130px)_and_(max-width:1279px)]:text-base';
  if (text.length <= 18) return 'text-lg phone:text-sm [@media(min-width:1130px)_and_(max-width:1279px)]:text-sm';
  return 'text-base phone:text-xs [@media(min-width:1130px)_and_(max-width:1279px)]:text-xs';
}

/** One tile. `short` replaces a label that does not fit a phone; `tone` colours a figure that needs attention. */
function tile({ label, short, value, icon: glyph, foot, href, tone = '', money = false, wrapFoot = false }) {
  return h('a', {
    href: `#${href}`,
    className: 'group flex min-w-0 flex-col gap-1 bg-card p-3.5 transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ring/20',
    dataset: { tile: label },
  }, [
    h('span', { className: 'flex items-center gap-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground' }, [
      h('span', { className: 'flex h-6 w-6 flex-none items-center justify-center rounded-ctl bg-brand/10 text-brand' }, icon(glyph, 'icon h-3.5 w-3.5')),
      h('span', { className: 'min-w-0 truncate' }, short
        ? [h('span', { className: 'phone:hidden', text: label }), h('span', { className: 'desk:hidden', text: short })]
        : label),
    ]),
    h('b', { className: cx('block whitespace-nowrap font-bold tabular-nums', money ? moneySize(value) : 'text-2xl phone:text-xl', tone), dataset: { value: '' }, text: value }),
    h('span', { className: cx('block text-xs text-muted-foreground', !wrapFoot && 'truncate'), text: foot }),
  ]);
}

function surface({ title, tiles, columns, badge = null }) {
  return card({
    title,
    actions: badge,
    padded: false,
    body: h('div', {
      className: cx('grid gap-px overflow-hidden rounded-b-card bg-border/60 phone:grid-cols-2 phone:[&>*:last-child:nth-child(odd)]:col-span-2', columns),
      dataset: { surface: title },
    }, tiles.map(tile)),
  });
}

function glanceTiles({ projects, renewals, deployments, tasks, hours }) {
  return [
    projects && { label: 'Active Projects', value: String(projects.active), icon: 'folder-kanban', foot: `${count(projects.total, 'project')} in all`, href: 'projects?filter=active' },
    renewals && {
      label: 'Renewals Due', value: String(renewals.count), icon: 'calendar-clock', foot: 'In 30 days, or expired',
      href: renewalsHref(), tone: renewals.count ? 'text-warning' : '',
    },
    deployments && { label: 'Deployments', value: String(deployments.count), icon: 'rocket', foot: 'In the last 7 days', href: 'projects?filter=deployed7' },
    tasks && { label: 'My Open Tasks', value: String(tasks.open), icon: 'list-checks', foot: `${tasks.dueThisWeek} due this week`, href: 'tasks/mine?filter=open' },
    tasks && {
      label: 'My Overdue Tasks', short: 'Overdue Tasks', value: String(tasks.overdue), icon: 'alarm-clock',
      foot: tasks.overdue ? 'Past their due date' : 'Nothing is late', href: 'tasks/mine?filter=overdue', tone: tasks.overdue ? 'text-error' : '',
    },
    hours && {
      label: 'My Hours This Week', short: 'My Hours', value: hm(hours.minutes), icon: 'timer',
      foot: hours.minutes ? `${hm(hours.billable)} billable` : 'Nothing logged yet', href: 'time/mine',
    },
  ].filter(Boolean);
}

function administratorTiles({ rotation, drill, unbilled, outstanding, overdue, currency }) {
  const drillAge = drill.on ? `${drill.ageDays === 0 ? 'Today' : `${count(drill.ageDays, 'day')} ago`}${drill.overdue ? ': due now' : ''}` : 'None recorded';
  return [
    { label: 'Secrets Not Rotated', short: 'Not Rotated', value: String(rotation.count), icon: 'rotate-cw', foot: `In ${rotation.days} days or more`, href: 'vault?filter=rotation', tone: rotation.count ? 'text-warning' : '' },
    { label: 'Last Restore Drill', short: 'Last Drill', value: drill.on ? formatDisplayDate(drill.on) : 'Never', icon: 'database-backup', foot: drillAge, href: 'vault/operations', tone: drill.overdue ? 'text-warning' : '' },
    { label: 'Billable, Not Invoiced', short: 'Unbilled Hours', value: hm(unbilled.minutes), icon: 'hourglass', foot: unbilled.entries ? count(unbilled.entries, 'entry', 'entries') : 'All billed', href: 'time/team?filter=unbilled' },
    { label: 'Outstanding', money: true, value: formatMoney(outstanding.amount, currency), icon: 'banknote', foot: outstanding.invoices ? count(outstanding.invoices, 'issued invoice') : 'Nothing owed', href: 'billing/invoices?filter=outstanding' },
    { label: 'Overdue Invoices', wrapFoot: true, value: String(overdue.invoices), icon: 'receipt-text', foot: overdue.invoices ? `${formatMoney(overdue.amount, currency)} late` : 'None late', href: 'billing/invoices?filter=overdue', tone: overdue.invoices ? 'text-error' : '' },
  ];
}

// ---------------------------------------------------------------------------------------------------- the lists

const renewalsHref = () => (can('hosting.domains') ? 'domains?filter=due30' : 'servers?filter=due30');

/** A row of a list: what it is of, its text, and its pill. */
function row({ href, lead = null, main, sub, aside }) {
  return h('li', {}, h('a', { href: `#${href}`, className: 'flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-subtle' }, [
    lead,
    h('span', { className: 'min-w-0 flex-1' }, [
      h('b', { className: 'block truncate font-medium', text: main }),
      h('span', { className: 'flex min-w-0 items-center gap-1 text-xs text-muted-foreground' }, sub),
    ]),
    h('span', { className: 'flex-none' }, aside),
  ]));
}

const subText = (text) => h('span', { className: 'min-w-0 truncate', text });
const projectLogo = (project) => avatar({ project, size: 'xs' });

function sprintRow(s) {
  const committed = s.committed ? s.committed.points : 0;
  const bar = h('span', { className: 'block h-full rounded-full bg-brand' });
  bar.style.width = `${committed ? Math.min(100, Math.round((s.donePoints / committed) * 100)) : 0}%`;
  return h('li', {}, h('a', { href: `#sprints?filter=mine&project=${s.project.id}`, className: 'flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-subtle' }, [
    projectLogo(s.project),
    h('span', { className: 'min-w-0 flex-1' }, [
      h('span', { className: 'flex items-center gap-2' }, [
        h('b', { className: 'min-w-0 flex-1 truncate font-medium', text: `${s.project.name} · ${s.name}` }),
        pill(s.daysLeft === 0 ? 'Ends today' : `${count(s.daysLeft, 'day')} left`, s.daysLeft <= 1 ? 'warning' : 'info', 'iteration-ccw'),
      ]),
      h('span', { className: 'mt-1.5 flex items-center gap-2' }, [
        h('span', { className: 'h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted', 'aria-hidden': 'true' }, bar),
        h('span', { className: 'flex-none text-xs text-muted-foreground', text: `${s.donePoints} of ${committed} points done` }),
      ]),
    ]),
  ]));
}

const taskRow = (t) => row({ href: 'tasks/mine?filter=open', lead: projectLogo(t.project), main: `${t.key} ${t.title}`, sub: subText(t.project.name), aside: duePill(t) });

const deploymentRow = (d) => row({
  href: `projects/${d.project.id}/environments`,
  lead: projectLogo(d.project),
  main: `${d.project.name} · ${d.type}`,
  sub: [
    subText(`${d.version} · ${stamp(d.deployedAt)}`),
    h('span', { className: 'flex-none', text: '·' }),
    avatar({ person: d.deployedBy, size: 'xs', className: '!h-5 !w-5 !text-[0.5rem] ring-0' }),
    h('span', { className: 'min-w-0 truncate phone:hidden', text: d.deployedBy.fullName }),
  ],
  aside: pill(d.status.name, d.status.color),
});

const renewalRow = (r) => row({ href: r.kind === 'server' ? 'servers?filter=due30' : 'domains?filter=due30', main: r.name, sub: subText(r.kindLabel), aside: expiryPill(r.dueDate) });

function list({ title, items, draw, empty, wide = false, more }) {
  return card({
    title,
    padded: false,
    className: cx(wide ? 'col-span-3' : 'col-span-2', '[@media(max-width:999px)]:col-span-1'),
    actions: button({ ...more, variant: 'ghost' }),
    body: items.length ? h('ul', { className: 'divide-y divide-border/70', dataset: { list: title } }, items.map(draw)) : emptyState(empty),
  });
}

function lists({ sprints, tasks, deployments, renewals }) {
  return [
    sprints && list({
      title: 'My Sprints', wide: true, items: sprints, draw: sprintRow, more: { label: 'Backlog', href: '#sprints?filter=mine' },
      empty: { icon: 'iteration-ccw', title: 'No Active Sprint', text: 'None of your projects has a sprint running.' },
    }),
    tasks && list({ title: 'My Tasks Due Soon', items: tasks.items, draw: taskRow, more: { label: 'My Tasks', href: '#tasks/mine' }, empty: { icon: 'list-checks', title: 'Nothing Due Soon' } }),
    deployments && list({ title: 'Recent Deployments', wide: true, items: deployments.items, draw: deploymentRow, more: { label: 'Deployed This Week', href: '#projects?filter=deployed7' }, empty: { icon: 'rocket', title: 'No Deployments Yet' } }),
    renewals && list({
      title: 'Renewals Due', items: renewals.items, draw: renewalRow, empty: { icon: 'calendar-check', title: 'Nothing Due' },
      more: can('hosting.domains') ? { label: 'All Domains', href: `#${renewalsHref()}` } : { label: 'All Servers', href: `#${renewalsHref()}` },
    }),
  ].filter(Boolean);
}

// ---------------------------------------------------------------------------------------------------- the page

function greeting(user) {
  const hour = new Date().getHours();
  const name = String(user.fullName || user.username || '').trim().split(/\s+/)[0];
  return `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}${name ? `, ${name}` : ''}`;
}

/** New Project, as on the Projects page: its dialog, then the new record's Members tab. */
async function newProject() {
  try {
    const [meta, lookups] = await Promise.all([api.get('/api/projects/meta').then((r) => r.data), getLookups()]);
    openProjectForm({ meta, lookups, onSaved: (p) => { window.location.hash = `#projects/${p.id}/members?new=1`; } });
  } catch (err) {
    toast(err.message || 'Could not open New Project.', 'error');
  }
}

export async function mountDashboard(outlet, { info } = {}) {
  const line = (info && info.subtitle) || 'The office at a glance';
  const header = (today) => pageHeader({
    title: greeting(getUser() || {}),
    subtitle: today ? `${formatDisplayDate(today)} · ${line}` : line,
    actions: can('projects.list', 'add') ? [button({ label: 'New Project', icon: 'plus', variant: 'primary', onClick: newProject })] : null,
  });
  let d;
  try {
    d = (await api.get('/api/dashboard/summary')).data;
  } catch (err) {
    outlet.replaceChildren(header(), card({ padded: false, body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The dashboard could not be loaded.' }) }));
    return null;
  }
  const glance = glanceTiles(d);
  outlet.replaceChildren(
    header(d.today),
    h('div', { className: 'grid gap-4' }, [
      glance.length ? surface({ title: 'At a Glance', tiles: glance, columns: 'grid-cols-3 lg:grid-cols-6' }) : null,
      d.administrators ? surface({
        title: 'Administrators',
        tiles: administratorTiles(d.administrators),
        columns: 'grid-cols-3 [&>*:last-child:nth-child(3n+2)]:col-span-2 [@media(min-width:1130px)]:grid-cols-5 [@media(min-width:1130px)]:[&>*:last-child:nth-child(3n+2)]:col-span-1',
        badge: pill('Administrators only', 'brand', 'shield'),
      }) : null,
    ]),
    h('div', { className: 'mt-4 grid grid-cols-5 items-start gap-4 [@media(max-width:999px)]:grid-cols-1' }, lists(d)),
  );
  return null;
}
