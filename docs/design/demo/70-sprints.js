const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/*
 * Sprints (D4): the backlog page (a project's active sprint, planned sprints and backlog, with counts and points),
 * New and Edit Sprint, Start, Complete (where the unfinished tasks go), the sprint's dialog with its burndown, and
 * Move to Sprint. The board's Sprint filter and the points on cards are in demo/60-tasks.js.
 */
let backlogProject = 1;
const ptsOf = (list) => list.reduce((a, t) => a + (t.points || 0), 0);
const pointsPill = (t) => (t.points === null || t.points === undefined ? '' : `<span class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand/10 px-1.5 text-2xs font-bold text-brand" title="${t.points} points">${t.points}</span>`);
const daysLeft = (s) => Math.max(0, daysUntil(s.end));
const canPlan = (projectId) => state.role === 'Administrator' || projectById(projectId).leadId === me().id;

function sprintTaskRow(t) {
  const s = taskStatus(t);
  return `<li class="flex items-center gap-3 px-4 py-2.5 text-sm" draggable="true" data-drag-sprint="${t.id}">
    <span class="hidden flex-none cursor-grab text-muted-foreground desk:inline" aria-hidden="true">${ic('grip-vertical', 'icon h-4 w-4')}</span>
    <button type="button" data-act="open-task" data-id="${t.id}" class="min-w-0 flex-1 text-left"><span class="text-xs font-semibold text-muted-foreground">${esc(t.id)}</span> <span class="font-medium">${esc(t.title)}</span></button>
    <span class="flex flex-none items-center gap-2">${pill(s.name, s.color)}<span class="phone:hidden">${t.assigneeId ? avatar(userName(t.assigneeId), 'h-6 w-6 text-2xs') : ''}</span>${pointsPill(t)}
    ${button('', { icon: 'ellipsis', variant: 'ghost', aria: `Move ${t.id} to a sprint`, act: 'move-to-sprint', data: { id: t.id } })}</span></li>`;
}
function sprintBlock(s, tasks) {
  const done = tasks.filter((t) => taskStatus(t).category === 'done');
  const tone = s.status === 'active' ? 'success' : 'info';
  const head = `<header class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/60 px-4 py-3">
    <button type="button" data-act="open-sprint" data-id="${s.id}" class="min-w-0 text-left"><b class="text-sm font-semibold hover:underline">${esc(s.name)}</b> ${pill(s.status === 'active' ? 'Active' : 'Planned', tone)}<span class="block text-xs text-muted-foreground">${fmt(s.start)} to ${fmt(s.end)}${s.status === 'active' ? ` · ${plural(daysLeft(s), 'day')} left` : ''} · ${esc(s.goal)}</span></button>
    <span class="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>${plural(tasks.length, 'task')} · ${plural(ptsOf(tasks), 'point')}${s.status === 'active' ? ` · ${ptsOf(done)} done` : ''}</span>
    ${canPlan(s.projectId) ? (s.status === 'active' ? button('Complete', { icon: 'flag', variant: 'primary', act: 'sprint-complete', data: { id: s.id } }) : button('Start', { icon: 'play', variant: 'primary', act: 'sprint-start', data: { id: s.id } })) : ''}
    ${canPlan(s.projectId) ? button('', { icon: 'pencil', variant: 'ghost', aria: `Edit ${s.name}`, act: 'sprint-form', data: { id: s.id } }) : ''}</span></header>`;
  return `<section class="${CARD} min-w-0 overflow-hidden" data-drop-sprint="${s.id}">${head}${tasks.length ? `<ul class="divide-y divide-border/70">${tasks.map(sprintTaskRow).join('')}</ul>` : `<p class="px-4 py-5 text-center text-sm text-muted-foreground">Drag tasks here, or use Move to Sprint.</p>`}</section>`;
}
function viewBacklog() {
  const p = projectById(backlogProject);
  const tasks = TASKS.filter((t) => t.projectId === p.id);
  const active = SPRINTS.find((s) => s.projectId === p.id && s.status === 'active');
  const planned = SPRINTS.filter((s) => s.projectId === p.id && s.status === 'planned');
  const backlog = tasks.filter((t) => !t.sprintId && taskStatus(t).category !== 'done');
  const closed = SPRINTS.filter((s) => s.projectId === p.id && s.status === 'closed');
  return pageHeader('Backlog and Sprints', "A project's active sprint, its planned sprints and its backlog", canPlan(p.id) ? button('New Sprint', { icon: 'plus', variant: 'primary', act: 'sprint-form' }) : '')
    + `<div class="mb-4 flex flex-wrap items-end gap-3">${field('Project', select('backlog-project', PROJECTS.filter((x) => statusOf(x).category === 'active').map((x) => ({ value: x.id, label: `${x.name} (${x.prefix})` })), p.id, null), { span: 'desk:w-96 w-full' })}
      <span class="ml-auto text-sm text-muted-foreground phone:hidden">Leads and administrators plan, start and complete; members move tasks.</span></div>`
    + dataState(`<div class="grid gap-4">
      ${active ? sprintBlock(active, tasks.filter((t) => t.sprintId === active.id)) : card(emptyState('iteration-ccw', 'No Active Sprint', 'Start a planned sprint when the team is ready.'), { padded: false })}
      ${planned.map((s) => sprintBlock(s, tasks.filter((t) => t.sprintId === s.id))).join('')}
      <section class="${CARD} min-w-0 overflow-hidden" data-drop-sprint="0"><header class="flex flex-wrap items-center gap-3 border-b border-border/60 px-4 py-3"><b class="text-sm font-semibold">Backlog</b><span class="text-xs text-muted-foreground">Tasks in no sprint and not done · ${plural(backlog.length, 'task')} · ${plural(ptsOf(backlog), 'point')}</span><span class="ml-auto">${can('tasks.board', 'add') ? button('New Task', { icon: 'plus', act: 'task-form', data: { project: p.id } }) : ''}</span></header>
        ${backlog.length ? `<ul class="divide-y divide-border/70">${backlog.map(sprintTaskRow).join('')}</ul>` : emptyState('inbox', 'The Backlog Is Empty')}</section>
      ${closed.length ? card(`<ul class="divide-y divide-border/70">${closed.map((s) => `<li class="flex items-center gap-3 px-4 py-2.5 text-sm"><button type="button" data-act="open-sprint" data-id="${s.id}" class="min-w-0 flex-1 text-left"><b class="font-medium hover:underline">${esc(s.name)}</b> <span class="text-xs text-muted-foreground">${fmt(s.start)} to ${fmt(s.end)} · ${s.done.points} of ${s.committed.points} points done</span></button>${pill('Closed', 'muted')}${printBtn(`Sprint Report: ${s.name}`)}</li>`).join('')}</ul>`, { title: 'Closed Sprints', padded: false }) : ''}
    </div>`, card(emptyState('iteration-ccw', 'No Sprints Yet', 'Plan the first sprint of this project.', canPlan(p.id) ? button('New Sprint', { icon: 'plus', variant: 'primary', act: 'sprint-form' }) : ''), { padded: false }));
}

/** The burndown: points left each day against the ideal line. An SVG drawn with token colours. */
function burndown(s) {
  const days = Math.round((s.end - s.start) / 86400000);
  const work = [];
  for (let i = 0; i <= days; i += 1) { const dt = addDays(s.start, i); if (dt.getDay() !== 0 && dt.getDay() !== 6) work.push(dt); }
  const n = work.length - 1;
  const max = s.committed.points;
  const W = 560; const H = 220; const L = 34; const B = 26; const R = 10; const Tp = 10;
  const x = (i) => L + (i / n) * (W - L - R);
  const y = (v) => Tp + (1 - v / max) * (H - Tp - B);
  const ideal = `M${x(0)},${y(max)} L${x(n)},${y(0)}`;
  const actual = s.burn.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const ticks = [0, Math.round(max / 2), max];
  return `<svg viewBox="0 0 ${W} ${H}" class="w-full" role="img" aria-label="Burndown: ${s.burn[s.burn.length - 1]} of ${max} points left">
    ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="stroke-border" stroke-width="1"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="fill-muted-foreground" font-size="11">${v}</text>`).join('')}
    ${work.map((dt, i) => (i % 2 === 0 || i === n ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="fill-muted-foreground" font-size="10">${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}</text>` : '')).join('')}
    <path d="${ideal}" fill="none" class="stroke-muted-foreground" stroke-width="1.5" stroke-dasharray="5 4"/>
    <path d="${actual}" fill="none" class="stroke-brand" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${s.burn.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3" class="fill-brand"/>`).join('')}
  </svg>
  <p class="mt-1 flex flex-wrap gap-4 text-xs text-muted-foreground"><span class="flex items-center gap-1.5"><span class="inline-block h-0.5 w-5 bg-brand"></span>Points left (a snapshot a day)</span><span class="flex items-center gap-1.5"><span class="inline-block w-5 border-t-2 border-dashed border-muted-foreground"></span>Ideal</span></p>`;
}
function openSprint(id) {
  const s = sprintById(id);
  const stat = (label, value, sub, tone = '') => `<div class="rounded-card bg-subtle p-3"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">${esc(label)}</p><p class="mt-1 text-2xl font-bold ${tone}">${esc(value)}</p><p class="text-xs text-muted-foreground">${esc(sub)}</p></div>`;
  const carried = s.carried || [];
  const body = s.status === 'planned'
    ? `${facts([['Goal', s.goal], ['Dates', `${fmt(s.start)} to ${fmt(s.end)}`], ['Tasks', `${TASKS.filter((t) => t.sprintId === s.id).length}`], ['Points', String(ptsOf(TASKS.filter((t) => t.sprintId === s.id)))]])}<p class="mt-3 text-sm text-muted-foreground">Not started: its numbers and burndown begin at Start.</p>`
    : `<p class="mb-3 text-sm"><b>Goal:</b> ${esc(s.goal)}</p>
      <div class="grid grid-cols-4 gap-3 phone:grid-cols-2">${stat('Dates', `${pad(s.start.getDate())}/${pad(s.start.getMonth() + 1)} to ${pad(s.end.getDate())}/${pad(s.end.getMonth() + 1)}`, s.status === 'active' ? `${plural(daysLeft(s), 'day')} left` : `Closed ${fmt(s.closedAt)}`)}${stat('Committed', `${s.committed.points} pts`, `${plural(s.committed.tasks, 'task')} at Start`)}${stat('Done', `${s.done.points} pts`, plural(s.done.tasks, 'task'), 'text-success')}${stat('Carried Over', `${carried.reduce((a, c) => a + c.points, 0)} pts`, plural(carried.length, 'task'), carried.length ? 'text-warning' : '')}</div>
      <h3 class="mb-2 mt-4 text-sm font-semibold">Burndown</h3>${burndown(s)}
      ${carried.length ? `<h3 class="mb-2 mt-4 text-sm font-semibold">Carried Over</h3><ul class="divide-y divide-border/70 rounded-card border border-border/70">${carried.map((c) => `<li class="flex items-center gap-3 px-3 py-2 text-sm"><span class="min-w-0 flex-1 truncate"><b class="text-xs text-muted-foreground">${esc(c.id)}</b> ${esc(c.title)}</span><span class="text-xs text-muted-foreground">to ${esc(c.to)}</span>${pointsPill(c)}</li>`).join('')}</ul>` : ''}
      ${s.status === 'closed' ? '<p class="mt-3 text-xs text-muted-foreground">A closed sprint reads its own snapshots and carryovers: later changes to its tasks never rewrite this report.</p>' : ''}`;
  openDialog({ title: s.name, size: 'lg', body, foot: `${button('Close', { act: 'close' })}${s.status !== 'planned' ? printBtn(`Sprint Report: ${s.name}`) : ''}${canPlan(s.projectId) && s.status !== 'closed' ? button('Edit', { icon: 'pencil', variant: 'primary', act: 'sprint-form', data: { id: s.id } }) : ''}` });
}
function openSprintForm(id) {
  const s = id ? sprintById(id) : null;
  openDialog({ title: s ? `Edit ${s.name}` : 'New Sprint', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
    ${field('Name *', input('name', s ? s.name : 'Sprint 14'))}
    ${field('Project', `<div class="rounded-ctl border border-border bg-subtle px-3 py-2 text-sm">${esc(projectById(s ? s.projectId : backlogProject).name)}</div>`)}
    ${field('Start Date *', input('start', s ? fmt(s.start) : '28/12/2026', { placeholder: 'dd/mm/yyyy' }))}
    ${field('End Date *', input('end', s ? fmt(s.end) : '08/01/2027', { placeholder: 'dd/mm/yyyy' }), { hint: 'On or after the start date.' })}
    ${field('Goal', textarea('goal', s ? s.goal : '', 2), { optional: true, span: 'col-span-2 phone:col-span-1' })}
  </form>`, foot: `${s && s.status === 'planned' ? button('Delete', { icon: 'trash-2', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'sprint-delete', data: { name: s.name } }) : ''}${saveFoot(s ? 'Save' : 'Add Sprint', { icon: s ? 'check' : 'plus' })}` });
}
function openComplete(id) {
  const s = sprintById(id);
  const open = TASKS.filter((t) => t.sprintId === s.id && taskStatus(t).category !== 'done');
  const next = SPRINTS.filter((x) => x.projectId === s.projectId && x.status === 'planned');
  openDialog({ title: `Complete ${s.name}`, body: `<div class="grid grid-cols-3 gap-3 text-center phone:grid-cols-3">${[['Done', plural(s.done.tasks, 'task'), 'text-success'], ['Not Done', `${open.length} tasks`, 'text-warning'], ['Points Left', String(ptsOf(open)), '']].map(([l, v, c]) => `<div class="rounded-card bg-subtle p-3"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">${l}</p><p class="mt-1 text-lg font-bold ${c}">${v}</p></div>`).join('')}</div>
    <div class="mt-4">${field('Move the unfinished tasks to *', select('to', [...next.map((x) => ({ value: x.id, label: `${x.name} (planned, starts ${fmt(x.start)})` })), { value: '0', label: 'The backlog' }], next[0] ? next[0].id : '0', null))}</div>
    <ul class="mt-3 divide-y divide-border/70 rounded-card border border-border/70">${open.map((t) => `<li class="flex items-center gap-3 px-3 py-2 text-sm"><span class="min-w-0 flex-1 truncate"><b class="text-xs text-muted-foreground">${esc(t.id)}</b> ${esc(t.title)}</span>${pointsPill(t)}</li>`).join('')}</ul>
    <p class="mt-3 text-xs text-muted-foreground">Completing writes the final snapshot and closes the sprint. It cannot be reopened.</p>`, foot: saveFoot('Complete Sprint', { icon: 'flag', act: 'demo-save' }) });
}
function openMoveToSprint(id) {
  const t = taskById(id);
  const options = [...SPRINTS.filter((s) => s.projectId === t.projectId && s.status !== 'closed').map((s) => ({ id: s.id, label: `${s.name} (${s.status === 'active' ? 'active' : `planned, ${fmt(s.start)}`})` })), { id: 0, label: 'The backlog' }];
  openDialog({ title: `Move ${t.id} to`, size: 'sm', body: `<p class="mb-3 truncate text-sm text-muted-foreground">${esc(t.title)}</p><div class="grid gap-1">${options.map((o) => `<button type="button" data-act="sprint-move-to" data-id="${t.id}" data-sprint="${o.id}" class="flex items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-sm hover:bg-muted phone:h-tap ${(t.sprintId || 0) === o.id ? 'bg-subtle font-semibold' : ''}">${ic(o.id ? 'iteration-ccw' : 'inbox')}${esc(o.label)}${(t.sprintId || 0) === o.id ? '<span class="ml-auto text-xs text-muted-foreground">Now</span>' : ''}</button>`).join('')}</div>` });
}

Object.assign(ACTIONS_EXTRA, {
  'open-sprint': (el) => openSprint(el.dataset.id),
  'sprint-form': (el) => openSprintForm(el.dataset.id),
  'sprint-start': (el) => { const s = sprintById(el.dataset.id); const active = SPRINTS.find((x) => x.projectId === s.projectId && x.status === 'active'); if (active) { confirmDialog({ title: 'A Sprint Is Already Active', text: `${active.name} is still active. A project has one active sprint at a time: complete it first.`, yes: 'OK', icon: 'circle-alert', onYes: () => {} }); return; } confirmDialog({ title: `Start ${s.name}`, text: 'Its tasks and points are recorded now as what was committed.', yes: 'Start', icon: 'play', onYes: () => toast(`${s.name} started. (Demo)`) }); },
  'sprint-complete': (el) => openComplete(el.dataset.id),
  'sprint-delete': (el) => confirmDialog({ title: 'Delete Sprint', text: `Delete ${el.dataset.name}? Its tasks go back to the backlog. Only a planned sprint can be deleted.`, yes: 'Delete', icon: 'trash-2', danger: true, onYes: () => { closeDialog(); toast('Sprint deleted. (Demo)'); } }),
  'move-to-sprint': (el) => openMoveToSprint(el.dataset.id),
  'sprint-move-to': (el) => { const t = taskById(el.dataset.id); t.sprintId = Number(el.dataset.sprint) || null; closeDialog(); render(); toast(`${t.id} moved to ${t.sprintId ? sprintById(t.sprintId).name : 'the backlog'}.`); },
});
document.addEventListener('dragstart', (e) => { const r = e.target.closest && e.target.closest('[data-drag-sprint]'); if (r) e.dataTransfer.setData('text/sprint-task', r.dataset.dragSprint); });
document.addEventListener('dragover', (e) => { if (e.target.closest && e.target.closest('[data-drop-sprint]')) e.preventDefault(); });
document.addEventListener('drop', (e) => { const box = e.target.closest && e.target.closest('[data-drop-sprint]'); const id = e.dataTransfer.getData('text/sprint-task'); if (!box || !id) return; e.preventDefault(); const t = taskById(id); t.sprintId = Number(box.dataset.dropSprint) || null; render(); toast(`${t.id} moved to ${t.sprintId ? sprintById(t.sprintId).name : 'the backlog'}.`); });
document.addEventListener('change', (e) => { const n = e.target.getAttribute && e.target.getAttribute('name'); if (n === 'backlog-project') { backlogProject = Number(e.target.value); render(); } });
