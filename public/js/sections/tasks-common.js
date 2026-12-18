/*
 * tasks-common (WP8): what the board, the list, My Tasks and a project's Tasks tab share, drawn to the demo
 * (docs/design/demo/60-tasks.js: taskCard, openTask, openTaskForm, openMove).
 *
 *   loadMeta()                                   GET /api/tasks/meta: statuses, projects (next key, canAdd, open), people
 *   priorityPill(p) statusPill(s) typePill(t) duePill(task)   the pills (Urgent has a flag; due amber within 2 days,
 *                                                red when overdue, grey once done)
 *   personLine(person, empty)                    a person (the shared avatar and the name), or "Unassigned"
 *   taskCard(task, { onOpen, onMove, draggable, movable })   a board or My Tasks card
 *   openTask(id, { meta, onChanged })            the task's dialog: pills, title, description, subtasks (one level deep,
 *                                                Add Subtask), Comments (with @mentions) and Activity; at the side the
 *                                                project, status (changeable), assignee, reporter, priority, type, due
 *                                                date and parent; Edit and Delete as the record allows (`me`)
 *   openTaskForm({ task, projectId, meta, onSaved })   New Task and Edit
 *   openMove(task, meta, { onMoved })            moving without dragging: the statuses by category, "Now" marked
 *   printTasks(params)                           the task report in the app's preview
 *
 * Easy to extend (WP9 adds Sprint and Points, WP10 a Time tab):
 *   TASK_EXTRAS.facts.push((task) => [[label, value], ...])         more rows at the dialog's side
 *   TASK_EXTRAS.tabs.push({ key, label: (task) => text, render: (task, holder, { reload }) => {} })   a dialog tab
 *   TASK_EXTRAS.formFields.push({ fields: (task, projectId) => [nodes], values: (form) => ({ ...body }) })   form fields
 *   TASK_EXTRAS.cardPills.push((task) => node | null)               a card's pill (points)
 *   TASK_EXTRAS.work.push((task, { close }) => node | null)        the dialog's Work on This Task buttons (D5)
 *
 * A person is always the shared avatar (their photo, else initials); a project its logo through the same component.
 */
import { api } from '../core/api.js';
import { getLookups, optionsWithHeld } from '../core/lookups.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate, parseDisplayDate, wireDateField } from '../core/dates.js';
import { getUser } from '../shell/session.js';
import { h, cx } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { pager } from '../ui/pager.js';
import { field, textInput, selectInput, setFieldErrors, setFieldError, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { stamp } from './admin-common.js';

export const TASK_EXTRAS = { facts: [], tabs: [], formFields: [], cardPills: [], work: [] };

const TEXTAREA = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-4 focus:ring-ring/15';
const TYPE_ICON = { BUG: 'bug', CHORE: 'wrench', SUPPORT: 'life-buoy' };
const CATEGORIES = ['todo', 'in_progress', 'done'];

export const typeIcon = (type) => TYPE_ICON[type && type.code] || 'sparkles';
export const priorityPill = (p) => pill(p.name, p.color, p.code === 'URGENT' ? 'flag' : null);
export const statusPill = (s) => pill(s.name, s.color);
export const typePill = (t) => pill(t.name, t.color);

/** Today on the person's own clock, as YYYY-MM-DD. */
function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Whole days from today to `iso` (negative once past). */
export function daysUntil(iso) {
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayIso()}T00:00:00Z`)) / 86400000);
}
export const isOverdue = (t) => !!t.dueDate && t.status.category !== 'done' && daysUntil(t.dueDate) < 0;

/** The due-date pill: amber within 2 days, red and "Overdue" once past, grey when the task is done. */
export function duePill(t) {
  if (!t.dueDate) return null;
  const n = daysUntil(t.dueDate);
  const done = t.status.category === 'done';
  const tone = done ? 'muted' : n < 0 ? 'error' : n <= 2 ? 'warning' : 'neutral';
  return pill(n < 0 && !done ? `Overdue ${formatDisplayDate(t.dueDate)}` : formatDisplayDate(t.dueDate), tone, 'calendar');
}

/** A person with the shared avatar, or "Unassigned". A long name is cut short on one line, whole in its tooltip. */
export function personLine(person, empty = 'Unassigned') {
  if (!person) return h('span', { className: 'text-muted-foreground', text: empty });
  return h('span', { className: 'flex min-w-0 items-center gap-2', title: person.fullName }, [
    avatar({ person, size: 'xs', className: 'h-6 w-6 flex-none text-2xs' }),
    h('span', { className: 'truncate', text: person.fullName }),
  ]);
}

export async function loadMeta() {
  return (await api.get('/api/tasks/meta')).data;
}

const projectOf = (meta, id) => (meta.projects || []).find((p) => Number(p.id) === Number(id)) || null;
/** May the person add and change this project's tasks (a member, a lead or an administrator)? */
export const mayEdit = (meta, projectId) => { const p = projectOf(meta, projectId); return !!(p && p.canAdd); };
/** The projects New Task offers: those the person may add to, not completed, cancelled or a stub. */
export const addableProjects = (meta) => (meta.projects || []).filter((p) => p.canAdd && p.open);

export function printTasks(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') qs.set(k, String(v)); });
  openPdfPreview({ url: `/api/tasks/print${qs.toString() ? `?${qs}` : ''}`, title: 'Task Report', filename: 'OIS_task_report.pdf' });
}

/** A comment's text with its @mentions highlighted (text nodes only: never HTML). */
export function mentionText(body) {
  const out = [];
  const re = /(^|[^A-Za-z0-9._@-])(@[A-Za-z0-9][A-Za-z0-9._-]{2,49})/g;
  let last = 0;
  let m;
  const s = String(body || '');
  while ((m = re.exec(s))) {
    const start = m.index + m[1].length;
    if (start > last) out.push(s.slice(last, start));
    out.push(h('span', { className: 'rounded bg-brand/10 px-1 font-semibold text-brand', text: m[2] }));
    last = start + m[2].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

// ---------------------------------------------------------------------------------------------------- the card

/**
 * A card: key and type icon, title; priority, due date, subtasks done of total, comments; the assignee and Move (on hover
 * on a desktop, always on a phone). `movable` false (the person may not change the project's tasks) leaves Move out.
 */
export function taskCard(t, { onOpen, onMove, draggable = false, movable = true } = {}) {
  const extra = TASK_EXTRAS.cardPills.map((fn) => fn(t)).filter(Boolean);
  const pills = [
    ...extra,
    priorityPill(t.priority),
    duePill(t),
    t.subtaskCount ? pill(`${t.subtaskDone}/${t.subtaskCount}`, 'neutral', 'list-tree') : null,
    t.commentCount ? pill(String(t.commentCount), 'neutral', 'message-square') : null,
  ].filter(Boolean);
  const who = t.assignee
    ? avatar({ person: t.assignee, size: 'xs', className: 'h-6 w-6 text-2xs' })
    : h('span', { className: 'flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-input text-muted-foreground', title: 'Unassigned' }, icon('user', 'icon h-3 w-3'));
  const moveBtn = movable && onMove
    ? h('button', {
      type: 'button',
      className: 'inline-flex h-7 items-center gap-1 rounded-ctl px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted desk:opacity-0 desk:group-hover:opacity-100 desk:focus:opacity-100 phone:h-9 phone:px-2.5 phone:ring-1 phone:ring-input',
      'aria-label': `Move ${t.key}`,
      dataset: { move: t.key },
      onClick: (e) => { e.stopPropagation(); onMove(t); },
    }, [icon('move', 'icon h-3.5 w-3.5'), h('span', { className: 'desk:hidden', text: 'Move' })])
    : null;
  return h('article', {
    className: 'group rounded-card border border-border/70 bg-background p-3 shadow-sm transition-shadow hover:shadow-card-hover',
    draggable: draggable ? 'true' : null,
    dataset: { task: t.id, key: t.key },
  }, [
    // the title opens the task; it is draggable too, since a drag that starts on a button never begins otherwise
    h('button', { type: 'button', className: 'block w-full min-w-0 text-left', draggable: draggable ? 'true' : null, onClick: () => onOpen && onOpen(t) }, [
      h('span', { className: 'flex items-center gap-1.5 text-2xs font-semibold text-muted-foreground' }, [icon(typeIcon(t.type), 'icon h-3.5 w-3.5'), t.key]),
      h('b', { className: 'mt-1 block text-sm font-medium leading-snug', text: t.title }),
    ]),
    h('div', { className: 'mt-2.5 flex flex-wrap items-center gap-1.5' }, [
      ...pills,
      h('span', { className: 'ml-auto flex items-center gap-1' }, [who, moveBtn]),
    ]),
  ]);
}

// ---------------------------------------------------------------------------------------------------- Move

/** The Move menu: every status under its category, the current one marked "Now" (a sheet on a phone). */
export function openMove(t, meta, { onMoved = () => {} } = {}) {
  const statuses = (meta.statuses || []).filter((s) => s.active || Number(s.id) === Number(t.status.id));
  const groups = CATEGORIES.map((c) => {
    const list = statuses.filter((s) => s.category === c);
    if (!list.length) return null;
    return [
      h('p', { className: 'mt-2 px-1 text-2xs font-semibold uppercase tracking-widest text-muted-foreground first:mt-0', text: list[0].categoryLabel }),
      ...list.map((s) => {
        const now = Number(s.id) === Number(t.status.id);
        return h('button', {
          type: 'button',
          className: cx('flex items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-sm hover:bg-muted phone:h-tap', now && 'bg-subtle font-semibold'),
          dataset: { status: s.code },
          onClick: () => moveTo(s),
        }, [statusPill(s), now ? h('span', { className: 'ml-auto text-xs text-muted-foreground', text: 'Now' }) : null]);
      }),
    ];
  }).filter(Boolean).flat();
  const dlg = openDialog({
    title: `Move ${t.key}`,
    size: 'sm',
    body: [h('p', { className: 'mb-3 truncate text-sm text-muted-foreground', text: t.title }), h('div', { className: 'grid gap-1' }, groups)],
  });
  async function moveTo(s) {
    if (Number(s.id) === Number(t.status.id)) { dlg.close(); return; }
    try {
      const next = (await api.post(`/api/tasks/${t.id}/move`, { statusId: s.id })).data;
      dlg.close('moved');
      toast(`${t.key} moved to ${s.name}.`);
      onMoved(next);
    } catch (err) {
      toast(err.message || 'Could not move the task.', 'error');
    }
  }
  return dlg;
}

/** Moves a task to a status (the board's drag): resolves the task, or null when refused. */
export async function moveTask(t, status) {
  try {
    const next = (await api.post(`/api/tasks/${t.id}/move`, { statusId: status.id })).data;
    toast(`${t.key} moved to ${status.name}.`);
    return next;
  } catch (err) {
    toast(err.message || 'Could not move the task.', 'error');
    return null;
  }
}

// ---------------------------------------------------------------------------------------------------- the dialog

/** The task's dialog. onChanged(task | null) after any change (null once deleted). */
export async function openTask(id, { meta = null, onChanged = () => {} } = {}) {
  let t;
  try {
    [t, meta] = await Promise.all([api.get(`/api/tasks/${id}`).then((r) => r.data), meta ? Promise.resolve(meta) : loadMeta()]);
  } catch (err) {
    toast(err.status === 404 ? 'That task is not there any more: it may have been deleted.' : err.message || 'Could not open the task.', 'error');
    return null;
  }
  let pane = 'comments';
  const dlg = openDialog({ title: `${t.key} · ${t.title}`, size: 'xl', body: h('div') });

  async function reload() {
    try {
      t = (await api.get(`/api/tasks/${t.id}`)).data;
      draw();
    } catch (err) {
      toast(err.message || 'Could not reload the task.', 'error');
    }
  }
  const changed = async () => { await reload(); onChanged(t); };

  function draw() {
    dlg.setTitle(`${t.key} · ${t.title}`);
    dlg.setBody(body());
    dlg.setFooter([
      t.me.canDelete ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: remove }) : null,
      button({ label: 'Close', variant: 'outline', onClick: () => dlg.close() }),
      t.me.canEdit ? button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => openTaskForm({ task: t, meta, onSaved: () => changed() }) }) : null,
    ].filter(Boolean));
  }

  function body() {
    const main = h('div', { className: 'col-span-2 min-w-0 phone:col-span-1' }, [
      h('div', { className: 'mb-3 flex flex-wrap items-center gap-2' }, [statusPill(t.status), priorityPill(t.priority), typePill(t.type)]),
      h('h3', { className: 'text-xl font-semibold', text: t.title }),
      h('p', { className: 'mt-2 whitespace-pre-line text-sm text-muted-foreground', text: t.description || 'No description.' }),
      t.parent ? null : subtasksSection(),
      threadSection(),
    ]);
    return h('div', { className: 'grid grid-cols-3 gap-5 phone:grid-cols-1' }, [main, h('aside', { className: 'min-w-0' }, [side(), work()])]);
  }

  // ---- the side: project, status (changeable), people, priority, type, due date, parent
  function side() {
    const statusCtl = t.me.canEdit
      ? (() => {
        const options = (meta.statuses || []).filter((s) => s.active || Number(s.id) === Number(t.status.id)).map((s) => ({ value: s.id, label: s.name }));
        const sel = selectInput({ name: 'status', options, value: t.status.id, placeholder: null, 'aria-label': 'Status' });
        const box = h('div', { className: 'min-w-0', dataset: { statusPicker: '' } }, sel);
        box.addEventListener('change', async (e) => {
          const v = e.target && e.target.value;
          if (!v || Number(v) === Number(t.status.id)) return;
          const s = meta.statuses.find((x) => Number(x.id) === Number(v));
          if (await moveTask(t, s)) changed();
        });
        return box;
      })()
      : t.status.name;
    const rows = [
      ['Project', h('span', { className: 'flex min-w-0 items-center gap-2' }, [
        avatar({ project: t.project, size: 'xs', className: 'h-6 w-6 flex-none text-2xs' }),
        h('a', { href: `#projects/${t.project.id}/tasks`, className: 'min-w-0 text-brand hover:underline', onClick: () => dlg.close(), text: t.project.name }),
      ])],
      ['Status', statusCtl],
      ['Assignee', personLine(t.assignee)],
      ['Reporter', personLine(t.reporter, 'N/A')],
      ['Priority', t.priority.name],
      ['Type', t.type.name],
      ['Due Date', t.dueDate ? formatDisplayDate(t.dueDate) : null],
      ...TASK_EXTRAS.facts.flatMap((fn) => fn(t) || []),
      ['Parent', t.parent ? h('button', { type: 'button', className: 'text-left text-brand hover:underline', onClick: () => { dlg.close(); openTask(t.parent.id, { meta, onChanged }); }, text: `${t.parent.key} ${t.parent.title}` }) : null],
    ];
    return facts(rows);
  }

  // ---- Work on This Task (D5): Move to Sprint (WP9), Start Timer and Log Time (WP10) join here
  function work() {
    if (!t.me.canEdit) return null;
    const items = TASK_EXTRAS.work.map((fn) => fn(t, { close: () => dlg.close(), reload: changed })).filter(Boolean);
    if (!items.length) return null;
    return h('div', { className: 'mt-4 grid gap-2' }, [h('p', { className: 'text-2xs font-semibold uppercase tracking-widest text-muted-foreground', text: 'Work on This Task' }), ...items]);
  }

  // ---- subtasks, one level deep
  function subtasksSection() {
    const subs = t.subtasks || [];
    const list = subs.length
      ? [
        h('ul', { className: 'divide-y divide-border/70 rounded-card border border-border/70', dataset: { subtasks: '' } }, subs.map((x) => {
          const done = x.status.category === 'done';
          return h('li', { className: 'flex items-center gap-3 px-3 py-2 text-sm' }, [
            h('span', { className: cx('flex h-5 w-5 flex-none items-center justify-center rounded-full', done ? 'bg-success text-on-fill' : 'ring-1 ring-input') }, done ? icon('check', 'icon h-3 w-3') : null),
            h('button', { type: 'button', className: cx('min-w-0 flex-1 truncate text-left hover:underline', done && 'text-muted-foreground line-through'), onClick: () => { dlg.close(); openTask(x.id, { meta, onChanged }); } }, [
              h('b', { className: 'mr-1 text-xs font-semibold text-muted-foreground', text: x.key }), x.title,
            ]),
            statusPill(x.status),
            x.assignee ? avatar({ person: x.assignee, size: 'xs', className: 'h-6 w-6 text-2xs' }) : null,
          ]);
        })),
        h('p', { className: 'mt-1.5 text-xs text-muted-foreground', text: 'One level deep: a subtask has no subtasks of its own.' }),
      ]
      : [h('p', { className: 'rounded-card border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground', text: 'No subtasks.' })];
    return h('section', { className: 'mt-5' }, [
      h('div', { className: 'mb-2 flex items-center justify-between' }, [
        h('h4', { className: 'text-sm font-semibold' }, ['Subtasks ', h('span', { className: 'font-normal text-muted-foreground', text: String(subs.length) })]),
        t.me.canEdit ? button({ label: 'Add Subtask', icon: 'plus', variant: 'ghost', onClick: addSubtask }) : null,
      ]),
      ...list,
    ]);
  }

  function addSubtask() {
    const form = h('form', { className: 'grid gap-4', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Title *', control: textInput({ name: 'title', maxlength: '200' }) }),
      field({ label: 'Assignee', optional: true, control: selectInput({ name: 'assigneeId', options: (meta.people || []).map((u) => ({ value: u.id, label: u.fullName })), placeholder: 'Unassigned' }) }),
    ]);
    const sub = openDialog({ title: 'Add Subtask', size: 'sm', body: form, initialFocus: 'input[name="title"]' });
    const save = button({ label: 'Add Subtask', icon: 'plus', variant: 'primary', onClick: () => submit() });
    sub.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => sub.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    async function submit() {
      clearFieldErrors(form);
      save.disabled = true;
      try {
        const x = (await api.post('/api/tasks', {
          projectId: t.project.id,
          parentId: t.id,
          typeId: t.type.id,
          title: form.querySelector('[name="title"]').value,
          assigneeId: form.querySelector('[name="assigneeId"]').value || null,
        })).data;
        sub.close('saved');
        toast(`${x.key} added as a subtask of ${t.key}.`);
        changed();
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not add the subtask.', 'error');
      }
    }
  }

  // ---- Comments | Activity (| a later package's tab)
  function threadSection() {
    const holder = h('div', { dataset: { thread: '' } });
    const tabs = [
      { key: 'comments', label: `Comments ${t.commentCount}`, render: () => comments(holder) },
      { key: 'activity', label: 'Activity', render: () => activityList(holder) },
      ...TASK_EXTRAS.tabs.map((x) => ({ key: x.key, label: typeof x.label === 'function' ? x.label(t) : x.label, render: () => x.render(t, holder, { reload: changed }) })),
    ];
    if (!tabs.some((x) => x.key === pane)) pane = 'comments';
    const bar = h('div', { className: 'mb-3 flex gap-1 overflow-x-auto border-b border-border/70 scrollbar-none', role: 'tablist' });
    const paint = () => bar.replaceChildren(...tabs.map((x) => h('button', {
      type: 'button',
      role: 'tab',
      'aria-selected': String(x.key === pane),
      className: cx('-mb-px whitespace-nowrap px-3 py-2 text-sm font-medium', x.key === pane ? 'border-b-2 border-brand text-brand' : 'text-muted-foreground hover:text-foreground'),
      dataset: { tab: x.key },
      onClick: () => { pane = x.key; paint(); x.render(); },
    }, x.label)));
    paint();
    tabs.find((x) => x.key === pane).render();
    return h('section', { className: 'mt-5' }, [bar, holder]);
  }

  async function comments(holder) {
    const me = getUser() || {};
    const list = h('ul', { className: 'space-y-3', dataset: { comments: '' } });
    const pg = pager({ onPage: (n) => load(n) });
    let current = 'last'; // the page on show, so an edit redraws it
    const box = h('textarea', { name: 'comment', rows: '2', maxlength: '5000', className: TEXTAREA, placeholder: 'Write a comment. Type @ and a username to mention someone; they get an e-mail.' });
    const send = button({ label: 'Comment', icon: 'send', variant: 'primary', className: 'ml-auto', onClick: () => post() });
    const composer = h('div', { className: 'mt-3 flex gap-3' }, [
      avatar({ person: { fullName: me.fullName || me.username || '', photoUrl: me.photoUrl || null }, size: 'xs', className: 'h-8 w-8 text-2xs' }),
      h('div', { className: 'min-w-0 flex-1' }, [
        box,
        h('div', { className: 'mt-2 flex flex-wrap items-center gap-2' }, [
          h('span', { className: 'text-xs text-muted-foreground' }, [icon('at-sign', 'icon mr-0.5 inline h-3.5 w-3.5'), ' Mention someone with @username']),
          send,
        ]),
      ]),
    ]);
    holder.replaceChildren(list, pg, composer);

    async function load(page) {
      try {
        const res = await api.get(`/api/tasks/${t.id}/comments?page=${page}`);
        current = res.meta.page;
        list.replaceChildren(...(res.data.length ? res.data.map(commentRow) : [h('li', { className: 'text-sm text-muted-foreground', text: 'No comments yet.' })]));
        pg.update(res.meta);
        pg.classList.toggle('hidden', res.meta.totalPages <= 1);
      } catch (err) {
        list.replaceChildren(h('li', { className: 'text-sm text-error', text: err.message || 'Could not load the comments.' }));
      }
    }
    function commentRow(c) {
      const text = h('p', { className: 'mt-0.5 whitespace-pre-line text-sm' }, mentionText(c.body));
      const bubble = h('div', { className: 'min-w-0 flex-1 rounded-card bg-subtle px-3 py-2' }, [
        h('p', { className: 'flex flex-wrap items-center gap-x-2 text-xs' }, [
          h('b', { text: c.author ? c.author.fullName : '' }),
          h('span', { className: 'text-muted-foreground', text: `${stamp(c.createdAt)}${c.editedAt ? ' (edited)' : ''}` }),
          c.canEdit ? h('button', { type: 'button', className: 'ml-auto text-muted-foreground hover:text-foreground', dataset: { editComment: c.id }, onClick: () => edit(), text: 'Edit' }) : null,
        ]),
        text,
      ]);
      function edit() {
        const area = h('textarea', { rows: '3', maxlength: '5000', className: cx(TEXTAREA, 'mt-1'), name: 'commentEdit' }, c.body);
        const saveBtn = button({ label: 'Save', icon: 'check', variant: 'primary', onClick: async () => {
          saveBtn.disabled = true;
          try {
            const r = (await api.put(`/api/tasks/${t.id}/comments/${c.id}`, { body: area.value })).data;
            toast(r.mentioned && r.mentioned.length ? `Comment saved; ${r.mentioned.map((u) => `@${u}`).join(', ')} e-mailed.` : 'Comment saved.');
            load(current);
          } catch (err) {
            saveBtn.disabled = false;
            toast(err.message || 'Could not save the comment.', 'error');
          }
        } });
        text.replaceWith(h('div', {}, [area, h('div', { className: 'mt-2 flex justify-end gap-2' }, [button({ label: 'Cancel', variant: 'outline', onClick: () => load(current) }), saveBtn])]));
        area.focus();
      }
      return h('li', { className: 'flex gap-3', dataset: { comment: c.id } }, [avatar({ person: c.author, size: 'xs', className: 'h-8 w-8 text-2xs' }), bubble]);
    }
    async function post() {
      const value = box.value.trim();
      if (!value) { box.focus(); return; }
      send.disabled = true;
      try {
        const r = (await api.post(`/api/tasks/${t.id}/comments`, { body: value })).data;
        box.value = '';
        toast(r.mentioned && r.mentioned.length ? `Comment added; ${r.mentioned.map((u) => `@${u}`).join(', ')} e-mailed.` : 'Comment added.');
        t.commentCount += 1;
        onChanged(t);
        const bar = holder.parentElement && holder.parentElement.querySelector('[data-tab="comments"]');
        if (bar) bar.textContent = `Comments ${t.commentCount}`;
        load('last');
      } catch (err) {
        toast(err.message || 'Could not add the comment.', 'error');
      } finally {
        send.disabled = false;
      }
    }
    load('last');
  }

  async function activityList(holder) {
    const list = h('ol', { className: 'space-y-3', dataset: { activity: '' } });
    const pg = pager({ onPage: (n) => load(n) });
    holder.replaceChildren(list, pg);
    async function load(page) {
      try {
        const res = await api.get(`/api/tasks/${t.id}/activity?page=${page}`);
        list.replaceChildren(...(res.data.length ? res.data.map((a) => h('li', { className: 'flex gap-3 text-sm' }, [
          a.performedBy ? avatar({ person: a.performedBy, size: 'xs', className: 'h-6 w-6 text-2xs' }) : icon('history', 'icon mt-0.5 flex-none text-muted-foreground'),
          h('span', { className: 'min-w-0' }, [
            h('b', { className: 'font-medium', text: a.performedBy ? a.performedBy.fullName : a.username }),
            ` ${a.text}`,
            h('span', { className: 'block text-xs text-muted-foreground', text: stamp(a.time) }),
          ]),
        ])) : [h('li', { className: 'text-sm text-muted-foreground', text: 'No changes recorded yet.' })]));
        pg.update(res.meta);
        pg.classList.toggle('hidden', res.meta.totalPages <= 1);
      } catch (err) {
        list.replaceChildren(h('li', { className: 'text-sm text-error', text: err.message || 'Could not load the activity.' }));
      }
    }
    load(1);
  }

  async function remove() {
    const n = (t.subtasks || []).length;
    const ok = await confirmDialog({
      title: 'Delete Task',
      message: `Delete ${t.key}? It leaves the board and the lists; the audit trail keeps it, and its key is not reused.${n ? ` Its ${n === 1 ? 'subtask goes' : `${n} subtasks go`} with it.` : ''}`,
      confirmLabel: 'Delete',
      icon: 'trash-2',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/tasks/${t.id}`);
      dlg.close('deleted');
      toast(`${t.key} deleted.`);
      onChanged(null);
    } catch (err) {
      toast(err.message || 'Could not delete the task.', 'error');
    }
  }

  draw();
  return dlg;
}

// ---------------------------------------------------------------------------------------------------- the form

/** New Task (projectId presets the project) and Edit. onSaved(task) after the save. */
export async function openTaskForm({ task = null, projectId = null, meta = null, onSaved = () => {} } = {}) {
  let lookups;
  try {
    [lookups, meta] = await Promise.all([getLookups(), meta ? Promise.resolve(meta) : loadMeta()]);
  } catch (err) {
    toast(err.message || 'Could not open the form.', 'error');
    return null;
  }
  const t = task;
  const choices = t ? (meta.projects || []).filter((p) => Number(p.id) === Number(t.project.id)) : addableProjects(meta);
  if (!t && !choices.length) {
    toast('You are on no open project, so you cannot add a task. A project\'s lead adds you as a member.', 'warning');
    return null;
  }
  let pid = t ? t.project.id : (choices.find((p) => Number(p.id) === Number(projectId)) || choices[0]).id;
  const byCode = (rows, code) => (rows || []).find((r) => r.code === code);
  const opts = (key, held) => optionsWithHeld(lookups, key, held);
  const keyHint = () => (t ? '' : `The key is given on save: ${(projectOf(meta, pid) || {}).nextKey || ''}.`);

  const projectSel = selectInput({ name: 'projectId', options: choices.map((p) => ({ value: p.id, label: `${p.name} (${p.taskPrefix})` })), value: pid, placeholder: null, disabled: !!t });
  const projectField = field({ label: 'Project *', control: projectSel, hint: keyHint() });
  const parentHolder = h('div', { className: 'col-span-2 phone:col-span-1' });
  const dueInput = wireDateField(textInput({ name: 'dueDate', value: t && t.dueDate ? formatDisplayDate(t.dueDate) : '', placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const extras = TASK_EXTRAS.formFields.flatMap((x) => x.fields(t, pid) || []);

  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
    projectField,
    field({ label: 'Type *', control: selectInput({ name: 'typeId', options: opts('taskTypes', t && t.type.id), value: t ? t.type.id : (byCode(lookups.taskTypes, 'FEATURE') || {}).id, placeholder: null }) }),
    field({ label: 'Title *', className: 'col-span-2 phone:col-span-1', control: textInput({ name: 'title', value: t ? t.title : '', maxlength: '200' }) }),
    field({ label: 'Description', optional: true, className: 'col-span-2 phone:col-span-1', control: h('textarea', { name: 'description', rows: '4', maxlength: '5000', className: TEXTAREA }, t ? t.description || '' : '') }),
    field({ label: 'Status *', control: selectInput({ name: 'statusId', options: opts('taskStatuses', t && t.status.id), value: t ? t.status.id : (byCode(lookups.taskStatuses, 'TODO') || {}).id, placeholder: null }) }),
    field({ label: 'Priority *', control: selectInput({ name: 'priorityId', options: opts('taskPriorities', t && t.priority.id), value: t ? t.priority.id : (byCode(lookups.taskPriorities, 'NORMAL') || {}).id, placeholder: null }) }),
    field({ label: 'Assignee', optional: true, control: selectInput({ name: 'assigneeId', options: assigneeOptions(meta, t), value: t && t.assignee ? t.assignee.id : '', placeholder: 'Unassigned' }) }),
    field({ label: 'Due Date', optional: true, control: dueInput }),
    ...extras,
    parentHolder,
  ]);

  async function drawParent() {
    let rows = [];
    try {
      rows = (await api.get(`/api/tasks/parent-choices?projectId=${pid}`)).data.filter((x) => !t || Number(x.id) !== Number(t.id));
    } catch (_) { /* the list stays empty */ }
    const hasSubs = !!(t && t.subtaskCount);
    parentHolder.replaceChildren(field({
      label: 'Parent Task',
      optional: true,
      control: selectInput({ name: 'parentId', options: rows.map((x) => ({ value: x.id, label: `${x.key} ${x.title}` })), value: t && t.parent ? t.parent.id : '', placeholder: 'None (a task, not a subtask)', disabled: hasSubs }),
      hint: hasSubs ? 'This task has subtasks, so it cannot become one.' : 'A subtask belongs to a task; a subtask cannot have subtasks.',
    }));
  }
  drawParent();
  form.addEventListener('change', (e) => {
    if (!t && e.target && e.target.getAttribute && e.target.getAttribute('name') === 'projectId' && e.target.value && Number(e.target.value) !== Number(pid)) {
      pid = Number(e.target.value);
      const hint = projectField.querySelector('p:not([data-field-error])');
      if (hint) hint.textContent = keyHint();
      drawParent();
    }
  });

  const dlg = openDialog({ title: t ? `Edit ${t.key}` : 'New Task', size: 'lg', body: form, initialFocus: 'input[name="title"]' });
  const save = button({ label: t ? 'Save' : 'Add Task', icon: t ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  const val = (n) => { const x = form.querySelector(`[name="${n}"]`); return x ? x.value : ''; };

  async function submit() {
    clearFieldErrors(form);
    const due = parseDisplayDate(val('dueDate'));
    if (due === null) { setFieldError(form, 'dueDate', 'Enter a real date (dd/mm/yyyy).'); return; }
    const body = {
      projectId: pid,
      typeId: val('typeId'),
      title: val('title'),
      description: val('description'),
      statusId: val('statusId'),
      priorityId: val('priorityId'),
      assigneeId: val('assigneeId') || null,
      dueDate: due || null,
      parentId: val('parentId') || null,
      ...Object.assign({}, ...TASK_EXTRAS.formFields.map((x) => (x.values ? x.values(form) : {}))),
    };
    save.disabled = true;
    try {
      const next = (t ? await api.put(`/api/tasks/${t.id}`, body) : await api.post('/api/tasks', body)).data;
      dlg.close('saved');
      toast(t ? `${next.key} saved.` : `${next.key} added.`);
      onSaved(next);
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not save the task.', 'error');
    }
  }
  return dlg;
}

/** The active people, and the task's assignee when they have since left (shown, so the form keeps them). */
function assigneeOptions(meta, t) {
  const rows = (meta.people || []).map((u) => ({ value: u.id, label: u.fullName }));
  if (t && t.assignee && !rows.some((r) => Number(r.value) === Number(t.assignee.id))) rows.push({ value: t.assignee.id, label: `${t.assignee.fullName} (Inactive)` });
  return rows;
}
