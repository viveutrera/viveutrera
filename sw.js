/* global self, caches, fetch, URL, MessageChannel, setTimeout, clearTimeout */

const CACHE_NAME = 'vive-utrera-shell-v7';
const APP_SHELL = [
  '/',
  '/preview/',
  '/manifest.webmanifest',
  '/brand/pwa-icon-192.png?v=20261023-2',
  '/brand/pwa-icon-512.png?v=20261023-2',
  '/brand/pwa-icon-180.png?v=20261023-2',
  '/brand/logo-cascos.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('vive-utrera-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never infer the responding host from offline or previously cached metadata.
  if (url.pathname.endsWith('/hosting-info.json') || url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.status === 404) return caches.match('/preview/').then((cached) => cached || response);
          return response;
        })
        .catch(() => caches.match('/preview/'))
    );
    return;
  }

  // Revalidate install metadata; cache-first would keep an old manifest indefinitely.
  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(request).then(async (response) => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      }).catch(() => caches.match(request))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (!response || response.status !== 200) return response;
      const copy = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      return response;
    }))
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    const data = event.data?.json();
    if (data && typeof data === 'object') payload = data;
  } catch {
    // Always display a notification even when an older sender provides a different payload.
  }

  const title = pushText(payload.title, 100) || 'Vive Utrera';
  const actions = (Array.isArray(payload.actions) ? payload.actions.slice(0, 2) : [])
    .filter((entry) => entry && typeof entry.action === 'string' && /^open-[01]$/.test(entry.action) && pushText(entry.title, 32));
  const options = {
    body: pushText(payload.body, 320) || 'Hay novedades en Vive Utrera.',
    icon: pushUrl(payload.icon, 'asset') || new URL('brand/pwa-icon-192.png', self.registration.scope).href,
    image: pushUrl(payload.image, 'asset') || undefined,
    tag: pushText(payload.notification_id, 160) || undefined,
    actions: actions.map((entry) => ({ action: entry.action, title: pushText(entry.title, 32) })),
    data: {
      url: payload.url,
      destinations: Object.fromEntries(actions.map((entry) => [entry.action, entry.url]))
    }
  };

  event.waitUntil(self.registration.showNotification(title, options).catch(() => {
    // Fall back to the basic native notification if an optional feature is rejected.
    return self.registration.showNotification(title, { body: options.body, icon: options.icon, tag: options.tag, data: options.data });
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data;
  const actionUrl = /^open-[01]$/.test(event.action) ? data?.destinations?.[event.action] : undefined;
  const destination = pushUrl(actionUrl || data?.url) || new URL('preview/', self.registration.scope).href;
  event.waitUntil(openPushDestination(destination));
});

function pushText(value, length) {
  return typeof value === 'string' ? value.trim().slice(0, length) : '';
}

function pushUrl(value, kind = 'destination') {
  if (typeof value !== 'string' || value.length > 360 || !/^\/(?!\/)/.test(value) || /[\\\s]/.test(value)) return null;
  const path = value.split(/[?#]/, 1)[0];
  const routes = kind === 'asset' ? /^\/(?:brand|media|images)\// :
    /^\/(?:$|(?:preview|colaboradores|donativos|tours|rutas|guia|blog)(?:\/|$))/;
  if (!routes.test(path) || !/^\/[a-zA-Z0-9_.~/-]*$/.test(path) || /(?:^|\/)\.{1,2}(?:\/|$)/.test(path)) return null;
  return new URL(value.slice(1), self.registration.scope).href;
}

async function openPushDestination(destination) {
  const scope = new URL(self.registration.scope);
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const eligible = clients.filter((client) => {
    const current = new URL(client.url);
    if (current.origin !== scope.origin || !current.pathname.startsWith(scope.pathname)) return false;
    return Boolean(pushUrl('/' + current.pathname.slice(scope.pathname.length)));
  });
  const standalone = await Promise.all(eligible.map(isStandaloneClient));
  if (await focusPushWindow(eligible.filter((_, index) => standalone[index]), destination)) return;

  // With no installed window open, the browser may launch the app for this URL.
  try {
    await self.clients.openWindow(destination);
  } catch {
    await focusPushWindow(eligible.filter((_, index) => !standalone[index]), destination);
  }
}

function isStandaloneClient(client) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const finish = (standalone) => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(standalone);
    };
    const timeout = setTimeout(() => finish(false), 350);
    channel.port1.onmessage = (event) => finish(event.data === true);
    try {
      client.postMessage({ type: 'viveutrera:display-mode' }, [channel.port2]);
    } catch {
      channel.port2.close();
      finish(false);
    }
  });
}

async function focusPushWindow(clients, destination) {
  for (const client of clients) {
    try {
      const windowClient = new URL(client.url).href === destination ? client : await client.navigate(destination);
      if (windowClient) {
        await windowClient.focus();
        return true;
      }
    } catch {
      // The window might have closed while being selected.
    }
  }
  return false;
}
