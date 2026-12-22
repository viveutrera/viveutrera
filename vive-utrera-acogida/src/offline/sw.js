/* global self, caches, fetch, URL */
const prefix = 'vive-utrera-acogida-shell-';
const cacheName = prefix + '__CACHE_VERSION__';
const shellUrls = JSON.parse('__SHELL_URLS__');
const home = shellUrls[0];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(shellUrls)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(prefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  const path = request.mode === 'navigate' && url.pathname === home ? home : url.pathname;
  if (!shellUrls.includes(path)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(path)) ?? fetch(request);
  })());
});
