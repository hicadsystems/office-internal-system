/*
 * Flows (D5): the two journeys walked end to end, so no step is a dead end.
 *   1. A new project, its members, an environment, Log Deployment, a secret on it, re-authentication and reveal, a
 *      grant, then the offboarding report.
 *   2. A task, into a sprint, the timer and Log Time, Team Time, an invoice draft with that time, Issue, Record Payment
 *      (the invoice steps are demo/85-billing.js).
 * The demo keeps what a form saves in memory for the visit (a reload forgets it), and no secret value is ever read from
 * a form or kept: a secret made here is a label, a type and a scope.
 */
/** dd/mm/yyyy, with an optional hh:mm, to a Date (null when it is not one). */
function parseDmy(text) {
  const m = String(text || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  const dt = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0));
  return dt.getMonth() === Number(m[2]) - 1 ? dt : null;
}
const formValues = () => { const f = $('#dialog-body form'); return f ? Object.fromEntries(new FormData(f)) : {}; };
const pathId = () => Number(currentPath().split('/')[1]);
const needed = (msg) => { toast(msg, 'error'); return false; };

/** What is left to do on a project made in this demo: each step links to its tab and ticks when done. */
function projectNextSteps(p) {
  const envs = ENVS.filter((e) => e.projectId === p.id);
  const steps = [
    ['Add members', p.memberIds.length > 0, `projects/${p.id}/members`],
    ['Add an environment', envs.length > 0, `projects/${p.id}/environments`],
    ['Log a deployment', DEPLOYS.some((x) => envs.some((e) => e.id === x.envId)), `projects/${p.id}/environments`],
    ['Add a secret to it', SECRETS.some((x) => projectOfSecret(x) === p), `projects/${p.id}/secrets`],
    ['Grant production access', GRANTS.some((g) => (g.envId ? envById(g.envId) : envById(secretById(g.secretId).scope.id)).projectId === p.id), `projects/${p.id}/secrets`],
  ];
  return `<div class="${CARD} mb-4 px-4 py-3"><p class="mb-2 flex items-center gap-2 text-sm font-semibold">${ic('list-checks', 'icon text-brand')}Set Up This Project<span class="text-xs font-normal text-muted-foreground">${steps.filter((s) => s[1]).length} of ${steps.length} done</span></p>
    <ol class="flex flex-wrap gap-2 text-sm">${steps.map(([l, done, href], i) => `<li><a href="#${href}" class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium ${done ? 'bg-success-soft text-success' : 'bg-muted text-foreground hover:bg-subtle'}">${done ? ic('check', 'icon h-3.5 w-3.5') : `<span class="text-xs text-muted-foreground">${i + 1}</span>`}${esc(l)}</a></li>`).join('')}</ol></div>`;
}

/** The three things a person does with a task they are working on. */
function taskWork(t) {
  const running = timerOn() && TIMER.task === t.id;
  return `<div class="mt-4 grid gap-2"><p class="text-2xs font-semibold uppercase tracking-widest text-muted-foreground">Work on This Task</p>
    ${running ? button('Stop Timer', { icon: 'square', variant: 'danger', act: 'timer-stop' }) : button('Start Timer', { icon: 'play', act: 'task-timer-start', data: { id: t.id } })}
    ${button('Log Time', { icon: 'plus', act: 'log-time', data: { task: t.id } })}
    ${SPRINTS.some((s) => s.projectId === t.projectId && s.status !== 'closed') ? button('Move to Sprint', { icon: 'iteration-ccw', act: 'move-to-sprint', data: { id: t.id } }) : ''}</div>`;
}

/** A person revealed a secret: the reveal is a row of the audit trail, and the offboarding report reads it. */
function recordReveal(secretId) {
  REVEALS.push({ userId: me().id, secretId: Number(secretId), at: new Date(2026, 11, 10, 11, 5) });
}

Object.assign(ACTIONS_EXTRA, {
  /* ---- 1. a new project ---- */
  'project-create': () => {
    const v = formValues();
    if (!v.name || !v.client || !v.prefix || !v.lead) return needed('Name, client, task key prefix and lead are required.');
    if (!/^[A-Z]{2,6}$/.test(v.prefix)) return needed('The task key prefix is 2 to 6 capital letters.');
    if (PROJECTS.some((p) => p.prefix === v.prefix)) return needed(`${v.prefix} is already used by ${PROJECTS.find((p) => p.prefix === v.prefix).name}.`);
    const id = Math.max(...PROJECTS.map((p) => p.id)) + 1;
    PROJECTS.push(P(id, v.name, Number(v.client), v.type || 'WEB_APP', v.engagement || 'FIXED', v.status || 'PLANNED', Number(v.lead), [], parseDmy(v.start), parseDmy(v.end), { prefix: v.prefix, description: v.description || '', fresh: true }));
    closeDialog();
    location.hash = `#projects/${id}/members`;
    toast(`${v.name} added. Next: its members, an environment and a secret.`);
  },
  'member-add': () => {
    const v = formValues();
    const p = projectById(pathId());
    if (!p || !v.user) return needed('Choose a person.');
    const uid = Number(v.user);
    if (uid === p.leadId || p.memberIds.includes(uid)) return needed(`${userName(uid)} is already on this project.`);
    if (v.role === 'Lead') { p.memberIds.push(p.leadId); p.leadId = uid; } else p.memberIds.push(uid);
    closeDialog(); render(); toast(`${userName(uid)} added as ${v.role === 'Lead' ? 'the lead' : 'a member'}.`);
  },
  'remove-member': (el) => {
    const p = projectById(pathId());
    confirmDialog({ title: 'Remove Member', text: `Remove ${el.dataset.name} from this project? They keep their account; they lose its secrets and any production grant on it.`, yes: 'Remove', icon: 'user-minus', danger: true, onYes: () => {
      if (p) p.memberIds = p.memberIds.filter((x) => x !== Number(el.dataset.id));
      render();
      if (can('vault.offboarding')) {
        confirmDialog({ title: 'Check What They Reached', text: `${el.dataset.name} is off the project. The Offboarding Report lists every secret they revealed, as a checklist of passwords to change. Open it now?`, yes: 'Open Offboarding Report', icon: 'user-round-x', onYes: () => { window.offboardId = Number(el.dataset.id); location.hash = '#vault/offboarding'; } });
      } else toast(`${el.dataset.name} removed. Ask an administrator for the Offboarding Report.`, 'info');
    } });
  },
  /* ---- an environment, and Log Deployment on it ---- */
  'env-add': () => {
    const v = formValues();
    const p = projectById(pathId());
    if (!p || !v.type || !v.server || !v.url) return needed('Type, server and URL are required.');
    if (!/^https?:\/\/\S+$/.test(v.url)) return needed('The URL starts with http:// or https://.');
    ENVS.push({ id: Math.max(...ENVS.map((e) => e.id)) + 1, projectId: p.id, type: v.type, url: v.url, serverId: Number(v.server), lifecycle: v.lifecycle === 'Decommissioned' ? 'decommissioned' : 'active' });
    closeDialog(); render(); toast('Environment added. Log its first deployment next.');
  },
  'deploy-add': () => {
    const v = formValues();
    if (!v.version) return needed('The commit or version is required.');
    const at = parseDmy(v.at);
    if (!at) return needed('Deployed At is dd/mm/yyyy hh:mm.');
    DEPLOYS.push({ envId: window.deployEnv, version: v.version, at, by: me().id, status: v.status || 'OK', notes: v.notes || '' });
    closeDialog(); render(); toast('Deployment logged: the history is append-only.');
  },
  /* ---- a secret on it (the form's values are never read), reveal, a grant ---- */
  'secret-create': () => {
    const v = formValues();
    if (!v.label) return needed('A label is required: it is what the lists show.');
    const scope = JSON.parse(window.secretScope || '{"kind":"company"}');
    SECRETS.push({ id: Math.max(...SECRETS.map((x) => x.id)) + 1, label: v.label, type: window.secretType || 'DATABASE', scope, rotated: TODAY });
    closeDialog(); render(); toast('Secret saved: encrypted the moment it was saved. Open it to reveal it.');
  },
  'secret-reveal': (el) => { if (freshReauth()) { recordReveal(el.dataset.id); openSecret(Number(el.dataset.id), true); } else openReauth(el.dataset.id); },
  'reauth-ok': (el) => { reauthAt = Date.now(); recordReveal(el.dataset.id); openSecret(Number(el.dataset.id), true); },
  'grant-add': () => {
    const v = formValues();
    if (!v.user || !v.what) return needed('Choose a member and what to grant.');
    const [kind, id] = v.what.split(':');
    GRANTS.push({ [kind === 'env' ? 'envId' : 'secretId']: Number(id), userId: Number(v.user), by: me().id, expires: parseDmy(v.expires), at: TODAY });
    closeDialog(); render(); toast(`Production access granted to ${userName(Number(v.user))}. It is in the Audit Trail.`);
  },
  'grant-revoke': (el) => confirmDialog({ title: 'Revoke Grant', text: `Revoke ${el.dataset.name}'s production access? It ends now; what they revealed before stays in the offboarding report.`, yes: 'Revoke', icon: 'x', danger: true, onYes: () => toast('Grant revoked. (Demo)') }),
  /* ---- 2. a task, a sprint, the timer, Log Time ---- */
  'time-save': () => {
    const v = formValues();
    const date = parseDmy(v.date);
    const minutes = (Number(v.h) || 0) * 60 + (Number(v.m) || 0);
    if (!date) return needed('The date is dd/mm/yyyy.');
    if (date > TODAY) return needed('No future dates.');
    if (!v.project) return needed('Choose a project.');
    if (minutes < 1) return needed('Log at least one minute.');
    const fields = { who: me().id, project: Number(v.project), task: v.task || null, date, minutes, note: v.note || '', billable: v.billable === 'on' };
    if (window.editingEntry !== null && TIME[window.editingEntry]) Object.assign(TIME[window.editingEntry], fields);
    else TIME.push({ ...fields, invoiceId: null });
    closeDialog(); render(); toast(`${hm(minutes)} logged${fields.task ? ` on ${fields.task}` : ''}. It shows in My Time and Team Time.`);
  },
  'task-save': () => {
    const v = formValues();
    if (!v.title) return needed('A title is required.');
    const existing = window.editingTask && taskById(window.editingTask);
    if (existing) {
      Object.assign(existing, { title: v.title, type: v.type, status: v.status, priority: v.priority, assigneeId: Number(v.assignee) || null, due: parseDmy(v.due), sprintId: Number(v.sprint) || null, points: v.points === '' ? null : Number(v.points), description: v.description });
      closeDialog(); render(); toast(`${existing.id} saved.`);
      return;
    }
    const pid = Number(v.project);
    const n = Math.max(0, ...TASKS.filter((x) => x.projectId === pid).flatMap((x) => [x.n, ...(x.subtasks || []).map((s) => Number(s.id.split('-')[1]))])) + 1;
    const t = TK(n, pid, v.title, v.type || 'FEATURE', v.status || 'TODO', v.priority || 'NORMAL', Number(v.assignee) || null, me().id, parseDmy(v.due), { description: v.description || '', points: v.points === '' ? null : Number(v.points), sprintId: Number(v.sprint) || null });
    TASKS.push(t);
    closeDialog(); render(); openTask(t.id); toast(`${t.id} added. Start the timer, log time or move it to a sprint.`);
  },
  'task-timer-start': (el) => { const t = taskById(el.dataset.id); closeDialog(); startTimer(t.projectId, t.id, t.title); toast(`Timer started on ${t.id}. It shows in the top bar and on My Time.`); },
});

/* ---- 2 (continued). Team Time to an invoice draft, Issue and Record Payment. The invoice dialogs are demo/85-billing.js,
        which belongs to another branch: these steps wrap or replace its actions from here instead of editing it. ---- */
/** whole minor units from "1,250.50" or "1250": never a float */
function parseMinor(text) {
  const m = String(text || '').trim().replace(/,/g, '').match(/^(\d+)(?:\.(\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number(((m[2] || '') + '00').slice(0, 2)) : null;
}
const nextInvoiceNumber = () => `INV-2026-${pad(Math.max(...INVOICES.map((i) => (i.number ? Number(i.number.split('-')[2]) : 0))) + 1, 4)}`;

Object.assign(ACTIONS_EXTRA, {
  // the draft takes the client's billable time that is not on an invoice, one line per person, project and rate
  'invoice-draft-made': () => {
    const v = formValues();
    const client = Number(v.client) || 1;
    const from = parseDmy(v.from);
    const to = parseDmy(v.to);
    if (!from || !to) return needed('The period is dd/mm/yyyy to dd/mm/yyyy.');
    const entries = TIME.filter((x) => x.billable && !x.invoiceId && projectById(x.project).clientId === client && (!v.project || x.project === Number(v.project)) && x.date >= from && x.date <= to);
    const id = Math.max(...INVOICES.map((i) => i.id)) + 1;
    const lines = [];
    entries.forEach((x) => {
      x.invoiceId = id; // a time entry on an invoice is locked
      const rate = rateFor(x.who, x.project) || 0;
      const line = lines.find((l) => l.who === x.who && l.project === x.project && l.rate === rate);
      if (line) line.minutes += x.minutes; else lines.push({ kind: 'time', who: x.who, project: x.project, minutes: x.minutes, rate });
    });
    lines.forEach((l) => { l.desc = `${projectById(l.project).name}: ${userName(l.who)}, ${hm(l.minutes)}`; });
    INVOICES.push({ id, number: null, clientId: client, projectId: v.project ? Number(v.project) : null, period: [from, to], status: 'draft', lines });
    closeDialog();
    openInvoice(id);
    toast(entries.length ? `Draft made with ${entries.length} time entries, ${hm(entries.reduce((a, x) => a + x.minutes, 0))}. They are locked to it.` : 'Draft made. No billable time was left in that period: add a fixed line or time.', entries.length ? 'success' : 'info');
  },
  'invoice-issue': (el) => {
    const inv = invoiceById(el.dataset.id);
    const t = totals(inv);
    const number = nextInvoiceNumber();
    const due = addDays(TODAY, 30);
    if (!inv.lines.length) { toast('A draft with no lines cannot be issued.', 'error'); return; }
    if (inv.lines.some((l) => l.kind === 'time' && !l.rate)) { toast('A time line has no rate: add a rate for the client, project or person, then issue.', 'error'); return; }
    confirmDialog({ title: 'Issue Invoice', text: `Issue it as ${number} for ${money(t.total)}, dated ${fmt(TODAY)} and due ${fmt(due)}? Once issued it never changes: a mistake is voided and a new invoice issued.`, yes: 'Issue', icon: 'file-check-2', onYes: () => {
      Object.assign(inv, { number, status: 'issued', issued: TODAY, due, payments: [] });
      closeDialog(); render(); openInvoice(inv.id); toast(`${number} issued. Record the payment when it arrives, or e-mail it to the client.`);
    } });
  },
  'payment-save': (el) => {
    const inv = invoiceById(el.dataset.id);
    const v = formValues();
    const amount = parseMinor(v.amount);
    const date = parseDmy(v.date);
    if (!date) return needed('The date is dd/mm/yyyy.');
    if (!amount) return needed('The amount is a number with at most two decimals.');
    if (amount > totals(inv).balance) return needed(`A payment can be no more than the balance, ${money(totals(inv).balance)}.`);
    inv.payments = [...(inv.payments || []), { date, amount, method: v.method || 'Bank Transfer', ref: v.ref || '' }];
    closeDialog(); render(); openInvoice(inv.id); toast(`Payment of ${money(amount)} recorded: the invoice is ${invoiceState(inv)[0]}.`);
  },
});
// Record Payment: the billing file's dialog, with its Save wired to the in-memory payment
{
  const openPayment = ACTIONS_EXTRA['payment-new'];
  ACTIONS_EXTRA['payment-new'] = (el) => {
    openPayment(el);
    const save = $('#dialog-foot [data-act="demo-save"]');
    if (save) { save.dataset.act = 'payment-save'; save.dataset.id = el.dataset.id; }
  };
}
