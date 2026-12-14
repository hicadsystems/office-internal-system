/*
 * hosting-common: what the hosting screens share (WP4), drawn to the demo (docs/design/demo/01-kit.js, expiryPill;
 * demo/30-hosting.js).
 *
 *   daysUntil(iso)              whole days from today (the browser's) to a YYYY-MM-DD date; negative when past
 *   expiryPill(iso)             green beyond 30 days (shows the date), amber within 30, red within 7 or past
 *                               ("Expired 10 days ago"): they match the 30 and 7 day reminders. "N/A" without a date
 *   envTypePill(type)           an environment's type in its colour
 *   lifecyclePill(lifecycle)    Active (green) or Decommissioned (muted)
 *   tileIcon(name)              the demo's muted square with an icon, a server's or a domain's card avatar
 *   printRenewals({ within })   the Renewals Report (D3's renewals-report) in the app's preview
 *   noScheme(url)               the URL without http:// or https://
 */
import { formatDisplayDate } from '../core/dates.js';
import { icon } from '../core/icons.js';
import { h } from '../ui/html.js';
import { pill } from '../ui/pill.js';
import { openPdfPreview } from '../ui/pdf-preview.js';

export const noScheme = (url) => String(url || '').replace(/^https?:\/\//i, '');

export function daysUntil(isoDate) {
  if (!isoDate) return null;
  const [y, m, d] = String(isoDate).slice(0, 10).split('-').map(Number);
  const now = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

export function expiryPill(isoDate) {
  if (!isoDate) return pill('N/A', 'muted');
  const n = daysUntil(isoDate);
  const unit = (x) => `${x} ${x === 1 ? 'day' : 'days'}`;
  if (n < 0) return pill(`Expired ${unit(-n)} ago`, 'error', 'triangle-alert');
  if (n <= 7) return pill(n === 0 ? 'Expires today' : `${unit(n)} left`, 'error', 'clock');
  if (n <= 30) return pill(`${unit(n)} left`, 'warning', 'clock');
  return pill(formatDisplayDate(isoDate), 'success');
}

export const envTypePill = (type) => pill(type.name, type.color || 'neutral');

export const lifecyclePill = (lifecycle) => (lifecycle === 'decommissioned' ? pill('Decommissioned', 'muted') : pill('Active', 'success'));

export const tileIcon = (name) => h('span', { className: 'flex h-10 w-10 flex-none items-center justify-center rounded-ctl bg-muted text-muted-foreground' }, icon(name));

export function printRenewals({ within = 90 } = {}) {
  return openPdfPreview({ url: `/api/hosting/renewals/print?within=${encodeURIComponent(within)}`, title: 'Renewals Report', filename: 'OIS_renewals.pdf' });
}
