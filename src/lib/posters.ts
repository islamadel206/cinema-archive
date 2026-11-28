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
export function warmPosterCatalog(records: CatalogRecord[]): void {
  if (warmed || typeof window === 'undefined') return;
  warmed = true;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType || '')) return;

  const jobs = [...new Set(records.map(record => posterSet(record)?.src || '').filter(Boolean))];
  const parallel = matchMedia('(max-width: 680px)').matches ? 2 : 4;
  let index = 0;
  let activeJobs = 0;
  let pausedUntil = 0;
  let visibilityHandler: (() => void) | null = null;

  const scrollPause = () => { pausedUntil = Date.now() + 1100; };
  window.addEventListener('scroll', scrollPause, { passive: true });
  const cleanup = () => {
    window.removeEventListener('scroll', scrollPause);
    if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
  };
  const pump = () => {
    if (document.hidden) {
      if (!visibilityHandler) {
        visibilityHandler = () => {
          if (!document.hidden) {
            document.removeEventListener('visibilitychange', visibilityHandler!);
            visibilityHandler = null;
            pump();
          }
        };
        document.addEventListener('visibilitychange', visibilityHandler);
      }
      return;
    }
    if (Date.now() < pausedUntil) {
      window.setTimeout(pump, Math.max(120, pausedUntil - Date.now()));
      return;
    }
    while (activeJobs < parallel && index < jobs.length) {
      const img = new Image();
      img.decoding = 'async';
      if ('fetchPriority' in img) img.fetchPriority = 'low';
      activeJobs++;
      const finish = () => {
        activeJobs--;
        if (index >= jobs.length && activeJobs === 0) cleanup();
        else window.setTimeout(pump, 100);
      };
      img.onload = finish;
      img.onerror = finish;
      img.src = jobs[index++];
    }
  };
  window.setTimeout(pump, 2800);
}
