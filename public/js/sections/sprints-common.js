/*
 * sprints-common (WP9): what the backlog page, the board and the task's dialog share, drawn to the demo
 * (docs/design/demo/70-sprints.js: pointsPill, burndown, openSprint, openSprintForm, openComplete, openMoveToSprint).
 *
 *   pointsPill(points)                         a task's points (none when it has none)
 *   sprintChoices(projectId)                   GET /api/sprints/choices: the project's planned and active sprints
 *   openSprint(id, { onChanged, planned })     the sprint's dialog: goal, dates (days left), Committed, Done, Carried
 *                                              Over, the burndown, the carried-over tasks; Print and Edit
 *   openSprintForm({ sprint, project, onSaved })   New Sprint and Edit (Delete on a planned sprint)
 *   startSprint(sprint, { active, onDone })    Start: refused while another sprint of the project is active
 *   openComplete(sprint, { planned, onDone })  Complete: where the unfinished tasks go (a planned sprint or the backlog)
 *   openMoveToSprint(task, { onMoved })        Move to Sprint: the project's planned and active sprints and the backlog
 *   printSprint(sprint)                        the sprint report in the app's preview
 *
 * Who may do what is the server's (`me` on the backlog and the sprint): leads and administrators plan, start and
 * complete; members move tasks. A person is the shared avatar; a project its logo.
 */
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate, parseDisplayDate, wireDateField } from '../core/dates.js';
import { h, cx } from '../ui/html.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { field, textInput, selectInput, setFieldErrors, setFieldError, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';

const TEXTAREA = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-4 focus:ring-ring/15';
const SVG = 'http://www.w3.org/2000/svg';

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/** A task's points as the demo draws them: a small round pill (none when the task has none). */
export function pointsPill(points) {
  if (points === null || points === undefined) return null;
  return h('span', {
    className: 'inline-flex h-5 min-w-5 flex-none items-center justify-center rounded-full bg-brand/10 px-1.5 text-2xs font-bold text-brand',
    title: `${points} ${points === 1 ? 'point' : 'points'}`,
    dataset: { points: String(points) },
    text: String(points),
  });
}

export const statusTone = (s) => (s.status === 'active' ? 'success' : s.status === 'planned' ? 'info' : 'muted');
export const statusLabel = (s) => ({ active: 'Active', planned: 'Planned', closed: 'Closed' }[s.status] || s.status);

/** The project's planned and active sprints (the active first). */
export async function sprintChoices(projectId) {
  if (!projectId) return [];
  return (await api.get(`/api/sprints/choices?projectId=${encodeURIComponent(projectId)}`)).data;
}

export function printSprint(s) {
  openPdfPreview({ url: `/api/sprints/${s.id}/print`, title: `Sprint Report: ${s.name}`, filename: `OIS_sprint_report_${String(s.name).replace(/[^A-Za-z0-9]+/g, '_')}.pdf` });
}

// ---------------------------------------------------------------------------------------------------- the burndown

const svgEl = (tag, attrs = {}) => {
  const n = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => { if (k === 'text') n.textContent = v; else n.setAttribute(k, String(v)); });
  return n;
};

/** The burndown (D4): points left each day against the ideal line, an SVG drawn with token colours. */
export function burndownChart(burn) {
  const labels = burn.labels || [];
  const left = burn.left || [];
  const n = Math.max(1, labels.length - 1);
  const max = Math.max(1, burn.max || 0);
  const W = 560; const H = 220; const L = 34; const B = 26; const R = 10; const T = 10;
  const x = (i) => L + (i / n) * (W - L - R);
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'w-full overflow-visible', role: 'img', 'aria-label': `Burndown: ${left.length ? left[left.length - 1] : max} of ${max} points left` });
  [0, Math.round(max / 2), max].forEach((v) => {
    svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'stroke-border', 'stroke-width': 1 }));
    svg.appendChild(svgEl('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'fill-muted-foreground', 'font-size': 11, text: String(v) }));
  });
  labels.forEach((l, i) => {
    if (i % 2 === 0 || i === labels.length - 1) svg.appendChild(svgEl('text', { x: x(i), y: H - 8, 'text-anchor': 'middle', class: 'fill-muted-foreground', 'font-size': 10, text: l }));
  });
  svg.appendChild(svgEl('path', { d: `M${x(0)},${y(max)} L${x(n)},${y(0)}`, fill: 'none', class: 'stroke-muted-foreground', 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }));
  if (left.length) {
    svg.appendChild(svgEl('path', { d: left.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), fill: 'none', class: 'stroke-brand', 'stroke-width': 2.5, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    left.forEach((v, i) => svg.appendChild(svgEl('circle', { cx: x(i), cy: y(v), r: 3, class: 'fill-brand' })));
  }
  const legend = h('p', { className: 'mt-1 flex flex-wrap gap-4 text-xs text-muted-foreground' }, [
    h('span', { className: 'flex items-center gap-1.5' }, [h('span', { className: 'inline-block h-0.5 w-5 bg-brand' }), 'Points left (a snapshot a day)']),
    h('span', { className: 'flex items-center gap-1.5' }, [h('span', { className: 'inline-block w-5 border-t-2 border-dashed border-muted-foreground' }), 'Ideal']),
  ]);
  return h('div', { dataset: { burndown: '' } }, [svg, legend]);
}

// ---------------------------------------------------------------------------------------------------- the sprint's dialog

function stat(label, value, sub, tone = '') {
  return h('div', { className: 'rounded-card bg-subtle p-3' }, [
    h('p', { className: 'text-2xs font-semibold uppercase tracking-wider text-muted-foreground', text: label }),
    h('p', { className: cx('mt-1 text-2xl font-bold', tone), text: value }),
    h('p', { className: 'text-xs text-muted-foreground', text: sub }),
  ]);
}

/** The sprint's dialog. onChanged() after an edit, a start or a completion made from it. */
export async function openSprint(id, { onChanged = () => {}, onEdit = null } = {}) {
  let s;
  try {
    s = (await api.get(`/api/sprints/${id}`)).data;
  } catch (err) {
    toast(err.message || 'Could not open the sprint.', 'error');
    return null;
  }
  const body = [];
  if (s.status === 'planned') {
    body.push(facts([
      ['Goal', s.goal],
      ['Dates', `${formatDisplayDate(s.startDate)} to ${formatDisplayDate(s.endDate)}`],
      ['Tasks', String(s.tasks)],
      ['Points', String(s.points)],
    ]));
    body.push(h('p', { className: 'mt-3 text-sm text-muted-foreground', text: 'Not started: its numbers and burndown begin at Start.' }));
  } else {
    const committed = s.committed || { tasks: 0, points: 0 };
    const carried = s.carried || [];
    body.push(h('p', { className: 'mb-3 text-sm' }, [h('b', { text: 'Goal: ' }), s.goal || 'N/A']));
    body.push(h('div', { className: 'grid grid-cols-4 gap-3 phone:grid-cols-2', dataset: { sprintStats: '' } }, [
      stat('Dates', `${dm(s.startDate)} to ${dm(s.endDate)}`, s.status === 'active' ? `${plural(s.daysLeft || 0, 'day')} left` : `Closed ${formatDisplayDate(s.closedDay)}`),
      stat('Committed', `${committed.points} pts`, `${plural(committed.tasks, 'task')} at Start`),
      stat('Done', `${s.donePoints} pts`, plural(s.doneTasks, 'task'), 'text-success'),
      stat('Carried Over', `${s.carriedPoints || 0} pts`, plural(carried.length, 'task'), carried.length ? 'text-warning' : ''),
    ]));
    body.push(h('h3', { className: 'mb-2 mt-4 text-sm font-semibold', text: 'Burndown' }));
    body.push(burndownChart(s.burn || {}));
    if (carried.length) {
      body.push(h('h3', { className: 'mb-2 mt-4 text-sm font-semibold', text: 'Carried Over' }));
      body.push(h('ul', { className: 'divide-y divide-border/70 rounded-card border border-border/70', dataset: { carried: '' } }, carried.map((c) => h('li', { className: 'flex items-center gap-3 px-3 py-2 text-sm' }, [
        h('span', { className: 'min-w-0 flex-1 truncate' }, [h('b', { className: 'text-xs text-muted-foreground', text: c.key }), ` ${c.title}`]),
        h('span', { className: 'whitespace-nowrap text-xs text-muted-foreground', text: `to ${c.to ? c.to.name : 'Backlog'}` }),
        pointsPill(c.points),
      ]))));
    }
    if (s.status === 'closed') body.push(h('p', { className: 'mt-3 text-xs text-muted-foreground', text: 'A closed sprint reads its own snapshots and carryovers: later changes to its tasks never rewrite this report.' }));
  }
  const dlg = openDialog({ title: s.name, size: 'lg', body });
  dlg.setFooter([
    button({ label: 'Close', variant: 'outline', onClick: () => dlg.close() }),
    s.status !== 'planned' ? button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: () => printSprint(s) }) : null,
    s.me.canPlan && s.status !== 'closed'
      ? button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => { dlg.close(); (onEdit || ((x) => openSprintForm({ sprint: x, project: x.project, onSaved: onChanged })))(s); } })
      : null,
  ].filter(Boolean));
  return dlg;
}

// ---------------------------------------------------------------------------------------------------- New Sprint and Edit

/** New Sprint (`project`) and Edit (`sprint`). onSaved(sprint | null) after a save (null once deleted). */
export function openSprintForm({ sprint = null, project, onSaved = () => {} } = {}) {
  const s = sprint;
  const start = wireDateField(textInput({ name: 'startDate', value: s ? formatDisplayDate(s.startDate) : '', placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const end = wireDateField(textInput({ name: 'endDate', value: s ? formatDisplayDate(s.endDate) : '', placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
    field({ label: 'Name *', control: textInput({ name: 'name', value: s ? s.name : '', maxlength: '100' }) }),
    field({ label: 'Project', control: h('div', { className: 'truncate rounded-ctl border border-border bg-subtle px-3 py-2 text-sm', text: project.name }) }),
    field({ label: 'Start Date *', control: start }),
    field({ label: 'End Date *', control: end, hint: 'On or after the start date.' }),
    field({ label: 'Goal', optional: true, className: 'col-span-2 phone:col-span-1', control: h('textarea', { name: 'goal', rows: '2', maxlength: '500', className: TEXTAREA }, s ? s.goal || '' : '') }),
  ]);
  const dlg = openDialog({ title: s ? `Edit ${s.name}` : 'New Sprint', body: form, initialFocus: 'input[name="name"]' });
  const save = button({ label: s ? 'Save' : 'Add Sprint', icon: s ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([
    s && s.status === 'planned' ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => remove() }) : null,
    button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }),
    save,
  ].filter(Boolean));
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  const val = (n) => { const x = form.querySelector(`[name="${n}"]`); return x ? x.value : ''; };

  async function submit() {
    clearFieldErrors(form);
    const startDate = parseDisplayDate(val('startDate'));
    const endDate = parseDisplayDate(val('endDate'));
    if (startDate === null) { setFieldError(form, 'startDate', 'Enter a real date (dd/mm/yyyy).'); return; }
    if (endDate === null) { setFieldError(form, 'endDate', 'Enter a real date (dd/mm/yyyy).'); return; }
    const body = { projectId: project.id, name: val('name'), goal: val('goal'), startDate, endDate };
    save.disabled = true;
    try {
      const next = (s ? await api.put(`/api/sprints/${s.id}`, body) : await api.post('/api/sprints', body)).data;
      dlg.close('saved');
      toast(s ? `${next.name} saved.` : `${next.name} added.`);
      onSaved(next);
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not save the sprint.', 'error');
    }
  }
  async function remove() {
    const ok = await confirmDialog({
      title: 'Delete Sprint',
      message: `Delete ${s.name}? Its tasks go back to the backlog. Only a planned sprint can be deleted.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/sprints/${s.id}`);
      dlg.close('deleted');
      toast(`${s.name} deleted; its tasks are in the backlog.`);
      onSaved(null);
    } catch (err) {
      toast(err.message || 'Could not delete the sprint.', 'error');
    }
  }
  return dlg;
}

// ---------------------------------------------------------------------------------------------------- Start and Complete

/** Start (D4): refused while another sprint of the project is active; otherwise confirms what it records. */
export async function startSprint(s, { active = null, onDone = () => {} } = {}) {
  if (active && Number(active.id) !== Number(s.id)) {
    await confirmDialog({
      title: 'A Sprint Is Already Active',
      message: `${active.name} is still active. A project has one active sprint at a time: complete it first.`,
      confirmLabel: 'OK',
      icon: 'circle-alert',
    });
    return;
  }
  const ok = await confirmDialog({
    title: `Start ${s.name}`,
    message: `${formatDisplayDate(s.startDate)} to ${formatDisplayDate(s.endDate)}. Its ${plural(s.tasks, 'task')} and ${plural(s.points, 'point')} are recorded now as what was committed.`,
    confirmLabel: 'Start',
    icon: 'play',
  });
  if (!ok) return;
  try {
    const next = (await api.post(`/api/sprints/${s.id}/start`, {})).data;
    toast(`${next.name} started.`);
    onDone(next);
  } catch (err) {
    toast(err.message || 'Could not start the sprint.', 'error');
    onDone(null);
  }
}

/** Complete (D4): says how many tasks are unfinished and where they go (a planned sprint of the project or the backlog). */
export async function openComplete(s, { planned = [], onDone = () => {} } = {}) {
  let open = [];
  try {
    const res = await api.get(`/api/sprints/tasks?sprintId=${s.id}&pageSize=100`);
    open = res.data.filter((t) => t.status.category !== 'done');
  } catch (err) {
    toast(err.message || 'Could not open Complete.', 'error');
    return null;
  }
  const left = open.reduce((a, t) => a + (t.points || 0), 0);
  const box = (label, value, tone = '') => h('div', { className: 'rounded-card bg-subtle p-3' }, [
    h('p', { className: 'text-2xs font-semibold uppercase tracking-wider text-muted-foreground', text: label }),
    h('p', { className: cx('mt-1 text-lg font-bold', tone), text: value }),
  ]);
  const dest = selectInput({
    name: 'to',
    options: [...planned.map((x) => ({ value: x.id, label: `${x.name} (planned, starts ${formatDisplayDate(x.startDate)})` })), { value: 'backlog', label: 'The backlog' }],
    value: planned[0] ? planned[0].id : 'backlog',
    placeholder: null,
  });
  const form = h('form', { novalidate: true }, [
    h('div', { className: 'grid grid-cols-3 gap-3 text-center' }, [
      box('Done', plural(s.doneTasks, 'task'), 'text-success'),
      box('Not Done', plural(open.length, 'task'), 'text-warning'),
      box('Points Left', String(left)),
    ]),
    h('div', { className: 'mt-4' }, field({ label: 'Move the unfinished tasks to *', control: dest })),
    open.length
      ? h('ul', { className: 'mt-3 divide-y divide-border/70 rounded-card border border-border/70', dataset: { unfinished: '' } }, open.map((t) => h('li', { className: 'flex items-center gap-3 px-3 py-2 text-sm' }, [
        h('span', { className: 'min-w-0 flex-1 truncate' }, [h('b', { className: 'text-xs text-muted-foreground', text: t.key }), ` ${t.title}`]),
        pointsPill(t.points),
      ])))
      : null,
    h('p', { className: 'mt-3 text-xs text-muted-foreground', text: 'Completing writes the final snapshot and closes the sprint. It cannot be reopened.' }),
  ]);
  const dlg = openDialog({ title: `Complete ${s.name}`, body: form });
  const save = button({ label: 'Complete Sprint', icon: 'flag', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  async function submit() {
    clearFieldErrors(form);
    save.disabled = true;
    const to = form.querySelector('[name="to"]').value;
    try {
      const next = (await api.post(`/api/sprints/${s.id}/complete`, { to })).data;
      dlg.close('done');
      const where = to === 'backlog' ? 'the backlog' : (planned.find((x) => String(x.id) === String(to)) || {}).name || 'the next sprint';
      toast(open.length ? `${next.name} completed; ${plural(open.length, 'task')} moved to ${where}.` : `${next.name} completed.`);
      onDone(next);
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not complete the sprint.', 'error');
    }
  }
  return dlg;
}

// ---------------------------------------------------------------------------------------------------- Move to Sprint

/** Moves a task to a sprint (null: the backlog). Resolves the answer, or null when refused (the toast says why). */
export async function moveToSprint(task, sprint) {
  try {
    const r = (await api.post(`/api/sprints/tasks/${task.id}/move`, { sprintId: sprint ? sprint.id : '' })).data;
    toast(`${task.key} moved to ${r.sprint ? r.sprint.name : 'the backlog'}.`);
    return r;
  } catch (err) {
    toast(err.message || 'Could not move the task.', 'error');
    return null;
  }
}

/** Move to Sprint (D4): the project's planned and active sprints and the backlog, the current one marked "Now". */
export async function openMoveToSprint(task, { onMoved = () => {}, choices = null } = {}) {
  let list = choices;
  try {
    if (!list) list = await sprintChoices(task.project.id);
  } catch (err) {
    toast(err.message || 'Could not load the sprints.', 'error');
    return null;
  }
  const now = task.sprint ? Number(task.sprint.id) : 0;
  const options = [
    ...list.map((s) => ({ id: Number(s.id), sprint: s, label: `${s.name} (${s.status === 'active' ? 'active' : `planned, ${formatDisplayDate(s.startDate)}`})` })),
    { id: 0, sprint: null, label: 'The backlog' },
  ];
  const dlg = openDialog({
    title: `Move ${task.key} to`,
    size: 'sm',
    body: [
      h('p', { className: 'mb-3 truncate text-sm text-muted-foreground', text: task.title }),
      h('div', { className: 'grid gap-1', dataset: { moveSprint: '' } }, options.map((o) => h('button', {
        type: 'button',
        className: cx('flex items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-sm hover:bg-muted phone:h-tap', o.id === now && 'bg-subtle font-semibold'),
        dataset: { sprint: String(o.id) },
        onClick: async () => {
          if (o.id === now) { dlg.close(); return; }
          const r = await moveToSprint(task, o.sprint);
          if (r) { dlg.close('moved'); onMoved(r); }
        },
      }, [icon(o.id ? 'iteration-ccw' : 'inbox'), h('span', { className: 'min-w-0 truncate', text: o.label }), o.id === now ? h('span', { className: 'ml-auto text-xs text-muted-foreground', text: 'Now' }) : null]))),
    ],
  });
  return dlg;
}

