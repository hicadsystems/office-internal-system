/*
 * field: a form field with its label above, an "(Optional)" tag, a hint and
 * its error under it; plus the text input and select it usually holds.
 *
 *   field({ label, control, optional, hint, error, className })   wraps any control
 *   textInput({ name, id, type, value, placeholder, required, ...attrs })
 *   dateInput({ name, value: 'YYYY-MM-DD', ...attrs })   a date typed as dd/mm/yyyy, with a calendar button that opens the
 *     browser's own date picker; read it with parseDisplayDate(input.value) on the input named `name`
 *   dateTimeInput({ name, value: 'YYYY-MM-DDThh:mm' })   the same with a time, dd/mm/yyyy hh:mm; read it with
 *     parseDisplayDateTime
 *   textArea({ name, value, rows, maxlength, ...attrs })   several lines
 *   selectInput({ name, id, options, value, placeholder })
 *     options: ['A', 'B'] or [{ value, label }]; placeholder: the empty first option ('-- Select --'), null for none
 *     (a select with no empty option always has a value, so it shows no clear button)
 *   toggleInput({ name, checked, label, disabled })   an on/off switch with its label beside it (a checkbox
 *     underneath: read `.checked` on the input named `name`)
 *   setFieldError(scope, name, message)   shows an error under the control named `name`
 *   setFieldErrors(scope, { name: message })   clears, then shows each (the API's error.fields)
 *   clearFieldErrors(scope)
 *
 * Selects become searchable dropdowns (core/choices.js) once they reach the
 * page: look them up again by name after that, and listen for `change` on a
 * container (it fires on the dropdown's wrapper, which has the same name and value).
 *
 * Phones: fields are 44 px tall; the form's grid decides the columns.
 */
import { cx, h } from './html.js';
import { INPUT, LABEL, TEXTAREA } from './classes.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate, formatDisplayDateTime, parseDisplayDate, parseDisplayDateTime, wireDateField } from '../core/dates.js';

let seq = 0;

export function field({ label, control, optional = false, hint = '', error = '', className = '' } = {}) {
  // a date field is an input in a box: the label belongs to the input
  const ctl = control instanceof Node ? control.querySelector('[data-date-text]') || control : null;
  if (ctl && !ctl.id && ctl.matches && ctl.matches('input,select,textarea')) {
    seq += 1;
    ctl.id = `fld-${seq}`;
  }
  const err = h('p', { className: cx('mt-1 text-xs font-medium text-error', !error && 'hidden'), role: 'alert', dataset: { fieldError: '' }, text: error || '' });
  return h('div', { className: cx('min-w-0', className), dataset: { field: '' } }, [
    label
      ? h('label', { className: LABEL, for: ctl ? ctl.id : undefined }, [
          label,
          optional ? h('span', { className: 'font-normal', text: ' (Optional)' }) : null,
        ])
      : null,
    control,
    hint ? h('p', { className: 'mt-1 text-xs text-muted-foreground', text: hint }) : null,
    err,
  ]);
}

export function textInput({ name, id, type = 'text', value = '', placeholder = '', required = false, className = '', ...attrs } = {}) {
  const input = h('input', { type, name, id, placeholder, required, className: cx(INPUT, className), ...attrs });
  if (value !== null && value !== undefined) input.value = String(value);
  return input;
}

/** The text field, the calendar button and the browser's own picker behind it (kept out of the tab order and the form). */
function pickerInput({ type, format, parse, wire, placeholder, maxlength, buttonLabel, name, value = '', className = '', ...attrs }) {
  const input = wire(textInput({ name, value: format(value), placeholder, inputmode: type === 'date' ? 'numeric' : undefined, maxlength, autocomplete: 'off', className: 'pr-10', dataset: { dateText: '' }, ...attrs }));
  const native = h('input', { type, tabindex: '-1', 'aria-hidden': 'true', className: 'pointer-events-none absolute bottom-0 right-0 h-full w-10 opacity-0', dataset: { datePicker: '' } });
  const open = h('button', {
    type: 'button',
    disabled: !!attrs.disabled,
    'aria-label': buttonLabel,
    className: 'absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-ctl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15 disabled:pointer-events-none phone:w-tap',
  }, icon('calendar'));
  open.addEventListener('click', () => {
    native.value = parse(input.value) || '';
    try {
      native.showPicker();
    } catch (_) { // an older browser: the picker opens from the field itself
      native.focus();
      native.click();
    }
  });
  // the picker's own events stay here: the page hears of a change from the text field, once
  native.addEventListener('input', (e) => e.stopPropagation());
  native.addEventListener('change', (e) => {
    e.stopPropagation();
    input.value = format(native.value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  return h('div', { className: cx('relative', className) }, [input, native, open]);
}

export function dateInput(attrs = {}) {
  return pickerInput({ type: 'date', format: formatDisplayDate, parse: parseDisplayDate, wire: wireDateField, placeholder: 'dd/mm/yyyy', maxlength: '10', buttonLabel: 'Choose a Date', ...attrs });
}

export function dateTimeInput(attrs = {}) {
  return pickerInput({ type: 'datetime-local', format: formatDisplayDateTime, parse: parseDisplayDateTime, wire: (x) => x, placeholder: 'dd/mm/yyyy hh:mm', maxlength: '16', buttonLabel: 'Choose a Date and Time', ...attrs });
}

export function textArea({ name, value = '', rows = 3, maxlength = 500, className = '', ...attrs } = {}) {
  const area = h('textarea', { name, rows, maxlength, className: cx(TEXTAREA, className), ...attrs });
  area.value = value === null || value === undefined ? '' : String(value);
  return area;
}

export function selectInput({ name, id, options = [], value = '', placeholder = '-- Select --', className = '', ...attrs } = {}) {
  const select = h('select', { name, id, className: cx(INPUT, className), 'data-always-set': placeholder === null, ...attrs });
  if (placeholder !== null) select.appendChild(h('option', { value: '', text: placeholder }));
  const want = value === null || value === undefined ? '' : String(value);
  for (const o of options) {
    const opt = typeof o === 'object' ? o : { value: o, label: o };
    const node = h('option', { value: String(opt.value), text: opt.label });
    if (want !== '' && String(opt.value) === want) node.selected = true;
    select.appendChild(node);
  }
  return select;
}

export function toggleInput({ name, checked = false, label = '', disabled = false } = {}) {
  const input = h('input', { type: 'checkbox', name, className: 'peer sr-only', disabled });
  input.checked = !!checked;
  return h('label', { className: cx('flex items-center gap-3 text-sm', disabled ? 'cursor-default opacity-70' : 'cursor-pointer'), dataset: { toggle: name } }, [
    input,
    h('span', { className: 'relative h-6 w-11 flex-none rounded-full bg-muted ring-1 ring-input transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-background after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-4 peer-focus-visible:ring-ring/20', 'aria-hidden': 'true' }),
    h('span', { text: label }),
  ]);
}

// The box to colour: a converted select draws its border on its search field.
const boxOf = (control) => (control && control._customDropdown ? control._customDropdown.searchInput : control);

function findControl(scope, name) {
  return scope ? scope.querySelector(`[name="${CSS.escape(name)}"]`) : null;
}

export function setFieldError(scope, name, message) {
  const control = findControl(scope, name);
  if (!control) return false;
  const box = boxOf(control);
  if (box) {
    box.style.setProperty('border-color', 'rgb(var(--destructive))', 'important');
    box.setAttribute('aria-invalid', 'true');
    box.dataset.hasError = '';
  }
  const wrap = control.closest('[data-field]');
  const slot = wrap && wrap.querySelector('[data-field-error]');
  if (slot) {
    slot.textContent = message;
    slot.classList.remove('hidden');
  } else {
    control.insertAdjacentElement('afterend', h('p', { className: 'field-error-msg mt-1 text-xs font-medium text-error', role: 'alert', text: message }));
  }
  return true;
}

export function clearFieldErrors(scope) {
  if (!scope) return;
  scope.querySelectorAll('.field-error-msg').forEach((n) => n.remove());
  scope.querySelectorAll('[data-field-error]').forEach((n) => { n.textContent = ''; n.classList.add('hidden'); });
  // searchable dropdowns keep their search field outside the select-compatible API, so look at both
  scope.querySelectorAll('[data-has-error]').forEach((n) => {
    n.style.removeProperty('border-color');
    n.removeAttribute('aria-invalid');
    delete n.dataset.hasError;
  });
}

export function setFieldErrors(scope, fields = {}) {
  clearFieldErrors(scope);
  for (const [name, message] of Object.entries(fields || {})) setFieldError(scope, name, message);
}
