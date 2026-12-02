/// <reference lib="webworker" />
import type { CatalogRecord, FilterRequest, FilterResponse } from './types';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let records: CatalogRecord[] = [];
const popularityAllowed = new Set<string>();
const creditedPersonIds = new Map<string, Set<string>>();

function preparePopularityExclusions(): void {
  popularityAllowed.clear();
  const archiveWorks = new Set<string>();
  for (const record of records) {
    if (record.catalogSection?.startsWith('popularity-')) continue;
    const titles = [record.title, ...(record.searchAliases || [])];
    for (const title of titles) {
      archiveWorks.add(`${record.kind}|${normalize(title)}|${record.year}`);
    }
  }
  for (const record of records) {
    if (!record.catalogSection?.startsWith('popularity-')) continue;
    const titles = [record.title, ...(record.searchAliases || [])];
    const duplicate = titles.some(title =>
      [-1, 0, 1].some(offset =>
        archiveWorks.has(`${record.kind}|${normalize(title)}|${record.year + offset}`)
      )
    );
    if (!duplicate) popularityAllowed.add(record.uid);
  }
}

function normalize(value: unknown): string {
  const decoded = String(value ?? '')
    .replace(/&apos;?|&#0*39;?|&#x0*27;?/gi, "'")
    .replace(/&quot;?|&#0*34;?|&#x0*22;?/gi, '"')
    .replace(/&nbsp;?/gi, ' ')
    .replace(/&amp;?/gi, '&');
  return decoded.normalize('NFKD').replace(/[’‘]/g, "'").replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ').replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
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

function premiereTimestamp(record: CatalogRecord): number | null {
  const match = String(record.premiere_date || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
}

function recordMatchesMode(record: CatalogRecord, mode: FilterRequest['mode']): boolean {
  return record.catalogSection === mode;
}

function compareRecords(a: CatalogRecord, b: CatalogRecord, request: FilterRequest): number {
  const direction = request.direction === 'desc' ? -1 : 1;
  const tie = () => (Number(a.rank) || 0) - (Number(b.rank) || 0)
    || a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });

  if (request.sort === 'date') {
    const yearDiff = a.year - b.year;
    if (yearDiff) return direction * yearDiff;
    const dateA = premiereTimestamp(a), dateB = premiereTimestamp(b);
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

  const metric = (record: CatalogRecord) => request.sort === 'rating'
    ? (record.imdb_rating == null || !Number.isFinite(Number(record.imdb_rating)) ? null : Number(record.imdb_rating))
    : (voteValue(record.imdb_votes) || null);
  const av = metric(a), bv = metric(b);
  if (av == null && bv != null) return 1;
  if (bv == null && av != null) return -1;
  if (av != null && bv != null && av !== bv) return direction * (av - bv);
  return tie();
}

const SECTION_MODES: FilterRequest['mode'][] = [
  'series', 'movie', 'netflix-series', 'netflix-movie',
  'popularity-series', 'popularity-movie'
];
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

  let list = records.filter(record => {
    if (globalSearch) {
      // If the whole query is a known credited person's full name, match that
      // exact credit only. This avoids common name tokens accidentally pulling
      // in hundreds of unrelated records.
      const creditedIds = creditedPersonIds.get(query);
      if (creditedIds) return creditedIds.has(record.uid);
      const haystack = normalize(record.searchText || record.title);
      return tokens.every(token => haystack.includes(token));
    }
    if (request.favoritesOnly) {
      if (!favorites.has(record.uid)) return false;
    } else if (!recordMatchesMode(record, request.mode)) return false;
    if (request.mode.startsWith('popularity') && !request.favoritesOnly &&
      !popularityAllowed.has(record.uid)) return false;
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

function filter(request: FilterRequest): FilterResponse {
  const currentBase = buildBase(request, request.mode, request.favoritesOnly);
  const queryIsActive = normalize(request.query).length > 0;
  const ids = queryIsActive || request.year === 'all'
    ? currentBase.ids
    : currentBase.ids.filter(id => recordYearById.get(id) === request.year);
  const sectionBases = queryIsActive ? [] : SECTION_MODES.map(mode => ({
    mode,
    ...(mode === request.mode && !request.favoritesOnly
      ? currentBase
      : buildBase(request, mode, false))
  }));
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
    recordYearById.clear();
    creditedPersonIds.clear();
    for (const record of records) recordYearById.set(record.uid, record.year);
    preparePopularityExclusions();
    ctx.postMessage({ type: 'READY', count: records.length, popularityAvailable: popularityAllowed.size });
  } else if (message?.type === 'PEOPLE_INDEX' && message.people && typeof message.people === 'object') {
    creditedPersonIds.clear();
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
