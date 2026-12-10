/*
 * Tasks (D2): the board (columns by status, grouped by category), the list (25 a page; filters project, assignee,
 * status, priority, type), My Tasks, the task's dialog (key such as FLT-41, fields, subtasks one level deep, comments
 * with @mentions, activity), New Task, and moving a task on a phone (a Move menu, not dragging).
 */
const prioPill = (t) => { const r = ref('task-priorities', t.priority); return pill(r.name, r.color, t.priority === 'URGENT' ? 'flag' : null); };
const typeOfTask = (t) => ref('task-types', t.type);
const statusesIn = (cat) => STATIC.find((x) => x.slug === 'task-statuses').rows.filter((r) => r.active && r.category === cat);
const dueText = (t) => { if (!t.due) return ''; const n = daysUntil(t.due); const tone = taskStatus(t).category === 'done' ? 'muted' : n < 0 ? 'error' : n <= 2 ? 'warning' : 'neutral'; return pill(n < 0 && tone !== 'muted' ? `Overdue ${fmt(t.due)}` : fmt(t.due), tone, 'calendar'); };
let boardProject = 1;
let phoneColumn = 'IN_PROGRESS';

function taskCard(t, { draggable = true } = {}) {
  const a = t.assigneeId ? userById(t.assigneeId) : null;
  const sub = t.subtasks ? `${t.subtasks.filter((s) => ref('task-statuses', s.status).category === 'done').length}/${t.subtasks.length}` : '';
  return `<article class="group rounded-card border border-border/70 bg-background p-3 shadow-sm transition-shadow hover:shadow-card-hover" ${draggable ? `draggable="true" data-drag="${t.id}"` : ''}>
    <button type="button" data-act="open-task" data-id="${t.id}" class="block w-full text-left">
      <span class="flex items-center gap-1.5 text-2xs font-semibold text-muted-foreground">${ic(t.type === 'BUG' ? 'bug' : t.type === 'CHORE' ? 'wrench' : t.type === 'SUPPORT' ? 'life-buoy' : 'sparkles', 'icon h-3.5 w-3.5')}${esc(t.id)}</span>
      <b class="mt-1 block text-sm font-medium leading-snug">${esc(t.title)}</b>
    </button>
    <div class="mt-2.5 flex flex-wrap items-center gap-1.5">${pointsPill(t)}${prioPill(t)}${dueText(t)}${sub ? pill(sub, 'neutral', 'list-tree') : ''}${t.comments ? pill(String(t.comments.length), 'neutral', 'message-square') : ''}
      <span class="ml-auto flex items-center gap-1">${a ? avatar(a.fullName, 'h-6 w-6 text-2xs') : `<span class="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-input text-muted-foreground" title="Unassigned">${ic('user', 'icon h-3 w-3')}</span>`}
      <button type="button" data-act="task-move" data-id="${t.id}" class="inline-flex h-7 items-center gap-1 rounded-ctl px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted desk:opacity-0 desk:group-hover:opacity-100 desk:focus:opacity-100 phone:h-9 phone:px-2.5 phone:ring-1 phone:ring-input" aria-label="Move ${esc(t.id)}">${ic('move', 'icon h-3.5 w-3.5')}<span class="desk:hidden">Move</span></button></span>
    </div></article>`;
}

function tasksHeader(title, subtitle) {
  return pageHeader(title, subtitle, `${printBtn('Task Report')}${exportBtn('Tasks')}${can('tasks.board', 'add') ? button('New Task', { icon: 'plus', variant: 'primary', act: 'task-form' }) : ''}`);
}

/* ---- the board ---- */
let boardSprint = 'active';
function viewBoard() {
  const sprints = SPRINTS.filter((x) => x.projectId === boardProject && x.status !== 'closed');
  const active = sprints.find((x) => x.status === 'active');
  // the Sprint filter is set to the project's active sprint when it has one (D4)
  const chosen = boardSprint === 'active' ? (active ? active.id : '') : boardSprint;
  const tasks = TASKS.filter((t) => t.projectId === boardProject && (!chosen || t.sprintId === Number(chosen)));
  const cats = ['todo', 'in_progress', 'done'];
  const picker = `<div class="mb-4 flex flex-wrap items-end gap-3">${field('Project', select('board-project', PROJECTS.filter((p) => TASKS.some((t) => t.projectId === p.id)).map((p) => ({ value: p.id, label: `${p.name} (${p.prefix})` })), boardProject, null), { span: 'desk:w-96 w-full' })}${sprints.length ? `<div class="w-56 phone:w-full">${select('board-sprint', sprints.map((x) => ({ value: x.id, label: `${x.name}${x.status === 'active' ? ' (active)' : ''}` })), chosen, 'Every Task')}</div>` : ''}${active && String(chosen) === String(active.id) ? `<span class="text-sm text-muted-foreground phone:hidden">${active.name}: ${daysLeft(active)} days left · ${ptsOf(tasks.filter((t) => taskStatus(t).category === 'done'))} of ${ptsOf(tasks)} points done</span>` : ''}<div class="w-48 phone:hidden">${select('assignee', USERS.filter((u) => u.active).map((u) => ({ value: u.id, label: u.fullName })), '', 'Everyone')}</div></div>`;
  const desk = `<div class="grid gap-4 phone:hidden" style="grid-template-columns: repeat(${cats.reduce((n, c) => n + statusesIn(c).length, 0)}, minmax(0, 1fr));">
    ${cats.map((c) => statusesIn(c).map((s, i) => `<section class="flex min-w-0 flex-col rounded-card bg-muted/50 ring-1 ring-border/60" data-drop="${s.code}">
      <header class="px-3 pb-2 pt-2.5">${i === 0 ? `<p class="text-2xs font-semibold uppercase tracking-widest text-muted-foreground">${CATEGORY_LABEL[c]}</p>` : '<p class="text-2xs">&nbsp;</p>'}<div class="mt-1 flex items-center gap-2">${pill(s.name, s.color)}<span class="text-xs text-muted-foreground">${tasks.filter((t) => t.status === s.code).length}</span></div></header>
      <div class="flex min-h-24 flex-1 flex-col gap-2 p-2 pt-0">${tasks.filter((t) => t.status === s.code).map((t) => taskCard(t)).join('') || '<p class="rounded-ctl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">Nothing here</p>'}</div>
    </section>`).join('')).join('')}</div>`;
  const all = cats.flatMap(statusesIn);
  const phone = `<div class="desk:hidden"><div class="-mx-3.5 mb-3 flex gap-2 overflow-x-auto px-3.5 scrollbar-none">${all.map((s) => `<button type="button" data-act="phone-column" data-code="${s.code}" class="flex-none whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium ${s.code === phoneColumn ? 'bg-brand text-brand-foreground' : 'bg-muted text-muted-foreground'}">${esc(s.name)} <span class="opacity-80">${tasks.filter((t) => t.status === s.code).length}</span></button>`).join('')}</div>
    <div class="grid gap-2.5">${tasks.filter((t) => t.status === phoneColumn).map((t) => taskCard(t, { draggable: false })).join('') || card(emptyState('list-checks', 'Nothing Here', 'No task of this project has this status.'), { padded: false })}</div></div>`;
  return tasksHeader('Tasks', 'The board: each project\'s tasks by status') + picker + dataState(desk + phone, card(emptyState('list-checks', 'No Tasks Yet', 'Add the first task of this project.', can('tasks.board', 'add') ? button('New Task', { icon: 'plus', variant: 'primary', act: 'task-form' }) : ''), { padded: false }));
}

/* ---- the list ---- */
function taskListView(rows, { act = 'open-task' } = {}) {
  return listView({
    act, idKey: 'id', rows,
    columns: [
      { label: 'Task', w: 'w-[44%]', render: (t) => `<span class="block truncate text-xs font-semibold text-muted-foreground">${esc(t.id)} · ${esc(projectById(t.projectId).name)}</span><b class="block truncate font-medium">${esc(t.title)}</b>` },
      { label: 'Assignee', w: 'w-[20%]', render: (t) => (t.assigneeId ? `<span class="flex items-center gap-2">${avatar(userName(t.assigneeId), 'h-6 w-6 text-2xs')}<span class="truncate">${esc(userName(t.assigneeId))}</span></span>` : '<span class="text-muted-foreground">Unassigned</span>') },
      { label: 'Status', w: 'w-[16%]', render: (t) => { const s = taskStatus(t); return pill(s.name, s.color); } },
      { label: 'Priority', w: 'w-[14%]', render: prioPill },
    ],
    card: (t) => ({ title: `${t.id} ${t.title}`, sub: `${t.assigneeId ? userName(t.assigneeId) : 'Unassigned'}${t.due ? ` · due ${fmt(t.due)}` : ''}`, aside: `${pill(taskStatus(t).name, taskStatus(t).color)}${prioPill(t)}` }),
    empty: emptyState('list-checks', 'No Tasks Match', 'Change the filters.'),
  });
}
function viewTaskList() {
  const o = (slug) => STATIC.find((x) => x.slug === slug).rows.map((r) => ({ value: r.code, label: r.name }));
  const filters = [
    { name: 'project', label: 'Project', options: PROJECTS.map((p) => ({ value: p.id, label: p.name })), placeholder: 'All Projects' },
    { name: 'assignee', label: 'Assignee', options: USERS.filter((u) => u.active).map((u) => ({ value: u.id, label: u.fullName })), placeholder: 'Anyone' },
    { name: 'status', label: 'Status', options: o('task-statuses'), placeholder: 'All Statuses' },
    { name: 'priority', label: 'Priority', options: o('task-priorities'), placeholder: 'All Priorities' },
    { name: 'type', label: 'Type', options: o('task-types'), placeholder: 'All Types' },
  ];
  window.currentFilters = filters;
  return tasksHeader('Tasks', 'Every task, 25 a page, filtered your way') + `<div class="[&_.w-48]:w-40">${toolbar({ search: 'Search tasks by key or title', filters, count: `${TASKS.length} tasks` })}</div>` + taskListView(TASKS);
}
function viewMyTasks() {
  const f = activeFilter('tasks/mine');
  const mine = TASKS.filter((t) => t.assigneeId === me().id && taskStatus(t).category !== 'done' && (f !== 'overdue' || (t.due && daysUntil(t.due) < 0))).sort((a, b) => (a.due || Infinity) - (b.due || Infinity));
  const groups = [['Overdue', (t) => t.due && daysUntil(t.due) < 0], ['Due This Week', (t) => t.due && daysUntil(t.due) >= 0 && daysUntil(t.due) <= 7], ['Later', (t) => !t.due || daysUntil(t.due) > 7]];
  return tasksHeader('My Tasks', `Assigned to ${me().fullName} and not done, soonest first`)
    + dataState(mine.length ? `<div class="grid gap-4">${groups.map(([label, test]) => { const list = mine.filter(test); return list.length ? `<section><h2 class="mb-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">${label} · ${list.length}</h2><div class="grid grid-cols-3 gap-3 phone:grid-cols-1">${list.map((t) => taskCard(t, { draggable: false })).join('')}</div></section>` : ''; }).join('')}</div>` : card(emptyState('circle-check', 'Nothing Assigned to You', 'Tasks assigned to you show here.'), { padded: false }), card(emptyState('circle-check', 'Nothing Assigned to You', 'Tasks assigned to you show here.'), { padded: false }));
}
function projectTasks(p) {
  const rows = TASKS.filter((t) => t.projectId === p.id);
  return `<div class="mb-3 flex flex-wrap items-center gap-2"><p class="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">Keys start with ${esc(p.prefix)}: the next task is ${esc(p.prefix)}-${Math.max(0, ...rows.map((t) => t.n), ...rows.flatMap((t) => (t.subtasks || []).map((s) => Number(s.id.split('-')[1])))) + 1}.</p>${button('Open the Board', { icon: 'kanban', act: 'board-of', data: { id: p.id } })}${can('tasks.board', 'add') ? button('New Task', { icon: 'plus', variant: 'primary', act: 'task-form', data: { project: p.id } }) : ''}</div>` + taskListView(rows);
}

/* ---- the task's dialog ---- */
const MENTION = (body) => esc(body).replace(/@([a-z0-9._-]+)/g, '<span class="rounded bg-brand/10 px-1 font-semibold text-brand">@$1</span>');
function openTask(id) {
  const t = taskById(id) || TASKS.flatMap((x) => (x.subtasks || []).map((s) => ({ ...s, parent: x }))).find((s) => s.id === id);
  if (!t) return;
  if (t.parent) { openTask(t.parent.id); return; }
  const p = projectById(t.projectId);
  const s = taskStatus(t);
  const canEdit = state.role === 'Administrator' || t.assigneeId === me().id || canEditProject(p);
  const subtasks = t.subtasks || [];
  openDialog({
    title: `${t.id} · ${t.title}`,
    size: 'xl',
    body: `<div class="grid grid-cols-3 gap-5 phone:grid-cols-1">
      <div class="col-span-2 min-w-0 phone:col-span-1">
        <div class="mb-3 flex flex-wrap items-center gap-2">${pill(s.name, s.color)}${prioPill(t)}${pill(typeOfTask(t).name, typeOfTask(t).color)}</div>
        <h3 class="text-xl font-semibold">${esc(t.title)}</h3>
        <p class="mt-2 whitespace-pre-line text-sm text-muted-foreground">${esc(t.description || 'No description.')}</p>
        <section class="mt-5"><div class="mb-2 flex items-center justify-between"><h4 class="text-sm font-semibold">Subtasks <span class="font-normal text-muted-foreground">${subtasks.length}</span></h4>${canEdit ? button('Add Subtask', { icon: 'plus', variant: 'ghost', act: 'subtask-form' }) : ''}</div>
          ${subtasks.length ? `<ul class="divide-y divide-border/70 rounded-card border border-border/70">${subtasks.map((x) => { const xs = ref('task-statuses', x.status); return `<li class="flex items-center gap-3 px-3 py-2 text-sm"><span class="flex h-5 w-5 flex-none items-center justify-center rounded-full ${xs.category === 'done' ? 'bg-success text-on-fill' : 'ring-1 ring-input'}">${xs.category === 'done' ? ic('check', 'icon h-3 w-3') : ''}</span><span class="min-w-0 flex-1 truncate ${xs.category === 'done' ? 'text-muted-foreground line-through' : ''}"><b class="mr-1 text-xs font-semibold text-muted-foreground">${esc(x.id)}</b>${esc(x.title)}</span>${pill(xs.name, xs.color)}${avatar(userName(x.assigneeId), 'h-6 w-6 text-2xs')}</li>`; }).join('')}</ul><p class="mt-1.5 text-xs text-muted-foreground">One level deep: a subtask has no subtasks of its own.</p>` : '<p class="rounded-card border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">No subtasks.</p>'}
        </section>
        <section class="mt-5"><div class="mb-2 flex gap-1 border-b border-border/70" role="tablist"><button type="button" role="tab" aria-selected="true" class="-mb-px border-b-2 border-brand px-3 py-2 text-sm font-medium text-brand">Comments ${(t.comments || []).length}</button><button type="button" role="tab" aria-selected="false" data-act="task-activity" data-id="${t.id}" class="px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">Activity</button><button type="button" role="tab" aria-selected="false" data-act="task-time" data-id="${t.id}" class="px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground">Time ${hm(TIME.filter((x) => x.task === t.id).reduce((a, x) => a + x.minutes, 0))}</button></div>
          <ul class="space-y-3" id="task-thread">${(t.comments || []).map((c) => `<li class="flex gap-3">${avatar(userName(c.by), 'h-8 w-8 text-2xs')}<div class="min-w-0 flex-1 rounded-card bg-subtle px-3 py-2"><p class="text-xs"><b>${esc(userName(c.by))}</b> <span class="text-muted-foreground">${fmtTime(c.at)}</span></p><p class="mt-0.5 text-sm">${MENTION(c.body)}</p></div></li>`).join('') || '<li class="text-sm text-muted-foreground">No comments yet.</li>'}</ul>
          <div class="mt-3 flex gap-3">${avatar(me().fullName, 'h-8 w-8 text-2xs')}<div class="min-w-0 flex-1"><textarea rows="2" placeholder="Write a comment. Type @ to mention someone; they get an e-mail." class="${INPUT}"></textarea>
            <div class="mt-2 flex items-center gap-2"><span class="text-xs text-muted-foreground">${ic('at-sign', 'icon mr-0.5 inline h-3.5 w-3.5')}@musa, @kemi ... mention a member</span>${button('Comment', { icon: 'send', variant: 'primary', act: 'demo-save', cls: 'ml-auto', data: { msg: 'Comment added; @mentions e-mailed. (Demo)' } })}</div></div></div>
        </section>
      </div>
      <aside class="min-w-0">${facts([
        ['Project', `<a href="#projects/${p.id}/tasks" data-act="close" class="text-brand hover:underline">${esc(p.name)}</a>`, true],
        ['Status', canEdit ? select('status', STATIC.find((x) => x.slug === 'task-statuses').rows.map((r) => ({ value: r.code, label: r.name })), t.status, null) : s.name, canEdit],
        ['Assignee', t.assigneeId ? userName(t.assigneeId) : 'Unassigned'],
        ['Reporter', userName(t.reporterId)],
        ['Priority', ref('task-priorities', t.priority).name],
        ['Type', typeOfTask(t).name],
        ['Due Date', t.due ? fmt(t.due) : null],
        ['Sprint', t.sprintId ? sprintById(t.sprintId).name : 'Backlog'],
        ['Points', t.points === null || t.points === undefined ? null : String(t.points)],
        ['Parent', null],
      ])}${canEdit ? taskWork(t) : ''}</aside></div>`,
    foot: `${canEdit && can('tasks.board', 'delete') ? button('Delete', { icon: 'trash-2', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'task-delete', data: { id: t.id } }) : ''}${button('Close', { act: 'close' })}${canEdit ? button('Edit', { icon: 'pencil', variant: 'primary', act: 'task-form', data: { id: t.id } }) : ''}`,
  });
}
function openTaskForm(id, projectId) {
  const t = id ? taskById(id) : null;
  window.editingTask = t ? t.id : null; // which task the form saves (demo/86-flows.js)
  const pid = t ? t.projectId : Number(projectId) || boardProject;
  const o = (slug) => STATIC.find((x) => x.slug === slug).rows.filter((r) => r.active).map((r) => ({ value: r.code, label: r.name }));
  openDialog({
    title: t ? `Edit ${t.id}` : 'New Task',
    size: 'lg',
    body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
      ${field('Project *', select('project', PROJECTS.filter((p) => statusOf(p).category === 'active' || p.id === pid).map((p) => ({ value: p.id, label: `${p.name} (${p.prefix})` })), pid), { hint: t ? '' : `The key is given on save: ${projectById(pid).prefix}-${Math.max(...TASKS.filter((x) => x.projectId === pid).map((x) => x.n), 0) + 4}.` })}
      ${field('Type *', select('type', o('task-types'), t ? t.type : 'FEATURE', null))}
      ${field('Title *', input('title', t ? t.title : ''), { span: 'col-span-2 phone:col-span-1' })}
      ${field('Description', textarea('description', t ? t.description || '' : '', 4), { optional: true, span: 'col-span-2 phone:col-span-1' })}
      ${field('Status *', select('status', o('task-statuses'), t ? t.status : 'TODO', null))}
      ${field('Priority *', select('priority', o('task-priorities'), t ? t.priority : 'NORMAL', null))}
      ${field('Assignee', select('assignee', USERS.filter((u) => u.active).map((u) => ({ value: u.id, label: u.fullName })), t ? t.assigneeId || '' : '', 'Unassigned'), { optional: true })}
      ${field('Due Date', input('due', t && t.due ? fmt(t.due) : '', { placeholder: 'dd/mm/yyyy' }), { optional: true })}
      ${field('Sprint', select('sprint', SPRINTS.filter((x) => x.projectId === pid && x.status !== 'closed').map((x) => ({ value: x.id, label: x.name })), t ? t.sprintId || '' : '', 'Backlog'), { optional: true })}
      ${field('Points', input('points', t && t.points !== null && t.points !== undefined ? t.points : '', { type: 'number', attrs: 'min="0" max="100"' }), { optional: true, hint: 'A whole number from 0 to 100.' })}
      ${field('Parent Task', select('parent', TASKS.filter((x) => x.projectId === pid && x.id !== (t && t.id)).map((x) => ({ value: x.id, label: `${x.id} ${x.title}` })), '', 'None (a task, not a subtask)'), { optional: true, span: 'col-span-2 phone:col-span-1', hint: 'A subtask belongs to a task; a subtask cannot have subtasks.' })}
    </form>`,
    foot: saveFoot(t ? 'Save' : 'Add Task', { icon: t ? 'check' : 'plus', act: 'task-save' }),
  });
}
/** Moving a task without dragging: a Move menu (a sheet on a phone). */
function openMove(id) {
  const t = taskById(id);
  openDialog({ title: `Move ${t.id}`, size: 'sm', body: `<p class="mb-3 truncate text-sm text-muted-foreground">${esc(t.title)}</p><div class="grid gap-1">${['todo', 'in_progress', 'done'].map((c) => `<p class="mt-2 px-1 text-2xs font-semibold uppercase tracking-widest text-muted-foreground first:mt-0">${CATEGORY_LABEL[c]}</p>${statusesIn(c).map((s) => `<button type="button" data-act="task-move-to" data-id="${t.id}" data-code="${s.code}" class="flex items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-sm hover:bg-muted phone:h-tap ${s.code === t.status ? 'bg-subtle font-semibold' : ''}">${pill(s.name, s.color)}${s.code === t.status ? `<span class="ml-auto text-xs text-muted-foreground">Now</span>` : ''}</button>`).join('')}`).join('')}</div>` });
}

Object.assign(ACTIONS_EXTRA, {
  'open-task': (el) => openTask(el.dataset.id),
  'task-form': (el) => openTaskForm(el.dataset.id, el.dataset.project),
  'task-move': (el) => openMove(el.dataset.id),
  'task-move-to': (el) => { const t = taskById(el.dataset.id); t.status = el.dataset.code; closeDialog(); render(); toast(`${t.id} moved to ${ref('task-statuses', t.status).name}.`); },
  'task-delete': (el) => confirmDialog({ title: 'Delete Task', text: `Delete ${el.dataset.id}? It leaves the board and the lists; the audit trail keeps it, and its key is not reused.`, yes: 'Delete', icon: 'trash-2', danger: true, onYes: () => { closeDialog(); toast(`${el.dataset.id} deleted. (Demo)`); } }),
  'task-activity': (el) => { const thread = $('#task-thread'); thread.innerHTML = [['Ifeoma Nwachukwu', 'moved it from To Do to In Progress', new Date(2026, 11, 8, 9, 0)], ['Adaeze Okonkwo', 'set the due date to 12/12/2026', new Date(2026, 11, 7, 15, 30)], ['Adaeze Okonkwo', `created ${el.dataset.id}`, new Date(2026, 11, 7, 15, 28)]].map(([w, x, at]) => `<li class="flex gap-3 text-sm">${ic('history', 'icon mt-0.5 flex-none text-muted-foreground')}<span><b class="font-medium">${esc(w)}</b> ${esc(x)}<span class="block text-xs text-muted-foreground">${fmtTime(at)}</span></span></li>`).join(''); },
  'subtask-form': () => openDialog({ title: 'Add Subtask', size: 'sm', body: `<form class="grid gap-4">${field('Title *', input('title', ''))}${field('Assignee', select('assignee', USERS.filter((u) => u.active).map((u) => ({ value: u.id, label: u.fullName })), '', 'Unassigned'), { optional: true })}</form>`, foot: saveFoot('Add Subtask', { icon: 'plus' }) }),
  'task-time': (el) => { const rows = TIME.filter((x) => x.task === el.dataset.id); const byWho = [...new Set(rows.map((x) => x.who))]; $('#task-thread').innerHTML = (rows.length ? byWho.map((w) => `<li class="flex items-center gap-3 text-sm">${avatar(userName(w), 'h-7 w-7 text-2xs')}<span class="min-w-0 flex-1"><b class="font-medium">${esc(userName(w))}</b><span class="block text-xs text-muted-foreground">${rows.filter((x) => x.who === w).map((x) => `${fmt(x.date)} ${hm(x.minutes)}`).join(' · ')}</span></span><b class="font-mono">${hm(rows.filter((x) => x.who === w).reduce((a, x) => a + x.minutes, 0))}</b></li>`).join('') : '<li class="text-sm text-muted-foreground">No time logged on this task.</li>') + `<li>${button('Log Time', { icon: 'plus', act: 'log-time', data: { task: el.dataset.id } })}</li>`; },
  'phone-column': (el) => { phoneColumn = el.dataset.code; render(); },
  'board-of': (el) => { boardProject = Number(el.dataset.id); location.hash = '#tasks/board'; },
});

/* dragging on desktop: a card onto a column moves it */
document.addEventListener('dragstart', (e) => { const c = e.target.closest('[data-drag]'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.drag); c.classList.add('opacity-50'); } });
document.addEventListener('dragover', (e) => { if (e.target.closest('[data-drop]')) e.preventDefault(); });
document.addEventListener('drop', (e) => { const col = e.target.closest('[data-drop]'); if (!col) return; e.preventDefault(); const t = taskById(e.dataTransfer.getData('text/plain')); if (t && t.status !== col.dataset.drop) { t.status = col.dataset.drop; render(); toast(`${t.id} moved to ${ref('task-statuses', t.status).name}.`); } });
document.addEventListener('change', (e) => { const n = e.target.getAttribute && e.target.getAttribute('name'); if (n === 'board-project') { boardProject = Number(e.target.value); boardSprint = 'active'; render(); } if (n === 'board-sprint') { boardSprint = e.target.value; render(); } });
