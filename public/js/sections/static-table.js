/*
 * static-table: the screen of every Static Table (project statuses, environment types ...), as the demo draws it:
 * one searchable list, 10 rows a page from the server, the name as a pill in the row's colour (a lock beside a
 * system row), the code, the category or the Production flag where the table has one, and the status; a row opens
 * its dialog (a bottom sheet on a phone) to view, edit or delete it, and Add opens an empty one.
 * It draws any table from the columns the API sends (GET /api/tables/<slug>/meta, built from
 * src/modules/tables/tables.config.js), so a new table or column needs no change here.
 *
 *   mountStaticTable(outlet, { slug, info })      (the page's `view` in core/nav.js)
 *
 * Add, Edit and Delete show only with the table's own grant (`tables.<slug>` add, edit, delete); without Edit a row
 * opens read-only. A system row (one the code depends on) shows a note, its code and category are locked and it has
 * no Delete; the server refuses those anyway (409 SYSTEM_ROW). A row in use is refused on Delete with where it is
 * used; making it Inactive takes it out of the dropdowns instead, and the records that hold it still show it.
 * Print (P1) is the table's Print List: the whole list the search matches, as D3's static-table-list PDF from
 * GET /api/tables/<slug>/print, opened in the app's own preview (ui/pdf-preview.js), never a new tab. It needs only
 * the table's view grant, so everyone who sees the page has it.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { invalidateLookups } from '../core/lookups.js';
import { h, cx } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { button } from '../ui/button.js';
import { pill, pillClass } from '../ui/pill.js';
import { field, textInput, selectInput, toggleInput, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';

const optionOf = (o) => (o && typeof o === 'object' ? o : { value: o, label: o });
const titleCase = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

/** The colour picker: one swatch per token, as radio buttons (arrow keys move between them). */
function swatches(name, options, value, disabled) {
  let current = value || 'brand';
  const group = h('div', { className: 'flex flex-wrap gap-2', role: 'radiogroup', 'aria-label': 'Colour', dataset: { swatches: name } });
  const input = h('input', { type: 'hidden', name });
  input.value = current;
  const buttons = options.map((c) => h('button', {
    type: 'button',
    role: 'radio',
    disabled,
    dataset: { color: c },
    onClick: () => pick(c),
    onKeydown: (e) => {
      const i = options.indexOf(current);
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      pick(options[(i + step + options.length) % options.length]);
      group.querySelector(`[data-color="${current}"]`).focus();
    },
  }, [icon('palette', 'icon h-3.5 w-3.5'), titleCase(c)]));
  function pick(c) {
    current = c;
    input.value = c;
    buttons.forEach((b) => {
      const on = b.dataset.color === c;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      b.className = cx(pillClass(b.dataset.color), 'gap-1.5 px-2.5 py-1 text-xs ring-2 transition', on ? 'ring-ring' : 'ring-transparent hover:ring-border', disabled && 'cursor-default');
    });
  }
  group.append(...buttons, input);
  pick(current);
  return group;
}

/** The dropdown rows of a ref column: the active ones, and the row this record holds even if inactive. */
function refOptions(rows, heldId) {
  return rows
    .filter((r) => r.active || r.id === Number(heldId))
    .map((r) => ({ value: r.id, label: r.active ? r.name : `${r.name} (Inactive)` }));
}

export async function mountStaticTable(outlet, { slug, info } = {}) {
  const screen = `tables.${slug}`;
  const allow = { add: can(screen, 'add'), edit: can(screen, 'edit'), del: can(screen, 'delete') };
  const base = `/api/tables/${slug}`;
  const meta = (await api.get(`${base}/meta`)).data;
  const colOf = (key) => meta.columns.find((c) => c.key === key) || null;
  const category = colOf('category');
  const flag = meta.columns.find((c) => c.flag) || null;
  const lower = meta.title.toLowerCase();
  const labelOf = (c, v) => {
    const o = (c.options || []).map(optionOf).find((x) => String(x.value) === String(v));
    return o ? o.label : (v ?? '');
  };
  const statusPill = (row) => (row.is_active ? pill('Active', 'success') : pill('Inactive', 'muted'));

  const addButton = allow.add ? button({ label: `Add ${meta.item}`, icon: 'plus', variant: 'primary', onClick: () => openForm(null) }) : null;
  // Print List: the demo's blue Print beside Add; the PDF follows the search on screen
  const printButton = button({
    label: 'Print',
    icon: 'printer',
    variant: 'blue',
    onClick: () => openPdfPreview({
      url: `${base}/print?q=${encodeURIComponent(tb.values().q || '')}`,
      title: `${meta.title}: List`,
      filename: `OIS_${slug}_list.pdf`,
    }),
  });
  const header = pageHeader({ title: info ? info.title : meta.title, subtitle: info ? info.subtitle : '', actions: addButton ? [printButton, addButton] : [printButton] });

  const tb = toolbar({
    search: { placeholder: `Search ${lower}`, name: 'q' },
    noun: ['entry', 'entries'],
    onChange: () => lv.reload({ resetPage: true }),
  });

  // the demo's columns: Name (a pill in its colour, a lock on a system row), Code, Category or the flag, Status
  const columns = [
    {
      key: 'name',
      label: 'Name',
      headClassName: category ? 'w-[30%]' : 'w-[40%]',
      render: (r) => h('span', { className: 'flex min-w-0 items-center gap-2' }, [
        h('span', { className: cx(pillClass(r.color), 'max-w-full truncate'), text: r.name }),
        r.is_system ? h('span', { className: 'text-muted-foreground', title: 'Used by the code: cannot be deleted; its code, its category and its Production flag are fixed', dataset: { system: '' } }, icon('lock', 'icon h-3.5 w-3.5')) : null,
      ]),
    },
    { key: 'code', label: 'Code', headClassName: 'w-[24%]', render: (r) => h('span', { className: 'font-mono text-xs', text: r.code }) },
  ];
  if (category) columns.push({ key: 'category', label: 'Category', headClassName: 'w-[22%]', render: (r) => labelOf(category, r.category) });
  if (flag) columns.push({ key: flag.key, label: flag.label, headClassName: 'w-[16%]', render: (r) => (r[flag.key] ? pill('Yes', 'error', 'shield') : 'No') });
  columns.push({ key: 'is_active', label: 'Status', headClassName: 'w-[16%]', render: statusPill });

  const lv = listView({
    columns,
    load: ({ page }) => api.get(`${base}?q=${encodeURIComponent(tb.values().q || '')}&page=${page}`),
    onPick: (row) => openForm(row),
    card: {
      title: (r) => r.name,
      subtitle: (r) => `${r.code}${category ? ` · ${labelOf(category, r.category)}` : ''}`,
      aside: statusPill,
    },
    empty: { icon: 'database', title: `No ${meta.title} Found`, text: `No ${lower} match the search.` },
    onLoaded: ({ meta: m }) => tb.setCount(m.total),
  });

  outlet.replaceChildren(header, tb.el, lv.el);

  // ---- the dialog: add (row null) or edit / view
  async function openForm(row) {
    let full = null;
    if (row) {
      try {
        full = (await api.get(`${base}/${row.id}`)).data;
      } catch (err) {
        toast(err.message || 'Could not open it.', 'error');
        return;
      }
    }
    const readOnly = row ? !allow.edit : !allow.add;
    const sys = !!(full && full.is_system);
    const span2 = 'col-span-2 phone:col-span-1';
    const label = (c) => (c.required ? `${c.label} *` : c.label);
    let colourField = null;

    const controls = meta.columns.map((c) => {
      const raw = full ? full[c.key] : undefined;
      const locked = readOnly || (sys && c.fixed);
      if (c.type === 'virtual' || c.type === 'multi') return null;
      if (c.type === 'color') {
        colourField = field({ label: label(c), control: swatches(c.key, c.options, raw, readOnly), hint: c.hint, className: span2 });
        return null;
      }
      if (c.type === 'bool') {
        return h('div', { className: 'flex items-end pb-2', dataset: { field: '' } }, toggleInput({ name: c.key, checked: !!raw, label: c.hint || c.label, disabled: readOnly }));
      }
      let control;
      if (c.type === 'ref') {
        control = selectInput({ name: c.key, options: refOptions(meta.options[c.key] || [], raw), value: raw ?? '', placeholder: c.blank || '-- Select --', disabled: locked });
      } else if (c.type === 'select') {
        control = selectInput({ name: c.key, options: c.options, value: raw ?? '', placeholder: '-- Select --', disabled: locked });
      } else if (c.type === 'number') {
        control = textInput({ name: c.key, type: 'number', value: raw ?? '', min: c.min, max: c.max, step: '1', inputmode: 'numeric', disabled: locked });
      } else {
        control = textInput({
          name: c.key,
          value: raw ?? '',
          maxlength: c.max,
          disabled: locked,
          autocomplete: 'off',
          autocapitalize: c.upper ? 'characters' : undefined,
          className: c.key === 'code' ? 'font-mono uppercase' : (c.upper ? 'uppercase placeholder:normal-case' : ''),
        });
      }
      return field({ label: label(c), control, hint: c.hint });
    });
    const sortField = field({ label: 'Sort Order', control: textInput({ name: 'sort_order', type: 'number', value: full ? full.sort_order : '', min: 0, max: 65535, step: '1', inputmode: 'numeric', disabled: readOnly }), hint: full ? '' : 'Empty puts it last.' });
    const active = h('div', { className: span2 }, toggleInput({ name: 'is_active', checked: full ? !!full.is_active : true, label: 'Active (shown in the dropdowns)', disabled: readOnly }));

    const systemNote = sys
      ? h('p', { className: cx(span2, 'flex items-start gap-2 rounded-card bg-warning-soft px-4 py-3 text-sm text-warning'), role: 'note', dataset: { systemNote: '' } }, [
        icon('lock', 'icon mt-0.5 flex-none'),
        h('span', { text: `A system value: the code depends on it, so it cannot be deleted and its code${category ? ' and category' : ''} cannot change. Its name, colour and order can.` }),
      ])
      : null;
    const usageNote = full && full.in_use
      ? h('p', { className: cx(span2, 'rounded-ctl bg-info-soft px-3 py-2 text-sm text-info'), role: 'note', dataset: { usageNote: '' } },
        `In use: ${full.usage.map((u) => u.text).join(', ')}. It cannot be deleted; make it Inactive to take it out of the dropdowns.`)
      : null;

    const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' },
      [systemNote, ...controls.filter(Boolean), sortField, colourField, active, usageNote]);
    const dlg = openDialog({
      title: row ? `${readOnly ? '' : 'Edit '}${meta.item}` : `Add ${meta.item}`,
      size: 'lg',
      body: form,
      initialFocus: readOnly ? undefined : 'input:not([type="hidden"]):not([disabled])',
    });

    const saveBtn = readOnly ? null : button({ label: row ? 'Save' : `Add ${meta.item}`, icon: 'check', variant: 'primary', onClick: () => save() });
    const deleteBtn = row && !sys && allow.del ? button({ label: 'Delete', icon: 'trash-2', variant: 'ghost', className: 'mr-auto text-destructive phone:mr-0', onClick: () => remove() }) : null;
    dlg.setFooter([deleteBtn, button({ label: readOnly ? 'Close' : 'Cancel', variant: 'outline', onClick: () => dlg.close() }), saveBtn]);
    form.addEventListener('submit', (e) => { e.preventDefault(); if (!readOnly) save(); });

    function payload() {
      const body = {};
      meta.columns.forEach((c) => {
        if (c.type === 'virtual' || c.type === 'multi') return;
        const el = form.querySelector(`[name="${CSS.escape(c.key)}"]`);
        if (!el) { body[c.key] = ''; return; }
        body[c.key] = c.type === 'bool' ? el.checked : el.value;
      });
      body.sort_order = form.querySelector('[name="sort_order"]').value;
      body.is_active = form.querySelector('[name="is_active"]').checked;
      return body;
    }

    function busy(on) {
      if (saveBtn) saveBtn.disabled = on;
      if (deleteBtn) deleteBtn.disabled = on;
      dlg.setDismissible(!on);
    }

    async function save() {
      clearFieldErrors(form);
      busy(true);
      try {
        if (row) await api.put(`${base}/${row.id}`, payload());
        else await api.post(base, payload());
        busy(false);
        dlg.close('saved');
        toast(row ? `${meta.item} updated.` : `${meta.item} added.`);
        invalidateLookups();
        lv.reload({ resetPage: !row });
      } catch (err) {
        busy(false);
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not save.', 'error');
      }
    }

    async function remove() {
      const ok = await confirmDialog({ title: `Delete ${meta.item}`, message: `Delete "${full.name}"? This cannot be undone.`, confirmLabel: 'Delete', danger: true });
      if (!ok) return;
      busy(true);
      try {
        await api.del(`${base}/${row.id}`);
        busy(false);
        dlg.close('deleted');
        toast(`${meta.item} deleted.`);
        invalidateLookups();
        lv.reload();
      } catch (err) {
        busy(false);
        toast(err.message || 'Could not delete.', 'error');
      }
    }
  }
}
