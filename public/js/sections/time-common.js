/*
 * time-common (WP10): what My Time, Team Time and the task's dialog share, drawn to the demo
 * (docs/design/demo/80-time.js: openLogTime, the timer; 86-flows.js: time-save, task-timer-start, timer-stop).
 *
 *   hm(minutes)                         whole minutes as h:mm (time shows this way everywhere, D4)
 *   loadTimeMeta()                      GET /api/time/meta: the projects the person may log on, the edit window, today
 *   openLogTime({ entry, date, projectId, taskId, minutes, note, onSaved })
 *                                       Log Time, or Edit Time for an entry (with Delete). An entry on an invoice does
 *                                       not open: it says why. An entry the person may not change opens read only.
 *   openEntry(entry, { onSaved })       a row or card: Edit Time when the person may change it, else the read-only view
 *   openStartTimer({ projectId, taskId, note, onStarted })   Start Timer from a dialog (the task's dialog)
 *   startTimer({ projectId, taskId, note })   Start: the server keeps only when it started
 *   stopTimer({ onSaved })              Stop: the timer goes and Log Time opens filled in (date, minutes rounded up,
 *                                       project, task, note) for the person to check and save
 *   printTimesheet(url, title)          the timesheet in the app's preview
 *
 * A person is always the shared avatar (their photo, else initials); a project its logo through the same component.
 */
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate, parseDisplayDate, wireDateField } from '../core/dates.js';
import { h } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { LABEL } from '../ui/classes.js';
import { field, textInput, selectInput, toggleInput, setFieldErrors, setFieldError, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { setTimer } from '../shell/timer-chip.js';

const LOCKED = 'This entry is on an invoice: it can no longer change.';

export const hm = (minutes) => {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

export const loadTimeMeta = async () => (await api.get('/api/time/meta')).data;

/** A project's tasks as dropdown options ("FLT-3 Fuel report"). */
async function taskOptions(projectId) {
  if (!projectId) return [];
  try {
    return (await api.get(`/api/time/tasks?projectId=${encodeURIComponent(projectId)}`)).data.map((t) => ({ value: t.id, label: `${t.key} ${t.title}` }));
  } catch (_) {
    return [];
  }
}

/** A project shown with its logo (or its own avatar) and name. */
export function projectLine(project, className = '') {
  if (!project) return null;
  return h('span', { className: `flex min-w-0 items-center gap-2 ${className}` }, [
    avatar({ project, size: 'xs', className: 'h-6 w-6 flex-none text-2xs' }),
    h('span', { className: 'min-w-0 truncate', text: project.name }),
  ]);
}

/** A person shown with their photo (or initials) and name. */
export function personLine(person, className = '') {
  if (!person) return null;
  return h('span', { className: `flex min-w-0 items-center gap-2 ${className}` }, [
    avatar({ person, size: 'xs', className: 'h-6 w-6 flex-none text-2xs' }),
    h('span', { className: 'min-w-0 truncate', text: person.fullName }),
  ]);
}

/** A row or card was opened: Edit Time when the person may change the entry, else the read-only view. */
export function openEntry(entry, { onSaved = () => {} } = {}) {
  if (entry.invoiced) { toast(LOCKED, 'info'); return null; }
  if (entry.canEdit) return openLogTime({ entry, onSaved });
  return openEntryView(entry);
}

/** An entry the person may read but not change: its details and why. */
function openEntryView(e) {
  const dlg = openDialog({
    title: 'Time Entry',
    size: 'md',
    body: h('div', {}, [
      facts([
        ['Date', formatDisplayDate(e.date)],
        ['Person', personLine(e.person)],
        ['Project', projectLine(e.project)],
        ['Task', e.task ? `${e.task.key} ${e.task.title}` : null],
        ['Time', hm(e.minutes)],
        ['Billable', e.billable ? 'Yes' : 'No'],
        ['Note', e.note],
      ]),
      h('p', { className: 'mt-3 flex items-start gap-2 text-sm text-muted-foreground' }, [
        icon('lock', 'icon mt-0.5 flex-none'),
        h('span', { text: 'Only its author changes this entry, within the edit window; administrators change any entry.' }),
      ]),
    ]),
  });
  dlg.setFooter([button({ label: 'Close', variant: 'outline', onClick: () => dlg.close() })]);
  return dlg;
}

/**
 * Log Time (or Edit Time for `entry`): date, project, task, hours and minutes, billable, note. The fields are as the
 * demo draws them; the server checks every rule again (no future dates, the edit window, 24 hours a day, membership).
 */
export async function openLogTime({ entry = null, date = '', projectId = null, taskId = null, minutes = 0, note = '', onSaved = () => {} } = {}) {
  const x = entry;
  if (x && x.invoiced) { toast(LOCKED, 'info'); return null; }
  let meta;
  try {
    meta = await loadTimeMeta();
  } catch (err) {
    toast(err.message || 'Could not open Log Time.', 'error');
    return null;
  }
  const choices = meta.projects.map((p) => ({ value: p.id, label: p.name }));
  // an entry keeps showing its project, even one the person has since left
  if (x && !choices.some((c) => Number(c.value) === Number(x.project.id))) choices.push({ value: x.project.id, label: x.project.name });
  if (!choices.length) {
    toast('You are on no project, so you cannot log time. A project\'s lead adds you as a member.', 'warning');
    return null;
  }
  let pid = x ? x.project.id : (choices.find((c) => Number(c.value) === Number(projectId)) || choices[0]).value;
  const m = x ? x.minutes : Math.max(0, Number(minutes) || 0);
  const dateValue = x ? x.date : date || meta.today;
  const window = `No future dates. After ${meta.editDays} days only an administrator changes an entry.`;

  const taskHolder = h('div', { className: 'col-span-2 min-w-0 phone:col-span-1', dataset: { taskField: '' } });
  async function drawTasks(keep) {
    const options = await taskOptions(pid);
    const value = keep || '';
    if (value && !options.some((o) => String(o.value) === String(value)) && x && x.task) options.push({ value: x.task.id, label: `${x.task.key} ${x.task.title}` });
    taskHolder.replaceChildren(field({ label: 'Task', optional: true, control: selectInput({ name: 'taskId', options, value, placeholder: 'No task' }) }));
  }

  const dateInput = wireDateField(textInput({ name: 'date', value: formatDisplayDate(dateValue), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const hours = textInput({ name: 'h', type: 'number', min: '0', max: '24', step: '1', inputmode: 'numeric', value: String(Math.floor(m / 60)), 'aria-label': 'Hours', className: 'w-20' });
  const mins = textInput({ name: 'm', type: 'number', min: '0', max: '59', step: '1', inputmode: 'numeric', value: String(m % 60), 'aria-label': 'Minutes', className: 'w-20' });
  const timeField = h('div', { className: 'min-w-0', dataset: { field: '', timeField: '' } }, [
    h('span', { className: LABEL, text: 'Time *' }),
    h('div', { className: 'flex items-center gap-2' }, [hours, h('span', { className: 'text-sm text-muted-foreground', text: 'h' }), mins, h('span', { className: 'text-sm text-muted-foreground', text: 'm' })]),
    h('p', { className: 'mt-1 text-xs text-muted-foreground', text: 'Up to 24 hours a day in all.' }),
    h('p', { className: 'mt-1 hidden text-xs font-medium text-error', role: 'alert', dataset: { minutesError: '' } }),
  ]);

  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
    field({ label: 'Date *', control: dateInput, hint: window }),
    field({ label: 'Project *', control: selectInput({ name: 'projectId', options: choices, value: pid, placeholder: null }), hint: 'Only the projects you belong to.' }),
    taskHolder,
    timeField,
    h('div', { className: 'flex items-end pb-2' }, toggleInput({ name: 'billable', checked: x ? x.billable : true, label: 'Billable' })),
    field({ label: 'Note', optional: true, className: 'col-span-2 phone:col-span-1', control: textInput({ name: 'note', value: x ? x.note || '' : note || '', maxlength: '500' }) }),
  ]);
  drawTasks(x && x.task ? x.task.id : taskId);
  form.addEventListener('change', (e) => {
    if (e.target && e.target.getAttribute && e.target.getAttribute('name') === 'projectId' && e.target.value && Number(e.target.value) !== Number(pid)) {
      pid = Number(e.target.value);
      drawTasks('');
    }
  });

  const dlg = openDialog({ title: x ? 'Edit Time' : 'Log Time', size: 'lg', body: form, initialFocus: x ? undefined : 'input[name="h"]' });
  const save = button({ label: x ? 'Save' : 'Log Time', icon: x ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
  const del = x ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => remove() }) : null;
  dlg.setFooter([del, button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save].filter(Boolean));
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  const val = (n) => { const el = form.querySelector(`[name="${n}"]`); return el ? el.value : ''; };
  const minutesError = form.querySelector('[data-minutes-error]');
  const showMinutesError = (msg) => {
    minutesError.textContent = msg || '';
    minutesError.classList.toggle('hidden', !msg);
  };

  async function submit() {
    clearFieldErrors(form);
    showMinutesError('');
    const day = parseDisplayDate(val('date'));
    if (!day) { setFieldError(form, 'date', day === '' ? 'Enter the date.' : 'Enter a real date (dd/mm/yyyy).'); return; }
    const hh = Number.parseInt(val('h') || '0', 10);
    const mm = Number.parseInt(val('m') || '0', 10);
    if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || mm < 0 || mm > 59) { showMinutesError('Enter whole hours, and minutes from 0 to 59.'); return; }
    const total = hh * 60 + mm;
    if (total < 1 || total > 1440) { showMinutesError('From 1 minute to 24 hours.'); return; }
    const body = {
      date: day,
      projectId: val('projectId'),
      taskId: val('taskId') || null,
      minutes: total,
      billable: !!(form.querySelector('[name="billable"]') || {}).checked,
      note: val('note'),
    };
    save.disabled = true;
    try {
      const saved = (x ? await api.put(`/api/time/entries/${x.id}`, body) : await api.post('/api/time/entries', body)).data;
      dlg.close('saved');
      toast(x ? 'Time saved.' : `${hm(saved.minutes)} logged${saved.task ? ` on ${saved.task.key}` : ''}. It shows in My Time and Team Time.`);
      onSaved(saved);
    } catch (err) {
      save.disabled = false;
      if (err.fields) {
        const { minutes: minErr, ...rest } = err.fields;
        setFieldErrors(form, rest);
        if (minErr) showMinutesError(minErr);
      }
      toast(err.message || 'Could not save the time.', 'error');
    }
  }

  async function remove() {
    const ok = await confirmDialog({ title: 'Delete Entry', message: 'Delete this time entry? It cannot be undone.', confirmLabel: 'Delete', danger: true, icon: 'trash-2' });
    if (!ok) return;
    try {
      await api.del(`/api/time/entries/${x.id}`);
      dlg.close('deleted');
      toast('Entry deleted.');
      onSaved(null);
    } catch (err) {
      toast(err.message || 'Could not delete the entry.', 'error');
    }
  }
  return dlg;
}

/** Start: one timer a person. The server keeps only when it started; the chip and My Time count from it. */
export async function startTimer({ projectId, taskId = null, note = '' }) {
  try {
    const t = (await api.post('/api/time/timer', { projectId, taskId, note })).data;
    setTimer(t);
    return t;
  } catch (err) {
    toast(err.message || 'Could not start the timer.', 'error');
    return null;
  }
}

/** Stop: the timer goes, and Log Time opens filled in (the start date, the minutes rounded up) to check and save. */
export async function stopTimer({ onSaved = () => {} } = {}) {
  let r;
  try {
    r = (await api.post('/api/time/timer/stop', {})).data;
  } catch (err) {
    toast(err.message || 'Could not stop the timer.', 'error');
    if (err.code === 'NO_TIMER') setTimer(null);
    return null;
  }
  setTimer(null);
  toast(`Timer stopped: ${hm(r.minutes)}, rounded up. Check and save.`, 'info');
  return openLogTime({ date: r.date, projectId: r.project.id, taskId: r.task ? r.task.id : null, minutes: r.minutes, note: r.note || '', onSaved });
}

export function printTimesheet(url, title) {
  openPdfPreview({ url, title, filename: 'OIS_timesheet.pdf' });
}
