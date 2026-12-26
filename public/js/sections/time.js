/*
 * time (WP10): My Time and Team Time, drawn to the demo (docs/design/demo/80-time.js: viewMyTime, timerCard, entryCard,
 * viewTeamTime).
 *
 *   mountMyTime(outlet, { info, query })     #time/mine (time.mine); ?week=<YYYY-MM-DD> opens that day's week
 *   mountTeamTime(outlet, { info, query })   #time/team (time.team); ?filter=unbilled: billable time on no invoice
 *
 * My Time: a week from Monday (today ringed), each day's entries as small cards (time, project, task and note, Not
 * billable, a lock when on an invoice) with the day's total and Log; this week, billable and not billable; previous and
 * next week; Print is the timesheet; Log Time. On a phone, a strip of the week's days and one day at a time. The timer:
 * Start (project, task, note) while none runs; while one runs, its start, the time running and Stop, which opens Log Time
 * filled in. Only the start is kept on the server.
 * Team Time: administrators see everyone's entries, a lead those on the projects they lead, anyone else none. From and to,
 * the filters (person, project, billable) and a search of the notes; the totals by person and by project; the entries,
 * 10 a page; Print is the timesheet for the filters. A row opens the entry (Edit Time for its author within the edit
 * window, or an administrator; read only otherwise; an entry on an invoice says why it cannot change).
 * Export (Excel and CSV, WP12): My Time's holds the week on show; Team Time's every entry the filters match.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate, parseDisplayDate, wireDateField } from '../core/dates.js';
import { h, cx } from '../ui/html.js';
import { CARD } from '../ui/classes.js';
import { pageHeader } from '../ui/page-header.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { pill } from '../ui/pill.js';
import { avatar } from '../ui/avatar.js';
import { emptyState } from '../ui/empty-state.js';
import { field, textInput, selectInput, setFieldError, clearFieldErrors } from '../ui/field.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { toast } from '../ui/toast.js';
import { onLayout } from '../ui/media.js';
import { exportButton } from '../ui/export-dialog.js';
import { rowTooltip } from './admin-common.js';
import { currentTimer, timerClock } from '../shell/timer-chip.js';
import { openNewInvoice } from './billing-invoice.js';
import {
  hm, loadTimeMeta, openLogTime, openEntry, startTimer, stopTimer, printTimesheet, personLine, projectLine,
} from './time-common.js';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dm = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const LOCKED = 'This entry is on an invoice: it can no longer change.';

// ---------------------------------------------------------------------------------------------------- My Time

/** An entry as a small card in a day (the demo's entryCard). */
function entryCard(e, onOpen) {
  return h('button', {
    type: 'button',
    className: 'block w-full rounded-ctl border border-border/70 bg-background px-2.5 py-2 text-left text-xs shadow-sm hover:bg-subtle',
    dataset: { entry: e.id },
    onClick: () => (e.invoiced ? toast(LOCKED, 'info') : onOpen(e)),
  }, [
    h('span', { className: 'flex items-center gap-1' }, [
      h('b', { className: 'font-mono text-sm', text: hm(e.minutes) }),
      e.billable ? null : h('span', { className: 'ml-auto rounded-full bg-muted px-1.5 text-2xs text-muted-foreground', text: 'Not billable' }),
      e.invoiced ? h('span', { className: 'ml-auto text-muted-foreground', title: 'On an invoice: it can no longer change' }, icon('lock', 'icon h-3 w-3')) : null,
    ]),
    h('span', { className: 'mt-0.5 flex min-w-0 items-center gap-1 font-medium' }, [
      avatar({ project: e.project, size: 'xs', className: '!h-5 !w-5 flex-none !text-[0.5rem] ring-0' }),
      h('span', { className: 'min-w-0 truncate', text: e.project.name }),
    ]),
    h('span', { className: 'block truncate text-muted-foreground', text: `${e.task ? `${e.task.key} · ` : ''}${e.note || ''}` }),
  ]);
}

export async function mountMyTime(outlet, { info, query = {} } = {}) {
  let week = /^\d{4}-\d{2}-\d{2}$/.test(String(query.week || '')) ? query.week : '';
  let data = null;
  let meta = null;
  let phoneDay = null;

  const prev = button({ icon: 'chevron-left', ariaLabel: 'Previous week', onClick: () => go(addDays(data.from, -7)) });
  const thisWeek = button({ label: 'This Week', onClick: () => go('') });
  const next = button({ icon: 'chevron-right', ariaLabel: 'Next week', onClick: () => go(addDays(data.from, 7)) });
  const print = button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: () => printTimesheet(`/api/time/mine/print?from=${data.from}&to=${data.to}`, `Timesheet: week of ${formatDisplayDate(data.from)}`) });
  const exportBtn = exportButton({ what: 'My Time', columns: 'Date, project, task, minutes, billable, note', url: () => `/api/time/mine/export?week=${data.from}` });
  const logBtn = can('time.mine', 'add') ? button({ label: 'Log Time', icon: 'plus', variant: 'primary', onClick: () => log() }) : null;
  const headerHolder = h('div');
  const timerHolder = h('div', { dataset: { timerCard: '' } });
  const totalsHolder = h('div');
  const weekHolder = h('div', { dataset: { week: '' } });
  outlet.replaceChildren(headerHolder, timerHolder, totalsHolder, weekHolder);

  const reload = () => load();
  const log = (extra = {}) => openLogTime({ onSaved: reload, ...extra });

  function go(w) {
    week = w;
    phoneDay = null;
    const url = `#time/mine${w ? `?week=${w}` : ''}`;
    if (window.location.hash !== url) history.replaceState(null, '', url);
    load();
  }

  async function load() {
    try {
      [data, meta] = await Promise.all([api.get(`/api/time/mine${week ? `?week=${week}` : ''}`).then((r) => r.data), meta || loadTimeMeta()]);
    } catch (err) {
      weekHolder.replaceChildren(card({ body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'Your time could not be loaded.' }), padded: false }));
      return;
    }
    if (phoneDay === null) {
      const i = data.days.findIndex((d) => d.date === data.today);
      phoneDay = i >= 0 ? i : 0;
    }
    draw();
  }

  function draw() {
    next.disabled = !data.hasNext;
    headerHolder.replaceChildren(pageHeader({
      title: (info && info.title) || 'My Time',
      subtitle: `${formatDisplayDate(data.from)} to ${formatDisplayDate(data.to)}`,
      actions: [prev, thisWeek, next, print, exportBtn, logBtn].filter(Boolean),
    }));
    drawTimer();
    totalsHolder.replaceChildren(h('div', { className: 'mb-4 grid grid-cols-3 gap-3', dataset: { weekTotals: '' } }, [
      ['This Week', data.totals.minutes], ['Billable', data.totals.billable], ['Not Billable', data.totals.notBillable],
    ].map(([label, m]) => h('div', { className: cx(CARD, 'p-3') }, [
      h('p', { className: 'text-2xs font-semibold uppercase tracking-wider text-muted-foreground', text: label }),
      h('p', { className: 'mt-1 font-mono text-2xl font-bold', text: hm(m) }),
    ]))));
    if (!data.entries.length) {
      weekHolder.replaceChildren(card({
        body: emptyState({
          icon: 'timer',
          title: 'Nothing Logged This Week',
          text: 'Start the timer, or log time by hand.',
          action: logBtn ? button({ label: 'Log Time', icon: 'plus', variant: 'primary', onClick: () => log() }) : null,
        }),
        padded: false,
      }));
      return;
    }
    weekHolder.replaceChildren(desk(), phone());
  }

  const dayEntries = (day) => data.entries.filter((e) => e.date === day);
  const canLogOn = (day) => !!logBtn && day <= data.today;

  function desk() {
    return h('div', { className: 'grid grid-cols-7 gap-2 phone:hidden' }, data.days.map((d, i) => {
      const today = d.date === data.today;
      return h('section', { className: cx('flex min-w-0 flex-col rounded-card', today ? 'bg-brand/5 ring-2 ring-brand/40' : 'bg-muted/40 ring-1 ring-border/60', i > 4 && 'opacity-80'), dataset: { day: d.date } }, [
        h('header', { className: 'flex items-baseline justify-between px-2.5 pb-1.5 pt-2' }, [
          h('span', { className: cx('text-xs font-semibold', today ? 'text-brand' : 'text-muted-foreground'), text: `${DAY_NAMES[i]} ${dm(d.date)}` }),
          h('b', { className: 'font-mono text-sm', text: hm(d.minutes) }),
        ]),
        h('div', { className: 'flex flex-1 flex-col gap-1.5 p-1.5 pt-0' }, [
          ...dayEntries(d.date).map((e) => entryCard(e, (x) => openEntry(x, { onSaved: reload }))),
          canLogOn(d.date) ? h('button', {
            type: 'button',
            className: 'rounded-ctl border border-dashed border-input py-1.5 text-xs text-muted-foreground hover:bg-background',
            dataset: { logDay: d.date },
            onClick: () => log({ date: d.date }),
          }, [icon('plus', 'icon mr-0.5 inline h-3 w-3'), 'Log']) : null,
        ]),
      ]);
    }));
  }

  function phone() {
    const d = data.days[phoneDay];
    const list = dayEntries(d.date);
    return h('div', { className: 'desk:hidden' }, [
      h('div', { className: 'mb-3 grid grid-cols-7 gap-1' }, data.days.map((w, i) => h('button', {
        type: 'button',
        className: cx('flex flex-col items-center rounded-ctl py-1.5 text-xs', i === phoneDay ? 'bg-brand text-brand-foreground' : w.date === data.today ? 'bg-brand/10 text-brand' : 'bg-muted text-muted-foreground'),
        'aria-pressed': String(i === phoneDay),
        dataset: { phoneDay: w.date },
        onClick: () => { phoneDay = i; draw(); },
      }, [h('span', { text: DAY_NAMES[i][0] }), h('b', { text: String(Number(w.date.slice(8, 10))) })]))),
      h('div', { className: 'mb-2 flex items-baseline justify-between' }, [
        h('b', { className: 'text-sm', text: `${DAY_NAMES[phoneDay]} ${formatDisplayDate(d.date)}` }),
        h('b', { className: 'font-mono', text: hm(d.minutes) }),
      ]),
      h('div', { className: 'grid gap-2' }, list.length
        ? list.map((e) => entryCard(e, (x) => openEntry(x, { onSaved: reload })))
        : [card({ body: emptyState({ icon: 'timer', title: 'Nothing Logged', text: 'Log time for this day.' }), padded: false })]),
    ]);
  }

  // ---- the timer (the demo's timerCard)
  function drawTimer() {
    const t = currentTimer();
    if (t) {
      const start = new Date(t.startedAt);
      timerHolder.replaceChildren(h('section', { className: cx(CARD, 'mb-4 flex flex-wrap items-center gap-4 border-success/40 p-4'), dataset: { timerRunning: '' } }, [
        h('span', { className: 'flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-success-soft text-success' }, icon('timer', 'icon h-6 w-6')),
        h('div', { className: 'min-w-0 flex-1' }, [
          h('p', { className: 'text-2xs font-semibold uppercase tracking-wider text-success', text: `Timer running since ${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}` }),
          timerClock(t, 'block font-mono text-3xl font-bold'),
          h('p', { className: 'truncate text-sm text-muted-foreground', text: [t.project.name, t.task ? t.task.key : null, t.note].filter(Boolean).join(' · ') }),
        ]),
        can('time.mine', 'add') ? button({ label: 'Stop', icon: 'square', variant: 'danger', onClick: () => stopTimer({ onSaved: reload }) }) : null,
        h('p', { className: 'w-full text-xs text-muted-foreground', text: 'Only the start is kept on the server: the timer survives a reload or another device. Stop opens Log Time with the minutes, rounded up, for you to check.' }),
      ]));
      return;
    }
    if (!can('time.mine', 'add') || !meta || !meta.projects.length) { timerHolder.replaceChildren(); return; }
    const projectSel = selectInput({ name: 't-project', options: meta.projects.map((p) => ({ value: p.id, label: p.name })), value: meta.projects[0].id, placeholder: null });
    const taskBox = h('div', { className: 'w-72 min-w-0 phone:w-full' });
    const drawTasks = async (pid) => {
      let options = [];
      try { options = (await api.get(`/api/time/tasks?projectId=${pid}`)).data.map((x) => ({ value: x.id, label: `${x.key} ${x.title}` })); } catch (_) { /* no tasks */ }
      taskBox.replaceChildren(field({ label: 'Task', optional: true, control: selectInput({ name: 't-task', options, placeholder: 'No task' }) }));
    };
    drawTasks(meta.projects[0].id);
    const form = h('form', { className: 'flex flex-wrap items-end gap-3', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Project', className: 'w-56 phone:w-full', control: projectSel }),
      taskBox,
      field({ label: 'Note', optional: true, className: 'min-w-0 flex-1 phone:w-full', control: textInput({ name: 't-note', maxlength: '500' }) }),
      button({ label: 'Start Timer', icon: 'play', variant: 'primary', type: 'submit', className: 'phone:w-full' }),
    ]);
    form.addEventListener('change', (e) => {
      if (e.target && e.target.getAttribute && e.target.getAttribute('name') === 't-project' && e.target.value) drawTasks(e.target.value);
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = (n) => { const x = form.querySelector(`[name="${n}"]`); return x ? x.value : ''; };
      const t = await startTimer({ projectId: v('t-project'), taskId: v('t-task') || null, note: v('t-note') });
      if (t) toast('Timer started.');
    });
    timerHolder.replaceChildren(card({ title: 'Timer', className: 'mb-4', body: form }));
  }

  // the timer started or stopped here, in the task's dialog or on another tab
  const onTimer = () => { if (data) drawTimer(); };
  document.addEventListener('ois:timer', onTimer);
  const offLayout = onLayout ? onLayout(() => { if (data && data.entries.length) draw(); }) : null;
  await load();
  return () => {
    document.removeEventListener('ois:timer', onTimer);
    if (typeof offLayout === 'function') offLayout();
  };
}

// ---------------------------------------------------------------------------------------------------- Team Time

export async function mountTeamTime(outlet, { info, query = {} } = {}) {
  const unbilled = query.filter === 'unbilled';
  let tm;
  try {
    tm = (await api.get('/api/time/team/meta')).data;
  } catch (err) {
    outlet.replaceChildren(card({ body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'Team Time could not be loaded.' }), padded: false }));
    return null;
  }
  const monthStart = `${tm.today.slice(0, 8)}01`;
  const fromInput = wireDateField(textInput({ name: 'from', value: unbilled ? '' : formatDisplayDate(monthStart), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const toInput = wireDateField(textInput({ name: 'to', value: unbilled ? '' : formatDisplayDate(tm.today), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const dates = h('div', { className: 'mb-3 flex flex-wrap items-end gap-3', dataset: { teamDates: '' } }, [
    field({ label: 'From', className: 'w-36', control: fromInput }),
    field({ label: 'To', className: 'w-36', control: toInput }),
  ]);
  let range = { from: unbilled ? '' : monthStart, to: unbilled ? '' : tm.today };
  const readDates = () => {
    clearFieldErrors(dates);
    const from = parseDisplayDate(fromInput.value);
    const to = parseDisplayDate(toInput.value);
    if (from === null) { setFieldError(dates, 'from', 'Enter a real date (dd/mm/yyyy).'); return false; }
    if (to === null) { setFieldError(dates, 'to', 'Enter a real date (dd/mm/yyyy).'); return false; }
    if (from && to && to < from) { setFieldError(dates, 'to', 'On or after the from date.'); return false; }
    range = { from, to };
    return true;
  };
  dates.addEventListener('change', () => { if (readDates()) lv.reload({ resetPage: true }); });

  const tb = toolbar({
    search: { placeholder: 'Search notes', name: 'q' },
    filters: [
      { name: 'personId', label: 'Person', options: tm.people.map((p) => ({ value: p.id, label: p.fullName })), placeholder: 'Everyone', width: 'w-44' },
      { name: 'projectId', label: 'Project', options: tm.projects.map((p) => ({ value: p.id, label: p.name })), placeholder: 'All Projects', width: 'w-44' },
      { name: 'billable', label: 'Billable', options: [{ value: 'yes', label: 'Billable' }, { value: 'no', label: 'Not billable' }], placeholder: 'Billable or Not', width: 'w-44' },
    ],
    noun: ['entry', 'entries'],
    onChange: () => lv.reload({ resetPage: true }),
  });
  const params = (extra = {}) => {
    const qs = new URLSearchParams(extra);
    Object.entries({ ...tb.values(), ...range }).forEach(([k, v]) => { if (v) qs.set(k, v); });
    if (unbilled) qs.set('filter', 'unbilled');
    return qs;
  };

  const title = (info && info.title) || 'Team Time';
  const print = button({
    label: 'Print',
    icon: 'printer',
    variant: 'blue',
    onClick: () => {
      const v = tb.values();
      const person = v.personId ? tm.people.find((p) => String(p.id) === String(v.personId)) : null;
      const project = v.projectId ? tm.projects.find((p) => String(p.id) === String(v.projectId)) : null;
      const what = person ? person.fullName : project ? project.name : 'Team Time';
      const when = range.from || range.to ? `, ${range.from ? formatDisplayDate(range.from) : '...'} to ${range.to ? formatDisplayDate(range.to) : '...'}` : '';
      printTimesheet(`/api/time/team/print?${params()}`, `Timesheet: ${what}${when}`);
    },
  });
  const exportBtn = exportButton({
    what: 'Team Time',
    columns: `Date, person, project, task, minutes, billable, ${can('billing.invoices', 'view') ? 'invoice number' : 'whether it is on an invoice'}`,
    url: () => `/api/time/team/export?${params()}`,
  });
  const header = pageHeader({
    title,
    subtitle: tm.scope === 'all' ? 'Everyone\'s time' : 'Time on the projects you lead',
    actions: tm.scope === 'none' ? [] : [print, exportBtn],
  });

  const strip = unbilled
    ? h('div', { className: 'mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-info/30 bg-info-soft px-3.5 py-2.5 text-sm text-info', role: 'status', dataset: { filterStrip: 'unbilled' } }, [
      icon('funnel', 'icon flex-none'),
      h('span', { className: 'min-w-0 flex-1' }, [h('b', { text: 'Filtered:' }), ' Billable time not on an invoice']),
      h('a', { href: '#time/team', className: 'font-semibold underline', text: 'Clear Filter' }),
    ])
    : null;
  const note = h('div', { dataset: { unbilledNote: '' } });
  const totals = h('div', { dataset: { teamTotals: '' } });

  let summary = null; // the totals the list's response carries beside its page
  const lv = listView({
    columns: [
      { key: 'date', label: 'Date', headClassName: 'w-[14%]', render: (e) => formatDisplayDate(e.date) },
      { key: 'person', label: 'Person', headClassName: 'w-[22%]', className: 'font-normal', render: (e) => personLine(e.person) },
      {
        key: 'work',
        label: 'Project and Task',
        headClassName: 'w-[42%]',
        className: 'max-w-0 font-normal',
        render: (e) => h('span', { className: 'flex min-w-0 items-center gap-2' }, [
          avatar({ project: e.project, size: 'xs', className: 'h-6 w-6 flex-none text-2xs' }),
          h('span', { className: 'block min-w-0' }, [
            h('span', { className: 'block truncate', text: e.project.name }),
            h('span', { className: 'block truncate text-xs text-muted-foreground', text: `${e.task ? `${e.task.key} · ` : ''}${e.note || ''}` }),
          ]),
        ]),
      },
      {
        key: 'time',
        label: 'Time',
        headClassName: 'w-[16%] text-right',
        className: 'text-right',
        render: (e) => h('span', { className: 'inline-flex items-center justify-end gap-1' }, [
          h('b', { className: 'font-mono', text: hm(e.minutes) }),
          e.billable ? null : h('span', { className: 'text-xs text-muted-foreground', title: 'Not billable', text: 'NB' }),
          e.invoiced ? h('span', { className: 'text-muted-foreground', title: 'On an invoice: it can no longer change' }, icon('lock', 'icon h-3 w-3')) : null,
        ]),
      },
    ],
    load: async ({ page }) => {
      const res = await api.get(`/api/time/team?${params({ page: String(page) })}`);
      summary = res.summary || null;
      return res;
    },
    onPick: (e) => openEntry(e, { onSaved: () => lv.reload() }),
    card: {
      avatarNode: (e) => avatar({ person: e.person, size: 'md' }),
      title: (e) => `${e.person.fullName} · ${hm(e.minutes)}`,
      subtitle: (e) => `${formatDisplayDate(e.date)} · ${e.project.name}${e.task ? ` · ${e.task.key}` : ''}`,
      aside: (e) => (e.billable ? (e.invoiced ? icon('lock', 'icon h-3.5 w-3.5 text-muted-foreground') : null) : pill('Not billable', 'muted')),
    },
    empty: tm.scope === 'none'
      ? { icon: 'users-round', title: 'No Time to Show', text: 'You see the time of the projects you lead.' }
      : { icon: 'users-round', title: 'No Time to Show', text: 'Change the dates or the filters.' },
    onLoaded: ({ meta, error }) => {
      tb.setCount(meta.total);
      drawSummary(error ? null : summary);
    },
  });
  rowTooltip(lv.el);

  function totalsCard(heading, rows, label) {
    const sum = rows.reduce((a, r) => a + r.minutes, 0);
    return card({
      title: heading,
      padded: false,
      body: h('ul', { className: 'divide-y divide-border/70' }, [
        ...rows.map((r) => h('li', { className: 'flex items-center gap-3 px-4 py-2 text-sm' }, [
          h('span', { className: 'min-w-0 flex-1' }, label(r)),
          h('span', { className: 'whitespace-nowrap text-xs text-muted-foreground', text: `${hm(r.billable)} billable` }),
          h('b', { className: 'w-16 text-right font-mono', text: hm(r.minutes) }),
        ])),
        h('li', { className: 'flex items-center gap-3 bg-subtle px-4 py-2 text-sm font-semibold' }, [
          h('span', { className: 'flex-1', text: 'Total' }),
          h('b', { className: 'w-16 text-right font-mono', text: hm(sum) }),
        ]),
      ]),
    });
  }

  function drawSummary(s) {
    if (!s || !s.byPerson.length) { totals.replaceChildren(); } else {
      totals.replaceChildren(h('div', { className: 'mb-4 grid grid-cols-2 gap-4 phone:grid-cols-1' }, [
        totalsCard('By Person', s.byPerson, (r) => personLine(r.person)),
        totalsCard('By Project', s.byProject, (r) => projectLine(r.project)),
      ]));
    }
    // D5: billable time not yet on an invoice, and the way to a draft with it, for those who draft invoices (WP11)
    const u = s && s.unbilled;
    if (u && u.entries && can('billing.invoices', 'view')) {
      note.replaceChildren(h('div', { className: 'mb-3 flex flex-wrap items-center gap-3 rounded-card border border-border/70 bg-subtle px-4 py-3 text-sm' }, [
        icon('hourglass', 'icon flex-none text-muted-foreground'),
        h('span', { className: 'min-w-[13rem] flex-1' }, [h('b', { text: `${hm(u.minutes)} billable hours` }), ` in ${u.entries} ${u.entries === 1 ? 'entry is' : 'entries are'} not on an invoice.`]),
        unbilled ? null : button({ label: 'Show Them', icon: 'funnel', href: '#time/team?filter=unbilled' }),
        can('billing.invoices', 'add') ? button({
          label: 'Draft an Invoice',
          icon: 'receipt',
          variant: 'primary',
          onClick: () => openNewInvoice({ projectId: tb.values().projectId, from: range.from, to: range.to, onChanged: () => lv.reload() }),
        }) : null,
      ]));
    } else {
      note.replaceChildren();
    }
  }

  outlet.replaceChildren(...[header, note, strip, dates, tb.el, totals, lv.el].filter(Boolean));
  return null;
}
