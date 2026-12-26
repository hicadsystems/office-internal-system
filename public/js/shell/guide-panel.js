/*
 * The guide's panel (G1): Ctrl+H on a desktop opens the User Guide beside the page (#guide-panel in app.html, as the
 * demo), at the section for the page in view, or at the chapters when that page has none. It has its own search, Open
 * Full Guide and a close button; Ctrl+H closes it, and so does Esc while the focus is in it. It is not a dialog: the
 * page beside it stays in use, and the panel follows the person from page to page. A link to a screen pressed inside it
 * opens the screen and leaves the panel at its step, so the steps stay in sight. It never opens on a phone (the account
 * menu's User Guide is a page there), and the guide's own page closes it.
 *
 *   toggleGuidePanel(info)    Ctrl+H; info: the page in view (nav.describe)
 *   showInGuidePanel(info)    the shell calls it for every page
 *
 * The page keeps at least 884 px, so its tables are not cut off: from 1600 px the panel stands beside it and the open
 * menu; from 1366 px the menu folds while the panel is open; narrower, the panel lies over the page's right side.
 */
import { icon } from '../core/icons.js';
import { cx, fill, h } from '../ui/html.js';
import { emptyState } from '../ui/empty-state.js';
import { isPhone } from '../ui/media.js';
import { chapterIcon, failed, guideHref, loadChapter, loadContents, locateAnchor, searchBox, sectionNodes, showAnchor } from '../sections/guide-parts.js';
import { holdFold } from './rail.js';

const BESIDE_MENU = 1600;  // 240 px menu + 416 px panel + 944 px page
const BESIDE_ICONS = 1366; // 66 px folded menu + 416 px panel + 884 px page

let current = null;

const onGuide = (info) => !!info && /^guide(\/|$)/.test(info.path);

function open(info) {
  const root = document.getElementById('guide-panel');
  if (!root || isPhone() || onGuide(info)) return;
  const lastFocus = document.activeElement;
  let page = info;
  let stay = false; // a link in the panel opened the next page: keep the step in sight
  let token = 0;

  const title = h('b', { className: 'min-w-0 flex-1 truncate text-sm' });
  const full = h('a', { href: '#guide', className: 'flex-none rounded-sm text-xs font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15', text: 'Open Full Guide', dataset: { guideFull: '' } });
  const closeBtn = h('button', { type: 'button', className: 'inline-flex h-8 w-8 flex-none items-center justify-center rounded-ctl text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15', 'aria-label': 'Close the guide (Ctrl+H)', onClick: () => close() }, icon('x'));
  const body = h('div', { dataset: { guidePanelBody: '' } });
  const search = searchBox({
    onOpen: (r) => go({ anchor: r.anchor, step: r.step }),
    onChange: (showing) => body.classList.toggle('hidden', showing),
  });
  const scroller = h('div', { className: 'min-h-0 flex-1 overflow-y-auto px-5 py-4 text-sm leading-relaxed' }, [
    h('div', { className: 'mb-4' }, search.el),
    search.results,
    body,
    h('p', { className: 'mt-5 rounded-card bg-info-soft px-3 py-2.5 text-info' }, [icon('info', 'icon mr-1 inline'), 'Ctrl+H closes this panel.']),
  ]);

  function fit() {
    if (isPhone()) { close(); return; }
    const w = window.innerWidth;
    holdFold(w >= BESIDE_ICONS && w < BESIDE_MENU);
    root.className = cx(
      'flex w-[26rem] flex-none flex-col border-l border-border/60 backdrop-blur-xl',
      w < BESIDE_ICONS ? 'fixed inset-y-0 right-0 z-30 bg-background shadow-pop' : 'bg-background/90'
    );
  }

  function heading() {
    title.textContent = page ? `User Guide: ${page.title}` : 'User Guide';
  }

  const ctx = (chapter) => ({
    chapter,
    onScreen: () => { stay = true; },
    onSection: (to, e) => { e.preventDefault(); go({ anchor: to }); },
  });

  function drawChapters(chapters, note) {
    full.setAttribute('href', '#guide');
    if (!chapters.length) { fill(body, emptyState({ icon: 'book-open', title: 'Nothing in the Guide Yet', text: 'No part of the guide is written for your role yet.' })); return; }
    fill(body, [
      note ? h('p', { className: 'mb-4 text-muted-foreground', text: note }) : null,
      h('nav', { 'aria-label': 'Guide contents', className: 'space-y-4' }, chapters.map((c) => h('div', {}, [
        h('p', { className: 'flex items-center gap-2 font-semibold' }, [icon(chapterIcon(c), 'icon flex-none text-brand'), h('span', { text: c.title })]),
        h('ul', { className: 'mt-1 space-y-0.5' }, c.sections.map((s) => h('li', {}, h('a', {
          href: guideHref(s.slug),
          className: 'flex items-center gap-2 rounded-ctl px-2.5 py-2 hover:bg-subtle focus-visible:bg-subtle focus-visible:outline-none',
          onClick: (e) => { e.preventDefault(); go({ anchor: s.slug }); },
        }, [h('span', { className: 'min-w-0 flex-1', text: s.title }), icon('chevron-right', 'icon flex-none text-muted-foreground')])))),
      ]))),
    ]);
  }

  /** At a section, a task or a step; with none, at the section for the page in view, else at the chapters. */
  async function go({ anchor, step, contents = false } = {}) {
    const mine = ++token;
    search.clear();
    try {
      const chapters = await loadContents();
      let at = anchor;
      if (!at && !contents && page) at = (chapters.flatMap((c) => c.sections).find((s) => s.screen === page.screen) || {}).slug;
      const chapter = at ? await loadChapter(await locateAnchor(at)) : null;
      if (mine !== token || !current) return;
      const section = chapter && chapter.sections.find((s) => s.slug === at || s.tasks.some((t) => t.slug === at));
      if (!section) {
        drawChapters(chapters, contents ? '' : 'This page has no part of its own in the guide. Here is what the guide holds.');
        scroller.scrollTop = 0;
        return;
      }
      full.setAttribute('href', guideHref(at, step));
      fill(body, [
        h('button', { type: 'button', className: 'mb-3 inline-flex h-8 items-center gap-1.5 rounded-ctl px-2 font-medium text-secondary hover:bg-secondary/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/15', onClick: () => go({ contents: true }) }, [icon('arrow-left'), 'All Chapters']),
        sectionNodes(section, ctx(chapter), { titleClass: 'text-base font-semibold', taskClass: 'text-sm font-semibold' }),
      ]);
      scroller.scrollTop = 0;
      if (at !== section.slug || step) requestAnimationFrame(() => showAnchor(body, at, step));
    } catch (err) {
      if (mine === token && current) fill(body, failed(err));
    }
  }

  function close() {
    if (!current) return;
    current = null;
    window.removeEventListener('resize', fit);
    root.removeEventListener('keydown', onKey);
    const hadFocus = root.contains(document.activeElement);
    root.className = 'hidden';
    root.replaceChildren();
    holdFold(false);
    if (hadFocus && lastFocus && lastFocus.isConnected && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  function onKey(e) {
    if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close(); }
  }

  /** The person moved to another page. */
  function follow(next) {
    if (onGuide(next)) { close(); return; }
    const same = page && next && page.screen === next.screen;
    page = next;
    heading();
    if (!stay && !same) go();
    stay = false;
  }

  current = { close, follow };
  heading();
  fill(root, [
    h('div', { className: 'flex flex-none items-center gap-2 border-b border-border/60 px-4 py-3' }, [icon('book-open', 'icon flex-none text-brand'), title, full, closeBtn]),
    scroller,
  ]);
  root.addEventListener('keydown', onKey);
  window.addEventListener('resize', fit);
  fit();
  search.input.focus();
  go();
}

export function toggleGuidePanel(info) {
  if (current) current.close();
  else open(info);
}

export function showInGuidePanel(info) {
  if (current) current.follow(info);
}
