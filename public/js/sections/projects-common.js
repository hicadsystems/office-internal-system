/*
 * projects-common: what the projects screens share (WP3), drawn to the demo (docs/design/demo/20-projects.js).
 *
 *   statusPill(status)                    a project's status as the demo draws it: its name in its colour
 *   projectName(p, { sub })               the project's avatar (its logo, else its own avatar) beside its name
 *   openProjectForm({ project, meta, lookups, onSaved })   New Project (project null) and Edit Project: the demo's
 *                                         fields and the optional Logo (owner, 10/12/2026; not in the demo). Edit leaves
 *                                         the leads to the Members tab (a project may have several). Resolves nothing;
 *                                         calls onSaved(project) after a save
 *   openLegacyForm({ meta, onSaved })     New Legacy Stub: a name and, optionally, a client
 *   logoPicker({ project })               the Logo row: the project's avatar, Choose, Replace and Remove
 *   dmy(iso)                              'dd/mm/yyyy' ('' for none)
 *
 * The browser checks only a logo's size (at most 2 MB); the server reads its type from the bytes (JPEG, PNG or WebP,
 * never SVG), crops it to a square and keeps its transparency. Only an administrator or one of the project's leads may
 * change it: the Logo row shows only to them (the server refuses anyone else, 403 LOGO_FORBIDDEN).
 */
import { api } from '../core/api.js';
import { can, hasFullAccess } from '../core/access.js';
import { optionsWithHeld } from '../core/lookups.js';
import { formatDisplayDate, parseDisplayDate, wireDateField } from '../core/dates.js';
import { getUser } from '../shell/session.js';
import { h, cx } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { field, textInput, selectInput, setFieldErrors, clearFieldErrors, setFieldError } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';

export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp';
const LOGO_HINT = 'JPEG, PNG or WebP, at most 2 MB (no SVG). It is cropped to a square; a transparent background stays transparent.';

export const dmy = (iso) => formatDisplayDate(iso) || '';

export function statusPill(status) {
  return status ? pill(status.name, status.color || 'neutral') : pill('N/A', 'neutral');
}

/** The project's avatar beside its name (and an optional second line). */
export function projectName(p, { sub = '', size = 'xs', bold = true } = {}) {
  return h('span', { className: 'flex min-w-0 items-center gap-2.5' }, [
    avatar({ project: p, size }),
    h('span', { className: 'min-w-0' }, [
      h(bold ? 'b' : 'span', { className: cx('block truncate', bold && 'font-semibold'), text: p.name }),
      sub ? h('span', { className: 'block truncate text-xs text-muted-foreground', text: sub }) : null,
    ]),
  ]);
}

// ---- the Logo row
export function logoPicker({ project: given = {} } = {}) {
  let project = { ...given };
  let pending = null;
  let previewUrl = null;
  const holder = h('span', { className: 'flex-none', dataset: { logoPreview: '' } });
  const status = h('p', { className: 'text-xs text-muted-foreground', text: LOGO_HINT });
  const error = h('p', { className: 'hidden text-xs font-medium text-error', role: 'alert' });
  const input = h('input', { type: 'file', accept: ACCEPT, className: 'sr-only', tabindex: '-1', 'aria-hidden': 'true', dataset: { logoInput: '' } });
  const has = () => (pending ? pending.action === 'set' : !!project.logoUrl);
  const choose = button({ label: project.logoUrl ? 'Replace' : 'Choose', icon: 'upload', variant: 'outline', onClick: () => input.click() });
  const remove = button({ label: 'Remove', icon: 'trash-2', variant: 'ghost', className: 'text-destructive', onClick: () => clear() });

  function draw() {
    const shown = { name: project.name || '', taskPrefix: project.taskPrefix || '', logoUrl: pending ? (pending.action === 'set' ? previewUrl : null) : project.logoUrl };
    holder.replaceChildren(avatar({ project: shown, size: 'lg' }));
    remove.classList.toggle('hidden', !has());
    choose.lastChild.textContent = has() ? 'Replace' : 'Choose';
    if (pending && pending.action === 'set') status.textContent = `${pending.file.name || 'The logo'} is ready. It is saved when you save.`;
    else if (pending && pending.action === 'remove') status.textContent = 'The logo is removed when you save; the project\'s own avatar shows instead.';
    else status.textContent = LOGO_HINT;
  }
  function clear() {
    error.classList.add('hidden');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    input.value = '';
    pending = project.logoUrl ? { action: 'remove' } : null;
    draw();
  }
  input.addEventListener('change', () => {
    error.classList.add('hidden');
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      input.value = '';
      error.textContent = 'The logo is larger than 2 MB. Choose a smaller one.';
      error.classList.remove('hidden');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    pending = { action: 'set', file };
    draw();
  });
  const el = h('div', { className: 'flex items-center gap-3', dataset: { logoRow: '' } }, [
    holder,
    h('div', { className: 'min-w-0 flex-1 space-y-1.5' }, [h('div', { className: 'flex flex-wrap items-center gap-2' }, [choose, remove]), status, error]),
    input,
  ]);
  draw();
  return {
    el,
    pending: () => pending,
    // a new project's own avatar follows its name and prefix as they are typed
    setNames({ name, taskPrefix }) { project = { ...project, name, taskPrefix }; draw(); },
    dispose() { if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = null; },
  };
}

/** Sends what a logo picker holds; resolves the projectDto (or null: nothing to send). */
export async function applyLogo(projectId, pending) {
  if (!pending) return null;
  const url = `/api/projects/${projectId}/logo`;
  const res = pending.action === 'set' ? await api.putBytes(url, pending.file) : await api.del(url);
  return (res && res.data && res.data.project) || null;
}

const dateField = (name, label, value) => {
  const input = wireDateField(textInput({ name, value: dmy(value), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  return field({ label, optional: true, control: input });
};

/**
 * New Project and Edit Project, as the demo's form. `meta` is GET /api/projects/meta, `lookups` getLookups().
 * The person may change the logo when they are an administrator or one of the leads (on New Project: the lead chosen).
 */
export function openProjectForm({ project = null, meta, lookups, onSaved }) {
  const me = getUser() || {};
  const isNew = !project;
  const legacy = project && project.status.category === 'legacy';
  const isLeadNow = project && project.members.some((m) => m.id === me.id && m.role === 'lead');
  const mayLogo = () => (hasFullAccess() || (isNew ? String(val('leadId')) === String(me.id) : isLeadNow));
  const picker = logoPicker({ project: project || {} });
  const logoField = field({ label: 'Logo', optional: true, control: picker.el, className: 'col-span-2 phone:col-span-1', hint: 'The project\'s avatar everywhere. Only an administrator or one of its leads changes it.' });
  logoField.dataset.logoField = '';

  const statuses = optionsWithHeld(lookups, 'projectStatuses', project && project.status.id);
  const legacyStatus = (lookups.projectStatuses || []).find((s) => s.category === 'legacy');
  const statusChoices = isNew && legacyStatus ? statuses.filter((o) => String(o.value) !== String(legacyStatus.id)) : statuses;
  const planned = (lookups.projectStatuses || []).find((s) => s.code === 'PLANNED') || (lookups.projectStatuses || [])[0];
  const prefixLocked = project && project.prefixLocked;

  const prefixControl = prefixLocked
    ? h('div', { className: 'rounded-ctl border border-border bg-subtle px-3 py-2 font-mono text-sm font-semibold', text: project.taskPrefix })
    : textInput({ name: 'taskPrefix', value: project ? project.taskPrefix || '' : '', placeholder: 'FLT', maxlength: '6', autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false' });
  if (!prefixLocked) prefixControl.addEventListener('input', () => { const c = prefixControl.selectionStart; prefixControl.value = prefixControl.value.toUpperCase(); prefixControl.setSelectionRange(c, c); });
  const req = (label) => (legacy ? label : `${label} *`);

  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
    field({ label: 'Name *', control: textInput({ name: 'name', value: project ? project.name : '', placeholder: 'e.g. Fleet Tracker', maxlength: '150' }), className: 'col-span-2 phone:col-span-1' }),
    field({ label: req('Client'), optional: legacy, control: selectInput({ name: 'clientId', options: meta.clients.map((c) => ({ value: c.id, label: c.name })), value: project && project.client ? project.client.id : '' }) }),
    field({
      label: req('Task Key Prefix'),
      optional: legacy,
      control: prefixControl,
      hint: prefixLocked ? 'Fixed: this project already has tasks.' : '2 to 6 capital letters, unique: tasks become FLT-1, FLT-2 ...',
    }),
    field({ label: req('Project Type'), optional: legacy, control: selectInput({ name: 'projectTypeId', options: optionsWithHeld(lookups, 'projectTypes', project && project.type && project.type.id), value: project && project.type ? project.type.id : '' }) }),
    field({ label: req('Engagement Type'), optional: legacy, control: selectInput({ name: 'engagementTypeId', options: optionsWithHeld(lookups, 'engagementTypes', project && project.engagement && project.engagement.id), value: project && project.engagement ? project.engagement.id : '' }) }),
    field({ label: 'Status *', control: selectInput({ name: 'statusId', options: statusChoices, value: project ? project.status.id : (planned ? planned.id : ''), placeholder: null }) }),
    isNew
      ? field({ label: 'Lead *', control: selectInput({ name: 'leadId', options: meta.people.map((u) => ({ value: u.id, label: u.fullName })), value: '' }), hint: 'The lead manages members, links and production secrets.' })
      : field({ label: 'Leads', control: h('div', { className: 'min-h-control rounded-ctl border border-border bg-subtle px-3 py-2 text-sm', text: project.leads.map((l) => l.fullName).join(', ') || 'None' }), hint: 'Leads are chosen on the Members tab.' }),
    dateField('startDate', 'Start Date', project && project.startDate),
    dateField('endDate', 'End Date', project && project.endDate),
    field({ label: 'Description', optional: true, control: h('textarea', { name: 'description', rows: '3', className: 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15', maxlength: '5000' }, project ? project.description || '' : ''), className: 'col-span-2 phone:col-span-1' }),
    logoField,
  ]);
  function val(name) {
    const el = form.querySelector(`[name="${name}"]`);
    return el ? el.value : '';
  }
  const syncLogo = () => logoField.classList.toggle('hidden', !mayLogo());
  form.addEventListener('input', (e) => {
    const n = e.target && e.target.getAttribute && e.target.getAttribute('name');
    if (n === 'name' || n === 'taskPrefix') picker.setNames({ name: val('name'), taskPrefix: prefixLocked ? project.taskPrefix : val('taskPrefix') });
  });
  syncLogo();
  form.addEventListener('change', (e) => { if (e.target && e.target.getAttribute && e.target.getAttribute('name') === 'leadId') syncLogo(); });

  const dlg = openDialog({ title: isNew ? 'New Project' : 'Edit Project', size: 'lg', body: form, initialFocus: 'input[name="name"]', onClose: () => picker.dispose() });
  const save = button({ label: isNew ? 'Add Project' : 'Save', icon: isNew ? 'plus' : 'check', variant: 'primary', onClick: () => submit() });
  const del = !isNew && can('projects.list', 'delete') && hasFullAccess()
    ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => removeProject() })
    : null;
  dlg.setFooter([del, button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save].filter(Boolean));
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

  async function removeProject() {
    const ok = await confirmDialog({
      title: 'Delete Project',
      message: `Delete ${project.name}? It leaves every list, Works Done and the reports. Its record stays in the audit trail.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/projects/${project.id}`);
      dlg.close('deleted');
      toast(`${project.name} deleted.`);
      window.location.hash = '#projects';
    } catch (err) {
      toast(err.message || 'Could not delete the project.', 'error');
    }
  }

  async function submit() {
    clearFieldErrors(form);
    const start = parseDisplayDate(val('startDate'));
    const end = parseDisplayDate(val('endDate'));
    if (start === null || end === null) {
      if (start === null) setFieldError(form, 'startDate', 'Enter a real date (dd/mm/yyyy).');
      if (end === null) setFieldError(form, 'endDate', 'Enter a real date (dd/mm/yyyy).');
      return;
    }
    const body = {
      name: val('name'),
      clientId: val('clientId'),
      taskPrefix: prefixLocked ? project.taskPrefix : val('taskPrefix'),
      projectTypeId: val('projectTypeId'),
      engagementTypeId: val('engagementTypeId'),
      statusId: val('statusId'),
      startDate: start || null,
      endDate: end || null,
      description: val('description'),
    };
    if (isNew) body.leadId = val('leadId');
    // leaving the completed category takes the project out of Works Done: ask first
    if (!isNew && project.status.category === 'completed') {
      const next = (lookups.projectStatuses || []).concat((lookups.inactive && lookups.inactive.projectStatuses) || []).find((s) => String(s.id) === String(body.statusId));
      if (next && next.category !== 'completed') {
        const ok = await confirmDialog({
          title: 'Reopen Project',
          message: `Reopen ${project.name}? It leaves Works Done and its completion date (${dmy(project.completedOn)}) is cleared. The activity log keeps the first completion date.`,
          confirmLabel: 'Reopen',
          icon: 'rotate-ccw',
        });
        if (!ok) return;
      }
    }
    save.disabled = true;
    dlg.setDismissible(false);
    let saved;
    try {
      saved = (isNew ? await api.post('/api/projects', body) : await api.put(`/api/projects/${project.id}`, body)).data;
    } catch (err) {
      save.disabled = false;
      dlg.setDismissible(true);
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not save the project.', 'error');
      return;
    }
    let logoError = null;
    const pending = mayLogo() ? picker.pending() : null;
    if (pending) {
      try {
        const dto = await applyLogo(saved.id, pending);
        if (dto) saved = { ...saved, logoUrl: dto.logoUrl };
      } catch (err) {
        logoError = err.message || 'Could not save the logo.';
      }
    }
    dlg.setDismissible(true);
    dlg.close('saved');
    if (logoError) toast(`The project was saved, but not its logo: ${logoError}`, 'error');
    else toast(isNew ? `${saved.name} added. Next: its members.` : 'Project saved.');
    if (typeof onSaved === 'function') onSaved(saved);
  }
}

/** New Legacy Stub: a name and, optionally, a client; it takes the Legacy status. */
export function openLegacyForm({ meta, onSaved }) {
  const form = h('form', { className: 'grid gap-4', novalidate: true, autocomplete: 'off' }, [
    h('p', { className: 'rounded-card bg-subtle px-4 py-3 text-sm text-muted-foreground', text: 'A legacy stub keeps an old system on record (its repo, server, files and secrets). It takes the Legacy status; reports ignore it.' }),
    field({ label: 'Name *', control: textInput({ name: 'name', placeholder: 'e.g. Old Payroll (Access)', maxlength: '150' }) }),
    field({ label: 'Client', optional: true, control: selectInput({ name: 'clientId', options: meta.clients.map((c) => ({ value: c.id, label: c.name })) }) }),
  ]);
  const dlg = openDialog({ title: 'New Legacy Stub', size: 'md', body: form, initialFocus: 'input[name="name"]' });
  const save = button({ label: 'Add Legacy Stub', icon: 'archive', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  async function submit() {
    clearFieldErrors(form);
    const v = (n) => form.querySelector(`[name="${n}"]`).value;
    save.disabled = true;
    try {
      const saved = (await api.post('/api/projects/legacy', { name: v('name'), clientId: v('clientId') })).data;
      dlg.close('saved');
      toast(`${saved.name} added as a legacy stub.`);
      if (typeof onSaved === 'function') onSaved(saved);
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not save the legacy stub.', 'error');
    }
  }
}
