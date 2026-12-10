/*
 * The vault (D2): secrets by scope (a project's Secrets tab, an environment's within it, a server's, Company Secrets for
 * administrators), the masked list (label, type, scope, last rotated: never a value), Add and Edit per template, the
 * re-authentication dialog, the revealed value in the secret's dialog with Copy (closing forgets it), Mark Rotated,
 * Wipe, Grants, the "not allowed" state for a production secret, and the offboarding report.
 */
let reauthAt = null; // when the person last confirmed it is them (the app keeps this on the session, 15 minutes)
const freshReauth = () => reauthAt && (Date.now() - reauthAt) < 15 * 60 * 1000;
const typePill = (sec) => pill(TEMPLATES[sec.type].label, 'neutral', TEMPLATES[sec.type].icon);
const DOTS = '<span class="font-mono tracking-[0.3em] text-muted-foreground" aria-label="Hidden">••••••••</span>';

/** One row of a masked list: never a value. */
function secretRow(sec) {
  const ok = reaches(sec);
  const prod = isProdSecret(sec);
  const wiped = !!sec.wiped;
  return `<li class="flex items-center gap-3 px-4 py-3 ${ok && !wiped ? 'cursor-pointer hover:bg-subtle' : ''}" ${ok && !wiped ? `data-act="open-secret" data-id="${sec.id}" tabindex="0" role="button"` : ''}>
    <span class="flex h-9 w-9 flex-none items-center justify-center rounded-ctl ${ok ? 'bg-muted text-muted-foreground' : 'bg-error-soft text-error'}">${ic(ok ? TEMPLATES[sec.type].icon : 'lock')}</span>
    <span class="min-w-0 flex-1"><b class="block truncate text-sm font-medium ${wiped ? 'text-muted-foreground line-through' : ''}">${esc(sec.label)}</b>
      <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"><span>${esc(scopeLabel(sec))}</span>${prod ? pill('Production', 'error', 'shield') : ''}<span class="phone:hidden">${typePill(sec)}</span></span></span>
    <span class="flex-none text-right text-xs phone:hidden">${wiped ? pill(`Wiped ${fmt(sec.wiped)}`, 'muted') : ok ? `<span class="block text-muted-foreground">Last rotated</span>${pill(fmt(sec.rotated), rotationTone(sec.rotated))}` : ''}</span>
    ${ok ? (wiped ? '' : ic('chevron-right', 'icon flex-none text-muted-foreground')) : `<span class="flex-none">${pill('Not allowed', 'error', 'lock')}</span>`}
  </li>`;
}
/** A masked list of secrets in a card, with Add when the person may add here. */
function secretsCard(list, { title = 'Secrets', scope = null, note = '' } = {}) {
  // adding needs the grant and a place the person reaches: an administrator anywhere; a project's lead or member on the project and its environments
  const scopeProject = scope && (scope.kind === 'project' ? projectById(scope.id) : scope.kind === 'environment' ? projectById(envById(scope.id).projectId) : null);
  const canAdd = scope && (scope.kind === 'company' ? can('vault.company', 'add') : can('vault.secrets', 'add'))
    && (state.role === 'Administrator' || (scopeProject && (scopeProject.leadId === me().id
      || (scopeProject.memberIds.includes(me().id) && !(scope.kind === 'environment' && ref('environment-types', envById(scope.id).type).production)))));
  const body = dataState(list.length ? `<ul class="divide-y divide-border/70">${list.map(secretRow).join('')}</ul>` : emptyState('key-round', 'No Secrets Here', 'Add the credentials this needs; they are encrypted the moment they are saved.'), emptyState('key-round', 'No Secrets Here'));
  return card(`${note ? `<p class="border-b border-border/60 px-4 py-2.5 text-xs text-muted-foreground">${esc(note)}</p>` : ''}${body}`, { title, padded: false, actions: canAdd ? button('Add Secret', { icon: 'plus', variant: 'primary', act: 'secret-form', data: { scope: JSON.stringify(scope) } }) : '' });
}
const notAllowedNote = () => `<div class="mb-3 flex items-start gap-2 rounded-card border border-error/30 bg-error-soft px-4 py-3 text-sm text-error">${ic('lock', 'icon mt-0.5 flex-none')}<span>A <b>Not allowed</b> secret is a production one you are not granted: you see that it exists, never its value. Ask the project's lead for a grant.</span></div>`;

/* ---- a project's Secrets tab: the project's own, then each environment's ---- */
function projectSecrets(p) {
  const own = SECRETS.filter((x) => x.scope.kind === 'project' && x.scope.id === p.id);
  const envs = ENVS.filter((e) => e.projectId === p.id);
  const blocked = SECRETS.some((x) => projectOfSecret(x) === p && !reaches(x));
  return (blocked ? notAllowedNote() : '')
    + `<div class="grid gap-4">${secretsCard(own, { title: 'Project Secrets', scope: { kind: 'project', id: p.id }, note: 'API keys and accounts for the whole project.' })}
    ${envs.map((e) => { const t = ref('environment-types', e.type); return secretsCard(SECRETS.filter((x) => x.scope.kind === 'environment' && x.scope.id === e.id), { title: `${t.name}: ${e.url.replace(/^https?:\/\//, '')}`, scope: { kind: 'environment', id: e.id }, note: t.production ? 'Production: the lead and administrators reach these; a member needs a grant.' : 'Members of the project reach these.' }); }).join('')}
    ${grantsCard(p)}</div>`;
}
/** Grants on a project's production secrets and environments: who, by whom, until when; Revoke. */
function grantsCard(p) {
  const rows = GRANTS.filter((g) => { const sec = g.secretId ? secretById(g.secretId) : null; const env = g.envId ? envById(g.envId) : envById(sec.scope.id); return env && env.projectId === p.id; });
  const manage = canManageProject(p);
  return card(rows.length ? `<ul class="divide-y divide-border/70">${rows.map((g) => { const u = userById(g.userId); const what = g.secretId ? secretById(g.secretId).label : `Every secret of ${ref('environment-types', envById(g.envId).type).name}`; const expired = g.expires && g.expires < TODAY; return `<li class="flex items-center gap-3 px-4 py-3 text-sm">${avatar(u.fullName, 'h-8 w-8 text-2xs')}<span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(u.fullName)}</b><span class="block truncate text-xs text-muted-foreground">${esc(what)} · granted by ${esc(userName(g.by))} on ${fmt(g.at)}</span></span>${g.expires ? pill(expired ? 'Expired' : `Until ${fmt(g.expires)}`, expired ? 'muted' : 'warning', 'clock') : pill('No expiry', 'neutral')}${manage ? button('Revoke', { icon: 'x', variant: 'ghost', act: 'grant-revoke', data: { name: u.fullName } }) : ''}</li>`; }).join('')}</ul>` : emptyState('shield-check', 'No Grants', 'Members reach production secrets only through a grant.'),
    { title: 'Production Grants', padded: false, actions: `${can('vault.offboarding') ? button('Offboarding Report', { icon: 'user-round-x', variant: 'ghost', href: '#vault/offboarding' }) : ''}${manage ? button('Grant Access', { icon: 'shield-plus', act: 'grant-form', data: { project: p.id } }) : ''}` });
}

/* ---- the Vault module: what I reach, Company Secrets, the offboarding report ---- */
function viewVault() {
  // the Dashboard's tile (administrators): every secret older than the rotation setting, company ones too
  const stale = activeFilter('vault') === 'rotation';
  const mine = stale ? SECRETS.filter((x) => !x.wiped && Math.floor((TODAY - x.rotated) / 86400000) > 180) : SECRETS.filter((x) => x.scope.kind !== 'company');
  const filters = [
    { name: 'scope', label: 'Scope', options: ['Project', 'Environment', 'Server'], placeholder: 'All Scopes' },
    { name: 'type', label: 'Type', options: Object.values(TEMPLATES).map((t) => t.label), placeholder: 'All Types' },
    { name: 'project', label: 'Project', options: PROJECTS.map((p) => ({ value: p.id, label: p.name })), placeholder: 'All Projects' },
  ];
  window.currentFilters = filters;
  return pageHeader('Vault', 'The secrets you reach. Values stay hidden until you reveal one, and every reveal is recorded.')
    + `<div class="mb-4 grid grid-cols-3 gap-3 phone:grid-cols-1">${[
      ['shield-check', 'Encrypted', 'AES-256-GCM in the app; the database holds only ciphertext.'],
      ['eye', 'Revealed on demand', 'Confirm it is you, then one value at a time. Closing forgets it.'],
      ['history', 'Recorded', 'Every reveal, change and wipe is in the Audit Trail.'],
    ].map(([i, t, x]) => `<div class="${CARD} flex items-start gap-3 p-3.5"><span class="flex h-9 w-9 flex-none items-center justify-center rounded-ctl bg-brand/10 text-brand">${ic(i)}</span><span><b class="block text-sm">${t}</b><span class="block text-xs text-muted-foreground">${x}</span></span></div>`).join('')}</div>`
    + (mine.some((x) => !reaches(x)) ? notAllowedNote() : '')
    + toolbar({ search: 'Search secrets by label', filters, count: `${mine.length} secrets` })
    + `<section class="${CARD} overflow-hidden">${dataState(`<ul class="divide-y divide-border/70">${mine.map(secretRow).join('')}</ul>`, emptyState('key-round', 'No Secrets Yet', 'Secrets are added on a project, an environment or a server.'))}</section>
    <p class="mt-3 text-sm text-muted-foreground">${ic('info', 'icon mr-1 inline')}Add a secret where it belongs: on its project's Secrets tab, or on its server.</p>`;
}
function viewCompanySecrets() {
  if (!can('vault.company')) return pageHeader('Company Secrets') + card(emptyState('lock', 'You Do Not Have Access to This Page', 'Company secrets are for administrators.'), { padded: false });
  return pageHeader('Company Secrets', 'Accounts tied to no project: the registrar, the cloud root, the app stores. Administrators only.')
    + secretsCard(SECRETS.filter((x) => x.scope.kind === 'company'), { title: 'Company Secrets', scope: { kind: 'company' } });
}
function viewOffboarding() {
  if (!can('vault.offboarding')) return pageHeader('Offboarding Report') + card(emptyState('lock', 'You Do Not Have Access to This Page'), { padded: false });
  const who = USERS.find((u) => u.id === (window.offboardId || 7));
  const rows = REVEALS.filter((r) => r.userId === who.id).reduce((acc, r) => { const cur = acc.find((x) => x.secretId === r.secretId); if (!cur) acc.push({ ...r }); else if (r.at > cur.at) cur.at = r.at; return acc; }, []);
  return pageHeader('Offboarding Report', 'When someone leaves: every secret they revealed, as a checklist of passwords to change', printBtn(`Offboarding Checklist: ${who.fullName}`))
    + card(`<div class="flex flex-wrap items-end gap-3">${field('Person', select('person', USERS.map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})${u.active ? '' : ', inactive'}` })), who.id, null), { span: 'desk:w-96 w-full' })}${button('Show', { icon: 'search', variant: 'primary', act: 'offboard-show' })}</div>`, { cls: 'mb-4' })
    + `<section class="${CARD} overflow-hidden">${dataState(rows.length ? `
      <table class="w-full table-fixed text-sm phone:hidden"><thead><tr><th class="${TH} w-[36%]">Secret</th><th class="${TH} w-[26%]">Scope</th><th class="${TH} w-[16%]">Last Revealed</th><th class="${TH} w-[22%]">Rotated Since</th></tr></thead>
      <tbody>${rows.map((r) => { const sec = secretById(r.secretId); const since = sec.rotated > r.at; return `<tr class="border-t border-border"><td class="truncate px-4 py-3 font-medium">${esc(sec.label)}</td><td class="truncate px-4 py-3 text-muted-foreground">${esc(scopeLabel(sec))}</td><td class="px-4 py-3">${fmt(r.at)}</td><td class="px-4 py-3">${since ? pill(`Yes, ${fmt(sec.rotated)}`, 'success', 'check') : pill('No: change it', 'error', 'triangle-alert')}</td></tr>`; }).join('')}</tbody></table>
      <ul class="divide-y divide-border/70 desk:hidden">${rows.map((r) => { const sec = secretById(r.secretId); const since = sec.rotated > r.at; return `<li class="px-4 py-3"><b class="block text-sm">${esc(sec.label)}</b><span class="block text-xs text-muted-foreground">${esc(scopeLabel(sec))} · revealed ${fmt(r.at)}</span><span class="mt-1.5 block">${since ? pill('Rotated since', 'success', 'check') : pill('Not rotated: change it', 'error', 'triangle-alert')}</span></li>`; }).join('')}</ul>` : emptyState('shield-check', 'Nothing to Change', `${who.fullName} has revealed no secret.`), emptyState('shield-check', 'Nothing to Change'))}</section>
    <p class="mt-3 text-sm text-muted-foreground">Built from the Audit Trail's REVEAL rows. Never a value; Print gives the checklist with a tick column (D3's offboarding-checklist).</p>`;
}

/* ---- the secret's dialog: masked, Reveal behind re-authentication, Copy, Mark Rotated, Wipe, Grants ---- */
function openSecret(id, revealed = false) {
  const sec = secretById(id);
  const t = TEMPLATES[sec.type];
  const fields = sec.type === 'GENERIC' ? [['key1', 'API_KEY', true], ['key2', 'ACCOUNT_EMAIL']] : t.fields.map(([k, l, secret]) => [k, l, secret]);
  // demo values: obviously fake, never a real credential
  const fake = { ip: '203.0.113.21', port: sec.type === 'VPS' ? '22' : '3306', user: 'demo_user', url: 'https://cp1.host.example:2083', host: 'db.internal.example', name: 'demo_db', password: 'demo-Not-A-Real-Pass-7', key1: 'demo_key_0000000000000000', key2: 'demo@ois.example' };
  const value = (k, secretField) => (revealed || !secretField ? `<code class="break-all font-mono text-sm">${esc(fake[k])}</code>` : DOTS);
  const rows = fields.map(([k, l, secretField]) => `<div class="flex items-center gap-3 py-2.5 phone:flex-col phone:items-start phone:gap-1"><dt class="w-36 flex-none text-sm text-muted-foreground">${esc(l)}</dt><dd class="flex min-w-0 flex-1 items-center gap-2">${value(k, secretField)}${revealed && secretField ? button('Copy', { icon: 'copy', variant: 'ghost', act: 'copy', data: { what: l } }) : ''}</dd></div>`).join('');
  const prod = isProdSecret(sec);
  openDialog({
    title: sec.label,
    size: 'lg',
    onClose: () => { /* closing forgets the revealed value: it is not kept anywhere */ },
    body: `<div class="mb-3 flex flex-wrap items-center gap-2">${typePill(sec)}${pill(scopeLabel(sec), 'neutral')}${prod ? pill('Production', 'error', 'shield') : ''}${pill(`Rotated ${fmt(sec.rotated)}`, rotationTone(sec.rotated), 'rotate-cw')}</div>
      ${revealed ? `<div class="mb-3 flex items-start gap-2 rounded-card border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-sm text-warning" role="status">${ic('eye', 'icon mt-0.5 flex-none')}<span>Revealed and recorded in the Audit Trail. Closing this dialog forgets it; it is never kept in the browser.</span></div>` : ''}
      <dl class="divide-y divide-border/70 rounded-card border border-border/70 px-4">${rows}</dl>
      <div class="mt-3">${field('Notes', `<p class="rounded-ctl border border-border bg-subtle px-3 py-2 text-sm">${revealed ? 'Rotate after every staff change. (Demo notes: encrypted with the values.)' : DOTS}</p>`)}</div>
      ${Math.floor((TODAY - sec.rotated) / 86400000) > 180 ? `<p class="mt-3 flex items-start gap-2 rounded-card bg-warning-soft px-3.5 py-2.5 text-sm text-warning">${ic('clock', 'icon mt-0.5 flex-none')}Not rotated for over 180 days: change it and Mark Rotated.</p>` : ''}`,
    foot: `<div class="mr-auto flex flex-wrap gap-2 phone:mr-0 phone:w-full phone:flex-col">${can('vault.secrets', 'delete') || state.role === 'Administrator' ? button('Wipe', { icon: 'trash-2', variant: 'ghost', cls: 'text-destructive', act: 'secret-wipe', data: { id: sec.id } }) : ''}${button('Mark Rotated', { icon: 'rotate-cw', act: 'secret-rotated', data: { id: sec.id } })}${button('Edit', { icon: 'pencil', act: 'secret-form', data: { id: sec.id } })}</div>
      ${revealed ? button('Hide', { icon: 'eye-off', act: 'secret-hide', data: { id: sec.id } }) : button('Reveal', { icon: 'eye', variant: 'primary', act: 'secret-reveal', data: { id: sec.id } })}`,
  });
}
function openReauth(id) {
  openDialog({
    title: 'Confirm It Is You',
    size: 'sm',
    body: `<p class="text-sm text-muted-foreground">Revealing a secret needs your password or a code from your authenticator app. It lasts 15 minutes.</p>
      <form class="mt-4 grid gap-4" novalidate>
        <div class="flex gap-1 rounded-ctl bg-muted p-1 text-sm" role="tablist"><button type="button" role="tab" aria-selected="true" class="flex-1 rounded-[0.375rem] bg-background px-3 py-1.5 font-medium shadow-sm">Password</button><button type="button" role="tab" aria-selected="false" class="flex-1 rounded-[0.375rem] px-3 py-1.5 text-muted-foreground">2FA Code</button></div>
        ${field('Your Password', input('password', '', { type: 'password', attrs: 'autocomplete="current-password"' }))}
      </form>
      <p class="mt-3 text-xs text-muted-foreground">30 reveals an hour at most. Demo: any password works.</p>`,
    foot: `${button('Cancel', { act: 'close' })}${button('Confirm and Reveal', { icon: 'shield-check', variant: 'primary', act: 'reauth-ok', data: { id } })}`,
  });
}
function openSecretForm(id, scopeJson) {
  const sec = id ? secretById(id) : null;
  if (!sec) window.secretScope = scopeJson || window.secretScope;
  if (!sec && !scopeJson) window.secretType = window.secretType || 'DATABASE';
  const scope = sec ? sec.scope : JSON.parse(window.secretScope || '{"kind":"company"}');
  const type = (sec && sec.type) || window.secretType || (JSON.parse(window.secretScope || '{}').kind === 'server' ? 'VPS' : 'DATABASE');
  const t = TEMPLATES[type];
  const fieldsHtml = type === 'GENERIC'
    ? `<div class="col-span-2 grid gap-2 phone:col-span-1"><span class="${LABEL} mb-0">Keys and Values *</span>${[['API_KEY', ''], ['ACCOUNT_EMAIL', '']].map(([k]) => `<div class="flex gap-2">${input('k', k, { cls: 'font-mono', placeholder: 'KEY' })}${input('v', '', { type: 'password', placeholder: sec ? 'Unchanged' : 'Value' })}${button('', { icon: 'x', variant: 'ghost', aria: 'Remove' })}</div>`).join('')}${button('Add a Pair', { icon: 'plus', variant: 'ghost', cls: 'justify-self-start' })}</div>`
    : t.fields.map(([k, l, secretField]) => field(`${l} *`, input(k, '', { type: secretField ? 'password' : 'text', placeholder: sec && secretField ? 'Unchanged unless you type a new one' : '' }))).join('');
  openDialog({
    title: sec ? `Edit: ${sec.label}` : 'Add Secret',
    size: 'lg',
    body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
      <div class="col-span-2 phone:col-span-1"><span class="${LABEL}">Template *</span><div class="grid grid-cols-4 gap-2 phone:grid-cols-2">${Object.entries(TEMPLATES).map(([k, x]) => `<button type="button" ${sec ? 'disabled' : `data-act="secret-type" data-type="${k}"`} aria-pressed="${k === type}" class="flex items-center gap-2 rounded-ctl border px-3 py-2 text-sm font-medium ${k === type ? 'border-brand bg-brand/10 text-brand' : 'border-input text-muted-foreground hover:bg-subtle'} disabled:opacity-60">${ic(x.icon)}${x.label}</button>`).join('')}</div></div>
      ${field('Label *', input('label', sec ? sec.label : '', { placeholder: 'e.g. Fleet Tracker production database' }), { span: 'col-span-2 phone:col-span-1', hint: 'Shown in lists. Never put the secret itself in the label.' })}
      ${field('Scope', `<div class="rounded-ctl border border-border bg-subtle px-3 py-2 text-sm">${esc(scope.kind === 'company' ? 'Company' : scopeLabel({ scope }))}</div>`, { span: 'col-span-2 phone:col-span-1' })}
      ${fieldsHtml}
      ${field('Notes', textarea('notes', '', 2), { optional: true, span: 'col-span-2 phone:col-span-1', hint: 'Encrypted with the values.' })}
    </form>`,
    foot: saveFoot(sec ? 'Save' : 'Add Secret', { act: sec ? 'demo-save' : 'secret-create' }),
  });
}
function openGrantForm(projectId) {
  const p = projectById(Number(projectId));
  const prodEnvs = ENVS.filter((e) => e.projectId === p.id && ref('environment-types', e.type).production);
  openDialog({
    title: 'Grant Production Access',
    body: `<form class="grid gap-4" novalidate>
      ${field('Member *', select('user', p.memberIds.map((id) => ({ value: id, label: userName(id) }))), { hint: 'Only members of the project can be granted.' })}
      ${field('Access To *', select('what', [...prodEnvs.map((e) => ({ value: `env:${e.id}`, label: `Every secret of ${ref('environment-types', e.type).name} (${e.url.replace(/^https?:\/\//, '')})` })), ...SECRETS.filter((x) => isProdSecret(x) && projectOfSecret(x) === p).map((x) => ({ value: `secret:${x.id}`, label: x.label }))]))}
      ${field('Expires On', input('expires', '', { placeholder: 'dd/mm/yyyy' }), { optional: true, hint: 'Leave empty for no expiry. It can be revoked at any time.' })}
    </form>`,
    foot: saveFoot('Grant Access', { icon: 'shield-plus', act: 'grant-add' }),
  });
}

Object.assign(ACTIONS_EXTRA, {
  'open-secret': (el) => openSecret(Number(el.dataset.id)),
  'secret-reveal': (el) => { if (freshReauth()) openSecret(Number(el.dataset.id), true); else openReauth(el.dataset.id); },
  'reauth-ok': (el) => { reauthAt = Date.now(); openSecret(Number(el.dataset.id), true); },
  'secret-hide': (el) => openSecret(Number(el.dataset.id)),
  'secret-rotated': (el) => { const sec = secretById(el.dataset.id); confirmDialog({ title: 'Mark Rotated', text: `Have you changed ${sec.label} where it is used, and saved the new value here? Marking it rotated sets today as its last rotation.`, yes: 'Mark Rotated', icon: 'rotate-cw', onYes: () => { closeDialog(); toast(`${sec.label}: rotated today. (Demo)`); } }); },
  'secret-wipe': (el) => { const sec = secretById(el.dataset.id); confirmDialog({ title: 'Wipe Secret', text: `Wipe ${sec.label}? Its value is destroyed and cannot be recovered by anyone. The record stays, marked wiped, for the Audit Trail.`, yes: 'Wipe', icon: 'trash-2', danger: true, onYes: () => { closeDialog(); toast(`${sec.label} wiped. (Demo)`); } }); },
  'secret-form': (el) => { window.secretType = null; return openSecretForm(el.dataset.id ? Number(el.dataset.id) : null, el.dataset.scope); },
  'secret-type': (el) => { window.secretType = el.dataset.type; openSecretForm(null, window.secretScope); },
  'grant-form': (el) => openGrantForm(el.dataset.project),
  'grant-revoke': (el) => confirmDialog({ title: 'Revoke Grant', text: `Revoke ${el.dataset.name}'s production access? It ends now; what they revealed before stays in the offboarding report.`, yes: 'Revoke', icon: 'x', danger: true, onYes: () => toast('Grant revoked. (Demo)') }),
  'offboard-show': () => { const v = Number(($('#view [name="person"]') || {}).value) || 7; window.offboardId = v; render(); },
});
