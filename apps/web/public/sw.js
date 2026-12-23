/* Lightweight PWA shell cache. API routes always use the network. */

const CACHE_NAME = 'cryptoarm-shell-v1';

/** @type {readonly string[]} */
const SHELL_ASSETS = ['./', './index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

/**
 * @param {URL} url
 */
function isApiRequest(url) {
  return url.pathname.includes('/api/') || url.pathname.endsWith('/api');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isApiRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(request).then((response) => {
        if (!response.ok || response.type === 'opaque') {
          return response;
        }
        const contentType = response.headers.get('content-type') ?? '';
        const isDocument = request.mode === 'navigate' || contentType.includes('text/html');
        const isStatic =
          contentType.includes('javascript') ||
          contentType.includes('css') ||
          contentType.includes('font') ||
          contentType.includes('image') ||
          contentType.includes('manifest');
        if (isDocument || isStatic) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});
