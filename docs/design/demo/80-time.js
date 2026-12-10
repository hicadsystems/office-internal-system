/*
 * Time (D4): My Time (a week on a desktop, a day on a phone, with totals), the running timer, Log Time, the task's
 * Time tab (demo/60-tasks.js), and Team Time with its totals. Time is whole minutes; hours show as h:mm.
 */
let timerRunning = true;
let phoneDay = 3; // Thursday 10/12/2026 (Monday is 0)
const WEEK = Array.from({ length: 7 }, (_, i) => addDays(d(2026, 12, 7), i));
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function timerOn() { return timerRunning && TIMER.userId === me().id; }
const timerMinutes = () => Math.max(1, Math.ceil((new Date(2026, 11, 10, 11, 2) - TIMER.startedAt) / 60000));
/** Start my timer (one a person): the demo moves the one running timer to me. */
function startTimer(projectId, task, note = '') { Object.assign(TIMER, { userId: me().id, projectId, task: task || '', startedAt: new Date(2026, 11, 10, 10, 44), note }); timerRunning = true; render(); }
function elapsed() { const m = Math.max(0, Math.round((new Date(2026, 11, 10, 11, 2) - TIMER.startedAt) / 60000)); return `${Math.floor(m / 60)}:${pad(m % 60)}`; }

function entryCard(x) {
  const locked = !!x.invoiceId;
  return `<button type="button" data-act="${locked ? 'entry-locked' : 'log-time'}" data-entry="${TIME.indexOf(x)}" class="block w-full rounded-ctl border border-border/70 bg-background px-2.5 py-2 text-left text-xs shadow-sm hover:bg-subtle">
    <span class="flex items-center gap-1"><b class="font-mono text-sm">${hours(x.minutes)}</b>${x.billable ? '' : `<span class="ml-auto rounded-full bg-muted px-1.5 text-2xs text-muted-foreground">Not billable</span>`}${locked ? `<span class="ml-auto text-muted-foreground" title="On an invoice: it can no longer change">${ic('lock', 'icon h-3 w-3')}</span>` : ''}</span>
    <span class="mt-0.5 block truncate font-medium">${esc(projectById(x.project).name)}</span>
    <span class="block truncate text-muted-foreground">${x.task ? `${esc(x.task)} · ` : ''}${esc(x.note || '')}</span></button>`;
}
const mineProjects = () => PROJECTS.filter((p) => p.leadId === me().id || p.memberIds.includes(me().id));
function timerCard() {
  if (!timerOn()) {
    return card(`<div class="flex flex-wrap items-end gap-3">${field('Project', select('t-project', mineProjects().map((p) => ({ value: p.id, label: p.name })), String((mineProjects()[0] || { id: 1 }).id), null), { span: 'w-56 phone:w-full' })}${field('Task', select('t-task', TASKS.filter((t) => t.projectId === (mineProjects()[0] || { id: 1 }).id).map((t) => ({ value: t.id, label: `${t.id} ${t.title}` })), '', 'No task'), { optional: true, span: 'w-72 phone:w-full' })}${field('Note', input('t-note', ''), { optional: true, span: 'min-w-0 flex-1' })}${button('Start Timer', { icon: 'play', variant: 'primary', act: 'timer-start' })}</div>`, { title: 'Timer', cls: 'mb-4' });
  }
  return `<section class="${CARD} mb-4 flex flex-wrap items-center gap-4 border-success/40 p-4">
    <span class="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-success-soft text-success">${ic('timer', 'icon h-6 w-6')}</span>
    <div class="min-w-0 flex-1"><p class="text-2xs font-semibold uppercase tracking-wider text-success">Timer running since ${pad(TIMER.startedAt.getHours())}:${pad(TIMER.startedAt.getMinutes())}</p><p class="font-mono text-3xl font-bold" data-timer>${elapsed()}</p><p class="truncate text-sm text-muted-foreground">${esc(projectById(TIMER.projectId).name)} · ${esc(TIMER.task)} · ${esc(TIMER.note)}</p></div>
    ${button('Stop', { icon: 'square', variant: 'danger', act: 'timer-stop' })}
    <p class="w-full text-xs text-muted-foreground">Only the start is kept on the server: the timer survives a reload or another device. Stop opens Log Time with the minutes, rounded up, for you to check.</p></section>`;
}
function viewMyTime() {
  const mine = TIME.filter((x) => x.who === me().id && x.date >= WEEK[0] && x.date <= WEEK[6]);
  const dayTotal = (dt) => mine.filter((x) => sameDay(x.date, dt)).reduce((a, x) => a + x.minutes, 0);
  const week = mine.reduce((a, x) => a + x.minutes, 0);
  const billable = mine.filter((x) => x.billable).reduce((a, x) => a + x.minutes, 0);
  const desk = `<div class="grid grid-cols-7 gap-2 phone:hidden">${WEEK.map((dt, i) => { const today = sameDay(dt, TODAY); const list = mine.filter((x) => sameDay(x.date, dt)); return `<section class="flex min-w-0 flex-col rounded-card ${today ? 'bg-brand/5 ring-2 ring-brand/40' : 'bg-muted/40 ring-1 ring-border/60'} ${i > 4 ? 'opacity-80' : ''}">
      <header class="flex items-baseline justify-between px-2.5 pb-1.5 pt-2"><span class="text-xs font-semibold ${today ? 'text-brand' : 'text-muted-foreground'}">${DAY_NAMES[i]} ${pad(dt.getDate())}/${pad(dt.getMonth() + 1)}</span><b class="font-mono text-sm">${hours(dayTotal(dt))}</b></header>
      <div class="flex flex-1 flex-col gap-1.5 p-1.5 pt-0">${list.map(entryCard).join('')}${dt <= TODAY ? `<button type="button" data-act="log-time" data-date="${fmt(dt)}" class="rounded-ctl border border-dashed border-input py-1.5 text-xs text-muted-foreground hover:bg-background">${ic('plus', 'icon mr-0.5 inline h-3 w-3')}Log</button>` : ''}</div></section>`; }).join('')}</div>`;
  const dt = WEEK[phoneDay];
  const phone = `<div class="desk:hidden"><div class="mb-3 grid grid-cols-7 gap-1">${WEEK.map((w, i) => `<button type="button" data-act="time-day" data-day="${i}" class="flex flex-col items-center rounded-ctl py-1.5 text-xs ${i === phoneDay ? 'bg-brand text-brand-foreground' : sameDay(w, TODAY) ? 'bg-brand/10 text-brand' : 'bg-muted text-muted-foreground'}"><span>${DAY_NAMES[i][0]}</span><b>${w.getDate()}</b></button>`).join('')}</div>
    <div class="mb-2 flex items-baseline justify-between"><b class="text-sm">${DAY_NAMES[phoneDay]} ${fmt(dt)}</b><b class="font-mono">${hours(dayTotal(dt))}</b></div>
    <div class="grid gap-2">${mine.filter((x) => sameDay(x.date, dt)).map(entryCard).join('') || card(emptyState('timer', 'Nothing Logged', 'Log time for this day.'), { padded: false })}</div></div>`;
  return pageHeader('My Time', `${fmt(WEEK[0])} to ${fmt(WEEK[6])}`, `${button('', { icon: 'chevron-left', aria: 'Previous week' })}${button('This Week', { act: 'noop' })}${button('', { icon: 'chevron-right', aria: 'Next week', disabled: true })}${printBtn(`Timesheet: ${me().fullName}, week of ${fmt(WEEK[0])}`)}${exportBtn('My Time')}${button('Log Time', { icon: 'plus', variant: 'primary', act: 'log-time' })}`)
    + timerCard()
    + `<div class="mb-4 grid grid-cols-3 gap-3 phone:grid-cols-3">${[['This Week', hours(week)], ['Billable', hours(billable)], ['Not Billable', hours(week - billable)]].map(([l, v]) => `<div class="${CARD} p-3"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">${l}</p><p class="mt-1 font-mono text-2xl font-bold">${v}</p></div>`).join('')}</div>`
    + dataState(desk + phone, card(emptyState('timer', 'Nothing Logged This Week', 'Start the timer, or log time by hand.', button('Log Time', { icon: 'plus', variant: 'primary', act: 'log-time' })), { padded: false }));
}
function openLogTime({ entry, date, task, minutes } = {}) {
  const x = entry !== undefined ? TIME[Number(entry)] : null;
  const m = x ? x.minutes : minutes || 0;
  const pid = x ? x.project : task ? taskById(task).projectId : 1;
  openDialog({ title: x ? 'Edit Time' : 'Log Time', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
    ${field('Date *', input('date', x ? fmt(x.date) : date || fmt(TODAY), { placeholder: 'dd/mm/yyyy' }), { hint: 'No future dates. After 31 days only an administrator changes an entry.' })}
    ${field('Project *', select('project', PROJECTS.filter((p) => state.role === 'Administrator' || p.leadId === me().id || p.memberIds.includes(me().id)).map((p) => ({ value: p.id, label: p.name })), pid, null), { hint: 'Only the projects you belong to.' })}
    ${field('Task', select('task', TASKS.filter((t) => t.projectId === pid).map((t) => ({ value: t.id, label: `${t.id} ${t.title}` })), x ? x.task || '' : task || '', 'No task'), { optional: true, span: 'col-span-2 phone:col-span-1' })}
    <div><span class="${LABEL}">Time *</span><div class="flex items-center gap-2">${input('h', Math.floor(m / 60), { type: 'number', cls: 'w-20', attrs: 'min="0" max="24" aria-label="Hours"' })}<span class="text-sm text-muted-foreground">h</span>${input('m', m % 60, { type: 'number', cls: 'w-20', attrs: 'min="0" max="59" aria-label="Minutes"' })}<span class="text-sm text-muted-foreground">m</span></div><span class="mt-1 block text-xs text-muted-foreground">Up to 24 hours a day in all.</span></div>
    <div class="flex items-end pb-2">${toggle('billable', x ? x.billable : true, 'Billable')}</div>
    ${field('Note', input('note', x ? x.note : TIMER.note), { optional: true, span: 'col-span-2 phone:col-span-1' })}
  </form>`, foot: `${x ? button('Delete', { icon: 'trash-2', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'entry-delete' }) : ''}${saveFoot(x ? 'Save' : 'Log Time', { icon: x ? 'check' : 'plus', act: 'time-save' })}` });
  window.editingEntry = x ? TIME.indexOf(x) : null; // which entry the form saves (demo/86-flows.js)
}

function viewTeamTime() {
  const leads = PROJECTS.filter((p) => p.leadId === me().id).map((p) => p.id);
  const seen = (state.role === 'Administrator' ? TIME : TIME.filter((x) => leads.includes(x.project))).filter((x) => activeFilter('time/team') !== 'unbilled' || (x.billable && !x.invoiceId));
  const filters = [
    { name: 'person', label: 'Person', options: USERS.map((u) => ({ value: u.id, label: u.fullName })), placeholder: 'Everyone' },
    { name: 'project', label: 'Project', options: PROJECTS.map((p) => ({ value: p.id, label: p.name })), placeholder: 'All Projects' },
    { name: 'billable', label: 'Billable', options: ['Billable', 'Not billable'], placeholder: 'Billable or Not' },
  ];
  window.currentFilters = filters;
  const sum = (list) => list.reduce((a, x) => a + x.minutes, 0);
  const people = [...new Set(seen.map((x) => x.who))];
  const projects = [...new Set(seen.map((x) => x.project))];
  const totalsCard = (title, keys, label, pick) => card(`<ul class="divide-y divide-border/70">${keys.map((k) => { const l = seen.filter((x) => pick(x) === k); return `<li class="flex items-center gap-3 px-4 py-2 text-sm"><span class="min-w-0 flex-1 truncate">${esc(label(k))}</span><span class="text-xs text-muted-foreground">${hours(sum(l.filter((x) => x.billable)))} billable</span><b class="w-16 text-right font-mono">${hours(sum(l))}</b></li>`; }).join('')}<li class="flex items-center gap-3 bg-subtle px-4 py-2 text-sm font-semibold"><span class="flex-1">Total</span><b class="w-16 text-right font-mono">${hours(sum(seen))}</b></li></ul>`, { title, padded: false });
  // administrators: billable time that is not on an invoice yet, and the way to an invoice draft
  const unbilled = seen.filter((x) => x.billable && !x.invoiceId);
  const unbilledNote = can('billing.invoices') && unbilled.length ? `<div class="mb-3 flex flex-wrap items-center gap-3 rounded-card border border-border/70 bg-subtle px-4 py-3 text-sm">${ic('hourglass', 'icon flex-none text-muted-foreground')}<span class="min-w-[13rem] flex-1"><b>${hours(unbilled.reduce((a, x) => a + x.minutes, 0))} billable hours</b> in ${unbilled.length} entries are not on an invoice.</span>${activeFilter('time/team') ? '' : button('Show Them', { icon: 'funnel', href: '#time/team?filter=unbilled' })}${button('Draft an Invoice', { icon: 'receipt', variant: 'primary', act: 'invoice-new' })}</div>` : '';
  return pageHeader('Team Time', state.role === 'Administrator' ? "Everyone's time" : 'Time on the projects you lead', `${printBtn('Timesheet: Fleet Tracker, 01/12/2026 to 10/12/2026')}${exportBtn('Team Time')}`)
    + unbilledNote
    + `<div class="mb-3 flex flex-wrap items-end gap-3">${field('From', input('from', '01/12/2026'), { span: 'w-36' })}${field('To', input('to', '10/12/2026'), { span: 'w-36' })}</div>`
    + toolbar({ search: 'Search notes', filters, count: `${seen.length} entries` })
    + (seen.length ? `<div class="mb-4 grid grid-cols-2 gap-4 phone:grid-cols-1">${totalsCard('By Person', people, userName, (x) => x.who)}${totalsCard('By Project', projects, (k) => projectById(k).name, (x) => x.project)}</div>` : '')
    + listView({
      act: 'log-time', idKey: 'i', rows: seen.map((x) => ({ ...x, i: TIME.indexOf(x) })),
      columns: [
        { label: 'Date', w: 'w-[14%]', render: (x) => fmt(x.date) },
        { label: 'Person', w: 'w-[22%]', render: (x) => esc(userName(x.who)) },
        { label: 'Project and Task', w: 'w-[42%]', render: (x) => `<span class="block truncate">${esc(projectById(x.project).name)}</span><span class="block truncate text-xs text-muted-foreground">${x.task ? `${esc(x.task)} · ` : ''}${esc(x.note)}</span>` },
        { label: 'Time', w: 'w-[16%]', right: true, render: (x) => `<b class="font-mono">${hours(x.minutes)}</b>${x.billable ? '' : ' <span class="text-xs text-muted-foreground">NB</span>'}${x.invoiceId ? ` ${ic('lock', 'icon inline h-3 w-3 text-muted-foreground')}` : ''}` },
      ],
      card: (x) => ({ title: `${userName(x.who)} · ${hours(x.minutes)}`, sub: `${fmt(x.date)} · ${projectById(x.project).name}${x.task ? ` · ${x.task}` : ''}`, aside: x.billable ? '' : pill('Not billable', 'muted') }),
      empty: emptyState('users-round', 'No Time to Show', state.role === 'Administrator' ? 'Change the filters.' : 'You see the time of the projects you lead.'),
    });
}

Object.assign(ACTIONS_EXTRA, {
  'log-time': (el) => { const x = el.dataset.entry ?? el.dataset.id; if (x !== undefined && TIME[Number(x)] && TIME[Number(x)].invoiceId) { toast('This entry is on an invoice: it can no longer change.', 'info'); return; } openLogTime({ entry: x, date: el.dataset.date, task: el.dataset.task }); },
  'entry-locked': () => toast('This entry is on an invoice: it can no longer change.', 'info'),
  'entry-delete': () => confirmDialog({ title: 'Delete Entry', text: 'Delete this time entry? It cannot be undone.', yes: 'Delete', icon: 'trash-2', danger: true, onYes: () => { closeDialog(); toast('Entry deleted. (Demo)'); } }),
  'timer-start': () => { const f = $('#view [name="t-project"]'); const k = $('#view [name="t-task"]'); startTimer(f ? Number(f.value) : TIMER.projectId, k ? k.value : TIMER.task, ($('#view [name="t-note"]') || {}).value || ''); toast('Timer started.'); },
  'timer-stop': () => { timerRunning = false; render(); const m = timerMinutes(); openLogTime({ task: TIMER.task, minutes: m }); toast(`Timer stopped: ${hm(m)}, rounded up. Check and save.`, 'info'); },
  'time-day': (el) => { phoneDay = Number(el.dataset.day); render(); },
});
