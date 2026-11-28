/// <reference lib="webworker" />
import type { CatalogRecord, FilterRequest, FilterResponse } from './types';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let records: CatalogRecord[] = [];
const popularityAllowed = new Set<string>();

function titleTokens(value: string): string[] {
  const tokens = normalize(String(value).replace(/\\s*\\((?:19|20)\\d{2}\\)\\s*$/, '')).split(' ').filter(Boolean);
  while (tokens.length > 1 && ['the', 'a', 'an'].includes(tokens[0])) tokens.shift();
  return tokens;
}

function closeTitle(left: string, right: string): boolean {
  const a = titleTokens(left), b = titleTokens(right);
  if (!a.length || !b.length) return false;
  if (a.join(' ') === b.join(' ')) return true;
  const tail = (longer: string[], shorter: string[]) =>
    longer.length > shorter.length && shorter.some(token => token.length >= 6) &&
    longer.slice(-shorter.length).join(' ') === shorter.join(' ');
  if (tail(a, b) || tail(b, a)) return true;
  const numbersA = a.filter(token => /^\\d+$/.test(token)).join('|');
  const numbersB = b.filter(token => /^\\d+$/.test(token)).join('|');
  if (numbersA !== numbersB) return false;
  const setA = new Set(a), setB = new Set(b);
  let common = 0;
  setA.forEach(token => { if (setB.has(token)) common++; });
  const minimum = Math.min(setA.size, setB.size);
  const maximum = Math.max(setA.size, setB.size);
  return minimum >= 2 && common / minimum >= 1 && common / maximum >= 0.62;
}

function preparePopularityExclusions(): void {
  popularityAllowed.clear();
  const archiveByKindYear = new Map<string, CatalogRecord[]>();
  for (const record of records) {
    if (record.collectionKey === 'popularity') continue;
    const key = `${record.kind}|${record.year}`;
    const bucket = archiveByKindYear.get(key) || [];
    bucket.push(record);
    archiveByKindYear.set(key, bucket);
  }
  for (const record of records) {
    if (record.collectionKey !== 'popularity') continue;
    let duplicate = false;
    for (const offset of [-1, 0, 1]) {
      const candidates = archiveByKindYear.get(`${record.kind}|${record.year + offset}`) || [];
      for (const candidate of candidates) {
        const candidateNames = [candidate.title, ...(candidate.searchAliases || [])];
        if (candidateNames.some(name => closeTitle(record.title, name))) {
          duplicate = true;
          break;
        }
      }
      if (duplicate) break;
    }
    if (!duplicate) popularityAllowed.add(record.uid);
  }
}

function normalize(value: unknown): string {
  return String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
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

function premiereTimestamp(record: CatalogRecord): number {
  const match = String(record.premiere_date || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return Date.UTC(record.year, 0, 1);
  return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
}

function recordMatchesMode(record: CatalogRecord, mode: FilterRequest['mode']): boolean {
  switch (mode) {
    case 'series': return !record.collectionKey && !record.netflix && record.kind === 'series';
    case 'movie': return !record.collectionKey && !record.netflix && record.kind === 'movie';
    case 'netflix-series': return !!record.netflix && record.kind === 'series';
    case 'netflix-movie': return !!record.netflix && record.kind === 'movie';
    case 'popularity-series': return record.collectionKey === 'popularity' && record.kind === 'series';
    case 'popularity-movie': return record.collectionKey === 'popularity' && record.kind === 'movie';
  }
}

function compareRecords(a: CatalogRecord, b: CatalogRecord, request: FilterRequest): number {
  const direction = request.direction === 'desc' ? -1 : 1;
  const tie = () => (Number(a.rank) || 0) - (Number(b.rank) || 0)
    || a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });

  if (request.sort === 'date') {
    const yearDiff = a.year - b.year;
    if (yearDiff) return direction * yearDiff;
    return direction * (premiereTimestamp(a) - premiereTimestamp(b)) || tie();
  }
  if (request.mode.startsWith('popularity') &&
      a.collectionKey === 'popularity' && b.collectionKey === 'popularity') {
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

function filter(request: FilterRequest): FilterResponse {
  const query = normalize(request.query);
  const tokens = query.split(' ').filter(Boolean);
  const globalSearch = tokens.length > 0;
  const favorites = new Set(request.favorites);
  const watched = new Set(request.watched);

  let list = records.filter(record => {
    if (globalSearch) {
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
    if (request.minRating > 0 && Number(record.imdb_rating || 0) < request.minRating) return false;
    if (request.genres.length && !request.genres.every(genre => record.genreTags.includes(genre))) return false;
    if (request.hideWatched && watched.has(record.uid)) return false;
    if (request.onlyWatched && !watched.has(record.uid)) return false;
    return true;
  });

  if (globalSearch) {
    const seen = new Set<string>();
    list = list.filter(record => {
      const key = `${record.kind}|${normalize(record.title)}|${record.year}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  const yearCounts: Record<string, number> = {};
  for (const record of list) yearCounts[String(record.year)] = (yearCounts[String(record.year)] || 0) + 1;
  const totalBeforeYear = list.length;
  if (!globalSearch && request.year !== 'all') list = list.filter(record => record.year === request.year);
  list.sort((a, b) => compareRecords(a, b, request));

  return {
    requestId: request.requestId,
    ids: list.map(record => record.uid),
    yearCounts,
    totalBeforeYear,
    total: list.length
  };
}

ctx.onmessage = (event: MessageEvent) => {
  const message = event.data;
  if (message?.type === 'INIT' && Array.isArray(message.records)) {
    records = message.records as CatalogRecord[];
    preparePopularityExclusions();
    ctx.postMessage({ type: 'READY', count: records.length, popularityAvailable: popularityAllowed.size });
  } else if (message?.type === 'FILTER') {
    ctx.postMessage(filter(message as FilterRequest));
  }
};
