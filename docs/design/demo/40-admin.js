/*
 * Administration: Manage Users (with Reset 2FA and the "fewer than two administrators with 2FA" warning), Manage
 * Roles, the Audit Trail, Static Tables (a table with a category, a colour and is_system rows) and Settings. Also the
 * account menu's Change Password, the User Guide page and the offline page.
 */

/* ---- Manage Users ---- */
function viewUsers() {
  const adminsWith2fa = USERS.filter((u) => u.active && u.role === 'Administrator' && u.twoFa).length;
  const warn = adminsWith2fa < 2 ? `<div class="mb-4 flex items-start gap-3 rounded-card border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning" role="alert">${ic('triangle-alert', 'icon mt-0.5 flex-none')}<span><b>Fewer than two active administrators have 2FA turned on (${adminsWith2fa}).</b> If that one loses their phone, nobody can reset anyone's 2FA. Ask another administrator to sign in and enrol.</span></div>` : '';
  window.currentFilters = [
    { name: 'role', label: 'Role', options: ROLES.map((r) => r.name), placeholder: 'All Roles' },
    { name: 'status', label: 'Status', options: ['Active', 'Inactive'], placeholder: 'All Accounts' },
  ];
  return pageHeader('Manage Users', 'Accounts that can sign in. Nobody signs themselves up.', can('admin.users', 'add') ? button('Add Account', { icon: 'user-plus', variant: 'primary', act: 'user-form' }) : '')
    + warn
    + toolbar({ search: 'Search accounts', filters: window.currentFilters, count: `${USERS.length} accounts` })
    + listView({
      act: 'open-user',
      rows: USERS,
      columns: [
        { label: 'Name', w: 'w-[30%]', render: (u) => `<span class="flex items-center gap-2.5">${avatar(u.fullName, 'h-8 w-8 text-2xs')}<span class="min-w-0"><b class="block truncate font-semibold">${esc(u.fullName)}</b><span class="block truncate text-xs text-muted-foreground">${esc(u.username)}</span></span></span>` },
        { label: 'Role', w: 'w-[20%]', render: (u) => pill(u.role, u.role === 'Administrator' ? 'warning' : 'info') },
        { label: '2FA', w: 'w-[28%]', render: (u) => (u.twoFa ? pill('On', 'success', 'shield-check') : pill(u.mustChange ? 'Not enrolled yet' : 'Off', 'error', 'shield-alert')) },
        { label: 'Status', w: 'w-[22%]', render: (u) => (u.active ? pill('Active', 'success') : pill('Inactive', 'muted')) },
      ],
      card: (u) => ({ lead: avatar(u.fullName), title: u.fullName, sub: `${u.username} · ${u.role}`, aside: u.active ? pill(u.twoFa ? '2FA' : 'No 2FA', u.twoFa ? 'success' : 'error') : pill('Inactive', 'muted') }),
      empty: emptyState('users', 'No Accounts Found', 'Change the search or the filters.'),
    });
}
function openUser(id) {
  const u = userById(Number(id));
  const self = u.id === me().id;
  const edit = can('admin.users', 'edit');
  openDialog({
    title: 'Account',
    body: `<div class="mb-4 flex items-center gap-3">${avatar(u.fullName, 'h-14 w-14 text-base')}<div class="min-w-0"><b class="block truncate text-lg">${esc(u.fullName)}</b><span class="text-sm text-muted-foreground">${esc(u.username)}</span></div></div>
      ${facts([['Role', u.role], ['E-mail', u.email], ['Two-Step Sign-In', u.twoFa ? pill('On', 'success', 'shield-check') : pill(u.mustChange ? 'Not enrolled yet' : 'Off', 'error'), true], ['Status', u.active ? 'Active' : 'Inactive'], ['Last Sign In', u.lastSignIn ? fmt(u.lastSignIn) : null], ['Password', u.mustChange ? 'Must be chosen at next sign-in' : 'Chosen by the person'], ['Created', fmt(u.created)]])}
      ${self ? `<p class="mt-3 rounded-card bg-info-soft px-4 py-3 text-sm text-info">This is your own account: you cannot deactivate it, change its role or reset its 2FA here.</p>` : ''}`,
    foot: edit && !self ? `<div class="mr-auto flex flex-wrap gap-2 phone:mr-0 phone:w-full phone:flex-col">${u.active ? button('Deactivate', { icon: 'lock-keyhole', variant: 'ghost', cls: 'text-destructive', act: 'user-deactivate', data: { id: u.id } }) : button('Reactivate', { icon: 'lock-keyhole-open', act: 'user-reactivate', data: { id: u.id } })}${u.active ? button('Reset 2FA', { icon: 'shield-alert', act: 'user-reset-2fa', data: { id: u.id } }) : ''}</div>${u.active ? button('Reset Password', { icon: 'key-round', variant: 'blue', act: 'user-reset-password', data: { id: u.id } }) : ''}${button('Edit', { icon: 'pencil', variant: 'primary', act: 'user-form', data: { id: u.id } })}` : button('Close', { act: 'close' }),
  });
}
function openUserForm(id) {
  const u = id ? userById(Number(id)) : null;
  openDialog({ title: u ? 'Edit Account' : 'Add Account', size: 'lg', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
    ${u ? field('Username', `<div class="rounded-ctl border border-border bg-subtle px-3 py-2 text-sm font-semibold">${esc(u.username)}</div>`, { hint: 'A username cannot be changed.' }) : field('Username *', input('username', '', { attrs: 'autocapitalize="none" spellcheck="false"' }), { hint: '3 to 50 letters, digits, dots, dashes or underscores.' })}
    ${field('Full Name *', input('fullName', u ? u.fullName : ''))}
    ${field('Role *', select('role', ROLES.map((r) => r.name), u ? u.role : ''))}
    ${field('E-mail', input('email', u ? u.email : '', { type: 'email' }), { optional: true, hint: 'Forgot Password codes and notifications go here.' })}
    ${u ? '' : `<p class="col-span-2 rounded-card bg-info-soft px-4 py-3 text-sm text-info phone:col-span-1">A one-time password is shown once the account is saved. The person chooses their own password and enrols in 2FA at first sign-in.</p>`}
  </form>`, foot: saveFoot(u ? 'Save' : 'Add Account', { act: u ? 'demo-save' : 'user-added' }) });
}
function showOneTimePassword(title, username) {
  openDialog({ title, size: 'sm', body: `<p class="text-sm">Give this one-time password to <b>${esc(username)}</b> in person. It is shown only now; they choose their own at sign-in.</p>
    <div class="mt-3 flex items-center gap-2 rounded-card border border-border bg-subtle px-3 py-3"><code class="min-w-0 flex-1 font-mono text-lg font-semibold tracking-wider">Tq7mWz4Kp9Rx</code>${button('Copy', { icon: 'copy', act: 'copy', data: { what: 'The password' } })}</div>
    <p class="mt-3 text-xs text-muted-foreground">Invented for the demo. A real one is never logged, e-mailed or kept.</p>`, foot: button('Done', { variant: 'primary', act: 'close', icon: 'check' }) });
}

/* ---- Manage Roles: a role is a set of privileges, each one action on one screen ---- */
function viewRoles() {
  return pageHeader('Manage Roles', 'What each role may open and change', can('admin.roles', 'add') ? button('Add Role', { icon: 'plus', variant: 'primary', act: 'role-form' }) : '')
    + listView({
      act: 'role-form',
      rows: ROLES,
      columns: [
        { label: 'Role', w: 'w-[30%]', render: (r) => `<b class="font-semibold">${esc(r.name)}</b>${r.full ? ` ${pill('Full access', 'warning')}` : ''}` },
        { label: 'Description', w: 'w-[44%]', render: (r) => esc(r.description), cls: 'text-muted-foreground' },
        { label: 'Users', w: 'w-[16%]', render: (r) => String(r.users), right: true },
      ],
      card: (r) => ({ title: r.name, sub: `${r.users} users · ${r.full ? 'Full access' : r.description}` }),
      empty: emptyState('shield-user', 'No Roles'),
    });
}
function openRoleForm(id) {
  const r = id ? ROLES.find((x) => x.id === Number(id)) : null;
  const has = (key) => (r ? r.full || DEV_GRANTS.has(key) : false);
  const ACT = ['view', 'add', 'edit', 'delete', 'approve'];
  const grid = CATALOGUE.map((g) => `<div class="mb-4"><p class="mb-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">${esc(g.module)}</p>
    <div class="overflow-hidden rounded-card border border-border/70">${g.screens.map(([screen, label, actions]) => `<div class="flex items-center gap-3 border-t border-border/70 px-3 py-2 first:border-t-0 phone:flex-col phone:items-start phone:gap-2"><span class="min-w-0 flex-1 text-sm font-medium">${esc(label)}</span><span class="flex flex-wrap gap-1.5">${ACT.filter((a) => actions.includes(a)).map((a) => { const on = has(`${screen}:${a}`); return `<button type="button" aria-pressed="${on}" ${r && r.full ? 'disabled' : ''} data-act="chip" class="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium ring-1 transition-colors phone:h-9 ${on ? 'bg-brand text-brand-foreground ring-brand' : 'bg-background text-muted-foreground ring-input hover:bg-subtle'}">${on ? ic('check', 'icon h-3 w-3') : ''}${a[0].toUpperCase()}${a.slice(1)}</button>`; }).join('')}</span></div>`).join('')}</div></div>`).join('');
  openDialog({ title: r ? `Role: ${r.name}` : 'Add Role', size: 'lg', body: `<form class="grid gap-4" novalidate>
    <div class="grid grid-cols-2 gap-4 phone:grid-cols-1">${field('Name *', input('name', r ? r.name : '', { attrs: r && r.full ? 'disabled' : '' }))}${field('Description', input('description', r ? r.description : ''), { optional: true })}</div>
    ${r && r.full ? `<p class="rounded-card bg-warning-soft px-4 py-3 text-sm text-warning">${ic('shield', 'icon mr-1 inline')}The Administrator role has every privilege, new ones included. It cannot be changed or deleted.</p>` : ''}
    <div>${grid}</div></form>`,
  foot: r && r.full ? button('Close', { act: 'close' }) : `${r && can('admin.roles', 'delete') ? button('Delete', { icon: 'trash-2', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'role-delete', data: { name: r.name, users: r.users } }) : ''}${saveFoot(r ? 'Save' : 'Add Role')}` });
}

/* ---- the Audit Trail ---- */
const AUDIT_TONE = { INSERT: 'success', UPDATE: 'info', DELETE: 'error', 'SIGN IN': 'neutral', 'SIGN OUT': 'neutral', LOCK: 'warning', UNLOCK: 'warning', REVEAL: 'warning', GRANT: 'info', REVOKE: 'info', WIPE: 'error', ROTATE: 'success' };
function viewAudit() {
  const date = (name, label) => field(label, input(name, '', { placeholder: 'dd/mm/yyyy', attrs: 'inputmode="numeric" maxlength="10"' }));
  return pageHeader('Audit Trail', 'Every change and every sign-in, newest first. Read only; never a password or a secret.')
    + card(`<div class="grid grid-cols-6 gap-3 phone:grid-cols-2 [&>*]:min-w-0">
        ${field('Action', select('action', Object.keys(AUDIT_TONE), '', 'All Actions'))}
        ${field('Table', select('table', [...new Set(AUDIT.map((a) => a.table))], '', 'All Tables'))}
        ${field('Performed By', input('user', '', { placeholder: 'Username' }))}
        ${field('Record', input('record', '', { placeholder: 'Name or id' }))}
        ${date('from', 'From')}${date('to', 'To')}
      </div>
      <div class="mt-4 flex flex-wrap items-center gap-2">${button('Search', { icon: 'search', variant: 'primary', act: 'noop' })}${button('Reset', { icon: 'rotate-ccw', act: 'noop' })}<span class="ml-auto text-sm text-muted-foreground">${AUDIT.length} records</span></div>`, { cls: 'mb-4' })
    + listView({
      act: 'open-audit',
      idKey: 'i',
      rows: AUDIT.map((a, i) => ({ ...a, i })),
      columns: [
        { label: 'Time', w: 'w-[20%]', render: (a) => fmtTime(a.at), cls: 'text-muted-foreground' },
        { label: 'Action', w: 'w-[16%]', render: (a) => pill(a.action, AUDIT_TONE[a.action]) },
        { label: 'Record', w: 'w-[38%]', render: (a) => `<b class="font-semibold">${esc(a.record)}</b><span class="block truncate font-mono text-xs text-muted-foreground">${esc(a.table)}</span>` },
        { label: 'By', w: 'w-[20%]', render: (a) => esc(a.user) },
      ],
      card: (a) => ({ title: a.record, sub: `${fmtTime(a.at)} · ${a.user}`, aside: pill(a.action, AUDIT_TONE[a.action]) }),
      empty: emptyState('history', 'No Records Match', 'Change the filters.'),
    });
}
function openAudit(i) {
  const a = AUDIT[Number(i)];
  openDialog({ title: 'Audit Entry', size: 'lg', body: `${facts([['Time', fmtTime(a.at)], ['Action', pill(a.action, AUDIT_TONE[a.action]), true], ['Table', a.table], ['Record', a.record], ['Performed By', a.user], ['From', '102.89.33.10 · Chrome on Windows']])}
    <h3 class="mb-2 mt-4 text-sm font-semibold">What Changed</h3>
    <div class="overflow-hidden rounded-card border border-border/70"><table class="w-full table-fixed text-sm"><thead><tr><th class="${TH} w-1/4 phone:w-[34%] phone:px-2.5">Field</th><th class="${TH} phone:hidden">Before</th><th class="${TH} phone:hidden">After</th><th class="${TH} px-2.5 desk:hidden">Change</th></tr></thead><tbody>${a.changes.map(([f, b, af]) => `<tr class="border-t border-border/70 align-top"><td class="px-4 py-2 font-mono text-xs phone:px-2.5"><span class="block truncate">${esc(f)}</span></td><td class="break-words px-4 py-2 text-muted-foreground phone:hidden">${b === null ? '-' : esc(b)}</td><td class="break-words px-4 py-2 font-medium phone:hidden">${af === null ? '-' : esc(af)}</td><td class="px-2.5 py-2 desk:hidden"><span class="block text-muted-foreground">Before: ${b === null ? '-' : esc(b)}</span><span class="block font-medium">After: ${af === null ? '-' : esc(af)}</span></td></tr>`).join('')}</tbody></table></div>`, foot: button('Close', { act: 'close' }) });
}

/* ---- Static Tables ---- */
function viewStaticTable({ slug }) {
  const t = STATIC.find((x) => x.slug === slug) || STATIC[0];
  const cols = [
    { label: 'Name', w: t.category ? 'w-[30%]' : 'w-[40%]', render: (r) => `<span class="flex items-center gap-2">${pill(r.name, r.color)}${r.system ? `<span title="Used by the code: cannot be deleted; its code and category are fixed" class="text-muted-foreground">${ic('lock', 'icon h-3.5 w-3.5')}</span>` : ''}</span>` },
    { label: 'Code', w: 'w-[24%]', render: (r) => `<span class="font-mono text-xs">${esc(r.code)}</span>` },
  ];
  if (t.category) cols.push({ label: 'Category', w: 'w-[22%]', render: (r) => esc(CATEGORY_LABEL[r.category]) });
  if (t.flag) cols.push({ label: t.flag.label, w: 'w-[16%]', render: (r) => (r[t.flag.key] ? pill('Yes', 'error', 'shield') : 'No') });
  cols.push({ label: 'Status', w: 'w-[16%]', render: (r) => (r.active ? pill('Active', 'success') : pill('Inactive', 'muted')) });
  return {
    title: t.title,
    html: pageHeader(t.title, 'Values the other screens pick from. Never deleted while in use: made inactive instead.', `${printBtn(`${t.title}: List`)}${can(`tables.${t.slug}`, 'add') ? button(`Add ${t.item}`, { icon: 'plus', variant: 'primary', act: 'table-row', data: { slug: t.slug } }) : ''}`)
      + toolbar({ search: `Search ${t.title.toLowerCase()}`, count: `${t.rows.length} entries` })
      + listView({ act: 'table-row', idKey: 'id', rows: t.rows.map((r) => ({ ...r, slug: t.slug })), columns: cols, card: (r) => ({ title: r.name, sub: `${r.code}${r.category ? ` · ${CATEGORY_LABEL[r.category]}` : ''}`, aside: pill(r.active ? 'Active' : 'Inactive', r.active ? 'success' : 'muted') }), empty: emptyState('database', `No ${t.title} Yet`) }),
  };
}
function openTableRow(slug, id) {
  const t = STATIC.find((x) => x.slug === slug);
  const r = id ? t.rows.find((x) => x.id === Number(id)) : null;
  const sys = r && r.system;
  const swatches = `<div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Colour">${COLOURS.map((c) => `<button type="button" role="radio" aria-checked="${(r ? r.color : 'brand') === c}" data-act="swatch" class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-2 transition ${TONE[c]} ${(r ? r.color : 'brand') === c ? 'ring-ring' : 'ring-transparent hover:ring-border'}">${ic('palette', 'icon h-3.5 w-3.5')}${c[0].toUpperCase()}${c.slice(1)}</button>`).join('')}</div>`;
  openDialog({ title: r ? `Edit ${t.item}` : `Add ${t.item}`, size: 'lg', body: `<form class="grid grid-cols-2 gap-4 phone:grid-cols-1" novalidate>
    ${sys ? `<p class="col-span-2 flex items-start gap-2 rounded-card bg-warning-soft px-4 py-3 text-sm text-warning phone:col-span-1">${ic('lock', 'icon mt-0.5 flex-none')}<span>A system value: the code depends on it, so it cannot be deleted and its code${t.category ? ' and category' : ''} cannot change. Its name, colour and order can.</span></p>` : ''}
    ${field('Name *', input('name', r ? r.name : ''))}
    ${field('Code *', input('code', r ? r.code : '', { cls: 'font-mono uppercase', attrs: sys ? 'disabled' : 'autocapitalize="characters"' }), { hint: 'Capital letters, digits and _ .' })}
    ${t.category ? field('Category *', select('category', t.category.map((c) => ({ value: c, label: CATEGORY_LABEL[c] })), r ? r.category : '', null).replace('<select', sys ? '<select disabled' : '<select'), { hint: 'The code reads the category, never the name: renaming is always safe.' }) : ''}
    ${t.flag ? `<div class="flex items-end pb-2">${toggle('flag', r ? r[t.flag.key] : false, `${t.flag.label} (the vault's access rules read it)`)}</div>` : ''}
    ${field('Sort Order', input('sort', r ? r.sort : (t.rows.length + 1) * 10, { type: 'number' }))}
    <div class="col-span-2 phone:col-span-1">${field('Colour *', swatches, { hint: 'A token, so it reads in light and dark mode.' })}</div>
    <div class="col-span-2 phone:col-span-1">${toggle('active', r ? r.active : true, 'Active (shown in the dropdowns)')}</div>
  </form>`, foot: `${r && !sys && can(`tables.${slug}`, 'delete') ? button('Delete', { icon: 'trash-2', variant: 'ghost', cls: 'mr-auto text-destructive phone:mr-0', act: 'table-delete', data: { name: r.name } }) : ''}${saveFoot(r ? 'Save' : `Add ${t.item}`)}` });
}

/* ---- Settings ---- */
function viewSettings() {
  return pageHeader('Settings', 'Values the business may change. A change applies at once and is kept in the Audit Trail.')
    + `<div class="mb-4 rounded-card border border-border bg-subtle px-4 py-3 text-sm text-muted-foreground">${ic('info', 'icon mr-1 inline')}Placeholder values until the owner sets the real ones. Billing's values (currency, VAT, payment terms, invoice prefix) join with D4.</div>`
    + dataState(`<div class="grid grid-cols-2 gap-4 phone:grid-cols-1">${SETTINGS.map((g) => card(facts(g.items.map((i) => [i.label, `<b>${esc(i.value)}</b> ${esc(i.unit)}<span class="mt-0.5 block text-xs font-normal text-muted-foreground">${esc(i.help)}</span>`, true])), { title: g.label, actions: can('admin.settings', 'edit') ? button('Edit', { icon: 'pencil', variant: 'ghost', act: 'settings-edit', data: { group: g.key } }) : '' })).join('')}</div>`, card(emptyState('sliders-horizontal', 'No Settings Yet', 'Each module adds its settings here as it is built.'), { padded: false }));
}
function openSettings(key) {
  const g = SETTINGS.find((x) => x.key === key);
  openDialog({ title: `${g.label} Settings`, body: `<form class="grid gap-4" novalidate>${g.items.map((i) => field(`${i.label} (${i.unit})`, input(i.key, i.value, { type: typeof i.value === 'number' ? 'number' : 'text' }), { hint: i.help })).join('')}</form>`, foot: saveFoot('Save', { act: 'settings-save' }) });
}

/* ---- Change Password (the account menu; forced at first sign-in on the sign-in side) ---- */
function openChangePassword() {
  openDialog({ title: 'Change Password', size: 'sm', body: `<form class="grid gap-4" novalidate>${field('Current Password *', input('current', '', { type: 'password' }))}${field('New Password *', input('new', '', { type: 'password' }), { hint: 'At least 8 characters, with a letter and a number.' })}${field('Confirm New Password *', input('confirm', '', { type: 'password' }))}<p class="text-xs text-muted-foreground">Your other sessions are signed out; this one stays.</p></form>`, foot: saveFoot('Change Password', { icon: 'key-round', act: 'demo-save', data: {} }) });
}

/* ---- the User Guide (G1 writes it) and the offline page (X1) ---- */
function viewGuide() {
  state.fromGuide = true;
  const chapters = [['Getting Started', 'book-open'], ['Projects', 'folder-kanban'], ['Clients and Works Done', 'building-2'], ['Servers and Domains', 'server'], ['Manage Users', 'users'], ['Static Tables', 'database']];
  return pageHeader('User Guide', 'How to use the Office Internal System, cut to what your role may do', button('Download PDF Book', { icon: 'download', act: 'demo-save', data: { msg: 'The guide\'s PDF book downloads (G1). (Demo)' } }))
    + `<label class="relative mb-4 block desk:max-w-md">${ic('search', 'icon pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground')}<input type="search" placeholder="Search the guide" class="${INPUT} pl-9" /></label>`
    + `<div class="grid grid-cols-3 gap-4 phone:grid-cols-1">${chapters.map(([t, i]) => `<a href="#${i === 'folder-kanban' ? 'projects' : i === 'server' ? 'servers' : i === 'users' ? 'admin/users' : i === 'database' ? `tables/${STATIC[0].slug}` : 'dashboard'}" class="${CARD} flex items-center gap-3 p-4 transition-all hover:-translate-y-0.5 hover:shadow-card-hover"><span class="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-gradient-to-br from-brand-fill to-brand-deep text-on-fill">${ic(i, 'icon h-5 w-5')}</span><span class="min-w-0"><b class="block truncate">${esc(t)}</b><span class="block text-xs text-muted-foreground">Opens the page with Back to Guide</span></span></a>`).join('')}</div>
    <p class="mt-4 text-sm text-muted-foreground">${ic('keyboard', 'icon mr-1 inline')}On a desktop, Ctrl+H opens the chapter for the page in view beside it.</p>`;
}
function viewOfflinePage() {
  return `<div class="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-4 text-center">
    <img src="__LOGO__" alt="" class="h-16 w-16" />
    <span class="flex h-14 w-14 items-center justify-center rounded-2xl bg-warning-soft text-warning">${ic('wifi-off', 'icon h-7 w-7')}</span>
    <h1 class="text-2xl font-bold">You Are Offline</h1>
    <p class="max-w-sm text-sm text-muted-foreground">The Office Internal System needs a connection: nothing is kept on this device. It opens again as soon as the network returns.</p>
    ${button('Try Again', { icon: 'refresh-cw', variant: 'primary', act: 'retry' })}
    <p class="text-xs text-muted-foreground">offline.html (X1): the installed app shows this page when it starts without a network.</p></div>`;
}
