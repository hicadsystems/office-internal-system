/*
 * Wiring: one click handler for every data-act, the keys (Ctrl K, Ctrl H, Esc), the demo bar, the lock, the sign-in
 * forms, the Phone Preview and the first page.
 */
const framed = new URLSearchParams(location.search).has('frame');
const idOf = (el) => el.dataset.id;

const ACTIONS = {
  close: () => closeDialog(),
  'demo-save': (el) => demoSave(el.dataset.msg),
  noop: () => {},
  retry: () => { state.data = 'normal'; renderDemoBar(); $('#offline-banner').classList.add('hidden'); $('#offline-banner').classList.remove('flex'); if (currentPath() === 'offline') location.hash = '#dashboard'; else render(); toast('Connected again.'); },
  'confirm-yes': () => closeConfirm(true),
  'confirm-no': () => closeConfirm(false),
  palette: () => openPalette(),
  'close-palette': () => closePalette(),
  'toggle-rail': () => toggleRail(),
  'rail-close': () => setRailOpen(false),
  more: () => openMore(),
  account: (el) => openAccount(el),
  theme: () => { dismissAccountMenu(); toggleTheme(); },
  'change-password': () => { closeAccountMenu(); openChangePassword(); },
  lock: () => { dismissAccountMenu(); showLock(); },
  'go-guide': () => { dismissAccountMenu(); location.hash = '#guide'; },
  install: () => { dismissAccountMenu(); toast('The browser offers to install the app (X1). (Demo)', 'info'); },
  'sign-out': () => { dismissAccountMenu(); state.fromGuide = false; showLogin('signin'); },
  'guide-close': () => { state.guide = false; render(); },
  reload: () => { $('#update-banner').classList.add('hidden'); toast('Reloaded on the new version. (Demo)'); },
  'dismiss-update': () => $('#update-banner').classList.add('hidden'),
  print: (el) => openPrintPreview(el.dataset.what),
  export: (el) => toast(`${el.dataset.what}.xlsx downloaded: the list as filtered. (Demo)`),
  'filter-sheet': () => openFilterSheet(window.currentFilters || []),
  copy: (el) => toast(`${el.dataset.what || 'It'} copied to the clipboard.`),
  'download-codes': () => toast('ois-recovery-codes.txt downloaded.'),
  // projects
  'new-project': () => openNewProject(),
  'open-project': (el) => { location.hash = `#projects/${idOf(el)}`; },
  'edit-project': (el) => openDialog({ title: 'Edit Project', size: 'lg', body: projectForm(projectById(Number(idOf(el)))), foot: saveFoot('Save') }),
  'reopen-project': (el) => { const p = projectById(Number(idOf(el))); confirmDialog({ title: 'Reopen Project', text: `Reopen ${p.name}? It leaves Works Done and its completion date (${fmt(p.completed)}) is cleared. The activity log keeps the first completion date.`, yes: 'Reopen', icon: 'rotate-ccw', onYes: () => toast(`${p.name} reopened: In Progress. (Demo)`) }); },
  'add-member': () => openDialog({ title: 'Add Member', size: 'sm', body: `<form class="grid gap-4">${field('Person *', select('user', USERS.filter((u) => u.active).map((u) => ({ value: u.id, label: `${u.fullName} (${u.username})` }))))}${field('Project Role *', select('role', ['Member', 'Lead'], 'Member', null), { hint: 'A project has one lead; making someone lead makes the current lead a member.' })}</form>`, foot: saveFoot('Add Member', { icon: 'user-plus', act: 'member-add' }) }),
  'remove-member': (el) => confirmDialog({ title: 'Remove Member', text: `Remove ${el.dataset.name} from this project? They keep their account; they lose its secrets and any production grant on it.`, yes: 'Remove', icon: 'user-minus', danger: true, onYes: () => toast(`${el.dataset.name} removed. (Demo)`) }),
  'edit-repo': () => openDialog({ title: 'Repo', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1">${field('URL *', input('url', '', { placeholder: 'https://github.com/...' }), { span: 'col-span-2 phone:col-span-1' })}${field('Label *', input('label', ''))}${field('Provider *', select('provider', ['GitHub', 'GitLab', 'Bitbucket', 'Other']))}${field('Default Branch', input('branch', 'main'))}<div class="flex items-end pb-2">${toggle('primary', false, 'Primary repo')}</div></form>`, foot: saveFoot('Save') }),
  'edit-stack': () => openDialog({ title: 'Edit Stack', body: ['frontend', 'backend', 'database', 'hosting'].map((g) => `<p class="mb-2 mt-3 text-2xs font-semibold uppercase tracking-widest text-muted-foreground first:mt-0">${CATEGORY_LABEL[g]}</p><div class="flex flex-wrap gap-2">${ref('tech-stack', 'NODE') && STATIC.find((t) => t.slug === 'tech-stack').rows.filter((r) => r.category === g).map((r) => `<button type="button" data-act="chip" aria-pressed="false" class="inline-flex h-8 items-center gap-1 rounded-full bg-background px-3 text-sm ring-1 ring-input hover:bg-subtle phone:h-tap">${esc(r.name)}</button>`).join('')}</div>`).join(''), foot: saveFoot('Save') }),
  chip: (el) => { const on = el.getAttribute('aria-pressed') !== 'true'; el.setAttribute('aria-pressed', String(on)); el.classList.toggle('bg-brand', on); el.classList.toggle('text-brand-foreground', on); el.classList.toggle('ring-brand', on); el.classList.toggle('bg-background', !on); },
  'add-env': () => openDialog({ title: 'Add Environment', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1">${field('Type *', select('type', STATIC.find((t) => t.slug === 'environment-types').rows.map((r) => ({ value: r.code, label: r.name }))))}${field('Server *', select('server', SERVERS.map((s) => ({ value: s.id, label: s.name }))))}${field('URL *', input('url', '', { placeholder: 'https://' }), { span: 'col-span-2 phone:col-span-1' })}${field('Lifecycle *', select('lifecycle', ['Active', 'Decommissioned'], 'Active', null))}${field('Notes', input('notes', ''), { optional: true })}</form>`, foot: saveFoot('Add Environment', { icon: 'plus', act: 'env-add' }) }),
  'log-deploy': (el) => openLogDeployment(el.dataset.env),
  'add-link': () => openDialog({ title: 'Add Link', body: `<form class="grid gap-4">${field('This Project *', select('type', [{ value: 'replaces', label: 'Replaces' }, { value: 'extends', label: 'Extends' }, { value: 'migrated', label: 'Was migrated from' }], 'extends', null))}${field('Project *', select('to', PROJECTS.map((p) => ({ value: p.id, label: p.name }))))}${field('Notes', input('notes', ''), { optional: true })}</form>`, foot: saveFoot('Add Link', { icon: 'link' }) }),
  'remove-link': () => confirmDialog({ title: 'Remove Link', text: 'Remove this link between the two projects? Neither project changes.', yes: 'Remove', icon: 'unlink', danger: true, onYes: () => toast('Link removed. (Demo)') }),
  // clients
  'open-client': (el) => openClient(idOf(el)),
  'edit-client': (el) => openClientForm(el.dataset.id),
  'add-contact': () => openDialog({ title: 'Add Contact', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1">${field('Name *', input('name', ''))}${field('Role', input('role', ''), { optional: true })}${field('E-mail', input('email', '', { type: 'email' }), { optional: true })}${field('Phone', input('phone', '', { type: 'tel' }), { optional: true })}</form>`, foot: saveFoot('Add Contact', { icon: 'user-plus' }) }),
  'delete-client': (el) => confirmDialog({ title: 'Delete Client', text: `${el.dataset.name} has projects, so it cannot be deleted. A client with no projects can be.`, yes: 'OK', icon: 'circle-alert', onYes: () => {} }),
  // hosting
  'go-server': (el) => { location.hash = `#servers/${idOf(el)}`; },
  'edit-server': (el) => openServerForm(el.dataset.id),
  'open-domain': (el) => openDomain(idOf(el)),
  'edit-domain': (el) => openDomainForm(el.dataset.name),
  // admin
  'open-user': (el) => openUser(idOf(el)),
  'user-form': (el) => openUserForm(el.dataset.id),
  'user-added': () => { closeDialog(); showOneTimePassword('Account Added', 'newperson'); },
  'user-deactivate': (el) => { const u = userById(Number(idOf(el))); confirmDialog({ title: 'Deactivate Account', text: `Deactivate ${u.fullName} (${u.username})? Their sessions end now and they cannot sign in until reactivated. Nothing is deleted. Then check the offboarding report (the vault) for passwords to change.`, yes: 'Deactivate', icon: 'lock-keyhole', danger: true, onYes: () => { closeDialog(); toast(`${u.username} deactivated. (Demo)`); } }); },
  'user-reactivate': (el) => { const u = userById(Number(idOf(el))); confirmDialog({ title: 'Reactivate Account', text: `Reactivate ${u.fullName}? They can sign in again with their current password and 2FA.`, yes: 'Reactivate', icon: 'lock-keyhole-open', onYes: () => { closeDialog(); toast(`${u.username} reactivated. (Demo)`); } }); },
  'user-reset-2fa': (el) => { const u = userById(Number(idOf(el))); confirmDialog({ title: 'Reset 2FA', text: `Reset two-step sign-in for ${u.fullName}? Their sessions end now, their recovery codes stop working, and they enrol again at their next sign-in. Do this only when you are sure who is asking.`, yes: 'Reset 2FA', icon: 'shield-alert', danger: true, onYes: () => { closeDialog(); toast(`2FA reset for ${u.username}: recorded in the Audit Trail. (Demo)`); } }); },
  'user-reset-password': (el) => { const u = userById(Number(idOf(el))); confirmDialog({ title: 'Reset Password', text: `Reset the password of ${u.fullName}? A one-time password is made, their sessions end now, and they choose a new password at next sign-in. Their 2FA stays.`, yes: 'Reset Password', icon: 'key-round', danger: true, onYes: () => { closeDialog(); showOneTimePassword('Password Reset', u.username); } }); },
  'role-form': (el) => openRoleForm(el.dataset.id),
  'role-delete': (el) => confirmDialog({ title: 'Delete Role', text: Number(el.dataset.users) ? `${el.dataset.name} still has ${el.dataset.users} users. Move them to another role first.` : `Delete the role ${el.dataset.name}?`, yes: 'Delete', icon: 'trash-2', danger: true, onYes: () => toast('Role deleted. (Demo)') }),
  'open-audit': (el) => openAudit(idOf(el)),
  'table-row': (el) => openTableRow(el.dataset.slug || currentPath().split('/')[1], el.dataset.id),
  'table-delete': (el) => confirmDialog({ title: 'Delete Value', text: `Delete ${el.dataset.name}? A value in use cannot be deleted (it is made inactive instead, and records that hold it still show it).`, yes: 'Delete', icon: 'trash-2', danger: true, onYes: () => { closeDialog(); toast(`${el.dataset.name} is used by 3 projects: made inactive instead. (Demo)`, 'warning'); } }),
  swatch: (el) => { $$('[data-act="swatch"]', el.parentElement).forEach((b) => { const on = b === el; b.setAttribute('aria-checked', String(on)); b.classList.toggle('ring-ring', on); b.classList.toggle('ring-transparent', !on); }); },
  'settings-edit': (el) => openSettings(el.dataset.group),
  'settings-save': () => { closeDialog(); confirmDialog({ title: 'Save Settings', text: 'Change "Wrong passwords before the account locks" from 5 to 6? It applies at once, everywhere.', yes: 'Save', icon: 'check', onYes: () => toast('Settings saved. (Demo)') }); },
  // the sign-in side
  auth: (el) => { auth.step = el.dataset.step; auth.error = null; auth.recovery = false; drawAuth(); },
  'auth-recovery': () => { auth.recovery = !auth.recovery; drawAuth(); },
  'demo-user': (el) => { $('#l-user').value = el.dataset.user; $('#l-pass').value = 'Demo-pass-1'; submitAuth($('[data-form="signin"]')); },
  eye: (el) => { const i = el.parentElement.querySelector('input'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; el.innerHTML = ic(show ? 'eye-off' : 'eye'); },
  'lock-signout': () => { hideLock(); showLogin('signin'); },
  // demo: who is signed in, the page's data state, the screens that are not pages
  'demo-role': () => { state.role = state.role === 'Administrator' ? 'Developer' : 'Administrator'; renderDemoBar(); render(); toast(`Signed in as ${state.role === 'Administrator' ? 'Adaeze (Administrator)' : 'Ifeoma (Developer)'}: buttons the role may not use are gone.`, 'info'); },
  'demo-data': () => { const order = ['normal', 'empty', 'loading', 'error']; state.data = order[(order.indexOf(state.data) + 1) % order.length]; renderDemoBar(); render(); },
  'demo-show': () => openDialog({ title: 'Show', size: 'sm', body: `<div class="grid gap-1">${[['show-signin', 'log-in', 'Sign In (and its other steps)'], ['show-first', 'key-round', 'First Sign-In: Password, 2FA, Codes'], ['show-forgot', 'mail', 'Forgot Password'], ['lock', 'lock-keyhole', 'Session Lock'], ['show-offline', 'wifi-off', 'Offline Banner'], ['show-update', 'sparkles', 'Update Banner'], ['show-emails', 'mail', 'E-mails the System Sends'], ['show-offline-page', 'wifi-off', 'Offline Page'], ['show-guide', 'book-open', 'Guide Panel (Ctrl+H)'], ['show-toast', 'circle-check', 'A Toast'], ['show-error-toast', 'circle-alert', 'An Error Toast']].map(([act, i, l]) => `<button type="button" data-act="${act}" class="flex items-center gap-3 rounded-ctl px-3 py-2.5 text-left text-sm hover:bg-muted phone:h-tap">${ic(i)}${l}</button>`).join('')}</div>` }),
  'show-signin': () => { closeDialog(); showLogin('signin'); },
  'show-first': () => { closeDialog(); auth.who = USERS[5]; showLogin('first-password'); },
  'show-forgot': () => { closeDialog(); showLogin('forgot'); },
  'show-offline': () => { closeDialog(); $('#offline-banner').classList.remove('hidden'); $('#offline-banner').classList.add('flex'); },
  'show-update': () => { closeDialog(); $('#update-banner').classList.remove('hidden'); $('#update-banner').classList.add('flex'); },
  'show-emails': () => { closeDialog(); location.hash = '#emails'; },
  'show-offline-page': () => { closeDialog(); location.hash = '#offline'; },
  'show-guide': () => { closeDialog(); state.guide = true; render(); },
  'show-toast': () => { closeDialog(); toast('Project saved.'); },
  'show-error-toast': () => { closeDialog(); toast('Could not save: the server could not be reached.', 'error'); },
  'phone-preview': () => { $('#phone-iframe').src = `${location.pathname}?frame=1${location.hash || '#dashboard'}`; $('#phone-frame').classList.remove('hidden'); $('#phone-frame').classList.add('flex'); },
  'close-phone': () => { $('#phone-frame').classList.add('hidden'); $('#phone-frame').classList.remove('flex'); $('#phone-iframe').src = 'about:blank'; },
};

Object.assign(ACTIONS, ACTIONS_EXTRA);

function showLock() {
  const u = me();
  $('#lock-initials').textContent = initials(u.fullName);
  $('#lock-name').textContent = u.fullName;
  $('#lock-sub').textContent = `${u.username} · ${state.role}`;
  $('#lock-err').classList.add('hidden');
  $('#lock').classList.remove('hidden');
  $('#lock').classList.add('flex');
  $('#lock-pass').value = '';
  $('#lock-pass').focus();
}
function hideLock() { $('#lock').classList.add('hidden'); $('#lock').classList.remove('flex'); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && ACTIONS[el.dataset.act]) {
    if (el.tagName === 'A' && el.dataset.act === 'close') { closeDialog(); return; }
    if (el.tagName === 'A' && el.dataset.act === 'close-palette') { closePalette(); return; }
    e.preventDefault();
    ACTIONS[el.dataset.act](el);
    return;
  }
  if (state.railOpen && e.target.closest('#rail a[href]')) setTimeout(() => setRailOpen(false), 0);   // a choice closes the opened menu
  if (e.target.closest('[data-theme-toggle]')) toggleTheme();
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'h') { e.preventDefault(); if (!matchMedia('(max-width: 760px)').matches) { state.guide = !state.guide; render(); } }
  else if (e.key === 'Escape') { if (!$('#confirm').classList.contains('hidden')) closeConfirm(false); else if (!$('#palette').classList.contains('hidden')) closePalette(); else if (dialogOpen()) closeDialog(); else if (state.railOpen && railNarrow()) setRailOpen(false); }
  else if (e.key === 'Enter' && e.target.matches('tr[data-act]')) ACTIONS[e.target.dataset.act](e.target);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  if (form.id === 'lock-form') {
    if ($('#lock-pass').value === 'wrong' || !$('#lock-pass').value) { $('#lock-err').textContent = $('#lock-pass').value ? 'Wrong password' : 'Enter your password'; $('#lock-err').classList.remove('hidden'); $('#lock-card').classList.remove('animate-shake'); void $('#lock-card').offsetWidth; $('#lock-card').classList.add('animate-shake'); }
    else { hideLock(); toast('Unlocked.'); }
  } else if (form.dataset.form) submitAuth(form);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'palette-input') drawPalette();
  if (e.target.matches('[data-rules]')) syncRules(e.target);
});
window.addEventListener('hashchange', () => { state.railOpen = false; if (dialogOpen() && currentPath() !== 'projects/new') closeDialog(); closePalette(); if (!['guide'].includes(currentPath()) && !location.hash.includes('from=guide') && state.fromGuide && currentPath() === 'dashboard') state.fromGuide = false; render(); });

// the first page: the sign-in side, unless a page was asked for (or this is the Phone Preview's frame)
syncThemeButtons();
renderDemoBar();
render();
if (!framed && (!location.hash || location.hash === '#')) showLogin('signin');
