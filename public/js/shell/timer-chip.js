/*
 * timer chip (WP10): the running timer in the desktop top bar, on every page, as D4 drew it (docs/design/demo/02-shell.js,
 * timerChip): a green chip with the time elapsed and the task, opening My Time. Only the start is kept on the server
 * (/api/time/timer); the page counts from it, corrected by the server's clock, and nothing runs on the server.
 *
 *   startTimerChip()       reads the person's timer once the shell is drawn (and again when the tab comes back)
 *   setTimer(timer)        after Start or Stop (null): redraws the chip and tells the pages ('ois:timer' on document)
 *   currentTimer()         the running timer, or null
 *   elapsedMinutes(timer)  whole minutes since it started (rounded down, as the clock shows)
 *   clockText(timer)       h:mm, as the chip and My Time show it
 *   timerClock(timer, className)   a node that keeps showing clockText while the timer runs
 */
import { api } from '../core/api.js';
import { can } from '../core/access.js';
import { icon } from '../core/icons.js';
import { h } from '../ui/html.js';

let current = null; // { timer, offset }: offset = the server's clock minus the device's, in ms
let ticking = null;

export const currentTimer = () => (current ? current.timer : null);

export function elapsedMinutes(timer = currentTimer()) {
  if (!timer) return 0;
  const offset = current && current.timer === timer ? current.offset : 0;
  return Math.max(0, Math.floor((Date.now() + offset - Date.parse(timer.startedAt)) / 60000));
}

export function clockText(timer = currentTimer()) {
  const m = elapsedMinutes(timer);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** A node showing the time elapsed, kept current while the timer runs. */
export function timerClock(timer, className = '') {
  return h('span', { className, dataset: { timerClock: '' }, text: clockText(timer) });
}

function tick() {
  const t = currentTimer();
  document.querySelectorAll('[data-timer-clock]').forEach((el) => { el.textContent = t ? clockText(t) : '0:00'; });
}

function draw() {
  const slot = document.getElementById('timer-chip');
  const t = currentTimer();
  if (slot) {
    slot.replaceChildren(t ? h('a', {
      href: '#time/mine',
      className: 'inline-flex h-8 flex-none items-center gap-1.5 rounded-full bg-success-soft px-3 text-xs font-semibold text-success ring-1 ring-success/30',
      title: 'The timer is running',
      dataset: { timerChip: '' },
    }, [
      icon('timer'),
      timerClock(t),
      t.task ? h('span', { className: 'hidden font-normal 2xl:inline', text: t.task.key }) : null,
    ]) : '');
  }
  clearInterval(ticking);
  ticking = t ? setInterval(tick, 1000) : null;
}

export function setTimer(timer) {
  current = timer ? { timer, offset: timer.now ? Date.parse(timer.now) - Date.now() : 0 } : null;
  draw();
  document.dispatchEvent(new CustomEvent('ois:timer', { detail: { timer: currentTimer() } }));
}

async function refresh() {
  if (!can('time.mine', 'view')) return;
  try {
    setTimer((await api.get('/api/time/timer')).data);
  } catch (_) { /* the chip stays as it was */ }
}

export function startTimerChip() {
  refresh();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
}
