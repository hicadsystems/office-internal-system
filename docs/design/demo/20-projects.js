/*
 * Work: the dashboard's placeholder, Projects (the list, New Project, the record and its seven tabs, reopening a
 * completed project, a Legacy stub), Clients and their contacts, and Works Done. Print and Export sit where D3's
 * printouts and the exports belong.
 */
const userName = (id) => (userById(id) || { fullName: 'N/A' }).fullName;
const typeName = (code) => ref('project-types', code).name;
const engName = (code) => ref('engagement-types', code).name;
const isLead = (p) => p.leadId === me().id;
const canEditProject = (p) => state.role === 'Administrator' || isLead(p) || p.memberIds.includes(me().id);
const canManageProject = (p) => state.role === 'Administrator' || isLead(p);

/* ---- Print and Export: where the printouts (D3, built by P1) and the exports (WP12) belong ---- */
const printBtn = (what) => button('Print', { icon: 'printer', variant: 'blue', act: 'print', data: { what } });
const exportBtn = (what) => button('Export', { icon: 'file-spreadsheet', act: 'export', data: { what } });
function openPrintPreview(what) {
  openDialog({
    title: what,
    size: 'xl',
    body: `<div class="-mx-5 -my-4 flex h-[70vh] items-center justify-center bg-muted p-6 phone:h-[60vh]">
      <div class="flex h-full max-h-[34rem] w-full max-w-md flex-col gap-3 rounded-sm bg-paper p-6 text-foreground shadow-pop">
        <div class="flex items-center gap-3 border-b border-border pb-3"><img src="__LOGO__" alt="" class="h-9 w-9" /><div><b class="block text-sm">${esc(what)}</b><span class="block text-2xs text-muted-foreground">Printed ${fmt(TODAY)} by ${esc(me().fullName)}</span></div></div>
        <div class="grid flex-1 content-start gap-2">${Array.from({ length: 9 }, (_, i) => `<div class="h-2.5 rounded bg-muted ${i % 3 === 2 ? 'w-2/3' : 'w-full'}"></div>`).join('')}</div>
        <p class="text-center text-2xs text-muted-foreground">The page itself is D3's printout design; P1 makes the PDF. Page 1 of 1</p>
      </div></div>`,
    foot: `${button('Close', { act: 'close' })}${button('Download PDF', { icon: 'download', act: 'demo-save', data: { msg: 'PDF downloaded. (Demo)' } })}${button('Print', { icon: 'printer', variant: 'blue', act: 'demo-save', data: { msg: 'Sent to the printer. (Demo)' } })}`,
  });
}

/* ---- the dashboard: WP12 designs its tiles; D1 shows where they sit ---- */
function viewDashboard() {
  const active = PROJECTS.filter((p) => statusOf(p).category === 'active').length;
  const due = DOMAINS.filter((x) => daysUntil(x.expiry) <= 30).length + SERVERS.filter((s) => daysUntil(s.renewal) <= 30).length;
  const tile = (label, value, icon, foot, href) => `<a href="#${href}" class="${CARD} relative block overflow-hidden p-4 transition-all hover:-translate-y-0.5 hover:shadow-card-hover">
    <span class="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-fill to-brand-deep text-on-fill shadow-md">${ic(icon, 'icon h-5 w-5')}</span>
    <span class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">${esc(label)}</span>
    <b class="mt-1 block text-3xl font-bold">${state.data === 'normal' ? value : state.data === 'empty' ? '0' : '--'}</b>
    <span class="mt-2 block text-xs text-muted-foreground">${esc(foot)}</span></a>`;
  return pageHeader(`Good morning, ${me().fullName.split(' ')[0]}`, `${fmt(TODAY)} · The office at a glance`, can('projects.list', 'add') ? button('New Project', { icon: 'plus', variant: 'primary', href: '#projects/new' }) : '')
    + `<div class="grid grid-cols-4 gap-4 phone:grid-cols-2 phone:gap-3">
      ${tile('Active Projects', String(active), 'folder-kanban', `${PROJECTS.length} projects in all`, 'projects')}
      ${tile('Renewals Due', String(due), 'calendar-clock', 'Domains, SSL and servers in 30 days', 'domains')}
      ${tile('Deployments', String(DEPLOYS.filter((x) => TODAY - x.at < 7 * 86400000).length), 'rocket', 'In the last 7 days', 'projects/1/environments')}
      ${tile('Works Done', String(PROJECTS.filter((p) => statusOf(p).category === 'completed').length), 'circle-check', 'Completed projects', 'works-done')}
    </div>`
    + `<div class="mt-4 grid grid-cols-5 gap-4 phone:grid-cols-1">
      ${card(dataState(`<ul class="divide-y divide-border/70">${DEPLOYS.slice().sort((a, b) => b.at - a.at).slice(0, 5).map((x) => { const e = envById(x.envId); const p = projectById(e.projectId); const st = ref('deployment-statuses', x.status); return `<li class="flex items-center gap-3 px-4 py-2.5 text-sm"><span class="flex h-8 w-8 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic('rocket')}</span><span class="min-w-0 flex-1"><a href="#projects/${p.id}/environments" class="block truncate font-medium hover:underline">${esc(p.name)} · ${esc(ref('environment-types', e.type).name)}</a><span class="block truncate text-xs text-muted-foreground">${esc(x.version)} · ${fmtTime(x.at)} · ${esc(userName(x.by))}</span></span>${pill(st.name, st.color)}</li>`; }).join('')}</ul>`, emptyState('rocket', 'No Deployments Yet')), { title: 'Recent Deployments', padded: false, cls: 'col-span-3 phone:col-span-1' })}
      ${card(dataState(`<ul class="divide-y divide-border/70">${[...DOMAINS.map((x) => [x.name, 'Domain', x.expiry]), ...DOMAINS.filter((x) => x.ssl).map((x) => [x.name, 'SSL (by hand)', x.ssl]), ...SERVERS.map((s) => [s.name, 'Server', s.renewal])].sort((a, b) => a[2] - b[2]).slice(0, 5).map(([n, k, dt]) => `<li class="flex items-center gap-3 px-4 py-2.5 text-sm"><span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(n)}</b><span class="block text-xs text-muted-foreground">${esc(k)}</span></span>${expiryPill(dt)}</li>`).join('')}</ul>`, emptyState('calendar-check', 'Nothing Due')), { title: 'Renewals', padded: false, cls: 'col-span-2 phone:col-span-1', actions: button('All Domains', { variant: 'ghost', href: '#domains' }) })}
    </div>
    <p class="mt-4 text-xs text-muted-foreground">The dashboard's tiles are WP12's; this shows the shell around them with D1's look.</p>`;
}

/* ---- Projects ---- */
function viewProjects() {
  const opts = (slug) => STATIC.find((t) => t.slug === slug).rows.filter((r) => r.active).map((r) => ({ value: r.code, label: r.name }));
  const filters = [
    { name: 'status', label: 'Status', options: opts('project-statuses'), placeholder: 'All Statuses' },
    { name: 'client', label: 'Client', options: CLIENTS.map((c) => ({ value: c.id, label: c.name })), placeholder: 'All Clients' },
    { name: 'type', label: 'Type', options: opts('project-types'), placeholder: 'All Types' },
    { name: 'lead', label: 'Lead', options: USERS.filter((u) => u.active).map((u) => ({ value: u.id, label: u.fullName })), placeholder: 'All Leads' },
  ];
  window.currentFilters = filters;
  const rows = PROJECTS.filter((p) => statusOf(p).category !== 'legacy');
  const actions = [can('projects.list', 'add') ? `<span class="phone:hidden">${button('New Project', { icon: 'plus', variant: 'primary', act: 'new-project' })}</span>` : '', exportBtn('Projects')].join('');
  return pageHeader('Projects', 'Every project from planned to delivered; Works Done lists the completed ones', actions)
    + toolbar({ search: 'Search projects', filters, count: `${rows.length} projects` })
    + listView({
      act: 'open-project',
      rows,
      columns: [
        { label: 'Project', w: 'w-[34%]', render: (p) => `<b class="block truncate font-semibold">${esc(p.name)}</b><span class="block truncate text-xs text-muted-foreground">${esc(p.prefix)} · ${esc(typeName(p.type))}</span>` },
        { label: 'Client', w: 'w-[24%]', render: (p) => esc(clientById(p.clientId).name), cls: 'text-muted-foreground' },
        { label: 'Lead', w: 'w-[20%]', render: (p) => `<span class="flex items-center gap-2">${avatar(userName(p.leadId), 'h-6 w-6 text-2xs')}<span class="truncate">${esc(userName(p.leadId))}</span></span>` },
        { label: 'Status', w: 'w-[16%]', render: statusPill },
      ],
      card: (p) => ({ title: p.name, sub: `${clientById(p.clientId).name} · ${userName(p.leadId)}`, aside: statusPill(p) }),
      empty: emptyState('folder-kanban', 'No Projects Yet', 'A project is one record from start to delivery.', can('projects.list', 'add') ? button('New Project', { icon: 'plus', variant: 'primary', act: 'new-project' }) : ''),
    })
    + `<p class="mt-3 text-sm text-muted-foreground">Legacy stubs (old systems kept on record) are listed with a filter: <a href="#projects/11" class="font-medium text-brand hover:underline">Old Payroll (Access)</a>.</p>`;
}

function projectForm(p = null) {
  const opts = (slug) => STATIC.find((t) => t.slug === slug).rows.filter((r) => r.active).map((r) => ({ value: r.code, label: r.name }));
  return `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
    ${field('Name *', input('name', p ? p.name : '', { placeholder: 'e.g. Fleet Tracker' }), { span: 'col-span-2 phone:col-span-1' })}
    ${field('Client *', select('client', CLIENTS.map((c) => ({ value: c.id, label: c.name })), p ? p.clientId : ''))}
    ${field('Task Key Prefix *', input('prefix', p ? p.prefix : '', { placeholder: 'FLT', attrs: 'maxlength="6" autocapitalize="characters"' }), { hint: '2 to 6 capital letters, unique: tasks become FLT-1, FLT-2 ...' })}
    ${field('Project Type *', select('type', opts('project-types'), p ? p.type : ''))}
    ${field('Engagement Type *', select('engagement', opts('engagement-types'), p ? p.engagement : ''))}
    ${field('Status *', select('status', opts('project-statuses'), p ? p.status : 'PLANNED', null))}
    ${field('Lead *', select('lead', USERS.filter((u) => u.active).map((u) => ({ value: u.id, label: u.fullName })), p ? p.leadId : ''), { hint: 'The lead manages members, links and production secrets.' })}
    ${field('Start Date', input('start', p && p.start ? fmt(p.start) : '', { placeholder: 'dd/mm/yyyy', attrs: 'inputmode="numeric" maxlength="10"' }), { optional: true })}
    ${field('End Date', input('end', p && p.end ? fmt(p.end) : '', { placeholder: 'dd/mm/yyyy', attrs: 'inputmode="numeric" maxlength="10"' }), { optional: true })}
    ${field('Description', textarea('description', p ? p.description : ''), { optional: true, span: 'col-span-2 phone:col-span-1' })}
  </form>`;
}
function openNewProject() {
  openDialog({ title: 'New Project', size: 'lg', body: projectForm(), foot: saveFoot('Add Project', { icon: 'plus' }), onClose: () => { if (currentPath() === 'projects/new') location.hash = '#projects'; } });
}

const PROJECT_TABS = [['overview', 'Overview'], ['members', 'Members'], ['repos', 'Repos'], ['stack', 'Stack'], ['environments', 'Environments and Deployments'], ['secrets', 'Secrets'], ['tasks', 'Tasks'], ['links', 'Links'], ['activity', 'Activity']];
function viewProject({ id, tab = 'overview' }) {
  const p = projectById(Number(id));
  if (!p) return { title: 'Project', html: card(emptyState('folder-kanban', 'Project Not Found'), { padded: false }) };
  const s = statusOf(p);
  const completed = s.category === 'completed';
  const legacy = s.category === 'legacy';
  const actions = [
    printBtn(`Project Sheet: ${p.name}`),
    canEditProject(p) ? button('Edit', { icon: 'pencil', variant: 'primary', act: 'edit-project', data: { id: p.id } }) : '',
    completed && canManageProject(p) ? button('Reopen', { icon: 'rotate-ccw', act: 'reopen-project', data: { id: p.id } }) : '',
  ].join('');
  const head = `<div class="mb-4 flex items-start gap-4 phone:flex-col">
      <span class="flex h-14 w-14 flex-none items-center justify-center rounded-2xl bg-gradient-to-br from-brand-fill to-brand-deep text-lg font-bold text-on-fill shadow-md phone:hidden">${esc(p.prefix.slice(0, 3))}</span>
      <div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-2"><h1 class="text-2xl font-bold tracking-tight phone:text-xl">${esc(p.name)}</h1>${pill(s.name, s.color)}${legacy ? pill('Legacy stub', 'muted', 'archive') : ''}</div>
      <p class="mt-0.5 text-sm text-muted-foreground"><a href="#clients" class="hover:underline">${esc(clientById(p.clientId).name)}</a> · ${esc(typeName(p.type))} · Lead ${esc(userName(p.leadId))}</p></div>
      <div class="flex flex-none flex-wrap gap-2 phone:w-full phone:[&>*]:flex-1">${actions}</div></div>`;
  const envs = ENVS.filter((e) => e.projectId === p.id);
  const counts = { members: p.memberIds.length + 1, repos: REPOS.filter((r) => r.projectId === p.id).length, stack: (STACK[p.id] || []).length, environments: envs.length, secrets: SECRETS.filter((x) => projectOfSecret(x) === p).length, tasks: TASKS.filter((t) => t.projectId === p.id).length, links: LINKS.filter((l) => l.from === p.id || l.to === p.id).length };
  const tabs = tabsBar(PROJECT_TABS.map(([k, l]) => [k, l, counts[k]]), tab, `projects/${p.id}`);
  const body = ({ overview: projectOverview, members: projectMembers, repos: projectRepos, stack: projectStack, environments: projectEnvironments, secrets: projectSecrets, tasks: projectTasks, links: projectLinks, activity: projectActivity }[tab] || projectOverview)(p);
  return { title: p.name, back: 'projects', html: head + (legacy ? `<div class="mb-4 flex items-start gap-2 rounded-card border border-border bg-subtle px-4 py-3 text-sm text-muted-foreground">${ic('archive', 'icon mt-0.5 flex-none')}<span>A legacy stub: an old system kept on record for its server, files and secrets. Reports ignore it; it has no tasks or dates.</span></div>` : '') + tabs + body };
}

function projectOverview(p) {
  const s = statusOf(p);
  return `<div class="grid grid-cols-3 gap-4 phone:grid-cols-1">
    ${card(facts([
      ['Client', clientById(p.clientId).name], ['Project Type', typeName(p.type)], ['Engagement', engName(p.engagement)], ['Status', `${pill(s.name, s.color)} <span class="ml-1 text-xs text-muted-foreground">(${esc(CATEGORY_LABEL[s.category])})</span>`, true],
      ['Lead', userName(p.leadId)], ['Task Key Prefix', p.prefix], ['Start Date', p.start ? fmt(p.start) : null], ['End Date', p.end ? fmt(p.end) : null],
      ['Completed On', p.completed ? fmt(p.completed) : null], ['Description', p.description],
    ]), { title: 'Details', cls: 'col-span-2 phone:col-span-1' })}
    ${card(`<ul class="space-y-3 text-sm">${ENVS.filter((e) => e.projectId === p.id).map((e) => { const t = ref('environment-types', e.type); const ld = lastDeploy(e.id); return `<li><div class="flex items-center gap-2">${pill(t.name, t.color)}${e.lifecycle === 'decommissioned' ? pill('Decommissioned', 'muted') : ''}</div><a href="${esc(e.url)}" class="mt-1 block truncate font-medium text-brand hover:underline" target="_blank" rel="noopener">${esc(e.url)}</a><span class="block text-xs text-muted-foreground">${ld ? `Last deployed ${fmtTime(ld.at)}` : 'Never deployed'}</span></li>`; }).join('') || '<li class="text-muted-foreground">No environments yet.</li>'}</ul>`, { title: 'Where It Runs' })}
  </div>`;
}
function projectMembers(p) {
  const rows = [{ id: p.leadId, role: 'Lead' }, ...p.memberIds.map((id) => ({ id, role: 'Member' }))];
  return card(`<ul class="divide-y divide-border/70">${rows.map((r) => { const u = userById(r.id); return `<li class="flex items-center gap-3 px-4 py-3">${avatar(u.fullName)}<span class="min-w-0 flex-1"><b class="block truncate text-sm font-medium">${esc(u.fullName)}</b><span class="block truncate text-xs text-muted-foreground">${esc(u.username)} · ${esc(u.role)}</span></span>${pill(r.role, r.role === 'Lead' ? 'brand' : 'neutral')}${canManageProject(p) && r.role !== 'Lead' ? button('', { icon: 'trash-2', variant: 'ghost', aria: `Remove ${u.fullName}`, act: 'remove-member', data: { name: u.fullName } }) : ''}</li>`; }).join('')}</ul>`,
    { title: 'Members', padded: false, actions: canManageProject(p) ? button('Add Member', { icon: 'user-plus', variant: 'primary', act: 'add-member' }) : '' })
    + `<p class="mt-3 text-sm text-muted-foreground">${ic('info', 'icon mr-1 inline')}Only an administrator or the project's lead manages members. A member reaches the project's dev and staging secrets; production needs a grant (the vault, D2).</p>`;
}
function projectRepos(p) {
  const rows = REPOS.filter((r) => r.projectId === p.id);
  return card(rows.length ? `<ul class="divide-y divide-border/70">${rows.map((r) => `<li class="flex items-center gap-3 px-4 py-3"><span class="flex h-9 w-9 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic('git-branch')}</span><span class="min-w-0 flex-1"><a href="${esc(r.url)}" target="_blank" rel="noopener" class="block truncate text-sm font-medium text-brand hover:underline">${esc(r.url.replace('https://', ''))}</a><span class="block truncate text-xs text-muted-foreground">${esc(r.label)} · ${esc(r.provider)} · default branch ${esc(r.branch)}</span></span>${r.primary ? pill('Primary', 'brand', 'star') : ''}${canEditProject(p) ? button('', { icon: 'pencil', variant: 'ghost', aria: 'Edit repo', act: 'edit-repo' }) : ''}</li>`).join('')}</ul>` : emptyState('git-branch', 'No Repos Yet', 'Add the repositories this project\'s code lives in.'),
    { title: 'Repos', padded: false, actions: canEditProject(p) ? button('Add Repo', { icon: 'plus', variant: 'primary', act: 'edit-repo' }) : '' });
}
function projectStack(p) {
  const codes = STACK[p.id] || [];
  const groups = ['frontend', 'backend', 'database', 'hosting'];
  return card(codes.length ? `<div class="grid grid-cols-4 gap-4 phone:grid-cols-2">${groups.map((g) => `<div><p class="mb-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">${CATEGORY_LABEL[g]}</p><div class="flex flex-wrap gap-1.5">${codes.map((c) => ref('tech-stack', c)).filter((t) => t.category === g).map((t) => pill(t.name, t.color)).join('') || '<span class="text-sm text-muted-foreground">N/A</span>'}</div></div>`).join('')}</div>` : emptyState('layers', 'No Stack Recorded'),
    { title: 'Stack', actions: canEditProject(p) ? button('Edit Stack', { icon: 'pencil', act: 'edit-stack' }) : '' });
}
function projectEnvironments(p) {
  const envs = ENVS.filter((e) => e.projectId === p.id);
  const envCard = (e) => {
    const t = ref('environment-types', e.type);
    const hist = DEPLOYS.filter((x) => x.envId === e.id).sort((a, b) => b.at - a.at);
    return `<section class="${CARD} overflow-hidden">
      <header class="flex flex-wrap items-center gap-2 border-b border-border/60 px-4 py-3">${pill(t.name, t.color)}${t.production ? pill('Production', 'error', 'shield') : ''}${e.lifecycle === 'decommissioned' ? pill('Decommissioned', 'muted') : pill('Active', 'success')}
        <a href="${esc(e.url)}" target="_blank" rel="noopener" class="min-w-0 flex-1 truncate text-sm font-medium text-brand hover:underline">${esc(e.url)}</a>
        <a href="#servers/${e.serverId}" class="text-xs text-muted-foreground hover:underline">${ic('server', 'icon mr-1 inline h-3.5 w-3.5')}${esc(serverById(e.serverId).name)}</a>
        ${can('hosting.deployments', 'add') && e.lifecycle === 'active' ? button('Log Deployment', { icon: 'rocket', variant: 'primary', act: 'log-deploy', data: { env: e.id } }) : ''}</header>
      ${hist.length ? `<ol class="divide-y divide-border/70">${hist.map((x, i) => { const st = ref('deployment-statuses', x.status); return `<li class="flex items-start gap-3 px-4 py-2.5 text-sm"><span class="mt-1.5 h-2 w-2 flex-none rounded-full ${i === 0 ? 'bg-brand' : 'bg-border'}"></span><span class="min-w-0 flex-1"><b class="font-medium">${esc(x.version)}</b>${i === 0 ? ` <span class="text-xs text-muted-foreground">(last deployment)</span>` : ''}<span class="block text-xs text-muted-foreground">${fmtTime(x.at)} · ${esc(userName(x.by))}${x.notes ? ` · ${esc(x.notes)}` : ''}</span></span>${pill(st.name, st.color)}</li>`; }).join('')}</ol>` : `<p class="px-4 py-4 text-sm text-muted-foreground">Never deployed.</p>`}
    </section>`;
  };
  return `<div class="mb-3 flex flex-wrap items-center gap-2"><p class="min-w-0 flex-1 text-sm text-muted-foreground">Type, lifecycle and last deployment are three things: the type says live or staging, the lifecycle active or decommissioned, and the last deployment is the newest row of its history (append-only).</p>${canManageProject(p) ? button('Add Environment', { icon: 'plus', act: 'add-env' }) : ''}</div>`
    + (envs.length ? `<div class="grid gap-4">${envs.map(envCard).join('')}</div>` : card(emptyState('layers', 'No Environments Yet', 'Add where this project runs: production, staging, development.'), { padded: false }));
}
function projectLinks(p) {
  const rows = LINKS.filter((l) => l.from === p.id || l.to === p.id);
  const verb = (l) => (l.from === p.id ? { replaces: 'Replaces', extends: 'Extends', migrated: 'Migrated from' }[l.type] : { replaces: 'Replaced by', extends: 'Extended by', migrated: 'Migrated to' }[l.type]);
  return card(rows.length ? `<ul class="divide-y divide-border/70">${rows.map((l) => { const other = projectById(l.from === p.id ? l.to : l.from); return `<li class="flex items-center gap-3 px-4 py-3 text-sm">${pill(verb(l), 'info')}<span class="min-w-0 flex-1"><a href="#projects/${other.id}" class="font-medium hover:underline">${esc(other.name)}</a>${l.notes ? `<span class="block text-xs text-muted-foreground">${esc(l.notes)}</span>` : ''}</span>${canManageProject(p) ? button('', { icon: 'trash-2', variant: 'ghost', aria: 'Remove link', act: 'remove-link' }) : ''}</li>`; }).join('')}</ul>` : emptyState('link', 'No Linked Projects', 'Link a new phase to the project it extends, or a system to the one it replaces.'),
    { title: 'Links', padded: false, actions: canManageProject(p) ? button('Add Link', { icon: 'link', variant: 'primary', act: 'add-link' }) : '' });
}
function projectActivity(p) {
  const items = [
    [new Date(2026, 11, 9, 16, 20), 'Adaeze Okonkwo', 'changed the status from In Progress to In QA'],
    [new Date(2026, 11, 8, 16, 0), 'Musa Abdullahi', 'logged a deployment to Staging: v0.9.0'],
    [new Date(2026, 11, 2, 10, 14), 'Adaeze Okonkwo', 'added Ifeoma Nwachukwu as a member'],
    [new Date(2026, 7, 10, 9, 0), 'Adaeze Okonkwo', `created the project ${p.name}`],
  ];
  return card(`<ol class="relative space-y-4 border-l border-border pl-5">${items.map(([at, who, what]) => `<li class="relative text-sm"><span class="absolute -left-[1.6rem] top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-background ring-2 ring-border">${ic('history', 'icon h-3 w-3 text-muted-foreground')}</span><b class="font-medium">${esc(who)}</b> ${esc(what)}<span class="block text-xs text-muted-foreground">${fmtTime(at)}</span></li>`).join('')}</ol>`, { title: 'Activity' })
    + `<p class="mt-3 text-sm text-muted-foreground">The project's changes in plain words, from the audit trail. Vault, sign-in and role rows never show here.</p>`;
}

function openLogDeployment(envId) {
  const e = envById(Number(envId));
  const p = projectById(e.projectId);
  const t = ref('environment-types', e.type);
  openDialog({
    title: 'Log Deployment',
    body: `<div class="mb-4 rounded-card bg-subtle px-3.5 py-2.5 text-sm"><b>${esc(p.name)}</b> · ${esc(t.name)}<span class="block truncate text-xs text-muted-foreground">${esc(e.url)}</span></div>
      <form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
        ${field('Commit or Version *', input('version', '', { placeholder: 'v2.15.0 or a1c9e3f' }), { span: 'col-span-2 phone:col-span-1' })}
        ${field('Deployed At *', input('at', fmtTime(TODAY).replace('00:00', '10:30'), { placeholder: 'dd/mm/yyyy hh:mm' }))}
        ${field('Status *', select('status', STATIC.find((x) => x.slug === 'deployment-statuses').rows.map((r) => ({ value: r.code, label: r.name })), 'OK', null))}
        ${field('Notes', textarea('notes', '', 2), { optional: true, span: 'col-span-2 phone:col-span-1' })}
      </form>
      <p class="mt-3 text-xs text-muted-foreground">Deployed by ${esc(me().fullName)}. The history is append-only: a mistake is corrected by logging another row.</p>`,
    foot: saveFoot('Log Deployment', { icon: 'rocket', act: 'demo-save' }),
  });
}

/* ---- Clients ---- */
function viewClients() {
  return pageHeader('Clients', 'The companies we build for, and who to talk to there', can('projects.clients', 'add') ? button('New Client', { icon: 'plus', variant: 'primary', act: 'edit-client' }) : '')
    + toolbar({ search: 'Search clients', count: `${CLIENTS.length} clients` })
    + listView({
      act: 'open-client',
      rows: CLIENTS,
      columns: [
        { label: 'Client', w: 'w-[36%]', render: (c) => `<b class="font-semibold">${esc(c.name)}</b>` },
        { label: 'Main Contact', w: 'w-[30%]', render: (c) => (c.contacts[0] ? `${esc(c.contacts[0].name)}<span class="block truncate text-xs text-muted-foreground">${esc(c.contacts[0].role)}</span>` : '<span class="text-muted-foreground">-</span>') },
        { label: 'Projects', w: 'w-[16%]', render: (c) => String(PROJECTS.filter((p) => p.clientId === c.id).length), right: true },
        { label: 'Active', w: 'w-[12%]', render: (c) => String(PROJECTS.filter((p) => p.clientId === c.id && statusOf(p).category === 'active').length), right: true },
      ],
      card: (c) => ({ lead: `<span class="flex h-10 w-10 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic('building-2')}</span>`, title: c.name, sub: `${PROJECTS.filter((p) => p.clientId === c.id).length} projects${c.contacts[0] ? ` · ${c.contacts[0].name}` : ''}` }),
      empty: emptyState('building-2', 'No Clients Yet', 'Add a client before its first project.'),
    });
}
function openClient(id) {
  const c = clientById(Number(id));
  const projects = PROJECTS.filter((p) => p.clientId === c.id);
  openDialog({
    title: c.name,
    size: 'lg',
    body: `${facts([['Notes', c.notes], ['Projects', projects.map((p) => `<a href="#projects/${p.id}" data-act="close" class="mr-2 inline-flex items-center gap-1 text-brand hover:underline">${esc(p.name)}</a>`).join('') || null, true]])}
      <div class="mt-4 flex items-center justify-between"><h3 class="text-sm font-semibold">Contacts</h3>${can('projects.clients', 'edit') ? button('Add Contact', { icon: 'user-plus', act: 'add-contact' }) : ''}</div>
      ${c.contacts.length ? `<ul class="mt-2 grid grid-cols-2 gap-3 phone:grid-cols-1">${c.contacts.map((x) => `<li class="rounded-card border border-border/70 p-3 text-sm"><div class="flex items-center gap-2">${avatar(x.name, 'h-8 w-8 text-2xs')}<span class="min-w-0"><b class="block truncate">${esc(x.name)}</b><span class="block truncate text-xs text-muted-foreground">${esc(x.role)}</span></span></div><div class="mt-2 space-y-1 text-xs"><a href="mailto:${esc(x.email)}" class="flex items-center gap-1.5 text-brand hover:underline">${ic('mail', 'icon h-3.5 w-3.5')}${esc(x.email)}</a>${x.phone ? `<span class="flex items-center gap-1.5 text-muted-foreground">${ic('phone', 'icon h-3.5 w-3.5')}${esc(x.phone)}</span>` : ''}</div></li>`).join('')}</ul>` : `<div class="mt-2 rounded-card border border-dashed border-border">${emptyState('users', 'No Contacts Yet')}</div>`}`,
    foot: can('projects.clients', 'edit') ? `${can('projects.clients', 'delete') ? button('Delete', { icon: 'trash-2', variant: 'ghost', act: 'delete-client', data: { name: c.name }, cls: 'text-destructive mr-auto phone:mr-0' }) : ''}${button('Close', { act: 'close' })}${button('Edit', { icon: 'pencil', variant: 'primary', act: 'edit-client', data: { id: c.id } })}` : button('Close', { act: 'close' }),
  });
}
function openClientForm(id) {
  const c = id ? clientById(Number(id)) : null;
  openDialog({ title: c ? 'Edit Client' : 'New Client', body: `<form class="grid gap-4" novalidate>${field('Name *', input('name', c ? c.name : ''))}${field('Notes', textarea('notes', c ? c.notes : ''), { optional: true })}</form>`, foot: saveFoot(c ? 'Save' : 'Add Client') });
}

/* ---- Works Done: projects in the Completed category, newest first ---- */
function viewWorksDone() {
  const rows = PROJECTS.filter((p) => statusOf(p).category === 'completed').sort((a, b) => b.completed - a.completed);
  const filters = [
    { name: 'year', label: 'Year', options: ['2026', '2025'], placeholder: 'All Years' },
    { name: 'client', label: 'Client', options: CLIENTS.map((c) => ({ value: c.id, label: c.name })), placeholder: 'All Clients' },
    { name: 'type', label: 'Type', options: STATIC.find((t) => t.slug === 'project-types').rows.map((r) => ({ value: r.code, label: r.name })), placeholder: 'All Types' },
  ];
  window.currentFilters = filters;
  return pageHeader('Works Done', 'Every completed project, newest first: the list we show prospective clients', `${printBtn('Works Done Report')}${exportBtn('Works Done')}`)
    + toolbar({ search: 'Search works done', filters, count: `${rows.length} projects` })
    + listView({
      act: 'open-project',
      rows,
      columns: [
        { label: 'Project', w: 'w-[34%]', render: (p) => `<b class="font-semibold">${esc(p.name)}</b><span class="block truncate text-xs text-muted-foreground">${esc(p.description)}</span>` },
        { label: 'Client', w: 'w-[26%]', render: (p) => esc(clientById(p.clientId).name), cls: 'text-muted-foreground' },
        { label: 'Type', w: 'w-[18%]', render: (p) => esc(typeName(p.type)) },
        { label: 'Completed', w: 'w-[16%]', render: (p) => fmt(p.completed) },
      ],
      card: (p) => ({ title: p.name, sub: `${clientById(p.clientId).name} · ${fmt(p.completed)}`, aside: pill(typeName(p.type), 'brand') }),
      empty: emptyState('circle-check', 'No Completed Projects', 'A project appears here when its status enters the Completed category.'),
    });
}
