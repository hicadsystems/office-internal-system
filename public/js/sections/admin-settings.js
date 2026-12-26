/*
 * admin-settings (admin.settings): the Settings page. The values the business may change (lockout,
 * reveal limits, reminder days...), one card per module with a plain label, the value with its unit
 * and the description under it. Edit opens a dialog (a bottom sheet on a phone) with the group's
 * values; the server checks them, a confirmation states what changes, a toast follows. A change takes
 * effect at once. With no setting yet (S0), the page says so. A time zone (unit 'zone', WP2) and
 * the currency are chosen from the lists the server sends with them (`options`). WP11's other text kinds (a percentage, a
 * prefix, an amount that may be empty, several lines of text) are typed, and the server checks them.
 *
 *   mountAdminSettings(outlet, { info })      (the page's `view` in core/nav.js)
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { card } from '../ui/card.js';
import { button } from '../ui/button.js';
import { facts } from '../ui/facts.js';
import { field, textInput, setFieldErrors, clearFieldErrors, textArea, selectInput } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { emptyState } from '../ui/empty-state.js';

const UNIT = { minutes: ['minute', 'minutes'], hours: ['hour', 'hours'], days: ['day', 'days'], count: ['', ''], tries: ['try', 'tries'], reveals: ['reveal', 'reveals'] };
const TEXT = ['zone', 'currency', 'percent', 'prefix', 'money', 'lines']; // text, not a whole number
const withUnit = (value, unit) => (unit === 'percent' ? `${value}%` : TEXT.includes(unit) ? String(value) || 'Not set' : `${value} ${(UNIT[unit] || ['', ''])[Number(value) === 1 ? 0 : 1]}`.trim());

/** The control a setting is changed with: a dropdown when the server sends its choices, else by its unit. */
function controlOf(i) {
  const value = i.value === null ? '' : String(i.value);
  if (i.options && i.options.length) {
    const held = !value || i.options.some((o) => o.value === value) ? [] : [{ value, label: value }];
    return selectInput({ name: i.key, options: [...held, ...i.options], value, placeholder: value ? null : '-- Select --' });
  }
  if (i.unit === 'lines') return textArea({ name: i.key, value });
  if (!TEXT.includes(i.unit)) return textInput({ name: i.key, type: 'number', value, min: i.min, max: i.max, step: '1', inputmode: 'numeric', autocomplete: 'off' });
  const decimal = i.unit === 'percent' || i.unit === 'money';
  return textInput({ name: i.key, value, maxlength: 64, inputmode: decimal ? 'decimal' : undefined, autocomplete: 'off', spellcheck: 'false' });
}

export async function mountAdminSettings(outlet, { info } = {}) {
  let groups = (await api.get('/api/settings')).data;
  const canEdit = can('admin.settings', 'edit');

  const note = h('div', { className: 'mb-4 rounded-card border border-border bg-subtle px-4 py-3 text-sm text-muted-foreground', dataset: { settingsNote: '' }, text: 'Placeholder values until the owner sets the real ones. A change applies at once, everywhere the value is used, and is kept in the Audit Trail.' });
  const list = h('div', { className: 'grid grid-cols-1 gap-4 desk:grid-cols-2' });
  outlet.replaceChildren(pageHeader({ title: info ? info.title : 'Settings', subtitle: info ? info.subtitle : '' }), note, list);
  draw();

  function draw() {
    if (!groups.length) {
      note.classList.add('hidden');
      list.replaceChildren(card({ padded: false, className: 'desk:col-span-2', body: emptyState({ icon: 'sliders-horizontal', title: 'No Settings Yet', text: 'Each module adds its settings here as it is built.' }) }));
      return;
    }
    list.replaceChildren(...groups.map((g) => card({
      title: g.label,
      actions: canEdit ? [button({ label: 'Edit', icon: 'pencil', variant: 'ghost', ariaLabel: `Edit ${g.label} settings`, onClick: () => openEdit(g) })] : null,
      className: 'min-w-0',
      body: body(g),
    })));
  }

  function openEdit(g) {
    const form = h('form', { className: 'space-y-3', novalidate: true, autocomplete: 'off' }, g.items.map((i) => field({
      label: i.label,
      optional: !!i.optional,
      hint: TEXT.includes(i.unit)
        ? (i.help || i.description || '')
        : `${i.min} to ${i.max} (${(UNIT[i.unit] || ['', ''])[1]}). ${i.help || i.description || ''}`.trim(),
      control: controlOf(i),
    })));
    const dlg = openDialog({ title: `Edit ${g.label} Settings`, size: 'md', body: form });
    const save = button({ label: 'Save', icon: 'check', variant: 'primary', type: 'submit', attrs: { form: 'settings-form' } });
    form.id = 'settings-form';
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFieldErrors(form);
      const values = {};
      const errors = {};
      const changes = [];
      for (const i of g.items) {
        const v = (form.querySelector(`[name="${CSS.escape(i.key)}"]`).value || '').trim();
        if (TEXT.includes(i.unit)) {
          if (!v && !i.optional) { errors[i.key] = i.unit === 'zone' ? 'Choose the time zone.' : 'Enter a value.'; continue; }
          values[i.key] = v;
          if (v !== String(i.value)) changes.push(i.unit === 'lines' ? i.label : `${i.label}: ${withUnit(i.value, i.unit)} to ${withUnit(v, i.unit)}`);
          continue;
        }
        if (!/^\d+$/.test(v)) { errors[i.key] = 'Enter a whole number.'; continue; }
        if (Number(v) < i.min || Number(v) > i.max) { errors[i.key] = `Use a number from ${i.min} to ${i.max}.`; continue; }
        values[i.key] = Number(v);
        if (String(values[i.key]) !== String(Number(i.value))) changes.push(`${i.label}: ${withUnit(i.value, i.unit)} to ${withUnit(v, i.unit)}`);
      }
      if (Object.keys(errors).length) { setFieldErrors(form, errors); return; }
      if (!changes.length) { toast('Nothing has changed.', 'info'); dlg.close(); return; }
      const ok = await confirmDialog({
        title: `Change ${g.label} Settings?`,
        confirmLabel: 'Change',
        message: h('div', { className: 'space-y-2 text-sm' }, [
          h('p', { text: 'The due rules change at once, everywhere they are used:' }),
          h('ul', { className: 'list-disc space-y-1 pl-5' }, changes.map((c) => h('li', { text: c }))),
        ]),
      });
      if (!ok) return;
      save.disabled = true;
      try {
        const res = (await api.put(`/api/settings/${g.key}`, { values })).data;
        groups = groups.map((x) => (x.key === g.key ? res.group : x));
        draw();
        dlg.close();
        toast(`${g.label} settings saved.`, 'success');
      } catch (err) {
        save.disabled = false;
        if (err.fields) setFieldErrors(form, err.fields);
        else toast(err.message || 'Could not save the settings.', 'error');
      }
    });
    // the cursor goes into a first field that is typed in; a dropdown would open over the dialog's buttons
    const first = g.items[0];
    if (first && !(first.options && first.options.length)) setTimeout(() => { const f = form.querySelector(`[name="${CSS.escape(first.key)}"]`); if (f) f.focus(); }, 0);
  }

  // what the colours mean, worked out from the current numbers
  function legend(g) {
    if (!g.legend || !g.legend.length) return null;
    return h('div', { className: 'mb-2 rounded-card border border-border bg-subtle px-3 py-2 text-xs', dataset: { legend: '' } }, [
      h('p', { className: 'mb-1 font-semibold text-foreground', text: 'What this means now' }),
      h('ul', { className: 'list-disc space-y-0.5 pl-4 text-muted-foreground' }, g.legend.map((t) => h('li', { text: t }))),
    ]);
  }

  // label and value rows (facts); the description sits under each value
  function body(g) {
    return h('div', { dataset: { group: g.key } }, [legend(g), facts(g.items.map((i) => [i.label, h('div', { dataset: { setting: i.key } }, [
      h('div', { className: i.unit === 'lines' ? 'whitespace-pre-line font-medium' : 'font-medium', dataset: { value: '' }, text: i.value === null ? 'N/A' : withUnit(i.value, i.unit) }),
      i.help || i.description ? h('p', { className: 'mt-0.5 text-xs text-muted-foreground', text: i.help || i.description }) : null,
    ])]))]);
  }
}
