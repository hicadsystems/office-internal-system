/*
 * vault-ops: the operations around the vault (WP7), administrators only, drawn to D5's demo
 * (docs/design/demo/55-vault-ops.js, viewVaultImport and viewVaultOps). Never a secret value on these pages: not in
 * the preview, the result, the checklist or a toast.
 *
 *   mountVaultImport(outlet, { info })       (#vault/import; imports.secrets add) the one-time move of the passwords
 *                                            kept in spreadsheets: 1 Template and File (VPS, cPanel, Database or
 *                                            Generic; Download Template; Choose File), 2 Map the Columns (each column of
 *                                            the file to Label, Scope, a template field, Notes or Ignore, the matching
 *                                            names chosen), 3 Preview (every value masked; the rows ready and the problem
 *                                            rows by row and field, 10 a page), 4 Import and Close (one transaction, then
 *                                            the closing checklist: change each password, delete the spreadsheet, delete
 *                                            the chat and e-mail copies; it ticks and counts, labels only)
 *   mountVaultOperations(outlet, { info })   (#vault/operations; vault.operations) the restore drill history (10 a
 *                                            page) and Record Drill, the banner (a drill due at vault.drill_days, or
 *                                            green with the next due day), the key custodians (names and dates) with
 *                                            Record a Check, Name Custodian and Change (owner, 17/12/2026), and a
 *                                            warning on a holder who is no longer an active administrator
 *
 * The chosen file stays in the browser: the server reads it in memory for each step and keeps nothing of it. The
 * checklist's ticks live in this page only (D5: "The checklist ticks and counts").
 */
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { can } from '../core/access.js';
import { formatDisplayDate, parseDisplayDate, wireDateField } from '../core/dates.js';
import { h, cx } from '../ui/html.js';
import { CARD, TH } from '../ui/classes.js';
import { pageHeader } from '../ui/page-header.js';
import { card } from '../ui/card.js';
import { button } from '../ui/button.js';
import { pill } from '../ui/pill.js';
import { avatar } from '../ui/avatar.js';
import { emptyState } from '../ui/empty-state.js';
import { pager, PAGE_SIZE } from '../ui/pager.js';
import { field, textInput, selectInput, setFieldError, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';

const XLSX = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TEXTAREA = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15';
const STEPS = [['setup', 'Template and File'], ['map', 'Map the Columns'], ['preview', 'Preview'], ['done', 'Import and Close']];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const dots = () => h('span', { className: 'font-mono tracking-[0.3em] text-muted-foreground', 'aria-label': 'Hidden', text: '••••••••' });
const note = (name, text) => h('p', { className: 'flex items-start gap-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info' }, [
  icon(name, 'icon mt-0.5 flex-none'),
  h('span', { text }),
]);
const stepBadge = (n) => h('span', { className: 'flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand/10 font-bold text-brand', text: String(n) });

/** A list paged here at the shared page size: draw(rowsOfThePage) gives the page's nodes; the pager sits under it. */
function pagedList(all, draw) {
  const body = h('div');
  const meta = (page) => ({ page, pageSize: PAGE_SIZE, total: all.length, totalPages: Math.max(1, Math.ceil(all.length / PAGE_SIZE)) });
  let at = 1;
  const show = (page) => {
    at = page;
    body.replaceChildren(...[].concat(draw(all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE))));
    bar.update(meta(page));
  };
  const bar = pager({ meta: meta(1), onPage: show });
  show(1);
  const nodes = all.length > PAGE_SIZE ? [body, bar] : [body];
  nodes.redraw = () => show(at);
  return nodes;
}

// ==================================================================================================== Import Passwords

export async function mountVaultImport(outlet, { info } = {}) {
  const header = pageHeader({ title: info ? info.title : 'Import Passwords', subtitle: info ? info.subtitle : '' });
  if (!can('imports.secrets', 'add')) {
    outlet.replaceChildren(header, card({ padded: false, body: emptyState({ icon: 'lock', title: 'You Do Not Have Access to This Page', text: 'Importing passwords is for administrators.' }) }));
    return null;
  }
  const templates = (await api.get('/api/vault/import')).data || [];
  const st = { t: templates.find((x) => x.code === 'DATABASE') || templates[0], step: 'setup', file: null, columns: null, map: {}, review: null, result: null, ticked: {}, busy: false };
  const body = h('div');
  const picker = h('input', { type: 'file', accept: XLSX, className: 'hidden', 'aria-hidden': 'true', tabindex: '-1' });
  picker.addEventListener('change', () => {
    const f = picker.files && picker.files[0];
    picker.value = '';
    if (f) chooseFile(f);
  });
  outlet.replaceChildren(header, body, picker);
  draw();
  return null;

  // ---- drawing

  function draw() {
    const step = { setup: setupStep, map: mapStep, preview: previewStep, done: doneStep }[st.step];
    body.replaceChildren(steps(), step());
  }

  function steps() {
    const at = STEPS.findIndex(([k]) => k === st.step);
    return h('ol', { className: 'mb-4 flex flex-wrap gap-2 text-sm', dataset: { importSteps: '' } }, STEPS.map(([, label], i) => h('li', {
      className: cx('inline-flex items-center gap-2 rounded-full px-3 py-1.5 font-medium', i === at ? 'bg-brand text-brand-foreground' : i < at ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'),
      'aria-current': i === at ? 'step' : undefined,
    }, [
      h('span', { className: 'flex h-5 w-5 items-center justify-center rounded-full bg-background/30 text-2xs font-bold' }, i < at ? icon('check', 'icon h-3 w-3') : String(i + 1)),
      label,
    ])));
  }

  function setupStep() {
    const t = st.t;
    const tiles = h('div', { className: 'grid grid-cols-4 gap-2 phone:grid-cols-2', role: 'radiogroup', 'aria-label': 'Template' }, templates.map((x) => {
      const on = x.code === t.code;
      return h('button', {
        type: 'button',
        role: 'radio',
        'aria-checked': String(on),
        dataset: { template: x.code },
        className: cx('flex h-control items-center justify-center gap-1.5 rounded-ctl px-2 text-sm font-medium phone:h-tap', on ? 'bg-brand text-brand-foreground shadow-btn' : 'border border-input bg-background hover:bg-subtle'),
        onClick: () => { if (!on) { st.t = x; draw(); } },
      }, [icon(x.icon), x.label]);
    }));
    const choose = button({ label: st.busy ? 'Reading the File...' : 'Choose File', icon: 'file-up', variant: 'primary', disabled: st.busy, onClick: () => picker.click() });
    const left = card({
      title: 'Import Passwords',
      className: 'col-span-3 phone:col-span-1',
      body: h('div', { className: 'grid gap-4 text-sm' }, [
        h('div', {}, [
          h('span', { className: 'mb-1 block text-xs font-semibold text-muted-foreground', text: 'Template *' }),
          tiles,
          h('span', { className: 'mt-1 block text-xs text-muted-foreground', text: 'One template a file: a spreadsheet of VPS logins is one file, the databases another.' }),
        ]),
        h('div', { className: 'flex flex-wrap items-center gap-2' }, [
          button({ label: 'Download Template', icon: 'download', onClick: downloadTemplate }),
          choose,
        ]),
        note('shield-check', 'The file is read in memory the moment you choose it and is never saved on the server. Its values go straight to encryption; nothing is shown back to you.'),
      ]),
    });
    const columns = h('ul', { className: 'divide-y divide-border/70', dataset: { templateColumns: '' } }, t.columns.map((c) => h('li', { className: 'flex items-center gap-2 px-4 py-2.5 text-sm' }, [
      h('span', { className: 'min-w-0 flex-1' }, [
        h('b', { className: 'block font-medium', text: c.target === 'pair' ? 'Keys and Values' : c.header }),
        c.help ? h('span', { className: 'block text-xs text-muted-foreground', text: c.help }) : null,
      ]),
      c.secret && c.target !== 'pair' ? pill('Secret', 'warning', 'lock') : null,
    ])));
    return h('div', { className: 'grid grid-cols-5 gap-4 phone:grid-cols-1' }, [
      left,
      card({ title: `${t.label} Template Columns`, padded: false, className: 'col-span-2 phone:col-span-1', body: columns }),
    ]);
  }

  function mapStep() {
    const t = st.t;
    const options = [...t.targets.map((x) => ({ value: x.value, label: x.label })), { value: '', label: 'Ignore this column' }];
    const rows = st.columns.columns.map((c) => h('div', { className: 'grid grid-cols-2 items-center gap-3 phone:grid-cols-1 phone:gap-1', dataset: { mapColumn: c.index } }, [
      h('div', { className: 'flex min-w-0 items-center gap-2 rounded-ctl border border-border bg-subtle px-3 py-2 text-sm' }, [
        icon('columns-3', 'icon flex-none text-muted-foreground'),
        h('b', { className: 'min-w-0 flex-1 truncate font-medium', text: c.header }),
      ]),
      selectInput({ name: `map-${c.index}`, options, value: st.map[c.index] ?? '', placeholder: null, 'aria-label': `What the column ${c.header} holds` }),
    ]));
    const preview = button({ label: st.busy ? 'Checking...' : 'Preview', icon: 'eye', variant: 'primary', disabled: st.busy, onClick: runPreview });
    preview.dataset.importPreview = '';
    return card({
      title: 'Map the Columns',
      body: [
        h('p', { className: 'mb-4 text-sm text-muted-foreground', text: `${st.file.name} has ${plural(st.columns.columns.length, 'column', 'columns')} and ${plural(st.columns.rowCount, 'row', 'rows')}. Tell the system what each column holds. The columns that match the ${t.label} template by name are chosen for you.` }),
        h('div', { className: 'grid gap-3' }, rows),
        h('div', { className: 'mt-4' }, note('info', 'The Scope column is matched by name: a server\'s name, "Project · Environment", a project\'s name, or the word Company. A name that is not found is a problem row in the preview.')),
        h('div', { className: 'mt-4 flex flex-wrap justify-end gap-2 phone:flex-col-reverse' }, [
          button({ label: 'Back', icon: 'arrow-left', onClick: () => { st.step = 'setup'; draw(); } }),
          preview,
        ]),
      ],
    });
  }

  function stat(label, n, tone, key) {
    return h('div', { className: cx(CARD, 'p-3.5'), dataset: { stat: key } }, [
      h('p', { className: 'text-2xs font-semibold uppercase tracking-wider text-muted-foreground', text: label }),
      h('p', { className: cx('mt-1 text-2xl font-bold tabular-nums', tone), text: String(n) }),
    ]);
  }

  function checkPill(ready, short) {
    return ready ? pill('Ready', 'success', short ? null : 'circle-check') : pill('Problem', 'error', short ? null : 'circle-alert');
  }

  function previewRows(list) {
    return [
      h('table', { className: 'w-full table-fixed text-sm phone:hidden', dataset: { previewRows: '' } }, [
        h('thead', {}, h('tr', {}, [
          h('th', { className: cx(TH, 'w-[8%]'), scope: 'col', text: 'Row' }),
          h('th', { className: cx(TH, 'w-[32%]'), scope: 'col', text: 'Label' }),
          h('th', { className: cx(TH, 'w-[28%]'), scope: 'col', text: 'Scope' }),
          h('th', { className: cx(TH, 'w-[16%]'), scope: 'col', text: 'Values' }),
          h('th', { className: cx(TH, 'w-[16%]'), scope: 'col', text: 'Check' }),
        ])),
        h('tbody', {}, list.map((r) => h('tr', { className: 'border-t border-border', dataset: { previewRow: r.row } }, [
          h('td', { className: 'px-4 py-3 font-mono', text: String(r.row) }),
          h('td', { className: 'truncate px-4 py-3 font-medium' }, r.label ? r.label : h('span', { className: 'font-normal text-muted-foreground', text: '(empty)' })),
          h('td', { className: 'truncate px-4 py-3 text-muted-foreground', text: r.scope }),
          h('td', { className: 'px-4 py-3' }, dots()),
          h('td', { className: 'px-4 py-3' }, checkPill(r.ready)),
        ]))),
      ]),
      h('ul', { className: 'divide-y divide-border/70 desk:hidden' }, list.map((r) => h('li', { className: 'px-4 py-3 text-sm' }, [
        h('span', { className: 'flex items-center gap-2' }, [h('b', { className: 'min-w-0 flex-1 truncate', text: r.label || '(empty)' }), checkPill(r.ready, true)]),
        h('span', { className: 'block truncate text-xs text-muted-foreground', text: `Row ${r.row} · ${r.scope}` }),
        h('span', { className: 'mt-1 block' }, dots()),
      ]))),
    ];
  }

  function problemRows(list) {
    return [
      h('table', { className: 'w-full table-fixed text-sm phone:hidden', dataset: { problems: '' } }, [
        h('thead', {}, h('tr', {}, [
          h('th', { className: cx(TH, 'w-[10%]'), scope: 'col', text: 'Row' }),
          h('th', { className: cx(TH, 'w-[22%]'), scope: 'col', text: 'Field' }),
          h('th', { className: TH, scope: 'col', text: 'Problem' }),
        ])),
        h('tbody', {}, list.map((p) => h('tr', { className: 'border-t border-border', dataset: { problemRow: p.row } }, [
          h('td', { className: 'px-4 py-3 align-top font-mono', text: String(p.row) }),
          h('td', { className: 'break-words px-4 py-3 align-top font-medium', text: p.field }),
          h('td', { className: 'break-words px-4 py-3 align-top text-error', text: p.problem }),
        ]))),
      ]),
      h('ul', { className: 'divide-y divide-border/70 desk:hidden' }, list.map((p) => h('li', { className: 'px-4 py-3 text-sm' }, [
        h('span', { className: 'flex flex-wrap items-center gap-2' }, [h('b', { text: `Row ${p.row}` }), pill(p.field, 'muted')]),
        h('span', { className: 'mt-1 block break-words text-error', text: p.problem }),
      ]))),
    ];
  }

  function previewStep() {
    const r = st.review;
    const go = button({ label: `Import ${plural(r.readyCount, 'Secret', 'Secrets')}`, icon: 'file-lock-2', variant: 'primary', disabled: !r.readyCount || st.busy, onClick: runImport });
    go.dataset.importRun = '';
    return h('div', {}, [
      h('div', { className: 'mb-4 grid grid-cols-3 gap-3' }, [
        stat('Rows Read', r.rowsRead, '', 'read'),
        stat('Ready to Import', r.readyCount, 'text-success', 'ready'),
        stat('Problem Rows', r.problemRowCount, 'text-error', 'problems'),
      ]),
      note('eye-off', 'Every value is masked here and stays masked: the values in your file are never shown back, only checked for being there. The preview lists labels and scopes.'),
      h('div', { className: 'mt-4' }, card({ title: `${st.t.label} Secrets in ${st.file.name}`, padded: false, body: r.rows.length ? pagedList(r.rows, previewRows) : emptyState({ icon: 'file-spreadsheet', title: 'No Rows', text: 'The file has no rows under its first.' }) })),
      h('div', { className: 'mt-4' }, card({
        title: `Problem Rows (${r.problemRowCount})`,
        padded: false,
        body: r.problems.length ? pagedList(r.problems, problemRows) : emptyState({ icon: 'circle-check', title: 'No Problem Rows', text: 'Every row is ready to import.' }),
      })),
      h('div', { className: 'mt-4 flex flex-wrap items-center justify-end gap-3 phone:flex-col-reverse phone:items-stretch' }, [
        h('p', { className: 'mr-auto text-sm text-muted-foreground phone:mr-0', text: `${plural(r.readyCount, 'secret is', 'secrets are')} imported in one transaction, each one recorded in the Audit Trail without its value. The ${plural(r.problemRowCount, 'problem row is', 'problem rows are')} left out.` }),
        button({ label: 'Back', icon: 'arrow-left', onClick: () => { st.step = 'map'; draw(); } }),
        go,
      ]),
    ]);
  }

  function doneStep() {
    const r = st.result;
    const items = [
      ...r.secrets.map((x) => ({ key: `pw${x.id}`, title: `Change the password: ${x.label}`, sub: x.scope })),
      { key: 'sheet', title: 'Delete the spreadsheet', sub: `${st.file.name}: from every computer, the downloads folder, the cloud drive and the recycle bin.` },
      { key: 'chat', title: 'Delete the chat and e-mail copies', sub: 'Any message that carried these passwords: WhatsApp, Telegram, e-mail, shared notes.' },
    ];
    const count = () => items.filter((x) => st.ticked[x.key]).length;
    const counter = h('span', { dataset: { checklistCount: '' } });
    const showCount = () => {
      const n = count();
      counter.replaceChildren(pill(`${n} of ${items.length} done`, n === items.length ? 'success' : 'warning'));
    };
    const list = pagedList(items, (page) => h('ul', { className: 'divide-y divide-border/70', dataset: { checklist: '' } }, page.map((x) => {
      const box = h('input', { type: 'checkbox', className: 'mt-0.5 h-4 w-4 flex-none rounded border-input accent-brand', dataset: { tick: x.key } });
      box.checked = !!st.ticked[x.key];
      const title = h('b', { className: cx('block font-medium', st.ticked[x.key] && 'text-muted-foreground line-through'), text: x.title });
      box.addEventListener('change', () => {
        st.ticked[x.key] = box.checked;
        title.classList.toggle('line-through', box.checked);
        title.classList.toggle('text-muted-foreground', box.checked);
        showCount();
      });
      return h('li', {}, h('label', { className: 'flex cursor-pointer items-start gap-3 px-4 py-3 text-sm hover:bg-subtle' }, [
        box,
        h('span', { className: 'min-w-0 flex-1' }, [title, h('span', { className: 'block break-words text-xs text-muted-foreground', text: x.sub })]),
      ]));
    })));
    showCount();
    return h('div', {}, [
      h('div', { className: 'mb-4 flex items-start gap-3 rounded-card border border-success/30 bg-success-soft px-4 py-3 text-success', role: 'status', dataset: { importResult: '' } }, [
        icon('circle-check', 'icon mt-0.5 flex-none'),
        h('span', { className: 'text-sm' }, [
          h('b', { text: `Imported ${plural(r.imported, 'secret', 'secrets')}.` }),
          ` Each is encrypted and in the Audit Trail without its value; ${plural(r.problemRowCount, 'problem row was', 'problem rows were')} left out. The file was never saved on the server.`,
        ]),
      ]),
      card({
        title: 'Closing Checklist',
        padded: false,
        actions: counter,
        body: [
          h('p', { className: 'border-b border-border/60 px-4 py-3 text-sm text-muted-foreground', text: 'These passwords sat in a spreadsheet and in chats, so treat them as seen. Change each one where it is used, enter the new value on the secret, then clear out the old copies. Tick each as you go.' }),
          ...list,
        ],
      }),
      h('div', { className: 'mt-4 flex flex-wrap justify-end gap-2 phone:flex-col-reverse' }, [
        button({ label: 'Import Another File', icon: 'file-up', onClick: reset }),
        button({ label: 'Open the Vault', icon: 'arrow-right', variant: 'primary', href: '#vault' }),
      ]),
    ]);
  }

  // ---- actions

  function reset() {
    Object.assign(st, { step: 'setup', file: null, columns: null, map: {}, review: null, result: null, ticked: {}, busy: false });
    draw();
  }

  function mapQuery() {
    return encodeURIComponent(st.columns.columns.map((c) => `${c.index}:${st.map[c.index] || ''}`).join(';'));
  }

  function readMap() {
    for (const c of st.columns.columns) {
      const sel = body.querySelector(`select[name="map-${c.index}"]`);
      if (sel) st.map[c.index] = sel.value;
    }
  }

  async function downloadTemplate() {
    try {
      await api.downloadFile(`/api/vault/import/${st.t.code}/template`, `${st.t.label.toLowerCase()}-secrets-template.xlsx`);
    } catch (err) {
      toast(err.message || 'The template could not be downloaded.', 'error');
    }
  }

  async function chooseFile(file) {
    if (file.size > st.t.maxFileBytes) {
      toast('The file is larger than 5 MB. Split it into smaller files.', 'error');
      return;
    }
    st.busy = true;
    draw();
    try {
      const columns = (await api.postBytes(`/api/vault/import/${st.t.code}/columns`, file)).data;
      const map = {};
      for (const c of columns.columns) map[c.index] = c.target;
      Object.assign(st, { step: 'map', file, columns, map, review: null, result: null, busy: false });
    } catch (err) {
      st.busy = false;
      toast(err.message || 'The file could not be read.', 'error');
    }
    draw();
  }

  async function runPreview() {
    readMap();
    st.busy = true;
    draw();
    try {
      st.review = (await api.postBytes(`/api/vault/import/${st.t.code}/review?map=${mapQuery()}`, st.file)).data;
      st.step = 'preview';
    } catch (err) {
      toast(err.message || 'The file could not be checked.', 'error');
    }
    st.busy = false;
    draw();
  }

  async function runImport() {
    const r = st.review;
    const ok = await confirmDialog({
      title: 'Import Secrets',
      message: `Import ${plural(r.readyCount, 'secret', 'secrets')} now, in one transaction? Each is encrypted and audited without its value. The ${plural(r.problemRowCount, 'problem row is', 'problem rows are')} left out, and the file is not kept.`,
      confirmLabel: 'Import',
      icon: 'file-lock-2',
    });
    if (!ok) return;
    st.busy = true;
    draw();
    try {
      st.result = (await api.postBytes(`/api/vault/import/${st.t.code}?map=${mapQuery()}&expect=${r.readyCount}`, st.file)).data;
      Object.assign(st, { step: 'done', ticked: {}, busy: false });
      toast(`${plural(st.result.imported, 'secret', 'secrets')} imported.`);
      draw();
    } catch (err) {
      st.busy = false;
      toast(err.message || 'Nothing was imported.', 'error');
      // the file or the secrets on file changed since the preview: check the same file again
      if (err.code === 'IMPORT_CHANGED') await runPreview();
      else draw();
    }
  }
}

// ==================================================================================================== Restore Drill and Keys

const RESULT_PILL = { passed: ['Passed', 'success', 'circle-check'], partial: ['Partly', 'warning', 'triangle-alert'], failed: ['Failed', 'error', 'circle-x'] };
const resultPill = (r) => { const x = RESULT_PILL[r] || [r, 'neutral', null]; return pill(x[0], x[1], x[2]); };
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function mountVaultOperations(outlet, { info } = {}) {
  const canAdd = can('vault.operations', 'add');
  const record = canAdd ? button({ label: 'Record Drill', icon: 'plus', variant: 'primary', onClick: () => openDrillForm() }) : null;
  const header = pageHeader({ title: info ? info.title : 'Restore Drill and Keys', subtitle: info ? info.subtitle : '', actions: record ? [record] : null });
  const banner = h('div');
  const history = h('div');
  const pg = pager({ meta: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 }, onPage: (n) => loadDrills(n) });
  const custodians = h('div');
  const custodianActions = h('span');
  let custodianList = [];
  const about = card({
    title: 'About This Page',
    className: 'text-sm',
    body: [
      h('p', { className: 'text-muted-foreground', text: 'The key itself is never on this page, and never in the system: each custodian keeps an offline copy. Where the copies are kept, how one is checked and what to do if one is lost is in the key-custody runbook.' }),
      h('p', { className: 'mt-2 text-muted-foreground', text: 'A drill restores an encrypted backup and the key onto a clean machine, then reads a canary secret made for the drill (the restore-drill runbook).' }),
    ],
  });
  outlet.replaceChildren(
    header,
    banner,
    h('div', { className: 'grid grid-cols-5 gap-4 phone:grid-cols-1' }, [
      card({ title: 'Drill History', padded: false, className: 'col-span-3 phone:col-span-1', body: [history, pg] }),
      h('div', { className: 'col-span-2 grid content-start gap-4 phone:col-span-1' }, [
        card({ title: 'Key Custodians', padded: false, actions: custodianActions, body: custodians }),
        about,
      ]),
    ]),
  );
  history.parentElement.dataset.drillHistory = '';
  custodians.parentElement.dataset.custodians = '';
  await Promise.all([loadStatus(), loadDrills(1)]);
  return null;

  async function loadStatus() {
    try {
      const s = (await api.get('/api/vault/operations')).data;
      drawBanner(s);
      drawCustodians(s.custodians);
    } catch (err) {
      banner.replaceChildren();
      custodians.replaceChildren(emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The page could not be loaded.' }));
    }
  }

  function drawBanner(s) {
    if (s.overdue) {
      const lead = s.lastDrill ? `The last drill was ${s.ageDays} days ago.` : 'No restore drill is recorded.';
      banner.replaceChildren(h('div', { className: 'mb-4 flex items-start gap-3 rounded-card border border-warning/40 bg-warning-soft px-4 py-3 text-warning', role: 'alert', dataset: { drillBanner: 'due' } }, [
        icon('triangle-alert', 'icon mt-0.5 flex-none'),
        h('span', { className: 'min-w-0 flex-1 text-sm' }, [
          h('b', { text: lead }),
          ` A drill is due at least every ${s.drillDays} days (the setting vault.drill_days). Restore the latest backup and the key onto a clean machine, read the canary secret, then record it here. The daily job reminds the administrators.`,
        ]),
      ]));
      return;
    }
    banner.replaceChildren(h('div', { className: 'mb-4 flex items-start gap-3 rounded-card border border-success/30 bg-success-soft px-4 py-3 text-success', role: 'status', dataset: { drillBanner: 'ok' } }, [
      icon('circle-check', 'icon mt-0.5 flex-none'),
      h('span', { className: 'min-w-0 flex-1 text-sm' }, [
        h('b', { text: `The last drill was ${s.ageDays === 0 ? 'today' : `${s.ageDays} ${s.ageDays === 1 ? 'day' : 'days'} ago`}.` }),
        ` The next is due by ${formatDisplayDate(s.nextDueOn)}.`,
      ]),
    ]));
  }

  function drawCustodians(list) {
    custodianList = list;
    const free = list.length < 2;
    custodianActions.replaceChildren(...(canAdd && free && list.length ? [button({ label: 'Name Custodian', icon: 'user-plus', variant: 'ghost', onClick: () => openCustodianForm(null) })] : []));
    if (!list.length) {
      custodians.replaceChildren(emptyState({
        icon: 'key-round',
        title: 'No Custodians Named',
        text: 'The owner names the two administrators who each hold an offline copy of the key.',
        action: canAdd ? button({ label: 'Name Custodian', icon: 'user-plus', variant: 'primary', onClick: () => openCustodianForm(null) }) : null,
      }));
      return;
    }
    custodians.replaceChildren(h('ul', { className: 'divide-y divide-border/70' }, list.map((c) => h('li', { className: 'px-4 py-3 text-sm', dataset: { custodian: c.copy } }, [
      h('div', { className: 'flex items-center gap-3' }, [
        avatar({ person: c.person }),
        h('span', { className: 'min-w-0 flex-1' }, [
          h('b', { className: 'block truncate font-medium', text: c.person.fullName }),
          h('span', { className: 'block text-xs text-muted-foreground', text: `Copy ${c.copy} · holds it since ${formatDisplayDate(c.holdsSince)}` }),
        ]),
        h('span', { className: 'flex-none text-right text-xs text-muted-foreground' }, [
          h('span', { className: 'block', text: 'Last checked' }),
          h('b', { className: 'text-sm font-medium text-foreground', dataset: { lastChecked: '' }, text: c.lastCheckedOn ? formatDisplayDate(c.lastCheckedOn) : 'Never' }),
        ]),
        canAdd ? h('span', { className: 'flex flex-none' }, [
          button({ label: '', icon: 'calendar-check', variant: 'ghost', ariaLabel: `Record a check by ${c.person.fullName}`, onClick: () => openCheckForm(c) }),
          button({ label: '', icon: 'pencil', variant: 'ghost', ariaLabel: `Change the custodian of copy ${c.copy}`, onClick: () => openCustodianForm(c.copy) }),
        ]) : null,
      ]),
      c.needsNewHolder ? h('p', { className: 'mt-2 flex items-start gap-2 rounded-ctl bg-warning-soft px-3 py-2 text-xs text-warning', dataset: { needsNewHolder: '' } }, [
        icon('triangle-alert', 'icon mt-0.5 flex-none'),
        h('span', { text: `No longer an active administrator. Name a new holder for copy ${c.copy} and renew the copy (the key-custody runbook).` }),
      ]) : null,
    ]))));
  }

  /** Name Custodian (a copy with no holder) or Change (a row's copy): an active administrator, the day they took it. */
  async function openCustodianForm(copy) {
    let admins;
    try {
      admins = (await api.get('/api/vault/drills/choices')).data;
    } catch (err) {
      toast(err.message || 'Could not open the custodian.', 'error');
      return;
    }
    const taken = custodianList.map((c) => c.copy);
    const which = copy || ['A', 'B'].find((x) => !taken.includes(x)) || 'A';
    const was = custodianList.find((c) => c.copy === which);
    const holder = was && admins.find((u) => u.id === was.person.id);
    const date = wireDateField(textInput({ name: 'holdsSince', value: formatDisplayDate(todayLocal()), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
    const form = h('form', { className: 'grid gap-4', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Copy', control: h('div', { className: 'rounded-ctl border border-border bg-subtle px-3 py-2 text-sm', text: `Copy ${which}` }) }),
      field({
        label: 'Administrator *',
        hint: 'An active administrator who does not hold the other copy.',
        control: selectInput({ name: 'userId', options: admins.map((u) => ({ value: u.id, label: u.fullName })), value: holder ? holder.id : '', placeholder: holder ? null : '-- Select --' }),
      }),
      field({ label: 'Holds It Since *', hint: was ? 'The day the new holder took the copy. Their last check starts again.' : 'The day they took the copy.', control: date }),
    ]);
    const dlg = openDialog({ title: was ? `Change Custodian: Copy ${which}` : 'Name Custodian', size: 'sm', body: form });
    const save = button({ label: 'Save Custodian', icon: 'key-round', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

    async function submit() {
      clearFieldErrors(form);
      const val = (n) => (form.querySelector(`[name="${n}"]`) || {}).value || '';
      const day = parseDisplayDate(val('holdsSince'));
      if (!val('userId')) { setFieldError(form, 'userId', 'Choose the administrator who holds the copy.'); return; }
      if (!day) { setFieldError(form, 'holdsSince', day === '' ? 'Enter the day they took the copy.' : 'Enter a real date (dd/mm/yyyy).'); return; }
      save.disabled = true;
      try {
        const c = (await api.post('/api/vault/custodians', { copy: which, userId: val('userId'), holdsSince: day })).data;
        dlg.close('saved');
        toast(`Copy ${c.copy}: held by ${c.person.fullName}.`);
        await loadStatus();
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not save the custodian.', 'error');
      }
    }
  }

  async function loadDrills(n) {
    try {
      const r = await api.get(`/api/vault/drills?page=${n}`);
      pg.update(r.meta);
      pg.classList.toggle('hidden', r.meta.totalPages <= 1);
      if (!r.data.length) {
        history.replaceChildren(emptyState({
          icon: 'database-backup',
          title: 'No Drill Recorded Yet',
          text: 'Record the first drill before the vault holds real data.',
          action: canAdd ? button({ label: 'Record Drill', icon: 'plus', variant: 'primary', onClick: () => openDrillForm() }) : null,
        }));
        return;
      }
      history.replaceChildren(
        h('table', { className: 'w-full table-fixed text-sm phone:hidden' }, [
          h('thead', {}, h('tr', {}, [
            h('th', { className: cx(TH, 'w-[15%]'), scope: 'col', text: 'Date' }),
            h('th', { className: cx(TH, 'w-[28%]'), scope: 'col', text: 'Done By' }),
            h('th', { className: cx(TH, 'w-[15%]'), scope: 'col', text: 'Result' }),
            h('th', { className: TH, scope: 'col', text: 'Notes' }),
          ])),
          h('tbody', {}, r.data.map((x) => h('tr', { className: 'border-t border-border align-top', dataset: { drill: x.id } }, [
            h('td', { className: 'px-4 py-3 font-medium', text: formatDisplayDate(x.drilledOn) }),
            h('td', { className: 'px-4 py-3' }, h('span', { className: 'flex min-w-0 items-center gap-2' }, [avatar({ person: x.by, size: 'xs', className: 'flex-none' }), h('span', { className: 'truncate', text: x.by.fullName })])),
            h('td', { className: 'px-4 py-3' }, resultPill(x.result)),
            h('td', { className: 'break-words px-4 py-3 text-muted-foreground', text: x.notes || 'No notes.' }),
          ]))),
        ]),
        h('ul', { className: 'divide-y divide-border/70 desk:hidden' }, r.data.map((x) => h('li', { className: 'px-4 py-3 text-sm' }, [
          h('span', { className: 'flex items-center gap-2' }, [h('b', { className: 'min-w-0 flex-1', text: `${formatDisplayDate(x.drilledOn)} · ${x.by.fullName}` }), resultPill(x.result)]),
          h('span', { className: 'mt-1 block break-words text-xs text-muted-foreground', text: x.notes || 'No notes.' }),
        ]))),
      );
    } catch (err) {
      history.replaceChildren(emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The drill history could not be loaded.' }));
    }
  }

  async function openDrillForm() {
    let admins;
    try {
      admins = (await api.get('/api/vault/drills/choices')).data;
    } catch (err) {
      toast(err.message || 'Could not open Record Drill.', 'error');
      return;
    }
    const mine = admins.find((u) => u.me);
    const date = wireDateField(textInput({ name: 'drilledOn', value: formatDisplayDate(todayLocal()), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
    const notes = h('textarea', { name: 'notes', rows: '3', className: TEXTAREA, maxlength: '2000' });
    const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Date *', hint: 'The day the drill was done. Not in the future.', control: date }),
      field({ label: 'Done By *', control: selectInput({ name: 'doneBy', options: admins.map((u) => ({ value: u.id, label: u.fullName })), value: mine ? mine.id : '', placeholder: mine ? null : '-- Select --' }) }),
      field({
        label: 'Result *',
        className: 'col-span-2 phone:col-span-1',
        control: selectInput({ name: 'result', options: [{ value: 'passed', label: 'Passed: the canary read correctly' }, { value: 'partial', label: 'Partly: needed a fix, then passed' }, { value: 'failed', label: 'Failed' }], value: 'passed', placeholder: null }),
      }),
      field({ label: 'Notes', optional: true, className: 'col-span-2 phone:col-span-1', hint: 'What was restored, how long it took, what to correct in the runbook. Never a password or a key.', control: notes }),
    ]);
    const dlg = openDialog({ title: 'Record Restore Drill', body: form });
    const save = button({ label: 'Record Drill', icon: 'database-backup', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

    async function submit() {
      clearFieldErrors(form);
      const val = (n) => (form.querySelector(`[name="${n}"]`) || {}).value || '';
      const day = parseDisplayDate(val('drilledOn'));
      if (!day) { setFieldError(form, 'drilledOn', day === '' ? 'Enter the day the drill was done.' : 'Enter a real date (dd/mm/yyyy).'); return; }
      save.disabled = true;
      try {
        await api.post('/api/vault/drills', { drilledOn: day, doneBy: val('doneBy'), result: val('result'), notes: val('notes') });
        dlg.close('saved');
        toast('Drill recorded in the history.');
        await Promise.all([loadStatus(), loadDrills(1)]);
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not record the drill.', 'error');
      }
    }
  }

  function openCheckForm(c) {
    const date = wireDateField(textInput({ name: 'checkedOn', value: formatDisplayDate(todayLocal()), placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
    const form = h('form', { className: 'grid gap-4', novalidate: true, autocomplete: 'off' }, [
      field({ label: 'Custodian', control: h('div', { className: 'flex items-center gap-2 rounded-ctl border border-border bg-subtle px-3 py-2 text-sm' }, [avatar({ person: c.person, size: 'sm' }), h('span', { className: 'truncate', text: c.person.fullName })]) }),
      field({ label: 'Checked On *', hint: 'The day the custodian confirmed the copy is there and readable.', control: date }),
    ]);
    const dlg = openDialog({ title: `Record a Check: Copy ${c.copy}`, size: 'sm', body: form });
    const save = button({ label: 'Record Check', icon: 'calendar-check', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

    async function submit() {
      clearFieldErrors(form);
      const day = parseDisplayDate((form.querySelector('[name="checkedOn"]') || {}).value || '');
      if (!day) { setFieldError(form, 'checkedOn', day === '' ? 'Enter the day the copy was checked.' : 'Enter a real date (dd/mm/yyyy).'); return; }
      save.disabled = true;
      try {
        await api.post(`/api/vault/custodians/${c.id}/check`, { checkedOn: day });
        dlg.close('saved');
        toast(`Check recorded for copy ${c.copy}.`);
        await loadStatus();
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not record the check.', 'error');
      }
    }
  }
}
