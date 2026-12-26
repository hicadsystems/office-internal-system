/*
 * The service worker (X1, from CIRERMS). The server sends this file with the version and the file list filled in
 * (src/pwa.js): both change when a file of the app changes, which is how the browser sees a new version.
 *
 * Cached: only the app's own static files (scripts, stylesheet, icons, the mark, the manifest, the offline page), in a
 * cache named for the version. They are stored once, when a version installs, and never while the app is used, so
 * nothing a person opens can end up here.
 * Never cached: /api/ (every list, record, photo, logo, PDF, export and secret is under it). The worker does not
 * answer for anything that is not in its list: the request goes to the network as if there were no worker.
 * Pages: the network first; with no network, offline.html.
 *
 * A new version waits until the person presses Reload in the banner (js/core/pwa.js). Signing out sends SIGN_OUT, and
 * the worker drops anything that is not one of the app's static files. It holds none; this keeps it so.
 */
const VERSION = '__VERSION__';
const PRECACHE = ['__PRECACHE__'];
const PREFIX = 'ois-static-';
const CACHE = PREFIX + VERSION;
const OFFLINE = '/offline.html';
const FILES = new Set(PRECACHE);
const NEVER = /^\/api(\/|$)|\.(pdf|xlsx|csv)$/i;

self.addEventListener('install', (event) => {
  // 'reload' passes over the browser's own cache, which may still hold the version before (static files last an hour)
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

/** Signing out: other caches go, and so does any entry that is not a static file. A version waiting keeps its files. */
async function clearHeld() {
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX)) {
      await caches.delete(name);
      continue;
    }
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      const { pathname } = new URL(request.url);
      if (NEVER.test(pathname) || (name === CACHE && !FILES.has(pathname))) await cache.delete(request);
    }
  }
}

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'SIGN_OUT') {
    event.waitUntil(clearHeld().finally(() => { if (event.ports[0]) event.ports[0].postMessage('done'); }));
  }
});

const cached = (pathname) => caches.open(CACHE).then((cache) => cache.match(pathname));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || NEVER.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await cached(OFFLINE)) || Response.error()));
  } else if (FILES.has(url.pathname)) {
    event.respondWith(cached(url.pathname).then((hit) => hit || fetch(request)));
  }
});
