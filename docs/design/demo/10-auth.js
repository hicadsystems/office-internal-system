/*
 * The sign-in side (auth.login): sign in, the 2FA step (a code or a recovery code), first sign-in (choose a password,
 * then enrol: the QR picture, the secret as text, the ten recovery codes shown once with Copy and Download), and
 * Forgot Password (ask for a code; enter it with a new password; 2FA is still needed to sign in).
 */
const L_INPUT = 'w-full rounded-ctl border border-login-ink/15 bg-login-ink/5 px-3 py-2.5 text-sm text-login-ink transition placeholder:text-login-ink/70 focus:border-login-dot focus:bg-login-ink/10 focus:outline-none focus:ring-4 focus:ring-login-dot/30 phone:h-tap';
const L_LABEL = 'mb-1 block text-xs font-semibold text-login-ink/80';
const L_BTN = 'group inline-flex h-11 w-full items-center justify-center gap-2 rounded-ctl bg-gradient-to-r from-login-accent to-login-accent-deep px-4 text-sm font-semibold text-on-fill shadow-lg transition-all hover:-translate-y-0.5 hover:shadow-xl hover:brightness-110 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-login-dot/40 active:translate-y-0 phone:h-tap';
const L_LINK = 'rounded-ctl px-1 text-sm font-semibold text-login-link hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-login-dot/30';
const L_NOTE = 'rounded-card border border-login-ink/10 bg-login-ink/5 px-3.5 py-2.5 text-sm text-login-ink/80';
const RULES = [['len', 'At least 8 characters'], ['letter', 'A letter'], ['digit', 'A number'], ['differ', 'Not the one you were given']];
// invented, for the demo only: a recovery code is shown once and kept only as a hash
const RECOVERY = ['K7QM-2XPA', 'T9RD-4HWE', 'B3NV-8LZC', 'F6YJ-1QKS', 'M2GT-7PDX', 'W5HC-3RNB', 'D8LS-6VJQ', 'P4ZK-9TMF', 'H1XW-5CGR', 'R7BN-2YLD'];
const DEMO_SECRET = 'JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP';

let auth = { step: 'signin', who: null, recovery: false };

const lHead = (icon, title, lead) => `<div class="mb-6 text-center">
  <span class="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-login-dot to-login-accent text-on-fill shadow-lg">${ic(icon, 'icon h-6 w-6')}</span>
  <h1 class="text-3xl font-bold tracking-tight phone:font-semibold">${esc(title)}</h1>
  <p class="mt-2 text-sm text-login-ink/70">${esc(lead)}</p></div>`;
const lCard = (inner) => `<div class="rounded-dialog border border-login-ink/10 bg-login-glass shadow-pop backdrop-blur-md">${inner}</div>`;
const lField = (label, id, { type = 'text', placeholder = '', auto = 'off', extra = '' } = {}) => `<div><label for="${id}" class="${L_LABEL}">${esc(label)}</label><div class="relative"><input id="${id}" type="${type}" autocomplete="${auto}" placeholder="${esc(placeholder)}" class="${L_INPUT} ${type === 'password' ? 'pr-11' : ''}" ${extra} />${type === 'password' ? `<button type="button" data-act="eye" class="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center rounded-r-ctl text-login-ink/70 hover:text-login-ink phone:w-tap" aria-label="Show ${esc(label)}">${ic('eye')}</button>` : ''}</div></div>`;
const rulesList = () => `<ul class="grid grid-cols-2 gap-1.5 text-xs" aria-label="Password rules">${RULES.map(([k, t]) => `<li data-rule="${k}" class="flex items-center gap-1.5 text-login-ink/70"><span class="flex h-4 w-4 flex-none items-center justify-center rounded-full bg-login-ink/10">${ic('check', 'icon h-2.5 w-2.5')}</span>${esc(t)}</li>`).join('')}</ul>`;
const lError = (msg) => `<div class="flex items-start gap-2 rounded-card border border-error/40 bg-error-soft px-3.5 py-2.5 text-sm font-medium text-error" role="alert">${ic('circle-alert', 'icon mt-0.5 flex-none')}<span>${esc(msg)}</span></div>`;

/** A QR-like picture for the demo (not a real QR code): drawn in the ink colour on the card. */
function fakeQr() {
  const n = 25; let cells = '';
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const finder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    let on;
    if (finder(x, y)) { const fx = x < 7 ? x : x - (n - 7); const fy = y < 7 ? y : y - (n - 7); on = fx === 0 || fx === 6 || fy === 0 || fy === 6 || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4); } else on = rnd() > 0.52;
    if (on) cells += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" class="mx-auto h-44 w-44 rounded-card bg-paper p-1 text-foreground shadow-card" role="img" aria-label="QR code for your authenticator app (demo picture)"><g fill="currentColor">${cells}</g></svg>`;
}

function drawAuth() {
  const s = auth.step;
  let html = '';
  if (s === 'signin') {
    html = lHead('circle-user', 'Welcome Back', 'Sign in to the Office Internal System.') + lCard(`
      <form data-form="signin" class="space-y-4 p-6" novalidate>
        ${auth.error ? lError(auth.error) : ''}
        ${lField('Username', 'l-user', { placeholder: 'Your username', auto: 'username', extra: 'autocapitalize="none" spellcheck="false"' })}
        <div><div class="mb-1 flex items-center justify-between"><label for="l-pass" class="${L_LABEL} mb-0">Password</label><button type="button" data-act="auth" data-step="forgot" class="${L_LINK} text-xs">Forgot password?</button></div>
          <div class="relative"><input id="l-pass" type="password" autocomplete="current-password" placeholder="Your password" class="${L_INPUT} pr-11" /><button type="button" data-act="eye" class="absolute inset-y-0 right-0 inline-flex w-10 items-center justify-center text-login-ink/70 hover:text-login-ink phone:w-tap" aria-label="Show Password">${ic('eye')}</button></div></div>
        <button type="submit" class="${L_BTN}">${ic('log-in')}<span>Sign In</span>${ic('chevron-right', 'icon h-3.5 w-3.5 transition-transform group-hover:translate-x-1')}</button>
      </form>
      <div class="border-t border-login-ink/10 px-6 py-4">
        <p class="mb-2 text-2xs font-semibold uppercase tracking-wider text-login-ink/70">Demo Accounts</p>
        <div class="grid grid-cols-3 gap-2 phone:grid-cols-1">
          ${[['adaeze', 'Administrator'], ['ifeoma', 'Developer'], ['chidi', 'First sign-in']].map(([u, r]) => `<button type="button" data-act="demo-user" data-user="${u}" class="rounded-ctl border border-login-ink/15 bg-login-ink/5 px-3 py-2 text-left transition-colors hover:border-login-dot/60 hover:bg-login-ink/10"><span class="block text-sm font-semibold">${u}</span><span class="block text-xs text-login-ink/70">${r}</span></button>`).join('')}
        </div>
      </div>`);
  } else if (s === '2fa') {
    html = lHead('shield-check', 'Two-Step Check', auth.recovery ? 'Enter one of your recovery codes. Each works once.' : 'Enter the 6-digit code from your authenticator app.') + lCard(`
      <form data-form="2fa" class="space-y-4 p-6" novalidate>
        ${auth.error ? lError(auth.error) : ''}
        <p class="text-sm text-login-ink/80">Signing in as <b>${esc(auth.who.fullName)}</b> (${esc(auth.who.username)})</p>
        ${auth.recovery ? lField('Recovery Code', 'l-code', { placeholder: 'XXXX-XXXX', extra: 'autocapitalize="characters" maxlength="9"' }) : lField('Code', 'l-code', { placeholder: '6 digits', auto: 'one-time-code', extra: 'inputmode="numeric" maxlength="6"' })}
        <button type="submit" class="${L_BTN}">${ic('shield-check')}<span>Verify</span></button>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button type="button" data-act="auth-recovery" class="${L_LINK}">${auth.recovery ? 'Use my authenticator app' : 'Use a recovery code instead'}</button>
          <button type="button" data-act="auth" data-step="signin" class="${L_LINK}">${ic('arrow-left', 'icon mr-1 inline h-3.5 w-3.5')}Back</button>
        </div>
        <p class="${L_NOTE}">Lost your phone and your recovery codes? Ask an administrator to reset your 2FA; you enrol again at your next sign-in.</p>
      </form>`);
  } else if (s === 'first-password') {
    html = lHead('key-round', 'Choose Your Password', 'Step 1 of 2. The password you were given works once.') + lCard(`
      <form data-form="first-password" class="space-y-4 p-6" novalidate>
        ${lField('One-Time Password', 'f-current', { type: 'password', auto: 'current-password' })}
        ${lField('New Password', 'f-new', { type: 'password', auto: 'new-password', extra: 'data-rules' })}
        ${rulesList()}
        ${lField('Confirm New Password', 'f-confirm', { type: 'password', auto: 'new-password' })}
        <button type="submit" class="${L_BTN}">${ic('key-round')}<span>Set Password and Continue</span></button>
        <div class="text-center"><button type="button" data-act="auth" data-step="signin" class="${L_LINK}">Sign Out</button></div>
      </form>`);
  } else if (s === 'enrol') {
    html = lHead('smartphone', 'Set Up Two-Step Sign-In', 'Step 2 of 2. Every account uses an authenticator app.') + lCard(`
      <form data-form="enrol" class="space-y-4 p-6" novalidate>
        ${auth.error ? lError(auth.error) : ''}
        <ol class="list-decimal space-y-1 pl-5 text-sm text-login-ink/80"><li>Open an authenticator app (Google Authenticator, Microsoft Authenticator, Authy).</li><li>Scan this picture, or type the key below.</li><li>Enter the 6-digit code it shows.</li></ol>
        ${fakeQr()}
        <div><span class="${L_LABEL}">Or type this key</span><div class="flex items-center gap-2 rounded-ctl border border-login-ink/15 bg-login-ink/5 px-3 py-2"><code class="min-w-0 flex-1 break-all font-mono text-sm tracking-wider">${DEMO_SECRET}</code><button type="button" data-act="copy" data-what="The key" class="inline-flex h-8 flex-none items-center gap-1 rounded-ctl px-2 text-xs font-semibold text-login-link hover:bg-login-ink/10 phone:h-tap">${ic('copy', 'icon h-3.5 w-3.5')}Copy</button></div></div>
        ${lField('Code from the App', 'e-code', { placeholder: '6 digits', auto: 'one-time-code', extra: 'inputmode="numeric" maxlength="6"' })}
        <button type="submit" class="${L_BTN}">${ic('shield-check')}<span>Turn On Two-Step Sign-In</span></button>
      </form>`);
  } else if (s === 'codes') {
    html = lHead('list-checks', 'Save Your Recovery Codes', 'They are shown only now. Each works once, if you lose your phone.') + lCard(`
      <form data-form="codes" class="space-y-4 p-6" novalidate>
        <div class="grid grid-cols-2 gap-2 rounded-card border border-login-ink/10 bg-login-ink/5 p-3 font-mono text-sm tracking-wider">${RECOVERY.map((c, i) => `<span><span class="mr-2 text-login-ink/50">${pad(i + 1)}</span>${c}</span>`).join('')}</div>
        <div class="grid grid-cols-2 gap-2"><button type="button" data-act="copy" data-what="The codes" class="inline-flex h-10 items-center justify-center gap-1.5 rounded-ctl border border-login-ink/15 text-sm font-semibold hover:bg-login-ink/10 phone:h-tap">${ic('copy')}Copy</button><button type="button" data-act="download-codes" class="inline-flex h-10 items-center justify-center gap-1.5 rounded-ctl border border-login-ink/15 text-sm font-semibold hover:bg-login-ink/10 phone:h-tap">${ic('download')}Download</button></div>
        <p class="${L_NOTE}">Keep them somewhere safe and apart from your phone: a password manager or a printed copy. Anyone with a code and your password can sign in as you.</p>
        <label class="flex items-start gap-2 text-sm"><input type="checkbox" id="c-saved" class="mt-0.5 h-4 w-4 accent-login-accent" /><span>I have saved my recovery codes.</span></label>
        <button type="submit" class="${L_BTN}">${ic('arrow-right')}<span>Continue to the App</span></button>
      </form>`);
  } else if (s === 'forgot') {
    html = lHead('key-round', 'Forgot Password', 'Enter your username and we will e-mail you a one-time code.') + lCard(`
      <form data-form="forgot" class="space-y-4 p-6" novalidate>
        ${lField('Username', 'p-user', { placeholder: 'Your username', auto: 'username', extra: 'autocapitalize="none"' })}
        <button type="submit" class="${L_BTN}">${ic('mail')}<span>Send Code</span></button>
        <div class="text-center"><button type="button" data-act="auth" data-step="signin" class="${L_LINK}">${ic('arrow-left', 'icon mr-1 inline h-3.5 w-3.5')}Back to Sign In</button></div>
      </form>`);
  } else if (s === 'forgot-code') {
    html = lHead('key-round', 'Reset Your Password', 'Type the code from the e-mail and choose a new password.') + lCard(`
      <form data-form="forgot-code" class="space-y-4 p-6" novalidate>
        <p class="rounded-card border border-info/40 bg-info-soft px-3.5 py-2.5 text-sm font-medium text-info" role="status">If this username has an account with an e-mail address, a code has been sent to it. It works for 10 minutes, once.</p>
        ${lField('Code', 'r-code', { placeholder: '6 digits', auto: 'one-time-code', extra: 'inputmode="numeric" maxlength="6"' })}
        ${lField('New Password', 'r-new', { type: 'password', auto: 'new-password', extra: 'data-rules' })}
        ${rulesList()}
        ${lField('Confirm New Password', 'r-confirm', { type: 'password', auto: 'new-password' })}
        <p class="${L_NOTE}">${ic('shield-check', 'icon mr-1 inline')}This resets your password only. You still need your 2FA code to sign in; a lost phone is reset by an administrator.</p>
        <button type="submit" class="${L_BTN}">${ic('key-round')}<span>Reset Password</span></button>
        <div class="flex flex-wrap justify-center gap-x-4"><button type="button" data-act="auth" data-step="forgot" class="${L_LINK}">Send a new code</button><button type="button" data-act="auth" data-step="signin" class="${L_LINK}">Back to Sign In</button></div>
      </form>`);
  }
  $('#login-card').innerHTML = html;
  syncThemeButtons();
  const first = $('#login-card input');
  if (first) first.focus();
}

function showLogin(step = 'signin') { auth = { step, who: auth.who, recovery: false }; $('#login').classList.remove('hidden'); drawAuth(); }
function hideLogin() { $('#login').classList.add('hidden'); render(); }

function submitAuth(form) {
  const kind = form.dataset.form;
  auth.error = null;
  if (kind === 'signin') {
    const u = $('#l-user').value.trim().toLowerCase();
    const p = $('#l-pass').value;
    const who = USERS.find((x) => x.username === u);
    if (!u || !p) { auth.error = 'Enter your username and password.'; return drawAuth(); }
    if (!who || p === 'wrong') { auth.error = 'Invalid username or password.'; return drawAuth(); }
    if (!who.active) { auth.error = 'This account has been deactivated. Contact an administrator.'; return drawAuth(); }
    auth.who = who;
    auth.step = who.mustChange ? 'first-password' : '2fa';
    return drawAuth();
  }
  if (kind === '2fa') {
    if ($('#l-code').value.trim() === '000000') { auth.error = 'That code is not right. Codes change every 30 seconds.'; return drawAuth(); }
    state.role = auth.who.role === 'Administrator' ? 'Administrator' : 'Developer';
    renderDemoBar();
    return hideLogin();
  }
  if (kind === 'first-password') { auth.step = 'enrol'; return drawAuth(); }
  if (kind === 'enrol') { auth.step = 'codes'; return drawAuth(); }
  if (kind === 'codes') {
    if (!$('#c-saved').checked) { toast('Tick "I have saved my recovery codes" to continue.', 'warning'); return null; }
    state.role = 'Developer'; renderDemoBar(); hideLogin(); toast('Two-step sign-in is on. Welcome.');
    return null;
  }
  if (kind === 'forgot') { auth.step = 'forgot-code'; return drawAuth(); }
  if (kind === 'forgot-code') { auth.step = 'signin'; drawAuth(); toast('Password reset. Sign in with it and your 2FA code.'); }
  return null;
}

/** Ticks the password rules as the new password is typed. */
function syncRules(inputEl) {
  const v = inputEl.value;
  const ok = { len: v.length >= 8, letter: /[A-Za-z]/.test(v), digit: /\d/.test(v), differ: v.length > 0 };
  $$('[data-rule]', inputEl.closest('form')).forEach((li) => {
    const on = ok[li.dataset.rule];
    li.className = `flex items-center gap-1.5 ${on ? 'text-success' : 'text-login-ink/70'}`;
    li.firstElementChild.className = `flex h-4 w-4 flex-none items-center justify-center rounded-full ${on ? 'bg-success text-on-fill' : 'bg-login-ink/10'}`;
  });
}
