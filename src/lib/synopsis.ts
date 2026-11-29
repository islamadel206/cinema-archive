import type { CatalogRecord, SynopsisEntry } from './types';

const base = import.meta.env.BASE_URL;
const version = encodeURIComponent(import.meta.env.VITE_BUILD_VERSION || 'dev');
type SynopsisMap = Record<string, SynopsisEntry>;

const inMemory = new Map<number, Promise<SynopsisMap>>();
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

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error('تعذر تحميل ملف البيانات (' + response.status + ')');
  return response.json() as Promise<unknown>;
}

function loadSynopsisIndex(): Promise<Record<string, string>> {
  if (!indexJob) {
    indexJob = (async () => {
      const payload = await fetchJson(base + 'data/synopsis-index.json?v=' + version);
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
    fullCatalogJob = fetchJson(base + 'assets/data/synopsis-catalog.json?v=' + version)
      .then(extractRecords)
      .catch(error => {
        fullCatalogJob = null;
        throw error;
      });
  }
  return fullCatalogJob;
}

async function fetchYearFile(path: string): Promise<SynopsisMap> {
  const payload = await fetchJson(base + 'data/' + path + '?v=' + version);
  return extractRecords(payload);
}

export async function loadSynopsisYear(year: number): Promise<SynopsisMap> {
  const current = inMemory.get(year);
  if (current) return current;

  const job = (async () => {
    let lastError: unknown = null;

    // Preferred path: resolve the year's file through the compact index.
    try {
      const files = await loadSynopsisIndex();
      const file = files[String(year)] || ('synopsis/' + year + '.json');
      const records = await fetchYearFile(file);
      if (Object.keys(records).length) return records;
    } catch (error) {
      lastError = error;
    }

    // Recovery path: try the deterministic year URL even when the index is stale or unavailable.
    try {
      const records = await fetchYearFile('synopsis/' + year + '.json');
      if (Object.keys(records).length) return records;
    } catch (error) {
      lastError = error;
    }

    // Last resort: load the authoritative full catalog and extract only this year's entries.
    try {
      const allRecords = await loadFullSynopsisCatalog();
      return Object.fromEntries(
        Object.entries(allRecords).filter(([, entry]) => Number(entry?.year) === Number(year))
      );
    } catch (error) {
      lastError = error;
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('تعذر تحميل تفاصيل هذا العام من ملفات الأرشيف');
  })();

  inMemory.set(year, job);
  job.catch(() => inMemory.delete(year));
  return job;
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
  // A failed year shard must never prevent the authoritative fallback from running.
  try {
    const yearRecords = await loadSynopsisYear(record.year);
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
  if (!plot || plot.verified !== true || plot.spoilerFree !== true || typeof plot.text !== 'string') return '';
  if (plot.text.trim().length < 80) return '';
  return plot.text.trim();
}
