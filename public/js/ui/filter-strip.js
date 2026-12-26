/*
 * filter strip: the line above a list that a dashboard tile opened (?filter=... on the page's address). It names the
 * filter the list is cut by, beside whatever the toolbar's own filters do (WP12; docs/design/demo/26-filters.js).
 *
 *   filterStrip({ name, label, clear, also })
 *     name    the filter, kept as data-filter-strip
 *     label   what the list holds: 'Projects deployed in the last 7 days'
 *     clear   the page without it, for Clear Filter: '#projects'
 *     also    optional { href, label }: another list the same tile counts
 *
 * Same on a phone; the text wraps.
 */
import { h } from './html.js';
import { icon } from '../core/icons.js';

export function filterStrip({ name, label, clear, also = null }) {
  return h('div', {
    className: 'mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card border border-info/30 bg-info-soft px-3.5 py-2.5 text-sm text-info',
    role: 'status',
    dataset: { filterStrip: name },
  }, [
    icon('funnel', 'icon flex-none'),
    h('span', { className: 'min-w-0 flex-1' }, [
      h('b', { text: 'Filtered:' }), ` ${label}`,
      also ? ' · ' : null,
      also ? h('a', { href: also.href, className: 'font-semibold underline', text: also.label }) : null,
    ]),
    h('a', { href: clear, className: 'font-semibold underline', text: 'Clear Filter' }),
  ]);
}
