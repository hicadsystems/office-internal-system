'use strict';
/*
 * The layout rules (owner, 09/12/2026): text never stretches vertically, and nothing is cut off or scrolls sideways.
 *
 * `layoutProblems` runs inside the page (it has no outside references, so Playwright can serialise it). It looks at
 * what is on screen now, in `main` and in an open dialog, and returns a list of problems, empty when the layout holds:
 *   - a word broken in the middle across lines (a column too narrow for its own words: "Trac / ker");
 *   - text set in a sliver: three or more lines averaging under 9 characters a line;
 *   - money, a pill or a button label cut off (clipped by its cell or its card);
 *   - the page, or a dialog, scrolling sideways, or the demo bar or theme button reaching past the window.
 * A cell that ends in an ellipsis on purpose (`truncate`) is fine when it holds only text. The cure is never to let the
 * words break: give the main text column room and fold or hide the secondary columns on a phone (`phone:hidden`, the
 * detail as small text under the main one). See docs/design/components.md, "Lists and tables on a phone".
 *
 *   in a walkthrough:  const t = require('./helpers');  check(await t.layoutOk(page), 'layout holds', ...)
 *   in the demo:       npm run layout:check
 */
function layoutProblems() {
  const out = [];
  const seen = new Set();
  const add = (msg) => { if (!seen.has(msg)) { seen.add(msg); out.push(msg); } };
  const doc = document.documentElement;
  // the page scrolls sideways when something of the app reaches past the right edge
  if (doc.scrollWidth > doc.clientWidth + 1 && [...document.body.querySelectorAll('*')].some((e) => !e.closest('.sr-only') && e.offsetParent !== null && e.getBoundingClientRect().right > doc.clientWidth + 1 && !e.closest('[class*="overflow-x-auto"], .scrollbar-none'))) add('the page scrolls sideways');
  // the top bar's own controls (the demo bar, the theme button) stay inside the window: a clipped page never scrolls, so
  // the test above cannot see them pushed out
  for (const el of document.querySelectorAll('#demo-bar *, [data-theme-toggle]')) {
    const r = el.getBoundingClientRect();
    if (el.offsetParent !== null && r.width > 0 && (r.right > doc.clientWidth + 1 || r.left < -1)) add(`the top bar reaches past the window: "${(el.getAttribute('aria-label') || el.textContent).trim().slice(0, 30)}"`);
  }
  const roots = [...document.querySelectorAll('#app-main, #page, #overlay-root [role="dialog"], #dialog')].filter((r) => r.offsetParent !== null || getComputedStyle(r).position === 'fixed');
  const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  for (const root of roots) {
    if (root.id === 'dialog-body' || root.matches('[role="dialog"], #dialog')) {
      const body = root.querySelector('#dialog-body') || root;
      if (body.scrollWidth > body.clientWidth + 1) add('a dialog scrolls sideways');
    }
    // 1. words broken across lines, and text in a sliver
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || !visible(el) || el.closest('.sr-only, script, style, select, textarea, input, svg')) continue;
      const text = node.nodeValue;
      const re = /[A-Za-z]{4,}/g;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        // a word that the text itself continues with a hyphen or slash may wrap there: only whole letter runs count
        const before = text[m.index - 1];
        const after = text[m.index + m[0].length];
        if (/[-/@.]/.test(before || '') || /[-/@.]/.test(after || '')) continue;
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        // Chrome lists some rects twice (ellipsised text): a word is broken only when its pieces sit on different lines
        const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top / 4)));
        if (tops.size > 1) add(`a word is broken across lines: "${m[0]}" in <${el.tagName.toLowerCase()}> "${text.trim().slice(0, 40)}"`);
      }
      // the lines this text is set in: the distinct rows its pieces sit on (a table cell's own height says nothing)
      const own = text.trim();
      range.selectNodeContents(node);
      const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top / 4))).size;
      if (own.length >= 18 && lines >= 3 && own.length / lines < 9) add(`text stretches vertically (${lines} lines of about ${Math.round(own.length / lines)} characters): "${own.slice(0, 40)}"`);
    }
    // 2. money, pills and buttons cut off
    for (const el of root.querySelectorAll('.tabular-nums, [class*="rounded-full"], button, a, th')) {
      if (!visible(el) || el.closest('.sr-only')) continue;
      const cs = getComputedStyle(el);
      // text that ends in an ellipsis on purpose is fine; money and pills never may
      if (el.matches('.truncate') && !el.querySelector('.tabular-nums, [class*="rounded-full"]') && !el.matches('.tabular-nums')) continue;
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'visible') add(`cut off: "${el.textContent.trim().slice(0, 40)}"`);
      for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement) {
        const pcs = getComputedStyle(p);
        if (pcs.overflowX === 'visible') continue;
        const a = el.getBoundingClientRect();
        const b = p.getBoundingClientRect();
        if (a.width > 0 && (a.right > b.right + 1 || a.left < b.left - 1) && !p.matches('.scrollbar-none, #page, #dialog-body, #overlay-root')) { add(`cut off by its container: "${el.textContent.trim().slice(0, 40)}"`); break; }
        if (p.matches('td, th')) continue;
      }
    }
  }
  return out;
}

module.exports = { layoutProblems };
