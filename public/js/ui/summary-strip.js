/*
 * summary strip: the two to four figures that open a page, on one surface, never separate cards (WP11;
 * docs/design/components.md, Summary strip). A dashboard's tiles stay statTile.
 *
 *   summaryStrip([{ label: 'Outstanding', value: 'NGN 60,680.00', tone: 'text-error' }, ...])
 *     value   text or a node; tone an optional text colour token class
 *   strip.update(items)   the same strip with new figures
 *
 * Side by side with a hairline between on a desktop; on a phone each figure is a label-and-value row inside the surface.
 */
import { cx, h } from './html.js';
import { CARD } from './classes.js';

const COLS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4' };

export function summaryStrip(items = []) {
  const el = h('section', { 'aria-label': 'Summary', dataset: { summaryStrip: '' } });
  el.update = (list) => {
    el.className = cx(CARD, 'mb-4 grid divide-x divide-border/60 phone:mb-3 phone:grid-cols-1 phone:divide-x-0 phone:divide-y', COLS[list.length] || COLS[4]);
    el.replaceChildren(...list.map(({ label, value, tone = '' }) => h('div', { className: 'flex min-w-0 flex-col gap-1 px-4 py-3 phone:flex-row phone:items-baseline phone:justify-between phone:gap-3 phone:py-2.5' }, [
      h('p', { className: 'text-2xs font-semibold uppercase tracking-wider text-muted-foreground', text: label }),
      h('p', { className: cx('min-w-0 whitespace-nowrap text-xl font-bold tabular-nums phone:text-base', tone) }, value),
    ])));
  };
  el.update(items);
  return el;
}
