/*
 * Hosting: Servers (with "What runs here"), a server's record, and Domains with expiry pills (amber within 30 days,
 * red within 7 or past). The server sheet and the renewals report are D3's printouts.
 */
const envsOn = (serverId) => ENVS.filter((e) => e.serverId === serverId);

function viewServers() {
  return pageHeader('Servers', 'The VPSs and hosting accounts projects share; their credentials live once, in the vault', `${printBtn('Renewals Report')}${exportBtn('Servers')}${can('hosting.servers', 'add') ? button('New Server', { icon: 'plus', variant: 'primary', act: 'edit-server' }) : ''}`)
    + toolbar({ search: 'Search servers, providers or IPs', count: `${SERVERS.length} servers` })
    + listView({
      act: 'go-server',
      rows: SERVERS.filter((s) => activeFilter('servers') !== 'due30' || daysUntil(s.renewal) <= 30),
      columns: [
        { label: 'Server', w: 'w-[28%]', render: (s) => `<b class="font-semibold">${esc(s.name)}</b><span class="block truncate font-mono text-xs text-muted-foreground">${esc(s.address)}</span>` },
        { label: 'Provider', w: 'w-[22%]', render: (s) => `${esc(s.provider)}<span class="block truncate text-xs text-muted-foreground">${esc(s.os)}</span>` },
        { label: 'What Runs Here', w: 'w-[26%]', render: (s) => { const e = envsOn(s.id).filter((x) => x.lifecycle === 'active'); return `${e.length} ${e.length === 1 ? 'environment' : 'environments'}<span class="block truncate text-xs text-muted-foreground">${esc([...new Set(e.map((x) => projectById(x.projectId).name))].join(', ') || 'Nothing')}</span>`; } },
        { label: 'Renewal', w: 'w-[18%]', render: (s) => expiryPill(s.renewal) },
      ],
      card: (s) => ({ lead: `<span class="flex h-10 w-10 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic('server')}</span>`, title: s.name, sub: `${s.provider} · ${envsOn(s.id).length} environments`, aside: expiryPill(s.renewal) }),
      empty: emptyState('server', 'No Servers Yet', 'Add the VPSs and hosting accounts the projects run on.'),
    });
}

function viewServer({ id }) {
  const s = serverById(Number(id));
  if (!s) return { title: 'Server', html: card(emptyState('server', 'Server Not Found'), { padded: false }) };
  const envs = envsOn(s.id);
  const head = `<div class="mb-4 flex items-start gap-4 phone:flex-col">
    <span class="flex h-14 w-14 flex-none items-center justify-center rounded-2xl bg-gradient-to-br from-brand-fill to-brand-deep text-on-fill shadow-md phone:hidden">${ic('server', 'icon h-7 w-7')}</span>
    <div class="min-w-0 flex-1"><div class="flex flex-wrap items-center gap-2"><h1 class="text-2xl font-bold tracking-tight phone:text-xl">${esc(s.name)}</h1>${expiryPill(s.renewal)}</div><p class="mt-0.5 truncate font-mono text-sm text-muted-foreground">${esc(s.address)}</p></div>
    <div class="flex flex-none flex-wrap gap-2 phone:w-full phone:[&>*]:flex-1">${printBtn(`Server Sheet: ${s.name}`)}${can('hosting.servers', 'edit') ? button('Edit', { icon: 'pencil', variant: 'primary', act: 'edit-server', data: { id: s.id } }) : ''}</div></div>`;
  const runs = envs.length ? `<ul class="divide-y divide-border/70">${envs.map((e) => { const p = projectById(e.projectId); const t = ref('environment-types', e.type); const ld = lastDeploy(e.id); return `<li class="flex items-center gap-3 px-4 py-3 text-sm"><span class="min-w-0 flex-1"><a href="#projects/${p.id}/environments" class="block truncate font-medium hover:underline">${esc(p.name)}</a><span class="block truncate text-xs text-muted-foreground">${esc(e.url)} · ${ld ? `last deployed ${fmt(ld.at)}` : 'never deployed'}</span></span>${pill(t.name, t.color)}${e.lifecycle === 'decommissioned' ? pill('Decommissioned', 'muted') : ''}</li>`; }).join('')}</ul>` : emptyState('layers', 'Nothing Runs Here', 'No environment uses this server.');
  return { title: s.name, back: 'servers', html: head + `<div class="grid grid-cols-5 gap-4 phone:grid-cols-1">
    ${card(facts([['Provider', s.provider], ['IP or Panel URL', s.address], ['Operating System', s.os], ['Renewal Date', fmt(s.renewal)], ['Notes', s.notes]]), { title: 'Details', cls: 'col-span-2 phone:col-span-1' })}
    ${card(runs, { title: 'What Runs Here', padded: false, cls: 'col-span-3 phone:col-span-1' })}
    </div>
    <div class="mt-4">${secretsCard(SECRETS.filter((x) => x.scope.kind === 'server' && x.scope.id === s.id), { title: 'Secrets', scope: { kind: 'server', id: s.id }, note: 'Kept once for every project on this server. Administrators and the leads of projects that run here reach them.' })}</div>` };
}
function openServerForm(id) {
  const s = id ? serverById(Number(id)) : null;
  openDialog({ title: s ? 'Edit Server' : 'New Server', size: 'lg', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
    ${field('Name *', input('name', s ? s.name : '', { placeholder: 'vps-lagos-03' }))}
    ${field('Provider *', input('provider', s ? s.provider : ''))}
    ${field('IP or Panel URL *', input('address', s ? s.address : ''))}
    ${field('Operating System', input('os', s ? s.os : ''), { optional: true })}
    ${field('Renewal Date', input('renewal', s ? fmt(s.renewal) : '', { placeholder: 'dd/mm/yyyy' }), { optional: true, hint: 'Reminders go out 30 and 7 days before.' })}
    ${field('Notes', textarea('notes', s ? s.notes : ''), { optional: true, span: 'col-span-2 phone:col-span-1' })}
    <p class="col-span-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info phone:col-span-1">${ic('info', 'icon mr-1 inline')}No passwords here: add the server's credentials in the vault, scoped to the server.</p>
  </form>`, foot: saveFoot(s ? 'Save' : 'Add Server') });
}

/* ---- Domains ---- */
function viewDomains() {
  const f = activeFilter('domains');
  const rows = DOMAINS.slice().sort((a, b) => a.expiry - b.expiry).filter((x) => !f || daysUntil(x.expiry) <= 30 || (x.ssl && daysUntil(x.ssl) <= 30));
  window.currentFilters = [{ name: 'due', label: 'Expires', options: [{ value: '7', label: 'Within 7 days' }, { value: '30', label: 'Within 30 days' }, { value: 'past', label: 'Expired' }], placeholder: 'Any Time' }];
  return pageHeader('Domains', 'Domain names and the SSL certificates renewed by hand, soonest first', `${printBtn('Renewals Report')}${exportBtn('Domains')}${can('hosting.domains', 'add') ? button('New Domain', { icon: 'plus', variant: 'primary', act: 'edit-domain' }) : ''}`)
    + `<div class="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">${pill('More than 30 days', 'success')}${pill('30 days or less', 'warning', 'clock')}${pill('7 days or less, or expired', 'error', 'clock')}<span>Reminders e-mail the administrators 30 and 7 days before.</span></div>`
    + toolbar({ search: 'Search domains', filters: window.currentFilters, count: `${rows.length} domains` })
    + listView({
      act: 'open-domain',
      idKey: 'name',
      rows,
      columns: [
        { label: 'Domain', w: 'w-[30%]', render: (x) => `<b class="font-semibold">${esc(x.name)}</b><span class="block truncate text-xs text-muted-foreground">${esc(x.registrar)}${x.autoRenew ? ' · auto-renews' : ''}</span>` },
        { label: 'Domain Expiry', w: 'w-[22%]', render: (x) => expiryPill(x.expiry) },
        { label: 'SSL (by Hand)', w: 'w-[22%]', render: (x) => (x.ssl ? expiryPill(x.ssl) : '<span class="text-muted-foreground">Automatic</span>') },
        { label: 'Used By', w: 'w-[20%]', render: (x) => `${x.envIds.length} ${x.envIds.length === 1 ? 'environment' : 'environments'}` },
      ],
      card: (x) => ({ lead: `<span class="flex h-10 w-10 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic('globe')}</span>`, title: x.name, sub: `${x.registrar} · expires ${fmt(x.expiry)}`, aside: expiryPill(x.expiry) }),
      empty: emptyState('globe', 'No Domains Yet'),
    });
}
function openDomain(name) {
  const x = DOMAINS.find((dd) => dd.name === name);
  openDialog({
    title: x.name,
    body: facts([['Registrar', x.registrar], ['Domain Expiry', `${expiryPill(x.expiry)} <span class="ml-1 text-xs text-muted-foreground">${fmt(x.expiry)}</span>`, true], ['Auto-Renew', x.autoRenew ? 'Yes' : 'No'], ['SSL Expiry', x.ssl ? `${expiryPill(x.ssl)} <span class="ml-1 text-xs text-muted-foreground">renewed by hand</span>` : null, true],
      ['Linked Environments', x.envIds.map((id) => { const e = envById(id); return `<a href="#projects/${e.projectId}/environments" data-act="close" class="block text-brand hover:underline">${esc(projectById(e.projectId).name)} · ${esc(ref('environment-types', e.type).name)}</a>`; }).join('') || null, true]]),
    foot: can('hosting.domains', 'edit') ? `${button('Close', { act: 'close' })}${button('Mark Renewed', { icon: 'calendar-check', act: 'demo-save', data: { msg: `${x.name} marked renewed: next expiry set. (Demo)` } })}${button('Edit', { icon: 'pencil', variant: 'primary', act: 'edit-domain', data: { name: x.name } })}` : button('Close', { act: 'close' }),
  });
}
function openDomainForm(name) {
  const x = name ? DOMAINS.find((dd) => dd.name === name) : null;
  openDialog({ title: x ? 'Edit Domain' : 'New Domain', size: 'lg', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
    ${field('Domain *', input('name', x ? x.name : '', { placeholder: 'example.com' }))}
    ${field('Registrar *', input('registrar', x ? x.registrar : ''))}
    ${field('Domain Expiry *', input('expiry', x ? fmt(x.expiry) : '', { placeholder: 'dd/mm/yyyy' }))}
    <div class="flex items-end pb-2">${toggle('auto', x ? x.autoRenew : false, 'Renews automatically')}</div>
    ${field('SSL Expiry', input('ssl', x && x.ssl ? fmt(x.ssl) : '', { placeholder: 'dd/mm/yyyy' }), { optional: true, hint: 'Only for a certificate renewed by hand; leave empty when it renews itself.' })}
    ${field('Linked Environments', select('envs', ENVS.map((e) => ({ value: e.id, label: `${projectById(e.projectId).name} · ${ref('environment-types', e.type).name}` })), '', '-- Choose --'), { optional: true })}
  </form>`, foot: saveFoot(x ? 'Save' : 'Add Domain') });
}
