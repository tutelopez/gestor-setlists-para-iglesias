const CACHE_NAME = 'ipc-setlists-v10';
// The logo opens from the saved copy: if an image changes, raise the number in CACHE_NAME
const LOGO_FILES = ['/logo.webp', '/logo-192.png', '/badge-96.png'];
const APP_FILES = [...LOGO_FILES, '/manifest.webmanifest'];
// With a very weak signal, open the saved app instead of waiting on a blank screen
const NAVIGATION_TIMEOUT_MS = 4000;
// Firebase checks the session before showing anything, and by itself waits 30 to 60 seconds.
// When this check fails it keeps the person signed in
const SESSION_CHECK_TIMEOUT_MS = 6000;

function isSessionCheck(url) {
  return (
    url.pathname.endsWith('/accounts:lookup') || url.hostname === 'securetoken.googleapis.com'
  );
}

// The page is saved only after the files it needs, so the saved app is always complete
async function savePage(res) {
  const cache = await caches.open(CACHE_NAME);
  const html = await res.clone().text();
  const assets = [...html.matchAll(/"(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  for (const asset of assets) {
    if (!(await cache.match(asset))) await cache.add(asset);
  }
  await cache.put('/index.html', res);
  for (const req of await cache.keys()) {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith('/assets/') && !assets.includes(pathname)) await cache.delete(req);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(APP_FILES);
      const page = await fetch('/index.html', { cache: 'no-cache' });
      if (!page.ok) throw new Error('The app could not be saved');
      await savePage(page);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method === 'POST' && isSessionCheck(url)) {
    event.respondWith(
      Promise.race([
        fetch(req),
        new Promise((resolve) =>
          setTimeout(() => resolve(Response.error()), SESSION_CHECK_TIMEOUT_MS)
        ),
      ])
    );
    return;
  }
  if (req.method !== 'GET') return;
  // The app looking for a new version: a saved answer would be wrong
  if (req.cache === 'no-store') return;
  // Only cache same-origin static assets; let Firebase/APIs go straight to network
  if (url.origin !== self.location.origin) return;
  // 40 MB that the voice recognizer already saves on its own
  if (url.pathname.startsWith('/voz/modelo')) return;

  if (req.mode === 'navigate') {
    const fromServer = fetch(req).then((res) => {
      if (res.status >= 500) throw new Error('Server down');
      return res;
    });
    event.waitUntil(
      fromServer
        .then((res) => {
          if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
            return savePage(res.clone());
          }
        })
        .catch(() => {})
    );
    event.respondWith(
      (async () => {
        const saved = await caches.match('/index.html');
        if (!saved) return fetch(req);
        const timeout = new Promise((resolve) =>
          setTimeout(() => resolve(saved), NAVIGATION_TIMEOUT_MS)
        );
        return Promise.race([fromServer.catch(() => saved), timeout]);
      })()
    );
    return;
  }

  // Files in /assets/ change name with every version, so a saved one is never old
  if (url.pathname.startsWith('/assets/') || LOGO_FILES.includes(url.pathname)) {
    event.respondWith(caches.match(req).then((saved) => saved || fetch(req)));
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.status >= 500) throw new Error('Server down');
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(async () => (await caches.match(req)) || Response.error())
  );
});

// Background Push Notification handler (FCM / Web Push)
self.addEventListener('push', (event) => {
  let payload = { title: 'Iglesia Puerta del Cielo', body: 'Nueva actualización en tu setlist', url: '/' };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        title: parsed.notification?.title || parsed.title || payload.title,
        body: parsed.notification?.body || parsed.body || payload.body,
        url: parsed.data?.url || parsed.url || '/',
      };
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/logo-192.png',
      badge: '/badge-96.png',
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate?.(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

