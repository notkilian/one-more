/* OneMore service worker: offline fallback, static asset cache, Web Push. */
const VERSION = 'v2';
const SHELL_CACHE = `onemore-shell-${VERSION}`;
const STATIC_CACHE = `onemore-static-${VERSION}`;
const SHELL_URLS = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('onemore-') && key !== SHELL_CACHE && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls, pose-model downloads or WASM runtime files.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/models/') ||
    url.pathname.startsWith('/wasm/')
  ) {
    return;
  }

  // Page navigations: always try the network so authenticated pages and fresh
  // challenge states are never served stale. Show the offline page on failure.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match('/offline.html');
        if (cached) return cached;
        return new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline · OneMore</title><body style="margin:0;background:#07090c;color:#f3f0e9;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px;text-align:center"><div><h1 style="font-size:2.4rem;margin:0 0 12px">No connection.</h1><p style="color:#8d99a7;max-width:36ch;margin:0 auto 20px;line-height:1.5">OneMore needs the network. Reconnect before the deadline and try again.</p><button onclick="location.reload()" style="background:#f3f0e9;color:#0b0e13;border:0;border-radius:999px;padding:14px 24px;font-weight:600;font-size:1rem">Try again</button></div></body>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        );
      }),
    );
    return;
  }

  // Build assets and icons: network-first with a cache fallback, so a deploy
  // or a dev-server change is picked up immediately and offline reloads still
  // have the last good copy.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) ?? Response.error()),
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'OneMore', body: event.data ? event.data.text() : '' };
  }
  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'OneMore';
  const options = {
    body: typeof payload.body === 'string' ? payload.body : '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: typeof payload.tag === 'string' ? payload.tag : 'onemore-reminder',
    renotify: false,
    data: { url: typeof payload.url === 'string' && payload.url.startsWith('/') ? payload.url : '/dashboard' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = (event.notification.data && event.notification.data.url) || '/dashboard';
  const targetUrl = new URL(targetPath, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        return client.focus().then((focused) => {
          if (focused && 'navigate' in focused && focused.url !== targetUrl) {
            return focused.navigate(targetUrl).catch(() => focused);
          }
          return focused;
        });
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});
