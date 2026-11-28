const APP_CACHE = 'cinema-archive-shell-v5';
const POSTER_CACHE = 'cinema-poster-cache-v4';
const POSTER_LIMIT = 1600;
const SCOPE_PATH = new URL(self.registration.scope).pathname;

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name =>
      (name.startsWith('cinema-archive-shell-') && name !== APP_CACHE) ||
      (name.startsWith('cinema-poster-cache-') && name !== POSTER_CACHE) ||
      name.startsWith('cinema-poster-meta-') ||
      name === 'cinema-synopsis-catalog-v1'
    ).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function trimPosterCache(cache) {
  const keys = await cache.keys();
  const excess = keys.length - POSTER_LIMIT;
  if (excess > 0) await Promise.all(keys.slice(0, excess).map(key => cache.delete(key)));
}

async function posterResponse(request) {
  const cache = await caches.open(POSTER_CACHE);
  const cached = await cache.match(request.url, { ignoreVary: true });
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok && (response.type === 'opaque' || /^image\//i.test(response.headers.get('content-type') || ''))) {
      await cache.put(request.url, response.clone());
      await trimPosterCache(cache);
    }
    return response;
  } catch (error) {
    const stale = cached || await cache.match(request.url, { ignoreVary: true });
    if (stale) return stale;
    throw error;
  }
}

async function appAssetResponse(request) {
  const cache = await caches.open(APP_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function storeCurrentData(cache, request, response) {
  const currentUrl = new URL(request.url);
  const keys = await cache.keys();
  const obsolete = keys.filter(key => {
    const oldUrl = new URL(key.url);
    return oldUrl.pathname === currentUrl.pathname && oldUrl.search !== currentUrl.search;
  });
  if (obsolete.length) await Promise.all(obsolete.map(key => cache.delete(key)));
  await cache.put(request, response.clone());
}

function dataResponse(request, event) {
  const cachePromise = caches.open(APP_CACHE);
  const cachedPromise = cachePromise.then(cache => cache.match(request));
  const networkPromise = cachePromise.then(cache =>
    fetch(request, { cache: 'no-cache' }).then(async response => {
      if (response.ok) await storeCurrentData(cache, request, response);
      return response;
    })
  );

  // Return a saved catalogue/story chunk immediately, while refreshing it
  // in the background. Versioned URLs prevent stale build data from matching.
  event.waitUntil(networkPromise.catch(() => undefined));
  return cachedPromise.then(cached => cached || networkPromise);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.destination === 'image' && url.protocol === 'https:') {
    event.respondWith(posterResponse(request));
    return;
  }

  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
  if (url.pathname.includes('/data/')) {
    event.respondWith(dataResponse(request, event));
    return;
  }

  if (request.destination === 'script' || request.destination === 'style' ||
      request.destination === 'font' || url.pathname.includes('/assets/')) {
    event.respondWith(appAssetResponse(request));
    return;
  }

  if (request.destination === 'document') {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      try {
        const response = await fetch(request, { cache: 'no-cache' });
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (error) {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw error;
      }
    })());
  }
});
