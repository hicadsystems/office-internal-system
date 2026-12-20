/*
 * time-task-extras (WP10): what time tracking adds to WP8's task dialog, through TASK_EXTRAS (tasks-common.js), as D4 and
 * D5 drew it (docs/design/demo/60-tasks.js: the Time tab; 86-flows.js: Work on This Task):
 *
 *   - a Time tab beside Comments and Activity: "Time 2:30" (the task's total), the people who logged time on it with the
 *     shared avatar, each with their days and total (10 people a page), and Log Time with the task filled in;
 *   - Work on This Task: Start Timer (on the task, its title as the note) or, while the timer runs on this task, Stop Timer
 *     (Log Time opens filled in); and Log Time. Shown to those who may log time (time.mine add); the server checks
 *     membership.
 *
 * Imported by every page that opens a task (tasks.js, project-tasks.js, sprints.js), beside sprints-task-extras.js;
 * registering twice is guarded.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { formatDisplayDate } from '../core/dates.js';
import { h } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { pager } from '../ui/pager.js';
import { toast } from '../ui/toast.js';
import { TASK_EXTRAS } from './tasks-common.js';
import { currentTimer } from '../shell/timer-chip.js';
import { hm, openLogTime, startTimer, stopTimer } from './time-common.js';

const MARK = '__oisTimeExtras';

if (!TASK_EXTRAS[MARK]) {
  TASK_EXTRAS[MARK] = true;

  TASK_EXTRAS.tabs.push({
    key: 'time',
    // "Time" at once, then the task's total once it is read
    label: (t) => {
      const label = h('span', { dataset: { timeTabLabel: '' }, text: 'Time' });
      if (can('time.mine', 'view') || can('tasks.list', 'view') || can('tasks.board', 'view')) {
        api.get(`/api/time/task/${t.id}`).then((r) => { label.textContent = `Time ${hm(r.summary.minutes)}`; }).catch(() => {});
      }
      return label;
    },
    render: (t, holder, { reload }) => {
      const list = h('ul', { className: 'space-y-3', dataset: { taskTime: '' } });
      const pg = pager({ onPage: (n) => load(n) });
      holder.replaceChildren(list, pg);

      async function load(page) {
        let res;
        try {
          res = await api.get(`/api/time/task/${t.id}?page=${page}`);
        } catch (err) {
          list.replaceChildren(h('li', { className: 'text-sm text-error', text: err.message || 'Could not load the time.' }));
          return;
        }
        const rows = res.data.map((r) => h('li', { className: 'flex items-center gap-3 text-sm', dataset: { timePerson: r.person.id } }, [
          avatar({ person: r.person, size: 'xs', className: 'h-7 w-7 text-2xs' }),
          h('span', { className: 'min-w-0 flex-1' }, [
            h('b', { className: 'font-medium', text: r.person.fullName }),
            h('span', { className: 'block text-xs text-muted-foreground', text: r.entries.map((e) => `${formatDisplayDate(e.date)} ${hm(e.minutes)}`).join(' · ') }),
          ]),
          h('b', { className: 'font-mono', text: hm(r.minutes) }),
        ]));
        const canLog = can('time.mine', 'add') && res.summary.canLog;
        list.replaceChildren(
          ...(rows.length ? rows : [h('li', { className: 'text-sm text-muted-foreground', text: 'No time logged on this task.' })]),
          res.data.length && res.meta.totalPages <= 1 ? h('li', { className: 'flex items-center gap-3 border-t border-border/70 pt-2 text-sm font-semibold' }, [
            h('span', { className: 'flex-1', text: 'Total' }), h('b', { className: 'font-mono', text: hm(res.summary.minutes) }),
          ]) : null,
          canLog ? h('li', {}, button({ label: 'Log Time', icon: 'plus', onClick: () => openLogTime({ projectId: t.project.id, taskId: t.id, onSaved: () => reload() }) })) : null,
        );
        pg.update(res.meta);
        pg.classList.toggle('hidden', res.meta.totalPages <= 1);
      }
      load(1);
    },
  });

  TASK_EXTRAS.work.push((t, { close, reload }) => {
    if (!can('time.mine', 'add')) return null;
    const box = h('div', { className: 'grid gap-2' });
    const logBtn = button({ label: 'Log Time', icon: 'plus', attrs: { 'data-log-time': '' }, onClick: () => openLogTime({ projectId: t.project.id, taskId: t.id, onSaved: () => reload() }) });
    // Start Timer, or Stop Timer while the timer runs on this task; redrawn when the timer starts or stops (it is read
    // once the shell is drawn, so it may arrive after the dialog opens)
    const draw = () => {
      const running = currentTimer();
      const onThis = running && running.task && Number(running.task.id) === Number(t.id);
      const timerBtn = onThis
        ? button({ label: 'Stop Timer', icon: 'square', variant: 'danger', attrs: { 'data-stop-timer': '' }, onClick: () => { close(); stopTimer(); } })
        : button({
          label: 'Start Timer',
          icon: 'play',
          attrs: { 'data-start-timer': '' },
          onClick: async () => {
            const started = await startTimer({ projectId: t.project.id, taskId: t.id, note: t.title });
            if (!started) return;
            close();
            toast(`Timer started on ${t.key}. It shows in the top bar and on My Time.`);
          },
        });
      box.replaceChildren(timerBtn, logBtn);
    };
    const onTimer = () => {
      if (!box.isConnected) { document.removeEventListener('ois:timer', onTimer); return; }
      draw();
    };
    document.addEventListener('ois:timer', onTimer);
    draw();
    return box;
  });
}

export { TASK_EXTRAS };
