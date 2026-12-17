'use strict';

/*
 * The vault's templates, in code (CONVENTIONS.md, The vault; plan, section 7): VPS, cPanel, Database and Generic. A
 * new template is a code change here (and in the secrets.template enum), never a lookup row.
 *
 *   TEMPLATES            { code: { code, label, icon, fields: [{ key, label, required, password }], pairs } }
 *   templateOf(code)     the template, or null
 *   publicTemplates()    the list the screens draw the Add and Edit dialogs from (labels and rules, never a value)
 *   buildPayload(code, input, current)   the payload to encrypt, checked: { payload, errors, passwordChanged }
 *   revealShape(code, payload)           the revealed payload as the secret's dialog draws it
 *
 * The payload is one JSON object, encrypted as one: { fields: { key: value }, pairs: [{ key, value }], notes }.
 * `fields` holds a fixed template's fields; `pairs` holds a Generic secret's key and value pairs; `notes` is free text.
 * Every value in it is part of the secret: none of it leaves the server except through the reveal route.
 *
 * On Edit (current given), a field left empty keeps its current value, a password field changed sets the secret's
 * last rotation, and for Generic an empty list keeps the pairs, while a list replaces them (a pair whose value is left
 * empty keeps the value it had under the same key). Notes: undefined keeps them, a string (even empty) replaces them.
 * Errors name fields only, never a value.
 */

const LIMITS = Object.freeze({ value: 2000, notes: 5000, key: 100, pairs: 30 });

const f = (key, label, { password = false, required = true } = {}) => Object.freeze({ key, label, required, password });

const TEMPLATES = Object.freeze({
  VPS: Object.freeze({
    code: 'VPS', label: 'VPS', icon: 'server', pairs: false,
    fields: Object.freeze([f('ip', 'IP Address'), f('port', 'SSH Port'), f('user', 'User'), f('password', 'Password', { password: true })]),
  }),
  CPANEL: Object.freeze({
    code: 'CPANEL', label: 'cPanel', icon: 'panels-top-left', pairs: false,
    fields: Object.freeze([f('url', 'Panel URL'), f('user', 'User'), f('password', 'Password', { password: true })]),
  }),
  DATABASE: Object.freeze({
    code: 'DATABASE', label: 'Database', icon: 'database', pairs: false,
    fields: Object.freeze([f('host', 'Host'), f('port', 'Port'), f('name', 'Database Name'), f('user', 'User'), f('password', 'Password', { password: true })]),
  }),
  // key and value pairs: every value is treated as a password (changing one rotates the secret)
  GENERIC: Object.freeze({ code: 'GENERIC', label: 'Generic', icon: 'key-round', pairs: true, fields: Object.freeze([]) }),
});

const CODES = Object.freeze(Object.keys(TEMPLATES));
const templateOf = (code) => TEMPLATES[String(code || '').toUpperCase()] || null;

function publicTemplates() {
  return CODES.map((c) => {
    const t = TEMPLATES[c];
    return { code: t.code, label: t.label, icon: t.icon, pairs: t.pairs, fields: t.fields.map((x) => ({ ...x })) };
  });
}

const str = (v) => (v === undefined || v === null ? '' : String(v));
const PAIR_KEY = /^[A-Za-z0-9_.\-]{1,100}$/;

/**
 * Checks what the dialog sent and makes the payload. `input`: { fields: {}, pairs: [{ key, value }], notes }.
 * `current`: the decrypted payload on Edit, null on Add.
 */
function buildPayload(code, input = {}, current = null) {
  const t = templateOf(code);
  const errors = {};
  if (!t) return { payload: null, errors: { template: 'Pick a template.' }, passwordChanged: false };
  const given = input && typeof input.fields === 'object' && input.fields ? input.fields : {};
  const was = (current && current.fields) || {};
  const fields = {};
  let passwordChanged = false;

  for (const field of t.fields) {
    const typed = str(given[field.key]);
    const keep = current && typed === '';
    const value = keep ? str(was[field.key]) : typed;
    if (typed.length > LIMITS.value) errors[`fields.${field.key}`] = `${field.label} is too long.`;
    else if (field.required && !value.trim()) errors[`fields.${field.key}`] = `Enter the ${field.label.toLowerCase()}.`;
    if (field.password && current && !keep && typed !== str(was[field.key])) passwordChanged = true;
    fields[field.key] = value;
  }

  let pairs = [];
  if (t.pairs) {
    const list = Array.isArray(input.pairs) ? input.pairs.filter((p) => p && (str(p.key).trim() || str(p.value))) : [];
    const before = new Map(((current && current.pairs) || []).map((p) => [p.key, p.value]));
    if (current && list.length === 0) {
      pairs = (current.pairs || []).map((p) => ({ key: p.key, value: p.value }));
    } else {
      const seen = new Set();
      if (list.length > LIMITS.pairs) errors.pairs = `At most ${LIMITS.pairs} pairs.`;
      list.slice(0, LIMITS.pairs).forEach((p, i) => {
        const key = str(p.key).trim();
        let value = str(p.value);
        if (!PAIR_KEY.test(key)) errors[`pairs.${i}.key`] = 'A key is letters, digits, _ . or -, at most 100.';
        else if (seen.has(key)) errors[`pairs.${i}.key`] = 'Each key once.';
        seen.add(key);
        if (current && value === '' && before.has(key)) value = before.get(key);
        else if (current && before.get(key) !== value) passwordChanged = true;
        else if (current && !before.has(key)) passwordChanged = true;
        if (value.length > LIMITS.value) errors[`pairs.${i}.value`] = 'The value is too long.';
        else if (!value) errors[`pairs.${i}.value`] = 'Enter the value.';
        pairs.push({ key, value });
      });
      if (current && [...before.keys()].some((k) => !seen.has(k))) passwordChanged = true;
      if (!list.length) errors.pairs = 'Add at least one key and value.';
    }
  }

  let notes;
  if (input.notes === undefined || input.notes === null) notes = current ? str(current.notes) : '';
  else notes = str(input.notes);
  if (notes.length > LIMITS.notes) errors.notes = 'The notes are too long.';

  return { payload: { fields, pairs, notes }, errors, passwordChanged };
}

/** The revealed payload in the dialog's order: [{ key, label, value, password }], pairs and notes. */
function revealShape(code, payload) {
  const t = templateOf(code);
  const p = payload || {};
  return {
    fields: t ? t.fields.map((x) => ({ key: x.key, label: x.label, password: x.password, value: str((p.fields || {})[x.key]) })) : [],
    pairs: Array.isArray(p.pairs) ? p.pairs.map((x) => ({ key: str(x.key), value: str(x.value) })) : [],
    notes: str(p.notes),
  };
}

module.exports = { TEMPLATES, CODES, LIMITS, templateOf, publicTemplates, buildPayload, revealShape };
