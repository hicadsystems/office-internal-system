/*
 * project-environments (projects.environments, hosting.deployments): a project's environments and their deployments
 * (WP4), drawn to the demo (docs/design/demo/20-projects.js, projectEnvironments, projectOverview's Where It Runs and
 * openLogDeployment; demo/90-boot.js, Add Environment). project-record.js draws the tab and the Overview card with these.
 *
 *   loadEnvironments(projectId, page)       GET /api/hosting/projects/:id/environments: 10 a page, each with its last
 *                                           deployment and the first 10 of its history
 *   environmentsTab({ project, list, onChanged })   the tab: a line on type, lifecycle and last deployment; Add
 *                                           Environment (an administrator or a lead); one card per environment (type,
 *                                           a Production pill, lifecycle, URL, server, Log Deployment, Edit) with its
 *                                           history newest first, the last one marked, 10 a page; the environments
 *                                           10 a page
 *   whereItRuns(list, projectId)            the Overview card's list: type, URL and last deployment of each
 *
 * Log Deployment is for the project's members, its leads and administrators, on an active environment (the server
 * decides; the button shows only to them): commit or version, deployed at, status, notes; deployed by the person
 * signed in. The history is append-only: no edit or delete, a mistake is put right by logging another row.
 * Edit Environment (not in the demo, which has Add only: the brief's "edit, decommission") holds the same fields as Add;
 * choosing Decommissioned asks first. An administrator or a lead only.
 * Export (Excel and CSV, WP12) holds every environment of the project.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups, optionsWithHeld } from '../core/lookups.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate, parseDisplayDate } from '../core/dates.js';
import { getUser } from '../shell/session.js';
import { h, cx } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { emptyState } from '../ui/empty-state.js';
import { pager } from '../ui/pager.js';
import { field, textInput, selectInput, setFieldErrors, setFieldError, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { CARD } from '../ui/classes.js';
import { exportButton } from '../ui/export-dialog.js';
import { stamp } from './admin-common.js';
import { envTypePill, lifecyclePill, noScheme } from './hosting-common.js';

const TEXTAREA = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15';
const pad = (n) => String(n).padStart(2, '0');

/** One page of a project's environments: the API's list response ({ data, meta }). */
export function loadEnvironments(projectId, page = 1) {
  return api.get(`/api/hosting/projects/${projectId}/environments?page=${page}`);
}

// ---------------------------------------------------------------------------------------------------- Where It Runs

/** The Overview card's body: each environment's type, URL and last deployment. */
export function whereItRuns(list, projectId) {
  const envs = (list && list.data) || [];
  if (!envs.length) return h('ul', { className: 'space-y-3 text-sm' }, h('li', { className: 'text-muted-foreground', text: 'No environments yet.' }));
  const more = list.meta && list.meta.total > envs.length;
  return h('ul', { className: 'space-y-3 text-sm', dataset: { whereItRuns: '' } }, [
    ...envs.map((e) => h('li', {}, [
      h('div', { className: 'flex items-center gap-2' }, [envTypePill(e.type), e.lifecycle === 'decommissioned' ? pill('Decommissioned', 'muted') : null]),
      h('a', { href: e.url, target: '_blank', rel: 'noopener noreferrer', className: 'mt-1 block truncate font-medium text-brand hover:underline', text: e.url }),
      h('span', { className: 'block text-xs text-muted-foreground', text: e.lastDeployment ? `Last deployed ${stamp(e.lastDeployment.deployedAt)}` : 'Never deployed' }),
    ])),
    more ? h('li', {}, h('a', { href: `#projects/${projectId}/environments`, className: 'text-sm font-medium text-brand hover:underline', text: `All ${list.meta.total} environments` })) : null,
  ]);
}

// ---------------------------------------------------------------------------------------------------- the tab

/**
 * The Environments and Deployments tab. `project` is the record (its `me`: canEdit, canManage), `list` the first page
 * from loadEnvironments, `onChanged(list)` is called with the page shown after any change (the record's tab count and
 * Where It Runs follow it).
 */
export function environmentsTab({ project: p, list, onChanged = () => {} }) {
  const manage = p.me.canManage && can('projects.environments', 'add');
  const holder = h('div', { className: 'grid gap-4', dataset: { environments: '' } });
  const envPager = pager({ onPage: (n) => load(n) });
  const pagerWrap = h('div', { className: cx(CARD, 'mt-4') }, envPager);
  let current = list;

  async function load(page) {
    try {
      current = await loadEnvironments(p.id, page);
      draw();
      onChanged(current);
    } catch (err) {
      toast(err.message || 'Could not load the environments.', 'error');
    }
  }
  const reload = () => load((current.meta && current.meta.page) || 1);

  function draw() {
    const envs = current.data || [];
    if (!envs.length) {
      holder.replaceChildren(card({ padded: false, body: emptyState({ icon: 'layers', title: 'No Environments Yet', text: 'Add where this project runs: production, staging, development.' }) }));
    } else {
      holder.replaceChildren(...envs.map((e) => envCard(e)));
    }
    envPager.update(current.meta || {});
    pagerWrap.classList.toggle('hidden', !current.meta || current.meta.totalPages <= 1);
  }

  function envCard(e) {
    const deployable = e.lifecycle === 'active' && p.me.canEdit && can('hosting.deployments', 'add');
    const editable = p.me.canManage && can('projects.environments', 'edit');
    const historyList = h('ol', { className: 'divide-y divide-border/70', dataset: { history: '' } });
    const histPager = pager({ onPage: (n) => loadHistory(n) });
    function drawHistory(items, meta) {
      historyList.replaceChildren(...(items.length ? items.map((d, i) => {
        const last = meta.page === 1 && i === 0;
        return h('li', { className: 'flex items-start gap-3 px-4 py-2.5 text-sm', dataset: { deployment: d.version } }, [
          h('span', { className: cx('mt-1.5 h-2 w-2 flex-none rounded-full', last ? 'bg-brand' : 'bg-border') }),
          h('span', { className: 'min-w-0 flex-1' }, [
            h('b', { className: 'font-medium', text: d.version }),
            last ? h('span', { className: 'text-xs text-muted-foreground', text: ' (last deployment)' }) : null,
            h('span', { className: 'mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground' }, [
              h('span', { text: stamp(d.deployedAt) }),
              '·',
              h('span', { className: 'inline-flex items-center gap-1' }, [avatar({ person: d.deployedBy, size: 'xs', className: 'h-5 w-5 text-2xs' }), d.deployedBy ? d.deployedBy.fullName : '']),
              d.notes ? '·' : null,
              d.notes ? h('span', { className: 'min-w-0', text: d.notes }) : null,
            ]),
          ]),
          pill(d.status.name, d.status.color || 'neutral'),
        ]);
      }) : [h('li', { className: 'px-4 py-4 text-sm text-muted-foreground', text: 'Never deployed.' })]));
      histPager.update(meta);
      histPager.classList.toggle('hidden', meta.totalPages <= 1);
    }
    async function loadHistory(page) {
      try {
        const res = await api.get(`/api/hosting/environments/${e.id}/deployments?page=${page}`);
        drawHistory(res.data, res.meta);
      } catch (err) {
        toast(err.message || 'Could not load the deployments.', 'error');
      }
    }
    const total = e.history ? e.history.total : 0;
    drawHistory(e.history ? e.history.items : [], { page: 1, pageSize: 10, total, totalPages: Math.max(1, Math.ceil(total / 10)) });

    return h('section', { className: cx(CARD, 'overflow-hidden'), dataset: { environment: e.url } }, [
      h('header', { className: 'flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-3' }, [
        envTypePill(e.type),
        e.type.isProduction ? pill('Production', 'error', 'shield') : null,
        lifecyclePill(e.lifecycle),
        h('a', { href: e.url, target: '_blank', rel: 'noopener noreferrer', className: 'min-w-0 flex-1 truncate text-sm font-medium text-brand hover:underline', text: noScheme(e.url) }),
        h('a', { href: `#servers/${e.server.id}`, className: 'inline-flex items-center text-xs text-muted-foreground hover:underline' }, [icon('server', 'icon mr-1 inline h-3.5 w-3.5'), e.server.name]),
        deployable ? button({ label: 'Log Deployment', icon: 'rocket', variant: 'primary', onClick: () => openLogDeployment({ project: p, env: e, onSaved: () => reload() }) }) : null,
        editable ? button({ icon: 'pencil', variant: 'ghost', ariaLabel: `Edit the environment ${noScheme(e.url)}`, attrs: { title: 'Edit Environment' }, onClick: () => openEnvironmentForm({ project: p, env: e, onSaved: () => reload() }) }) : null,
      ]),
      e.notes ? h('p', { className: 'border-b border-border/60 px-4 py-2 text-xs text-muted-foreground', text: e.notes }) : null,
      historyList,
      histPager,
    ]);
  }

  draw();
  return [
    h('div', { className: 'mb-3 flex flex-wrap items-center gap-2' }, [
      h('p', { className: 'min-w-[16rem] flex-1 text-sm text-muted-foreground', text: 'Type, lifecycle and last deployment are three things: the type says live or staging, the lifecycle active or decommissioned, and the last deployment is the newest row of its history (append-only).' }),
      exportButton({ what: 'Environments', columns: 'Project, type, URL, server, lifecycle, last deployment', url: () => `/api/hosting/projects/${p.id}/environments/export` }),
      manage ? button({ label: 'Add Environment', icon: 'plus', variant: 'primary', onClick: () => openEnvironmentForm({ project: p, env: null, onSaved: () => load(1) }) }) : null,
    ]),
    holder,
    pagerWrap,
  ];
}

// ---------------------------------------------------------------------------------------------------- the dialogs

/** Add Environment (env null) and Edit Environment; calls onSaved(environment) after a save. */
export async function openEnvironmentForm({ project: p, env = null, onSaved = () => {} }) {
  let lookups;
  let servers;
  try {
    [lookups, servers] = await Promise.all([getLookups(), api.get('/api/hosting/servers/choices').then((r) => r.data)]);
  } catch (err) {
    toast(err.message || 'Could not load the choices.', 'error');
    return;
  }
  const e = env;
  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
    field({ label: 'Type *', control: selectInput({ name: 'environmentTypeId', options: optionsWithHeld(lookups, 'environmentTypes', e && e.type.id), value: e ? e.type.id : '' }) }),
    field({ label: 'Server *', control: selectInput({ name: 'serverId', options: servers.map((s) => ({ value: s.id, label: s.name })), value: e ? e.server.id : '' }), hint: servers.length ? '' : 'No servers yet: an administrator adds them under Hosting, Servers.' }),
    field({ label: 'URL *', className: 'col-span-2 phone:col-span-1', control: textInput({ name: 'url', value: e ? e.url : '', placeholder: 'https://', maxlength: '500', spellcheck: 'false', autocapitalize: 'none' }) }),
    field({ label: 'Lifecycle *', control: selectInput({ name: 'lifecycle', options: [{ value: 'active', label: 'Active' }, { value: 'decommissioned', label: 'Decommissioned' }], value: e ? e.lifecycle : 'active', placeholder: null }) }),
    field({ label: 'Notes', optional: true, control: h('textarea', { name: 'notes', rows: '2', className: TEXTAREA, maxlength: '2000' }, e ? e.notes || '' : '') }),
  ]);
  const dlg = openDialog({ title: e ? 'Edit Environment' : 'Add Environment', size: 'lg', body: form, initialFocus: 'input[name="url"]' });
  const save = button({ label: e ? 'Save' : 'Add Environment', icon: e ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  form.addEventListener('submit', (ev) => { ev.preventDefault(); submit(); });
  const val = (n) => form.querySelector(`[name="${n}"]`).value;

  async function submit() {
    clearFieldErrors(form);
    const body = { environmentTypeId: val('environmentTypeId'), serverId: val('serverId'), url: val('url').trim(), lifecycle: val('lifecycle'), notes: val('notes') };
    if (e && e.lifecycle === 'active' && body.lifecycle === 'decommissioned') {
      const ok = await confirmDialog({
        title: 'Decommission Environment',
        message: `Decommission ${e.type.name} (${noScheme(e.url)})? It stays on record with its deployment history, and no more deployments can be logged on it. You can make it active again later.`,
        confirmLabel: 'Decommission',
        icon: 'archive',
        danger: true,
      });
      if (!ok) return;
    }
    save.disabled = true;
    try {
      const next = (e ? await api.put(`/api/hosting/environments/${e.id}`, body) : await api.post(`/api/hosting/projects/${p.id}/environments`, body)).data;
      dlg.close('saved');
      if (!e) toast('Environment added. Log its first deployment next.');
      else toast(next.lifecycle === 'decommissioned' && e.lifecycle === 'active' ? 'Environment decommissioned.' : 'Environment saved.');
      onSaved(next);
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not save the environment.', 'error');
    }
  }
}

/** 'dd/mm/yyyy hh:mm' as an ISO time (the browser's own clock), '' when empty, null when not a real time. */
function parseDateTime(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const m = /^(\S+)\s+(\d{1,2}):(\d{2})$/.exec(raw);
  if (!m) return null;
  const day = parseDisplayDate(m[1]);
  const hh = Number(m[2]);
  const mm = Number(m[3]);
  if (!day || hh > 23 || mm > 59) return null;
  const [y, mo, d] = day.split('-').map(Number);
  return new Date(y, mo - 1, d, hh, mm).toISOString();
}

/** Log Deployment on an environment; calls onSaved(environment) after it is logged. */
export async function openLogDeployment({ project: p, env: e, onSaved = () => {} }) {
  let lookups;
  try {
    lookups = await getLookups();
  } catch (err) {
    toast(err.message || 'Could not load the choices.', 'error');
    return;
  }
  const statuses = lookups.deploymentStatuses || [];
  const ok = statuses.find((s) => s.code === 'OK') || statuses[0];
  const now = new Date();
  const nowText = `${formatDisplayDate(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const me = getUser() || {};
  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
    field({ label: 'Commit or Version *', className: 'col-span-2 phone:col-span-1', control: textInput({ name: 'version', placeholder: 'v2.15.0 or a1c9e3f', maxlength: '150', spellcheck: 'false' }) }),
    field({ label: 'Deployed At *', control: textInput({ name: 'deployedAt', value: nowText, placeholder: 'dd/mm/yyyy hh:mm', maxlength: '16', inputmode: 'numeric' }) }),
    field({ label: 'Status *', control: selectInput({ name: 'statusId', options: statuses.map((s) => ({ value: s.id, label: s.name })), value: ok ? ok.id : '', placeholder: null }) }),
    field({ label: 'Notes', optional: true, className: 'col-span-2 phone:col-span-1', control: h('textarea', { name: 'notes', rows: '2', className: TEXTAREA, maxlength: '2000' }) }),
  ]);
  const body = h('div', {}, [
    h('div', { className: 'mb-4 rounded-card bg-subtle px-3.5 py-2.5 text-sm' }, [
      h('b', { text: p.name }),
      ` · ${e.type.name}`,
      h('span', { className: 'block truncate text-xs text-muted-foreground', text: e.url }),
    ]),
    form,
    h('p', { className: 'mt-3 text-xs text-muted-foreground', text: `Deployed by ${me.fullName || me.username || 'you'}. The history is append-only: a mistake is corrected by logging another row.` }),
  ]);
  const dlg = openDialog({ title: 'Log Deployment', size: 'md', body, initialFocus: 'input[name="version"]' });
  const save = button({ label: 'Log Deployment', icon: 'rocket', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  form.addEventListener('submit', (ev) => { ev.preventDefault(); submit(); });
  const val = (n) => form.querySelector(`[name="${n}"]`).value;

  async function submit() {
    clearFieldErrors(form);
    const at = parseDateTime(val('deployedAt'));
    if (!at) { setFieldError(form, 'deployedAt', 'Enter when it was deployed: dd/mm/yyyy hh:mm.'); return; }
    save.disabled = true;
    try {
      const next = (await api.post(`/api/hosting/environments/${e.id}/deployments`, { version: val('version'), deployedAt: at, statusId: val('statusId'), notes: val('notes') })).data;
      dlg.close('saved');
      toast('Deployment logged: the history is append-only.');
      onSaved(next);
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not log the deployment.', 'error');
    }
  }
}
