/*
 * admin-imports (imports.clients, imports.projects, imports.servers; add): Administration → Imports, drawn to the demo
 * (docs/design/demo/35-imports.js, viewImports). Load clients, projects and servers from Excel, administrators only.
 *
 *   mountImports(outlet, { info })   (#admin/imports, the page's `view` in core/nav.js)
 *
 * Three steps, shown as chips: 1 Choose a Type and a File: the type (Clients, Projects or Servers, those the person
 * may import), its template's columns (required or optional), Download Template and Choose File; 2 Review the Rows:
 * every row read and checked by the server, nothing saved; Rows Read, Ready to Import and Problem Rows; the problem
 * rows by row, field and problem (Download gives them as a file to fix), the ready rows; Import N after a confirmation;
 * 3 Import: the result (how many imported, how many left out, by whom), the imported records, each a link, and Open
 * <the list>.
 *
 * The file stays in the browser: the server reads it and deletes it at once each time (review, problem rows, import),
 * and keeps nothing of it. The review's problem rows, its ready rows and the imported records are 10 a page (the
 * shared page size), paged here from the review the server returned.
 */
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate } from '../core/dates.js';
import { getUser } from '../shell/session.js';
import { h, cx } from '../ui/html.js';
import { CARD, TH } from '../ui/classes.js';
import { pageHeader } from '../ui/page-header.js';
import { card } from '../ui/card.js';
import { button } from '../ui/button.js';
import { pill } from '../ui/pill.js';
import { facts } from '../ui/facts.js';
import { emptyState } from '../ui/empty-state.js';
import { pager, PAGE_SIZE } from '../ui/pager.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';

const TYPE_ICON = { clients: 'building-2', projects: 'folder-kanban', servers: 'server' };
const STEPS = [['choose', 'Choose a Type and a File'], ['review', 'Review the Rows'], ['done', 'Import']];
const XLSX = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A list paged here at the shared page size: draw(rowsOfThePage) fills `body`; the pager sits under it. */
function pagedList(all, draw) {
  const body = h('div');
  const meta = (page) => ({ page, pageSize: PAGE_SIZE, total: all.length, totalPages: Math.max(1, Math.ceil(all.length / PAGE_SIZE)) });
  const show = (page) => {
    body.replaceChildren(...[].concat(draw(all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE))));
    bar.update(meta(page));
  };
  const bar = pager({ meta: meta(1), onPage: show });
  show(1);
  return all.length > PAGE_SIZE ? [body, bar] : [body];
}

export async function mountImports(outlet, { info } = {}) {
  const types = (await api.get('/api/imports')).data || [];
  const header = pageHeader({ title: info ? info.title : 'Imports', subtitle: info ? info.subtitle : '' });
  if (!types.length) {
    outlet.replaceChildren(header, card({ padded: false, body: emptyState({ icon: 'lock', title: 'You Do Not Have Access to This Page', text: 'Imports are for administrators.' }) }));
    return null;
  }

  // what the page shows: the type, the step, the chosen file (kept in the browser only), the review and the result
  const st = { type: types[0], step: 'choose', file: null, review: null, result: null, busy: false };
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
    body.replaceChildren(
      steps(),
      st.step === 'choose' ? typePicker() : h('p', { className: 'mb-3 text-sm text-muted-foreground' }, [icon(TYPE_ICON[st.type.type], 'icon mr-1 inline'), 'Importing ', h('b', { className: 'text-foreground', text: st.type.label })]),
      st.step === 'choose' ? chooseStep() : st.step === 'review' ? reviewStep() : doneStep(),
    );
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

  function typePicker() {
    return h('div', { className: 'mb-4 flex flex-wrap gap-2', role: 'tablist', 'aria-label': 'What to import' }, types.map((t) => {
      const on = t.type === st.type.type;
      return h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(on),
        dataset: { importType: t.type },
        className: cx('inline-flex h-control items-center gap-2 rounded-ctl px-4 text-sm font-medium phone:h-tap', on ? 'bg-brand text-brand-foreground shadow-btn' : 'border border-input bg-background hover:bg-subtle'),
        onClick: () => { if (!on) { st.type = t; reset(); } },
      }, [icon(TYPE_ICON[t.type]), t.label]);
    }));
  }

  function chooseStep() {
    const t = st.type;
    const choose = button({ label: st.busy ? 'Reading the File...' : 'Choose File', icon: 'file-up', variant: 'primary', disabled: st.busy, onClick: () => picker.click() });
    const steps1 = h('ol', { className: 'grid gap-4 text-sm' }, [
      h('li', { className: 'flex gap-3' }, [
        h('span', { className: 'flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand/10 font-bold text-brand', text: '1' }),
        h('span', { className: 'min-w-0 flex-1' }, [
          h('b', { className: 'block', text: 'Download the template' }),
          h('span', { className: 'block text-muted-foreground', text: 'One Excel file with the columns below, in order. Fill it in; do not rename the columns.' }),
          h('span', { className: 'mt-2 inline-block' }, button({ label: 'Download Template', icon: 'download', onClick: downloadTemplate })),
        ]),
      ]),
      h('li', { className: 'flex gap-3' }, [
        h('span', { className: 'flex h-7 w-7 flex-none items-center justify-center rounded-full bg-brand/10 font-bold text-brand', text: '2' }),
        h('span', { className: 'min-w-0 flex-1' }, [
          h('b', { className: 'block', text: 'Choose your file' }),
          h('span', { className: 'block text-muted-foreground', text: 'An .xlsx up to 5 MB. Every row is read and checked first; nothing is saved yet.' }),
          h('span', { className: 'mt-2 flex flex-wrap items-center gap-2' }, choose),
        ]),
      ]),
    ]);
    const note = h('p', { className: 'mt-4 flex items-start gap-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info' }, [
      icon('shield-check', 'icon mt-0.5 flex-none'),
      h('span', { text: 'The file is read once and deleted from the server. Lookups (a client, a status, a type, a lead) are matched by name or code; one that is not found is a problem row, never a guess.' }),
    ]);
    const columns = h('ul', { className: 'divide-y divide-border/70', dataset: { templateColumns: '' } }, t.columns.map((c) => h('li', { className: 'flex items-start gap-2 px-4 py-2.5 text-sm' }, [
      h('span', { className: 'min-w-0 flex-1' }, [
        h('b', { className: 'block font-medium', text: c.header }),
        c.help ? h('span', { className: 'block text-xs text-muted-foreground', text: c.help }) : null,
      ]),
      pill(c.required ? 'Required' : 'Optional', c.required ? 'brand' : 'muted'),
    ])));
    return h('div', { className: 'grid grid-cols-5 gap-4 phone:grid-cols-1' }, [
      card({ title: `Import ${t.label}`, className: 'col-span-3 phone:col-span-1', body: [steps1, note] }),
      card({ title: 'Template Columns', padded: false, className: 'col-span-2 phone:col-span-1', body: columns }),
    ]);
  }

  function stat(label, n, tone, key) {
    return h('div', { className: cx(CARD, 'p-3.5'), dataset: { stat: key } }, [
      h('p', { className: 'text-2xs font-semibold uppercase tracking-wider text-muted-foreground', text: label }),
      h('p', { className: cx('mt-1 text-2xl font-bold tabular-nums', tone), text: String(n) }),
    ]);
  }

  function fileBar() {
    return h('div', { className: 'mb-4 flex flex-wrap items-center gap-2 rounded-card border border-border/70 bg-subtle px-4 py-3 text-sm' }, [
      icon('file-spreadsheet', 'icon text-muted-foreground'),
      h('b', { className: 'min-w-0 break-words', text: st.file.name }),
      h('span', { className: 'text-muted-foreground', text: 'read and deleted from the server' }),
      h('span', { className: 'ml-auto' }, button({ label: 'Choose Another File', icon: 'file-up', disabled: st.busy, onClick: () => picker.click() })),
    ]);
  }

  function problemRows(list) {
    return [
      h('table', { className: 'w-full table-fixed text-sm phone:hidden', dataset: { problems: '' } }, [
        h('thead', {}, h('tr', {}, [
          h('th', { className: cx(TH, 'w-[14%]'), scope: 'col', text: 'Row' }),
          h('th', { className: cx(TH, 'w-[26%]'), scope: 'col', text: 'Field' }),
          h('th', { className: TH, scope: 'col', text: 'Problem' }),
        ])),
        h('tbody', {}, list.map((p) => h('tr', { className: 'border-t border-border', dataset: { problemRow: p.row } }, [
          h('td', { className: 'px-4 py-3 align-top font-mono', text: String(p.row) }),
          h('td', { className: 'px-4 py-3 align-top font-medium', text: p.field }),
          h('td', { className: 'break-words px-4 py-3 align-top text-error', text: p.problem }),
        ]))),
      ]),
      h('ul', { className: 'divide-y divide-border/70 desk:hidden' }, list.map((p) => h('li', { className: 'px-4 py-3 text-sm' }, [
        h('span', { className: 'flex flex-wrap items-center gap-2' }, [h('b', { text: `Row ${p.row}` }), pill(p.field, 'muted')]),
        h('span', { className: 'mt-1 block break-words text-error', text: p.problem }),
      ]))),
    ];
  }

  function readyRows(list) {
    return h('ul', { className: 'divide-y divide-border/70', dataset: { readyRows: '' } }, list.map((r) => h('li', { className: 'flex items-center gap-3 px-4 py-2.5 text-sm' }, [
      icon('circle-check', 'icon flex-none text-success'),
      h('span', { className: 'min-w-0 flex-1' }, [
        h('b', { className: 'block truncate font-medium', text: r.title }),
        r.subtitle ? h('span', { className: 'block truncate text-xs text-muted-foreground', text: r.subtitle }) : null,
      ]),
      h('span', { className: 'flex-none text-xs text-muted-foreground', text: `Row ${r.row}` }),
    ])));
  }

  function reviewStep() {
    const r = st.review;
    const t = st.type;
    const problems = r.problems.length
      ? pagedList(r.problems, problemRows)
      : emptyState({ icon: 'circle-check', title: 'No Problem Rows', text: 'Every row is ready to import.' });
    const ready = r.ready.length
      ? pagedList(r.ready, readyRows)
      : emptyState({ icon: 'triangle-alert', title: 'No Ready Rows', text: 'Fix the problem rows in the file and choose it again.' });
    const go = button({
      label: `Import ${r.readyCount} ${t.label}`,
      icon: 'file-check',
      variant: 'primary',
      disabled: !r.readyCount || st.busy,
      onClick: runImport,
    });
    go.dataset.importRun = '';
    return h('div', {}, [
      fileBar(),
      h('div', { className: 'mb-4 grid grid-cols-3 gap-3' }, [
        stat('Rows Read', r.rowsRead, '', 'read'),
        stat('Ready to Import', r.readyCount, 'text-success', 'ready'),
        stat('Problem Rows', r.problemRowCount, 'text-error', 'problems'),
      ]),
      h('div', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1' }, [
        card({
          title: `Problem Rows (${r.problemRowCount})`,
          padded: false,
          actions: r.problemRowCount ? [button({ label: 'Download', icon: 'download', variant: 'ghost', onClick: downloadProblems })] : null,
          body: problems,
        }),
        card({ title: `Ready Rows (${r.readyCount})`, padded: false, body: ready }),
      ]),
      h('div', { className: 'mt-4 flex flex-wrap items-center justify-end gap-3 phone:flex-col-reverse phone:items-stretch' }, [
        h('p', { className: 'mr-auto text-sm text-muted-foreground phone:mr-0', text: `Only the ${r.readyCount} ready rows are imported, in one transaction. Problem rows are left out; fix them in the file and import it again.` }),
        go,
      ]),
    ]);
  }

  function doneStep() {
    const r = st.result;
    const t = st.type;
    const me = getUser() || {};
    const left = r.problemRowCount;
    const summary = card({
      title: 'Result',
      body: [
        h('div', { className: 'flex flex-col items-center gap-3 px-4 py-6 text-center' }, [
          h('span', { className: 'flex h-14 w-14 items-center justify-center rounded-2xl bg-success-soft text-success' }, icon('circle-check', 'icon h-7 w-7')),
          h('div', {}, [
            h('p', { className: 'text-lg font-semibold', dataset: { importResult: '' }, text: `Imported ${plural(r.imported, t.noun)}` }),
            h('p', { className: 'mt-1 text-sm text-muted-foreground', text: `${left} problem ${left === 1 ? 'row was' : 'rows were'} left out. Each imported record is in the Audit Trail.` }),
          ]),
        ]),
        facts([
          ['Rows Read', String(r.rowsRead)],
          ['Imported', String(r.imported)],
          ['Left Out (Problem Rows)', String(left)],
          ['By', `${me.fullName || me.username || ''} on ${formatDisplayDate(todayIso())}`],
          ['The File', 'Deleted from the server'],
        ]),
        h('div', { className: 'mt-4 flex flex-wrap justify-end gap-2 phone:flex-col-reverse' }, [
          left ? button({ label: 'Download Problem Rows', icon: 'download', onClick: downloadProblems }) : null,
          button({ label: 'Import Another File', icon: 'file-up', onClick: reset }),
          button({ label: `Open ${t.label}`, icon: 'arrow-right', variant: 'primary', href: `#${t.list}` }),
        ].filter(Boolean)),
      ],
    });
    const imported = card({
      title: `Imported ${t.label} (${r.imported})`,
      padded: false,
      className: 'mt-4',
      body: pagedList(r.records, (list) => h('ul', { className: 'divide-y divide-border/70', dataset: { importedRecords: '' } }, list.map((x) => h('li', { className: 'flex items-center gap-3 px-4 py-2.5 text-sm' }, [
        icon('circle-check', 'icon flex-none text-success'),
        h('span', { className: 'min-w-0 flex-1' }, [
          h('a', { href: `#${x.href}`, className: 'block truncate font-medium text-brand hover:underline', text: x.title }),
          x.subtitle ? h('span', { className: 'block truncate text-xs text-muted-foreground', text: x.subtitle }) : null,
        ]),
        h('span', { className: 'flex-none text-xs text-muted-foreground', text: `Row ${x.row}` }),
      ])))),
    });
    return h('div', {}, [summary, imported]);
  }

  // ---- actions

  function reset() {
    Object.assign(st, { step: 'choose', file: null, review: null, result: null, busy: false });
    draw();
  }

  async function downloadTemplate() {
    try {
      await api.downloadFile(`/api/imports/${st.type.type}/template`, `${st.type.type}-template.xlsx`);
    } catch (err) {
      toast(err.message || 'The template could not be downloaded.', 'error');
    }
  }

  async function downloadProblems() {
    if (!st.file) return;
    try {
      await api.downloadFile(`/api/imports/${st.type.type}/problems`, `${st.type.type}-problem-rows.xlsx`, { method: 'POST', bytes: st.file });
    } catch (err) {
      toast(err.message || 'The problem rows could not be downloaded.', 'error');
    }
  }

  async function chooseFile(file) {
    if (file.size > st.type.maxFileBytes) {
      toast('The file is larger than 5 MB. Split it into smaller files.', 'error');
      return;
    }
    st.busy = true;
    draw();
    try {
      const review = (await api.postBytes(`/api/imports/${st.type.type}/review`, file)).data;
      Object.assign(st, { step: 'review', file, review, result: null, busy: false });
    } catch (err) {
      st.busy = false;
      toast(err.message || 'The file could not be read.', 'error');
    }
    draw();
  }

  async function runImport() {
    const t = st.type;
    const r = st.review;
    const ok = await confirmDialog({
      title: `Import ${t.label}`,
      message: `Import the ${r.readyCount} ready rows now, in one transaction? Either all of them are saved or none. The ${r.problemRowCount} problem rows are left out.`,
      confirmLabel: 'Import',
      icon: 'file-check',
    });
    if (!ok) return;
    st.busy = true;
    draw();
    try {
      const result = (await api.postBytes(`/api/imports/${t.type}?expect=${r.readyCount}`, st.file)).data;
      Object.assign(st, { step: 'done', result, busy: false });
      toast(`${plural(result.imported, t.noun)} imported.`);
      draw();
    } catch (err) {
      st.busy = false;
      toast(err.message || 'Nothing was imported.', 'error');
      // the file or the records changed since the review: review the same file again
      if (err.code === 'IMPORT_CHANGED') await chooseFile(st.file);
      else draw();
    }
  }
}
