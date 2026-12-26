/*
 * Back to Guide (G1): when a step on the guide's page sends the reader to a screen, a chip stays at the bottom of that
 * screen, and of the next ones, and returns to the same step (as the demo). It goes when it is pressed, when the guide
 * is opened again, or when the person goes home to the Dashboard.
 *
 *   keepGuidePlace(href)   called as the reader presses a link to a screen: '#guide/<part>?step=N'
 *   showGuideBack(path)    the shell calls it for every page
 */
import { icon } from '../core/icons.js';
import { h } from '../ui/html.js';

let place = null;
let chip = null;
let justLeft = false; // the page about to open is the one the guide's link named

export function keepGuidePlace(href) {
  place = href;
  justLeft = true;
}

export function showGuideBack(path) {
  const first = justLeft;
  justLeft = false;
  if (/^guide(\/|$)/.test(path || '') || (path === 'dashboard' && !first)) place = null;
  if (chip) { chip.remove(); chip = null; }
  if (!place) return;
  chip = h('a', {
    href: place,
    className: 'fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-gradient-to-r from-brand-fill to-brand-deep px-4 py-2 text-sm font-semibold text-on-fill shadow-lg ring-1 ring-on-fill/20 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/30 phone:bottom-24 phone:h-tap',
    dataset: { guideBack: '' },
  }, [icon('arrow-left'), 'Back to Guide']);
  document.getElementById('shell').appendChild(chip);
}
