/*
 * pill: a small rounded status label ("Current", "Soon", a count).
 *
 *   pill(text, tone, icon)  tone: 'success' | 'warning' | 'info' | 'error' | 'brand' | 'muted' | 'neutral' (muted and
 *                           neutral look the same: muted is the Static Tables' colour name); icon: an optional Lucide name
 *                           drawn before the text (the 2FA column's shield), as the demo's kit does
 *   pillClass(tone)         the class string, for HTML templates
 *
 * Same on a phone.
 */
import { h } from './html.js';
import { icon as iconOf } from '../core/icons.js';

const BASE = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-2xs font-semibold';

export const PILL = {
  success: `${BASE} bg-success-soft text-success`,
  warning: `${BASE} bg-warning-soft text-warning`,
  info: `${BASE} bg-info-soft text-info`,
  error: `${BASE} bg-error-soft text-error`,
  brand: `${BASE} bg-brand/10 text-brand`,
  muted: `${BASE} bg-muted text-muted-foreground`,
  neutral: `${BASE} bg-muted text-muted-foreground`,
};

export const pillClass = (tone = 'neutral') => PILL[tone] || PILL.neutral;

export function pill(text, tone = 'neutral', icon = null) {
  if (!icon) return h('span', { className: pillClass(tone), text });
  return h('span', { className: pillClass(tone) }, [iconOf(icon, 'icon h-3 w-3'), String(text)]);
}
