/*
 * confirm-identity: re-authentication. The shared dialog that asks the signed-in person to confirm who they are (their
 * password, or a code from their authenticator app) before something sensitive: the vault's reveal (WP6).
 *
 *   const ok = await confirmIdentity({
 *     reason: 'Revealing a secret needs your password or a code from your authenticator app. It lasts 15 minutes.',
 *     confirmLabel: 'Confirm and Reveal',
 *     note: '30 reveals an hour at most.',
 *   });
 *
 * Resolves true once POST /api/auth/confirm has stamped the session (the server then allows the action for
 * vault.reauth_minutes), false when the person cancels. A route guarded by requireConfirmed answers 403
 * REAUTH_REQUIRED without a fresh stamp: call confirmIdentity() and try again. Nothing typed is kept.
 */
import { api } from '../core/api.js';
import { h, cx } from '../ui/html.js';
import { field, textInput, setFieldErrors, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { button } from '../ui/button.js';

const TAB = 'flex-1 rounded-[0.375rem] px-3 py-1.5';

/**
 * Drawn as the demo's vault draws it (docs/design/demo/50-vault.js, openReauth): the reason, a Password / 2FA Code
 * switch, the field, then Cancel and the confirm button (`confirmLabel`, e.g. 'Confirm and Reveal'); `note` is the
 * small line under the form (the vault's "30 reveals an hour at most").
 */
export function confirmIdentity({ reason = 'This needs your password or a code from your authenticator app.', confirmLabel = 'Confirm', note = '' } = {}) {
  let useCode = false;
  let done = false;
  let resolveDone;
  const finished = new Promise((r) => { resolveDone = r; });

  const pass = textInput({ name: 'password', type: 'password', autocomplete: 'current-password' });
  const code = textInput({ name: 'code', inputmode: 'numeric', maxlength: 6, autocomplete: 'one-time-code', placeholder: '6 digits' });
  const passField = field({ label: 'Your Password', control: pass });
  const codeField = field({ label: 'Code from Your Authenticator App', control: code });
  codeField.classList.add('hidden');
  const tabPass = h('button', { type: 'button', role: 'tab', 'aria-selected': 'true', text: 'Password' });
  const tabCode = h('button', { type: 'button', role: 'tab', 'aria-selected': 'false', text: '2FA Code' });
  function syncTabs() {
    tabPass.setAttribute('aria-selected', String(!useCode));
    tabCode.setAttribute('aria-selected', String(useCode));
    tabPass.className = cx(TAB, useCode ? 'text-muted-foreground' : 'bg-background font-medium shadow-sm');
    tabCode.className = cx(TAB, useCode ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground');
    passField.classList.toggle('hidden', useCode);
    codeField.classList.toggle('hidden', !useCode);
  }
  const choose = (wantCode) => {
    useCode = wantCode;
    syncTabs();
    clearFieldErrors(form);
    (useCode ? code : pass).focus();
  };
  tabPass.addEventListener('click', () => choose(false));
  tabCode.addEventListener('click', () => choose(true));
  syncTabs();

  const form = h('form', { className: 'mt-4 grid gap-4', novalidate: true, autocomplete: 'off' }, [
    h('div', { className: 'flex gap-1 rounded-ctl bg-muted p-1 text-sm', role: 'tablist' }, [tabPass, tabCode]),
    passField,
    codeField,
  ]);
  const body = h('div', {}, [
    h('p', { className: 'text-sm text-muted-foreground', text: reason }),
    form,
    note ? h('p', { className: 'mt-3 text-xs text-muted-foreground', text: note }) : null,
  ]);

  const dlg = openDialog({
    title: 'Confirm It Is You',
    size: 'sm',
    body,
    initialFocus: 'input[name="password"]',
    onClose: () => { if (!done) resolveDone(false); },
  });
  const ok = button({ label: confirmLabel, icon: 'shield-check', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), ok]);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

  async function submit() {
    clearFieldErrors(form);
    ok.disabled = true;
    try {
      await api.post('/api/auth/confirm', useCode ? { code: code.value } : { password: pass.value });
      done = true;
      pass.value = '';
      code.value = '';
      dlg.close('confirmed');
      resolveDone(true);
    } catch (err) {
      ok.disabled = false;
      const msg = err.message || 'That did not work.';
      setFieldErrors(form, useCode ? { code: msg } : { password: msg });
    }
  }
  return finished;
}
