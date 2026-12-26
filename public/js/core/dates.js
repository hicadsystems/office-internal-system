/*
 * dates: dates go over the wire as YYYY-MM-DD and show as dd/mm/yyyy.
 *
 *   toInputDate(v)        'YYYY-MM-DD' for <input type="date"> ('' for none or 0001-01-01)
 *   formatDisplayDate(v)  'dd/mm/yyyy' ('' for none)
 *   parseDisplayDate(t)   a typed 'dd/mm/yyyy' as 'YYYY-MM-DD' ('' when empty, null when not a date)
 *   wireDateField(input)  tidies a dd/mm/yyyy field when it loses focus
 *   formatDisplayDateTime(v), parseDisplayDateTime(t)   the same two for 'YYYY-MM-DDThh:mm' and 'dd/mm/yyyy hh:mm',
 *                         in the browser's own time
 *   localDate(d), localDateTime(d)   a Date (default now) as 'YYYY-MM-DD' or 'YYYY-MM-DDThh:mm', in the browser's own time
 *
 * A form's date field is dateInput() or dateTimeInput() in ui/field.js, which uses these.
 */

/** Normalises 'YYYY-MM-DD' or an ISO timestamp to 'YYYY-MM-DD', '' for null or placeholder dates. */
export function toInputDate(value) {
  if (!value) return '';
  const slice = String(value).slice(0, 10);
  if (slice === '0001-01-01' || slice === '0000-00-00') return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(slice) ? slice : '';
}

/** 'dd/mm/yyyy', or '' when there is no date. */
export function formatDisplayDate(value) {
  const clean = toInputDate(value);
  if (!clean) return '';
  const [y, m, d] = clean.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Reads a typed date: '18/04/1991' (also 18-04-1991, 18.4.1991 or 18041991).
 * Returns 'YYYY-MM-DD', '' when empty, or null when it is not a real date.
 */
export function parseDisplayDate(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  let m = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4})$/.exec(raw);
  if (!m && /^\d{8}$/.test(raw)) m = [raw, raw.slice(0, 2), raw.slice(2, 4), raw.slice(4)];
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * A dd/mm/yyyy text field (the browser's own date field follows its locale).
 * Tidies what was typed when it loses focus; read it with parseDisplayDate.
 */
export function wireDateField(input) {
  input.addEventListener('blur', () => {
    const iso = parseDisplayDate(input.value);
    if (iso) input.value = formatDisplayDate(iso);
  });
  return input;
}

/** 'dd/mm/yyyy hh:mm' of 'YYYY-MM-DDThh:mm', or '' when there is none. */
export function formatDisplayDateTime(value) {
  const day = formatDisplayDate(value);
  const m = /T(\d{2}:\d{2})/.exec(String(value || ''));
  return day && m ? `${day} ${m[1]}` : '';
}

/** Reads a typed 'dd/mm/yyyy hh:mm' as 'YYYY-MM-DDThh:mm', '' when empty, null when it is not a real time. */
export function parseDisplayDateTime(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const m = /^(\S+)\s+(\d{1,2}):(\d{2})$/.exec(raw);
  const day = m && parseDisplayDate(m[1]);
  if (!day || Number(m[2]) > 23 || Number(m[3]) > 59) return null;
  return `${day}T${m[2].padStart(2, '0')}:${m[3]}`;
}

const pad = (n) => String(n).padStart(2, '0');

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function localDateTime(d = new Date()) {
  return `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
