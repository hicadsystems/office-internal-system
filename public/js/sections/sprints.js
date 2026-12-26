/*
 * sprints (WP9): Backlog and Sprints (#sprints, sprints.backlog), drawn to the demo (docs/design/demo/70-sprints.js:
 * viewBacklog, sprintBlock, sprintTaskRow).
 *
 *   mountBacklog(outlet, { info, query })   ?project=<id> picks the project; ?filter=mine (the dashboard's Active Sprints)
 *                                           offers only the projects with an active sprint the person belongs to
 *
 * One project at a time (the picker). The active sprint (name, Active, dates, days left, goal; its tasks; tasks, points
 * and points done), then each planned sprint (Start), then the Backlog (tasks in no sprint and not done; New Task), then
 * the closed sprints (each with Print). Each section's task list is 10 a page from the server; a row opens the task's
 * dialog; the assignee is the shared avatar. Tasks move through Move to Sprint (the row's menu) everywhere, and by
 * dragging a row onto another section on a desktop. New Sprint, Edit, Start and Complete show to the project's leads and
 * administrators (`me.canPlan` from the server, which decides again); moving shows to its members (`me.canMove`).
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate } from '../core/dates.js';
import { h, cx } from '../ui/html.js';
import { CARD } from '../ui/classes.js';
import { pageHeader } from '../ui/page-header.js';
import { button } from '../ui/button.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { card } from '../ui/card.js';
import { pager } from '../ui/pager.js';
import { emptyState } from '../ui/empty-state.js';
import { field, selectInput } from '../ui/field.js';
import { filterStrip } from '../ui/filter-strip.js';
import { loadMeta, openTask, openTaskForm, statusPill, mayEdit } from './tasks-common.js';
import './sprints-task-extras.js';
import './time-task-extras.js';
import {
  plural, pointsPill, statusTone, statusLabel, openSprint, openSprintForm, startSprint, openComplete, openMoveToSprint,
  moveToSprint, printSprint,
} from './sprints-common.js';

export async function mountBacklog(outlet, { info, query = {} } = {}) {
  const mine = query.filter === 'mine';
  const [projects, meta] = await Promise.all([api.get(`/api/sprints/projects${mine ? '?filter=mine' : ''}`).then((r) => r.data), loadMeta()]);
  const first = projects.find((p) => Number(p.id) === Number(query.project))
    || projects.find((p) => p.hasActive) || projects.find((p) => p.sprints > 0) || projects.find((p) => p.open) || projects[0] || null;
  let projectId = first ? first.id : null;
  let data = null;
  const pages = new Map(); // a section's page on show, so a reload keeps it

  const newSprintBtn = button({ label: 'New Sprint', icon: 'plus', variant: 'primary', className: 'hidden', onClick: () => newSprint() });
  const header = pageHeader({
    title: (info && info.title) || 'Backlog and Sprints',
    subtitle: (info && info.subtitle) || 'A project\'s active sprint, its planned sprints and its backlog',
    actions: [newSprintBtn],
  });
  const picker = h('div', { className: 'mb-4 flex flex-wrap items-end gap-3', dataset: { backlogPicker: '' } }, [
    field({
      label: 'Project',
      className: 'w-full desk:w-96',
      control: selectInput({ name: 'backlog-project', options: projects.map((p) => ({ value: p.id, label: `${p.name} (${p.taskPrefix})` })), value: projectId || '', placeholder: projects.length ? null : 'No projects' }),
    }),
    h('span', { className: 'ml-auto text-sm text-muted-foreground phone:hidden', text: 'Leads and administrators plan, start and complete; members move tasks.' }),
  ]);
  picker.addEventListener('change', (e) => {
    if (e.target && e.target.getAttribute && e.target.getAttribute('name') === 'backlog-project' && e.target.value) {
      projectId = Number(e.target.value);
      pages.clear();
      load();
    }
  });
  const holder = h('div', { className: 'grid gap-4', dataset: { backlog: '' } });
  const strip = mine ? filterStrip({ name: 'mine', label: 'Active sprints of the projects I belong to', clear: '#sprints' }) : null;
  outlet.replaceChildren(...[header, strip, picker, holder].filter(Boolean));

  const canPlan = () => !!(data && data.me.canPlan);
  const canMove = () => !!(data && data.me.canMove && can('sprints.backlog', 'edit'));
  const reload = () => load();

  function newSprint() {
    if (!data) return;
    openSprintForm({ project: data.project, onSaved: reload });
  }

  async function load() {
    if (!projectId) {
      holder.replaceChildren(card({ body: emptyState({ icon: 'iteration-ccw', ...(mine ? { title: 'No Active Sprint', text: 'None of your projects has a sprint running.' } : { title: 'No Projects Yet', text: 'A project with a task key prefix holds tasks and sprints.' }) }), padded: false }));
      return;
    }
    try {
      data = (await api.get(`/api/sprints/backlog?projectId=${projectId}`)).data;
    } catch (err) {
      holder.replaceChildren(card({ body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The backlog could not be loaded.' }), padded: false }));
      return;
    }
    newSprintBtn.classList.toggle('hidden', !(canPlan() && can('sprints.backlog', 'add')));
    draw();
  }

  // ---- a task's row in a section
  function taskRow(t) {
    const movable = canMove();
    const row = h('li', {
      className: 'flex items-center gap-3 px-4 py-2.5 text-sm phone:px-3',
      draggable: movable ? 'true' : null,
      dataset: { sprintTask: t.id, key: t.key },
    }, [
      movable ? h('span', { className: 'hidden flex-none cursor-grab text-muted-foreground desk:inline', 'aria-hidden': 'true' }, icon('grip-vertical', 'icon h-4 w-4')) : null,
      h('button', { type: 'button', className: 'min-w-0 flex-1 truncate text-left', draggable: movable ? 'true' : null, onClick: () => openTask(t.id, { meta, onChanged: reload }) }, [
        h('span', { className: 'text-xs font-semibold text-muted-foreground', text: t.key }), ' ',
        h('span', { className: 'font-medium', text: t.title }),
      ]),
      h('span', { className: 'flex flex-none items-center gap-2' }, [
        statusPill(t.status),
        h('span', { className: 'phone:hidden' }, t.assignee ? avatar({ person: t.assignee, size: 'xs', className: 'h-6 w-6 text-2xs' }) : null),
        pointsPill(t.points),
        movable ? button({ icon: 'ellipsis', variant: 'ghost', ariaLabel: `Move ${t.key} to a sprint`, attrs: { 'data-move': t.key }, onClick: () => openMoveToSprint(t, { onMoved: reload }) }) : null,
      ]),
    ]);
    return row;
  }

  /**
   * A section's task list, 10 a page from the server: a sprint's (`sprintId`) or the backlog's. `empty` is drawn when
   * there is none.
   */
  function taskList(key, params, empty) {
    const list = h('ul', { className: 'divide-y divide-border/70', dataset: { tasks: key } });
    const pg = pager({ onPage: (n) => fill(n) });
    pg.classList.add('hidden');
    const box = h('div', {}, [list, pg]);
    async function fill(n) {
      try {
        const qs = new URLSearchParams({ ...params, page: String(n) });
        const res = await api.get(`/api/sprints/tasks?${qs}`);
        pages.set(key, res.meta.page);
        if (!res.data.length && res.meta.total === 0) {
          box.replaceChildren(empty);
          return;
        }
        if (!res.data.length && n > 1) { fill(n - 1); return; }
        list.replaceChildren(...res.data.map(taskRow));
        pg.update(res.meta);
        pg.classList.toggle('hidden', res.meta.totalPages <= 1);
      } catch (err) {
        list.replaceChildren(h('li', { className: 'px-4 py-3 text-sm text-error', text: err.message || 'Could not load the tasks.' }));
      }
    }
    fill(pages.get(key) || 1);
    return box;
  }

  // ---- a sprint's section (active or planned)
  function sprintBlock(s) {
    const active = s.status === 'active';
    const line = `${formatDisplayDate(s.startDate)} to ${formatDisplayDate(s.endDate)}${active ? ` · ${plural(s.daysLeft || 0, 'day')} left` : ''}${s.goal ? ` · ${s.goal}` : ''}`;
    const counts = `${plural(s.tasks, 'task')} · ${plural(s.points, 'point')}${active ? ` · ${s.donePoints} done` : ''}`;
    const head = h('header', { className: 'flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/60 px-4 py-3' }, [
      h('button', { type: 'button', className: 'min-w-0 max-w-full text-left', dataset: { openSprint: s.id }, onClick: () => openSprint(s.id, { onChanged: reload }) }, [
        h('span', { className: 'flex flex-wrap items-center gap-2' }, [h('b', { className: 'text-sm font-semibold hover:underline', text: s.name }), pill(statusLabel(s), statusTone(s))]),
        h('span', { className: 'block truncate text-xs text-muted-foreground', text: line }),
      ]),
      h('span', { className: 'ml-auto flex flex-wrap items-center gap-2 text-xs text-muted-foreground' }, [
        h('span', { className: 'whitespace-nowrap', dataset: { counts: '' }, text: counts }),
        canPlan()
          ? (active
            ? button({ label: 'Complete', icon: 'flag', variant: 'primary', attrs: { 'data-complete': s.id }, onClick: () => openComplete(s, { planned: data.planned, onDone: reload }) })
            : button({ label: 'Start', icon: 'play', variant: 'primary', attrs: { 'data-start': s.id }, onClick: () => startSprint(s, { active: data.active, onDone: reload }) }))
          : null,
        canPlan() ? button({ icon: 'pencil', variant: 'ghost', ariaLabel: `Edit ${s.name}`, onClick: () => openSprintForm({ sprint: s, project: data.project, onSaved: reload }) }) : null,
      ]),
    ]);
    const empty = h('p', { className: 'px-4 py-5 text-center text-sm text-muted-foreground', text: canMove() ? 'Drag tasks here, or use Move to Sprint.' : 'No tasks in this sprint yet.' });
    return h('section', { className: cx(CARD, 'min-w-0 overflow-hidden'), dataset: { dropSprint: s.id, sprint: s.name } }, [
      head,
      taskList(`s${s.id}`, { sprintId: String(s.id) }, empty),
    ]);
  }

  function backlogBlock() {
    const b = data.backlog;
    const addTask = (can('tasks.board', 'add') || can('tasks.list', 'add')) && mayEdit(meta, projectId)
      ? button({ label: 'New Task', icon: 'plus', onClick: () => openTaskForm({ projectId, meta, onSaved: (t) => { reload(); openTask(t.id, { meta, onChanged: reload }); } }) })
      : null;
    return h('section', { className: cx(CARD, 'min-w-0 overflow-hidden'), dataset: { dropSprint: '0', sprint: 'Backlog' } }, [
      h('header', { className: 'flex flex-wrap items-center gap-3 border-b border-border/60 px-4 py-3' }, [
        h('b', { className: 'text-sm font-semibold', text: 'Backlog' }),
        h('span', { className: 'text-xs text-muted-foreground', dataset: { counts: '' }, text: `Tasks in no sprint and not done · ${plural(b.tasks, 'task')} · ${plural(b.points, 'point')}` }),
        addTask ? h('span', { className: 'ml-auto' }, addTask) : null,
      ]),
      taskList('backlog', { projectId: String(projectId), backlog: '1' }, emptyState({ icon: 'inbox', title: 'The Backlog Is Empty' })),
    ]);
  }

  function closedBlock() {
    const list = h('ul', { className: 'divide-y divide-border/70', dataset: { closed: '' } });
    const pg = pager({ onPage: (n) => fill(n) });
    pg.classList.add('hidden');
    async function fill(n) {
      try {
        const res = await api.get(`/api/sprints/closed?projectId=${projectId}&page=${n}`);
        pages.set('closed', res.meta.page);
        list.replaceChildren(...res.data.map((s) => h('li', { className: 'flex items-center gap-3 px-4 py-2.5 text-sm phone:px-3' }, [
          h('button', { type: 'button', className: 'min-w-0 flex-1 text-left', dataset: { openSprint: s.id }, onClick: () => openSprint(s.id, { onChanged: reload }) }, [
            h('b', { className: 'font-medium hover:underline', text: s.name }), ' ',
            h('span', { className: 'text-xs text-muted-foreground', text: `${formatDisplayDate(s.startDate)} to ${formatDisplayDate(s.endDate)} · ${s.donePoints} of ${s.committed ? s.committed.points : 0} points done` }),
          ]),
          pill('Closed', 'muted'),
          button({ label: 'Print', icon: 'printer', variant: 'blue', attrs: { 'data-print': s.id }, onClick: () => printSprint(s) }),
        ])));
        pg.update(res.meta);
        pg.classList.toggle('hidden', res.meta.totalPages <= 1);
      } catch (err) {
        list.replaceChildren(h('li', { className: 'px-4 py-3 text-sm text-error', text: err.message || 'Could not load the closed sprints.' }));
      }
    }
    fill(pages.get('closed') || 1);
    return card({ title: 'Closed Sprints', body: [list, pg], padded: false });
  }

  function draw() {
    const any = data.active || data.planned.length || data.closedCount;
    const planAction = canPlan() && can('sprints.backlog', 'add') ? button({ label: 'New Sprint', icon: 'plus', variant: 'primary', onClick: () => newSprint() }) : null;
    const top = data.active
      ? sprintBlock(data.active)
      : card({
        body: any
          ? emptyState({ icon: 'iteration-ccw', title: 'No Active Sprint', text: 'Start a planned sprint when the team is ready.' })
          : emptyState({ icon: 'iteration-ccw', title: 'No Sprints Yet', text: 'Plan the first sprint of this project.', action: planAction }),
        padded: false,
      });
    holder.replaceChildren(
      top,
      ...data.planned.map(sprintBlock),
      backlogBlock(),
      data.closedCount ? closedBlock() : null,
    );
    if (canMove()) wireDrag();
  }

  // ---- dragging a task's row onto another section (a desktop; Move to Sprint everywhere)
  let dragged = null;
  function wireDrag() {
    if (holder.dataset.dragWired) return;
    holder.dataset.dragWired = '1';
    holder.addEventListener('dragstart', (e) => {
      const r = e.target.closest && e.target.closest('[data-sprint-task]');
      if (!r) return;
      dragged = { id: Number(r.dataset.sprintTask), key: r.dataset.key, from: r.closest('[data-drop-sprint]').dataset.dropSprint };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', r.dataset.key);
      r.classList.add('opacity-50');
    });
    holder.addEventListener('dragend', (e) => { const r = e.target.closest && e.target.closest('[data-sprint-task]'); if (r) r.classList.remove('opacity-50'); });
    holder.addEventListener('dragover', (e) => { if (dragged && e.target.closest('[data-drop-sprint]')) e.preventDefault(); });
    holder.addEventListener('drop', async (e) => {
      const box = e.target.closest('[data-drop-sprint]');
      if (!box || !dragged) return;
      e.preventDefault();
      const t = dragged;
      dragged = null;
      if (box.dataset.dropSprint === t.from) return;
      const to = Number(box.dataset.dropSprint) || null;
      if (await moveToSprint({ id: t.id, key: t.key }, to ? { id: to } : null)) reload();
    });
  }

  await load();
  return null;
}
