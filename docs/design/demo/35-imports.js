/*
 * Imports (WP5, D5): Excel imports for clients, projects and servers, administrators only. Choose the type, download
 * its template, choose the file, review every row (problem rows by row, field and problem), import the valid rows in
 * one transaction, and read the result. It sits in Administration because it loads records for every module and is
 * the administrators' alone (as Billing is). The file is read once and deleted; nothing is kept.
 */
const IMP = { type: 'clients', step: 'choose' }; // step: choose | review | done
const impType = () => IMPORT_TYPES[IMP.type];
const impReady = () => impType().total - impType().problems.length;

function impSteps() {
  const steps = [['choose', 'Choose a Type and a File'], ['review', 'Review the Rows'], ['done', 'Import']];
  const at = steps.findIndex((s) => s[0] === IMP.step);
  return `<ol class="mb-4 flex flex-wrap gap-2 text-sm">${steps.map(([k, l], i) => `<li class="inline-flex items-center gap-2 rounded-full px-3 py-1.5 font-medium ${i === at ? 'bg-brand text-brand-foreground' : i < at ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'}"><span class="flex h-5 w-5 items-center justify-center rounded-full bg-background/30 text-2xs font-bold">${i < at ? ic('check', 'icon h-3 w-3') : i + 1}</span>${esc(l)}</li>`).join('')}</ol>`;
}
function impTypePicker() {
  return `<div class="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="What to import">${Object.entries(IMPORT_TYPES).map(([k, t]) => { const on = k === IMP.type; return `<button type="button" role="tab" aria-selected="${on}" data-act="imp-type" data-type="${k}" class="inline-flex h-control items-center gap-2 rounded-ctl px-4 text-sm font-medium phone:h-tap ${on ? 'bg-brand text-brand-foreground shadow-btn' : 'border border-input bg-background hover:bg-subtle'}">${ic(t.icon)}${esc(t.label)}</button>`; }).join('')}</div>`;
}

function impChoose() {
  const t = impType();
  return `<div class="grid grid-cols-5 gap-4 phone:grid-cols-1">
    ${card(`<ol class="grid gap-4 text-sm">
      <li class="flex gap-3"><span class="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand/10 font-bold text-brand">1</span><span class="min-w-0 flex-1"><b class="block">Download the template</b><span class="block text-muted-foreground">One Excel file with the columns below, in order. Fill it in; do not rename the columns.</span><span class="mt-2 inline-block">${button('Download Template', { icon: 'download', act: 'imp-template' })}</span></span></li>
      <li class="flex gap-3"><span class="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand/10 font-bold text-brand">2</span><span class="min-w-0 flex-1"><b class="block">Choose your file</b><span class="block text-muted-foreground">An .xlsx up to 5 MB. Every row is read and checked first; nothing is saved yet.</span>
        <span class="mt-2 flex flex-wrap items-center gap-2">${button('Choose File', { icon: 'file-up', variant: 'primary', act: 'imp-choose' })}<span class="text-xs text-muted-foreground">Demo: this picks ${esc(t.file)}.</span></span></span></li>
    </ol>
    <p class="mt-4 flex items-start gap-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info">${ic('shield-check', 'icon mt-0.5 flex-none')}<span>The file is read once and deleted from the server. Lookups (a client, a status, a type, a lead) are matched by name or code; one that is not found is a problem row, never a guess.</span></p>`, { title: `Import ${t.label}`, cls: 'col-span-3 phone:col-span-1' })}
    ${card(`<ul class="divide-y divide-border/70">${t.columns.map(([n, req, help]) => `<li class="flex items-start gap-2 px-4 py-2.5 text-sm"><span class="min-w-0 flex-1"><b class="block font-medium">${esc(n)}</b>${help ? `<span class="block text-xs text-muted-foreground">${esc(help)}</span>` : ''}</span>${pill(req ? 'Required' : 'Optional', req ? 'brand' : 'muted')}</li>`).join('')}</ul>`, { title: 'Template Columns', padded: false, cls: 'col-span-2 phone:col-span-1' })}
  </div>`;
}

function impReview() {
  const t = impType();
  const ready = impReady();
  const stat = (label, n, tone) => `<div class="${CARD} p-3.5"><p class="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">${label}</p><p class="mt-1 text-2xl font-bold tabular-nums ${tone}">${n}</p></div>`;
  const problems = `<table class="w-full table-fixed text-sm phone:hidden"><thead><tr><th class="${TH} w-[10%]">Row</th><th class="${TH} w-[22%]">Field</th><th class="${TH}">Problem</th></tr></thead>
      <tbody>${t.problems.map(([r, f, m]) => `<tr class="border-t border-border"><td class="px-4 py-3 font-mono">${r}</td><td class="truncate px-4 py-3 font-medium">${esc(f)}</td><td class="px-4 py-3 text-error">${esc(m)}</td></tr>`).join('')}</tbody></table>
    <ul class="divide-y divide-border/70 desk:hidden">${t.problems.map(([r, f, m]) => `<li class="px-4 py-3 text-sm"><span class="flex items-center gap-2"><b>Row ${r}</b>${pill(f, 'muted')}</span><span class="mt-1 block text-error">${esc(m)}</span></li>`).join('')}</ul>`;
  const rows = t.ready.slice(0, 5);
  const readyList = `<ul class="divide-y divide-border/70">${rows.map((r) => `<li class="flex items-center gap-3 px-4 py-2.5 text-sm">${ic('circle-check', 'icon flex-none text-success')}<span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(r[0])}</b>${r[1] ? `<span class="block truncate text-xs text-muted-foreground">${esc(r[1])}</span>` : ''}</span></li>`).join('')}</ul><p class="border-t border-border/60 px-4 py-2.5 text-xs text-muted-foreground">${ready > rows.length ? `and ${ready - rows.length} more ready rows` : 'All the ready rows are shown'}.</p>`;
  return `<div class="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-border/70 bg-subtle px-4 py-3 text-sm">${ic('file-spreadsheet', 'icon text-muted-foreground')}<b>${esc(t.file)}</b><span class="text-muted-foreground">read and deleted from the server</span><span class="ml-auto">${button('Choose Another File', { icon: 'file-up', act: 'imp-reset' })}</span></div>
    <div class="mb-4 grid grid-cols-3 gap-3">${stat('Rows Read', t.total, '')}${stat('Ready to Import', ready, 'text-success')}${stat('Problem Rows', t.problems.length, 'text-error')}</div>
    <div class="grid grid-cols-2 gap-4 phone:grid-cols-1">
      ${card(problems, { title: `Problem Rows (${t.problems.length})`, padded: false, actions: button('Download', { icon: 'download', variant: 'ghost', act: 'imp-problems' }) })}
      ${card(readyList, { title: `Ready Rows (${ready})`, padded: false })}
    </div>
    <div class="mt-4 flex flex-wrap items-center justify-end gap-3 phone:flex-col-reverse phone:items-stretch"><p class="mr-auto text-sm text-muted-foreground phone:mr-0">Only the ${ready} ready rows are imported, in one transaction. Problem rows are left out; fix them in the file and import it again.</p>${button(`Import ${ready} ${t.label}`, { icon: 'file-check', variant: 'primary', act: 'imp-run', disabled: !ready })}</div>`;
}

function impDone() {
  const t = impType();
  const ready = impReady();
  return card(`<div class="flex flex-col items-center gap-3 px-4 py-6 text-center">
      <span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-success-soft text-success">${ic('circle-check', 'icon h-7 w-7')}</span>
      <div><p class="text-lg font-semibold">Imported ${ready} ${t.label.toLowerCase()}</p><p class="mt-1 text-sm text-muted-foreground">${t.problems.length} problem ${t.problems.length === 1 ? 'row was' : 'rows were'} left out. Each imported record is in the Audit Trail.</p></div>
    </div>
    ${facts([['Rows Read', String(t.total)], ['Imported', String(ready)], ['Left Out (Problem Rows)', String(t.problems.length)], ['By', `${me().fullName} on ${fmt(TODAY)}`], ['The File', 'Deleted from the server']])}
    <div class="mt-4 flex flex-wrap justify-end gap-2 phone:flex-col-reverse">${button('Download Problem Rows', { icon: 'download', act: 'imp-problems' })}${button('Import Another File', { icon: 'file-up', act: 'imp-reset' })}${button(`Open ${t.label}`, { icon: 'arrow-right', variant: 'primary', href: `#${t.list}` })}</div>`, { title: 'Result' });
}

function viewImports() {
  if (!can('imports.clients', 'add')) return pageHeader('Imports') + card(emptyState('lock', 'You Do Not Have Access to This Page', 'Imports are for administrators.'), { padded: false });
  const body = IMP.step === 'choose' ? impChoose() : IMP.step === 'review' ? impReview() : impDone();
  return pageHeader('Imports', 'Load clients, projects and servers from Excel. Every row is checked before anything is saved.')
    + impSteps()
    + (IMP.step === 'choose' ? impTypePicker() : `<p class="mb-3 text-sm text-muted-foreground">${ic(impType().icon, 'icon mr-1 inline')}Importing <b>${esc(impType().label)}</b></p>`)
    + dataState(body, IMP.step === 'choose' ? body : card(emptyState('file-spreadsheet', 'No File Chosen', 'Choose a file to review its rows.', button('Choose File', { icon: 'file-up', variant: 'primary', act: 'imp-reset' })), { padded: false }));
}

Object.assign(ACTIONS_EXTRA, {
  'imp-type': (el) => { IMP.type = el.dataset.type; render(); },
  'imp-template': () => toast(`${impType().label.toLowerCase()}-template.xlsx downloaded: ${impType().columns.length} columns. (Demo)`),
  'imp-choose': () => { IMP.step = 'review'; render(); },
  'imp-reset': () => { IMP.step = 'choose'; render(); },
  'imp-problems': () => toast(`${impType().label.toLowerCase()}-problem-rows.xlsx downloaded: each problem row with its reason. (Demo)`),
  'imp-run': () => confirmDialog({ title: `Import ${impType().label}`, text: `Import the ${impReady()} ready rows now, in one transaction? Either all of them are saved or none. The ${impType().problems.length} problem rows are left out.`, yes: 'Import', icon: 'file-check', onYes: () => { IMP.step = 'done'; render(); toast(`${impReady()} ${impType().label.toLowerCase()} imported. (Demo)`); } }),
});
