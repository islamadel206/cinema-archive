import type { CatalogRecord, SynopsisEntry } from './types';

const base = import.meta.env.BASE_URL;
const synopsisVersion = encodeURIComponent(import.meta.env.VITE_SYNOPSIS_VERSION || 'dev');
const synopsisYearVersions = import.meta.env.VITE_SYNOPSIS_YEAR_VERSIONS as Record<string, string>;
type SynopsisMap = Record<string, SynopsisEntry>;

type SynopsisLoadJob = {
  promise: Promise<SynopsisMap>;
  priority: SynopsisLoadPriority;
  controller: AbortController | null;
  settled: boolean;
};

const inMemory = new Map<number, SynopsisLoadJob>();
type SynopsisLoadPriority = 'high' | 'low';
type WarmQueueItem = { year: number; priority: number; order: number };
let indexJob: Promise<Record<string, string>> | null = null;
let fullCatalogJob: Promise<SynopsisMap> | null = null;

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function extractRecords(payload: unknown): SynopsisMap {
  if (!isObject(payload) || !isObject(payload.records)) {
    throw new Error('ملف تفاصيل الأعمال غير صالح');
  }
  return payload.records as SynopsisMap;
}

const SYNOPSIS_CACHE_NAME = 'cinema-archive-synopsis-v1';

function isSynopsisShardUrl(url: string): boolean {
  try {
    const path = new URL(url, location.href).pathname;
    const filename = path.slice(path.lastIndexOf('/') + 1);
    const isIndex = path.endsWith('/data/synopsis-index.json');
    const isYearFile = path.includes('/data/synopsis/') &&
      filename.length === 9 && filename.slice(4) === '.json' &&
      Number.isInteger(Number(filename.slice(0, 4)));
    return isIndex || isYearFile;
  } catch {
    return false;
  }
}

async function readCachedSynopsis(url: string): Promise<unknown | null> {
  if (!('caches' in globalThis) || !isSynopsisShardUrl(url)) return null;
  try {
    const cache = await caches.open(SYNOPSIS_CACHE_NAME);
    const cached = await cache.match(new URL(url, location.href).href);
    return cached ? await cached.json() as unknown : null;
  } catch {
    return null;
  }
}

async function persistSynopsisResponse(url: string, response: Response): Promise<void> {
  if (!('caches' in globalThis) || !isSynopsisShardUrl(url)) return;
  try {
    const cache = await caches.open(SYNOPSIS_CACHE_NAME);
    const absoluteUrl = new URL(url, location.href).href;
    const path = new URL(absoluteUrl).pathname;
    // Persist the new version before retiring an older shard at the same path.
    await cache.put(absoluteUrl, response.clone());
    if (!(await cache.match(absoluteUrl))) return;
    const obsolete = (await cache.keys()).filter(request =>
      new URL(request.url).pathname === path && request.url !== absoluteUrl
    );
    if (obsolete.length) await Promise.all(obsolete.map(request => cache.delete(request)));
  } catch {
    // Storage quotas/private browsing must never block story information.
  }
}

const SYNOPSIS_FETCH_TIMEOUT_MS = 12_000;

async function fetchJson(
  url: string,
  priority: SynopsisLoadPriority = 'high',
  signal?: AbortSignal
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => {
    controller.abort(new DOMException('انتهت مهلة تحميل البيانات', 'TimeoutError'));
  }, SYNOPSIS_FETCH_TIMEOUT_MS);
  const abortFromCaller = () => controller.abort(
    signal?.reason || new DOMException('Aborted', 'AbortError')
  );

  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });

  try {
    const cached = await readCachedSynopsis(url);
    if (cached !== null) return cached;
    if (controller.signal.aborted) {
      throw controller.signal.reason || new DOMException('Aborted', 'AbortError');
    }

    const init: RequestInit & { priority?: 'high' | 'low' } = {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    };
    if (priority === 'low') init.priority = 'low';
    const response = await fetch(url, init);
    if (!response.ok) throw new Error('تعذر تحميل ملف البيانات (' + response.status + ')');
    // A stale offline fallback is intentionally served while the Service Worker
    // refreshes it. Never relabel that old payload with the new content hash.
    if (isSynopsisShardUrl(url) && response.headers.get('X-Cinema-Archive-Stale-Data') !== '1') {
      await persistSynopsisResponse(url, response);
    }
    // Keep the deadline active through JSON parsing so a stalled body cannot
    // leave the story dialog in a permanent loading state.
    return await response.json() as unknown;
  } finally {
    globalThis.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

function loadSynopsisIndex(): Promise<Record<string, string>> {
  if (!indexJob) {
    indexJob = (async () => {
      const payload = await fetchJson(base + 'data/synopsis-index.json?v=' + synopsisVersion);
      if (!isObject(payload) || !isObject(payload.files)) {
        throw new Error('فهرس تفاصيل الأعمال غير صالح');
      }
      const files: Record<string, string> = {};
      for (const [year, path] of Object.entries(payload.files)) {
        if (typeof path === 'string' && /^synopsis\/\d{4}\.json$/.test(path)) {
          files[year] = path;
        }
      }
      return files;
    })().catch(error => {
      indexJob = null;
      throw error;
    });
  }
  return indexJob;
}

async function loadFullSynopsisCatalog(): Promise<SynopsisMap> {
  if (!fullCatalogJob) {
    fullCatalogJob = fetchJson(base + 'assets/data/synopsis-catalog.json?v=' + synopsisVersion)
      .then(extractRecords)
      .catch(error => {
        fullCatalogJob = null;
        throw error;
      });
  }
  return fullCatalogJob;
}

async function fetchYearFile(
  path: string,
  priority: SynopsisLoadPriority = 'high',
  signal?: AbortSignal
): Promise<SynopsisMap> {
  const year = /(?:^|\/)synopsis\/(\d{4})\.json$/.exec(path)?.[1];
  const version = year
    ? encodeURIComponent(synopsisYearVersions?.[year] || synopsisVersion)
    : synopsisVersion;
  const payload = await fetchJson(base + 'data/' + path + '?v=' + version, priority, signal);
  return extractRecords(payload);
}

export async function loadSynopsisYear(
  year: number,
  priority: SynopsisLoadPriority = 'high'
): Promise<SynopsisMap> {
  const current = inMemory.get(year);
  if (current) {
    if (priority === 'high' && current.priority === 'low' && !current.settled) {
      // Abort the background request before starting the user-initiated copy.
      // This avoids both queue starvation and two long-lived downloads for one shard.
      current.controller?.abort();
      if (inMemory.get(year) === current) inMemory.delete(year);
    } else {
      return current.promise;
    }
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const signal = controller?.signal;
  const job: SynopsisLoadJob = {
    promise: Promise.resolve({} as SynopsisMap),
    priority,
    controller,
    settled: false
  };

  job.promise = (async () => {
    let lastError: unknown = null;
    const directPath = 'synopsis/' + year + '.json';

    // Year shards have deterministic URLs. Request the shard immediately instead
    // of waiting for a separate index round trip before the useful data arrives.
    try {
      const records = await fetchYearFile(directPath, priority, signal);
      if (Object.keys(records).length) return records;
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }

    if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');

    // Compatibility recovery for deployments whose year shard uses a non-standard path.
    try {
      const files = await loadSynopsisIndex();
      if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
      const indexedPath = files[String(year)];
      if (indexedPath && indexedPath !== directPath) {
        const records = await fetchYearFile(indexedPath, priority, signal);
        if (Object.keys(records).length) return records;
      }
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }

    if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');

    // Last resort: load the authoritative full catalog and extract only this year's entries.
    try {
      const allRecords = await loadFullSynopsisCatalog();
      if (signal?.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
      return Object.fromEntries(
        Object.entries(allRecords).filter(([, entry]) => Number(entry?.year) === Number(year))
      );
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('تعذر تحميل تفاصيل هذا العام من ملفات الأرشيف');
  })();

  inMemory.set(year, job);
  void job.promise.then(
    () => { job.settled = true; },
    () => {
      job.settled = true;
      if (inMemory.get(year) === job) inMemory.delete(year);
    }
  );
  return job.promise;
}

function normalizeIdentityTitle(value: unknown): string {
  return String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").toLocaleLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function entryImdbId(entry: SynopsisEntry): string {
  const awardsId = String(entry.awards?.imdbId || '').trim();
  if (/^tt\d{5,12}$/.test(awardsId)) return awardsId;

  const field = entry.details?.fields?.find(item =>
    String(item?.label || '').toLocaleLowerCase().includes('imdb')
  );
  const value = String(field?.value || '').trim();
  return /^tt\d{5,12}$/.test(value) ? value : '';
}

function matchesRecord(entry: SynopsisEntry | undefined, record: CatalogRecord): boolean {
  return !!entry &&
    normalizeIdentityTitle(entry.title) === normalizeIdentityTitle(record.title) &&
    Number(entry.year) === Number(record.year) &&
    String(entry.kind || '').toLowerCase() === String(record.kind || '').toLowerCase();
}

function findMatchingEntry(records: SynopsisMap, record: CatalogRecord): SynopsisEntry | null {
  const direct = records[record.uid];
  if (matchesRecord(direct, record)) return direct;

  const title = normalizeIdentityTitle(record.title);
  const candidates = Object.values(records).filter(entry =>
    normalizeIdentityTitle(entry?.title) === title &&
    Number(entry?.year) === Number(record.year) &&
    String(entry?.kind || '').toLowerCase() === String(record.kind || '').toLowerCase()
  );
  if (!candidates.length) return null;

  const expectedIds = new Set(
    [record.imdb_id, record.poster?.id]
      .map(value => String(value || '').trim())
      .filter(value => /^tt\d{5,12}$/.test(value))
  );
  if (expectedIds.size) {
    const exactIdMatches = candidates.filter(entry => expectedIds.has(entryImdbId(entry)));
    if (exactIdMatches.length === 1) return exactIdMatches[0];
  }

  // A title/year/type match is safe only when it identifies one record.
  return candidates.length === 1 ? candidates[0] : null;
}

export async function loadSynopsisForRecord(record: CatalogRecord): Promise<SynopsisEntry | null> {
  // User-initiated story opens are high priority. A low-priority in-flight shard
  // is aborted and restarted at high priority rather than making the click wait behind it.
  try {
    const yearRecords = await loadSynopsisYear(record.year, 'high');
    const match = findMatchingEntry(yearRecords, record);
    if (match) return match;
  } catch {
    // Continue to the full catalog and direct year fallback below.
  }

  // The full catalog is independent of the year index and can recover missing or stale shards.
  try {
    const allRecords = await loadFullSynopsisCatalog();
    const match = findMatchingEntry(allRecords, record);
    if (match) return match;
  } catch {
    // Continue to the direct shard request; this can recover if only the full catalog is unavailable.
  }

  // Last independent attempt: request the deterministic year path without relying on the index.
  try {
    const directYearRecords = await fetchYearFile('synopsis/' + record.year + '.json');
    return findMatchingEntry(directYearRecords, record);
  } catch {
    return null;
  }
}

export function verifiedStory(entry: SynopsisEntry | undefined): string {
  const plot = entry?.plot;
  if (!plot || plot.verified !== true || plot.spoilerFree !== true ||
      plot.qualityReviewRequired === true || typeof plot.text !== 'string') return '';
  if (plot.text.trim().length < 80) return '';
  return plot.text.trim();
}


// Progressively warm the whole synopsis archive. Cards inside/near the viewport get
// first priority; the remaining year shards are then downloaded slowly in the
// background and persisted by the Service Worker's dedicated synopsis cache.
export function startSynopsisPrefetch(records: CatalogRecord[]): () => void {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return () => {};

  const years = [...new Set(records
    .map(record => Number(record.year))
    .filter(year => Number.isInteger(year) && year >= 1900 && year <= 2200))];
  if (!years.length) return () => {};

  let stopped = false;
  let running = 0;
  let order = 0;
  const concurrency = 1;
  const pending = new Map<number, WarmQueueItem>();
  const loading = new Set<number>();
  const observed = new WeakSet<Element>();
  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  let backgroundTimer = 0;
  let idleHandle: number | null = null;
  let sweepScheduled = false;

  type BackgroundConnection = EventTarget & {
    saveData?: boolean;
    effectiveType?: string;
  };
  const connection = (navigator as Navigator & {
    connection?: BackgroundConnection;
  }).connection;
  const backgroundNetworkRestricted = () =>
    !navigator.onLine ||
    !!connection?.saveData ||
    ['slow-2g', '2g', '3g'].includes(connection?.effectiveType || '');

  function clearBackgroundSchedule(): void {
    if (backgroundTimer) window.clearTimeout(backgroundTimer);
    if (idleHandle !== null) idleWindow.cancelIdleCallback?.(idleHandle);
    backgroundTimer = 0;
    idleHandle = null;
    sweepScheduled = false;
  }

  function pump(): void {
    if (stopped) return;
    while (running < concurrency && pending.size) {
      const next = [...pending.values()].sort((a, b) =>
        a.priority - b.priority || a.order - b.order
      )[0];
      if (!next) return;
      // Visible/near-visible work remains eligible on every connection; archive-wide
      // prefetch waits until the network is unmetered and faster than 3G.
      if (next.priority >= 100 && backgroundNetworkRestricted()) return;
      pending.delete(next.year);
      if (inMemory.has(next.year) || loading.has(next.year)) continue;

      running++;
      loading.add(next.year);
      const priority: SynopsisLoadPriority = next.priority < 100 ? 'high' : 'low';
      void loadSynopsisYear(next.year, priority)
        .catch(() => undefined)
        .finally(() => {
          running--;
          loading.delete(next.year);
          pump();
        });
    }
  }

  function enqueue(year: number, priority: number): void {
    if (stopped || !years.includes(year) || inMemory.has(year) || loading.has(year)) return;
    const current = pending.get(year);
    if (!current || priority < current.priority) {
      pending.set(year, { year, priority, order: current?.order ?? order++ });
      pump();
    }
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const card = entry.target as HTMLElement;
      const year = Number(card.dataset.recordYear);
      const rect = entry.boundingClientRect;
      const distance = rect.bottom < 0
        ? -rect.bottom
        : rect.top > window.innerHeight
          ? rect.top - window.innerHeight
          : 0;
      enqueue(year, Math.min(99, distance / 10));
      observer.unobserve(card);
    }
  }, { root: null, rootMargin: '650px 0px 1100px 0px', threshold: 0 });

  function observeCard(card: Element): void {
    if (!(card instanceof HTMLElement) || observed.has(card)) return;
    const year = Number(card.dataset.recordYear);
    if (!Number.isInteger(year) || !years.includes(year)) return;
    observed.add(card);
    observer.observe(card);
  }

  function scan(node: Node): void {
    if (node instanceof Element) {
      if (node.matches('.poster-card[data-record-year]')) observeCard(node);
      node.querySelectorAll('.poster-card[data-record-year]').forEach(observeCard);
    }
  }

  document.querySelectorAll('.poster-card[data-record-year]').forEach(observeCard);
  const resultsRoot = document.querySelector('.results-section') || document.body;
  const mutations = new MutationObserver(changes => {
    for (const change of changes) {
      change.addedNodes.forEach(scan);
    }
  });
  mutations.observe(resultsRoot, { childList: true, subtree: true });

  function enqueueRemaining(): void {
    sweepScheduled = false;
    backgroundTimer = 0;
    idleHandle = null;
    if (stopped || backgroundNetworkRestricted()) return;

    // Newer years are useful to most visitors sooner; viewport observations
    // can still jump ahead of this low-priority background order at any time.
    [...years].sort((a, b) => b - a)
      .forEach((year, index) => enqueue(year, 100 + index / 1000));
  }

  function scheduleFullSweep(initialDelay = 0): void {
    if (stopped || backgroundNetworkRestricted() || sweepScheduled) return;
    sweepScheduled = true;

    const scheduleIdleWork = () => {
      backgroundTimer = 0;
      if (stopped || backgroundNetworkRestricted()) {
        sweepScheduled = false;
        return;
      }
      if (idleWindow.requestIdleCallback) {
        idleHandle = idleWindow.requestIdleCallback(enqueueRemaining, { timeout: 4000 });
      } else {
        backgroundTimer = window.setTimeout(enqueueRemaining, 1800);
      }
    };

    if (initialDelay > 0) {
      backgroundTimer = window.setTimeout(scheduleIdleWork, initialDelay);
    } else {
      scheduleIdleWork();
    }
  }

  function onNetworkChange(): void {
    if (backgroundNetworkRestricted()) {
      clearBackgroundSchedule();
      // pump() still allows visible work, then pauses before the first background item.
      pump();
      return;
    }
    scheduleFullSweep();
    pump();
  }

  scheduleFullSweep(900);
  window.addEventListener('online', onNetworkChange);
  window.addEventListener('offline', onNetworkChange);
  connection?.addEventListener('change', onNetworkChange);

  return () => {
    stopped = true;
    pending.clear();
    observer.disconnect();
    mutations.disconnect();
    window.removeEventListener('online', onNetworkChange);
    window.removeEventListener('offline', onNetworkChange);
    connection?.removeEventListener('change', onNetworkChange);
    clearBackgroundSchedule();
  };
}
