/*
 * E-mails (D5): every message the system sends, as the recipient sees it. A design page, not a screen of the app: it
 * opens from Show in the demo bar. Each message is plain HTML that a mail client can show: one column of 600 px, a
 * table layout, a text part beside it, no script, no web font, no background image, one hosted logo. (The real
 * templates in src/shared/mail/ use inline styles with the palette's values, since a mail client reads no tokens; here
 * the same structure is drawn with the demo's token classes.) A secret, a password or a code is never in a subject
 * line; the one code (Forgot Password) is in the body, and no code is ever logged or audited.
 */
const MAIL_FROM = 'OIS <ois@hicad.example>';
const mailP = (t) => `<p class="mb-3 text-sm leading-relaxed">${t}</p>`;
const mailBtn = (label) => `<table role="presentation" class="my-4 border-collapse"><tr><td class="rounded-ctl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground">${esc(label)}</td></tr></table>`;
const mailBox = (rows) => `<table role="presentation" class="mb-3 w-full border-collapse text-sm">${rows.map(([k, v]) => `<tr class="border-b border-border"><td class="w-32 py-2 pr-3 align-top text-muted-foreground">${esc(k)}</td><td class="py-2 font-medium">${v}</td></tr>`).join('')}</table>`;
const mailList = (items) => `<table role="presentation" class="mb-3 w-full border-collapse text-sm">${items.map(([a, b, c]) => `<tr class="border-b border-border"><td class="py-2 pr-3 font-medium">${esc(a)}</td><td class="py-2 pr-3 text-muted-foreground">${esc(b)}</td><td class="py-2 text-right font-medium">${esc(c)}</td></tr>`).join('')}</table>`;
const mailFoot = (t) => `<p class="mt-5 border-t border-border pt-3 text-xs text-muted-foreground">${t}</p>`;
const mailShell = (title, inner, brand = 'Office Internal System') => `<table role="presentation" class="mx-auto w-full max-w-[600px] border-collapse"><tr><td class="border-b-4 border-brand px-6 py-4"><table role="presentation" class="border-collapse"><tr><td class="pr-3"><img src="__LOGO__" alt="" class="h-9 w-9" /></td><td><b class="block text-base">${esc(brand)}</b></td></tr></table></td></tr>
  <tr><td class="px-6 py-5"><h2 class="mb-3 text-lg font-bold">${esc(title)}</h2>${inner}</td></tr></table>`;

const inv2 = () => invoiceById(2);
const EMAILS = [
  { id: 'forgot', group: 'Account', icon: 'key-round', when: 'On Forgot Password, from the request', to: 'Adaeze Okonkwo <adaeze@ois.example>', subject: 'Your OIS password reset code', date: `${fmt(TODAY)} 09:02`,
    note: 'The code is in the body only, never the subject. It is kept as an HMAC, lasts 10 minutes and works once; no code is logged or audited.',
    body: () => mailShell('Reset your password', `${mailP('Hello Adaeze,')}${mailP('Someone asked to reset the password of your OIS account. Enter this code on the Forgot Password page within 10 minutes:')}
      <table role="presentation" class="my-4 w-full border-collapse"><tr><td class="rounded-ctl border border-border bg-subtle py-4 text-center font-mono text-3xl font-bold tracking-[0.3em]">482 913</td></tr></table>
      ${mailP('The code works once. If you did not ask for it, ignore this e-mail: your password has not changed.')}${mailP('Resetting your password does not turn off two-step sign-in. You still need the code from your authenticator app. Nobody from the office will ever ask you for this code.')}${mailFoot('This is an automatic message from the Office Internal System. Please do not reply.')}`) },
  { id: 'assigned', group: 'Tasks', icon: 'user-check', when: 'When a task is assigned to a person, after the change is saved', to: 'Ifeoma Nwachukwu <ifeoma@ois.example>', subject: 'FLT-41 assigned to you: Fuel report: cost per kilometre by truck', date: `${fmt(TODAY)} 10:11`,
    note: 'Sent from the request after the transaction commits; a failure to send never undoes the change and is logged without the body.',
    body: () => mailShell('A task was assigned to you', `${mailP('Hello Ifeoma,')}${mailP('<b>Adaeze Okonkwo</b> assigned you a task.')}
      ${mailBox([['Task', 'FLT-41 · Fuel report: cost per kilometre by truck'], ['Project', 'Fleet Tracker'], ['Priority', 'High'], ['Due', '12/12/2026'], ['Sprint', 'Sprint 12']])}${mailBtn('Open FLT-41')}${mailFoot('You get this because the task was assigned to you. The button opens the task in the Office Internal System after you sign in.')}`) },
  { id: 'mention', group: 'Tasks', icon: 'at-sign', when: 'When a comment mentions a person with @username', to: 'Musa Abdullahi <musa@ois.example>', subject: 'Ifeoma Nwachukwu mentioned you on FLT-41', date: `${fmt(TODAY)} 16:40`,
    note: 'The comment text is quoted as written. Only a person who is a member of the project, or an administrator, is e-mailed.',
    body: () => mailShell('You were mentioned', `${mailP('Hello Musa,')}${mailP('<b>Ifeoma Nwachukwu</b> mentioned you in a comment on <b>FLT-41 · Fuel report: cost per kilometre by truck</b>:')}
      <table role="presentation" class="mb-3 w-full border-collapse"><tr><td class="border-l-4 border-brand bg-subtle px-4 py-3 text-sm">@musa can you check the query plan on the trips table? It is slow on a year of data.</td></tr></table>${mailBtn('Open the Comment')}${mailFoot('Sent because you were mentioned. Replying to this e-mail does not add a comment: open the task to answer.')}`) },
  { id: 'due', group: 'Tasks', icon: 'alarm-clock', when: 'The daily job tasks.due, once a day for each person with tasks due', to: 'Ifeoma Nwachukwu <ifeoma@ois.example>', subject: 'Your tasks: 1 overdue, 2 due soon', date: `${fmt(TODAY)} 07:00`,
    note: 'One e-mail a person, only on days they have something overdue or due within 2 days; a second run the same day sends nothing twice.',
    body: () => mailShell('Your tasks that need you', `${mailP('Hello Ifeoma, here is what is late or due soon.')}<p class="mb-1 text-2xs font-semibold uppercase tracking-widest text-error">Overdue</p>${mailList([['WHP-13', 'Client QA feedback round 1', 'Due 09/12/2026']])}<p class="mb-1 mt-3 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">Due soon</p>${mailList([['FLT-41', 'Fuel report: cost per kilometre by truck', 'Due 12/12/2026'], ['WHP-12', 'Pick list printout', 'Due 15/12/2026']])}${mailBtn('Open My Tasks')}${mailFoot('Sent at 07:00 on days you have tasks due. Nothing is sent when you have none.')}`) },
  { id: 'renew30', group: 'Hosting', icon: 'calendar-clock', when: 'The daily job hosting.renewals, 30 days before a domain, hand-renewed SSL or server renews', to: 'Administrators and the leads of the projects it serves', subject: 'Renews in 30 days: greenfield.example (domain)', date: `08/12/2026 07:00`,
    note: 'One reminder a day and an item (a reminders_sent row), so it is sent once; the days are the setting hosting.reminder_days.',
    body: () => mailShell('Renewal in 30 days', `${mailP('Hello,')}${mailP('This renewal is 30 days away.')}${mailBox([['Item', 'greenfield.example (domain)'], ['Registrar', 'Whogohost'], ['Expires', '07/01/2027'], ['Auto-renew', 'No: renew it by hand'], ['Used by', 'Greenfield Results, Greenfield Website']])}${mailBtn('Open Domains')}${mailFoot('You get this because you are an administrator or lead a project that runs on it. A second reminder comes 7 days before.')}`) },
  { id: 'renew7', group: 'Hosting', icon: 'calendar-clock', when: 'The same job, 7 days before', to: 'Administrators and the leads of the projects it serves', subject: 'Renews in 7 days: khb.example (domain) and 1 more', date: `09/12/2026 07:00`,
    note: 'Items due on the same day go in one message. The subject names the first item and counts the rest.',
    body: () => mailShell('Renewals in 7 days', `${mailP('Hello,')}${mailP('These renewals are 7 days away. After the date the site or the service stops.')}${mailList([['khb.example', 'Domain · Whogohost', '16/12/2026'], ['cp-shared-01', 'Server · Whogohost', '15/12/2026']])}${mailBtn('Open Domains')}${mailFoot('The 30-day reminder for these was sent on 16/11/2026 and 15/11/2026.')}`) },
  { id: 'overdue', group: 'Billing', icon: 'receipt-text', when: 'The daily job billing.overdue, the day an invoice becomes overdue', to: 'Administrators only', subject: '1 invoice became overdue today: INV-2026-0012', date: `01/12/2026 07:00`,
    note: 'Billing is the administrators\' alone: the note is never sent to a Developer. Once a day, only when an invoice became overdue that day.',
    body: () => { const i = invoiceById(3); const t = totals(i); return mailShell('An invoice became overdue', `${mailP('Hello,')}${mailP('This invoice passed its due date and is still unpaid.')}${mailBox([['Invoice', i.number], ['Client', clientById(i.clientId).name], ['Due', fmt(i.due)], ['Balance', money(t.balance)]])}${mailBtn('Open the Invoice')}${mailFoot('To chase the client, e-mail them from the invoice (E-mail Invoice). This note does not go to the client.')}`); } },
  { id: 'heartbeat', group: 'System', icon: 'heart-pulse', when: 'The daily job system.heartbeat, after the daily jobs run', to: 'Administrators', subject: `OIS daily jobs ran: ${fmt(TODAY)}`, date: `${fmt(TODAY)} 07:00`,
    note: 'One line. If the administrators do not get it, the cron job did not run: that silence is the alarm.',
    body: () => mailShell('The daily jobs ran', `${mailP(`The Office Internal System ran its daily jobs on ${fmt(TODAY)} at 07:00. 5 jobs, 0 failed.`)}${mailFoot('If this e-mail does not arrive one morning, check the cron job on the host (the incident runbook).')}`) },
  { id: 'invoice', group: 'Billing', icon: 'send', when: 'When an administrator uses E-mail Invoice on an issued invoice', to: `Lagoon Logistics Ltd <${BILL_TO[1].email}>`, subject: `Invoice ${inv2().number} from HICAD Systems Limited`, date: `${fmt(inv2().issued)} 16:20`, from: 'HICAD Systems Limited <accounts@hicad.example>',
    attachment: `${inv2().number}.pdf (the invoice, 2 pages)`,
    note: 'Sent from the company mailbox to the address on the client\'s billing details, after the administrator confirms it. The PDF is the issued invoice; it never changes.',
    body: () => { const i = inv2(); const t = totals(i); return mailShell(`Invoice ${i.number}`, `${mailP('Dear Accounts Payable,')}${mailP('Please find attached our invoice for the period 01/11/2026 to 30/11/2026.')}${mailBox([['Invoice', i.number], ['Issued', fmt(i.issued)], ['Due', fmt(i.due)], ['Amount', `<b>${money(t.total)}</b>`]])}<p class="mb-1 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">How to pay</p>${mailP(esc(SETTINGS.find((g) => g.key === 'billing').items.find((x) => x.key === 'billing.bank_details').value))}${mailP('Please quote the invoice number with your payment. Questions? Reply to this e-mail.')}${mailFoot('HICAD Systems Limited · accounts@hicad.example')}`, 'HICAD Systems Limited'); } },
];
const EMAIL_GROUPS = ['Account', 'Tasks', 'Hosting', 'Billing', 'System'];

function viewEmails({ id } = {}) {
  const pick = EMAILS.find((m) => m.id === id) || EMAILS[0];
  const list = dataState(EMAIL_GROUPS.map((g) => `<div class="px-4 pb-1 pt-3 text-2xs font-semibold uppercase tracking-widest text-muted-foreground">${g}</div><ul class="divide-y divide-border/70">${EMAILS.filter((m) => m.group === g).map((m) => `<li><a href="#emails/${m.id}" class="flex items-start gap-3 px-4 py-2.5 text-sm hover:bg-subtle ${m === pick && id ? 'bg-subtle' : m === pick ? 'bg-subtle phone:bg-transparent' : ''}"><span class="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground">${ic(m.icon)}</span><span class="min-w-0 flex-1"><b class="block truncate font-medium">${esc(m.subject)}</b><span class="block truncate text-xs text-muted-foreground">${esc(m.when)}</span></span></a></li>`).join('')}</ul>`).join(''), emptyState('mail', 'No Messages'));
  const msg = dataState(`<div class="grid gap-4">
      ${card(facts([['From', pick.from || MAIL_FROM], ['To', pick.to], ['Date', pick.date], ['Subject', `${esc(pick.subject)} ${pill('No secret in the subject', 'success', 'shield-check')}`, true], ...(pick.attachment ? [['Attachment', pick.attachment]] : [])]), { title: 'Message' })}
      <div class="overflow-hidden rounded-card border border-border bg-paper text-foreground shadow-card">${pick.body()}</div>
      <p class="flex items-start gap-2 rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info">${ic('info', 'icon mt-0.5 flex-none')}<span><b>When:</b> ${esc(pick.when)}. ${esc(pick.note)}</span></p>
    </div>`, card(emptyState('mail', 'Nothing to Show'), { padded: false }));
  return pageHeader('E-mails the System Sends', 'Every message as the recipient sees it. Plain HTML with a text part: one 600 px column, tables, no script, no secret in a subject.')
    + `<div class="grid grid-cols-5 gap-4 phone:grid-cols-1">
      <div class="col-span-2 min-w-0 ${id ? 'phone:hidden' : ''}">${card(list, { title: `${EMAILS.length} Messages`, padded: false })}</div>
      <div class="col-span-3 min-w-0 ${id ? '' : 'phone:hidden'}">${msg}</div>
    </div>`;
}
