const APP_CACHE = 'cinema-archive-shell-v5';
const IMAGE_WORKER_ORIGIN = "https://cinema-archive.islamnew2040.workers.dev";
const LEGACY_IMAGE_WORKER_ORIGIN = 'https://cinema-archive.islamnew2040.workers.dev';
// Keep the existing poster cache generation so already-downloaded posters remain instant.
const POSTER_CACHE = 'cinema-poster-cache-v3';
const META_CACHE = 'cinema-poster-meta-v3';
// Synopsis, plot, detailed facts and award ledgers have their own persistent cache.
const SYNOPSIS_CACHE = 'cinema-archive-synopsis-v1';
const POSTER_LIMIT = 2000;
const TRIM_TARGET = 1850;
const APP_ASSET_LIMIT = 128;
const APP_ASSET_TRIM_TARGET = 96;
const META_TOUCH_INTERVAL = 6 * 60 * 60 * 1000;
// Keep instant cached fallback, but check for a newer deployed shell after a short interval.
const DOCUMENT_CACHE_TIME_HEADER = 'X-Cinema-Archive-Cache-Time';
const DOCUMENT_REVALIDATE_AFTER_MS = 10 * 1000;
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const metaTouchTimes = new Map();

const TRUSTED_HOSTS = new Set([
  'images.metahub.space',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'image.tmdb.org',
  'static.tvmaze.com',
  'upload.wikimedia.org',
  'images.contentstack.io',
  'd32qys9a6wm9no.cloudfront.net'
]);

function trustedSourceUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash &&
      (TRUSTED_HOSTS.has(host) || host.endsWith('.mzstatic.com') || host.endsWith('.contentstack.io'));
  } catch {
    return false;
  }
}

function isImageWorkerUrl(url) {
  return (url.origin === IMAGE_WORKER_ORIGIN || url.origin === LEGACY_IMAGE_WORKER_ORIGIN) &&
    url.pathname === '/image';
}

function trustedPosterUrl(value) {
  try {
    const url = new URL(value);
    if (isImageWorkerUrl(url)) {
      const source = url.searchParams.get('url');
      const size = url.searchParams.get('size');
      const format = url.searchParams.get('format') || 'auto';
      return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash &&
        ['card', 'retina'].includes(size) &&
        ['auto', 'webp', 'avif', 'jpeg'].includes(format) &&
        trustedSourceUrl(source);
    }
    return trustedSourceUrl(value);
  } catch {
    return false;
  }
}

function metaKey(url) {
  return new URL('__poster_cache_meta__?url=' + encodeURIComponent(url), self.registration.scope).href;
}

function cacheablePosterResponse(response) {
  // All callers validate the URL against TRUSTED_HOSTS first. Opaque image
  // responses are safe to cache here even when a CDN does not expose CORS.
  return !!response && (response.type === 'opaque' ||
    (response.ok && response.type !== 'error' &&
      /^image\//i.test(response.headers.get('content-type') || '')));
}

async function savePosterMeta(metaCache, url, savedAt = Date.now(), lastUsed = Date.now()) {
  metaTouchTimes.set(url, lastUsed);
  if (metaTouchTimes.size > POSTER_LIMIT * 2) {
    const cutoff = Date.now() - META_TOUCH_INTERVAL * 2;
    for (const [key, touched] of metaTouchTimes) {
      if (touched < cutoff) metaTouchTimes.delete(key);
    }
    if (metaTouchTimes.size > POSTER_LIMIT * 2) {
      metaTouchTimes.delete(metaTouchTimes.keys().next().value);
    }
  }
  try {
    await metaCache.put(metaKey(url), new Response(JSON.stringify({ savedAt, lastUsed }), {
      headers: { 'content-type': 'application/json' }
    }));
    return true;
  } catch {
    return false;
  }
}

async function trimPosterCache(cache, metaCache) {
  const keys = await cache.keys();
  if (keys.length <= POSTER_LIMIT) return;
  const excess = keys.length - TRIM_TARGET;
  if (excess <= 0) return;
  const entries = await Promise.all(keys.map(async key => {
    let meta = null;
    try { meta = await metaCache.match(metaKey(key.url)).then(response => response?.json()); } catch {}
    return { key, lastUsed: Number(meta?.lastUsed) || Number(meta?.savedAt) || 0 };
  }));
  entries.sort((a, b) => a.lastUsed - b.lastUsed);
  await Promise.all(entries.slice(0, excess).map(async entry => {
    await cache.delete(entry.key);
    await metaCache.delete(metaKey(entry.key.url));
  }));
}

async function cachedPoster(cache, url) {
  const response = await cache.match(url, { ignoreVary: true });
  if (!response) return null;
  const now = Date.now();
  const lastTouch = metaTouchTimes.get(url) || 0;
  let maintenance = Promise.resolve();
  if (now - lastTouch >= META_TOUCH_INTERVAL) {
    metaTouchTimes.set(url, now);
    maintenance = (async () => {
      const metaCache = await caches.open(META_CACHE);
      await savePosterMeta(metaCache, url, now, now);
    })().catch(() => {});
  }
  return { response, maintenance };
}

// Previous versions stored transformed posters under Worker URLs. The current
// UI requests the trusted CDN URL directly, so index old proxy entries once and
// promote their already-downloaded bytes to the direct key before going online.
let legacyPosterLookupTask = null;

async function legacyPosterLookup(cache) {
  if (!legacyPosterLookupTask) {
    legacyPosterLookupTask = (async () => {
      const lookup = new Map();
      for (const request of await cache.keys()) {
        let proxy;
        try { proxy = new URL(request.url); } catch { continue; }
        if (!proxy.hostname.toLowerCase().endsWith('.workers.dev') ||
            proxy.pathname !== '/image') continue;
        const source = proxy.searchParams.get('url');
        const size = proxy.searchParams.get('size');
        if (!source || !['card', 'retina'].includes(size) || !trustedSourceUrl(source)) continue;
        let directKey;
        try { directKey = new URL(source).href; } catch { continue; }
        const candidates = lookup.get(directKey) || [];
        // Prefer the sharper cached version when both variants exist.
        if (size === 'retina') candidates.unshift(proxy.href);
        else candidates.push(proxy.href);
        lookup.set(directKey, candidates);
      }
      return lookup;
    })().catch(() => new Map());
  }
  return legacyPosterLookupTask;
}

async function promoteLegacyPoster(cache, metaCache, url) {
  let directKey;
  try { directKey = new URL(url).href; } catch { return null; }
  const lookup = await legacyPosterLookup(cache);
  const candidates = lookup.get(directKey) || [];
  for (const legacyUrl of candidates) {
    const response = await cache.match(legacyUrl, { ignoreVary: true });
    if (!cacheablePosterResponse(response)) continue;
    try {
      await cache.put(directKey, response.clone());
      await savePosterMeta(metaCache, directKey);
      return response;
    } catch {
      // A full cache/quota failure must not prevent the network fallback.
    }
  }
  return null;
}

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    await migrateLegacyAppCaches().catch(() => false);
  })());
});

async function cacheLoadedPoster(url, deferTrim = false) {
  if (!trustedPosterUrl(url)) return false;
  const cache = await caches.open(POSTER_CACHE);
  const metaCache = await caches.open(META_CACHE);
  const existing = await cache.match(url, { ignoreVary: true });
  if (existing) {
    await savePosterMeta(metaCache, url);
    return true;
  }
  const promoted = await promoteLegacyPoster(cache, metaCache, url);
  if (promoted) return true;

  const parsedUrl = new URL(url);
  const workerImage = isImageWorkerUrl(parsedUrl);
  const sameOriginImage = parsedUrl.origin === self.location.origin;
  const controller = new AbortController();
  const timeoutId = self.setTimeout(() => controller.abort(), 30000);
  let response;
  try {
    response = await fetch(url, {
      mode: workerImage || sameOriginImage ? 'cors' : 'no-cors',
      credentials: 'omit',
      cache: 'force-cache',
      priority: 'low',
      signal: controller.signal
    });
  } catch {
    return false;
  } finally {
    self.clearTimeout(timeoutId);
  }

  if (!cacheablePosterResponse(response)) return false;
  try {
    await cache.put(url, response.clone());
    await savePosterMeta(metaCache, url);
    if (!deferTrim) await trimPosterCache(cache, metaCache);
    return true;
  } catch {
    return false;
  }
}

async function cachePosterBatch(urls) {
  const unique = [...new Set(urls.filter(trustedPosterUrl))];
  let next = 0;
  let cached = 0;
  const failed = [];
  const parallel = 4;

  await Promise.all(Array.from({ length: Math.min(parallel, unique.length) }, async () => {
    while (next < unique.length) {
      const url = unique[next++];
      if (await cacheLoadedPoster(url, true)) cached++;
      else failed.push(url);
    }
  }));

  const cache = await caches.open(POSTER_CACHE);
  const metaCache = await caches.open(META_CACHE);
  await trimPosterCache(cache, metaCache);
  return { total: unique.length, cached, failed };
}

async function cacheAppAssetBatch(urls) {
  const unique = [...new Set(urls.filter(value => {
    try {
      const url = new URL(value, self.registration.scope);
      return url.origin === self.location.origin &&
        url.pathname.startsWith(SCOPE_PATH + 'assets/') &&
        /\.(?:m?js|css|woff2?|svg)$/i.test(url.pathname);
    } catch {
      return false;
    }
  }))].slice(0, 40);
  if (!unique.length) return { total: 0, cached: 0 };
  const cache = await caches.open(APP_CACHE);
  let cached = 0;
  for (const url of unique) {
    try {
      // Build assets are content-hashed. A cached URL is immutable, so pinning
      // it again must never trigger another network request on a returning visit.
      const existing = await cache.match(url);
      if (existing) {
        cached++;
        continue;
      }
      const response = await fetch(url, { credentials: 'same-origin', cache: 'default' });
      if (!response.ok) continue;
      await cache.put(url, response.clone());
      await touchAppAsset(cache, url);
      cached++;
    } catch {
      // Asset pinning is best-effort; normal network requests remain the fallback.
    }
  }
  await trimAppAssetCache(cache).catch(() => {});
  return { total: unique.length, cached };
}

self.addEventListener('message', event => {
  const data = event.data;
  if (!data) return;

  // A returning visitor may be on the first page load, before this worker
  // controls the document. Batch messages let the active worker persist the
  // entire poster catalog directly into Cache Storage anyway.
  if (data.type === 'CACHE_APP_ASSETS' && Array.isArray(data.urls)) {
    const task = cacheAppAssetBatch(data.urls.slice(0, 40)).catch(() => ({ total: 0, cached: 0 }));
    event.waitUntil(task);
    return;
  }

  if (data.type === 'CACHE_POSTERS' && Array.isArray(data.urls)) {
    const port = event.ports?.[0];
    const task = cachePosterBatch(data.urls.slice(0, 96))
      .then(result => { port?.postMessage({ ok: true, ...result }); })
      .catch(() => { port?.postMessage({ ok: false }); });
    event.waitUntil(task);
    return;
  }

  if (!trustedPosterUrl(data.url)) return;
  if (data.type === 'INVALIDATE_POSTER') {
    event.waitUntil((async () => {
      const cache = await caches.open(POSTER_CACHE);
      const metaCache = await caches.open(META_CACHE);
      await cache.delete(data.url);
      await metaCache.delete(metaKey(data.url));
    })().catch(() => false));
    return;
  }
  if (data.type === 'CACHE_POSTER') {
    event.waitUntil(cacheLoadedPoster(data.url).catch(() => false));
  }
});

// Plain <img> requests are no-cors, so their responses are opaque and cannot be
// verified or cached. Our image Worker allows CORS: ask it for a readable response.
async function fetchPoster(request) {
  if (isImageWorkerUrl(new URL(request.url))) {
    try {
      return await fetch(request.url, { mode: 'cors', credentials: 'omit', cache: 'force-cache' });
    } catch {
      // Fall back to the original request so the image can still be displayed.
    }
  }
  // Keep the browser's HTTP disk cache available for direct CDN image URLs.
  // When the response is opaque, Cache Storage still keeps it because the
  // destination host has already passed the strict poster-host allowlist.
  return fetch(request, { cache: 'force-cache' });
}

async function posterResponse(request) {
  let cache = null;
  let metaCache = null;
  try {
    cache = await caches.open(POSTER_CACHE);
    const cached = await cachedPoster(cache, request.url);
    if (cached) return { response: cached.response, maintenance: cached.maintenance };
    metaCache = await caches.open(META_CACHE);
    const promoted = await promoteLegacyPoster(cache, metaCache, request.url);
    if (promoted) return { response: promoted, maintenance: Promise.resolve() };
  } catch {
    // CacheStorage may be unavailable or over quota. The image still loads via network.
  }

  const response = await fetchPoster(request);
  let maintenance = Promise.resolve();
  if (cache) {
    try {
      if (!metaCache) metaCache = await caches.open(META_CACHE);
      if (cacheablePosterResponse(response)) {
        const copy = response.clone();
        maintenance = (async () => {
          await cache.put(request.url, copy);
          await savePosterMeta(metaCache, request.url);
          await trimPosterCache(cache, metaCache);
        })().catch(() => {});
      }
    } catch {
      // A quota error only disables this cache write; preserve the network response.
    }
  }
  return { response, maintenance };
}

function appAssetMetaKey(url) {
  return new URL('__app_asset_meta__?url=' + encodeURIComponent(url), self.registration.scope).href;
}

async function touchAppAsset(cache, url) {
  await cache.put(appAssetMetaKey(url), new Response(JSON.stringify({
    lastUsed: Date.now()
  }), {
    headers: { 'content-type': 'application/json' }
  }));
}

async function trimAppAssetCache(cache) {
  const assets = (await cache.keys()).filter(request => {
    try {
      return new URL(request.url).pathname.startsWith(SCOPE_PATH + 'assets/');
    } catch {
      return false;
    }
  });
  if (assets.length <= APP_ASSET_LIMIT) return;

  const entries = await Promise.all(assets.map(async request => {
    let lastUsed = 0;
    try {
      const meta = await cache.match(appAssetMetaKey(request.url)).then(response => response?.json());
      lastUsed = Number(meta?.lastUsed) || 0;
    } catch {}
    return { request, lastUsed };
  }));
  entries.sort((a, b) => a.lastUsed - b.lastUsed);
  const obsolete = entries.slice(0, assets.length - APP_ASSET_TRIM_TARGET);
  await Promise.all(obsolete.map(async entry => {
    await cache.delete(entry.request);
    await cache.delete(appAssetMetaKey(entry.request.url));
  }));
}

// Move useful offline data from previous shell-cache generations before retiring them.
// Old hashed JS/CSS bundles are intentionally not migrated: the current build will
// fetch only its own assets, while the dedicated poster and synopsis caches stay intact.
async function migrateLegacyAppCaches() {
  const names = (await caches.keys()).filter(name =>
    name.startsWith('cinema-archive-shell-v') && name !== APP_CACHE
  );
  if (!names.length) return;

  const current = await caches.open(APP_CACHE);
  for (const name of names) {
    const legacy = await caches.open(name);
    let safeToDelete = true;
    for (const request of await legacy.keys()) {
      let url;
      try { url = new URL(request.url); } catch { continue; }
      if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) continue;
      if (await current.match(request)) continue;
      const response = await legacy.match(request);
      if (!response) continue;
      if (url.pathname.startsWith(SCOPE_PATH + 'assets/')) {
        try {
          await current.put(request, response.clone());
          await touchAppAsset(current, request.url);
        } catch {
          // Retain the old cache if quota prevents preserving a bundle still
          // referenced by a previously cached HTML shell.
          safeToDelete = false;
          break;
        }
        continue;
      }
      try {
        await current.put(request, response.clone());
      } catch {
        safeToDelete = false;
        break;
      }
    }
    if (safeToDelete) await caches.delete(name);
  }
  await trimAppAssetCache(current).catch(() => {});
}

async function appAssetResponse(request) {
  let cache;
  try {
    cache = await caches.open(APP_CACHE);
  } catch {
    return { response: await fetch(request), maintenance: Promise.resolve() };
  }

  let cached = null;
  try {
    cached = await cache.match(request);
  } catch {
    return { response: await fetch(request), maintenance: Promise.resolve() };
  }
  if (cached) {
    return {
      response: cached,
      maintenance: (async () => {
        await touchAppAsset(cache, request.url);
        await trimAppAssetCache(cache);
      })().catch(() => {})
    };
  }

  const response = await fetch(request);
  let maintenance = Promise.resolve();
  if (response.ok) {
    try {
      await cache.put(request, response.clone());
      maintenance = (async () => {
        await touchAppAsset(cache, request.url);
        await trimAppAssetCache(cache);
      })().catch(() => {});
    } catch {
      // Storage pressure must never prevent the application asset from loading.
    }
  }
  return { response, maintenance };
}

async function storeCurrentData(cache, request, response) {
  const currentUrl = new URL(request.url);
  const currentKey = currentUrl.href;

  // Commit the new immutable version first. Only remove the compatible stale
  // version after the replacement is safely persisted.
  await cache.put(currentKey, response.clone());

  const keys = await cache.keys();
  const obsolete = keys.filter(key => {
    const oldUrl = new URL(key.url);
    return oldUrl.pathname === currentUrl.pathname && oldUrl.search !== currentUrl.search;
  });
  if (obsolete.length) await Promise.all(obsolete.map(key => cache.delete(key)));

  if (!(await cache.match(currentKey))) {
    throw new Error('The refreshed archive data was not found in Cache Storage.');
  }
}

async function notifyCatalogUpdated(request) {
  const url = new URL(request.url);
  const catalogPath = new URL('data/catalog.json', self.registration.scope).pathname;
  if (url.pathname !== catalogPath) return;
  const version = url.searchParams.get('v') || '';
  if (!version) return;
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage({ type: 'CINEMA_CATALOG_UPDATED', version });
  }
}

async function dataResponse(request) {
  let cache;
  try {
    cache = await caches.open(APP_CACHE);
  } catch {
    return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };
  }

  let cached = null;
  try {
    cached = await cache.match(request);
  } catch {
    return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };
  }
  if (cached) return { response: cached, maintenance: Promise.resolve() };

  const previous = await cache.match(request, { ignoreSearch: true }).catch(() => null);
  const update = fetch(request, { cache: 'no-cache' }).then(async response => {
    if (response.ok) {
      try {
        await storeCurrentData(cache, request, response);
        if (previous) await notifyCatalogUpdated(request).catch(() => {});
      } catch {
        // Deliver the fresh response even if the browser cannot persist it.
      }
    }
    return response;
  }).catch(error => {
    console.warn('[CINÉMA ARCHIVE] Background data refresh failed for ' + request.url, error);
    return null;
  });

  // Reuse compatible cached data immediately and refresh the new version in
  // the background. This preserves first paint while retiring the old cache.
  if (previous) {
    return { response: previous, maintenance: update.then(() => undefined) };
  }
  const response = await update;
  if (!response?.ok) {
    if (previous) return { response: previous, maintenance: Promise.resolve() };
    throw new Error('Archive data is unavailable and no cached copy exists.');
  }
  return { response, maintenance: Promise.resolve() };
}

function staleSynopsisResponse(response) {
  const headers = new Headers(response.headers);
  headers.set('X-Cinema-Archive-Stale-Data', '1');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

async function synopsisResponse(request) {
  let cache;
  try {
    cache = await caches.open(SYNOPSIS_CACHE);
  } catch {
    return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };
  }
  let cached = null;
  try {
    cached = await cache.match(request);
  } catch {
    return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };
  }
  if (cached) return { response: cached, maintenance: Promise.resolve() };

  const previous = await cache.match(request, { ignoreSearch: true }).catch(() => null);
  let legacy = null;
  let legacyPrevious = null;
  try {
    const legacyCache = await caches.open(APP_CACHE);
    legacy = await legacyCache.match(request);
    legacyPrevious = await legacyCache.match(request, { ignoreSearch: true });
  } catch {
    // The network remains usable without an old synopsis cache.
  }
  const stale = previous || legacy || legacyPrevious;

  const update = fetch(request, { cache: 'no-cache' }).then(async response => {
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (response.ok && (contentType.includes('application/json') || contentType.includes('+json'))) {
      try {
        await cache.put(request, response.clone());
        if (!(await cache.match(request))) throw new Error('The refreshed synopsis was not found in Cache Storage.');
        const path = new URL(request.url).pathname;
        const obsolete = (await cache.keys()).filter(key =>
          new URL(key.url).pathname === path && key.url !== request.url
        );
        if (obsolete.length) await Promise.all(obsolete.map(key => cache.delete(key)));
      } catch (error) {
        console.warn('[CINÉMA ARCHIVE] Synopsis cache refresh could not be persisted.', error);
      }
    }
    return response;
  }).catch(error => {
    console.warn('[CINÉMA ARCHIVE] Background synopsis refresh failed for ' + request.url, error);
    return null;
  });

  if (stale) {
    return { response: staleSynopsisResponse(stale), maintenance: update.then(() => undefined) };
  }
  const response = await update;
  if (!response) throw new Error('Synopsis data is unavailable and no cached copy exists.');
  return { response, maintenance: Promise.resolve() };
}


function addCachedBuildAsset(queue, reference, baseUrl) {
  const value = String(reference || '').trim();
  if (!value) return;
  let assetUrl;
  try {
    assetUrl = value.startsWith('assets/')
      ? new URL(value, self.registration.scope)
      : new URL(value, baseUrl);
  } catch {
    return;
  }
  if (assetUrl.origin !== self.location.origin ||
      !assetUrl.pathname.startsWith(SCOPE_PATH + 'assets/') ||
      !/\.(?:m?js|css)$/i.test(assetUrl.pathname)) return;
  queue.push(assetUrl);
}

// A cached HTML document is safe to reuse only when every hashed JS/CSS file
// needed to bootstrap it is still cached too. Otherwise an older deployment
// can reference bundles that the hosting provider has already replaced.
async function cachedDocumentHasCompleteAssetGraph(response, cache, documentUrl) {
  let documentSource = '';
  try { documentSource = await response.clone().text(); } catch { return false; }
  if (!documentSource) return false;

  const pending = [];
  for (const match of documentSource.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const tag = match[0];
    const kind = match[1].toLowerCase();
    const src = tag.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2];
    const href = tag.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2];
    const rel = tag.match(/\brel\s*=\s*(["'])(.*?)\1/i)?.[2]?.toLowerCase() || '';
    const as = tag.match(/\bas\s*=\s*(["'])(.*?)\1/i)?.[2]?.toLowerCase() || '';
    if (kind === 'script' && src) addCachedBuildAsset(pending, src, documentUrl);
    if (kind === 'link' && href &&
        (rel.split(/\s+/).includes('stylesheet') ||
         rel.split(/\s+/).includes('modulepreload') ||
         (rel.split(/\s+/).includes('preload') && as === 'script'))) {
      addCachedBuildAsset(pending, href, documentUrl);
    }
  }

  const visited = new Set();
  const assetReferencePattern = /(["'\x60])((?:\.\/|\/|assets\/)[^"'\x60]*?\.(?:m?js|css)(?:\?[^"'\x60]*)?)\1/g;
  while (pending.length) {
    const assetUrl = pending.shift();
    if (visited.has(assetUrl.href)) continue;
    visited.add(assetUrl.href);
    if (visited.size > 80) return false;

    let cachedAsset;
    try { cachedAsset = await cache.match(assetUrl.href, { ignoreVary: true }); } catch { return false; }
    if (!cachedAsset) return false;

    if (/\.m?js$/i.test(assetUrl.pathname)) {
      let source = '';
      try { source = await cachedAsset.clone().text(); } catch { return false; }
      for (const match of source.matchAll(assetReferencePattern)) {
        addCachedBuildAsset(pending, match[2], assetUrl.href);
      }
    }
  }
  return true;
}

function offlineDocumentResponse() {
  const home = self.registration.scope;
  return new Response(
    '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>CINÉMA ARCHIVE</title></head><body>' +
    '<main><h1>تعذر تشغيل المكتبة</h1>' +
    '<p>لم تكتمل ملفات تشغيل النسخة المحفوظة، وتعذر الاتصال بالنسخة الحالية. ' +
    'اتصل بالإنترنت ثم أعد تحميل الصفحة.</p>' +
    '<p><a href="' + home + '">إعادة تحميل CINÉMA ARCHIVE</a></p></main>' +
    '</body></html>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } }
  );
}

function stampCachedDocument(response) {
  const headers = new Headers(response.headers);
  // Fetch exposes a decoded body; do not retain a stale compressed byte length.
  headers.delete('content-length');
  headers.delete('content-encoding');
  headers.set(DOCUMENT_CACHE_TIME_HEADER, String(Date.now()));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function isFreshCachedDocument(response) {
  const cachedAt = Number(response?.headers.get(DOCUMENT_CACHE_TIME_HEADER));
  const age = Date.now() - cachedAt;
  return Number.isFinite(cachedAt) && cachedAt > 0 &&
    age >= 0 && age < DOCUMENT_REVALIDATE_AFTER_MS;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.destination === 'image' && url.protocol === 'https:' && trustedPosterUrl(request.url)) {
    const task = posterResponse(request);
    event.respondWith(task.then(result => result.response).catch(() => Response.error()));
    event.waitUntil(task.then(result => result.maintenance).catch(() => undefined));
    return;
  }

  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
  const synopsisPath = url.pathname;
  const synopsisRelativePath = synopsisPath.slice(SCOPE_PATH.length);
  if (synopsisPath === SCOPE_PATH + 'data/synopsis-index.json' ||
      /^data\/synopsis\/\d{4}\.json$/.test(synopsisRelativePath)) {
    const task = synopsisResponse(request);
    event.respondWith(task.then(result => result.response).catch(() => Response.error()));
    event.waitUntil(task.then(result => result.maintenance).catch(() => undefined));
    return;
  }

  if (url.pathname.includes('/data/')) {
    const task = dataResponse(request);
    event.respondWith(task.then(result => result.response).catch(() => Response.error()));
    event.waitUntil(task.then(result => result.maintenance).catch(() => undefined));
    return;
  }

  if (request.destination === 'script' || request.destination === 'style' ||
      request.destination === 'font' || url.pathname.includes('/assets/')) {
    const task = appAssetResponse(request);
    event.respondWith(task.then(result => result.response).catch(() => Response.error()));
    event.waitUntil(task.then(result => result.maintenance).catch(() => undefined));
    return;
  }

  if (request.destination === 'document') {
    const task = (async () => {
      let cache;
      try {
        cache = await caches.open(APP_CACHE);
      } catch {
        return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };
      }
      const forceRefresh = url.searchParams.has('ca-refresh');
      const canonicalUrl = new URL(request.url);
      if (forceRefresh) canonicalUrl.searchParams.delete('ca-refresh');
      const cacheKey = forceRefresh ? canonicalUrl.href : request;
      const cached = await cache.match(cacheKey).catch(() => null);

      // Most refreshes happen while the same build is open. Reuse cached HTML
      // immediately, except for an explicit post-publication refresh request.
      if (cached && !forceRefresh && isFreshCachedDocument(cached)) {
        if (await cachedDocumentHasCompleteAssetGraph(cached, cache, request.url)) {
          return { response: cached, maintenance: Promise.resolve() };
        }
      }

      // A forced refresh fetches the canonical page URL and stores it under that
      // same key. Random refresh tokens therefore never accumulate in Cache Storage.
      const update = fetch(forceRefresh ? canonicalUrl.href : request, { cache: 'no-cache' }).then(async response => {
        if (response.ok) {
          try { await cache.put(cacheKey, stampCachedDocument(response.clone())); } catch {
            // Keep the fetched HTML usable even if the cache is full.
          }
        }
        return response;
      }).catch(() => null);

      if (forceRefresh) {
        const fresh = await update;
        if (fresh?.ok) return { response: fresh, maintenance: Promise.resolve() };
        if (cached && await cachedDocumentHasCompleteAssetGraph(cached, cache, request.url)) {
          return { response: cached, maintenance: Promise.resolve() };
        }
        return { response: offlineDocumentResponse(), maintenance: Promise.resolve() };
      }

      if (!cached) {
        const response = await update;
        if (response?.ok) return { response, maintenance: Promise.resolve() };
        return { response: offlineDocumentResponse(), maintenance: Promise.resolve() };
      }

      // Prefer the fresh shell when it arrives quickly. A stale cached shell is
      // used only when its complete hashed startup-asset graph is still available.
      let timeoutId = 0;
      const timeout = new Promise(resolve => {
        timeoutId = self.setTimeout(() => resolve(null), 120);
      });
      const fresh = await Promise.race([update, timeout]);
      self.clearTimeout(timeoutId);
      if (fresh?.ok) return { response: fresh, maintenance: Promise.resolve() };
      if (await cachedDocumentHasCompleteAssetGraph(cached, cache, request.url)) {
        return {
          response: cached,
          maintenance: fresh ? Promise.resolve() : update.then(() => undefined)
        };
      }
      const recovered = await update;
      if (recovered?.ok) return { response: recovered, maintenance: Promise.resolve() };
      return { response: offlineDocumentResponse(), maintenance: Promise.resolve() };
    })();

    event.respondWith(task.then(result => result.response).catch(() => Response.error()));
    event.waitUntil(task.then(result => result.maintenance).catch(() => undefined));
  }
});
