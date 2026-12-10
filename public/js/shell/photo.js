/*
 * photo: choosing, replacing and removing a profile photo (WP1; not in the demo, built in the kit's existing style).
 *
 *   photoPicker({ person })     the Photo row of Manage Users' Add and Edit dialogs: the avatar, Change and Remove.
 *                               Nothing is sent until the dialog saves: picker.pending() is null, { action: 'set',
 *                               file } or { action: 'remove' }; picker.el is the row
 *   applyPhoto(pending, { putUrl, deleteUrl })   sends what the picker holds; resolves the person (or null: nothing)
 *   openMyPhoto()               the account menu's My Photo: the same picker in a dialog (a sheet on a phone) with Save
 *
 * The browser checks only the size (at most 2 MB) so a person is told at once; the server checks everything again
 * and reads the type from the file's own bytes (JPEG, PNG or WebP). It crops the picture to the centre square: there
 * is no crop tool here (owner, 10/12/2026). A chosen file is shown from a blob: URL and never kept.
 */
import { api } from '../core/api.js';
import { h, cx } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { getUser, setUser } from './session.js';

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp';
const HINT = 'JPEG, PNG or WebP, at most 2 MB. It is cropped to a square around the centre.';

export function photoPicker({ person = {}, size = '2xl', compact = false } = {}) {
  let pending = null;
  let previewUrl = null;
  const holder = h('span', { className: 'flex-none', dataset: { photoPreview: '' } });
  const status = h('p', { className: 'text-xs text-muted-foreground', text: HINT });
  const error = h('p', { className: 'hidden text-xs font-medium text-error', role: 'alert' });
  const input = h('input', { type: 'file', accept: ACCEPT, className: 'sr-only', tabindex: '-1', 'aria-hidden': 'true', dataset: { photoInput: '' } });
  const has = () => (pending ? pending.action === 'set' : !!person.photoUrl);

  const change = button({ label: compact ? 'Change' : 'Choose Photo', icon: 'upload', variant: 'outline', onClick: () => input.click() });
  const remove = button({ label: compact ? 'Remove' : 'Remove Photo', icon: 'trash-2', variant: 'ghost', className: 'text-destructive', onClick: () => clear() });

  function draw() {
    const shown = pending
      ? { fullName: person.fullName, photoUrl: pending.action === 'set' ? previewUrl : null }
      : person;
    holder.replaceChildren(avatar({ person: shown, size }));
    remove.classList.toggle('hidden', !has());
    if (pending && pending.action === 'set') status.textContent = `${pending.file.name || 'The photo'} is ready. It is saved when you save.`;
    else if (pending && pending.action === 'remove') status.textContent = 'The photo is removed when you save; the initials show instead.';
    else status.textContent = HINT;
  }

  function fail(message) {
    error.textContent = message;
    error.classList.remove('hidden');
  }

  function clear() {
    error.classList.add('hidden');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    input.value = '';
    pending = person.photoUrl ? { action: 'remove' } : null;
    draw();
  }

  input.addEventListener('change', () => {
    error.classList.add('hidden');
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.size > MAX_PHOTO_BYTES) {
      input.value = '';
      fail('The photo is larger than 2 MB. Choose a smaller one.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(file);
    pending = { action: 'set', file };
    draw();
  });

  const el = compact
    ? h('div', { className: 'flex items-center gap-3', dataset: { photoRow: '' } }, [
      holder,
      h('div', { className: 'min-w-0 flex-1 space-y-1.5' }, [
        h('div', { className: 'flex flex-wrap items-center gap-2' }, [change, remove]),
        status,
        error,
      ]),
      input,
    ])
    : h('div', { className: 'flex flex-col items-center gap-3 text-center', dataset: { photoRow: '' } }, [
      holder,
      h('p', { className: 'font-semibold', text: person.fullName || '' }),
      h('div', { className: 'flex flex-wrap justify-center gap-2' }, [change, remove]),
      status,
      error,
      input,
    ]);
  draw();

  return {
    el,
    pending: () => pending,
    showError: fail,
    dispose() {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    },
  };
}

/** Sends what a picker holds. Resolves the person after the change, or null when there was nothing to send. */
export async function applyPhoto(pending, { putUrl, deleteUrl }) {
  if (!pending) return null;
  const res = pending.action === 'set' ? await api.putBytes(putUrl, pending.file) : await api.del(deleteUrl);
  return (res && res.data && res.data.person) || null;
}

/** The new photo on the account button, the phone header and anywhere the shell draws the person. */
function refreshMe(person) {
  const me = getUser();
  if (!me || !person) return;
  setUser({ ...me, photoUrl: person.photoUrl });
  window.dispatchEvent(new CustomEvent('ois:user-changed'));
}

export function openMyPhoto() {
  const me = getUser() || {};
  const picker = photoPicker({ person: me });
  const dlg = openDialog({ title: 'My Photo', size: 'sm', body: picker.el, onClose: () => picker.dispose() });
  const save = button({ label: 'Save', icon: 'check', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);

  async function submit() {
    const pending = picker.pending();
    if (!pending) { dlg.close(); return; }
    if (pending.action === 'remove') {
      const ok = await confirmDialog({ title: 'Remove Photo', message: 'Remove your photo? Your initials show instead, everywhere.', confirmLabel: 'Remove Photo', danger: true });
      if (!ok) return;
    }
    save.disabled = true;
    dlg.setDismissible(false);
    try {
      const person = await applyPhoto(pending, { putUrl: '/api/profile/photo', deleteUrl: '/api/profile/photo' });
      dlg.setDismissible(true);
      dlg.close('saved');
      refreshMe(person);
      toast(pending.action === 'set' ? 'Photo saved.' : 'Photo removed.');
    } catch (err) {
      save.disabled = false;
      dlg.setDismissible(true);
      picker.showError(err.message || 'Could not save the photo.');
    }
  }
}

export const photoRowClass = (extra) => cx('col-span-2 phone:col-span-1', extra);
export { refreshMe };
