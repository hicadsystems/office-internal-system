/*
 * vault-common: the vault's shared pieces (WP6), drawn to the demo (docs/design/demo/50-vault.js and the data file's
 * reaches(); D2 in docs/design/README.md).
 *
 *   loadVaultMeta()                    the templates, the settings the screens show and the project filter (cached)
 *   secretRow(secret, { onOpen })      one masked row: the template's icon (a lock when not allowed), label, scope,
 *                                      Production, type, last rotated; "Not allowed" and no way in when not reached;
 *                                      a wiped secret struck through with its date. NEVER a value
 *   secretList(rows, { onOpen })       a list of rows (or nothing)
 *   secretsCard({ title, note, scope, load, onChanged })   a card of one scope's secrets with Add Secret where the
 *                                      person may add (the server says so), 10 a page
 *   notAllowedNote()                   the red note over a list that holds a "Not allowed" secret
 *   openSecret(id, { onChanged })      the secret's dialog: masked; Reveal (re-authentication when needed) shows the
 *                                      values with Copy, Hide masks them again, closing forgets them; Mark Rotated,
 *                                      Edit, Wipe
 *   openSecretForm({ scope, secret, revealed, onSaved })   Add Secret (pick a template first) and Edit
 *   rotationPill(secret)               "Last rotated" date: amber after vault.rotation_days
 *
 * A revealed value lives only in the open dialog's own variables: never in a list, the URL, browser storage, a toast
 * or the console, and the dialog forgets it when it closes or Hide is pressed. Data reaches the page through
 * textContent (h()), never innerHTML.
 */
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { formatDisplayDate } from '../core/dates.js';
import { h, cx } from '../ui/html.js';
import { CARD, LABEL } from '../ui/classes.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { emptyState } from '../ui/empty-state.js';
import { pager } from '../ui/pager.js';
import { field, textInput, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { confirmIdentity } from '../shell/confirm-identity.js';

const TEXTAREA = 'w-full rounded-ctl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15';
const pad = (n) => String(n).padStart(2, '0');

/** dd/mm/yyyy of an ISO time, on the person's own clock. */
export function day(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDisplayDate(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

let metaPromise = null;
export function loadVaultMeta({ fresh = false } = {}) {
  if (!metaPromise || fresh) metaPromise = api.get('/api/vault/meta').then((r) => r.data).catch((err) => { metaPromise = null; throw err; });
  return metaPromise;
}

const dots = () => h('span', { className: 'font-mono tracking-[0.3em] text-muted-foreground', 'aria-label': 'Hidden', text: '••••••••' });
export const typePill = (s) => pill(s.template.label, 'neutral', s.template.icon);
export const productionPill = () => pill('Production', 'error', 'shield');
export function rotationPill(s, { prefix = '' } = {}) {
  return pill(`${prefix}${day(s.lastRotatedAt)}`, s.rotationDue ? 'warning' : 'success', prefix ? 'rotate-cw' : null);
}

/** The red note: a production secret the person is not granted shows that it exists, never its value. */
export function notAllowedNote() {
  return h('div', { className: 'mb-3 flex items-start gap-2 rounded-card border border-error/30 bg-error-soft px-4 py-3 text-sm text-error', role: 'note', dataset: { notAllowedNote: '' } }, [
    icon('lock', 'icon mt-0.5 flex-none'),
    h('span', {}, [
      'A ', h('b', { text: 'Not allowed' }),
      ' secret is a production one you are not granted: you see that it exists, never its value. Ask the project\'s lead for a grant.',
    ]),
  ]);
}

/** One row of a masked list: never a value. */
export function secretRow(s, { onOpen } = {}) {
  const ok = s.allowed;
  const wiped = !!s.wipedAt;
  const open = ok && !wiped && onOpen;
  const li = h('li', {
    className: cx('flex items-center gap-3 px-4 py-3', open && 'cursor-pointer hover:bg-subtle'),
    dataset: { secret: s.label, secretId: s.id },
    ...(open ? { tabindex: '0', role: 'button' } : {}),
  }, [
    h('span', { className: cx('flex h-9 w-9 flex-none items-center justify-center rounded-ctl', ok ? 'bg-muted text-muted-foreground' : 'bg-error-soft text-error') }, icon(ok ? s.template.icon : 'lock')),
    h('span', { className: 'min-w-0 flex-1' }, [
      h('b', { className: cx('block truncate text-sm font-medium', wiped && 'text-muted-foreground line-through'), text: s.label }),
      h('span', { className: 'flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground' }, [
        h('span', { text: s.scope.label }),
        s.isProduction ? productionPill() : null,
        h('span', { className: 'phone:hidden' }, typePill(s)),
      ]),
    ]),
    h('span', { className: 'flex-none text-right text-xs phone:hidden' }, wiped
      ? pill(`Wiped ${day(s.wipedAt)}`, 'muted')
      : ok ? [h('span', { className: 'block text-muted-foreground', text: 'Last rotated' }), rotationPill(s)] : []),
    ok ? (wiped ? null : icon('chevron-right', 'icon flex-none text-muted-foreground')) : h('span', { className: 'flex-none' }, pill('Not allowed', 'error', 'lock')),
  ]);
  if (open) {
    li.addEventListener('click', () => onOpen(s));
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(s); } });
  }
  return li;
}

export function secretList(rows, { onOpen } = {}) {
  return h('ul', { className: 'divide-y divide-border/70', dataset: { secrets: '' } }, rows.map((s) => secretRow(s, { onOpen })));
}

/**
 * A card of one scope's secrets (a project's own, an environment's, a server's, the company's), 10 a page.
 *   scope   { scopeType, scopeId, label }: where Add Secret puts a new one
 *   first   the first page as the API answered it ({ items, total, page, pageSize, totalPages, canAdd }), or null to load
 *   load(page)  the API call for a page: resolves { data, meta } (meta.canAdd)
 */
export function secretsCard({ title = 'Secrets', note = '', scope, first = null, load, onChanged = () => {}, emptyText = 'Add the credentials this needs; they are encrypted the moment they are saved.' }) {
  const body = h('div');
  const pagerHolder = h('div');
  const holder = h('div');
  let current = first ? { data: first.items, meta: { page: first.page, pageSize: first.pageSize, total: first.total, totalPages: first.totalPages, canAdd: first.canAdd } } : null;

  async function go(page) {
    try {
      current = await load(page);
      draw();
    } catch (err) {
      body.replaceChildren(emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The secrets could not be loaded.' }));
      if (!current) holder.replaceChildren(card({ title, padded: false, body })); // the first page: not Loading for ever
    }
  }
  const pg = pager({ meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 }, onPage: (n) => go(n) });
  pagerHolder.replaceChildren(pg);

  const openOne = (s) => openSecret(s.id, { onChanged: () => { go(current.meta.page); onChanged(); } });
  function draw() {
    const { data, meta } = current;
    body.replaceChildren(data.length ? secretList(data, { onOpen: openOne }) : emptyState({ icon: 'key-round', title: 'No Secrets Here', text: emptyText }));
    pg.update(meta);
    pagerHolder.classList.toggle('hidden', meta.totalPages <= 1);
    const add = meta.canAdd
      ? button({ label: 'Add Secret', icon: 'plus', variant: 'primary', onClick: () => openSecretForm({ scope, onSaved: () => { go(1); onChanged(); } }) })
      : null;
    holder.replaceChildren(card({
      title,
      padded: false,
      actions: add,
      body: [note ? h('p', { className: 'border-b border-border/60 px-4 py-2.5 text-xs text-muted-foreground', text: note }) : null, body, pagerHolder].filter(Boolean),
    }));
    holder.firstChild.dataset.secretsCard = title;
  }
  if (current) draw();
  else {
    holder.replaceChildren(card({ title, padded: false, body: h('p', { className: 'px-4 py-6 text-center text-sm text-muted-foreground', text: 'Loading…' }) }));
    go(1);
  }
  return holder;
}

// ---------------------------------------------------------------------------------------------------- the dialog

async function copyValue(value, what) {
  try {
    await navigator.clipboard.writeText(value);
    toast(`${what} copied.`);
  } catch (_) {
    toast('Could not copy: your browser did not allow it.', 'error');
  }
}

/** Reveal: re-authentication first when the server asks for it; the hourly limit's 429 as a toast. */
async function fetchRevealed(id) {
  const meta = await loadVaultMeta();
  for (let tries = 0; tries < 2; tries += 1) {
    try {
      return (await api.post(`/api/vault/secrets/${id}/reveal`)).data;
    } catch (err) {
      if (err.code !== 'REAUTH_REQUIRED' || tries) throw err;
      const ok = await confirmIdentity({
        reason: `Revealing a secret needs your password or a code from your authenticator app. It lasts ${meta.reauthMinutes} minutes.`,
        confirmLabel: 'Confirm and Reveal',
        note: `${meta.revealsPerHour} reveals an hour at most.`,
      });
      if (!ok) return null;
    }
  }
  return null;
}

/** The secret's dialog. onChanged() after Mark Rotated, Edit and Wipe. */
export async function openSecret(id, { onChanged = () => {} } = {}) {
  let s;
  try {
    s = (await api.get(`/api/vault/secrets/${id}`)).data;
  } catch (err) {
    toast(err.message || 'Could not open the secret.', 'error');
    return;
  }
  // the revealed values: only here, and only while the dialog is open
  let revealed = null;
  const dlg = openDialog({ title: s.label, size: 'lg', body: h('div'), onClose: () => { revealed = null; } });

  function valueNode(value, secretField, label) {
    if (!revealed) return dots();
    return h('span', { className: 'flex min-w-0 flex-1 items-center gap-2' }, [
      h('code', { className: 'min-w-0 break-all font-mono text-sm', text: value }),
      secretField ? button({ label: 'Copy', icon: 'copy', variant: 'ghost', onClick: () => copyValue(value, label) }) : null,
    ]);
  }
  const row = (label, node, { mono = false } = {}) => h('div', { className: 'flex items-center gap-3 py-2.5 phone:flex-col phone:items-start phone:gap-1' }, [
    h('dt', { className: cx('w-36 flex-none text-sm text-muted-foreground', mono && 'font-mono'), text: label }),
    h('dd', { className: 'flex min-w-0 flex-1 items-center gap-2 phone:w-full' }, node),
  ]);

  function draw() {
    const rows = s.pairs
      ? (revealed
        ? revealed.pairs.map((p) => row(p.key, valueNode(p.value, true, p.key), { mono: true }))
        : [row('Keys and Values', dots())])
      : s.fields.map((f) => {
        const value = revealed ? (revealed.fields.find((x) => x.key === f.key) || {}).value || '' : '';
        return row(f.label, valueNode(value, f.password, f.label));
      });
    const notes = revealed ? (revealed.notes ? h('span', { text: revealed.notes }) : h('span', { className: 'text-muted-foreground', text: 'N/A' })) : dots();
    dlg.setBody(h('div', { dataset: { secretDialog: s.id, revealed: revealed ? 'yes' : 'no' } }, [
      h('div', { className: 'mb-3 flex flex-wrap items-center gap-2' }, [
        typePill(s),
        pill(s.scope.label, 'neutral'),
        s.isProduction ? productionPill() : null,
        rotationPill(s, { prefix: 'Rotated ' }),
      ]),
      revealed ? h('div', { className: 'mb-3 flex items-start gap-2 rounded-card border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-sm text-warning', role: 'status' }, [
        icon('eye', 'icon mt-0.5 flex-none'),
        h('span', { text: 'Revealed and recorded in the Audit Trail. Closing this dialog forgets it; it is never kept in the browser.' }),
      ]) : null,
      h('dl', { className: 'divide-y divide-border/70 rounded-card border border-border/70 px-4' }, rows),
      h('div', { className: 'mt-3' }, field({ label: 'Notes', control: h('p', { className: 'whitespace-pre-line rounded-ctl border border-border bg-subtle px-3 py-2 text-sm' }, notes) })),
      s.rotationDue ? h('p', { className: 'mt-3 flex items-start gap-2 rounded-card bg-warning-soft px-3.5 py-2.5 text-sm text-warning' }, [
        icon('clock', 'icon mt-0.5 flex-none'),
        `Not rotated for over ${s.rotationDays} days: change it and Mark Rotated.`,
      ]) : null,
    ]));
    const left = [
      s.can.wipe ? button({ label: 'Wipe', icon: 'trash-2', variant: 'ghost', className: 'text-destructive', onClick: wipe }) : null,
      s.can.edit ? button({ label: 'Mark Rotated', icon: 'rotate-cw', variant: 'outline', onClick: rotated }) : null,
      s.can.edit ? button({ label: 'Edit', icon: 'pencil', variant: 'outline', onClick: edit }) : null,
    ].filter(Boolean);
    dlg.setFooter([
      h('div', { className: 'mr-auto flex flex-wrap gap-2 phone:mr-0 phone:w-full phone:flex-col' }, left),
      revealed
        ? button({ label: 'Hide', icon: 'eye-off', variant: 'outline', onClick: () => { revealed = null; draw(); } })
        : button({ label: 'Reveal', icon: 'eye', variant: 'primary', onClick: reveal }),
    ]);
  }

  async function reveal() {
    try {
      const r = await fetchRevealed(s.id);
      if (!r) return;
      revealed = r;
      draw();
    } catch (err) {
      toast(err.message || 'Could not reveal the secret.', 'error');
    }
  }

  async function rotated() {
    const ok = await confirmDialog({
      title: 'Mark Rotated',
      message: `Have you changed ${s.label} where it is used, and saved the new value here? Marking it rotated sets today as its last rotation.`,
      confirmLabel: 'Mark Rotated',
      icon: 'rotate-cw',
    });
    if (!ok) return;
    try {
      s = (await api.post(`/api/vault/secrets/${s.id}/rotated`)).data;
      draw();
      toast(`${s.label}: rotated today.`);
      onChanged();
    } catch (err) {
      toast(err.message || 'Could not mark it rotated.', 'error');
    }
  }

  function edit() {
    openSecretForm({
      secret: s,
      revealed,
      onSaved: (next) => {
        s = next;
        revealed = null;
        dlg.setTitle(s.label);
        draw();
        onChanged();
      },
    });
  }

  async function wipe() {
    const ok = await confirmDialog({
      title: 'Wipe Secret',
      message: `Wipe ${s.label}? Its value is destroyed and cannot be recovered by anyone. The record stays, marked wiped, for the Audit Trail.`,
      confirmLabel: 'Wipe',
      icon: 'trash-2',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/vault/secrets/${s.id}`);
      revealed = null;
      dlg.close('wiped');
      toast(`${s.label} wiped.`);
      onChanged();
    } catch (err) {
      toast(err.message || 'Could not wipe the secret.', 'error');
    }
  }

  draw();
}

// ---------------------------------------------------------------------------------------------------- Add and Edit

/**
 * Add Secret (scope given: { scopeType, scopeId, label }) and Edit (secret given). On Edit, a field left empty keeps
 * its value; after a Reveal (revealed given) the form starts from the revealed values, password fields still empty.
 */
export async function openSecretForm({ scope = null, secret = null, revealed = null, onSaved = () => {} } = {}) {
  let meta;
  try {
    meta = await loadVaultMeta();
  } catch (err) {
    toast(err.message || 'Could not open the form.', 'error');
    return;
  }
  const editing = !!secret;
  let type = editing ? secret.template.code : (scope && scope.scopeType === 'server' ? 'VPS' : 'DATABASE');
  const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' });
  const keep = 'Unchanged unless you type a new one';
  let labelValue = editing ? secret.label : '';
  let notesValue = revealed ? revealed.notes : '';
  const typed = {};

  function pairRow(key = '', placeholder = 'Value') {
    const k = textInput({ name: 'pairKey', value: key, placeholder: 'KEY', className: 'font-mono', maxlength: '100', spellcheck: 'false' });
    const v = textInput({ name: 'pairValue', type: 'password', placeholder, autocomplete: 'new-password', maxlength: '2000' });
    const r = h('div', { className: 'flex gap-2', dataset: { pair: '' } }, [
      h('div', { className: 'min-w-0 flex-1' }, k),
      h('div', { className: 'min-w-0 flex-1' }, v),
      button({ icon: 'x', variant: 'ghost', ariaLabel: 'Remove', onClick: () => r.remove() }),
    ]);
    return r;
  }

  function draw() {
    const t = meta.templates.find((x) => x.code === type);
    const tiles = h('div', { className: 'col-span-2 phone:col-span-1' }, [
      h('span', { className: LABEL, text: 'Template *' }),
      h('div', { className: 'grid grid-cols-4 gap-2 phone:grid-cols-2' }, meta.templates.map((x) => {
        const on = x.code === type;
        const b = h('button', {
          type: 'button',
          'aria-pressed': String(on),
          disabled: editing,
          className: cx('flex items-center gap-2 rounded-ctl border px-3 py-2 text-sm font-medium disabled:opacity-60', on ? 'border-brand bg-brand/10 text-brand' : 'border-input text-muted-foreground hover:bg-subtle'),
          dataset: { template: x.code },
        }, [icon(x.icon), x.label]);
        if (!editing) b.addEventListener('click', () => { remember(); type = x.code; draw(); });
        return b;
      })),
    ]);
    const where = editing ? secret.scope.label : scope.label;
    const fields = t.pairs
      ? [h('div', { className: 'col-span-2 grid gap-2 phone:col-span-1', dataset: { pairs: '' } }, [
        h('span', { className: cx(LABEL, 'mb-0'), text: 'Keys and Values *' }),
        ...(editing
          ? (revealed ? revealed.pairs.map((p) => pairRow(p.key, keep)) : [])
          : [pairRow('API_KEY'), pairRow('ACCOUNT_EMAIL')]),
        h('span', { dataset: { pairsEnd: '' } }),
        button({ label: 'Add a Pair', icon: 'plus', variant: 'ghost', className: 'justify-self-start', onClick: (e) => { const end = form.querySelector('[data-pairs-end]'); end.before(pairRow()); e.preventDefault(); } }),
        editing && !revealed ? h('p', { className: 'text-xs text-muted-foreground', text: 'Leave the pairs empty to keep them. Pairs typed here replace them all: Reveal first to change one.' }) : null,
        h('p', { className: 'hidden text-xs text-destructive', dataset: { pairsError: '' } }),
      ])]
      : t.fields.map((f) => {
        const value = revealed && !f.password ? ((revealed.fields.find((x) => x.key === f.key) || {}).value || '') : (typed[f.key] || '');
        return field({
          label: `${f.label} *`,
          control: textInput({
            name: `fields.${f.key}`,
            type: f.password ? 'password' : 'text',
            value,
            placeholder: editing && (f.password || !revealed) ? keep : '',
            autocomplete: f.password ? 'new-password' : 'off',
            spellcheck: 'false',
            maxlength: '2000',
          }),
        });
      });
    form.replaceChildren(
      tiles,
      field({ label: 'Label *', className: 'col-span-2 phone:col-span-1', hint: 'Shown in lists. Never put the secret itself in the label.', control: textInput({ name: 'label', value: labelValue, placeholder: 'e.g. Fleet Tracker production database', maxlength: '150' }) }),
      field({ label: 'Scope', className: 'col-span-2 phone:col-span-1', control: h('div', { className: 'rounded-ctl border border-border bg-subtle px-3 py-2 text-sm', text: where }) }),
      ...fields,
      field({
        label: 'Notes',
        optional: true,
        className: 'col-span-2 phone:col-span-1',
        hint: 'Encrypted with the values.',
        control: h('textarea', { name: 'notes', rows: '2', className: TEXTAREA, maxlength: '5000', placeholder: editing && !revealed ? keep : '' }, notesValue),
      }),
    );
  }
  // what was typed survives a change of template (never the password fields)
  function remember() {
    const l = form.querySelector('[name="label"]');
    if (l) labelValue = l.value;
    const n = form.querySelector('[name="notes"]');
    if (n) notesValue = n.value;
    form.querySelectorAll('input[name^="fields."]').forEach((i) => { if (i.type !== 'password') typed[i.name.slice(7)] = i.value; });
  }

  const dlg = openDialog({ title: editing ? `Edit: ${secret.label}` : 'Add Secret', size: 'lg', body: form, initialFocus: 'input[name="label"]', onClose: () => form.replaceChildren() });
  const save = button({ label: editing ? 'Save' : 'Add Secret', icon: editing ? 'check' : 'plus', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  draw();

  async function submit() {
    clearFieldErrors(form);
    const pairsError = form.querySelector('[data-pairs-error]');
    if (pairsError) pairsError.classList.add('hidden');
    const t = meta.templates.find((x) => x.code === type);
    const body = { label: form.querySelector('[name="label"]').value, fields: {}, pairs: [] };
    if (t.pairs) {
      body.pairs = [...form.querySelectorAll('[data-pair]')].map((r) => ({ key: r.querySelector('[name="pairKey"]').value, value: r.querySelector('[name="pairValue"]').value }));
    } else {
      t.fields.forEach((f) => { body.fields[f.key] = form.querySelector(`[name="fields.${f.key}"]`).value; });
    }
    const notes = form.querySelector('[name="notes"]').value;
    // Edit before a Reveal: empty notes keep the current ones
    if (!editing || revealed || notes) body.notes = notes;
    if (!editing) Object.assign(body, { scopeType: scope.scopeType, scopeId: scope.scopeId, template: type });
    save.disabled = true;
    try {
      const next = (editing ? await api.put(`/api/vault/secrets/${secret.id}`, body) : await api.post('/api/vault/secrets', body)).data;
      dlg.close('saved');
      toast(editing ? 'Secret saved: encrypted again with the current key.' : 'Secret saved: encrypted the moment it was saved. Open it to reveal it.');
      onSaved(next);
    } catch (err) {
      save.disabled = false;
      if (err.fields) {
        setFieldErrors(form, err.fields);
        const pairMsg = Object.entries(err.fields).find(([k]) => k === 'pairs' || k.startsWith('pairs.'));
        if (pairMsg && pairsError) { pairsError.textContent = pairMsg[1]; pairsError.classList.remove('hidden'); }
      }
      toast(err.message || 'Could not save the secret.', 'error');
    }
  }
}

// ---------------------------------------------------------------------------------------------------- the promises

/** The Vault page's three plain promises (encrypted, revealed on demand, recorded). */
export function promises() {
  return h('div', { className: 'mb-4 grid grid-cols-3 gap-3 phone:grid-cols-1' }, [
    ['shield-check', 'Encrypted', 'AES-256-GCM in the app; the database holds only ciphertext.'],
    ['eye', 'Revealed on demand', 'Confirm it is you, then one value at a time. Closing forgets it.'],
    ['history', 'Recorded', 'Every reveal, change and wipe is in the Audit Trail.'],
  ].map(([i, title, text]) => h('div', { className: cx(CARD, 'flex items-start gap-3 p-3.5') }, [
    h('span', { className: 'flex h-9 w-9 flex-none items-center justify-center rounded-ctl bg-brand/10 text-brand' }, icon(i)),
    h('span', {}, [h('b', { className: 'block text-sm', text: title }), h('span', { className: 'block text-xs text-muted-foreground', text })]),
  ])));
}
