/*
 * rail: the desktop sidebar. Logo and name, the areas and their modules (the
 * current one highlighted, Soon badges), and the account menu at its foot.
 * It folds to icons (remembered per browser); folded, each item's name shows
 * in a tooltip just below the pointer. Redrawing keeps its scroll place and
 * brings the current item into view if it is not.
 *
 * The menu folds by itself below FOLD_BELOW px (owner, 10/12/2026; docs/design/
 * demo/02-shell.js is the standard). Wider, the person's own toggle decides and
 * is remembered. Narrower, it is an icon rail unless they open it, and opening
 * it lays it over the page (the rail keeps its icon width in the row, so the
 * page neither moves nor squeezes); a choice, Esc or a click on the page closes
 * it, and that opening is not remembered. 1000 px = the 240 px menu leaves the
 * page 760 px, the width the phone layout stops at. The phone has its own drawer.
 *
 *   renderRail(info)      draw for a page (info from nav.describe)
 *   isFolded()            what is drawn now (folded icons, not overlay)
 *   toggleRail()          the person's toggle: fold/unfold wide, open/close narrow
 *   closeRailOverlay()    close the opened menu (narrow only)
 *   holdFold(on)          fold a wide screen's menu for a while, not remembered (the guide's panel beside the page)
 */
import { AREAS } from '../core/nav.js';
import { moduleVisible, moduleHref, homeHref } from '../core/access.js';
import { icon } from '../core/icons.js';
import { cx, h } from '../ui/html.js';
import { attachMenu } from '../ui/menu.js';
import { avatar } from '../ui/avatar.js';
import { accountItems, getUser, roleLabel } from './session.js';

const KEY = 'ois.rail.folded';
export const FOLD_BELOW = 1000;
const media = window.matchMedia(`(max-width: ${FOLD_BELOW - 1}px)`);
let folded = false;          // the person's own choice, remembered, for wide screens
let held = false;            // folded for a while, to make room beside the page
let open = false;            // narrow screens: opened over the page, not remembered
try { folded = window.localStorage.getItem(KEY) === '1'; } catch (_) { folded = false; }
let lastInfo = null;
let drawn = false;           // the first draw does not animate the width
const listeners = new Set();

const narrow = () => media.matches;
/** What is drawn now: icons only, or the whole menu. */
export const isFolded = () => (narrow() ? !open : folded || held);
/** Called when the drawn state changes (the toggle button's label follows it). */
export const onRailChange = (fn) => { listeners.add(fn); };
function changed() {
  hideTip();
  if (lastInfo) renderRail(lastInfo);
  listeners.forEach((fn) => fn());
}

export function toggleRail() {
  if (narrow()) open = !open;
  else {
    folded = !isFolded();
    held = false;
    try { window.localStorage.setItem(KEY, folded ? '1' : '0'); } catch (_) { /* private mode: not remembered */ }
  }
  changed();
}

export function holdFold(on) {
  if (held === on) return;
  held = on;
  changed();
}

export function closeRailOverlay() {
  if (narrow() && open) { open = false; changed(); }
}

media.addEventListener('change', () => { open = false; changed(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && narrow() && open && !e.defaultPrevented) closeRailOverlay(); });

// ---- tooltip just below the pointer (folded rail only) ----
let tip = null;
function tipEl() {
  if (!tip) {
    tip = h('div', { role: 'tooltip', className: 'pointer-events-none fixed z-[60] hidden whitespace-nowrap rounded-ctl bg-foreground px-2 py-1 text-xs font-medium text-background shadow-pop' });
    document.body.appendChild(tip);
  }
  return tip;
}
function showTip(text, x, y) {
  const t = tipEl();
  t.textContent = text;
  t.classList.remove('hidden');
  const w = t.offsetWidth;
  const left = Math.max(8, Math.min(x - 6, window.innerWidth - w - 8));
  const top = Math.min(y + 20, window.innerHeight - t.offsetHeight - 8);
  t.style.left = `${left}px`;
  t.style.top = `${top}px`;
}
function hideTip() {
  if (tip) tip.classList.add('hidden');
}

function bindTips(rail) {
  if (rail.dataset.tips) return;
  rail.dataset.tips = '1';
  rail.addEventListener('pointermove', (e) => {
    const item = isFolded() && e.target.closest('[data-tip]');
    if (item) showTip(item.dataset.tip, e.clientX, e.clientY);
    else hideTip();
  });
  rail.addEventListener('pointerleave', hideTip);
  rail.addEventListener('focusin', (e) => {
    const item = isFolded() && e.target.closest('[data-tip]');
    if (!item) return;
    const r = item.getBoundingClientRect();
    showTip(item.dataset.tip, r.left + r.width / 2, r.top + r.height / 2);
  });
  rail.addEventListener('focusout', hideTip);
  rail.addEventListener('click', hideTip);
}

export function renderRail(info) {
  lastInfo = info;
  const rail = document.getElementById('rail');
  if (!rail) return;
  const c = isFolded();
  const overlay = narrow() && open;
  const current = info && info.module ? info.module.key : null;
  const before = rail.querySelector('[data-rail-scroll]');
  const kept = before ? before.scrollTop : 0;
  const user = getUser() || {};

  // the aside holds the row's width (icons when narrow); the panel inside is the menu, laid over the page when opened
  rail.className = cx('relative flex-none phone:hidden', drawn && 'transition-all', narrow() || c ? 'w-rail-collapsed' : 'w-rail');
  drawn = true;

  const brand = h('a', { href: `#${homeHref() || 'dashboard'}`, className: cx('flex flex-none items-center gap-2.5 pb-3 pt-4', c ? 'justify-center px-0' : 'px-3.5'), 'aria-label': 'OIS Home', dataset: { tip: 'Dashboard' } }, [
    h('img', { src: '/assets/logo.svg', alt: '', className: 'h-11 w-11 flex-none drop-shadow-md' }),
    c ? null : h('span', { className: 'min-w-0 leading-tight' }, [
      h('b', { className: 'block text-base font-bold tracking-wide', text: 'OIS' }),
      h('span', { className: 'block text-2xs text-sidebar-muted', text: 'Office Internal System' }),
    ]),
  ]);

  const scroll = h('nav', { 'aria-label': 'Modules', className: 'ois-scroll flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2.5 pb-3', dataset: { railScroll: '' } });
  AREAS.forEach((area) => {
    // only the modules the person may open (core/access.js); an area with none is left out
    const modules = area.modules.filter(moduleVisible);
    if (!modules.length) return;
    scroll.appendChild(h('div', { className: cx('text-2xs font-semibold uppercase tracking-widest text-sidebar-muted', c ? 'mx-2 mb-1.5 mt-3 h-px bg-sidebar-border' : 'px-2 pb-1.5 pt-4'), 'aria-hidden': c ? 'true' : undefined, text: c ? '' : area.label }));
    modules.forEach((m) => {
      const on = m.key === current;
      const href = `#${moduleHref(m)}`;
      scroll.appendChild(h('a', {
        href,
        'aria-current': on ? 'page' : undefined,
        'aria-label': c ? (m.soon ? `${m.label} (Soon)` : m.label) : undefined,
        dataset: { tip: m.soon ? `${m.label} · Soon` : m.label, module: m.key },
        className: cx(
          'relative flex min-h-10 items-center gap-3 rounded-ctl px-2.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-foreground/60',
          c && 'justify-center',
          on ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground shadow-md shadow-black/10' : m.soon ? 'text-sidebar-foreground/70 hover:bg-sidebar-hover' : 'text-sidebar-foreground hover:bg-sidebar-hover'
        ),
      }, [
        icon(m.icon, 'icon h-[18px] w-[18px]'),
        c ? null : h('span', { className: 'min-w-0 flex-1 leading-snug', text: m.label }),
        m.soon && !c ? h('span', { className: 'rounded-full bg-sidebar-hover px-2 py-0.5 text-2xs font-semibold text-sidebar-foreground', text: 'Soon' }) : null,
      ]));
    });
  });

  const accountBtn = h('button', {
    type: 'button',
    className: cx('flex w-full items-center gap-2.5 rounded-ctl p-1 text-left hover:bg-sidebar-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-foreground/60', c && 'justify-center'),
    'aria-label': c ? `Account: ${user.username || ''}` : 'Account',
    dataset: { tip: user.fullName || user.username || 'Account' },
  }, [
    avatar({ person: user, size: 'sm', className: '!bg-none bg-sidebar-accent text-sidebar-accent-foreground shadow-none ring-0' }),
    c ? null : h('span', { className: 'min-w-0 flex-1 leading-tight' }, [
      h('b', { className: 'block truncate text-sm font-semibold', text: user.username || '' }),
      h('span', { className: 'block truncate text-2xs text-sidebar-muted', text: roleLabel(user) }),
    ]),
    c ? null : icon('chevron-up', 'icon text-sidebar-muted'),
  ]);
  attachMenu(accountBtn, accountItems, { variant: 'account', placement: 'top', align: 'start', width: 'w-56', title: user.fullName || 'Account', subtitle: `${user.username || ''} · ${roleLabel(user)}` });

  const scrim = overlay ? h('div', { className: 'fixed inset-0 z-30 bg-scrim', dataset: { railScrim: '' } }) : null;
  scrim?.addEventListener('click', closeRailOverlay);
  const panel = h('div', { className: cx('flex h-full flex-col bg-gradient-to-b from-sidebar to-sidebar-deep text-sidebar-foreground', overlay ? 'absolute inset-y-0 left-0 z-40 w-rail shadow-pop' : 'w-full'), dataset: { railPanel: '' } }, [
    brand, scroll, h('div', { className: 'relative flex-none border-t border-sidebar-border p-2.5' }, accountBtn),
  ]);
  // a choice in the opened menu closes it (the same page chosen again fires no route change)
  panel.addEventListener('click', (e) => { if (overlay && e.target.closest('a[href]')) setTimeout(closeRailOverlay, 0); });
  rail.replaceChildren(...(scrim ? [scrim, panel] : [panel]));
  bindTips(rail);

  // keep the scroll place, then bring the current item into view if it is not
  scroll.scrollTop = kept;
  const cur = scroll.querySelector('[aria-current="page"]');
  if (cur) {
    const b = scroll.getBoundingClientRect();
    const r = cur.getBoundingClientRect();
    if (r.top < b.top) scroll.scrollTop -= b.top - r.top + 12;
    else if (r.bottom > b.bottom) scroll.scrollTop += r.bottom - b.bottom + 12;
  }
}
