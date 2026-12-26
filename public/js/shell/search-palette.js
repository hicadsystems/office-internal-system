/*
 * search palette (Ctrl K, Cmd K on a Mac; the top bar's and the phone
 * header's search buttons). Finds screens (from core/nav.js, Soon modules
 * included) and, from 2 characters, records from the server (WP5, GET
 * /api/search): projects, clients, servers by name or IP (with what runs on
 * them), environments and repos by URL, and domains, only those the person may
 * view, never anything from the vault. Two groups, as the demo: Screens, then
 * Records. A record's row opens its record; a project's and an environment's
 * row shows the project's avatar (its logo when it has one). Arrow keys move,
 * Enter opens, Esc closes.
 *
 * Desktop: a dialog near the top of the window. Phones: full screen.
 *
 *   openPalette()   (registered with core/search.js setSearchHandler by the shell)
 */
import { AREAS } from '../core/nav.js';
import { moduleVisible, moduleHref, visibleTabs, can } from '../core/access.js';
import { api } from '../core/api.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import { formatDisplayDate } from '../core/dates.js';
import { h, cx, fill } from '../ui/html.js';
import { emptyState } from '../ui/empty-state.js';
import { pillClass } from '../ui/pill.js';
import { avatar } from '../ui/avatar.js';

// the server's search needs 2 characters (src/modules/search); it searches only what these screens show
const MIN_RECORD_QUERY = 2;
const RECORD_SCREENS = ['projects.list', 'projects.clients', 'hosting.servers', 'projects.environments', 'hosting.domains', 'tasks.board', 'tasks.list'];
const mayFindRecords = () => RECORD_SCREENS.some((s) => can(s, 'view'));
const noScheme = (url) => String(url || '').replace(/^https?:\/\//i, '');

// a record from GET /api/search as a palette row: its label, the line under it, where it opens, and its icon or avatar
function recordItem(r) {
  switch (r.kind) {
    case 'project':
      return { label: r.label, sub: `Project${r.client ? ` · ${r.client}` : ''}`, href: `projects/${r.id}`, project: r.project };
    case 'client':
      return { label: r.label, sub: 'Client', href: `clients?open=${r.id}`, icon: 'building-2' };
    case 'server':
      return {
        label: r.label,
        sub: `Server · ${r.address}${r.runs ? ` · runs ${r.runs.join(', ') || 'nothing'}` : ''}`,
        href: `servers/${r.id}`,
        icon: 'server',
      };
    case 'environment':
      return {
        label: noScheme(r.label),
        sub: `${r.type} · ${r.project.name} · on ${r.server.name}${r.lifecycle === 'decommissioned' ? ' · Decommissioned' : ''}`,
        href: `projects/${r.project.id}/environments`,
        project: r.project,
      };
    case 'domain':
      return { label: r.label, sub: `Domain${r.expiryDate ? ` · expires ${formatDisplayDate(r.expiryDate)}` : ''}`, href: `domains?open=${r.id}`, icon: 'globe' };
    case 'repo':
      return { label: noScheme(r.label), sub: `Repo · ${r.project.name}`, href: `projects/${r.project.id}/repos`, icon: 'git-branch' };
    case 'task':
      // WP8: a task by its key or title; it opens in its dialog over the task list
      return { label: `${r.key} ${r.label}`, sub: `Task · ${r.project.name} · ${r.status}`, href: `tasks/list?open=${r.id}`, project: r.project };
    default:
      return null;
  }
}

// the screens the person may open (core/access.js)
function screens() {
  const out = [];
  AREAS.forEach((area) => area.modules.filter(moduleVisible).forEach((m) => {
    if (m.tabs && m.tabs.length) {
      visibleTabs(m).forEach((t) => out.push({ label: `${m.short} · ${t.label}`, words: `${m.label} ${t.label}`, href: t.route, icon: t.icon || m.icon }));
    } else {
      out.push({ label: m.label, words: `${m.label} ${m.short}`, href: moduleHref(m), icon: m.icon, soon: !!m.soon });
    }
  }));
  // the guide is for everyone (G1)
  out.push({ label: 'User Guide', words: 'user guide help manual how to instructions', href: 'guide', icon: 'book-open' });
  return out;
}

let open = null;

export function openPalette() {
  if (open) { open.input.focus(); return; }
  const all = screens();
  let items = [];
  let at = 0;
  const lastFocus = document.activeElement;
  // the records found for `records.q` (null while none are asked for); one request at a time, the newest wins
  let records = { q: '', list: null, failed: false };
  let timer = null;
  let asked = 0;

  const input = h('input', {
    type: 'text',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: mayFindRecords() ? 'Search projects, clients, repos, URLs, domains, server IPs' : 'Search screens',
    'aria-label': 'Search',
    role: 'combobox',
    'aria-expanded': 'true',
    'aria-controls': 'palette-results',
    className: 'h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground',
  });
  const results = h('div', { id: 'palette-results', role: 'listbox', className: 'min-h-0 flex-1 overflow-y-auto p-2' });
  const closeBtn = h('button', { type: 'button', className: 'inline-flex h-tap w-tap items-center justify-center text-muted-foreground desk:hidden', 'aria-label': 'Close' }, icon('x', 'icon h-5 w-5'));
  const panel = h('div', {
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Search',
    className: 'pointer-events-auto flex max-h-full w-full flex-col overflow-hidden bg-popover text-popover-foreground shadow-pop desk:max-w-xl desk:rounded-dialog phone:h-full',
  }, [
    h('div', { className: 'flex flex-none items-center gap-2 border-b border-border px-4' }, [
      icon('search', 'icon h-5 w-5 text-muted-foreground'),
      input,
      closeBtn,
      h('kbd', { className: 'rounded border border-border px-1.5 py-0.5 text-2xs font-semibold text-muted-foreground phone:hidden', text: 'Esc' }),
    ]),
    results,
  ]);
  const scrim = h('div', { className: 'absolute inset-0 bg-scrim backdrop-blur-sm' });
  const overlay = h('div', { className: 'fixed inset-0 z-[60]' }, [
    scrim,
    h('div', { className: 'pointer-events-none absolute inset-0 flex justify-center desk:items-start desk:p-6 desk:pt-24' }, panel),
  ]);

  function close() {
    if (!open) return;
    open = null;
    clearTimeout(timer);
    asked += 1;
    overlay.remove();
    document.querySelectorAll('[data-shell]').forEach((n) => { n.inert = false; });
    document.removeEventListener('keydown', onKey, true);
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  }

  function activate(item) {
    if (!item) return;
    close();
    if (item.run) item.run();
    else navigate(`#${item.href}`);
  }

  // asks the server for the records matching the box (after a short pause in typing), then draws again
  function findRecords() {
    clearTimeout(timer);
    const q = input.value.trim();
    if (!mayFindRecords() || q.length < MIN_RECORD_QUERY) {
      records = { q: '', list: null, failed: false };
      return;
    }
    if (records.q === q) return;
    records = { q, list: null, failed: false };
    const mine = ++asked;
    timer = setTimeout(async () => {
      try {
        const res = await api.get(`/api/search?q=${encodeURIComponent(q)}`);
        if (mine !== asked || !open) return;
        records = { q, list: (res.data.results || []).map(recordItem).filter(Boolean), failed: false };
      } catch (_) {
        if (mine !== asked || !open) return;
        records = { q, list: [], failed: true };
      }
      draw();
    }, 180);
  }

  function draw() {
    const typed = input.value.trim();
    const q = typed.toLowerCase();
    // one character: the records need two, so the palette says so (as the demo)
    if (mayFindRecords() && typed.length > 0 && typed.length < MIN_RECORD_QUERY) {
      items = [];
      input.removeAttribute('aria-activedescendant');
      fill(results, h('p', { className: 'px-3 py-6 text-center text-sm text-muted-foreground', text: 'Type 2 characters or more: a project, a client, a repo or environment URL, a domain, a server\'s name or IP.' }));
      return;
    }
    const found = all.filter((s) => !q || `${s.label} ${s.words}`.toLowerCase().includes(q)).slice(0, q ? 6 : 5);
    const recs = records.q === typed && records.list ? records.list : [];
    const groups = [['Screens', found], ['Records', recs]].filter(([, list]) => list.length);
    items = groups.flatMap(([, list]) => list);
    at = Math.max(0, Math.min(at, items.length - 1));
    const waiting = mayFindRecords() && typed.length >= MIN_RECORD_QUERY && !(records.q === typed && records.list);
    if (!items.length) {
      input.removeAttribute('aria-activedescendant');
      if (waiting) {
        fill(results, h('p', { className: 'px-3 py-6 text-center text-sm text-muted-foreground', dataset: { searching: '' }, text: 'Searching...' }));
        return;
      }
      fill(results, records.failed
        ? emptyState({ icon: 'circle-alert', title: 'Search Failed', text: 'The records could not be searched. Try again.' })
        : emptyState({ icon: 'search', title: 'Nothing Matches', text: mayFindRecords() ? 'Try a project, a client, a domain or a server\'s IP.' : 'Try another screen name.' }));
      return;
    }
    let n = -1;
    fill(results, groups.map(([label, list]) => h('div', { role: 'group', 'aria-label': label }, [
      h('div', { className: 'px-2 pb-1 pt-2 text-2xs font-semibold uppercase tracking-widest text-muted-foreground', text: label }),
      ...list.map((it) => {
        n += 1;
        const i = n;
        const on = i === at;
        return h('a', {
          id: `palette-item-${i}`,
          href: it.href ? `#${it.href}` : '#',
          role: 'option',
          'aria-selected': String(on),
          className: cx('flex items-center gap-3 rounded-ctl px-2 py-2 text-sm', on ? 'bg-secondary/10' : 'hover:bg-subtle'),
          onClick: (e) => { e.preventDefault(); activate(it); },
          onMousemove: () => { if (at !== i) { at = i; paintActive(); } },
        }, [
          it.project
            ? avatar({ project: it.project, size: 'xs' })
            : h('span', { className: 'flex h-8 w-8 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground' }, icon(it.icon)),
          h('span', { className: 'min-w-0 flex-1' }, [
            h('b', { className: 'block truncate font-medium', text: it.label }),
            it.sub ? h('span', { className: 'block truncate text-xs text-muted-foreground', text: it.sub }) : null,
          ]),
          it.soon ? h('span', { className: pillClass('neutral'), text: 'Soon' }) : null,
          h('span', { className: cx('text-muted-foreground', !on && 'invisible'), dataset: { arrow: '' } }, icon('chevron-right')),
        ]);
      }),
    ])));
    paintActive();
  }

  function paintActive() {
    results.querySelectorAll('[role="option"]').forEach((a, i) => {
      const on = i === at;
      a.setAttribute('aria-selected', String(on));
      a.classList.toggle('bg-secondary/10', on);
      a.classList.toggle('hover:bg-subtle', !on);
      const arrow = a.querySelector('[data-arrow]');
      if (arrow) arrow.classList.toggle('invisible', !on);
      if (on) { a.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', a.id); }
    });
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (items.length) { at = (at + 1) % items.length; paintActive(); } }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { at = (at - 1 + items.length) % items.length; paintActive(); } }
    else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); activate(items[at]); }
    else if (e.key === 'Tab') { e.preventDefault(); input.focus(); }
  }

  input.addEventListener('input', () => {
    at = 0;
    findRecords();
    draw();
  });
  scrim.addEventListener('click', close);
  closeBtn.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);

  document.body.appendChild(overlay);
  document.querySelectorAll('[data-shell]').forEach((n) => { n.inert = true; });
  open = { input, close };
  // focus at once, so keys typed straight after Ctrl K land in the box
  input.focus();
  draw();
}

export function closePalette() {
  if (open) open.close();
}
