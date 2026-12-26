/*
 * tasks (WP8): the Tasks pages, drawn to the demo (docs/design/demo/60-tasks.js: viewBoard, viewTaskList, viewMyTasks).
 *
 *   mountTaskBoard(outlet, { info, query })   #tasks/board (tasks.board); ?project=<id> picks the project
 *   mountTaskList(outlet, { info, query })    #tasks/list (tasks.list); ?open=<id> opens that task (Ctrl K)
 *   mountMyTasks(outlet, { info, query })     #tasks/mine (tasks.list); ?filter=open | overdue (the dashboard's tiles)
 *
 * The board: one project at a time (the picker) and the Assignee, Type and Priority filters; columns by status, grouped
 * by category (To Do, In Progress, Done), each with its count and **every** task (not paged: a board is seen whole);
 * a card is dragged to another column on a desktop, and moved through the Move menu from the keyboard and on a phone,
 * where one column shows at a time (the status chips). The list: 10 a page from the server; search by key or title and
 * the Project, Assignee, Status, Priority and Type filters; a row opens the task's dialog. My Tasks: the list filtered to
 * the person signed in and not done, soonest first, 10 a page, each page's cards under Overdue, Due This Week and Later.
 * Each page's header has Print (the task report, with the page's filters) and New Task.
 * Export (Excel and CSV, WP12) holds every task of the page it is on: the board's, the list's or My Tasks, as filtered.
 * WP9: the board's Sprint filter (the project's planned and active sprints; the active one by default, as D4 drew it)
 * with the active sprint's days left and points done; points on the cards, Sprint and Points in the task's dialog and
 * form, and Move to Sprint (sprints-task-extras.js).
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups } from '../core/lookups.js';
import { h, cx } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { button } from '../ui/button.js';
import { avatar } from '../ui/avatar.js';
import { card } from '../ui/card.js';
import { pager } from '../ui/pager.js';
import { emptyState } from '../ui/empty-state.js';
import { field, selectInput } from '../ui/field.js';
import { toast } from '../ui/toast.js';
import { formatDisplayDate } from '../core/dates.js';
import { exportButton } from '../ui/export-dialog.js';
import { filterStrip } from '../ui/filter-strip.js';
import { rowTooltip } from './admin-common.js';
import {
  loadMeta, taskCard, openTask, openTaskForm, openMove, moveTask, printTasks, priorityPill, statusPill, personLine,
  mayEdit, addableProjects, daysUntil,
} from './tasks-common.js';
import './sprints-task-extras.js';
import './time-task-extras.js';
import { sprintChoices, plural as countOf } from './sprints-common.js';

const mayAdd = () => can('tasks.board', 'add') || can('tasks.list', 'add');

/** The header every Tasks page shares: Print (with the list's view), Export (`exported()`: the page's filters) and New Task (with an add grant and a project). */
function tasksHeader({ info, title, subtitle, meta, onPrint, exported, onNew }) {
  const actions = [
    can('tasks.list', 'view') ? button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: onPrint }) : null,
    exportButton({
      what: 'Tasks',
      columns: 'Key, project, title, type, status, priority, assignee, due date, sprint, points',
      url: () => `/api/tasks/export?${new URLSearchParams(Object.entries(exported()).filter(([, v]) => v))}`,
    }),
    mayAdd() && addableProjects(meta).length ? button({ label: 'New Task', icon: 'plus', variant: 'primary', onClick: onNew }) : null,
  ].filter(Boolean);
  return pageHeader({ title: title || (info && info.title) || 'Tasks', subtitle: subtitle || (info && info.subtitle) || '', actions });
}

/** The list's table (also a project's Tasks tab): the task (key, project, title), assignee, status, priority. */
export function taskListView({ load, onPick, onLoaded, empty }) {
  return listView({
    columns: [
      {
        key: 'task',
        label: 'Task',
        shrink: true,
        headClassName: 'w-[46%]',
        className: 'text-foreground',
        // the project's logo is its avatar wherever it shows (owner, 10/12/2026)
        render: (t) => h('span', { className: 'flex min-w-0 items-center gap-3' }, [
          avatar({ project: t.project, size: 'xs', className: 'h-7 w-7 flex-none text-2xs' }),
          h('span', { className: 'block min-w-0' }, [
            h('span', { className: 'block truncate text-xs font-semibold text-muted-foreground', text: `${t.key} · ${t.project.name}${t.parent ? ` · subtask of ${t.parent.key}` : ''}` }),
            h('b', { className: 'block truncate font-medium', text: t.title }),
          ]),
        ]),
      },
      { key: 'assignee', label: 'Assignee', shrink: true, headClassName: 'w-[22%]', className: 'font-normal', render: (t) => personLine(t.assignee) },
      { key: 'status', label: 'Status', headClassName: 'w-[16%]', render: (t) => statusPill(t.status) },
      { key: 'priority', label: 'Priority', headClassName: 'w-[16%]', render: (t) => priorityPill(t.priority) },
    ],
    load,
    onPick,
    card: {
      avatarNode: (t) => (t.assignee ? personLine(t.assignee).firstChild : null),
      title: (t) => `${t.key} ${t.title}`,
      subtitle: (t) => `${t.assignee ? t.assignee.fullName : 'Unassigned'}${t.dueDate ? ` · due ${formatDisplayDate(t.dueDate)}` : ''}`,
      aside: (t) => h('span', { className: 'flex flex-wrap justify-end gap-1' }, [statusPill(t.status), priorityPill(t.priority)]),
    },
    empty: empty || { icon: 'list-checks', title: 'No Tasks Match', text: 'Change the search or the filters.' },
    onLoaded,
  });
}

// ---------------------------------------------------------------------------------------------------- the board

export async function mountTaskBoard(outlet, { info, query = {} } = {}) {
  const [meta, lookups] = await Promise.all([loadMeta(), getLookups()]);
  const projects = meta.projects || [];
  const first = projects.find((p) => Number(p.id) === Number(query.project)) || projects.find((p) => p.taskCount > 0) || projects[0] || null;
  let projectId = first ? first.id : null;
  let phoneColumn = null;
  let data = { columns: [], tasks: [] };
  let sprints = []; // WP9: the project's planned and active sprints
  let sprintId = ''; // the Sprint filter: '' is every task

  const header = tasksHeader({
    info,
    meta,
    title: 'Tasks',
    subtitle: 'The board: each project\'s tasks by status',
    onPrint: () => printTasks({ projectId, ...filterValues(), status: '' }),
    exported: () => ({ view: 'board', projectId, ...filterValues() }),
    onNew: () => openTaskForm({ projectId, meta, onSaved: (t) => { load(); openTask(t.id, { meta, onChanged: () => load() }); } }),
  });

  const people = (meta.people || []).map((u) => ({ value: u.id, label: u.fullName }));
  const picker = h('div', { className: 'mb-4 flex flex-wrap items-end gap-3', dataset: { boardFilters: '' } }, [
    field({ label: 'Project', className: 'w-full desk:w-96', control: selectInput({ name: 'board-project', options: projects.map((p) => ({ value: p.id, label: `${p.name} (${p.taskPrefix})` })), value: projectId || '', placeholder: projects.length ? null : 'No projects' }) }),
    // WP9: the Sprint filter and the active sprint's line, filled for each project (loadSprints)
    h('div', { className: 'hidden w-56 phone:w-full', dataset: { sprintFilter: '' } }),
    h('div', { className: 'w-48 phone:hidden' }, selectInput({ name: 'assigneeId', options: [{ value: 'none', label: 'Unassigned' }, ...people], placeholder: 'Everyone', 'aria-label': 'Assignee' })),
    h('div', { className: 'w-40 phone:hidden' }, selectInput({ name: 'typeId', options: (lookups.taskTypes || []).map((x) => ({ value: x.id, label: x.name })), placeholder: 'All Types', 'aria-label': 'Type' })),
    h('div', { className: 'w-40 phone:hidden' }, selectInput({ name: 'priorityId', options: (lookups.taskPriorities || []).map((x) => ({ value: x.id, label: x.name })), placeholder: 'All Priorities', 'aria-label': 'Priority' })),
    h('span', { className: 'hidden w-full text-sm text-muted-foreground phone:hidden', dataset: { sprintLine: '' } }),
  ]);
  function filterValues() {
    const v = (n) => { const x = picker.querySelector(`[name="${n}"]`); return x ? x.value : ''; };
    return { assigneeId: v('assigneeId'), typeId: v('typeId'), priorityId: v('priorityId'), sprintId };
  }
  const sprintBox = picker.querySelector('[data-sprint-filter]');
  const sprintLine = picker.querySelector('[data-sprint-line]');
  /** The project's sprints for the Sprint filter, set to the active one when there is one (D4). */
  async function loadSprints() {
    try { sprints = projectId ? await sprintChoices(projectId) : []; } catch (_) { sprints = []; }
    const active = sprints.find((x) => x.status === 'active');
    sprintId = active ? String(active.id) : '';
    sprintBox.replaceChildren(selectInput({
      name: 'sprintId',
      options: sprints.map((x) => ({ value: x.id, label: `${x.name}${x.status === 'active' ? ' (active)' : ''}` })),
      value: sprintId,
      placeholder: 'Every Task',
      'aria-label': 'Sprint',
    }));
    sprintBox.classList.toggle('hidden', !sprints.length);
  }
  /** The active sprint's line beside the filters: days left and points done of the points it holds. */
  function drawSprintLine() {
    const active = sprints.find((x) => x.status === 'active');
    const on = !!active && String(active.id) === String(sprintId);
    sprintLine.classList.toggle('hidden', !on);
    if (!on) return;
    const pts = (list) => list.reduce((a, t) => a + (t.points || 0), 0);
    const done = data.tasks.filter((t) => t.status.category === 'done');
    sprintLine.textContent = `${active.name}: ${countOf(active.daysLeft || 0, 'day')} left · ${pts(done)} of ${pts(data.tasks)} points done`;
  }
  picker.addEventListener('change', async (e) => {
    const n = e.target && e.target.getAttribute && e.target.getAttribute('name');
    if (n === 'board-project') { projectId = Number(e.target.value) || null; phoneColumn = null; await loadSprints(); }
    if (n === 'sprintId') sprintId = e.target.value || '';
    if (['board-project', 'assigneeId', 'typeId', 'priorityId', 'sprintId'].includes(n)) load();
  });

  const holder = h('div', { dataset: { board: '' } });
  outlet.replaceChildren(header, picker, holder);

  const reopen = (t) => openTask(t.id, { meta, onChanged: () => load() });
  const onMove = (t) => openMove(t, meta, { onMoved: () => load() });

  async function load() {
    if (!projectId) {
      holder.replaceChildren(card({ body: emptyState({ icon: 'list-checks', title: 'No Projects Yet', text: 'A project with a task key prefix holds tasks.' }), padded: false }));
      return;
    }
    try {
      const qs = new URLSearchParams({ projectId: String(projectId) });
      Object.entries(filterValues()).forEach(([k, v]) => { if (v) qs.set(k, v); });
      data = (await api.get(`/api/tasks/board?${qs}`)).data;
      draw();
      drawSprintLine();
    } catch (err) {
      holder.replaceChildren(card({ body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The board could not be loaded.' }), padded: false }));
    }
  }

  function draw() {
    const editable = mayEdit(meta, projectId);
    const { columns, tasks } = data;
    if (!tasks.length && !Object.values(filterValues()).some(Boolean)) {
      holder.replaceChildren(card({
        body: emptyState({
          icon: 'list-checks',
          title: 'No Tasks Yet',
          text: 'Add the first task of this project.',
          action: mayAdd() && editable ? button({ label: 'New Task', icon: 'plus', variant: 'primary', onClick: () => openTaskForm({ projectId, meta, onSaved: () => load() }) }) : null,
        }),
        padded: false,
      }));
      return;
    }
    const inCol = (c) => tasks.filter((t) => Number(t.status.id) === Number(c.id));

    // desktop: every column, grouped by category; a card dragged onto a column moves it
    const desk = h('div', { className: 'grid gap-4 phone:hidden', dataset: { columns: '' } });
    desk.style.gridTemplateColumns = 'repeat(auto-fit, minmax(11.5rem, 1fr))';
    let lastCat = null;
    columns.forEach((c) => {
      const firstOfCat = c.category !== lastCat;
      lastCat = c.category;
      const cards = inCol(c);
      const col = h('section', { className: 'flex min-w-0 flex-col rounded-card bg-muted/50 ring-1 ring-border/60', dataset: { drop: c.id, column: c.code } }, [
        h('header', { className: 'px-3 pb-2 pt-2.5' }, [
          h('p', { className: 'text-2xs font-semibold uppercase tracking-widest text-muted-foreground', text: firstOfCat ? c.categoryLabel : '\u00a0' }),
          h('div', { className: 'mt-1 flex items-center gap-2' }, [statusPill(c), h('span', { className: 'text-xs text-muted-foreground', text: String(cards.length) })]),
        ]),
        h('div', { className: 'flex min-h-24 flex-1 flex-col gap-2 p-2 pt-0' }, cards.length
          ? cards.map((t) => taskCard(t, { onOpen: reopen, onMove, draggable: editable, movable: editable }))
          : h('p', { className: 'rounded-ctl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground', text: 'Nothing here' })),
      ]);
      desk.appendChild(col);
    });
    if (editable) wireDrag(desk);

    // phone: one column at a time, chosen with the status chips; Move on every card
    if (!phoneColumn || !columns.some((c) => Number(c.id) === Number(phoneColumn))) {
      const busy = columns.find((c) => c.category === 'in_progress') || columns[0];
      phoneColumn = busy ? busy.id : null;
    }
    const chips = h('div', { className: '-mx-3.5 mb-3 flex gap-2 overflow-x-auto px-3.5 scrollbar-none', dataset: { chips: '' } }, columns.map((c) => h('button', {
      type: 'button',
      className: cx('flex-none whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium', Number(c.id) === Number(phoneColumn) ? 'bg-brand text-brand-foreground' : 'bg-muted text-muted-foreground'),
      dataset: { chip: c.code },
      onClick: () => { phoneColumn = c.id; draw(); },
    }, [c.name, ' ', h('span', { className: 'opacity-80', text: String(inCol(c).length) })])));
    const shown = columns.find((c) => Number(c.id) === Number(phoneColumn));
    const phoneCards = shown ? inCol(shown) : [];
    const phone = h('div', { className: 'desk:hidden' }, [
      chips,
      h('div', { className: 'grid gap-2.5' }, phoneCards.length
        ? phoneCards.map((t) => taskCard(t, { onOpen: reopen, onMove, movable: editable }))
        : card({ body: emptyState({ icon: 'list-checks', title: 'Nothing Here', text: 'No task of this project has this status.' }), padded: false })),
    ]);
    holder.replaceChildren(desk, phone);
  }

  function wireDrag(desk) {
    let dragged = null;
    desk.addEventListener('dragstart', (e) => {
      const c = e.target.closest && e.target.closest('[data-task]');
      if (!c) return;
      dragged = data.tasks.find((t) => String(t.id) === c.dataset.task) || null;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', c.dataset.key);
      c.classList.add('opacity-50');
    });
    desk.addEventListener('dragend', (e) => { const c = e.target.closest && e.target.closest('[data-task]'); if (c) c.classList.remove('opacity-50'); });
    desk.addEventListener('dragover', (e) => { if (dragged && e.target.closest('[data-drop]')) e.preventDefault(); });
    desk.addEventListener('drop', async (e) => {
      const col = e.target.closest('[data-drop]');
      if (!col || !dragged) return;
      e.preventDefault();
      const t = dragged;
      dragged = null;
      const status = data.columns.find((c) => String(c.id) === col.dataset.drop);
      if (!status || Number(status.id) === Number(t.status.id)) return;
      if (await moveTask(t, status)) load();
    });
  }

  await loadSprints();
  await load();
  return null;
}

// ---------------------------------------------------------------------------------------------------- the list

export async function mountTaskList(outlet, { info, query = {} } = {}) {
  const [meta, lookups] = await Promise.all([loadMeta(), getLookups()]);
  const people = (meta.people || []).map((u) => ({ value: u.id, label: u.fullName }));
  const opts = (rows) => (rows || []).map((x) => ({ value: x.id, label: x.name }));

  const header = tasksHeader({
    info,
    meta,
    title: 'Tasks',
    subtitle: 'Every task, 10 a page, filtered your way',
    onPrint: () => printTasks(tb.values()),
    exported: () => tb.values(),
    onNew: () => openTaskForm({ projectId: tb.values().projectId || null, meta, onSaved: (t) => { lv.reload(); openTask(t.id, { meta, onChanged: () => lv.reload() }); } }),
  });
  const tb = toolbar({
    search: { placeholder: 'Search tasks by key or title', name: 'q' },
    filters: [
      { name: 'projectId', label: 'Project', options: (meta.projects || []).map((p) => ({ value: p.id, label: p.name })), placeholder: 'All Projects', width: 'w-40', value: query.projectId || '' },
      { name: 'assigneeId', label: 'Assignee', options: people, placeholder: 'Anyone', width: 'w-40' },
      { name: 'statusId', label: 'Status', options: opts(lookups.taskStatuses), placeholder: 'All Statuses', width: 'w-40' },
      { name: 'priorityId', label: 'Priority', options: opts(lookups.taskPriorities), placeholder: 'All Priorities', width: 'w-40' },
      { name: 'typeId', label: 'Type', options: opts(lookups.taskTypes), placeholder: 'All Types', width: 'w-40' },
    ],
    noun: ['task', 'tasks'],
    onChange: () => lv.reload({ resetPage: true }),
  });
  const lv = taskListView({
    load: ({ page }) => {
      const v = tb.values();
      const qs = new URLSearchParams({ page: String(page) });
      Object.entries(v).forEach(([k, x]) => { if (x) qs.set(k, x); });
      return api.get(`/api/tasks?${qs}`);
    },
    onPick: (t) => openTask(t.id, { meta, onChanged: () => lv.reload() }),
    onLoaded: ({ meta: m }) => tb.setCount(m.total),
  });
  rowTooltip(lv.el);
  outlet.replaceChildren(header, tb.el, lv.el);
  if (query.open) openTask(query.open, { meta, onChanged: () => lv.reload() });
  return null;
}

// ---------------------------------------------------------------------------------------------------- My Tasks

const MY_FILTERS = { open: 'My open tasks', overdue: 'My overdue tasks' };

export async function mountMyTasks(outlet, { info, query = {} } = {}) {
  const filter = MY_FILTERS[query.filter] ? query.filter : '';
  const params = { mine: '1', ...(filter ? { filter } : {}) };
  const meta = await loadMeta();
  const header = tasksHeader({
    info,
    meta,
    title: 'My Tasks',
    subtitle: 'Assigned to you and not done, soonest first',
    onPrint: () => printTasks(params),
    exported: () => params,
    onNew: () => openTaskForm({ meta, onSaved: (t) => { load(1); openTask(t.id, { meta, onChanged: () => load(page) }); } }),
  });
  const holder = h('div', { dataset: { mine: '' } });
  const pg = pager({ onPage: (n) => load(n) });
  const pgBox = h('div', { className: 'mt-4 rounded-card border border-border/60 bg-card/75' }, pg);
  const strip = filter ? filterStrip({ name: filter, label: MY_FILTERS[filter], clear: '#tasks/mine' }) : null;
  outlet.replaceChildren(...[header, strip, holder, pgBox].filter(Boolean));
  let page = 1;
  const reopen = (t) => openTask(t.id, { meta, onChanged: () => load(page) });
  const onMove = (t) => openMove(t, meta, { onMoved: () => load(page) });
  const groups = [
    ['Overdue', (t) => t.dueDate && daysUntil(t.dueDate) < 0],
    ['Due This Week', (t) => t.dueDate && daysUntil(t.dueDate) >= 0 && daysUntil(t.dueDate) <= 7],
    ['Later', (t) => !t.dueDate || daysUntil(t.dueDate) > 7],
  ];

  async function load(n) {
    try {
      const res = await api.get(`/api/tasks?${new URLSearchParams({ ...params, page: String(n) })}`);
      page = res.meta.page;
      pg.update(res.meta);
      pgBox.classList.toggle('hidden', res.meta.totalPages <= 1);
      if (!res.data.length) {
        holder.replaceChildren(card({ body: emptyState(filter === 'overdue'
          ? { icon: 'circle-check', title: 'Nothing Is Late', text: 'None of your tasks is past its due date.' }
          : { icon: 'circle-check', title: 'Nothing Assigned to You', text: 'Tasks assigned to you show here.' }), padded: false }));
        return;
      }
      holder.replaceChildren(h('div', { className: 'grid gap-4' }, groups.map(([label, test]) => {
        const list = res.data.filter(test);
        if (!list.length) return null;
        return h('section', { dataset: { group: label } }, [
          h('h2', { className: 'mb-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground', text: `${label} · ${list.length}` }),
          h('div', { className: 'grid grid-cols-3 gap-3 phone:grid-cols-1' }, list.map((t) => taskCard(t, { onOpen: reopen, onMove, movable: mayEdit(meta, t.project.id) }))),
        ]);
      }).filter(Boolean)));
    } catch (err) {
      holder.replaceChildren(card({ body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'Your tasks could not be loaded.' }), padded: false }));
      toast(err.message || 'Could not load your tasks.', 'error');
    }
  }
  await load(1);
  return null;
}
