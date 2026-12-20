/*
 * project-tasks (WP8): a project's Tasks tab, drawn to the demo (docs/design/demo/60-tasks.js, projectTasks): the key
 * the next task takes, Open the Board (on this project), New Task (for a member, a lead or an administrator), and the
 * project's tasks as the task list, 10 a page; a row opens the task's dialog.
 *
 *   projectTasksTab({ project })   the tab's nodes (project-record.js draws it with the tasks.list view privilege)
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { h } from '../ui/html.js';
import { button } from '../ui/button.js';
import { loadMeta, openTask, openTaskForm, mayEdit } from './tasks-common.js';
import './sprints-task-extras.js'; // WP9: Sprint and Points in the task's dialog and form
import './time-task-extras.js'; // WP10: the Time tab, Start Timer and Log Time
import { taskListView } from './tasks.js';

export function projectTasksTab({ project: p }) {
  let meta = null;
  const note = h('p', { className: 'min-w-0 flex-1 basis-56 text-sm text-muted-foreground', text: p.taskPrefix ? `Keys start with ${p.taskPrefix}.` : 'This project has no task key prefix, so it takes no tasks.' });
  const actions = h('div', { className: 'flex flex-wrap items-center gap-2' }, [
    can('tasks.board', 'view') ? button({ label: 'Open the Board', icon: 'kanban', href: `#tasks/board?project=${p.id}` }) : null,
  ]);
  const head = h('div', { className: 'mb-3 flex flex-wrap items-center gap-2' }, [note, actions]);

  const lv = taskListView({
    load: ({ page }) => api.get(`/api/tasks?projectId=${p.id}&page=${page}`),
    onPick: (t) => openTask(t.id, { meta, onChanged: () => refresh() }),
    empty: { icon: 'list-checks', title: 'No Tasks Yet', text: 'The project\'s tasks show here once one is added.' },
  });

  async function refresh(reloadList = true) {
    try {
      meta = await loadMeta();
      const mine = (meta.projects || []).find((x) => Number(x.id) === Number(p.id));
      if (mine) note.textContent = `Keys start with ${mine.taskPrefix}: the next task is ${mine.nextKey}.`;
      const addBtn = actions.querySelector('[data-new-task]');
      if (!addBtn && mine && mine.open && mayEdit(meta, p.id) && (can('tasks.board', 'add') || can('tasks.list', 'add'))) {
        const b = button({ label: 'New Task', icon: 'plus', variant: 'primary', onClick: () => openTaskForm({ projectId: p.id, meta, onSaved: (t) => { refresh(); openTask(t.id, { meta, onChanged: () => refresh() }); } }) });
        b.dataset.newTask = '';
        actions.appendChild(b);
      }
    } catch (_) { /* the note keeps its first words */ }
    if (reloadList) lv.reload();
  }
  refresh(false);
  return [head, lv.el];
}
