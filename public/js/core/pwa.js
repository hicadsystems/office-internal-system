/*
 * pwa: the Office Internal System as an installed app (X1, from CIRERMS): the service worker (public/sw.js), the
 * update banner and the browser's offer to install. Both pages load it.
 *
 *   canInstall()      true while the browser offers to install the app and it is not installed (Download App shows)
 *   promptInstall()   asks the browser to show its install question
 *   clearHeld()       signing out: the worker drops anything that is not one of the app's static files
 *
 * The update banner ("A new version of the Office Internal System is ready.", as the demo) offers Reload and Later. The
 * app never reloads itself: Reload moves this tab to the new version, and another open tab, which may hold something
 * half typed, stays as it is with its own banner. Later hides the banner until the app is opened again.
 */
import { h } from '../ui/html.js';
import { icon } from './icons.js';

const CHECK_EVERY_MS = 60 * 1000;
let offer = null;

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // the account menu offers it instead
  offer = event;
});
window.addEventListener('appinstalled', () => { offer = null; });

export const canInstall = () => !!offer && !standalone();

export async function promptInstall() {
  if (!offer) return;
  const asked = offer;
  offer = null; // an offer can be used once
  asked.prompt();
  try { await asked.userChoice; } catch (_) { /* closed without a choice */ }
}

export async function clearHeld() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !reg.active) return;
    await new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = resolve;
      setTimeout(resolve, 1500); // signing out never waits longer than this
      reg.active.postMessage({ type: 'SIGN_OUT' }, [port2]);
    });
  } catch (_) {
    // no worker to ask: it holds nothing of the person's either way
  }
}

const BANNER_BTN = 'inline-flex h-8 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-on-fill/60 phone:h-tap';

function showUpdateBanner(worker) {
  document.getElementById('update-banner')?.remove();
  const reload = h('button', {
    type: 'button',
    className: `${BANNER_BTN} gap-1.5 bg-on-fill/15 px-3 font-semibold ring-1 ring-on-fill/30 hover:bg-on-fill/25 disabled:opacity-60`,
    onClick: () => {
      reload.disabled = true;
      // another tab may have moved to the new version already: then there is nothing to wait for
      if (worker.state !== 'installed') { window.location.reload(); return; }
      navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
      worker.postMessage({ type: 'SKIP_WAITING' });
    },
  }, [icon('refresh-cw'), 'Reload']);
  const banner = h('div', {
    id: 'update-banner',
    role: 'status',
    className: 'fixed inset-x-0 top-0 z-[65] flex items-center justify-center gap-3 bg-gradient-to-r from-brand-fill to-brand-deep px-4 py-2 text-sm text-on-fill shadow-md phone:flex-wrap phone:gap-2',
  }, [
    icon('sparkles'),
    h('span', { text: 'A new version of the Office Internal System is ready.' }),
    reload,
    h('button', { type: 'button', className: `${BANNER_BTN} w-8 justify-center hover:bg-on-fill/15 phone:w-tap`, 'aria-label': 'Later', onClick: () => banner.remove() }, icon('x')),
  ]);
  document.body.appendChild(banner);
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return; // the app works without one (an http:// address other than localhost)
  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const watch = (worker) => worker && worker.addEventListener('statechange', () => {
      // the very first install is not an update: no older version is running
      if (worker.state === 'installed' && reg.active) showUpdateBanner(worker);
    });
    if (reg.waiting && reg.active) showUpdateBanner(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));

    // an app left open looks for a new version when it comes back to the front or another page is opened
    let looked = Date.now();
    const look = () => {
      if (document.hidden || Date.now() - looked < CHECK_EVERY_MS) return;
      looked = Date.now();
      reg.update().catch(() => { /* offline: the next look finds it */ });
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('hashchange', look);
  } catch (_) {
    // the app works without a worker
  }
}

registerServiceWorker();
