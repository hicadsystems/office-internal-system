/*
 * admin-users (admin.users): Manage Users, drawn to the demo (docs/design/demo/40-admin.js, viewUsers). The accounts
 * with name and username, role, 2FA (On, Off, Not enrolled yet) and status; search, Role and Status filters (a Filter
 * sheet on a phone); 10 a page from the server. The warning when fewer than two active administrators have 2FA. A row
 * opens the account in a dialog (a bottom sheet on a phone) with its details and, with the grant: Edit, Reset Password
 * (a one-time password shown once), Reset 2FA (sessions end, codes stop, they enrol again), Unlock (an account locked
 * by failed sign-ins) and Deactivate or Reactivate. Never on your own account. Add Account and Edit are a dialog too,
 * with the account's Photo (WP1; not in the demo).
 *
 *   mountAdminUsers(outlet, { info })      (the page's `view` in core/nav.js)
 *
 * The server refuses the rest: nobody deactivates, resets the 2FA of or changes the role of their own account, and the
 * last active administrator cannot be deactivated or moved to another role.
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { getUser } from '../shell/session.js';
import { photoPicker, applyPhoto, refreshMe } from '../shell/photo.js';
import { h } from '../ui/html.js';
import { pageHeader } from '../ui/page-header.js';
import { toolbar } from '../ui/toolbar.js';
import { listView } from '../ui/list-view.js';
import { avatar } from '../ui/avatar.js';
import { button } from '../ui/button.js';
import { pill } from '../ui/pill.js';
import { facts } from '../ui/facts.js';
import { field, textInput, selectInput, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { rowTooltip, showOneTimePassword, stamp, dateOnly } from './admin-common.js';

const pad = (n) => String(n).padStart(2, '0');

/** On, Off, or Not enrolled yet (an account that has not signed in). */
function twoFactorPill(u) {
  if (u.twoFactor === 'on') return pill('On', 'success', 'shield-check');
  return pill(u.twoFactor === 'not_enrolled' ? 'Not enrolled yet' : 'Off', 'error', 'shield-alert');
}

/** When a locked account opens again, on this browser's clock. */
function lockedUntil(u) {
  if (!u.lockedSecondsLeft) return null;
  const at = new Date(Date.now() + u.lockedSecondsLeft * 1000);
  const sameDay = at.toDateString() === new Date().toDateString();
  return `${pad(at.getHours())}:${pad(at.getMinutes())}${sameDay ? '' : ` on ${pad(at.getDate())}/${pad(at.getMonth() + 1)}/${at.getFullYear()}`}`;
}

function statusPill(u) {
  if (!u.isActive) return pill('Inactive', 'neutral');
  if (u.lockedSecondsLeft) return pill('Locked', 'warning');
  return pill('Active', 'success');
}

export async function mountAdminUsers(outlet, { info } = {}) {
  const allow = { add: can('admin.users', 'add'), edit: can('admin.users', 'edit') };
  const me = getUser() || {};
  const meta = (await api.get('/api/users/meta')).data;

  const addBtn = allow.add ? button({ label: 'Add Account', icon: 'user-plus', variant: 'primary', onClick: () => openForm(null) }) : null;
  const header = pageHeader({ title: info ? info.title : 'Manage Users', subtitle: info ? info.subtitle : '', actions: addBtn ? [addBtn] : null });

  // fewer than two active administrators with 2FA: if that one loses their phone, nobody can reset anyone's 2FA
  const warning = h('div', { className: 'mb-4 hidden items-start gap-3 rounded-card border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning', role: 'alert', dataset: { twoFactorWarning: '' } });
  function syncWarning(count) {
    const n = Number(count);
    if (!Number.isFinite(n) || n >= 2) {
      warning.classList.add('hidden');
      warning.classList.remove('flex');
      return;
    }
    warning.replaceChildren(
      icon('triangle-alert', 'icon mt-0.5 flex-none'),
      h('span', {}, [
        h('b', { text: `Fewer than two active administrators have 2FA turned on (${n}).` }),
        ' If that one loses their phone, nobody can reset anyone\'s 2FA. Ask another administrator to sign in and enrol.',
      ])
    );
    warning.classList.remove('hidden');
    warning.classList.add('flex');
  }

  const tb = toolbar({
    search: { placeholder: 'Search accounts', name: 'q' },
    filters: [
      { name: 'roleId', label: 'Role', options: meta.roles.map((r) => ({ value: r.id, label: r.name })), placeholder: 'All Roles', width: 'w-52' },
      { name: 'active', label: 'Status', options: [{ value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }], placeholder: 'All Accounts', width: 'w-44' },
    ],
    noun: ['account', 'accounts'],
    onChange: () => lv.reload({ resetPage: true }),
  });

  const lv = listView({
    columns: [
      {
        key: 'fullName',
        label: 'Name',
        headClassName: 'w-[30%]',
        className: 'text-foreground',
        render: (u) => h('span', { className: 'flex items-center gap-2.5' }, [
          avatar({ person: u, size: 'xs' }),
          h('span', { className: 'min-w-0' }, [
            h('b', { className: 'block truncate font-semibold', text: u.fullName }),
            h('span', { className: 'block truncate text-xs text-muted-foreground', text: u.username }),
          ]),
        ]),
      },
      { key: 'role', label: 'Role', headClassName: 'w-[20%]', className: 'font-normal', render: (u) => pill(u.role, u.fullAccess ? 'warning' : 'info') },
      { key: 'twoFactor', label: '2FA', headClassName: 'w-[28%]', render: (u) => twoFactorPill(u) },
      { key: 'isActive', label: 'Status', headClassName: 'w-[22%]', render: (u) => statusPill(u) },
    ],
    load: ({ page }) => {
      const v = tb.values();
      const qs = new URLSearchParams({ page: String(page) });
      if (v.q) qs.set('q', v.q);
      if (v.roleId) qs.set('roleId', v.roleId);
      if (v.active) qs.set('active', v.active);
      return api.get(`/api/users?${qs}`);
    },
    onPick: (u) => openAccount(u),
    card: {
      avatar: (u) => u,
      title: (u) => u.fullName,
      subtitle: (u) => `${u.username} · ${u.role}`,
      aside: (u) => {
        if (!u.isActive) return pill('Inactive', 'neutral');
        if (u.lockedSecondsLeft) return pill('Locked', 'warning');
        return pill(u.twoFactor === 'on' ? '2FA' : 'No 2FA', u.twoFactor === 'on' ? 'success' : 'error');
      },
    },
    empty: { icon: 'users', title: 'No Accounts Found', text: 'Change the search or the filters.' },
    onLoaded: ({ meta: m }) => {
      tb.setCount(m.total);
      syncWarning(m.adminsWithTwoFactor);
    },
  });
  rowTooltip(lv.el);
  outlet.replaceChildren(header, warning, tb.el, lv.el);

  // ---- the account's dialog
  function openAccount(u) {
    const isSelf = u.id === me.id;
    const until = lockedUntil(u);
    const rows = [
      ['Role', u.role],
      ['E-mail', u.email],
      ['Two-Step Sign-In', twoFactorPill(u)],
      ['Status', u.isActive ? 'Active' : 'Inactive'],
      until ? ['Sign-In Lock', `Locked after failed sign-ins until ${until}`] : null,
      ['Last Sign In', u.lastLoginAt ? stamp(u.lastLoginAt) : null],
      ['Password', u.mustChangePassword ? 'Must be chosen at next sign-in' : 'Chosen by the person'],
      ['Created', dateOnly(u.createdAt)],
    ].filter(Boolean);
    const body = h('div', {}, [
      h('div', { className: 'mb-4 flex items-center gap-3' }, [
        avatar({ person: u, size: 'xl' }),
        h('div', { className: 'min-w-0' }, [
          h('b', { className: 'block truncate text-lg', text: u.fullName }),
          h('span', { className: 'text-sm text-muted-foreground', text: u.username }),
        ]),
      ]),
      facts(rows),
      isSelf ? h('p', { className: 'mt-3 rounded-card bg-info-soft px-4 py-3 text-sm text-info', role: 'note', text: 'This is your own account: you cannot deactivate it, change its role or reset its 2FA here.' }) : null,
    ]);
    const dlg = openDialog({ title: 'Account', size: 'md', body });
    if (allow.edit && !isSelf && (me.fullAccess || !u.fullAccess)) {
      const left = [
        u.isActive
          ? button({ label: 'Deactivate', icon: 'lock-keyhole', variant: 'ghost', className: 'text-destructive', onClick: () => deactivate(u, dlg) })
          : button({ label: 'Reactivate', icon: 'lock-keyhole-open', variant: 'outline', onClick: () => reactivate(u, dlg) }),
        u.isActive ? button({ label: 'Reset 2FA', icon: 'shield-alert', variant: 'outline', onClick: () => resetTwoFactor(u, dlg) }) : null,
        u.lockedSecondsLeft ? button({ label: 'Unlock', icon: 'lock-keyhole-open', variant: 'outline', onClick: () => unlock(u, dlg) }) : null,
      ].filter(Boolean);
      dlg.setFooter([
        h('div', { className: 'mr-auto flex flex-wrap gap-2 phone:mr-0 phone:w-full phone:flex-col' }, left),
        u.isActive ? button({ label: 'Reset Password', icon: 'key-round', variant: 'blue', onClick: () => reset(u, dlg) }) : null,
        button({ label: 'Edit', icon: 'pencil', variant: 'primary', onClick: () => { dlg.close(); openForm(u); } }),
      ].filter(Boolean));
    } else {
      dlg.setFooter([button({ label: 'Close', variant: 'outline', onClick: () => dlg.close() })]);
    }
  }

  async function run(path, okText, failText, dlg) {
    try {
      await api.post(path);
      dlg.close();
      toast(okText);
      lv.reload();
    } catch (err) {
      toast(err.message || failText, 'error');
    }
  }

  async function deactivate(u, dlg) {
    const ok = await confirmDialog({
      title: 'Deactivate Account',
      message: `Deactivate ${u.fullName} (${u.username})? Their sessions end now and they cannot sign in until the account is reactivated. Nothing is deleted.`,
      confirmLabel: 'Deactivate',
      icon: 'lock-keyhole',
      danger: true,
    });
    if (ok) await run(`/api/users/${u.id}/deactivate`, `${u.username} deactivated.`, 'Could not deactivate the account.', dlg);
  }

  async function reactivate(u, dlg) {
    const ok = await confirmDialog({
      title: 'Reactivate Account',
      message: `Reactivate ${u.fullName} (${u.username})? They can sign in again with their current password and 2FA.`,
      confirmLabel: 'Reactivate',
      icon: 'lock-keyhole-open',
    });
    if (ok) await run(`/api/users/${u.id}/reactivate`, `${u.username} reactivated.`, 'Could not reactivate the account.', dlg);
  }

  async function resetTwoFactor(u, dlg) {
    const ok = await confirmDialog({
      title: 'Reset 2FA',
      message: `Reset two-step sign-in for ${u.fullName} (${u.username})? Their sessions end now, their authenticator codes and recovery codes stop working, and they enrol again at their next sign-in.`,
      confirmLabel: 'Reset 2FA',
      icon: 'shield-alert',
      danger: true,
    });
    if (ok) await run(`/api/users/${u.id}/reset-2fa`, `2FA reset for ${u.username}. They enrol again at their next sign-in.`, 'Could not reset the 2FA.', dlg);
  }

  async function unlock(u, dlg) {
    const ok = await confirmDialog({
      title: 'Unlock Account',
      message: `Unlock ${u.fullName} (${u.username}) now? Too many failed sign-ins locked it; they can try again at once.`,
      confirmLabel: 'Unlock',
      icon: 'lock-keyhole-open',
    });
    if (ok) await run(`/api/users/${u.id}/unlock`, `${u.username} unlocked.`, 'Could not unlock the account.', dlg);
  }

  async function reset(u, dlg) {
    const ok = await confirmDialog({
      title: 'Reset Password',
      message: `Reset the password of ${u.fullName} (${u.username})? A one-time password is made, their sessions end now, and they choose a new password at next sign-in.`,
      confirmLabel: 'Reset Password',
      icon: 'key-round',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await api.post(`/api/users/${u.id}/reset-password`);
      dlg.close();
      lv.reload();
      await showOneTimePassword({ title: 'Password Reset', username: u.username, password: res.data.oneTimePassword });
    } catch (err) {
      toast(err.message || 'Could not reset the password.', 'error');
    }
  }

  // ---- Add Account (u null) and Edit, with the Photo row
  function openForm(u) {
    const isSelf = !!u && u.id === me.id;
    const picker = allow.edit ? photoPicker({ person: u || { fullName: '' }, size: 'lg', compact: true }) : null;
    const usernameField = u
      ? field({ label: 'Username', control: h('div', { className: 'rounded-ctl border border-border bg-subtle px-3 py-2 text-sm font-semibold', text: u.username }), hint: 'A username cannot be changed.' })
      : field({ label: 'Username *', control: textInput({ name: 'username', maxlength: 50, autocapitalize: 'none', spellcheck: 'false' }), hint: '3 to 50 letters, digits, dots, dashes or underscores.' });
    const form = h('form', { className: 'grid grid-cols-2 gap-4 phone:grid-cols-1', novalidate: true, autocomplete: 'off' }, [
      usernameField,
      field({ label: 'Full Name *', control: textInput({ name: 'fullName', value: u ? u.fullName || '' : '', maxlength: 150 }) }),
      field({
        label: 'Role *',
        control: selectInput({ name: 'roleId', options: meta.roles.filter((r) => me.fullAccess || !r.fullAccess).map((r) => ({ value: r.id, label: r.name })), value: u ? u.roleId : '', disabled: isSelf }),
        hint: isSelf ? 'You cannot change the role of your own account.' : '',
      }),
      field({ label: 'E-mail', optional: true, control: textInput({ name: 'email', type: 'email', value: u ? u.email || '' : '', maxlength: 150 }), hint: 'Forgot Password codes and notifications go here.' }),
      picker ? field({ label: 'Photo', optional: true, control: picker.el, className: 'col-span-2 phone:col-span-1' }) : null,
      u ? null : h('p', { className: 'col-span-2 rounded-card bg-info-soft px-4 py-3 text-sm text-info phone:col-span-1', role: 'note', text: 'A one-time password is shown once the account is saved. The person chooses their own password and enrols in 2FA at first sign-in.' }),
    ]);
    const dlg = openDialog({
      title: u ? 'Edit Account' : 'Add Account',
      size: 'lg',
      body: form,
      initialFocus: u ? 'input[name="fullName"]' : 'input[name="username"]',
      onClose: () => { if (picker) picker.dispose(); },
    });
    const save = button({ label: u ? 'Save' : 'Add Account', icon: 'check', variant: 'primary', onClick: () => submit() });
    dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
    form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

    const val = (name) => {
      const el = form.querySelector(`[name="${name}"]`);
      return el ? el.value : '';
    };
    async function submit() {
      clearFieldErrors(form);
      const body = {
        username: u ? u.username : val('username'),
        fullName: val('fullName'),
        roleId: isSelf ? u.roleId : val('roleId'),
        email: val('email'),
      };
      save.disabled = true;
      dlg.setDismissible(false);
      let res;
      try {
        res = u ? await api.put(`/api/users/${u.id}`, body) : await api.post('/api/users', body);
      } catch (err) {
        save.disabled = false;
        dlg.setDismissible(true);
        if (err.fields) setFieldErrors(form, err.fields);
        toast(err.message || 'Could not save the account.', 'error');
        return;
      }
      const saved = u || res.data.user;
      // the photo goes after the account is saved (a new account needs its id first)
      let photoError = null;
      const pending = picker ? picker.pending() : null;
      if (pending) {
        try {
          const person = await applyPhoto(pending, { putUrl: `/api/users/${saved.id}/photo`, deleteUrl: `/api/users/${saved.id}/photo` });
          if (saved.id === me.id) refreshMe(person);
        } catch (err) {
          photoError = err.message || 'Could not save the photo.';
        }
      }
      dlg.setDismissible(true);
      dlg.close('saved');
      lv.reload({ resetPage: !u });
      if (photoError) toast(`The account was saved, but not its photo: ${photoError}`, 'error');
      else toast(u ? 'Account updated.' : 'Account added.');
      if (!u) await showOneTimePassword({ title: 'Account Added', username: res.data.user.username, password: res.data.oneTimePassword });
    }
  }
}
