/*
 * Sign In (auth.login, public/index.html): signs in, then opens the app. Already signed in goes straight
 * to the dashboard. The eye shows or hides the password; the button at the top right switches light and
 * dark, the same setting the app uses. The session lives in an HttpOnly cookie: nothing is kept here.
 * WP1 adds the 2FA step and Forgot Password.
 */
import { api } from '../core/api.js';
import { bindThemeButton } from '../core/theme.js';

const $ = (id) => document.getElementById(id);

const form = $('login-form');
const usernameInput = $('username');
const passwordInput = $('password');
const errorBox = $('login-error');
const errorText = $('login-error-text');
const submitBtn = $('login-submit');
const submitText = $('login-submit-text');

bindThemeButton($('theme-toggle'));

const year = $('year');
if (year) year.textContent = String(new Date().getFullYear());

function showError(msg) {
  errorText.textContent = msg;
  errorBox.classList.remove('hidden');
  errorBox.classList.add('flex');
}

function hideError() {
  errorBox.classList.add('hidden');
  errorBox.classList.remove('flex');
}

// a session already open goes straight in
api
  .get('/api/auth/status', { skipAuthRedirect: true })
  .then((res) => {
    if (res?.data?.signedIn) window.location.replace('/app.html#dashboard');
  })
  .catch(() => {});

// the eye on the password box
document.querySelectorAll('[data-password-toggle]').forEach((btn) => {
  const input = $(btn.dataset.passwordToggle);
  const label = btn.getAttribute('aria-label').replace(/^Show /, '');
  btn.addEventListener('click', () => {
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(reveal));
    btn.setAttribute('aria-label', `${reveal ? 'Hide' : 'Show'} ${label}`);
    btn.querySelector('use').setAttribute('href', `/assets/icons.svg#${reveal ? 'eye-off' : 'eye'}`);
  });
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideError();

  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  if (!username || !password) {
    showError('Enter your username and password.');
    (username ? passwordInput : usernameInput).focus();
    return;
  }

  submitBtn.disabled = true;
  submitText.textContent = 'Signing In';

  try {
    await api.post('/api/auth/login', { username, password }, { skipAuthRedirect: true });
    window.location.href = '/app.html#dashboard';
  } catch (err) {
    showError(err.message || 'Sign in failed. Check your username and password.');
    submitBtn.disabled = false;
    submitText.textContent = 'Sign In';
    passwordInput.select();
  }
});
