/*
 * vault-offboarding (vault.offboarding): the Offboarding Report, drawn to the demo (docs/design/demo/50-vault.js,
 * viewOffboarding).
 *
 *   mountOffboarding(outlet, { info, query })   (#vault/offboarding, ?user=<id> picks the person) when someone leaves:
 *                                               every secret they revealed (from the Audit Trail's REVEAL rows), with
 *                                               where it lives, the last reveal and whether it was rotated since (green
 *                                               "Yes" with its date, or red "No: change it"), 10 a page. Print is D3's
 *                                               offboarding checklist in the app's preview; Export is the same rows as
 *                                               Excel (not in the demo: the brief asks for it, owner 17/12/2026)
 *
 * Never a value: labels and scopes only.
 */
import { api, downloadFile } from '../core/api.js';
import { h, cx } from '../ui/html.js';
import { CARD, TH } from '../ui/classes.js';
import { pageHeader } from '../ui/page-header.js';
import { button } from '../ui/button.js';
import { card } from '../ui/card.js';
import { pill } from '../ui/pill.js';
import { pager } from '../ui/pager.js';
import { emptyState } from '../ui/empty-state.js';
import { field, selectInput } from '../ui/field.js';
import { toast } from '../ui/toast.js';
import { openPdfPreview } from '../ui/pdf-preview.js';
import { day } from './vault-common.js';

const pad = (n) => String(n).padStart(2, '0');
const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${day(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export async function mountOffboarding(outlet, { info, query = {} } = {}) {
  const people = (await api.get('/api/vault/offboarding/people')).data;
  let who = people.find((p) => String(p.id) === String(query.user)) || people.find((p) => !p.active) || people[0] || null;

  const print = button({
    label: 'Print', icon: 'printer', variant: 'blue',
    onClick: () => who && openPdfPreview({ url: `/api/vault/offboarding/print?userId=${who.id}`, title: `Offboarding Checklist: ${who.fullName}`, filename: `OIS_offboarding_${who.username}.pdf` }),
  });
  const exportBtn = button({
    label: 'Export', icon: 'file-spreadsheet', variant: 'outline',
    onClick: async () => {
      if (!who) return;
      try {
        await downloadFile(`/api/vault/offboarding/export?userId=${who.id}`, `OIS_offboarding_${who.username}.xlsx`);
      } catch (err) {
        toast(err.message || 'Could not export the report.', 'error');
      }
    },
  });
  const header = pageHeader({ title: info ? info.title : 'Offboarding Report', subtitle: info ? info.subtitle : '', actions: [print, exportBtn] });

  const select = selectInput({
    name: 'person',
    options: people.map((p) => ({ value: p.id, label: `${p.fullName} (${p.username})${p.active ? '' : ', inactive'}` })),
    value: who ? who.id : '',
    placeholder: null,
  });
  const picker = card({
    className: 'mb-4',
    body: h('div', { className: 'flex flex-wrap items-end gap-3' }, [
      field({ label: 'Person', className: 'w-full desk:w-96', control: select }),
      button({ label: 'Show', icon: 'search', variant: 'primary', onClick: () => show() }),
    ]),
  });

  const body = h('div');
  const pg = pager({ meta: { page: 1, pageSize: 10, total: 0, totalPages: 1 }, onPage: (n) => load(n) });
  const section = h('section', { className: cx(CARD, 'overflow-hidden'), dataset: { offboarding: '' } }, [body, pg]);

  function show() {
    const v = (picker.querySelector('[name="person"]') || {}).value;
    who = people.find((p) => String(p.id) === String(v)) || who;
    if (who) history.replaceState(null, '', `#vault/offboarding?user=${who.id}`);
    load(1);
  }

  const sincePill = (r, phone) => (r.rotatedSince
    ? pill(phone ? 'Rotated since' : `Yes, ${day(r.lastRotatedAt)}`, 'success', 'check')
    : pill(phone ? 'Not rotated: change it' : 'No: change it', 'error', 'triangle-alert'));
  const labelOf = (r) => (r.secret.wipedAt ? `${r.secret.label} (wiped)` : r.secret.label);

  async function load(n) {
    if (!who) {
      body.replaceChildren(emptyState({ icon: 'user-round-x', title: 'Nobody to Report On' }));
      return;
    }
    try {
      const r = await api.get(`/api/vault/offboarding?userId=${who.id}&page=${n}`);
      pg.update(r.meta);
      pg.classList.toggle('hidden', r.meta.totalPages <= 1);
      if (!r.data.length) {
        body.replaceChildren(emptyState({ icon: 'shield-check', title: 'Nothing to Change', text: `${who.fullName} has revealed no secret.` }));
        return;
      }
      body.replaceChildren(
        h('table', { className: 'w-full table-fixed text-sm phone:hidden' }, [
          h('thead', {}, h('tr', {}, [
            h('th', { className: cx(TH, 'w-[36%]'), text: 'Secret' }),
            h('th', { className: cx(TH, 'w-[26%]'), text: 'Scope' }),
            h('th', { className: cx(TH, 'w-[16%]'), text: 'Last Revealed' }),
            h('th', { className: cx(TH, 'w-[22%]'), text: 'Rotated Since' }),
          ])),
          h('tbody', {}, r.data.map((x) => h('tr', { className: 'border-t border-border', dataset: { revealed: x.secret.label } }, [
            h('td', { className: cx('truncate px-4 py-3 font-medium', x.secret.wipedAt && 'text-muted-foreground line-through'), text: labelOf(x) }),
            h('td', { className: 'truncate px-4 py-3 text-muted-foreground', text: x.secret.scope.label }),
            h('td', { className: 'px-4 py-3', text: when(x.lastRevealedAt) }),
            h('td', { className: 'px-4 py-3' }, sincePill(x, false)),
          ]))),
        ]),
        h('ul', { className: 'divide-y divide-border/70 desk:hidden' }, r.data.map((x) => h('li', { className: 'px-4 py-3' }, [
          h('b', { className: cx('block truncate text-sm', x.secret.wipedAt && 'text-muted-foreground line-through'), text: labelOf(x) }),
          h('span', { className: 'block truncate text-xs text-muted-foreground', text: `${x.secret.scope.label} · revealed ${day(x.lastRevealedAt)}` }),
          h('span', { className: 'mt-1.5 block' }, sincePill(x, true)),
        ]))),
      );
    } catch (err) {
      body.replaceChildren(emptyState({ icon: 'wifi-off', title: 'Could Not Load', text: err.message || 'The report could not be loaded.' }));
    }
  }

  outlet.replaceChildren(
    header,
    picker,
    section,
    h('p', { className: 'mt-3 text-sm text-muted-foreground', text: 'Built from the Audit Trail\'s REVEAL rows. Never a value: Print gives the checklist with a tick column.' }),
  );
  await load(1);
  return null;
}
