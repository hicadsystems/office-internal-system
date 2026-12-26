/*
 * Sign In (auth.login, public/index.html), drawn to the demo (docs/design/demo/10-auth.js), one step at a time:
 *
 *   signin       username and password (Forgot password? beside the password)
 *   2fa          "Two-Step Check": the 6-digit code from the authenticator app, or a recovery code (XXXX-XXXX)
 *   password     first sign-in, step 1: the one-time password, a new one with its rules ticking, the confirmation
 *   enrol        first sign-in, step 2: the QR picture, the key as text with Copy, the first code
 *   codes        the ten recovery codes, shown once, with Copy and Download, and "I have saved my recovery codes"
 *   forgot       Forgot Password: the username and Send Code
 *   forgot-code  the same message whatever the username, the code, the new password; 2FA is still needed to sign in
 *
 * The server decides the order: an account with 2FA on gets the code step (no session until the code is right); a
 * new account, or one whose 2FA an administrator reset, gets a session that opens only the setup steps, which this
 * page finishes before the app opens. A reload resumes the step the session (or the sign-in ticket) is at. The
 * session lives in HttpOnly cookies: nothing is kept here, and a code, a key or a password is never stored.
 */
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import '../core/pwa.js'; // the service worker and the update banner (X1)
import { bindThemeButton } from '../core/theme.js';
import { h, cx } from '../ui/html.js';
import { toast } from '../ui/toast.js';

const L_INPUT = 'w-full rounded-ctl border border-login-ink/15 bg-login-ink/5 px-3 py-2.5 text-sm text-login-ink transition placeholder:text-login-ink/70 focus:border-login-dot focus:bg-login-ink/10 focus:outline-none focus:ring-4 focus:ring-login-dot/30 phone:h-tap';
const L_LABEL = 'mb-1 block text-xs font-semibold text-login-ink/80';
const L_BTN = 'group inline-flex h-11 w-full items-center justify-center gap-2 rounded-ctl bg-gradient-to-r from-login-accent to-login-accent-deep px-4 text-sm font-semibold text-on-fill shadow-lg transition-all hover:-translate-y-0.5 hover:shadow-xl hover:brightness-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-login-dot/40 active:translate-y-0 disabled:pointer-events-none disabled:opacity-60 phone:h-tap';
const L_LINK = 'rounded-ctl px-1 text-sm font-semibold text-login-link hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-login-dot/30';
const L_NOTE = 'rounded-card border border-login-ink/10 bg-login-ink/5 px-3.5 py-2.5 text-sm text-login-ink/80';
const L_SMALL_BTN = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-ctl border border-login-ink/15 text-sm font-semibold hover:bg-login-ink/10 phone:h-tap';
const RULES = [['len', 'At least 8 characters'], ['letter', 'A letter'], ['digit', 'A number'], ['differ', 'Not the one you were given']];

const $ = (id) => document.getElementById(id);
const headEl = $('auth-head');
const cardEl = $('auth-card');
const pad = (n) => String(n).padStart(2, '0');

const state = {
  step: 'signin',
  who: null, // { username, fullName } on the 2FA step
  recovery: false, // the 2FA step takes a recovery code instead
  error: null,
  enrolAfter: false, // the password step is step 1 of 2
  forgotUser: '',
  codes: null, // the recovery codes, between enrolment and Continue (never stored)
  recoveryLeft: null, // after signing in with a recovery code
  username: '', // the signed-in account during the setup steps
};

bindThemeButton($('theme-toggle'));
const year = $('year');
if (year) year.textContent = String(new Date().getFullYear());

// ---- the pieces of a step ----

function lHead(iconName, title, lead) {
  headEl.replaceChildren(
    h('span', { className: 'mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-login-dot to-login-accent text-on-fill shadow-lg' }, icon(iconName, 'icon h-6 w-6')),
    h('h1', { id: 'auth-title', className: 'text-3xl font-bold tracking-tight phone:font-semibold', text: title }),
    h('p', { id: 'auth-lead', className: 'mt-2 text-sm text-login-ink/70', text: lead })
  );
}

function lError(msg) {
  return h('div', { id: 'login-error', className: 'flex items-start gap-2 rounded-card border border-error/40 bg-error-soft px-3.5 py-2.5 text-sm font-medium text-error', role: 'alert' }, [
    icon('circle-alert', 'icon mt-0.5 flex-none'),
    h('span', { id: 'login-error-text', text: msg }),
  ]);
}

function eyeButton(input, label) {
  const btn = h('button', {
    type: 'button',
    className: 'absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-r-ctl text-login-ink/70 hover:text-login-ink focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-login-dot/30 phone:w-tap',
    'aria-label': `Show ${label}`,
    'aria-pressed': 'false',
  }, icon('eye'));
  btn.addEventListener('click', () => {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(reveal));
    btn.setAttribute('aria-label', `${reveal ? 'Hide' : 'Show'} ${label}`);
    btn.replaceChildren(icon(reveal ? 'eye-off' : 'eye'));
  });
  return btn;
}

/** A labelled field; a password gets the eye. `labelAside` sits at the label's right (Forgot password?). */
function lField(label, id, { type = 'text', placeholder = '', auto = 'off', attrs = {}, labelAside = null } = {}) {
  const input = h('input', { id, name: id, type, autocomplete: auto, placeholder, className: cx(L_INPUT, type === 'password' && 'pr-11'), ...attrs });
  const labelEl = h('label', { for: id, className: cx(L_LABEL, labelAside && 'mb-0'), text: label });
  return h('div', {}, [
    labelAside ? h('div', { className: 'mb-1 flex items-center justify-between' }, [labelEl, labelAside]) : labelEl,
    h('div', { className: 'relative' }, [input, type === 'password' ? eyeButton(input, label) : null]),
  ]);
}

function submitBtn(iconName, label, { id = 'login-submit', arrow = false } = {}) {
  return h('button', { id, type: 'submit', className: L_BTN }, [
    icon(iconName),
    h('span', { text: label }),
    arrow ? icon('chevron-right', 'icon h-3.5 w-3.5 transition-transform group-hover:translate-x-1') : null,
  ]);
}

function link(label, onClick, { iconName = null, id } = {}) {
  return h('button', { type: 'button', id, className: L_LINK, onClick }, [iconName ? icon(iconName, 'icon mr-1 inline h-3.5 w-3.5') : null, label]);
}

function rulesList() {
  return h('ul', { className: 'grid grid-cols-2 gap-1.5 text-xs', 'aria-label': 'Password rules' }, RULES.map(([k, t]) => h('li', {
    dataset: { rule: k },
    className: 'flex items-center gap-1.5 text-login-ink/70',
  }, [h('span', { className: 'flex h-4 w-4 flex-none items-center justify-center rounded-full bg-login-ink/10' }, icon('check', 'icon h-2.5 w-2.5')), t])));
}

/** Ticks the password rules as the new password is typed (`given`: the one it must differ from). */
function wireRules(form, newId, given = () => '') {
  const input = form.querySelector(`#${newId}`);
  input.addEventListener('input', () => {
    const v = input.value;
    const ok = { len: v.length >= 8, letter: /[A-Za-z]/.test(v), digit: /\d/.test(v), differ: v.length > 0 && v !== given() };
    form.querySelectorAll('[data-rule]').forEach((li) => {
      const on = ok[li.dataset.rule];
      li.className = cx('flex items-center gap-1.5', on ? 'text-success' : 'text-login-ink/70');
      li.firstElementChild.className = cx('flex h-4 w-4 flex-none items-center justify-center rounded-full', on ? 'bg-success text-on-fill' : 'bg-login-ink/10');
    });
  });
}

function form(step, children, onSubmit) {
  const f = h('form', { id: 'login-form', className: 'space-y-4 p-6', novalidate: true, dataset: { step } }, children);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    try {
      await onSubmit(f);
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  });
  return f;
}

function show(children) {
  cardEl.replaceChildren(...children.filter(Boolean));
  const first = cardEl.querySelector('input:not([type="checkbox"])');
  if (first) first.focus();
}

const val = (id) => ($(id) ? $(id).value : '');

function go(step, extra = {}) {
  Object.assign(state, { step, error: null, recoveryLeft: null }, extra);
  draw();
}

/** The message for a refused sign-in; a locked account says when it opens again, on the person's own clock. */
function messageOf(err) {
  if (err && err.code === 'ACCOUNT_LOCKED' && err.fields && err.fields.retryAfterSeconds) {
    const at = new Date(Date.now() + Number(err.fields.retryAfterSeconds) * 1000);
    const sameDay = at.toDateString() === new Date().toDateString();
    const when = `${pad(at.getHours())}:${pad(at.getMinutes())}${sameDay ? '' : ` on ${pad(at.getDate())}/${pad(at.getMonth() + 1)}/${at.getFullYear()}`}`;
    return `Too many failed attempts. This account is locked until ${when}. Try again then, or ask an administrator to unlock it.`;
  }
  return (err && err.message) || 'That did not work. Try again.';
}

const enterApp = () => window.location.replace('/app.html#dashboard');

async function signOutHere() {
  try { await api.post('/api/auth/logout', undefined, { skipAuthRedirect: true }); } catch (_) { /* ends on this side anyway */ }
  go('signin', { who: null, codes: null });
}

/** The next step after a sign-in or a setup step, as the server says. */
async function after(setupStep) {
  if (!setupStep) return enterApp();
  let enrolAfter = true;
  try {
    const me = (await api.get('/api/auth/me', { skipAuthRedirect: true })).data;
    enrolAfter = !(me && me.user && me.user.twoFactorEnabled);
    state.username = (me && me.user && me.user.username) || state.username;
  } catch (_) { /* step 1 of 2 */ }
  if (setupStep === 'password') return go('password', { enrolAfter });
  return go('enrol');
}

// ---- the steps ----

function drawSignin() {
  lHead('circle-user', 'Welcome Back', 'Sign in to the Office Internal System.');
  const forgot = link('Forgot password?', () => go('forgot', { forgotUser: val('username').trim() }), { id: 'forgot-link' });
  forgot.classList.add('text-xs');
  show([form('signin', [
    state.error ? lError(state.error) : null,
    lField('Username', 'username', { placeholder: 'Your username', auto: 'username', attrs: { autocapitalize: 'none', spellcheck: 'false' } }),
    lField('Password', 'password', { type: 'password', placeholder: 'Your password', auto: 'current-password', labelAside: forgot }),
    submitBtn('log-in', 'Sign In', { arrow: true }),
  ], async () => {
    const username = val('username').trim();
    const password = val('password');
    if (!username || !password) {
      state.error = 'Enter your username and password.';
      drawSignin();
      $(username ? 'password' : 'username').focus();
      return;
    }
    try {
      const res = (await api.post('/api/auth/login', { username, password }, { skipAuthRedirect: true })).data;
      if (res.step === '2fa') go('2fa', { who: res.who, recovery: false });
      else await after(res.step);
    } catch (err) {
      state.error = messageOf(err);
      drawSignin();
      $('username').value = username;
      $('password').focus();
    }
  })]);
}

function draw2fa() {
  const who = state.who || { username: '', fullName: '' };
  lHead('shield-check', 'Two-Step Check', state.recovery ? 'Enter one of your recovery codes. Each works once.' : 'Enter the 6-digit code from your authenticator app.');
  if (state.recoveryLeft !== null) {
    // signed in with a recovery code: say how many are left before the app opens
    const left = state.recoveryLeft;
    show([h('div', { className: 'space-y-4 p-6' }, [
      h('p', { className: 'rounded-card border border-warning/40 bg-warning-soft px-3.5 py-2.5 text-sm font-medium text-warning', role: 'status', dataset: { recoveryLeft: String(left) } },
        `You signed in with a recovery code. It cannot be used again. You have ${left} ${left === 1 ? 'code' : 'codes'} left.`),
      h('p', { className: L_NOTE, text: left <= 3
        ? 'You are running low. If you have lost your phone, ask an administrator to reset your 2FA; you then enrol again and get ten new codes.'
        : 'If you have lost your phone, ask an administrator to reset your 2FA; you then enrol again and get ten new codes.' }),
      h('button', { type: 'button', id: 'login-submit', className: L_BTN, onClick: () => after(state.pendingStep) }, [icon('arrow-right'), h('span', { text: 'Continue to the App' })]),
    ])]);
    return;
  }
  show([form('2fa', [
    state.error ? lError(state.error) : null,
    h('p', { className: 'text-sm text-login-ink/80' }, ['Signing in as ', h('b', { text: who.fullName }), ` (${who.username})`]),
    state.recovery
      ? lField('Recovery Code', 'l-code', { placeholder: 'XXXX-XXXX', attrs: { autocapitalize: 'characters', maxlength: '9', spellcheck: 'false' } })
      : lField('Code', 'l-code', { placeholder: '6 digits', auto: 'one-time-code', attrs: { inputmode: 'numeric', maxlength: '6' } }),
    submitBtn('shield-check', 'Verify'),
    h('div', { className: 'flex flex-wrap items-center justify-between gap-2' }, [
      link(state.recovery ? 'Use my authenticator app' : 'Use a recovery code instead', () => go('2fa', { recovery: !state.recovery }), { id: 'recovery-toggle' }),
      link('Back', () => go('signin'), { iconName: 'arrow-left' }),
    ]),
    h('p', { className: L_NOTE, text: 'Lost your phone and your recovery codes? Ask an administrator to reset your 2FA; you enrol again at your next sign-in.' }),
  ], async () => {
    const typed = val('l-code').trim();
    if (!typed) {
      state.error = state.recovery ? 'Enter one of your recovery codes.' : 'Enter the 6-digit code from your authenticator app.';
      draw2fa();
      return;
    }
    try {
      const res = (await api.post('/api/auth/login/verify', state.recovery ? { recoveryCode: typed } : { code: typed }, { skipAuthRedirect: true })).data;
      if (res.recoveryCodesLeft !== null && res.recoveryCodesLeft !== undefined) {
        go('2fa', { recoveryLeft: res.recoveryCodesLeft, pendingStep: res.step });
        return;
      }
      await after(res.step);
    } catch (err) {
      if (err.code === 'SIGN_IN_EXPIRED' || err.code === 'ACCOUNT_LOCKED') {
        go('signin', { who: null });
        state.error = messageOf(err);
        drawSignin();
        return;
      }
      state.error = messageOf(err);
      draw2fa();
    }
  })]);
}

function drawPassword() {
  lHead('key-round', 'Choose Your Password', state.enrolAfter ? 'Step 1 of 2. The password you were given works once.' : 'The password you were given works once. Choose your own to continue.');
  const f = form('password', [
    state.error ? lError(state.error) : null,
    lField('One-Time Password', 'f-current', { type: 'password', auto: 'current-password' }),
    lField('New Password', 'f-new', { type: 'password', auto: 'new-password' }),
    rulesList(),
    lField('Confirm New Password', 'f-confirm', { type: 'password', auto: 'new-password' }),
    submitBtn('key-round', state.enrolAfter ? 'Set Password and Continue' : 'Set Password'),
    h('div', { className: 'text-center' }, link('Sign Out', signOutHere, { id: 'setup-sign-out' })),
  ], async () => {
    try {
      const res = (await api.post('/api/auth/change-password', {
        currentPassword: val('f-current'),
        newPassword: val('f-new'),
        confirmPassword: val('f-confirm'),
      }, { skipAuthRedirect: true })).data;
      await after(res.setupStep);
    } catch (err) {
      if (err.status === 401) { go('signin'); return; }
      const fields = err.fields || {};
      state.error = fields.currentPassword || fields.newPassword || fields.confirmPassword || messageOf(err);
      drawPassword();
    }
  });
  show([f]);
  wireRules(f, 'f-new', () => val('f-current'));
}

async function drawEnrol() {
  lHead('smartphone', 'Set Up Two-Step Sign-In', 'Step 2 of 2. Every account uses an authenticator app.');
  let setup;
  try {
    setup = (await api.post('/api/auth/enrol/start', undefined, { skipAuthRedirect: true })).data;
  } catch (err) {
    if (err.status === 401) { go('signin'); return; }
    if (err.code === 'ALREADY_ENROLLED') { enterApp(); return; }
    if (err.code === 'PASSWORD_CHANGE_REQUIRED') { go('password', { enrolAfter: true }); return; }
    show([h('div', { className: 'space-y-4 p-6' }, [lError(messageOf(err)), h('button', { type: 'button', className: L_BTN, onClick: () => drawEnrol() }, [icon('refresh-cw'), h('span', { text: 'Try Again' })])])]);
    return;
  }
  const keyText = setup.key;
  const copy = h('button', { type: 'button', className: 'inline-flex h-8 flex-none items-center gap-1 rounded-ctl px-2 text-xs font-semibold text-login-link hover:bg-login-ink/10 phone:h-tap' }, [icon('copy', 'icon h-3.5 w-3.5'), 'Copy']);
  copy.addEventListener('click', () => copyText(keyText.replace(/\s+/g, ''), 'The key'));
  show([form('enrol', [
    state.error ? lError(state.error) : null,
    h('ol', { className: 'list-decimal space-y-1 pl-5 text-sm text-login-ink/80' }, [
      h('li', { text: 'Open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy).' }),
      h('li', { text: 'Scan this picture, or type the key below.' }),
      h('li', { text: 'Enter the 6-digit code it shows.' }),
    ]),
    h('img', { src: setup.qr, alt: 'QR code for your authenticator app', className: 'mx-auto h-44 w-44 rounded-card shadow-card', id: 'enrol-qr' }),
    h('div', {}, [
      h('span', { className: L_LABEL, text: 'Or type this key' }),
      h('div', { className: 'flex items-center gap-2 rounded-ctl border border-login-ink/15 bg-login-ink/5 px-3 py-2' }, [
        h('code', { id: 'enrol-key', className: 'min-w-0 flex-1 font-mono text-sm tracking-wider', text: keyText }),
        copy,
      ]),
    ]),
    lField('Code from the App', 'e-code', { placeholder: '6 digits', auto: 'one-time-code', attrs: { inputmode: 'numeric', maxlength: '6' } }),
    submitBtn('shield-check', 'Turn On Two-Step Sign-In'),
    h('div', { className: 'text-center' }, link('Sign Out', signOutHere, { id: 'setup-sign-out' })),
  ], async () => {
    try {
      const res = (await api.post('/api/auth/enrol', { code: val('e-code').trim() }, { skipAuthRedirect: true })).data;
      go('codes', { codes: res.recoveryCodes });
    } catch (err) {
      if (err.status === 401) { go('signin'); return; }
      state.error = messageOf(err);
      drawEnrol();
    }
  })]);
}

function drawCodes() {
  const codes = state.codes || [];
  lHead('list-checks', 'Save Your Recovery Codes', 'They are shown only now. Each works once, if you lose your phone.');
  const asText = () => [
    'Office Internal System: recovery codes',
    state.username ? `Account: ${state.username}` : null,
    'Each code works once. Keep them apart from your phone.',
    '',
    ...codes.map((c, i) => `${pad(i + 1)}  ${c}`),
    '',
  ].filter((line) => line !== null).join('\n');
  const copy = h('button', { type: 'button', className: L_SMALL_BTN, onClick: () => copyText(codes.join('\n'), 'The codes') }, [icon('copy'), 'Copy']);
  const download = h('button', { type: 'button', className: L_SMALL_BTN }, [icon('download'), 'Download']);
  download.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([asText()], { type: 'text/plain' }));
    const a = h('a', { href: url, download: 'ois-recovery-codes.txt' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
  show([form('codes', [
    h('div', { id: 'recovery-codes', className: 'grid grid-cols-2 gap-2 rounded-card border border-login-ink/10 bg-login-ink/5 p-3 font-mono text-sm tracking-wider' },
      codes.map((c, i) => h('span', {}, [h('span', { className: 'mr-2 text-login-ink/50', text: pad(i + 1) }), h('span', { dataset: { recoveryCode: '' }, text: c })]))),
    h('div', { className: 'grid grid-cols-2 gap-2' }, [copy, download]),
    h('p', { className: L_NOTE, text: 'Keep them somewhere safe and apart from your phone: a password manager or a printed copy. Anyone with a code and your password can sign in as you.' }),
    h('label', { className: 'flex items-start gap-2 text-sm' }, [
      h('input', { type: 'checkbox', id: 'c-saved', className: 'mt-0.5 h-4 w-4 accent-login-accent' }),
      h('span', { text: 'I have saved my recovery codes.' }),
    ]),
    submitBtn('arrow-right', 'Continue to the App'),
  ], async () => {
    if (!$('c-saved').checked) {
      toast('Tick "I have saved my recovery codes" to continue.', 'warning');
      return;
    }
    state.codes = null;
    enterApp();
  })]);
}

function drawForgot() {
  lHead('key-round', 'Forgot Password', 'Enter your username and we will e-mail you a one-time code.');
  show([form('forgot', [
    state.error ? lError(state.error) : null,
    lField('Username', 'p-user', { placeholder: 'Your username', auto: 'username', attrs: { autocapitalize: 'none', spellcheck: 'false' } }),
    submitBtn('mail', 'Send Code'),
    h('div', { className: 'text-center' }, link('Back to Sign In', () => go('signin'), { iconName: 'arrow-left' })),
  ], async () => {
    const username = val('p-user').trim();
    if (!username) {
      state.error = 'Enter your username.';
      drawForgot();
      return;
    }
    try {
      const res = (await api.post('/api/auth/forgot-password', { username }, { skipAuthRedirect: true })).data;
      go('forgot-code', { forgotUser: username, forgotMessage: res.message });
    } catch (err) {
      state.error = messageOf(err);
      drawForgot();
    }
  })]);
  if (state.forgotUser) $('p-user').value = state.forgotUser;
}

function drawForgotCode() {
  lHead('key-round', 'Reset Your Password', 'Type the code from the e-mail and choose a new password.');
  const f = form('forgot-code', [
    h('p', { className: 'rounded-card border border-info/40 bg-info-soft px-3.5 py-2.5 text-sm font-medium text-info', role: 'status', id: 'forgot-message', text: state.forgotMessage || 'If this username has an account with an e-mail address, a code has been sent to it. It works for 10 minutes, once.' }),
    state.error ? lError(state.error) : null,
    lField('Code', 'r-code', { placeholder: '6 digits', auto: 'one-time-code', attrs: { inputmode: 'numeric', maxlength: '6' } }),
    lField('New Password', 'r-new', { type: 'password', auto: 'new-password' }),
    rulesList(),
    lField('Confirm New Password', 'r-confirm', { type: 'password', auto: 'new-password' }),
    h('p', { className: L_NOTE }, [icon('shield-check', 'icon mr-1 inline'), 'This resets your password only. You still need your 2FA code to sign in; a lost phone is reset by an administrator.']),
    submitBtn('key-round', 'Reset Password'),
    h('div', { className: 'flex flex-wrap justify-center gap-x-4' }, [
      link('Send a new code', () => go('forgot')),
      link('Back to Sign In', () => go('signin')),
    ]),
  ], async () => {
    try {
      await api.post('/api/auth/reset-password', {
        username: state.forgotUser,
        code: val('r-code').trim(),
        newPassword: val('r-new'),
        confirmPassword: val('r-confirm'),
      }, { skipAuthRedirect: true });
      go('signin');
      $('username').value = state.forgotUser;
      toast('Password reset. Sign in with it and your 2FA code.');
    } catch (err) {
      const fields = err.fields || {};
      state.error = fields.code || fields.newPassword || fields.confirmPassword || messageOf(err);
      drawForgotCode();
    }
  });
  show([f]);
  wireRules(f, 'r-new');
}

async function copyText(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied.`);
  } catch (_) {
    toast('Select the text and copy it.', 'info');
  }
}

function draw() {
  const steps = { signin: drawSignin, '2fa': draw2fa, password: drawPassword, enrol: drawEnrol, codes: drawCodes, forgot: drawForgot, 'forgot-code': drawForgotCode };
  (steps[state.step] || drawSignin)();
}

// ---- where to start: an open session (with or without setup left), a sign-in ticket, or the form ----

/** The form at once, with what was typed (and the cursor) before this script ran. */
function takeOver() {
  const typed = ['username', 'password'].map((id) => [id, val(id)]);
  const at = document.activeElement && document.activeElement.id;
  drawSignin();
  typed.forEach(([id, value]) => { $(id).value = value; });
  if (at === 'password') $('password').focus();
}

// the checks below never take the form from someone who has begun to sign in
const untouched = () => state.step === 'signin' && !state.error && !val('username') && !val('password');

async function start() {
  takeOver();
  try {
    const status = (await api.get('/api/auth/status', { skipAuthRedirect: true })).data;
    if (status && status.signedIn) {
      if (!status.setupStep) { enterApp(); return; }
      await after(status.setupStep);
      return;
    }
    const ticket = (await api.get('/api/auth/login/ticket', { skipAuthRedirect: true })).data;
    if (ticket && ticket.who && untouched()) go('2fa', { who: ticket.who });
  } catch (_) {
    // the server cannot be reached: the form stays, and signing in says why
  }
}

start();
