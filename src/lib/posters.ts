import type { CatalogRecord } from './types';
import workerConfig from '../../assets/data/worker-config.json';

const workerBase = new URL(workerConfig.baseUrl).origin;
const legacyWorkerBase = 'https://cinema-archive.islamnew2040.workers.dev';
const pendingResolution = new Map<string, Promise<string | null>>();
const resolved = new Map<string, string>();
type PosterResolutionPriority = 'low' | 'high';
interface QueuedPosterResolution {
  uid: string;
  priority: PosterResolutionPriority;
  order: number;
  run: () => void;
}
const waiting: QueuedPosterResolution[] = [];
const queuedResolutionById = new Map<string, QueuedPosterResolution>();
let resolutionQueueOrder = 0;
const cacheMessageSent = new Set<string>();

function sortResolutionQueue(): void {
  waiting.sort((a, b) =>
    (b.priority === 'high' ? 1 : 0) - (a.priority === 'high' ? 1 : 0) ||
    a.order - b.order
  );
}

function promoteQueuedPosterResolution(uid: string): void {
  const queued = queuedResolutionById.get(uid);
  if (!queued || queued.priority === 'high') return;
  queued.priority = 'high';
  sortResolutionQueue();
}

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

function isWorkerImageUrl(url: URL): boolean {
  return (url.origin === workerBase || url.origin === legacyWorkerBase) &&
    url.pathname === '/image';
}

export function isDeliveryUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    return isWorkerImageUrl(new URL(value));
  } catch {
    return false;
  }
}

export function safeImageUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096) return false;
  if (trustedSourceUrl(value)) return true;
  try {
    const url = new URL(value);
    if (!isWorkerImageUrl(url) ||
        !['card', 'retina'].includes(url.searchParams.get('size') || '') ||
        !['auto', 'webp', 'avif', 'jpeg'].includes(url.searchParams.get('format') || 'auto') ||
        url.username || url.password || url.port || url.hash) return false;
    const source = url.searchParams.get('url');
    return !!source && trustedSourceUrl(source);
  } catch {
    return false;
  }
}

export function deliveryUrl(
  source: string,
  size: 'card' | 'retina' = 'card',
  format: 'auto' | 'webp' | 'avif' | 'jpeg' = 'webp'
): string {
  const original = originalSourceUrl(source);
  if (!original) return '';
  try {
    const target = new URL('/image', workerBase);
    target.searchParams.set('url', original);
    target.searchParams.set('size', size);
    target.searchParams.set('format', format);
    return target.href;
  } catch {
    return original;
  }
}

export function originalSourceUrl(value: unknown): string {
  if (!safeImageUrl(value)) return '';
  try {
    const url = new URL(value);
    if (isWorkerImageUrl(url)) {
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
  return {
    src: source,
    srcset: fallback !== source ? `${source} 342w, ${fallback} 684w` : ''
  };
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
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10000);

  try {
    if (record.imdb_id && /^tt\d{5,12}$/.test(record.imdb_id)) {
      try {
        const response = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${record.imdb_id}.json`, {
          signal: controller.signal
        });
        if (response.ok) {
          const meta = (await response.json())?.meta;
          if (exactMeta(meta, record) && safeImageUrl(meta?.poster)) return meta.poster;
        }
      } catch {
        // Continue to the exact-title fallback unless the shared deadline expires.
      }
    }

    for (const query of [`${record.title} ${record.year}`, record.title]) {
      if (controller.signal.aborted) break;
      try {
        const url = `https://v3-cinemeta.strem.io/catalog/${type}/top/search=${encodeURIComponent(query)}.json`;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) continue;
        const metas = (await response.json())?.metas;
        if (!Array.isArray(metas)) continue;
        const match = metas.find((meta: any) => exactMeta(meta, record) && safeImageUrl(meta?.poster));
        if (match?.poster) return match.poster;
      } catch {
        // Try the next exact-title query unless the shared deadline expires.
      }
    }
    return null;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function resolvePoster(
  record: CatalogRecord,
  priority: PosterResolutionPriority = 'low'
): Promise<string | null> {
  if (safeImageUrl(record.poster?.u)) return Promise.resolve(record.poster!.u!);
  if (resolved.has(record.uid)) return Promise.resolve(resolved.get(record.uid) || null);
  const existing = pendingResolution.get(record.uid);
  if (existing) {
    if (priority === 'high') promoteQueuedPosterResolution(record.uid);
    return existing;
  }

  const job = new Promise<string | null>((resolve) => {
    const run = () => {
      queuedResolutionById.delete(record.uid);
      active++;
      resolveDirect(record).then(value => {
        if (value) resolved.set(record.uid, value);
        resolve(value);
      }).catch(() => resolve(null)).finally(() => {
        active--;
        pendingResolution.delete(record.uid);
        const next = waiting.shift();
        if (next) {
          queuedResolutionById.delete(next.uid);
          next.run();
        }
      });
    };
    if (active < MAX_RESOLVE) run();
    else {
      const queued: QueuedPosterResolution = {
        uid: record.uid,
        priority,
        order: resolutionQueueOrder++,
        run
      };
      waiting.push(queued);
      queuedResolutionById.set(record.uid, queued);
      sortResolutionQueue();
    }
  });
  pendingResolution.set(record.uid, job);
  return job;
}

let posterResolutionObserver: IntersectionObserver | null = null;
const deferredPosterResolutions = new Map<Element, () => void>();

let posterImageWarmupObserver: IntersectionObserver | null = null;
const deferredPosterImageWarmups = new Map<Element, () => void>();

/** Promote only posters approaching the viewport; the browser still controls decoding. */
export function observePosterImageWarmup(target: HTMLElement, onNearViewport: () => void): () => void {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
    return () => {};
  }

  if (!posterImageWarmupObserver) {
    posterImageWarmupObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const warm = deferredPosterImageWarmups.get(entry.target);
        deferredPosterImageWarmups.delete(entry.target);
        posterImageWarmupObserver?.unobserve(entry.target);
        warm?.();
      }
      if (deferredPosterImageWarmups.size === 0) {
        posterImageWarmupObserver?.disconnect();
        posterImageWarmupObserver = null;
      }
    }, { rootMargin: '1500px 600px' });
  }

  deferredPosterImageWarmups.set(target, onNearViewport);
  posterImageWarmupObserver.observe(target);

  return () => {
    deferredPosterImageWarmups.delete(target);
    posterImageWarmupObserver?.unobserve(target);
    if (deferredPosterImageWarmups.size === 0) {
      posterImageWarmupObserver?.disconnect();
      posterImageWarmupObserver = null;
    }
  };
}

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

let warmed = false;
let persistentStorageRequest: Promise<boolean> | null = null;

async function requestPersistentArchiveStorage(): Promise<boolean> {
  if (persistentStorageRequest) return persistentStorageRequest;
  const storage = navigator.storage as (StorageManager & {
    persist?: () => Promise<boolean>;
  }) | undefined;
  persistentStorageRequest = storage?.persist
    ? storage.persist().catch(() => false)
    : Promise.resolve(false);
  return persistentStorageRequest;
}

type PosterNetworkConnection = EventTarget & {
  saveData?: boolean;
  effectiveType?: string;
};

let resumeWarmupListener: (() => void) | null = null;
let resumeWarmupConnection: PosterNetworkConnection | null = null;

const STORAGE_RESERVE_BYTES = 32 * 1024 * 1024;
const POSTER_WARMUP_MAX_BYTES = 128 * 1024 * 1024;
const ESTIMATED_POSTER_BYTES = 96 * 1024;

async function posterWarmupLimit(requested: number): Promise<number> {
  // Protect this personal archive's offline data from routine browser eviction when supported.
  await requestPersistentArchiveStorage();
  const storage = navigator.storage as (StorageManager & { estimate?: () => Promise<StorageEstimate> }) | undefined;
  if (!storage?.estimate) return Math.min(requested, 240);
  try {
    const estimate = await storage.estimate();
    const quota = Number(estimate.quota);
    const usage = Number(estimate.usage);
    if (!Number.isFinite(quota) || quota <= 0 || !Number.isFinite(usage)) return Math.min(requested, 240);
    const free = Math.max(0, quota - usage);
    const reserve = Math.max(STORAGE_RESERVE_BYTES, quota * 0.08);
    const budget = Math.min(POSTER_WARMUP_MAX_BYTES, quota * 0.12, Math.max(0, free - reserve));
    if (budget < 2 * 1024 * 1024) return 0;
    return Math.min(requested, Math.floor(budget / ESTIMATED_POSTER_BYTES));
  } catch {
    return Math.min(requested, 240);
  }
}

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

function waitForWarmupResume(
  records: CatalogRecord[],
  connection?: PosterNetworkConnection | null
): void {
  if (resumeWarmupListener) return;
  const resume = () => {
    if (warmupIsRestricted(connection)) return;
    clearWarmupResume(window);
    void warmPosterCatalog(records);
  };
  resumeWarmupListener = resume;
  resumeWarmupConnection = connection || null;
  connection?.addEventListener('change', resume);
  window.addEventListener('online', resume);
}

function posterWarmupUrl(record: CatalogRecord): string {
  const poster = posterSet(record);
  if (!poster) return '';

  const candidates = poster.srcset.match(/^(\S+) 342w, (\S+) 684w$/);
  const viewportWidth = window.innerWidth;
  const cssWidth = viewportWidth <= 600
    ? viewportWidth * 0.44
    : viewportWidth <= 980
      ? viewportWidth * 0.22
      : viewportWidth * 0.16;
  const retina = cssWidth * (window.devicePixelRatio || 1) > 342;
  const source = candidates ? (retina ? candidates[2] : candidates[1]) : poster.src;
  return deliveryUrl(source, retina ? 'retina' : 'card', 'webp') || source;
}

interface PosterBatchCacheResult {
  total: number;
  cached: number;
  failed: string[];
}

async function cachePosterBatch(
  worker: ServiceWorker,
  urls: string[]
): Promise<PosterBatchCacheResult | null> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    let settled = false;
    const timeout = window.setTimeout(() => finish(null), 60000);

    const finish = (result: PosterBatchCacheResult | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve(result);
    };

    channel.port1.onmessage = event => {
      const data = event.data;
      if (data?.ok !== true) {
        finish(null);
        return;
      }
      finish({
        total: Number(data.total) || 0,
        cached: Number(data.cached) || 0,
        failed: Array.isArray(data.failed)
          ? data.failed.filter((url: unknown): url is string => typeof url === 'string')
          : []
      });
    };
    channel.port1.onmessageerror = () => finish(null);

    try {
      worker.postMessage({ type: 'CACHE_POSTERS', urls }, [channel.port2]);
    } catch {
      finish(null);
    }
  });
}

/**
 * Persist the complete poster catalog through the active Service Worker.
 * This also works on a first page load, before the worker controls the page;
 * already-downloaded posters are skipped and missing ones are filled quietly.
 */
export async function warmPosterCatalog(records: CatalogRecord[]): Promise<void> {
  if (warmed || typeof window === 'undefined') return;

  const connection = (navigator as Navigator & {
    connection?: PosterNetworkConnection;
  }).connection;

  if (warmupIsRestricted(connection)) {
    waitForWarmupResume(records, connection);
    return;
  }

  warmed = true;
  clearWarmupResume(window);
  // Give the first visit's initial scroll a clear bandwidth window before quiet cache filling begins.
  let lastScrollAt = Date.now();
  let lastInteractionAt = Date.now();
  const noteScroll = () => { lastScrollAt = Date.now(); };
  const noteInteraction = () => { lastInteractionAt = Date.now(); };
  window.addEventListener('scroll', noteScroll, { passive: true });
  window.addEventListener('pointerdown', noteInteraction, { passive: true });
  window.addEventListener('keydown', noteInteraction, { passive: true });
  window.addEventListener('click', noteInteraction, { passive: true });
  window.addEventListener('visibilitychange', noteInteraction, { passive: true });
  const waitForUserIdle = async () => {
    const idleWindow = 1700;
    while (Date.now() - Math.max(lastScrollAt, lastInteractionAt) < idleWindow) {
      const remaining = idleWindow - (Date.now() - Math.max(lastScrollAt, lastInteractionAt));
      await new Promise(resolve => window.setTimeout(resolve, Math.min(200, remaining)));
    }
  };

  try {
    if (!('serviceWorker' in navigator)) {
      warmed = false;
      return;
    }

    // The page may not be controlled yet on its first visit. The registration's
    // active worker can still receive messages and write directly to Cache Storage.
    const registration = await navigator.serviceWorker.ready;
    const activeWorker = navigator.serviceWorker.controller || registration.active;
    if (!activeWorker) {
      warmed = false;
      return;
    }

    let jobs = [...new Set(records.slice(14).map(posterWarmupUrl).filter(Boolean))];
    if (!jobs.length) return;

    // Remove cached posters before applying the storage budget. Otherwise a
    // partial warmup would select the same already-cached prefix on every visit.
    const posterCache = await caches.open('cinema-poster-cache-v3');
    const cachedUrls = new Set((await posterCache.keys()).map(request => request.url));
    jobs = jobs.filter(url => !cachedUrls.has(url));
    if (!jobs.length) return;

    // Keep background caching within the device's available storage budget.
    const warmupLimit = await posterWarmupLimit(jobs.length);
    if (warmupLimit <= 0) {
      warmed = false;
      return;
    }
    // If storage is limited, the next visit resumes from the first uncached URL.
    jobs = jobs.slice(0, warmupLimit);

    // Keep the complete offline archive warm, but yield between small batches
    // whenever the visitor is actively scrolling through results.
    const failedJobs: string[] = [];
    for (let offset = 0; offset < jobs.length; offset += 12) {
      await waitForUserIdle();
      if (warmupIsRestricted(connection)) {
        warmed = false;
        waitForWarmupResume(records, connection);
        return;
      }
      const batch = jobs.slice(offset, offset + 12);
      const result = await cachePosterBatch(activeWorker, batch);
      if (!result) failedJobs.push(...batch);
      else failedJobs.push(...result.failed);
    }

    // Retry temporary CDN/Worker failures twice. Successful items are already
    // persisted, so a retry only receives the URLs that are still missing.
    let retryJobs = [...new Set(failedJobs)];
    for (let attempt = 0; attempt < 2 && retryJobs.length; attempt++) {
      await waitForUserIdle();
      if (warmupIsRestricted(connection)) {
        warmed = false;
        waitForWarmupResume(records, connection);
        return;
      }
      await new Promise(resolve => window.setTimeout(resolve, 900 * (attempt + 1)));
      const pending = retryJobs;
      retryJobs = [];
      for (let offset = 0; offset < pending.length; offset += 12) {
        if (warmupIsRestricted(connection)) {
          warmed = false;
          waitForWarmupResume(records, connection);
          return;
        }
        const batch = pending.slice(offset, offset + 12);
        const result = await cachePosterBatch(activeWorker, batch);
        if (!result) retryJobs.push(...batch);
        else retryJobs.push(...result.failed);
      }
    }
  } catch {
    // Poster prewarming is progressive and must never block the visible archive.
    warmed = false;
  } finally {
    window.removeEventListener('scroll', noteScroll);
    window.removeEventListener('pointerdown', noteInteraction);
    window.removeEventListener('keydown', noteInteraction);
    window.removeEventListener('click', noteInteraction);
    window.removeEventListener('visibilitychange', noteInteraction);
  }
}
