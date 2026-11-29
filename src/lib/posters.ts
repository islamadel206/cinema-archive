import type { CatalogRecord } from './types';

const workerBase = 'https://cinema-archive.islamnew2040.workers.dev';
const pendingResolution = new Map<string, Promise<string | null>>();
const resolved = new Map<string, string>();
const waiting: Array<() => void> = [];
const cacheMessageSent = new Set<string>();

export function cachePosterIfUncontrolled(url: string): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) ||
      navigator.serviceWorker.controller || !safeImageUrl(url) || cacheMessageSent.has(url)) return;
  cacheMessageSent.add(url);
  if (cacheMessageSent.size > 2500) cacheMessageSent.clear();
  navigator.serviceWorker.ready.then(registration => {
    const worker = navigator.serviceWorker.controller || registration.active;
    worker?.postMessage({ type: 'CACHE_POSTER', url });
  }).catch(() => {
    cacheMessageSent.delete(url);
  });
}
let active = 0;
const MAX_RESOLVE = 3;

const TRUSTED_IMAGE_HOSTS = new Set([
  'images.metahub.space',
  'image.tmdb.org',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'static.tvmaze.com',
  'upload.wikimedia.org',
  'images.contentstack.io',
  'd32qys9a6wm9no.cloudfront.net'
]);

function trustedSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash &&
      (TRUSTED_IMAGE_HOSTS.has(host) || host.endsWith('.mzstatic.com') || host.endsWith('.contentstack.io'));
  } catch {
    return false;
  }
}

export function safeImageUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096) return false;
  if (trustedSourceUrl(value)) return true;
  try {
    const url = new URL(value);
    if (url.origin !== workerBase || url.pathname !== '/image' ||
        !['card', 'retina'].includes(url.searchParams.get('size') || '') ||
        url.username || url.password || url.port || url.hash) return false;
    const source = url.searchParams.get('url');
    return !!source && trustedSourceUrl(source);
  } catch {
    return false;
  }
}

export function deliveryUrl(source: string, size: 'card' | 'retina' = 'card'): string {
  if (!safeImageUrl(source)) return '';
  try {
    const current = new URL(source);
    if (current.origin === workerBase && current.pathname === '/image') return source;
    const target = new URL('/image', workerBase);
    target.searchParams.set('url', source);
    target.searchParams.set('size', size);
    return target.href;
  } catch { return source; }
}

export function originalSourceUrl(value: unknown): string {
  if (!safeImageUrl(value)) return '';
  try {
    const url = new URL(value);
    if (url.origin === workerBase && url.pathname === '/image') {
      const source = url.searchParams.get('url') || '';
      return trustedSourceUrl(source) ? source : '';
    }
    return value;
  } catch {
    return '';
  }
}

export function posterSet(record: CatalogRecord): { src: string; srcset: string } | null {
  const poster = record.poster;
  const source = originalSourceUrl(poster?.u) || originalSourceUrl(record.poster_url);
  if (!source) return null;
  const fallback = originalSourceUrl(poster?.f) || source;
  const small = deliveryUrl(source, 'card');
  const large = deliveryUrl(fallback, 'retina');
  return { src: small || source, srcset: small && large && small !== large ? `${small} 342w, ${large} 684w` : '' };
}

function normalize(value: unknown): string {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function exactMeta(meta: any, record: CatalogRecord): boolean {
  const title = normalize(meta?.name || meta?.title || '');
  const expected = normalize(record.title);
  const release = String(meta?.releaseInfo || meta?.released || meta?.year || '');
  const year = Number(release.match(/(?:19|20)\d{2}/)?.[0]);
  const type = String(meta?.type || '').toLowerCase();
  const typeOk = !type || (record.kind === 'movie'
    ? type === 'movie'
    : ['series', 'tvseries', 'tvminiseries'].includes(type));
  return !!title && (title === expected || title.startsWith(expected + ' '))
    && (!year || year === record.year) && typeOk;
}

async function resolveDirect(record: CatalogRecord): Promise<string | null> {
  const type = record.kind;
  if (record.imdb_id && /^tt\d{5,12}$/.test(record.imdb_id)) {
    try {
      const response = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${record.imdb_id}.json`);
      if (response.ok) {
        const meta = (await response.json())?.meta;
        if (exactMeta(meta, record) && safeImageUrl(meta?.poster)) return meta.poster;
      }
    } catch { /* Continue to the exact-title fallback. */ }
  }

  for (const query of [`${record.title} ${record.year}`, record.title]) {
    try {
      const url = `https://v3-cinemeta.strem.io/catalog/${type}/top/search=${encodeURIComponent(query)}.json`;
      const response = await fetch(url);
      if (!response.ok) continue;
      const metas = (await response.json())?.metas;
      if (!Array.isArray(metas)) continue;
      const match = metas.find((meta: any) => exactMeta(meta, record) && safeImageUrl(meta?.poster));
      if (match?.poster) return match.poster;
    } catch { /* Try the next exact-title query. */ }
  }
  return null;
}

export function resolvePoster(record: CatalogRecord): Promise<string | null> {
  if (safeImageUrl(record.poster?.u)) return Promise.resolve(record.poster!.u!);
  if (resolved.has(record.uid)) return Promise.resolve(resolved.get(record.uid) || null);
  const existing = pendingResolution.get(record.uid);
  if (existing) return existing;

  const job = new Promise<string | null>((resolve) => {
    const run = () => {
      active++;
      resolveDirect(record).then(value => {
        if (value) resolved.set(record.uid, value);
        resolve(value);
      }).catch(() => resolve(null)).finally(() => {
        active--;
        pendingResolution.delete(record.uid);
        waiting.shift()?.();
      });
    };
    if (active < MAX_RESOLVE) run();
    else waiting.push(run);
  });
  pendingResolution.set(record.uid, job);
  return job;
}

let warmed = false;
type PosterNetworkConnection = EventTarget & {
  saveData?: boolean;
  effectiveType?: string;
};

let resumeWarmupListener: (() => void) | null = null;
let resumeWarmupConnection: PosterNetworkConnection | null = null;

function warmupIsRestricted(connection?: PosterNetworkConnection | null): boolean {
  return !navigator.onLine ||
    !!connection?.saveData ||
    ['slow-2g', '2g', '3g'].includes(connection?.effectiveType || '');
}

function clearWarmupResume(windowRef: Window): void {
  if (!resumeWarmupListener) return;
  resumeWarmupConnection?.removeEventListener('change', resumeWarmupListener);
  windowRef.removeEventListener('online', resumeWarmupListener);
  resumeWarmupListener = null;
  resumeWarmupConnection = null;
}

let posterResolutionObserver: IntersectionObserver | null = null;
const deferredPosterResolutions = new Map<Element, () => void>();

/** One shared observer keeps unresolved, off-screen poster cards inexpensive. */
export function observePosterResolution(target: HTMLElement, onVisible: () => void): () => void {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
    onVisible();
    return () => {};
  }

  if (!posterResolutionObserver) {
    posterResolutionObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const resolve = deferredPosterResolutions.get(entry.target);
        deferredPosterResolutions.delete(entry.target);
        posterResolutionObserver?.unobserve(entry.target);
        resolve?.();
      }
      if (deferredPosterResolutions.size === 0) {
        posterResolutionObserver?.disconnect();
        posterResolutionObserver = null;
      }
    }, { rootMargin: '900px 0px' });
  }

  deferredPosterResolutions.set(target, onVisible);
  posterResolutionObserver.observe(target);

  return () => {
    deferredPosterResolutions.delete(target);
    posterResolutionObserver?.unobserve(target);
    if (deferredPosterResolutions.size === 0) {
      posterResolutionObserver?.disconnect();
      posterResolutionObserver = null;
    }
  };
}

function posterWarmupUrl(record: CatalogRecord): string {
  const poster = posterSet(record);
  if (!poster) return '';

  const candidates = poster.srcset.match(/^(\\S+) 342w, (\\S+) 684w$/);
  if (!candidates) return poster.src;

  // Match the same sizes/DPR decision used by PosterCard's <img srcset>.
  const viewportWidth = window.innerWidth;
  const cssWidth = viewportWidth <= 600
    ? viewportWidth * 0.44
    : viewportWidth <= 980
      ? viewportWidth * 0.22
      : viewportWidth * 0.16;
  return cssWidth * (window.devicePixelRatio || 1) > 342
    ? candidates[2]
    : candidates[1];
}

/**
 * Gradually pre-warms only posters not already stored by the Service Worker.
 * It never competes with active scrolling and pauses on constrained networks,
 * data-saver mode, offline state, hidden tabs, and low-memory devices.
 */
export async function warmPosterCatalog(records: CatalogRecord[]): Promise<void> {
  if (warmed || typeof window === 'undefined') return;

  const connection = (navigator as Navigator & {
    connection?: PosterNetworkConnection;
  }).connection;

  if (warmupIsRestricted(connection)) {
    if (!resumeWarmupListener) {
      const resume = () => {
        if (warmupIsRestricted(connection)) return;
        clearWarmupResume(window);
        warmPosterCatalog(records);
      };
      resumeWarmupListener = resume;
      resumeWarmupConnection = connection || null;
      connection?.addEventListener('change', resume);
      window.addEventListener('online', resume);
    }
    return;
  }

  warmed = true;
  clearWarmupResume(window);

  let jobs = [...new Set(records.map(posterWarmupUrl).filter(Boolean))];
  if (jobs.length === 0) return;

  // A previous visit may already have cached nearly every poster. Enumerate the
  // cache once and avoid issuing hundreds of redundant image requests on reload.
  try {
    if (typeof caches !== 'undefined') {
      const posterCache = await caches.open('cinema-poster-cache-v3');
      const cachedUrls = new Set((await posterCache.keys()).map(request => request.url));
      jobs = jobs.filter(url => !cachedUrls.has(url));
    }
  } catch {
    // Cache Storage can be unavailable in restricted contexts; visible cards still work.
  }
  if (jobs.length === 0) return;

  const mobile = matchMedia('(max-width: 680px)').matches;
  const device = navigator as Navigator & { deviceMemory?: number };
  const memory = Number(device.deviceMemory || 0);
  const cores = Number(navigator.hardwareConcurrency || 0);
  const fastConnection = connection?.effectiveType === '4g';
  let parallel = mobile ? (fastConnection ? 2 : 1) : (fastConnection ? 3 : 2);
  if ((memory > 0 && memory <= 2) || (cores > 0 && cores <= 2)) parallel = 1;

  let index = 0;
  let activeJobs = 0;
  let pausedUntil = 0;
  let scheduled = false;
  let finished = false;

  const schedulePump = (delay = 0) => {
    if (scheduled || finished) return;
    scheduled = true;
    window.setTimeout(() => {
      scheduled = false;
      const idleWindow = window as Window & {
        requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      };
      if (idleWindow.requestIdleCallback) {
        idleWindow.requestIdleCallback(() => pump(), { timeout: 1600 });
      } else {
        pump();
      }
    }, delay);
  };

  const onScroll = () => { pausedUntil = Date.now() + 1100; };
  const onVisibility = () => { if (!document.hidden) schedulePump(120); };
  const onNetworkChange = () => { if (!warmupIsRestricted(connection)) schedulePump(120); };

  const cleanup = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('online', onNetworkChange);
    window.removeEventListener('offline', onNetworkChange);
    document.removeEventListener('visibilitychange', onVisibility);
    connection?.removeEventListener('change', onNetworkChange);
  };

  function pump(): void {
    if (finished || document.hidden || warmupIsRestricted(connection)) return;

    if (Date.now() < pausedUntil) {
      schedulePump(Math.max(180, pausedUntil - Date.now()));
      return;
    }

    while (activeJobs < parallel && index < jobs.length) {
      const image = new Image();
      let settled = false;
      activeJobs++;
      image.decoding = 'async';
      if ('fetchPriority' in image) image.fetchPriority = 'low';

      const finish = () => {
        if (settled) return;
        settled = true;
        activeJobs--;
        if (index >= jobs.length && activeJobs === 0) cleanup();
        else schedulePump(140);
      };

      image.onload = finish;
      image.onerror = finish;
      image.src = jobs[index++];
    }

    if (index >= jobs.length && activeJobs === 0) cleanup();
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('online', onNetworkChange);
  window.addEventListener('offline', onNetworkChange);
  document.addEventListener('visibilitychange', onVisibility);
  connection?.addEventListener('change', onNetworkChange);

  schedulePump(2800);
}
