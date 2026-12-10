/*
 * The dashboard (WP12, D5): every tile the brief lists, each opening its filtered list (demo/26-filters.js). One summary
 * surface of tiles for everyone, a second one for administrators only; they are dense grids (three or six across on a
 * desktop, two across on a phone), never a stack of cards. Under them, short lists: my sprints, renewals, recent
 * deployments and my tasks that are due soon. A tile shows only to those who may open what it counts.
 */
const BAR_W = ['w-0', 'w-[10%]', 'w-[20%]', 'w-[30%]', 'w-[40%]', 'w-[50%]', 'w-[60%]', 'w-[70%]', 'w-[80%]', 'w-[90%]', 'w-full'];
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

function dashTile(t, zero) {
  return `<a href="#${t.href}" class="group flex min-w-0 flex-col gap-1 bg-card p-3.5 transition-colors hover:bg-subtle focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ring/20">
    <span class="flex items-center gap-2 text-2xs font-semibold uppercase tracking-wider text-muted-foreground"><span class="flex h-6 w-6 flex-none items-center justify-center rounded-ctl bg-brand/10 text-brand">${ic(t.icon, 'icon h-3.5 w-3.5')}</span><span class="min-w-0 truncate"><span class="${t.short ? 'phone:hidden' : ''}">${esc(t.label)}</span>${t.short ? `<span class="desk:hidden">${esc(t.short)}</span>` : ''}</span></span>
    <b class="block truncate font-bold tabular-nums ${t.money ? 'text-xl phone:text-base' : 'text-2xl phone:text-xl'} ${zero ? '' : t.tone || ''}">${esc(zero ? t.zero ?? '0' : t.value)}</b>
    <span class="block truncate text-xs text-muted-foreground">${esc(zero ? t.zeroFoot ?? t.foot : t.foot)}</span></a>`;
}
function dashSurface(title, tiles, cols, badge = '') {
  const grid = (zero) => `<div class="grid gap-px overflow-hidden rounded-b-card bg-border/60 ${cols} phone:grid-cols-2 phone:[&>*:last-child:nth-child(odd)]:col-span-2">${tiles.map((t) => dashTile(t, zero)).join('')}</div>`;
  return card(dataState(grid(false), grid(true)), { title, padded: false, actions: badge });
}

function viewDashboard() {
  const x = dashboardData();
  const money0 = (m) => money(m);
  const outstanding = x.live.reduce((a, i) => a + totals(i).balance, 0);
  const overdueInv = x.live.filter((i) => invoiceState(i)[0] === 'Overdue');
  const overdueSum = overdueInv.reduce((a, i) => a + totals(i).balance, 0);
  const last = lastDrill();
  const unbilledMin = x.unbilled.reduce((a, i) => a + i.minutes, 0);
  const dueWeek = x.open.filter((t) => t.due && daysUntil(t.due) >= 0 && daysUntil(t.due) <= 7).length;
  // each tile: only for those who may open what it counts
  const everyone = [
    can('projects.list') && { label: 'Active Projects', value: String(PROJECTS.filter((p) => statusOf(p).category === 'active').length), icon: 'folder-kanban', foot: `${PROJECTS.length} projects in all`, href: 'projects?filter=active' },
    can('hosting.domains') && { label: 'Renewals Due', value: String(x.renewals.length), icon: 'calendar-clock', foot: 'Domains, SSL, servers · 30 days', href: 'domains?filter=due30', tone: x.renewals.length ? 'text-warning' : '' },
    can('projects.list') && { label: 'Deployments', value: String(x.deploys.length), icon: 'rocket', foot: 'In the last 7 days', href: 'projects?filter=deployed7' },
    can('tasks.board') && { label: 'My Open Tasks', value: String(x.open.length), icon: 'list-checks', foot: `${dueWeek} due this week`, href: 'tasks/mine?filter=open' },
    can('tasks.board') && { label: 'My Overdue Tasks', short: 'Overdue Tasks', value: String(x.overdue.length), icon: 'alarm-clock', foot: x.overdue.length ? 'Past their due date' : 'Nothing is late', href: 'tasks/mine?filter=overdue', tone: x.overdue.length ? 'text-error' : '', zeroFoot: 'Nothing is late' },
    can('time.mine') && { label: 'My Hours This Week', short: 'My Hours', value: hours(x.week), icon: 'timer', foot: `${hours(x.weekBillable)} billable`, href: 'time/mine', zero: '0:00', zeroFoot: 'Nothing logged yet' },
  ].filter(Boolean);
  const admin = state.role === 'Administrator' ? [
    { label: 'Secrets Not Rotated', short: 'Not Rotated', value: String(x.stale.length), icon: 'rotate-cw', foot: 'In 180 days or more', href: 'vault?filter=rotation', tone: x.stale.length ? 'text-warning' : '' },
    { label: 'Last Restore Drill', short: 'Last Drill', value: last ? fmt(last.at) : 'Never', icon: 'database-backup', foot: last ? (drillOverdue() ? `${drillAge()} days ago: due now` : `${drillAge()} days ago`) : 'None recorded', href: 'vault/operations', tone: drillOverdue() ? 'text-warning' : '', zero: 'Never', zeroFoot: 'None recorded' },
    { label: 'Billable, Not Invoiced', short: 'Unbilled Hours', value: hours(unbilledMin), icon: 'hourglass', foot: `${x.unbilled.length} entries`, href: 'time/team?filter=unbilled', zero: '0:00', zeroFoot: 'All billed' },
    { label: 'Outstanding', money: true, value: money0(outstanding), icon: 'banknote', foot: `${x.live.filter((i) => totals(i).balance > 0).length} issued invoices`, href: 'billing/invoices?filter=outstanding', zero: money0(0), zeroFoot: 'Nothing owed' },
    { label: 'Overdue Invoices', value: String(overdueInv.length), icon: 'receipt-text', foot: overdueInv.length ? `${money0(overdueSum)} late` : 'None late', href: 'billing/invoices?filter=overdue', tone: overdueInv.length ? 'text-error' : '', zeroFoot: 'None late' },
  ] : [];

  const row = (icon, main, sub, aside, href) => `<li><a href="#${href}" class="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-subtle"><span class="flex h-8 w-8 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic(icon)}</span><span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(main)}</b><span class="block truncate text-xs text-muted-foreground">${esc(sub)}</span></span><span class="flex-none">${aside}</span></a></li>`;
  const sprintRows = x.sprints.map((s) => {
    const pct = s.committed.points ? Math.round((s.done.points / s.committed.points) * 100) : 0;
    const dl = daysLeft(s);
    return `<li><a href="#sprints?filter=mine" class="block px-4 py-2.5 text-sm hover:bg-subtle"><span class="flex items-center gap-2"><b class="min-w-0 flex-1 truncate font-medium">${esc(projectById(s.projectId).name)} · ${esc(s.name)}</b>${pill(dl === 0 ? 'Ends today' : `${dl} ${dl === 1 ? 'day' : 'days'} left`, dl <= 1 ? 'warning' : 'info', 'iteration-ccw')}</span>
      <span class="mt-1.5 flex items-center gap-2"><span class="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"><span class="block h-full rounded-full bg-brand ${BAR_W[Math.min(10, Math.round(pct / 10))]}"></span></span><span class="flex-none text-xs text-muted-foreground">${s.done.points} of ${s.committed.points} points done</span></span></a></li>`;
  }).join('');
  const soon = x.open.filter((t) => t.due).sort((a, b) => a.due - b.due).slice(0, 4);
  const lists = [
    can('sprints.backlog') && card(dataState(x.sprints.length ? `<ul class="divide-y divide-border/70">${sprintRows}</ul>` : emptyState('iteration-ccw', 'No Active Sprint', 'None of your projects has a sprint running.'), emptyState('iteration-ccw', 'No Active Sprint', 'None of your projects has a sprint running.')), { title: 'My Sprints', padded: false, cls: 'col-span-3 phone:col-span-1', actions: button('Backlog', { variant: 'ghost', href: '#sprints?filter=mine' }) }),
    can('tasks.board') && card(dataState(soon.length ? `<ul class="divide-y divide-border/70">${soon.map((t) => row('list-checks', `${t.id} ${t.title}`, projectById(t.projectId).name, dueText(t), 'tasks/mine?filter=open')).join('')}</ul>` : emptyState('list-checks', 'Nothing Due Soon'), emptyState('list-checks', 'Nothing Due Soon')), { title: 'My Tasks Due Soon', padded: false, cls: 'col-span-2 phone:col-span-1', actions: button('My Tasks', { variant: 'ghost', href: '#tasks/mine' }) }),
    can('projects.list') && card(dataState(`<ul class="divide-y divide-border/70">${DEPLOYS.slice().sort((a, b) => b.at - a.at).slice(0, 4).map((dp) => { const e = envById(dp.envId); const p = projectById(e.projectId); const st = ref('deployment-statuses', dp.status); return row('rocket', `${p.name} · ${ref('environment-types', e.type).name}`, `${dp.version} · ${fmtTime(dp.at)} · ${userName(dp.by)}`, pill(st.name, st.color), `projects/${p.id}/environments`); }).join('')}</ul>`, emptyState('rocket', 'No Deployments Yet')), { title: 'Recent Deployments', padded: false, cls: 'col-span-3 phone:col-span-1', actions: button('Deployed This Week', { variant: 'ghost', href: '#projects?filter=deployed7' }) }),
    can('hosting.domains') && card(dataState(`<ul class="divide-y divide-border/70">${x.renewals.slice(0, 4).map((r) => `<li><a href="#domains?filter=due30" class="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-subtle"><span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(r[0])}</b><span class="block text-xs text-muted-foreground">${esc(r[1])}</span></span>${expiryPill(r[2])}</a></li>`).join('')}</ul>`, emptyState('calendar-check', 'Nothing Due')), { title: 'Renewals Due', padded: false, cls: 'col-span-2 phone:col-span-1', actions: button('All Domains', { variant: 'ghost', href: '#domains?filter=due30' }) }),
  ].filter(Boolean);

  return pageHeader(`Good morning, ${me().fullName.split(' ')[0]}`, `${fmt(TODAY)} · The office at a glance`, can('projects.list', 'add') ? button('New Project', { icon: 'plus', variant: 'primary', href: '#projects/new' }) : '')
    + `<div class="grid gap-4">
      ${dashSurface('At a Glance', everyone, 'grid-cols-3 lg:grid-cols-6')}
      ${admin.length ? dashSurface('Administrators', admin, 'grid-cols-3 [&>*:last-child:nth-child(3n+2)]:col-span-2 [@media(min-width:1130px)]:grid-cols-5 [@media(min-width:1130px)]:[&>*:last-child:nth-child(3n+2)]:col-span-1', pill('Administrators only', 'brand', 'shield')) : ''}
    </div>
    <div class="mt-4 grid grid-cols-5 items-start gap-4 phone:grid-cols-1">${lists.join('')}</div>`;
}
