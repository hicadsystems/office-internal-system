/*
 * The dashboard (WP12, D5; redesigned by D6): a calm page in three parts, each figure opening its filtered list
 * (demo/26-filters.js).
 *   1. Four main tiles: Active Projects, Renewals Due, Deployments, Works Done.
 *   2. "At a glance", one row of small cards that scrolls sideways in its own container: the person's own figures, and for
 *      administrators theirs too. A card that needs attention comes first and only its icon and its small line are coloured;
 *      when nothing is late the whole row is neutral. A phone swipes it, with the next card peeking in; a desktop has arrows
 *      and a fade at the edge that holds more, and neither when every card fits.
 *   3. Recent Deployments and Renewals side by side, five rows each, with View All.
 * A tile, card or list shows only to those who may open what it counts.
 */
function dashboardData() {
  const u = me();
  const open = TASKS.filter((t) => t.assigneeId === u.id && taskStatus(t).category !== 'done');
  const overdue = open.filter((t) => t.due && daysUntil(t.due) < 0);
  const weekMine = TIME.filter((x) => x.who === u.id && x.date >= WEEK[0] && x.date <= WEEK[6]);
  const week = weekMine.reduce((a, x) => a + x.minutes, 0);
  const weekBillable = weekMine.filter((x) => x.billable).reduce((a, x) => a + x.minutes, 0);
  // the projects I belong to (an administrator reaches every project)
  const mine = PROJECTS.filter((p) => state.role === 'Administrator' || p.leadId === u.id || p.memberIds.includes(u.id));
  const sprints = SPRINTS.filter((s) => s.status === 'active' && mine.some((p) => p.id === s.projectId));
  const renewals = [...DOMAINS.map((x) => [x.name, 'Domain', x.expiry]), ...DOMAINS.filter((x) => x.ssl).map((x) => [x.name, 'SSL (by hand)', x.ssl]), ...SERVERS.map((s) => [s.name, 'Server', s.renewal])].filter((r) => daysUntil(r[2]) <= 30).sort((a, b) => a[2] - b[2]);
  const deploys = DEPLOYS.filter((x) => TODAY - x.at < 7 * 86400000);
  const live = INVOICES.filter((x) => x.status === 'issued');
  const unbilled = TIME.filter((x) => x.billable && !x.invoiceId);
  const stale = SECRETS.filter((x) => !x.wiped && Math.floor((TODAY - x.rotated) / 86400000) > 180);
  return { open, overdue, week, weekBillable, sprints, renewals, deploys, live, unbilled, stale, mine };
}

const DASH_ROWS = 5;
const dashLink = 'transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/20';

/** A main tile: the label, one large figure, one quiet line. */
function mainTile(t, zero) {
  return `<a href="#${t.href}" data-main-tile class="${CARD} ${dashLink} flex min-w-0 flex-col gap-1 p-4 phone:p-3.5">
    <span class="flex items-center gap-2 text-sm font-medium text-muted-foreground"><span class="min-w-0 flex-1 truncate">${esc(t.label)}</span>${ic(t.icon, 'icon flex-none')}</span>
    <b class="block text-3xl font-bold tabular-nums tracking-tight">${esc(zero ? '0' : t.value)}</b>
    <span class="block truncate text-xs ${!zero && t.warn ? 'font-medium text-warning' : 'text-muted-foreground'}">${esc(zero ? t.zeroFoot ?? t.foot : t.foot)}</span></a>`;
}

/** A small card of the row. `warn` (warning or error) colours its icon and its small line, never the figure. */
const GLANCE_CHIP = { warning: 'bg-warning-soft text-warning', error: 'bg-error-soft text-error' };
const GLANCE_FOOT = { warning: 'font-medium text-warning', error: 'font-medium text-error' };
function glanceCard(t, zero) {
  const warn = zero ? '' : t.warn || '';
  return `<a href="#${t.href}" data-glance-card class="${CARD} ${dashLink} flex min-w-[13.5rem] flex-none snap-start items-center gap-3 p-3 phone:min-w-[12.75rem] desk:grow">
    <span class="flex h-9 w-9 flex-none items-center justify-center rounded-ctl ${GLANCE_CHIP[warn] || 'bg-muted text-muted-foreground'}">${ic(t.icon)}</span>
    <span class="flex-1 whitespace-nowrap"><span class="block text-xs text-muted-foreground">${esc(t.label)}</span>
    <b class="block font-semibold tabular-nums ${t.money ? 'text-base' : 'text-lg'}">${esc(zero ? t.zero ?? '0' : t.value)}</b>
    <span class="block text-xs ${GLANCE_FOOT[warn] || 'text-muted-foreground'}">${esc(zero ? t.zeroFoot ?? t.foot : t.foot)}</span></span></a>`;
}

// the fade is a mask, so it needs no colour: the side that holds more cards thins out (desktop only)
const GLANCE_FADE = 'desk:data-[more=right]:[mask-image:linear-gradient(to_right,currentColor_calc(100%-3rem),transparent)] desk:data-[more=left]:[mask-image:linear-gradient(to_left,currentColor_calc(100%-3rem),transparent)] desk:data-[more=both]:[mask-image:linear-gradient(to_right,transparent,currentColor_3rem,currentColor_calc(100%-3rem),transparent)]';
function glanceRow(cards) {
  const sorted = [...cards.filter((c) => c.warn), ...cards.filter((c) => !c.warn)];
  const row = (list, zero) => `<div data-glance-row class="-mx-1 flex snap-x scroll-px-1 gap-3 overflow-x-auto px-1 py-1 scrollbar-none phone:-mx-3.5 phone:scroll-px-3.5 phone:gap-2.5 phone:px-3.5 ${GLANCE_FADE}">${list.map((c) => glanceCard(c, zero)).join('')}</div>`;
  const arrow = (dir, label) => button('', { icon: `chevron-${dir}`, variant: 'ghost', act: 'glance-move', data: { dir }, aria: label, cls: 'disabled:opacity-30' });
  setTimeout(syncGlance, 0);
  return `<section class="mt-5 min-w-0 phone:mt-4" aria-label="At a glance">
    <div class="mb-1 flex min-h-control items-center gap-1 phone:min-h-0"><h2 class="min-w-0 flex-1 text-sm font-semibold">At a glance</h2><span data-glance-arrows class="hidden gap-1 phone:!hidden">${arrow('left', 'Earlier cards')}${arrow('right', 'More cards')}</span></div>
    ${dataState(row(sorted, false), row(cards, true))}</section>`;
}
/** Which sides hold more cards: the fade and the arrows follow it. */
function syncGlance() {
  const row = $('[data-glance-row]');
  if (!row) return;
  const max = row.scrollWidth - row.clientWidth;
  const left = row.scrollLeft > 4;
  const right = row.scrollLeft < max - 4;
  row.dataset.more = left && right ? 'both' : left ? 'left' : right ? 'right' : '';
  const arrows = $('[data-glance-arrows]');
  arrows.classList.toggle('hidden', max <= 4);
  arrows.classList.toggle('flex', max > 4);
  $('[data-dir="left"]', arrows).disabled = !left;
  $('[data-dir="right"]', arrows).disabled = !right;
}
document.addEventListener('scroll', (e) => { if (e.target.matches && e.target.matches('[data-glance-row]')) syncGlance(); }, true);
window.addEventListener('resize', syncGlance);
ACTIONS_EXTRA['glance-move'] = (el) => {
  const row = $('[data-glance-row]');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  row.scrollBy({ left: (el.dataset.dir === 'left' ? -1 : 1) * row.clientWidth * 0.75, behavior: calm ? 'auto' : 'smooth' });
};

function viewDashboard() {
  const x = dashboardData();
  const outstanding = x.live.reduce((a, i) => a + totals(i).balance, 0);
  const overdueInv = x.live.filter((i) => invoiceState(i)[0] === 'Overdue');
  const overdueSum = overdueInv.reduce((a, i) => a + totals(i).balance, 0);
  const last = lastDrill();
  const unbilledMin = x.unbilled.reduce((a, i) => a + i.minutes, 0);
  const dueWeek = x.open.filter((t) => t.due && daysUntil(t.due) >= 0 && daysUntil(t.due) <= 7).length;
  const expired = x.renewals.filter((r) => daysUntil(r[2]) < 0).length;
  const done = PROJECTS.filter((p) => statusOf(p).category === 'completed');
  const year = TODAY.getFullYear();
  const nextEnd = x.sprints.length ? Math.min(...x.sprints.map(daysLeft)) : null;
  // each tile and card: only for those who may open what it counts
  const main = [
    can('projects.list') && { label: 'Active Projects', value: String(PROJECTS.filter((p) => statusOf(p).category === 'active').length), icon: 'folder-kanban', foot: `${PROJECTS.length} projects in all`, href: 'projects?filter=active', zeroFoot: 'No projects yet' },
    can('hosting.domains') && { label: 'Renewals Due', value: String(x.renewals.length), icon: 'calendar-clock', foot: expired ? `${expired} past the date` : 'In the next 30 days', href: 'domains?filter=due30', warn: expired > 0, zeroFoot: 'In the next 30 days' },
    can('projects.list') && { label: 'Deployments', value: String(x.deploys.length), icon: 'rocket', foot: 'In the last 7 days', href: 'projects?filter=deployed7' },
    can('projects.works-done') && { label: 'Works Done', value: String(done.length), icon: 'circle-check', foot: `${done.filter((p) => p.completed.getFullYear() === year).length} completed in ${year}`, href: 'works-done', zeroFoot: 'None completed yet' },
  ].filter(Boolean);
  const cards = [
    can('tasks.board') && { label: 'My Open Tasks', value: String(x.open.length), icon: 'list-checks', foot: x.overdue.length ? `${x.overdue.length} overdue` : `${dueWeek} due this week`, href: 'tasks/mine?filter=open', warn: x.overdue.length ? 'error' : '', zeroFoot: 'Nothing to do' },
    can('sprints.backlog') && { label: 'Active Sprints', value: String(x.sprints.length), icon: 'iteration-ccw', foot: nextEnd === null ? 'None running' : nextEnd === 0 ? 'One ends today' : `Next ends in ${nextEnd} ${nextEnd === 1 ? 'day' : 'days'}`, href: 'sprints?filter=mine', zeroFoot: 'None running' },
    can('time.mine') && { label: 'My Hours This Week', value: hours(x.week), icon: 'timer', foot: `${hours(x.weekBillable)} billable`, href: 'time/mine', zero: '0:00', zeroFoot: 'Nothing logged yet' },
    ...(state.role === 'Administrator' ? [
      { label: 'Secrets Not Rotated', value: String(x.stale.length), icon: 'rotate-cw', foot: 'In 180 days or more', href: 'vault?filter=rotation', warn: x.stale.length ? 'warning' : '' },
      { label: 'Last Restore Drill', value: last ? fmt(last.at) : 'Never', icon: 'database-backup', foot: last ? `${drillAge()} days ago${drillOverdue() ? ': due now' : ''}` : 'Due now', href: 'vault/operations', warn: drillOverdue() ? 'warning' : '', zero: 'Never', zeroFoot: 'None recorded' },
      { label: 'Unbilled Hours', value: hours(unbilledMin), icon: 'hourglass', foot: `${x.unbilled.length} entries`, href: 'time/team?filter=unbilled', zero: '0:00', zeroFoot: 'All billed' },
      { label: 'Outstanding Amount', money: true, value: money(outstanding), icon: 'banknote', foot: `${x.live.filter((i) => totals(i).balance > 0).length} issued invoices`, href: 'billing/invoices?filter=outstanding', zero: money(0), zeroFoot: 'Nothing owed' },
      { label: 'Overdue Invoices', value: String(overdueInv.length), icon: 'receipt-text', foot: overdueInv.length ? `${money(overdueSum)} late` : 'None late', href: 'billing/invoices?filter=overdue', warn: overdueInv.length ? 'error' : '', zeroFoot: 'None late' },
    ] : []),
  ].filter(Boolean);

  const row = (icon, main1, sub, aside, href) => `<li><a href="#${href}" class="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-subtle"><span class="flex h-8 w-8 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic(icon)}</span><span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(main1)}</b><span class="block truncate text-xs text-muted-foreground">${esc(sub)}</span></span><span class="flex-none">${aside}</span></a></li>`;
  const list = (title, rows, href, icon, none) => card(dataState(rows.length ? `<ul class="divide-y divide-border/70">${rows.join('')}</ul>` : emptyState(icon, none), emptyState(icon, none)), { title, padded: false, actions: button('View All', { variant: 'ghost', href: `#${href}`, aria: `View All: ${title}` }) });
  const kinds = { Domain: 'globe', Server: 'server' };
  const lists = [
    can('projects.list') && list('Recent Deployments', DEPLOYS.slice().sort((a, b) => b.at - a.at).slice(0, DASH_ROWS).map((dp) => { const e = envById(dp.envId); const p = projectById(e.projectId); const st = ref('deployment-statuses', dp.status); return row('rocket', `${p.name} · ${ref('environment-types', e.type).name}`, `${dp.version} · ${fmtTime(dp.at)} · ${userName(dp.by)}`, pill(st.name, st.color), `projects/${p.id}/environments`); }), 'projects?filter=deployed7', 'rocket', 'No Deployments Yet'),
    can('hosting.domains') && list('Renewals', x.renewals.slice(0, DASH_ROWS).map((r) => row(kinds[r[1]] || 'shield-check', r[0], r[1], expiryPill(r[2]), r[1] === 'Server' ? 'servers?filter=due30' : 'domains?filter=due30')), 'domains?filter=due30', 'calendar-check', 'Nothing Due'),
  ].filter(Boolean);

  return pageHeader(`Good morning, ${me().fullName.split(' ')[0]}`, `${fmt(TODAY)} · The office at a glance`, can('projects.list', 'add') ? button('New Project', { icon: 'plus', variant: 'primary', href: '#projects/new' }) : '')
    + `<div class="grid grid-cols-4 gap-4 phone:grid-cols-2 phone:gap-2.5">${main.map((t) => (state.data === 'loading' || state.data === 'error' ? '' : mainTile(t, state.data === 'empty'))).join('')}</div>
    ${cards.length ? glanceRow(cards) : ''}
    <div class="mt-5 grid grid-cols-2 items-start gap-4 [@media(max-width:999px)]:grid-cols-1">${lists.join('')}</div>`;
}
