/*
 * Vault operations (WP7, D5), administrators only: the one-time password import (a template, a file, a column map, a
 * preview with every value masked, the import and the closing checklist) and the restore drill record with the key
 * custodians. Never a secret value on these pages: not in the preview, the result, the checklist or a toast.
 */
const VI = { step: 'setup', template: 'DATABASE', ticked: {} }; // step: setup | map | preview | done
const viReady = () => VAULT_IMPORT.rows.filter((r) => !r.problem);
const viProblems = () => VAULT_IMPORT.rows.filter((r) => r.problem);
const viKindLabel = { server: 'Server', environment: 'Environment', project: 'Project', company: 'Company' };

function viSteps() {
  const steps = [['setup', 'Template and File'], ['map', 'Map the Columns'], ['preview', 'Preview'], ['done', 'Import and Close']];
  const at = steps.findIndex((s) => s[0] === VI.step);
  return `<ol class="mb-4 flex flex-wrap gap-2 text-sm">${steps.map(([k, l], i) => `<li class="inline-flex items-center gap-2 rounded-full px-3 py-1.5 font-medium ${i === at ? 'bg-brand text-brand-foreground' : i < at ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'}"><span class="flex h-5 w-5 items-center justify-center rounded-full bg-background/30 text-2xs font-bold">${i < at ? ic('check', 'icon h-3 w-3') : i + 1}</span>${esc(l)}</li>`).join('')}</ol>`;
}
const viNote = (icon, text) => `<p class="flex items-start gap-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info">${ic(icon, 'icon mt-0.5 flex-none')}<span>${text}</span></p>`;

function viSetup() {
  const t = TEMPLATES[VI.template];
  return `<div class="grid grid-cols-5 gap-4 phone:grid-cols-1">
    ${card(`<div class="grid gap-4 text-sm">
      <div><span class="${LABEL}">Template *</span><div class="grid grid-cols-4 gap-2 phone:grid-cols-2">${Object.entries(TEMPLATES).map(([k, x]) => `<button type="button" data-act="vi-template" data-type="${k}" aria-pressed="${k === VI.template}" class="flex h-control items-center justify-center gap-1.5 rounded-ctl px-2 text-sm font-medium phone:h-tap ${k === VI.template ? 'bg-brand text-brand-foreground shadow-btn' : 'border border-input bg-background hover:bg-subtle'}">${ic(x.icon)}${esc(x.label)}</button>`).join('')}</div>
        <span class="mt-1 block text-xs text-muted-foreground">One template a file: a spreadsheet of VPS logins is one file, the databases another.</span></div>
      <div class="flex flex-wrap items-center gap-2">${button('Download Template', { icon: 'download', act: 'vi-template-dl' })}${button('Choose File', { icon: 'file-up', variant: 'primary', act: 'vi-choose' })}<span class="text-xs text-muted-foreground">Demo: this picks ${esc(VAULT_IMPORT.file)}.</span></div>
      ${viNote('shield-check', 'The file is read in memory the moment you choose it and is never saved on the server. Its values go straight to encryption; nothing is shown back to you.')}
    </div>`, { title: 'Import Passwords', cls: 'col-span-3 phone:col-span-1' })}
    ${card(`<ul class="divide-y divide-border/70"><li class="px-4 py-2.5 text-sm"><b class="block font-medium">Label</b><span class="text-xs text-muted-foreground">What the list shows. Never the secret itself.</span></li><li class="px-4 py-2.5 text-sm"><b class="block font-medium">Scope</b><span class="text-xs text-muted-foreground">The name of a project, an environment ("Project · Production"), a server, or Company.</span></li>${t.fields.map(([k, l, s]) => `<li class="flex items-center gap-2 px-4 py-2.5 text-sm"><b class="min-w-0 flex-1 font-medium">${esc(l)}</b>${s ? pill('Secret', 'warning', 'lock') : ''}</li>`).join('') || '<li class="px-4 py-2.5 text-sm"><b class="block font-medium">Keys and Values</b><span class="text-xs text-muted-foreground">Pairs such as API_KEY.</span></li>'}<li class="px-4 py-2.5 text-sm"><b class="block font-medium">Notes</b><span class="text-xs text-muted-foreground">Optional; encrypted with the values.</span></li></ul>`, { title: `${t.label} Template Columns`, padded: false, cls: 'col-span-2 phone:col-span-1' })}
  </div>`;
}

function viMap() {
  const t = TEMPLATES[VI.template];
  const targets = [{ value: 'label', label: 'Label' }, { value: 'scope', label: 'Scope (the name)' }, ...t.fields.map(([k, l, s]) => ({ value: k, label: `${l}${s ? ' (secret)' : ''}` })), { value: 'notes', label: 'Notes' }, { value: '', label: 'Ignore this column' }];
  const map = VAULT_IMPORT.maps[VI.template];
  return card(`<p class="mb-4 text-sm text-muted-foreground">${esc(VAULT_IMPORT.file)} has ${VAULT_IMPORT.headers.length} columns and ${VAULT_IMPORT.rows.length} rows. Tell the system what each column holds. The columns that match the ${esc(t.label)} template by name are chosen for you.</p>
    <div class="grid gap-3">${VAULT_IMPORT.headers.map((h) => `<div class="grid grid-cols-2 items-center gap-3 phone:grid-cols-1 phone:gap-1"><div class="flex items-center gap-2 rounded-ctl border border-border bg-subtle px-3 py-2 text-sm">${ic('columns-3', 'icon text-muted-foreground')}<b class="min-w-0 flex-1 truncate font-medium">${esc(h)}</b></div>${select(`map-${h}`, targets, map[h] === undefined ? '' : map[h], null)}</div>`).join('')}</div>
    <div class="mt-4">${viNote('info', 'The Scope column is matched by name: a server\'s name, "Project · Environment", a project\'s name, or the word Company. A name that is not found is a problem row in the preview.')}</div>
    <div class="mt-4 flex flex-wrap justify-end gap-2 phone:flex-col-reverse">${button('Back', { icon: 'arrow-left', act: 'vi-back', data: { to: 'setup' } })}${button('Preview', { icon: 'eye', variant: 'primary', act: 'vi-preview' })}</div>`, { title: 'Map the Columns' });
}

function viPreview() {
  const t = TEMPLATES[VI.template];
  const ready = viReady();
  const problems = viProblems();
  const stat = (label, n, tone) => `<div class="${CARD} p-3.5"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">${label}</p><p class="mt-1 text-2xl font-bold tabular-nums ${tone}">${n}</p></div>`;
  const rowsHtml = VAULT_IMPORT.rows.map((r) => `<tr class="border-t border-border"><td class="px-4 py-3 font-mono">${r.n}</td><td class="truncate px-4 py-3 font-medium">${r.label ? esc(r.label) : '<span class="font-normal text-muted-foreground">(empty)</span>'}</td><td class="truncate px-4 py-3 text-muted-foreground">${esc(r.scope)}</td><td class="px-4 py-3">${DOTS}</td><td class="px-4 py-3">${r.problem ? pill('Problem', 'error', 'circle-alert') : pill('Ready', 'success', 'circle-check')}</td></tr>`).join('');
  const cardsHtml = VAULT_IMPORT.rows.map((r) => `<li class="px-4 py-3 text-sm"><span class="flex items-center gap-2"><b class="min-w-0 flex-1 truncate">${r.label ? esc(r.label) : '(empty)'}</b>${r.problem ? pill('Problem', 'error') : pill('Ready', 'success')}</span><span class="block truncate text-xs text-muted-foreground">Row ${r.n} · ${esc(r.scope)}</span><span class="mt-1 block">${DOTS}</span></li>`).join('');
  return `<div class="mb-4 grid grid-cols-3 gap-3">${stat('Rows Read', VAULT_IMPORT.rows.length, '')}${stat('Ready to Import', ready.length, 'text-success')}${stat('Problem Rows', problems.length, 'text-error')}</div>
    ${viNote('eye-off', 'Every value is masked here and stays masked: the values in your file are never shown back, only checked for being there. The preview lists labels and scopes.')}
    <div class="mt-4">${card(`<table class="w-full table-fixed text-sm phone:hidden"><thead><tr><th class="${TH} w-[8%]">Row</th><th class="${TH} w-[32%]">Label</th><th class="${TH} w-[28%]">Scope</th><th class="${TH} w-[16%]">Values</th><th class="${TH} w-[16%]">Check</th></tr></thead><tbody>${rowsHtml}</tbody></table><ul class="divide-y divide-border/70 desk:hidden">${cardsHtml}</ul>`, { title: `${t.label} Secrets in ${VAULT_IMPORT.file}`, padded: false })}</div>
    <div class="mt-4">${card(`<table class="w-full table-fixed text-sm phone:hidden"><thead><tr><th class="${TH} w-[10%]">Row</th><th class="${TH} w-[22%]">Field</th><th class="${TH}">Problem</th></tr></thead><tbody>${problems.map((r) => `<tr class="border-t border-border"><td class="px-4 py-3 font-mono">${r.n}</td><td class="px-4 py-3 font-medium">${esc(r.problem[0])}</td><td class="px-4 py-3 text-error">${esc(r.problem[1])}</td></tr>`).join('')}</tbody></table><ul class="divide-y divide-border/70 desk:hidden">${problems.map((r) => `<li class="px-4 py-3 text-sm"><b>Row ${r.n}</b> ${pill(r.problem[0], 'muted')}<span class="mt-1 block text-error">${esc(r.problem[1])}</span></li>`).join('')}</ul>`, { title: `Problem Rows (${problems.length})`, padded: false })}</div>
    <div class="mt-4 flex flex-wrap items-center justify-end gap-3 phone:flex-col-reverse phone:items-stretch"><p class="mr-auto text-sm text-muted-foreground phone:mr-0">${ready.length} secrets are imported in one transaction, each one recorded in the Audit Trail without its value. The ${problems.length} problem rows are left out.</p>${button('Back', { icon: 'arrow-left', act: 'vi-back', data: { to: 'map' } })}${button(`Import ${ready.length} Secrets`, { icon: 'file-lock-2', variant: 'primary', act: 'vi-run', disabled: !ready.length })}</div>`;
}

function viDone() {
  const ready = viReady();
  const items = [
    ...ready.map((r, i) => [`pw${i}`, `Change the password: ${r.label}`, `${r.scope}`]),
    ['sheet', 'Delete the spreadsheet', `${VAULT_IMPORT.file}: from every computer, the downloads folder, the cloud drive and the recycle bin.`],
    ['chat', 'Delete the chat and e-mail copies', 'Any message that carried these passwords: WhatsApp, Telegram, e-mail, shared notes.'],
  ];
  const done = items.filter(([k]) => VI.ticked[k]).length;
  return `<div class="mb-4 flex items-start gap-3 rounded-card border border-success/30 bg-success-soft px-4 py-3 text-success" role="status">${ic('circle-check', 'icon mt-0.5 flex-none')}<span class="text-sm"><b>Imported ${ready.length} secrets.</b> Each is encrypted and in the Audit Trail without its value; ${viProblems().length} problem rows were left out. The file was never saved on the server.</span></div>`
    + card(`<p class="border-b border-border/60 px-4 py-3 text-sm text-muted-foreground">These passwords sat in a spreadsheet and in chats, so treat them as seen. Change each one where it is used, enter the new value on the secret, then clear out the old copies. Tick each as you go.</p>
      <ul class="divide-y divide-border/70">${items.map(([k, t, sub]) => `<li><label class="flex cursor-pointer items-start gap-3 px-4 py-3 text-sm hover:bg-subtle"><input type="checkbox" data-act="vi-tick" data-key="${k}" class="mt-0.5 h-4 w-4 flex-none rounded border-input accent-brand"${VI.ticked[k] ? ' checked' : ''} /><span class="min-w-0 flex-1"><b class="block font-medium ${VI.ticked[k] ? 'text-muted-foreground line-through' : ''}">${esc(t)}</b><span class="block text-xs text-muted-foreground">${esc(sub)}</span></span></label></li>`).join('')}</ul>`, { title: 'Closing Checklist', padded: false, actions: pill(`${done} of ${items.length} done`, done === items.length ? 'success' : 'warning') })
    + `<div class="mt-4 flex flex-wrap justify-end gap-2 phone:flex-col-reverse">${button('Import Another File', { icon: 'file-up', act: 'vi-restart' })}${button('Open the Vault', { icon: 'arrow-right', variant: 'primary', href: '#vault' })}</div>`;
}

function viewVaultImport() {
  if (!can('imports.secrets', 'add')) return pageHeader('Import Passwords') + card(emptyState('lock', 'You Do Not Have Access to This Page', 'Importing passwords is for administrators.'), { padded: false });
  const body = { setup: viSetup, map: viMap, preview: viPreview, done: viDone }[VI.step]();
  return pageHeader('Import Passwords', 'The one-time move of the passwords kept in spreadsheets into the vault')
    + viSteps()
    + dataState(body, VI.step === 'setup' ? body : card(emptyState('file-spreadsheet', 'No File Chosen', 'Choose a spreadsheet to import.', button('Start Again', { icon: 'file-up', variant: 'primary', act: 'vi-restart' })), { padded: false }));
}

/* ---- Restore Drill and Keys ---- */
function viewVaultOps() {
  if (!can('vault.operations')) return pageHeader('Restore Drill and Keys') + card(emptyState('lock', 'You Do Not Have Access to This Page', 'The restore drill and the key custody are for administrators.'), { padded: false });
  const last = lastDrill();
  const age = drillAge();
  const over = drillOverdue();
  const banner = over
    ? `<div class="mb-4 flex items-start gap-3 rounded-card border border-warning/40 bg-warning-soft px-4 py-3 text-warning" role="alert">${ic('triangle-alert', 'icon mt-0.5 flex-none')}<span class="min-w-0 flex-1 text-sm"><b>${last ? `The last drill was ${age} days ago` : 'No restore drill is recorded'}.</b> A drill is due at least every ${DRILL_DAYS} days (the setting vault.drill_days). Restore the latest backup and the key onto a clean machine, read the canary secret, then record it here. The daily job reminds the administrators.</span></div>`
    : `<div class="mb-4 flex items-start gap-3 rounded-card border border-success/30 bg-success-soft px-4 py-3 text-success" role="status">${ic('circle-check', 'icon mt-0.5 flex-none')}<span class="min-w-0 flex-1 text-sm"><b>The last drill was ${age === 0 ? 'today' : `${age} days ago`}.</b> The next is due by ${fmt(addDays(last.at, DRILL_DAYS))}.</span></div>`;
  const drills = DRILLS.slice().sort((a, b) => b.at - a.at);
  const res = (r) => { const x = DRILL_RESULT[r]; return pill(x[0], x[1], x[2]); };
  const history = dataState(`<table class="w-full table-fixed text-sm phone:hidden"><thead><tr><th class="${TH} w-[14%]">Date</th><th class="${TH} w-[20%]">Done By</th><th class="${TH} w-[14%]">Result</th><th class="${TH}">Notes</th></tr></thead><tbody>${drills.map((x) => `<tr class="border-t border-border align-top"><td class="px-4 py-3 font-medium">${fmt(x.at)}</td><td class="truncate px-4 py-3">${esc(userName(x.by))}</td><td class="px-4 py-3">${res(x.result)}</td><td class="px-4 py-3 text-muted-foreground">${esc(x.notes)}</td></tr>`).join('')}</tbody></table>
    <ul class="divide-y divide-border/70 desk:hidden">${drills.map((x) => `<li class="px-4 py-3 text-sm"><span class="flex items-center gap-2"><b class="min-w-0 flex-1">${fmt(x.at)} · ${esc(userName(x.by))}</b>${res(x.result)}</span><span class="mt-1 block text-xs text-muted-foreground">${esc(x.notes)}</span></li>`).join('')}</ul>`, emptyState('database-backup', 'No Drill Recorded Yet', 'Record the first drill before the vault holds real data.', can('vault.operations', 'add') ? button('Record Drill', { icon: 'plus', variant: 'primary', act: 'drill-form' }) : ''));
  // owner, 17/12/2026: custodians are named and changed here (Name Custodian, Change), and a holder who is no longer an
  // active administrator is flagged on their row
  const stillAdmin = (id) => { const u = USERS.find((x) => x.id === id); return !!u && u.active && u.role === 'Administrator'; };
  const canEdit = can('vault.operations', 'add');
  const custodians = dataState(`<ul class="divide-y divide-border/70">${CUSTODIANS.map((c) => `<li class="px-4 py-3 text-sm"><div class="flex items-center gap-3">${avatar(userName(c.userId))}<span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(userName(c.userId))}</b><span class="block text-xs text-muted-foreground">Copy ${c.copy} · holds it since ${fmt(c.since)}</span></span><span class="flex-none text-right text-xs text-muted-foreground"><span class="block">Last checked</span><b class="text-sm font-medium text-foreground">${c.checked ? fmt(c.checked) : 'Never'}</b></span>${canEdit ? `<span class="flex flex-none">${button('', { icon: 'calendar-check', variant: 'ghost', aria: `Record a check by ${userName(c.userId)}`, act: 'custodian-check', data: { copy: c.copy } })}${button('', { icon: 'pencil', variant: 'ghost', aria: `Change the custodian of copy ${c.copy}`, act: 'custodian-form', data: { copy: c.copy } })}</span>` : ''}</div>${stillAdmin(c.userId) ? '' : `<p class="mt-2 flex items-start gap-2 rounded-ctl bg-warning-soft px-3 py-2 text-xs text-warning">${ic('triangle-alert', 'icon mt-0.5 flex-none')}<span>No longer an active administrator. Name a new holder for copy ${c.copy} and renew the copy (the key-custody runbook).</span></p>`}</li>`).join('')}</ul>`, emptyState('key-round', 'No Custodians Named', 'The owner names the two administrators who each hold an offline copy of the key.', canEdit ? button('Name Custodian', { icon: 'user-plus', variant: 'primary', act: 'custodian-form' }) : ''));
  return pageHeader('Restore Drill and Keys', 'Proof that a backup can be read, and who holds the offline copies of the master key', can('vault.operations', 'add') ? button('Record Drill', { icon: 'plus', variant: 'primary', act: 'drill-form' }) : '')
    + banner
    + `<div class="grid grid-cols-5 gap-4 phone:grid-cols-1">
      ${card(history, { title: 'Drill History', padded: false, cls: 'col-span-3 phone:col-span-1' })}
      <div class="col-span-2 grid content-start gap-4 phone:col-span-1">
        ${card(custodians, { title: 'Key Custodians', padded: false, actions: canEdit && CUSTODIANS.length < 2 ? button('Name Custodian', { icon: 'user-plus', variant: 'ghost', act: 'custodian-form' }) : '' })}
        ${card(`<p class="text-muted-foreground">The key itself is never on this page, and never in the system: each custodian keeps an offline copy. Where the copies are kept, how one is checked and what to do if one is lost is in the key-custody runbook.</p><p class="mt-2 text-muted-foreground">A drill restores an encrypted backup and the key onto a clean machine, then reads a canary secret made for the drill (the restore-drill runbook).</p>`, { title: 'About This Page', cls: 'text-sm' })}
      </div>
    </div>`;
}

function openDrillForm() {
  openDialog({
    title: 'Record Restore Drill',
    body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
      ${field('Date *', input('date', fmt(TODAY), { placeholder: 'dd/mm/yyyy' }), { hint: 'The day the drill was done. Not in the future.' })}
      ${field('Done By *', select('by', USERS.filter((u) => u.active && u.role === 'Administrator').map((u) => ({ value: u.id, label: u.fullName })), me().id, null))}
      ${field('Result *', select('result', [{ value: 'passed', label: 'Passed: the canary read correctly' }, { value: 'partial', label: 'Partly: needed a fix, then passed' }, { value: 'failed', label: 'Failed' }], 'passed', null), { span: 'col-span-2 phone:col-span-1' })}
      ${field('Notes', textarea('notes', '', 3), { optional: true, span: 'col-span-2 phone:col-span-1', hint: 'What was restored, how long it took, what to correct in the runbook. Never a password or a key.' })}
    </form>`,
    foot: saveFoot('Record Drill', { act: 'drill-save', icon: 'database-backup' }),
  });
}
/* Name Custodian (a free copy) or Change (a row's copy): an active administrator, the day they took the copy. The two
   copies are held by two different people; naming someone else replaces the holder, and their last check starts again. */
function openCustodianForm(copy) {
  const taken = CUSTODIANS.map((c) => c.copy);
  const which = copy || ['A', 'B'].find((x) => !taken.includes(x)) || 'A';
  const was = CUSTODIANS.find((c) => c.copy === which);
  const admins = USERS.filter((u) => u.active && u.role === 'Administrator');
  openDialog({
    title: was ? `Change Custodian: Copy ${which}` : 'Name Custodian',
    size: 'sm',
    body: `<form class="grid gap-4" novalidate>
      ${field('Copy', `<div class="rounded-ctl border border-border bg-subtle px-3 py-2 text-sm">Copy ${which}</div>`)}
      ${field('Administrator *', select('custodian', admins.map((u) => ({ value: u.id, label: u.fullName })), was ? was.userId : '', null), { hint: 'An active administrator who does not hold the other copy.' })}
      ${field('Holds It Since *', input('date', fmt(TODAY), { placeholder: 'dd/mm/yyyy' }), { hint: was ? 'The day the new holder took the copy. Their last check starts again.' : 'The day they took the copy.' })}
    </form>`,
    foot: saveFoot('Save Custodian', { act: 'custodian-name', icon: 'key-round' }),
  });
  window.custodianCopy = which;
}
function openCustodianCheck(copy) {
  const c = CUSTODIANS.find((x) => x.copy === copy);
  openDialog({ title: `Record a Check: Copy ${c.copy}`, size: 'sm', body: `<form class="grid gap-4" novalidate>${field('Custodian', `<div class="rounded-ctl border border-border bg-subtle px-3 py-2 text-sm">${esc(userName(c.userId))}</div>`)}${field('Checked On *', input('date', fmt(TODAY), { placeholder: 'dd/mm/yyyy' }), { hint: 'The day the custodian confirmed the copy is there and readable.' })}</form>`, foot: saveFoot('Record Check', { act: 'custodian-save', icon: 'calendar-check' }) });
  window.checkCopy = copy;
}

Object.assign(ACTIONS_EXTRA, {
  'vi-template': (el) => { VI.template = el.dataset.type; render(); },
  'vi-template-dl': () => toast(`${TEMPLATES[VI.template].label.toLowerCase()}-secrets-template.xlsx downloaded: empty, with the columns. (Demo)`),
  'vi-choose': () => { VI.step = 'map'; render(); },
  'vi-back': (el) => { VI.step = el.dataset.to; render(); },
  'vi-preview': () => { VI.step = 'preview'; render(); },
  'vi-run': () => confirmDialog({ title: 'Import Secrets', text: `Import ${viReady().length} secrets now, in one transaction? Each is encrypted and audited without its value. The ${viProblems().length} problem rows are left out, and the file is not kept.`, yes: 'Import', icon: 'file-lock-2', onYes: () => { VI.step = 'done'; VI.ticked = {}; render(); toast(`${viReady().length} secrets imported. (Demo)`); } }),
  'vi-tick': (el) => { VI.ticked[el.dataset.key] = !VI.ticked[el.dataset.key]; render(); },
  'vi-restart': () => { VI.step = 'setup'; VI.ticked = {}; render(); },
  'drill-form': () => openDrillForm(),
  'drill-save': () => { const f = $('#dialog-body form'); DRILLS.unshift({ id: DRILLS.length + 1, at: TODAY, by: Number(f.by.value) || me().id, result: f.result.value, notes: f.notes.value || 'No notes.' }); closeDialog(); render(); toast('Drill recorded in the history. (Demo)'); },
  'custodian-form': (el) => openCustodianForm(el.dataset.copy),
  'custodian-name': () => {
    const f = $('#dialog-body form');
    const userId = Number(f.custodian.value);
    const other = CUSTODIANS.find((c) => c.copy !== window.custodianCopy);
    if (other && other.userId === userId) { toast('The two copies are held by two different administrators.', 'error'); return; }
    const c = CUSTODIANS.find((x) => x.copy === window.custodianCopy);
    if (c) Object.assign(c, { userId, since: TODAY, checked: null });
    else CUSTODIANS.push({ copy: window.custodianCopy, userId, since: TODAY, checked: null });
    CUSTODIANS.sort((a, b) => a.copy.localeCompare(b.copy));
    closeDialog(); render(); toast(`Copy ${window.custodianCopy}: held by ${userName(userId)}. (Demo)`);
  },
  'custodian-check': (el) => openCustodianCheck(el.dataset.copy),
  'custodian-save': () => { const c = CUSTODIANS.find((x) => x.copy === window.checkCopy); c.checked = TODAY; closeDialog(); render(); toast(`Check recorded for copy ${c.copy}. (Demo)`); },
});
