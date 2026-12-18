/*
 * sprints-task-extras (WP9): what sprints add to WP8's task screens, through TASK_EXTRAS (tasks-common.js), as D4 and
 * D5 drew it (docs/design/demo/60-tasks.js and 86-flows.js):
 *
 *   - the task's dialog: Sprint ("Backlog" when in none; a subtask goes with its parent and shows none) and Points at the
 *     side, and Move to Sprint under Work on This Task (when the project has a planned or active sprint, and the person
 *     may move tasks: sprints.backlog edit; the server checks membership);
 *   - New Task and Edit: Sprint (the project's planned and active sprints, "Backlog" when none is chosen) and Points (a
 *     whole number from 0 to 100, optional). A subtask's form has Points only; choosing a Parent Task sends no sprint;
 *   - a card shows its points first among its pills.
 *
 * Imported by every page that opens a task (tasks.js, project-tasks.js, sprints.js) so the extras are there whichever
 * page opens it first; registering twice is guarded.
 */
import { can } from '../core/access.js';
import { h } from '../ui/html.js';
import { button } from '../ui/button.js';
import { field, textInput, selectInput } from '../ui/field.js';
import { TASK_EXTRAS } from './tasks-common.js';
import { pointsPill, sprintChoices, openMoveToSprint } from './sprints-common.js';

const MARK = '__oisSprintExtras';

if (!TASK_EXTRAS[MARK]) {
  TASK_EXTRAS[MARK] = true;

  TASK_EXTRAS.cardPills.push((t) => pointsPill(t.points));

  TASK_EXTRAS.facts.push((t) => [
    ...(t.parent ? [] : [['Sprint', t.sprint ? t.sprint.name : 'Backlog']]),
    ['Points', t.points === null || t.points === undefined ? null : String(t.points)],
  ]);

  TASK_EXTRAS.formFields.push({
    fields: (t, projectId) => {
      const points = field({
        label: 'Points',
        optional: true,
        hint: 'A whole number from 0 to 100.',
        control: textInput({ name: 'points', type: 'number', min: '0', max: '100', step: '1', inputmode: 'numeric', value: t && t.points !== null && t.points !== undefined ? String(t.points) : '' }),
      });
      if (t && t.parent) return [points];
      // the Sprint field: the project's planned and active sprints, read when the form opens and when its project changes
      const holder = h('div', { className: 'min-w-0', dataset: { sprintField: '' } });
      let current = t && t.sprint ? t.sprint.id : '';
      const draw = (list, hint = '') => {
        const options = list.map((s) => ({ value: s.id, label: `${s.name}${s.status === 'active' ? ' (active)' : ''}` }));
        // a task left in a closed sprint keeps showing it, so saving the form does not move the task
        if (t && t.sprint && !options.some((o) => String(o.value) === String(t.sprint.id))) options.push({ value: t.sprint.id, label: `${t.sprint.name} (closed)` });
        holder.replaceChildren(field({ label: 'Sprint', optional: true, hint, control: selectInput({ name: 'sprintId', options, value: current, placeholder: 'Backlog' }) }));
      };
      const load = async (pid) => {
        try { draw(await sprintChoices(pid)); } catch (_) { draw([], 'The sprints could not be loaded: the task stays where it is.'); }
      };
      draw([]);
      load(projectId);
      // New Task: a new project brings its own sprints
      queueMicrotask(() => {
        const form = holder.closest('form');
        if (!form || t) return;
        form.addEventListener('change', (e) => {
          if (e.target && e.target.getAttribute && e.target.getAttribute('name') === 'projectId' && e.target.value) { current = ''; load(e.target.value); }
        });
      });
      return [holder, points];
    },
    values: (form) => {
      const get = (n) => { const x = form.querySelector(`[name="${n}"]`); return x ? x.value : undefined; };
      const out = { points: get('points') ?? '' };
      const sprint = get('sprintId');
      // a subtask goes with its parent: choosing a Parent Task sends no sprint
      if (sprint !== undefined) out.sprintId = get('parentId') ? '' : sprint;
      return out;
    },
  });

  TASK_EXTRAS.work.push((t, { reload }) => {
    if (t.parent || !can('sprints.backlog', 'edit')) return null;
    let choices = null;
    const b = button({
      label: 'Move to Sprint',
      icon: 'iteration-ccw',
      className: 'hidden',
      attrs: { 'data-move-to-sprint': '' },
      onClick: () => openMoveToSprint(t, { choices, onMoved: () => reload() }),
    });
    // shown only when the project has a planned or active sprint (D5)
    sprintChoices(t.project.id).then((list) => {
      choices = list;
      if (list.length) { b.classList.remove('hidden'); return; }
      // no sprint to move to: when no other package's button shows here, the heading goes too
      const box = b.parentElement;
      if (box && ![...box.querySelectorAll('button')].some((x) => !x.classList.contains('hidden'))) box.classList.add('hidden');
    }).catch(() => {});
    return b;
  });
}

export { TASK_EXTRAS };
