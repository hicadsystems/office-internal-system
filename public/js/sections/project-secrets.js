/*
 * project-secrets (vault.secrets): a project's Secrets tab (WP6), drawn to the demo (docs/design/demo/50-vault.js,
 * projectSecrets and grantsCard).
 *
 *   loadProjectSecrets(projectId)            the tab's data: GET /api/vault/projects/:id (its own secrets, each
 *                                            environment's, whether the person manages grants)
 *   secretCount(data)                        how many secrets the tab holds (the tab's count)
 *   projectSecretsTab({ project, data, onChanged })   the red "Not allowed" note when one shows, then Project Secrets,
 *                                            one card per environment (the URL as its title, who reaches it), then
 *                                            Production Grants: who, to what, by whom, when, the expiry; Grant Access
 *                                            and Revoke for an administrator or the lead. Every list 10 a page.
 *
 * Who may add on each card, and who manages grants, comes from the server (vault.access.js decides).
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { parseDisplayDate, wireDateField } from '../core/dates.js';
import { h } from '../ui/html.js';
import { avatar } from '../ui/avatar.js';
import { pill } from '../ui/pill.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { pager } from '../ui/pager.js';
import { emptyState } from '../ui/empty-state.js';
import { field, textInput, selectInput, setFieldErrors, setFieldError, clearFieldErrors } from '../ui/field.js';
import { openDialog } from '../ui/dialog.js';
import { confirmDialog } from '../ui/confirm.js';
import { toast } from '../ui/toast.js';
import { secretsCard, notAllowedNote, day } from './vault-common.js';

const noScheme = (url) => String(url || '').replace(/^https?:\/\//i, '');

export async function loadProjectSecrets(projectId) {
  return (await api.get(`/api/vault/projects/${projectId}`)).data;
}

export function secretCount(data) {
  if (!data) return 0;
  return data.own.total + data.environments.reduce((n, e) => n + e.secrets.total, 0);
}

export function projectSecretsTab({ project, data, onChanged = () => {} }) {
  const p = project;
  const cards = [
    secretsCard({
      title: 'Project Secrets',
      note: 'API keys and accounts for the whole project.',
      scope: { scopeType: 'project', scopeId: p.id, label: `Project · ${p.name}` },
      first: data.own,
      load: (n) => api.get(`/api/vault/scopes/project/${p.id}/secrets?page=${n}`),
      onChanged,
    }),
    ...data.environments.map(({ environment: e, secrets }) => secretsCard({
      title: `${e.type.name}: ${noScheme(e.url)}`,
      note: e.type.isProduction
        ? 'Production: the lead and administrators reach these; a member needs a grant.'
        : 'Members of the project reach these.',
      scope: { scopeType: 'environment', scopeId: e.id, label: `${p.name} · ${e.type.name}` },
      first: secrets,
      load: (n) => api.get(`/api/vault/scopes/environment/${e.id}/secrets?page=${n}`),
      onChanged,
    })),
    grantsCard({ project: p, canManage: data.canManageGrants }),
  ];
  return [
    data.blocked ? notAllowedNote() : null,
    h('div', { className: 'grid grid-cols-1 gap-4', dataset: { projectSecrets: '' } }, cards),
  ].filter(Boolean);
}

/** Production Grants: who, to what, by whom, when, until when. 10 a page. */
function grantsCard({ project: p, canManage }) {
  const holder = h('div');
  const body = h('div');
  const pg = pager({ meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 }, onPage: (n) => load(n) });
  let page = 1;

  async function load(n = page) {
    page = n;
    try {
      const r = await api.get(`/api/vault/projects/${p.id}/grants?page=${n}`);
      pg.update(r.meta);
      pg.classList.toggle('hidden', r.meta.totalPages <= 1);
      body.replaceChildren(r.data.length
        ? h('ul', { className: 'divide-y divide-border/70', dataset: { grants: '' } }, r.data.map(grantRow))
        : emptyState({ icon: 'shield-check', title: 'No Grants', text: 'Members reach production secrets only through a grant.' }));
    } catch (err) {
      body.replaceChildren(emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The grants could not be loaded.' }));
    }
  }

  function grantRow(g) {
    const expiry = g.expiresOn
      ? pill(g.expired ? 'Expired' : `Until ${day(g.expiresOn)}`, g.expired ? 'muted' : 'warning', 'clock')
      : pill('No expiry', 'neutral');
    return h('li', { className: 'flex items-center gap-3 px-4 py-3 text-sm', dataset: { grant: g.person.fullName } }, [
      avatar({ person: g.person, size: 'xs' }),
      h('span', { className: 'min-w-0 flex-1' }, [
        h('b', { className: 'block truncate font-medium', text: g.person.fullName }),
        h('span', { className: 'block truncate text-xs text-muted-foreground', text: `${g.what.label} · granted by ${g.grantedBy.fullName} on ${day(g.grantedAt)}` }),
      ]),
      expiry,
      g.canRevoke ? button({ label: 'Revoke', icon: 'x', variant: 'ghost', onClick: () => revoke(g) }) : null,
    ]);
  }

  async function revoke(g) {
    const ok = await confirmDialog({
      title: 'Revoke Grant',
      message: `Revoke ${g.person.fullName}'s production access? It ends now; what they revealed before stays in the offboarding report.`,
      confirmLabel: 'Revoke',
      icon: 'x',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/api/vault/grants/${g.id}`);
      toast('Grant revoked.');
      load();
    } catch (err) {
      toast(err.message || 'Could not revoke the grant.', 'error');
    }
  }

  const actions = [
    can('vault.offboarding') ? button({ label: 'Offboarding Report', icon: 'user-round-x', variant: 'ghost', href: '#vault/offboarding' }) : null,
    canManage ? button({ label: 'Grant Access', icon: 'shield-plus', variant: 'outline', onClick: () => openGrantForm(p, () => load(1)) }) : null,
  ].filter(Boolean);
  holder.replaceChildren(card({ title: 'Production Grants', padded: false, actions, body: [body, pg] }));
  holder.firstChild.dataset.grantsCard = '';
  load(1);
  return holder;
}

/** Grant Production Access: a member, what (a production environment or one of its secrets), an optional last day. */
async function openGrantForm(p, onSaved) {
  let choices;
  try {
    choices = (await api.get(`/api/vault/projects/${p.id}/grant-choices`)).data;
  } catch (err) {
    toast(err.message || 'Could not open Grant Access.', 'error');
    return;
  }
  const expires = wireDateField(textInput({ name: 'expiresOn', placeholder: 'dd/mm/yyyy', inputmode: 'numeric', maxlength: '10' }));
  const form = h('form', { className: 'grid gap-4', novalidate: true, autocomplete: 'off' }, [
    field({ label: 'Member *', hint: 'Only members of the project can be granted.', control: selectInput({ name: 'userId', options: choices.members.map((m) => ({ value: m.id, label: m.fullName })) }) }),
    field({ label: 'Access To *', control: selectInput({ name: 'target', options: choices.targets }) }),
    field({ label: 'Expires On', optional: true, hint: 'Leave empty for no expiry. It can be revoked at any time.', control: expires }),
    !choices.members.length ? h('p', { className: 'rounded-card bg-info-soft px-3.5 py-2.5 text-sm text-info' }, [icon('info', 'icon mr-1 inline'), 'This project has no members to grant: its leads already reach every secret.']) : null,
  ].filter(Boolean));
  const dlg = openDialog({ title: 'Grant Production Access', body: form });
  const save = button({ label: 'Grant Access', icon: 'shield-plus', variant: 'primary', onClick: () => submit() });
  dlg.setFooter([button({ label: 'Cancel', variant: 'outline', onClick: () => dlg.close() }), save]);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });

  async function submit() {
    clearFieldErrors(form);
    const val = (n) => (form.querySelector(`[name="${n}"]`) || {}).value || '';
    const date = parseDisplayDate(val('expiresOn'));
    if (date === null) { setFieldError(form, 'expiresOn', 'Enter a real date (dd/mm/yyyy).'); return; }
    save.disabled = true;
    try {
      await api.post(`/api/vault/projects/${p.id}/grants`, { userId: val('userId'), target: val('target'), expiresOn: date || null });
      dlg.close('saved');
      toast('Production access granted.');
      onSaved();
    } catch (err) {
      save.disabled = false;
      if (err.fields) setFieldErrors(form, err.fields);
      toast(err.message || 'Could not grant access.', 'error');
    }
  }
}
