/// <reference lib="webworker" />
import type { CatalogRecord, FilterRequest, FilterResponse } from './types';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let records: CatalogRecord[] = [];
const recordsByMode = new Map<FilterRequest['mode'], CatalogRecord[]>();
const normalizedSearchTextById = new Map<string, string>();
const creditedPersonIds = new Map<string, Set<string>>();
interface RecordSortMetrics {
  rank: number;
  rating: number | null;
  votes: number | null;
  premiere: number | null;
}
const recordSortMetricsById = new Map<string, RecordSortMetrics>();
const titleCollator = new Intl.Collator('en', { sensitivity: 'base' });

function normalize(value: unknown): string {
  const decoded = String(value ?? '')
    .replace(/&apos;?|&#0*39;?|&#x0*27;?/gi, "'")
    .replace(/&quot;?|&#0*34;?|&#x0*22;?/gi, '"')
    .replace(/&nbsp;?/gi, ' ')
    .replace(/&amp;?/gi, '&');
  return decoded.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

function voteValue(value: unknown): number {
  const source = String(value ?? '').toLowerCase().trim();
  if (!source || source === '—' || source === '-') return 0;
  const multiplier = /مليون|million|m$/.test(source) ? 1e6 : /ألف|الف|k$/.test(source) ? 1e3 : 1;
  let raw = (source.match(/[0-9][0-9.,\s]*/) || [''])[0].replace(/\s/g, '');
  if (raw.includes(',') && raw.includes('.')) raw = raw.replace(/,/g, '');
  else if (raw.includes(',')) {
    const tail = raw.split(',').pop() || '';
    raw = tail.length === 3 ? raw.replace(/,/g, '') : raw.replace(',', '.');
  }
  const number = Number(raw);
  return Number.isFinite(number) && number > 0 ? number * multiplier : 0;
}

function premiereTimestamp(value: unknown): number | null {
  const source = String(value || '').trim();
  const match = source.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (match) {
    const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
    const timestamp = Date.UTC(year, month - 1, day);
    const checked = new Date(timestamp);
    if (checked.getUTCFullYear() === year && checked.getUTCMonth() === month - 1 &&
        checked.getUTCDate() === day) return timestamp;
    return null;
  }
  const parsed = Date.parse(source);
  return Number.isFinite(parsed) ? parsed : null;
}

function recordMatchesMode(record: CatalogRecord, mode: FilterRequest['mode']): boolean {
  return record.catalogSection === mode;
}

function compareRecords(a: CatalogRecord, b: CatalogRecord, request: FilterRequest): number {
  const direction = request.direction === 'desc' ? -1 : 1;
  const aMetrics = recordSortMetricsById.get(a.uid);
  const bMetrics = recordSortMetricsById.get(b.uid);
  const tie = () => (aMetrics?.rank ?? (Number(a.rank) || 0)) -
    (bMetrics?.rank ?? (Number(b.rank) || 0)) || titleCollator.compare(a.title, b.title);

  if (request.sort === 'date') {
    const yearDiff = a.year - b.year;
    if (yearDiff) return direction * yearDiff;
    const dateA = aMetrics?.premiere ?? premiereTimestamp(a.premiere_date);
    const dateB = bMetrics?.premiere ?? premiereTimestamp(b.premiere_date);
    if (dateA !== null && dateB !== null && dateA !== dateB) return direction * (dateA - dateB);
    if (dateA === null && dateB !== null) return 1;
    if (dateA !== null && dateB === null) return -1;
    return tie();
  }
  if (request.sort === 'votes' && request.mode.startsWith('popularity') &&
      a.catalogSection?.startsWith('popularity-') && b.catalogSection?.startsWith('popularity-')) {
    const diff = (Number(a.popCommunityScore) || 0) - (Number(b.popCommunityScore) || 0);
    return diff ? direction * diff : tie();
  }

  const av = request.sort === 'rating' ? (aMetrics?.rating ?? null) : (aMetrics?.votes ?? null);
  const bv = request.sort === 'rating' ? (bMetrics?.rating ?? null) : (bMetrics?.votes ?? null);
  if (av == null && bv != null) return 1;
  if (bv == null && av != null) return -1;
  if (av != null && bv != null && av !== bv) return direction * (av - bv);
  return tie();
}

const recordYearById = new Map<string, number>();

interface FilterBase {
  ids: string[];
  yearCounts: Record<string, number>;
  totalBeforeYear: number;
}

function buildBase(
  source: FilterRequest,
  mode: FilterRequest['mode'],
  favoritesOnly: boolean
): FilterBase {
  const request: FilterRequest = { ...source, mode, favoritesOnly, year: 'all' };
  const query = normalize(request.query);
  const tokens = query.split(' ').filter(Boolean);
  const globalSearch = tokens.length > 0;
  const favorites = new Set(request.favorites);
  const watched = new Set(request.watched);

  const candidates = globalSearch || request.favoritesOnly
    ? records
    : (recordsByMode.get(mode) || []);
  let list = candidates.filter(record => {
    if (globalSearch) {
      // If the whole query is a known credited person's full name, match that
      // exact credit only. This avoids common name tokens accidentally pulling
      // in hundreds of unrelated records.
      const creditedIds = creditedPersonIds.get(query);
      if (creditedIds) return creditedIds.has(record.uid);
      const haystack = normalizedSearchTextById.get(record.uid) ||
        normalize(record.searchText || record.title);
      return tokens.every(token => haystack.includes(token));
    }
    if (request.favoritesOnly) {
      if (!favorites.has(record.uid)) return false;
    } else if (!recordMatchesMode(record, request.mode)) return false;
    if (request.popularityCategory !== 'all' && request.mode.startsWith('popularity')
      && record.popCategory !== request.popularityCategory) return false;
    if (request.netflixOnly && ['series', 'movie'].includes(request.mode) && !record.netflixAvailable) return false;
    if (request.minRating > 0 && Number(record.imdb_rating || 0) < request.minRating) return false;
    if (request.genres.length && !request.genres.every(genre =>
      record.genreTags.includes(genre) ||
      (genre !== 'خيال' && record.genreTags.some(tag => tag.startsWith(genre + ' ')))
    )) return false;
    if (request.hideWatched && watched.has(record.uid)) return false;
    if (request.onlyWatched && !watched.has(record.uid)) return false;
    return true;
  });

  if (globalSearch || request.favoritesOnly) {
    const seen = new Set<string>();
    list = list.filter(record => {
      const key = record.workIdentity || `${record.kind}|${normalize(record.title)}|${record.year}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  const yearCounts: Record<string, number> = {};
  for (const record of list) yearCounts[String(record.year)] = (yearCounts[String(record.year)] || 0) + 1;
  const totalBeforeYear = list.length;
  list.sort((a, b) => compareRecords(a, b, request));
  return { ids: list.map(record => record.uid), yearCounts, totalBeforeYear };
}

const FILTER_BASE_CACHE_LIMIT = 24;
const filterBaseCache = new Map<string, FilterBase>();

function filterBaseCacheKey(request: FilterRequest): string {
  return JSON.stringify([
    request.mode,
    normalize(request.query),
    request.minRating,
    request.sort,
    request.direction,
    request.favoritesOnly,
    request.netflixOnly,
    request.favoritesOnly ? [...request.favorites].sort() : [],
    request.hideWatched || request.onlyWatched ? [...request.watched].sort() : [],
    [...request.genres].sort(),
    request.hideWatched,
    request.onlyWatched,
    request.popularityCategory
  ]);
}

function getOrBuildFilterBase(request: FilterRequest): FilterBase {
  const key = filterBaseCacheKey(request);
  const cached = filterBaseCache.get(key);
  if (cached) {
    filterBaseCache.delete(key);
    filterBaseCache.set(key, cached);
    return cached;
  }
  const result = buildBase(request, request.mode, request.favoritesOnly);
  filterBaseCache.set(key, result);
  if (filterBaseCache.size > FILTER_BASE_CACHE_LIMIT) {
    const oldestKey = filterBaseCache.keys().next().value;
    if (oldestKey !== undefined) filterBaseCache.delete(oldestKey);
  }
  return result;
}

function filter(request: FilterRequest): FilterResponse {
  const currentBase = getOrBuildFilterBase(request);
  const queryIsActive = normalize(request.query).length > 0;
  const ids = queryIsActive || request.year === 'all'
    ? currentBase.ids
    : currentBase.ids.filter(id => recordYearById.get(id) === request.year);
  // Only send the active mode's sorted base. Other sections are prepared lazily
  // the first time the user opens them, then retained by the UI and worker cache.
  const sectionBases = queryIsActive || request.favoritesOnly ? [] : [{
    mode: request.mode,
    ids: currentBase.ids,
    yearCounts: currentBase.yearCounts,
    totalBeforeYear: currentBase.totalBeforeYear
  }];
  return {
    requestId: request.requestId,
    ids,
    baseIds: currentBase.ids,
    sectionBases,
    yearCounts: currentBase.yearCounts,
    totalBeforeYear: currentBase.totalBeforeYear,
    total: ids.length
  };
}

ctx.onmessage = (event: MessageEvent) => {
  const message = event.data;
  if (message?.type === 'INIT' && Array.isArray(message.records)) {
    records = message.records as CatalogRecord[];
    recordsByMode.clear();
    normalizedSearchTextById.clear();
    recordYearById.clear();
    recordSortMetricsById.clear();
    creditedPersonIds.clear();
    filterBaseCache.clear();
    for (const record of records) {
      recordYearById.set(record.uid, record.year);
      normalizedSearchTextById.set(record.uid, normalize(record.searchText || record.title));
      const rating = record.imdb_rating == null || !Number.isFinite(Number(record.imdb_rating))
        ? null : Number(record.imdb_rating);
      recordSortMetricsById.set(record.uid, {
        rank: Number(record.rank) || 0,
        rating,
        votes: voteValue(record.imdb_votes) || null,
        premiere: premiereTimestamp(record.premiere_date)
      });
      if (record.catalogSection) {
        const sectionRecords = recordsByMode.get(record.catalogSection) || [];
        sectionRecords.push(record);
        recordsByMode.set(record.catalogSection, sectionRecords);
      }
    }
    const popularityAvailable = records.filter(record =>
      record.catalogSection?.startsWith('popularity-')
    ).length;
    ctx.postMessage({ type: 'READY', count: records.length, popularityAvailable });
  } else if (message?.type === 'PEOPLE_INDEX' && message.people && typeof message.people === 'object') {
    creditedPersonIds.clear();
    filterBaseCache.clear();
    for (const [rawName, value] of Object.entries(message.people as Record<string, { ids?: unknown }>)) {
      const name = normalize(rawName);
      if (!name || !Array.isArray(value?.ids)) continue;
      const ids = new Set(value.ids.filter((uid): uid is string =>
        typeof uid === 'string' && recordYearById.has(uid)
      ));
      if (ids.size) creditedPersonIds.set(name, ids);
    }
    ctx.postMessage({ type: 'PEOPLE_READY', count: creditedPersonIds.size });
  } else if (message?.type === 'FILTER') {
    ctx.postMessage(filter(message as FilterRequest));
  }
};
