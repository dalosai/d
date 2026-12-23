/* Lightweight PWA shell cache. API routes always use the network. */

const CACHE_NAME = 'cryptoarm-shell-v1';

/** @type {readonly string[]} */
const SHELL_ASSETS = ['./', './index.html'];

/** @type {readonly string[]} */
const CACHE_FIRST_ICONS = [
  'pwa-192.png',
  'pwa-512.png',
  'pwa-maskable-512.png',
  'apple-touch-icon.png',
  'favicon.svg',
];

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

/**
 * @param {URL} url
 * @param {string} name
 */
function pathnameEndsWithFile(url, name) {
  const { pathname } = url;
  return pathname === `/${name}` || pathname.endsWith(`/${name}`);
}

/**
 * @param {URL} url
 */
function isHashedAsset(url) {
  return url.pathname.includes('/assets/');
}

/**
 * @param {URL} url
 */
function isCacheFirstIcon(url) {
  return CACHE_FIRST_ICONS.some((name) => pathnameEndsWithFile(url, name));
}

/**
 * @param {URL} url
 * @param {Request} request
 */
function isNetworkFirstDocument(url, request) {
  if (request.mode === 'navigate') {
    return true;
  }
  if (pathnameEndsWithFile(url, 'index.html')) {
    return true;
  }
  if (pathnameEndsWithFile(url, 'manifest.webmanifest')) {
    return true;
  }
  return false;
}

/**
 * @param {Request} request
 */
async function offlineNavigateFallback(request) {
  const cached =
    (await caches.match('./index.html')) ??
    (await caches.match('index.html')) ??
    (await caches.match(request)) ??
    (await caches.match('./'));
  if (cached) {
    return cached;
  }
  throw new Error('Offline and no cached shell');
}

/**
 * @param {Request} request
 */
async function networkFirstDocument(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) {
      return cached;
    }
    if (request.mode === 'navigate') {
      return offlineNavigateFallback(request);
    }
    throw error;
  }
}

/**
 * @param {Request} request
 */
async function cacheFirstAsset(request) {
  const cached = await caches.match(request);
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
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

  if (pathnameEndsWithFile(url, 'sw.js')) {
    event.respondWith(fetch(request));
    return;
  }

  if (isNetworkFirstDocument(url, request)) {
    event.respondWith(networkFirstDocument(request));
    return;
  }

  if (isHashedAsset(url) || isCacheFirstIcon(url)) {
    event.respondWith(cacheFirstAsset(request));
    return;
  }

  event.respondWith(fetch(request));
});
