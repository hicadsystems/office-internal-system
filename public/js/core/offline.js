/*
 * offline: what shows when there is no network (X1).
 *
 *   startOfflineBanner({ onBack })   the app's amber banner (#offline-banner in app.html, as the demo): it shows while
 *                                    the browser is offline and goes when the network returns. Retry asks the server
 *                                    now; not reached, a toast says so. onBack({ asked }) runs when the connection is
 *                                    back, asked: true from Retry, so the app may draw the page again.
 *
 * On offline.html, which the service worker shows when a page cannot be opened, this file runs Try Again, and opens the
 * page by itself once the server answers (nothing can be half typed there). It asks every few seconds, because the
 * browser says it is online again only when the device was offline, not when the server alone was out of reach.
 */
import { api } from './api.js';
import { toast } from '../ui/toast.js';

export function startOfflineBanner({ onBack } = {}) {
  const banner = document.getElementById('offline-banner');
  if (!banner) return;
  const retry = banner.querySelector('button');
  const show = (on) => {
    banner.classList.toggle('hidden', !on);
    banner.classList.toggle('flex', on);
  };
  window.addEventListener('offline', () => show(true));
  window.addEventListener('online', () => { show(false); onBack?.({ asked: false }); });
  if (navigator.onLine === false) show(true);

  retry.addEventListener('click', async () => {
    retry.disabled = true;
    try {
      await api.get('/api/health');
      show(false);
      toast('Connected again.');
      onBack?.({ asked: true });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      retry.disabled = false;
    }
  });
}

const ASK_EVERY_MS = 4000;
const tryAgain = document.getElementById('try-again');
if (tryAgain) {
  const reload = () => window.location.reload();
  tryAgain.addEventListener('click', reload);
  window.addEventListener('online', reload);
  setInterval(() => {
    if (document.hidden) return;
    // any answer means the server is there
    api.get('/api/health').then(reload, (err) => { if (err.code !== 'NETWORK') reload(); });
  }, ASK_EVERY_MS);
}
