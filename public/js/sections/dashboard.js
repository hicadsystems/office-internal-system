/*
 * dashboard (dashboard.home): the Dashboard, drawn to the demo (docs/design/demo/25-dashboard.js, viewDashboard).
 *
 *   mountDashboard(outlet, { info })      (the page's `view` in core/nav.js)
 *
 * A calm page in three parts (D6), each figure a link to its filtered list:
 *   1. four main tiles: Active Projects, Renewals Due, Deployments, Works Done (two across on a phone);
 *   2. At a glance: one row of small cards that scrolls sideways in its own container, the person's own figures and, for
 *      administrators only, theirs. A card that needs attention comes first, and only its icon and small line are coloured.
 *      A phone swipes the row; a desktop has arrows and a fade at each edge that holds more, and neither when all fit;
 *   3. Recent Deployments and Renewals, side by side from 1000 px (where the menu stops folding) and stacked below it.
 *
 * GET /api/dashboard/summary leaves out what the person may not open, and a tile, card or list with nothing in the answer is
 * not drawn. Projects and people are the shared avatar.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups } from '../core/lookups.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate } from '../core/dates.js';
import { getUser } from '../shell/session.js';
import { cx, h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { card, CARD } from '../ui/card.js';
import { button } from '../ui/button.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { emptyState } from '../ui/empty-state.js';
import { toast } from '../ui/toast.js';
import { stamp } from './admin-common.js';
import { formatMoney } from './billing-common.js';
import { expiryPill } from './hosting-common.js';
import { openProjectForm } from './projects-common.js';
import { hm } from './time-common.js';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LINK = 'transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/20';

// ---------------------------------------------------------------------------------------------------- the main tiles

/** A main tile: its label, one large figure and one quiet line; `warn` colours only the line. */
function mainTile({ label, value, icon: glyph, foot, href, warn = false }) {
  return h('a', { href: `#${href}`, className: cx(CARD, LINK, 'flex min-w-0 flex-col gap-1 p-4 phone:p-3.5'), dataset: { tile: label } }, [
    h('span', { className: 'flex items-center gap-2 text-sm font-medium text-muted-foreground' }, [
      h('span', { className: 'min-w-0 flex-1 truncate', text: label }), icon(glyph, 'icon flex-none'),
    ]),
    h('b', { className: 'block text-3xl font-bold tabular-nums tracking-tight', dataset: { value: '' }, text: value }),
    h('span', { className: cx('block truncate text-xs', warn ? 'font-medium text-warning' : 'text-muted-foreground'), text: foot }),
  ]);
}

function mainTiles({ projects, renewals, deployments, worksDone }) {
  return [
    projects && { label: 'Active Projects', value: String(projects.active), icon: 'folder-kanban', foot: projects.total ? `${count(projects.total, 'project')} in all` : 'No projects yet', href: 'projects?filter=active' },
    renewals && { label: 'Renewals Due', value: String(renewals.count), icon: 'calendar-clock', foot: renewals.expired ? `${renewals.expired} past the date` : 'In the next 30 days', href: renewalsHref(), warn: renewals.expired > 0 },
    deployments && { label: 'Deployments', value: String(deployments.count), icon: 'rocket', foot: 'In the last 7 days', href: 'projects?filter=deployed7' },
    worksDone && { label: 'Works Done', value: String(worksDone.count), icon: 'circle-check', foot: worksDone.count ? `${worksDone.thisYear} completed in ${worksDone.year}` : 'None completed yet', href: 'works-done' },
  ].filter(Boolean);
}

// ---------------------------------------------------------------------------------------------------- at a glance

const CHIP = { warning: 'bg-warning-soft text-warning', error: 'bg-error-soft text-error' };
const FOOT = { warning: 'font-medium text-warning', error: 'font-medium text-error' };

/** A small card, as wide as its text needs so nothing in it is cut off. `warn` is 'warning', 'error' or ''. */
function glanceCard({ label, value, icon: glyph, foot, href, warn = '', money = false }) {
  return h('a', {
    href: `#${href}`,
    className: cx(CARD, LINK, 'flex min-w-[13.5rem] flex-none snap-start items-center gap-3 p-3 phone:min-w-[12.75rem] desk:grow'),
    dataset: { tile: label, warn },
  }, [
    h('span', { className: cx('flex h-9 w-9 flex-none items-center justify-center rounded-ctl', CHIP[warn] || 'bg-muted text-muted-foreground') }, icon(glyph)),
    h('span', { className: 'flex-1 whitespace-nowrap' }, [
      h('span', { className: 'block text-xs text-muted-foreground', text: label }),
      h('b', { className: cx('block font-semibold tabular-nums', money ? 'text-base' : 'text-lg'), dataset: { value: '' }, text: value }),
      h('span', { className: cx('block text-xs', FOOT[warn] || 'text-muted-foreground'), text: foot }),
    ]),
  ]);
}

function taskFoot({ open, overdue, dueThisWeek }) {
  if (overdue) return `${overdue} overdue`;
  return open ? `${dueThisWeek} due this week` : 'Nothing to do';
}

function sprintFoot({ nextEndsIn }) {
  if (nextEndsIn === null) return 'None running';
  return nextEndsIn === 0 ? 'One ends today' : `Next ends in ${count(nextEndsIn, 'day')}`;
}

function drillFoot({ on, ageDays, overdue }) {
  if (!on) return 'None recorded';
  return `${ageDays === 0 ? 'Today' : `${count(ageDays, 'day')} ago`}${overdue ? ': due now' : ''}`;
}

function administratorCards({ rotation, drill, unbilled, outstanding, overdue, currency }) {
  return [
    { label: 'Secrets Not Rotated', value: String(rotation.count), icon: 'rotate-cw', foot: `In ${rotation.days} days or more`, href: 'vault?filter=rotation', warn: rotation.count ? 'warning' : '' },
    { label: 'Last Restore Drill', value: drill.on ? formatDisplayDate(drill.on) : 'Never', icon: 'database-backup', foot: drillFoot(drill), href: 'vault/operations', warn: drill.overdue ? 'warning' : '' },
    { label: 'Unbilled Hours', value: hm(unbilled.minutes), icon: 'hourglass', foot: unbilled.entries ? count(unbilled.entries, 'entry', 'entries') : 'All billed', href: 'time/team?filter=unbilled' },
    { label: 'Outstanding Amount', money: true, value: formatMoney(outstanding.amount, currency), icon: 'banknote', foot: outstanding.invoices ? count(outstanding.invoices, 'issued invoice') : 'Nothing owed', href: 'billing/invoices?filter=outstanding' },
    { label: 'Overdue Invoices', value: String(overdue.invoices), icon: 'receipt-text', foot: overdue.invoices ? `${formatMoney(overdue.amount, currency)} late` : 'None late', href: 'billing/invoices?filter=overdue', warn: overdue.invoices ? 'error' : '' },
  ];
}

/** The row's cards, those that need attention first. */
function glanceCards({ tasks, sprints, hours, administrators }) {
  const cards = [
    tasks && { label: 'My Open Tasks', value: String(tasks.open), icon: 'list-checks', foot: taskFoot(tasks), href: 'tasks/mine?filter=open', warn: tasks.overdue ? 'error' : '' },
    sprints && { label: 'Active Sprints', value: String(sprints.count), icon: 'iteration-ccw', foot: sprintFoot(sprints), href: 'sprints?filter=mine' },
    hours && { label: 'My Hours This Week', value: hm(hours.minutes), icon: 'timer', foot: hours.minutes ? `${hm(hours.billable)} billable` : 'Nothing logged yet', href: 'time/mine' },
    ...(administrators ? administratorCards(administrators) : []),
  ].filter(Boolean);
  return [...cards.filter((c) => c.warn), ...cards.filter((c) => !c.warn)];
}

// the fade is a mask, so it needs no colour: the side that holds more cards thins out (desktop only)
const FADE = 'desk:data-[more=right]:[mask-image:linear-gradient(to_right,currentColor_calc(100%-3rem),transparent)] desk:data-[more=left]:[mask-image:linear-gradient(to_left,currentColor_calc(100%-3rem),transparent)] desk:data-[more=both]:[mask-image:linear-gradient(to_right,transparent,currentColor_3rem,currentColor_calc(100%-3rem),transparent)]';

/**
 * The row in its own sideways scroller. The mouse wheel is left to the page (unlike a tab strip's scrollRow): the row lies
 * across the middle of a page that scrolls down.
 */
function glanceRow(cards) {
  const row = h('div', { className: cx('-mx-1 flex snap-x scroll-px-1 gap-3 overflow-x-auto px-1 py-1 scrollbar-none phone:-mx-3.5 phone:scroll-px-3.5 phone:gap-2.5 phone:px-3.5', FADE), dataset: { glanceRow: '' } }, cards.map(glanceCard));
  const move = (by) => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollBy({ left: by * row.clientWidth * 0.75, behavior: calm ? 'auto' : 'smooth' });
  };
  const left = button({ icon: 'chevron-left', variant: 'ghost', ariaLabel: 'Earlier cards', className: 'disabled:opacity-30', onClick: () => move(-1) });
  const right = button({ icon: 'chevron-right', variant: 'ghost', ariaLabel: 'More cards', className: 'disabled:opacity-30', onClick: () => move(1) });
  const arrows = h('span', { className: 'hidden gap-1 phone:!hidden', dataset: { glanceArrows: '' } }, [left, right]);
  const sync = () => {
    const max = row.scrollWidth - row.clientWidth;
    const before = row.scrollLeft > 4;
    const after = row.scrollLeft < max - 4;
    let more = '';
    if (before) more = after ? 'both' : 'left';
    else if (after) more = 'right';
    row.dataset.more = more;
    arrows.classList.toggle('hidden', max <= 4);
    arrows.classList.toggle('flex', max > 4);
    left.disabled = !before;
    right.disabled = !after;
  };
  row.addEventListener('scroll', sync, { passive: true });
  new ResizeObserver(sync).observe(row);
  return h('section', { className: 'mt-5 min-w-0 phone:mt-4', 'aria-label': 'At a glance' }, [
    h('div', { className: 'mb-1 flex min-h-control items-center gap-1 phone:min-h-0' }, [h('h2', { className: 'min-w-0 flex-1 text-sm font-semibold', text: 'At a glance' }), arrows]),
    row,
  ]);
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

const KIND_ICON = { domain: 'globe', ssl: 'shield-check', server: 'server' };
const renewalRow = (r) => row({
  href: r.kind === 'server' ? 'servers?filter=due30' : 'domains?filter=due30',
  lead: h('span', { className: 'flex h-8 w-8 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground' }, icon(KIND_ICON[r.kind])),
  main: r.name,
  sub: subText(r.kindLabel),
  aside: expiryPill(r.dueDate),
});

function list({ title, items, draw, empty, all }) {
  return card({
    title,
    padded: false,
    className: 'min-w-0',
    actions: button({ label: 'View All', ariaLabel: `View All: ${title}`, href: `#${all}`, variant: 'ghost' }),
    body: items.length ? h('ul', { className: 'divide-y divide-border/70', dataset: { list: title } }, items.map(draw)) : emptyState(empty),
  });
}

function lists({ deployments, renewals }) {
  return [
    deployments && list({ title: 'Recent Deployments', items: deployments.items, draw: deploymentRow, all: 'projects?filter=deployed7', empty: { icon: 'rocket', title: 'No Deployments Yet' } }),
    renewals && list({ title: 'Renewals', items: renewals.items, draw: renewalRow, all: renewalsHref(), empty: { icon: 'calendar-check', title: 'Nothing Due' } }),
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
  const tiles = mainTiles(d);
  const cards = glanceCards(d);
  outlet.replaceChildren(...[
    header(d.today),
    tiles.length ? h('div', { className: 'grid grid-cols-4 gap-4 phone:grid-cols-2 phone:gap-2.5' }, tiles.map(mainTile)) : null,
    cards.length ? glanceRow(cards) : null,
    h('div', { className: 'mt-5 grid grid-cols-2 items-start gap-4 [@media(max-width:999px)]:grid-cols-1' }, lists(d)),
  ].filter(Boolean));
  return null;
}
