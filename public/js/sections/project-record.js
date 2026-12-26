/*
 * project-record (projects.list): one project, drawn to the demo (docs/design/demo/20-projects.js, viewProject and its
 * tabs; demo/86-flows.js, the Set Up This Project strip).
 *
 *   mountProjectRecord(outlet, { params: { id, tab }, query })   (#projects/:id and #projects/:id/:tab)
 *
 * The head: the project's avatar (its logo, else its own; owner, 10/12/2026), name, status pill (and Legacy stub),
 * client, type and leads; Print (D3's project sheet in the app's preview), Edit (a member, a lead or an administrator)
 * and Reopen on a completed project (a lead or an administrator). A Legacy stub shows its note. Right after New
 * Project (?new=1) the Set Up This Project strip shows what is left to do.
 * The tabs (chips on a phone): Overview (details, Where It Runs), Members, Repos, Stack, Environments and Deployments
 * (WP4: project-environments.js, with the projects.environments view privilege), Secrets (WP6: project-secrets.js, with
 * the vault.secrets view privilege), Tasks (WP8: project-tasks.js, with the tasks.list view privilege), Links and Activity.
 *
 * What a person may do comes from the record (`me`: role, canEdit, canManage), which the server works out with the
 * same rules it enforces: members and links are an administrator's or a lead's; repos and the stack any member's.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { getLookups, optionsWithHeld } from '../core/lookups.js';
import { icon } from '../core/icons.js';
import { h, cx } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { facts } from '../ui/facts.js';
import { emptyState } from '../ui/empty-state.js';
import { inPageTabs } from '../ui/tabs.js';
import { pager } from '../ui/pager.js';
import { field, textInput, selectInput, toggleInput, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { CARD } from '../ui/classes.js';
import { stamp } from './admin-common.js';
import { statusPill, openProjectForm, dmy } from './projects-common.js';
import { loadEnvironments, environmentsTab, whereItRuns } from './project-environments.js';
import { loadProjectSecrets, secretCount, projectSecretsTab } from './project-secrets.js';
import { projectTasksTab } from './project-tasks.js';

const TABS = [
  ['overview', 'Overview'],
  ['members', 'Members'],
  ['repos', 'Repos'],
  ['stack', 'Stack'],
  ['environments', 'Environments and Deployments'],
  ['secrets', 'Secrets'],
  ['tasks', 'Tasks'],
  ['links', 'Links'],
  ['activity', 'Activity'],
];
const STACK_GROUPS = [['frontend', 'Frontend'], ['backend', 'Backend'], ['database', 'Database'], ['hosting', 'Hosting']];
const LINK_TYPES = [{ value: 'replaces', label: 'Replaces' }, { value: 'extends', label: 'Extends' }, { value: 'migrated_from', label: 'Was migrated from' }];
const noScheme = (url) => String(url || '').replace(/^https?:\/\//i, '');

export async function mountProjectRecord(outlet, { params = {}, query = {} } = {}) {
  const id = Number.parseInt(params.id, 10);
  // the environments are WP4's (projects.environments): the tab shows to those who may view them
  const seeEnvs = can('projects.environments', 'view');
  // the secrets are WP6's (vault.secrets): the tab shows to those who may open the vault
  const seeSecrets = can('vault.secrets', 'view');
  // the tasks are WP8's (tasks.list): the tab shows to those who may view the task list
  const seeTasks = can('tasks.list', 'view');
  const shownTabs = TABS.filter(([k]) => (k !== 'environments' || seeEnvs) && (k !== 'secrets' || seeSecrets) && (k !== 'tasks' || seeTasks));
  let tab = shownTabs.some(([k]) => k === params.tab) ? params.tab : 'overview';
  const fresh = query.new === '1';
  const [lookups, meta] = await Promise.all([getLookups(), api.get('/api/projects/meta').then((r) => r.data)]);
  let p;
  try {
    p = (await api.get(`/api/projects/${id}`)).data;
  } catch (err) {
    if (err.status !== 404) throw err;
    outlet.replaceChildren(card({ body: emptyState({ icon: 'folder-kanban', title: 'Project Not Found', text: 'It may have been deleted.', action: button({ label: 'Back to Projects', href: '#projects', variant: 'outline' }) }), padded: false }));
    return null;
  }
  // the first page of its environments (WP4): the tab's count, Where It Runs and the Set Up strip read it
  let envs = seeEnvs ? await loadEnvironments(p.id) : null;
  const envTotal = () => (envs && envs.meta ? envs.meta.total : 0);
  // its secrets (WP6): the tab's count and the Set Up strip's secret and grant steps read them
  let vault = seeSecrets ? await loadProjectSecrets(p.id).catch(() => null) : null;
  async function reloadVault() {
    vault = await loadProjectSecrets(p.id).catch(() => vault);
    tabs.setCount('secrets', secretCount(vault));
    drawStrip();
  }

  const head = h('div');
  const strip = h('div');
  const tabsHolder = h('div');
  const body = h('div', { dataset: { projectTab: '' } });
  outlet.replaceChildren(head, strip, tabsHolder, body);

  let tabs = null;
  function setTab(key) {
    tab = key;
    history.replaceState(null, '', `#projects/${p.id}/${key}${fresh ? '?new=1' : ''}`);
    drawBody();
  }

  function refresh(next) {
    p = next;
    draw();
  }
  async function reload() {
    refresh((await api.get(`/api/projects/${p.id}`)).data);
  }

  function draw() {
    document.title = `${p.name} · OIS`;
    drawHead();
    drawStrip();
    tabs = inPageTabs({ tabs: shownTabs.map(([key, label]) => ({ key, label, count: key === 'environments' ? envTotal() : key === 'secrets' ? secretCount(vault) : p.counts[key] })), active: tab, onChange: setTab });
    tabsHolder.replaceChildren(tabs.el);
    drawBody();
  }

  // ---- the head
  function drawHead() {
    const completed = p.status.category === 'completed';
    const legacy = p.status.category === 'legacy';
    const actions = [
      button({ label: 'Print', icon: 'printer', variant: 'blue', onClick: () => openPdfPreview({ url: `/api/projects/${p.id}/print`, title: `Project Sheet: ${p.name}`, filename: `OIS_project_${p.taskPrefix || p.id}.pdf` }) }),
      p.me.canEdit && can('projects.list', 'edit') ? button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => openProjectForm({ project: p, meta, lookups, onSaved: () => reload() }) }) : null,
      completed && p.me.canManage && can('projects.list', 'edit') ? button({ label: 'Reopen', icon: 'rotate-ccw', variant: 'outline', onClick: reopen }) : null,
    ].filter(Boolean);
    const sub = [
      p.client ? h('a', { href: '#clients', className: 'hover:underline', text: p.client.name }) : null,
      p.type ? p.type.name : null,
      p.leads.length ? `${p.leads.length > 1 ? 'Leads' : 'Lead'} ${p.leads.map((l) => l.fullName).join(', ')}` : null,
    ].filter(Boolean);
    const subNodes = [];
    sub.forEach((x, i) => { if (i) subNodes.push(' · '); subNodes.push(x); });
    head.replaceChildren(...[
      h('div', { className: 'mb-4 flex items-start gap-4 phone:flex-col', dataset: { projectHead: '' } }, [
        avatar({ project: p, size: 'xl', className: 'phone:hidden' }),
        h('div', { className: 'min-w-0 flex-1' }, [
          h('div', { className: 'flex flex-wrap items-center gap-2' }, [
            h('h1', { className: 'text-2xl font-bold tracking-tight phone:text-xl', text: p.name }),
            statusPill(p.status),
            legacy ? pill('Legacy stub', 'muted', 'archive') : null,
          ]),
          h('p', { className: 'mt-0.5 text-sm text-muted-foreground' }, subNodes),
        ]),
        h('div', { className: 'flex flex-none flex-wrap gap-2 phone:w-full phone:[&>*]:flex-1' }, actions),
      ]),
      legacy
        ? h('div', { className: 'mb-4 flex items-start gap-2 rounded-card border border-border bg-subtle px-4 py-3 text-sm text-muted-foreground', role: 'note' }, [
          icon('archive', 'icon mt-0.5 flex-none'),
          h('span', { text: 'A legacy stub: an old system kept on record for its server, files and secrets. Reports ignore it; it has no tasks or dates.' }),
        ])
        : null,
    ].filter(Boolean));
  }

  async function reopen() {
    const ok = await confirmDialog({
      title: 'Reopen Project',
      message: `Reopen ${p.name}? It leaves Works Done and its completion date (${dmy(p.completedOn)}) is cleared. The activity log keeps the first completion date.`,
      confirmLabel: 'Reopen',
      icon: 'rotate-ccw',
    });
    if (!ok) return;
    try {
      refresh((await api.post(`/api/projects/${p.id}/reopen`)).data);
      toast(`${p.name} reopened: ${p.status.name}.`);
    } catch (err) {
      toast(err.message || 'Could not reopen the project.', 'error');
    }
  }

  // ---- Set Up This Project (after New Project): each step links to its tab and ticks when done. The environment and
  // deployment steps are WP4's; the secret and grant steps WP6's.
  function drawStrip() {
    if (!fresh) { strip.replaceChildren(); return; }
    const steps = [
      ['Add members', p.members.length > 1, 'members'],
      ...(seeEnvs ? [
        ['Add an environment', envTotal() > 0, 'environments'],
        ['Log a deployment', !!(envs && envs.data.some((e) => e.lastDeployment)), 'environments'],
      ] : []),
      ...(seeSecrets ? [
        ['Add a secret to it', secretCount(vault) > 0, 'secrets'],
        ['Grant production access', !!(vault && vault.grantCount > 0), 'secrets'],
      ] : []),
    ];
    const done = steps.filter((s) => s[1]).length;
    strip.replaceChildren(h('div', { className: cx(CARD, 'mb-4 px-4 py-3'), dataset: { setupStrip: '' } }, [
      h('p', { className: 'mb-2 flex items-center gap-2 text-sm font-semibold' }, [
        icon('list-checks', 'icon text-brand'),
        'Set Up This Project',
        h('span', { className: 'text-xs font-normal text-muted-foreground', text: `${done} of ${steps.length} done` }),
      ]),
      h('ol', { className: 'flex flex-wrap gap-2 text-sm' }, steps.map(([label, ok, key], i) => h('li', {}, h('a', {
        href: `#projects/${p.id}/${key}?new=1`,
        className: cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium', ok ? 'bg-success-soft text-success' : 'bg-muted text-foreground hover:bg-subtle'),
        onClick: (e) => { e.preventDefault(); tabs.setActive(key); setTab(key); },
      }, [ok ? icon('check', 'icon h-3.5 w-3.5') : h('span', { className: 'text-xs text-muted-foreground', text: String(i + 1) }), label])))),
    ]));
  }

  function drawBody() {
    const draw = { overview, members, repos, stack, environments, secrets, tasks, links, activity }[tab] || overview;
    body.replaceChildren(...[].concat(draw()));
  }

  // ---- Overview
  function overview() {
    const rows = [
      ['Client', p.client ? p.client.name : null],
      ['Project Type', p.type ? p.type.name : null],
      ['Engagement', p.engagement ? p.engagement.name : null],
      ['Status', h('span', { className: 'inline-flex flex-wrap items-center gap-1' }, [statusPill(p.status), h('span', { className: 'ml-1 text-xs text-muted-foreground', text: `(${p.statusCategoryLabel})` })])],
      [p.leads.length > 1 ? 'Leads' : 'Lead', p.leads.map((l) => l.fullName).join(', ') || null],
      ['Task Key Prefix', p.taskPrefix],
      ['Start Date', dmy(p.startDate) || null],
      ['End Date', dmy(p.endDate) || null],
      ['Completed On', dmy(p.completedOn) || null],
      ['Description', p.description],
    ];
    return h('div', { className: 'grid grid-cols-3 gap-4 phone:grid-cols-1' }, [
      card({ title: 'Details', body: facts(rows), className: 'col-span-2 phone:col-span-1' }),
      // each environment's type, URL and last deployment (WP4)
      card({ title: 'Where It Runs', body: whereItRuns(envs, p.id) }),
    ]);
  }

  // ---- Members
  function members() {
    const manage = p.me.canManage && can('projects.list', 'edit');
    const rows = p.members.map((m) => h('li', { className: 'flex items-center gap-3 px-4 py-3', dataset: { member: m.username } }, [
      avatar({ person: m }),
      h('span', { className: 'min-w-0 flex-1' }, [
        h('b', { className: 'block truncate text-sm font-medium', text: m.fullName }),
        h('span', { className: 'block truncate text-xs text-muted-foreground', text: `${m.username} · ${m.accountRole}${m.isActive ? '' : ' · Inactive'}` }),
      ]),
      pill(m.role === 'lead' ? 'Lead' : 'Member', m.role === 'lead' ? 'brand' : 'neutral'),
      manage ? button({ icon: 'shield-user', variant: 'ghost', ariaLabel: m.role === 'lead' ? `Make ${m.fullName} a member` : `Make ${m.fullName} a lead`, attrs: { title: m.role === 'lead' ? 'Make Member' : 'Make Lead' }, onClick: () => changeRole(m) }) : null,
      manage ? button({ icon: 'trash-2', variant: 'ghost', ariaLabel: `Remove ${m.fullName}`, onClick: () => removeMember(m) }) : null,
    ]));
    return [
      card({
        title: 'Members',
        padded: false,
        actions: manage ? [button({ label: 'Add Member', icon: 'user-plus', variant: 'primary', onClick: addMember })] : null,
        body: rows.length ? h('ul', { className: 'divide-y divide-border/70' }, rows) : emptyState({ icon: 'users', title: 'No Members Yet' }),
      }),
      h('p', { className: 'mt-3 text-sm text-muted-foreground' }, [
        icon('info', 'icon mr-1 inline'),
        'Only an administrator or the project\'s lead manages members. A member reaches the project\'s dev and staging secrets; production needs a grant.',
        ...(can('vault.offboarding') ? [' When someone leaves, the ', h('a', { href: '#vault/offboarding', className: 'font-medium text-brand hover:underline', text: 'Offboarding Report' }), ' lists every secret they revealed.'] : []),
      ]),
    ];
  }

  function addMember() {
    const taken = new Set(p.members.map((m) => m.id));
    const form = h('form', { className: 'grid gap-4', novalidate: true }, [
      field({ label: 'Person *', control: selectInput({ name: 'userId', options: meta.people.filter((u) => !taken.has(u.id)).map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` })) }) }),
      field({ label: 'Project Role *', control: selectInput({ name: 'role', options: [{ value: 'member', label: 'Member' }, { value: 'lead', label: 'Lead' }], value: 'member', placeholder: null }), hint: 'A lead manages members, links and production secrets. A project may have more than one lead.' }),
    ]);
    const dlg = openDialog({ title: 'Add Member', size: 'sm', body: form });
    const save = button({ label: 'Add Member', icon: 'user-plus', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    async function submit() {
      clearFieldErrors(form);
      const v = (n) => form.querySelector(`[name="${n}"]`).value;
      save.disabled = true;
      try {
        const next = (await api.post(`/api/projects/${p.id}/members`, { userId: v('userId'), role: v('role') })).data;
        const added = next.members.find((m) => String(m.id) === String(v('userId')));
        dlg.close('saved');
        refresh(next);
        toast(`${added ? added.fullName : 'The person'} added as ${v('role') === 'lead' ? 'a lead' : 'a member'}.`);
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not add the member.', 'error');
      }
    }
  }

  async function changeRole(m) {
    const toLead = m.role !== 'lead';
    const ok = await confirmDialog({
      title: toLead ? 'Make Lead' : 'Make Member',
      message: toLead
        ? `Make ${m.fullName} a lead of ${p.name}? A lead manages members, links and production secrets.`
        : `Make ${m.fullName} a member of ${p.name}? They stop managing its members, links and production secrets.`,
      confirmLabel: toLead ? 'Make Lead' : 'Make Member',
      icon: 'shield-user',
    });
    if (!ok) return;
    try {
      refresh((await api.put(`/api/projects/${p.id}/members/${m.id}`, { role: toLead ? 'lead' : 'member' })).data);
      toast(`${m.fullName} is now ${toLead ? 'a lead' : 'a member'}.`);
    } catch (err) {
      toast(err.message || 'Could not change the role.', 'error');
    }
  }

  async function removeMember(m) {
    const ok = await confirmDialog({
      title: 'Remove Member',
      message: `Remove ${m.fullName} from this project? They keep their account; they lose its secrets and any production grant on it.`,
      confirmLabel: 'Remove',
      icon: 'user-minus',
      danger: true,
    });
    if (!ok) return;
    try {
      refresh((await api.del(`/api/projects/${p.id}/members/${m.id}`)).data.project);
      toast(`${m.fullName} removed.`);
      // WP6: what they revealed stays theirs to account for; the Offboarding Report lists it
      if (can('vault.offboarding')) {
        const open = await confirmDialog({
          title: 'Check What They Reached',
          message: `${m.fullName} is off the project. The Offboarding Report lists every secret they revealed, as a checklist of passwords to change. Open it now?`,
          confirmLabel: 'Open Offboarding Report',
          icon: 'user-round-x',
        });
        if (open) window.location.hash = `#vault/offboarding?user=${m.id}`;
      }
    } catch (err) {
      toast(err.message || 'Could not remove the member.', 'error');
    }
  }

  // ---- Repos
  function repos() {
    const edit = p.me.canEdit && can('projects.list', 'edit');
    const rows = p.repos.map((r) => h('li', { className: 'flex items-center gap-3 px-4 py-3', dataset: { repo: r.label } }, [
      h('span', { className: 'flex h-9 w-9 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground' }, icon('git-branch')),
      h('span', { className: 'min-w-0 flex-1' }, [
        h('a', { href: r.url, target: '_blank', rel: 'noopener noreferrer', className: 'block truncate text-sm font-medium text-brand hover:underline', text: noScheme(r.url) }),
        h('span', { className: 'block truncate text-xs text-muted-foreground', text: `${r.label} · ${r.provider}${r.defaultBranch ? ` · default branch ${r.defaultBranch}` : ''}` }),
      ]),
      r.isPrimary ? pill('Primary', 'brand', 'star') : null,
      edit ? button({ icon: 'pencil', variant: 'ghost', ariaLabel: `Edit repo ${r.label}`, onClick: () => repoForm(r) }) : null,
    ]));
    return card({
      title: 'Repos',
      padded: false,
      actions: edit ? [button({ label: 'Add Repo', icon: 'plus', variant: 'primary', onClick: () => repoForm(null) })] : null,
      body: rows.length ? h('ul', { className: 'divide-y divide-border/70' }, rows) : emptyState({ icon: 'git-branch', title: 'No Repos Yet', text: 'Add the repositories this project\'s code lives in.' }),
    });
  }

  async function repoForm(r) {
    let lookups;
    try {
      lookups = await getLookups();
    } catch (err) {
      toast(err.message || 'Could not load the choices.', 'error');
      return;
    }
    const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'URL *', control: textInput({ name: 'url', type: 'url', value: r ? r.url : '', placeholder: 'https://github.com/...', maxlength: '500' }), className: 'col-span-2 phone:col-span-1' }),
      field({ label: 'Label *', control: textInput({ name: 'label', value: r ? r.label : '', placeholder: 'Web app', maxlength: '100' }) }),
      field({ label: 'Provider *', control: selectInput({ name: 'providerId', options: optionsWithHeld(lookups, 'repoProviders', r && r.providerId), value: r ? r.providerId : '' }) }),
      field({ label: 'Default Branch', optional: true, control: textInput({ name: 'defaultBranch', value: r ? r.defaultBranch || '' : 'main', maxlength: '100' }) }),
      h('div', { className: 'flex items-end pb-2' }, toggleInput({ name: 'isPrimary', checked: r ? r.isPrimary : p.repos.length === 0, label: 'Primary repo', disabled: !!(r && r.isPrimary) })),
    ]);
    const dlg = openDialog({ title: r ? 'Edit Repo' : 'Add Repo', size: 'md', body: form, initialFocus: 'input[name="url"]' });
    const save = button({ label: r ? 'Save' : 'Add Repo', icon: r ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
    const del = r ? button({ label: 'Remove', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => remove() }) : null;
    dlg.setFooter([del, button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save].filter(Boolean));
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    async function submit() {
      clearFieldErrors(form);
      const v = (n) => form.querySelector(`[name="${n}"]`);
      const body = { url: v('url').value, label: v('label').value, providerId: v('providerId').value, defaultBranch: v('defaultBranch').value, isPrimary: v('isPrimary').checked };
      save.disabled = true;
      try {
        refresh((r ? await api.put(`/api/projects/${p.id}/repos/${r.id}`, body) : await api.post(`/api/projects/${p.id}/repos`, body)).data);
        dlg.close('saved');
        toast(r ? 'Repo saved.' : 'Repo added.');
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not save the repo.', 'error');
      }
    }
    async function remove() {
      const ok = await confirmDialog({ title: 'Remove Repo', message: `Remove ${r.label} (${noScheme(r.url)}) from this project? The repository itself is not touched.`, confirmLabel: 'Remove', danger: true });
      if (!ok) return;
      try {
        refresh((await api.del(`/api/projects/${p.id}/repos/${r.id}`)).data);
        dlg.close('removed');
        toast('Repo removed.');
      } catch (err) {
        toast(err.message || 'Could not remove the repo.', 'error');
      }
    }
  }

  // ---- Stack
  function stack() {
    const edit = p.me.canEdit && can('projects.list', 'edit');
    const groups = h('div', { className: 'grid grid-cols-4 gap-4 phone:grid-cols-2' }, STACK_GROUPS.map(([key, label]) => {
      const items = p.stack.filter((s) => s.category === key);
      return h('div', {}, [
        h('p', { className: 'mb-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground', text: label }),
        h('div', { className: 'flex flex-wrap gap-1.5' }, items.length ? items.map((s) => pill(s.name, s.color)) : h('span', { className: 'text-sm text-muted-foreground', text: 'N/A' })),
      ]);
    }));
    return card({
      title: 'Stack',
      actions: edit ? [button({ label: 'Edit Stack', icon: 'pencil', onClick: editStack })] : null,
      body: p.stack.length ? groups : emptyState({ icon: 'layers', title: 'No Stack Recorded' }),
    });
  }

  function editStack() {
    const chosen = new Set(p.stack.map((s) => s.id));
    const all = (lookups.techStack || []).concat(p.stack.filter((s) => !(lookups.techStack || []).some((t) => t.id === s.id)));
    const chip = (t) => {
      const b = h('button', { type: 'button', 'aria-pressed': String(chosen.has(t.id)), dataset: { tech: t.code } }, t.name);
      const paint = () => {
        const on = chosen.has(t.id);
        b.setAttribute('aria-pressed', String(on));
        b.className = cx('inline-flex h-8 items-center gap-1 rounded-full px-3 text-sm ring-1 transition-colors phone:h-tap', on ? 'bg-brand text-brand-foreground ring-brand' : 'bg-background ring-input hover:bg-subtle');
      };
      b.addEventListener('click', () => { if (chosen.has(t.id)) chosen.delete(t.id); else chosen.add(t.id); paint(); });
      paint();
      return b;
    };
    const bodyEl = h('div', {}, STACK_GROUPS.map(([key, label]) => [
      h('p', { className: 'mb-2 mt-3 text-2xs font-semibold uppercase tracking-widest text-muted-foreground first:mt-0', text: label }),
      h('div', { className: 'flex flex-wrap gap-2' }, all.filter((t) => t.category === key).map(chip)),
    ]));
    const dlg = openDialog({ title: 'Edit Stack', size: 'md', body: bodyEl });
    const save = button({ label: 'Save', icon: 'check', variant: 'primary', onClick: async () => {
      save.disabled = true;
      try {
        refresh((await api.put(`/api/projects/${p.id}/stack`, { techIds: [...chosen] })).data);
        dlg.close('saved');
        toast('Stack saved.');
      } catch (err) {
        save.disabled = false;
        toast(err.message || 'Could not save the stack.', 'error');
      }
    } });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  }

  // ---- Environments and Deployments (WP4: project-environments.js)
  function environments() {
    return environmentsTab({
      project: p,
      list: envs,
      onChanged: (next) => { envs = next; tabs.setCount('environments', envTotal()); drawStrip(); },
    });
  }

  // ---- Tasks (WP8: project-tasks.js)
  function tasks() {
    return projectTasksTab({ project: p });
  }

  // ---- Secrets (WP6: project-secrets.js)
  function secrets() {
    if (!vault) return card({ body: emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: 'The secrets could not be loaded.' }), padded: false });
    return projectSecretsTab({ project: p, data: vault, onChanged: () => reloadVault() });
  }

  // ---- Links
  function links() {
    const manage = p.me.canManage && can('projects.list', 'edit');
    const rows = p.links.map((l) => h('li', { className: 'flex items-center gap-3 px-4 py-3 text-sm', dataset: { link: l.project.name } }, [
      pill(l.label, 'info'),
      avatar({ project: l.project, size: 'xs' }),
      h('span', { className: 'min-w-0 flex-1' }, [
        h('a', { href: `#projects/${l.project.id}`, className: 'font-medium hover:underline', text: l.project.name }),
        l.notes ? h('span', { className: 'block truncate text-xs text-muted-foreground', text: l.notes }) : null,
      ]),
      manage ? button({ icon: 'trash-2', variant: 'ghost', ariaLabel: `Remove the link to ${l.project.name}`, onClick: () => removeLink(l) }) : null,
    ]));
    return card({
      title: 'Links',
      padded: false,
      actions: manage ? [button({ label: 'Add Link', icon: 'link', variant: 'primary', onClick: addLink })] : null,
      body: rows.length ? h('ul', { className: 'divide-y divide-border/70' }, rows) : emptyState({ icon: 'link', title: 'No Linked Projects', text: 'Link a new phase to the project it extends, or a system to the one it replaces.' }),
    });
  }

  async function addLink() {
    let choices;
    try {
      choices = (await api.get(`/api/projects/${p.id}/link-choices`)).data;
    } catch (err) {
      toast(err.message || 'Could not load the projects.', 'error');
      return;
    }
    const form = h('form', { className: 'grid gap-4', novalidate: true }, [
      field({ label: 'This Project *', control: selectInput({ name: 'type', options: LINK_TYPES, value: 'extends', placeholder: null }) }),
      field({ label: 'Project *', control: selectInput({ name: 'otherId', options: choices.map((c) => ({ value: c.id, label: c.legacy ? `${c.name} (Legacy)` : c.name })) }) }),
      field({ label: 'Notes', optional: true, control: textInput({ name: 'notes', maxlength: '500' }) }),
    ]);
    const dlg = openDialog({ title: 'Add Link', size: 'md', body: form });
    const save = button({ label: 'Add Link', icon: 'link', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    async function submit() {
      clearFieldErrors(form);
      const v = (n) => form.querySelector(`[name="${n}"]`).value;
      save.disabled = true;
      try {
        refresh((await api.post(`/api/projects/${p.id}/links`, { type: v('type'), direction: 'out', otherId: v('otherId'), notes: v('notes') })).data);
        dlg.close('saved');
        toast('Link added.');
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not add the link.', 'error');
      }
    }
  }

  async function removeLink(l) {
    const ok = await confirmDialog({ title: 'Remove Link', message: 'Remove this link between the two projects? Neither project changes.', confirmLabel: 'Remove', icon: 'unlink', danger: true });
    if (!ok) return;
    try {
      refresh((await api.del(`/api/projects/${p.id}/links/${l.id}`)).data);
      toast('Link removed.');
    } catch (err) {
      toast(err.message || 'Could not remove the link.', 'error');
    }
  }

  // ---- Activity: the project's changes in plain words, from the audit trail, 10 a page
  function activity() {
    const list = h('ol', { className: 'relative space-y-4 border-l border-border pl-5', dataset: { activity: '' } });
    const holder = h('div', { className: 'p-4' }, list);
    const pg = pager({ onPage: (n) => load(n) });
    async function load(page) {
      list.replaceChildren(h('li', { className: 'flex items-center gap-2 text-sm text-muted-foreground' }, [icon('loader-circle', 'icon animate-spin'), 'Loading']));
      try {
        const res = await api.get(`/api/projects/${p.id}/activity?page=${page}`);
        list.replaceChildren(...(res.data.length ? res.data.map((a) => h('li', { className: 'relative text-sm' }, [
          h('span', { className: 'absolute -left-[1.6rem] top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-background ring-2 ring-border' }, icon('history', 'icon h-3 w-3 text-muted-foreground')),
          h('span', { className: 'flex items-start gap-2' }, [
            a.performedBy ? avatar({ person: a.performedBy, size: 'xs', className: 'h-6 w-6 text-2xs' }) : null,
            h('span', { className: 'min-w-0' }, [
              h('b', { className: 'font-medium', text: a.performedBy ? a.performedBy.fullName : a.username }),
              ` ${a.text}`,
              h('span', { className: 'block text-xs text-muted-foreground', text: stamp(a.time) }),
            ]),
          ]),
        ])) : [h('li', { className: 'text-sm text-muted-foreground', text: 'No changes recorded yet.' })]));
        pg.update(res.meta);
      } catch (err) {
        list.replaceChildren(h('li', { className: 'text-sm text-error', text: err.message || 'Could not load the activity.' }));
      }
    }
    load(1);
    return [
      h('section', { className: cx(CARD, 'overflow-hidden') }, [
        h('div', { className: 'flex items-center justify-between gap-3 border-b border-border px-4 py-3' }, h('h2', { className: 'text-sm font-semibold', text: 'Activity' })),
        holder,
        pg,
      ]),
      h('p', { className: 'mt-3 text-sm text-muted-foreground', text: 'The project\'s changes in plain words, from the audit trail. Vault, sign-in and role rows never show here.' }),
    ];
  }

  draw();
  return null;
}
