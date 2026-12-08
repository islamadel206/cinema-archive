#!/usr/bin/env node
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';

const DATA_PATH = path.join(process.cwd(), 'assets/js/data.js');
const POSTER_MANIFEST_PATH = path.join(process.cwd(), 'assets/data/posters.json');
const GENRE_MAP = new Map([
  ['action','أكشن'], ['action & adventure','أكشن'], ['adventure','مغامرة'],
  ['animation','رسوم متحركة'], ['biography','سيرة ذاتية'], ['comedy','كوميديا'],
  ['crime','جريمة'], ['documentary','وثائقي'], ['drama','دراما'], ['family','عائلي'],
  ['fantasy','فانتازيا'], ['history','تاريخي'], ['historical','تاريخي'], ['horror','رعب'],
  ['music','موسيقى'], ['musical','موسيقى'], ['mystery','غموض'], ['romance','رومانسية'],
  ['sci-fi','خيال علمي'], ['science fiction','خيال علمي'], ['sport','رياضة'],
  ['sports','رياضة'], ['thriller','إثارة'], ['suspense','إثارة'], ['war','حرب'],
  ['western','غربي'], ['news','أخبار'], ['talk-show','حواري'], ['talk show','حواري'],
  ['reality','واقعي'], ['reality-tv','واقعي'], ['politics','سياسي'], ['medical','طبي'],
  ['nature','طبيعة'], ['legal','قانوني']
]);
const ARABIC_GENRES = new Set([
  'أكشن','مغامرة','دراما','كوميديا','كوميديا سوداء','جريمة','إثارة','رعب','رعب نفسي',
  'غموض','خيال علمي','فانتازيا','رسوم متحركة','أنمي','مسلسلات قصيرة','وثائقي','تاريخي',
  'سيرة ذاتية','رومانسية','موسيقى','حرب','عائلي','رياضة','غربي','أخبار','حواري','طبي',
  'طبيعة','علمي','قانوني','واقعي','خيال','تجسس','سخرية','سياسي','إثارة نفسية',
  'إثارة سياسية','مراهقون','بقاء','نفسي'
]);

function normalize(value) {
  return String(value ?? '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

function uidFor(record) {
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  const suffix = record.collectionKey === 'popularity' ? '-community' : '';
  return 'ca-' + collection + '-' + record.kind + '-' + record.year + '-' +
    stableSlug(record.slugTitle || record.title) + suffix;
}

function parseData(source) {
  const sandbox = vm.createContext({});
  vm.runInContext(source +
    '\n;globalThis.__CINEMA_DATA={SERIES,MOVIES,OTHER_MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS};',
    sandbox, { timeout: 15000, filename: 'assets/js/data.js' });
  const data = sandbox.__CINEMA_DATA;
  for (const key of ['SERIES','MOVIES','OTHER_MOVIES','NETFLIX_SERIES','NETFLIX_MOVIES','POPULARITY_RECORDS']) {
    if (!Array.isArray(data?.[key])) throw new Error('قائمة البيانات غير صالحة: ' + key);
  }
  return data;
}

function findArrayClosingBracket(source, name) {
  const expression = new RegExp('const\\s+' + name + '\\s*=\\s*\\[');
  const match = expression.exec(source);
  if (!match) throw new Error('تعذر العثور على قائمة ' + name + ' في ملف البيانات.');
  const opening = match.index + match[0].lastIndexOf('[');
  let depth = 0;
  let quote = '';
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = opening; index < source.length; index++) {
    const ch = source[index];
    const next = source[index + 1];
    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') { blockComment = false; index++; }
      continue;
    }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; index++; continue; }
    if (ch === '/' && next === '*') { blockComment = true; index++; continue; }
    if (ch === '"' || ch === "'" || ch.charCodeAt(0) === 96) { quote = ch; continue; }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) return index;
    }
  }
  throw new Error('تعذر تحديد نهاية قائمة ' + name + '.');
}

function parseYear(value) {
  const match = String(value ?? '').match(/\b((?:19|20)\d{2})\b/);
  return match ? Number(match[1]) : null;
}


function releaseYear(meta) {
  return parseYear(meta?.released) ?? parseYear(meta?.releaseInfo) ?? parseYear(meta?.year);
}

function valueText(value) {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (!value || typeof value !== 'object') return '';
  return String(value.text || value.title || value.name || value.value || '').trim();
}

function collectTitleValues(details) {
  const values = [];
  const add = value => {
    if (Array.isArray(value)) {
      for (const item of value) add(item);
      return;
    }
    if (value && typeof value === 'object' && Array.isArray(value.items)) {
      add(value.items);
      return;
    }
    const text = valueText(value);
    if (text) values.push(text);
  };
  add(details?.primaryTitle);
  add(details?.originalTitle);
  add(details?.title);
  add(details?.name);
  add(details?.titleText);
  add(details?.originalTitleText);
  for (const key of [
    'akas', 'titleDisplay', 'alternateTitles', 'alternate_titles',
    'alternativeTitles', 'displayTitles', 'titles', 'aka'
  ]) add(details?.[key]);
  const addAkaEdges = value => {
    for (const edge of value?.edges || []) {
      add(edge?.node?.displayableProperty?.value?.plainText);
      add(edge?.node?.title);
      add(edge?.node?.text);
    }
  };
  addAkaEdges(details?.akas);
  addAkaEdges(details?.title?.akas);

  return [...new Map(values.map(value => [normalize(value), value])).values()];
}

function editDistance(left, right) {
  const a = String(left || '');
  const b = String(right || '');
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function titlesMatch(submitted, knownTitles) {
  const query = normalize(submitted);
  if (!query) return false;
  for (const raw of knownTitles || []) {
    const known = normalize(raw);
    if (!known) continue;
    if (query === known || query.replace(/\s/g, '') === known.replace(/\s/g, '')) return true;

    // A small spelling error is allowed only after IMDb ID, media type and year
    // have independently matched the selected work.
    const longest = Math.max(query.length, known.length);
    if (query.length === known.length && query.length >= 8) {
      let mismatches = [];
      for (let index = 0; index < query.length; index++) {
        if (query[index] !== known[index]) mismatches.push(index);
        if (mismatches.length > 2) break;
      }
      if (mismatches.length === 2 && mismatches[1] === mismatches[0] + 1 &&
          query[mismatches[0]] === known[mismatches[1]] &&
          query[mismatches[1]] === known[mismatches[0]]) return true;
    }
    if (Math.min(query.length, known.length) >= 8 &&
        1 - editDistance(query, known) / longest >= 0.9) return true;

    const a = [...new Set(query.split(' ').filter(word => word.length > 1))];
    const b = [...new Set(known.split(' ').filter(word => word.length > 1))];
    const smaller = a.length <= b.length ? a : b;
    const larger = a.length <= b.length ? b : a;
    if (smaller.length >= 3 && smaller.every(word => larger.includes(word)) &&
        smaller.length / Math.max(1, larger.length) >= 0.8) return true;
  }
  return false;
}

function verifiedImdbTitleDetails(payload, { imdbId, kind, year, title }) {
  const candidates = [
    ...(Array.isArray(payload?.titles) ? payload.titles : []),
    ...(Array.isArray(payload?.results) ? payload.results : []),
    ...(Array.isArray(payload?.data?.titles) ? payload.data.titles : []),
    ...(Array.isArray(payload?.data?.results) ? payload.data.results : []),
    payload?.title,
    payload?.data?.title,
    payload?.data,
    payload?.result?.title,
    payload?.result,
    payload?.item,
    payload
  ].filter(value => value && typeof value === 'object' && !Array.isArray(value));
  const details = candidates.find(value =>
    String(value.id || value.titleId || value.title_id || '').trim() === imdbId
  ) || candidates[0];
  if (!details) return null;

  const sourceId = String(details.id || details.titleId || details.title_id || '').trim();
  const typeValue = details?.titleType?.id || details?.titleType?.text ||
    details?.title_type?.id || details?.title_type?.text ||
    details?.type?.id || details?.type?.text || details?.type || '';
  const sourceType = String(typeValue).toUpperCase().replace(/[ -]/g, '_');
  const allowedTypes = kind === 'movie'
    ? new Set(['MOVIE', 'TV_MOVIE'])
    : new Set(['TV_SERIES', 'TV_MINI_SERIES', 'SERIES', 'TV_SPECIAL']);
  const yearValue = details.startYear ?? details.start_year ??
    details.releaseYear?.year ?? details.releaseYear ??
    details.year ?? details.releaseDate?.year;
  const sourceYear = Number(yearValue);
  const names = collectTitleValues(details);
  const primaryTitle = valueText(details.primaryTitle) ||
    valueText(details.titleText) || valueText(details.title) || valueText(details.name);
  const originalTitle = valueText(details.originalTitle) ||
    valueText(details.originalTitleText);
  const identityVerified = sourceId === imdbId &&
    allowedTypes.has(sourceType) &&
    Number.isInteger(sourceYear) && sourceYear === Number(year);
  if (!identityVerified || !titlesMatch(title, names)) return null;

  const canonicalTitle = primaryTitle || originalTitle || names[0] || String(title || '').trim();
  return {
    id: sourceId,
    kind,
    year: sourceYear,
    primaryTitle,
    originalTitle,
    canonicalTitle,
    aliases: names.filter(value => normalize(value) !== normalize(canonicalTitle))
  };
}

function verifiedCinemetaAliasFallback({
  imdbId, kind, year, title,
  sourceMetaId, sourceYear, sourceTypeMatches,
  primaryTitle, knownTitles
}) {
  // Use this only after IMDb's own details + search endpoints are unavailable.
  // Cinemeta was requested through /meta/{kind}/{exactImdbId}; still require
  // the returned ID, type and year to match before accepting a near title.
  if (String(sourceMetaId || '').trim() !== imdbId ||
      sourceTypeMatches !== true ||
      Number(sourceYear) !== Number(year)) return null;
  const names = [...new Set([
    primaryTitle,
    ...(Array.isArray(knownTitles) ? knownTitles : [])
  ].map(value => String(value || '').trim()).filter(Boolean))];
  if (!titlesMatch(title, names)) return null;
  const canonicalTitle = String(primaryTitle || names[0] || '').trim();
  if (!canonicalTitle) return null;
  return {
    id: imdbId,
    kind,
    year: Number(year),
    primaryTitle: canonicalTitle,
    originalTitle: '',
    canonicalTitle,
    aliases: names.filter(value => normalize(value) !== normalize(canonicalTitle))
  };
}

function matchesVerifiedImdbTitle(payload, identity) {
  return !!verifiedImdbTitleDetails(payload, identity);
}

function readPosterManifest() {
  return readFile(POSTER_MANIFEST_PATH, 'utf8').then(raw => {
    const manifest = JSON.parse(raw);
    if (manifest?.version !== 1 || !manifest.posters ||
        typeof manifest.posters !== 'object' || Array.isArray(manifest.posters)) {
      throw new Error('ملف هوية البوسترات غير صالح؛ أوقفنا المطابقة لتجنب تكرار الأعمال.');
    }
    return manifest;
  });
}

function identityForRecord(record, posterManifest = null) {
  return String(record?.imdb_id ||
    posterManifest?.posters?.[uidFor(record)]?.id || '').trim();
}

function findTargetDuplicate(
  records,
  { imdbId = '', year = null, title = '', titleAliases = [] } = {},
  posterManifest = null
) {
  if (imdbId) {
    const byImdb = records.find(record =>
      identityForRecord(record, posterManifest) === imdbId
    );
    if (byImdb) return byImdb;
  }
  const incomingNames = [title, ...(Array.isArray(titleAliases) ? titleAliases : [])]
    .map(value => String(value || '').trim()).filter(Boolean);
  if (!incomingNames.length || !Number.isInteger(Number(year))) return null;
  return records.find(record => {
    if (Number(record.year) !== Number(year)) return false;
    const existingImdbId = identityForRecord(record, posterManifest);
    if (imdbId && existingImdbId && existingImdbId !== imdbId) return false;
    const existingNames = [record.title, ...(Array.isArray(record.titleAliases) ? record.titleAliases : [])];
    return incomingNames.some(name => existingNames.some(existingName =>
      existingImdbId || !imdbId
        ? titlesMatch(name, [existingName])
        : normalize(name) === normalize(existingName)
    ));
  }) || null;
}

function parseDate(value) {
  const input = String(value ?? '');
  let match = input.match(/\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/);
  if (match) return match[3] + '/' + match[2] + '/' + match[1];
  match = input.match(/\b(\d{2})\/(\d{2})\/((?:19|20)\d{2})\b/);
  return match ? match[1] + '/' + match[2] + '/' + match[3] : '';
}

function mapGenres(values) {
  const source = Array.isArray(values) ? values : String(values ?? '').split(/[،,;|]/);
  const result = [];
  for (const raw of source) {
    const name = String(raw ?? '').trim();
    if (!name) continue;
    if (ARABIC_GENRES.has(name)) result.push(name);
    else {
      const key = name.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
      const translated = GENRE_MAP.get(key);
      if (translated) result.push(translated);
    }
  }
  return [...new Set(result)].join('، ');
}

async function tmdbVerifiedMovieMeta({ imdbId, title, year }) {
  const apiKey = String(process.env.TMDB_API_KEY || '').trim();
  if (!apiKey) return null;
  const findUrl = new URL('https://api.themoviedb.org/3/find/' + imdbId);
  findUrl.searchParams.set('api_key', apiKey);
  findUrl.searchParams.set('external_source', 'imdb_id');
  const found = await fetchJson(findUrl.toString(), 12000);
  const movieRows = Array.isArray(found?.movie_results) ? found.movie_results : [];
  const expected = movieRows.find(row =>
    normalize(row.title || row.original_title) === normalize(title) &&
    parseYear(row.release_date) === Number(year) &&
    Number.isInteger(Number(row.id))
  );
  if (!expected) return null;

  const detailUrl = new URL('https://api.themoviedb.org/3/movie/' + expected.id);
  detailUrl.searchParams.set('api_key', apiKey);
  detailUrl.searchParams.set('append_to_response', 'external_ids');
  const detail = await fetchJson(detailUrl.toString(), 12000);
  const returnedImdbId = String(detail.external_ids?.imdb_id || detail.imdb_id || '').trim();
  const detailTitle = String(detail.title || detail.original_title || '').trim();
  const detailYear = parseYear(detail.release_date);
  if (returnedImdbId !== imdbId || normalize(detailTitle) !== normalize(title) ||
      detailYear !== Number(year)) return null;

  return {
    id: returnedImdbId,
    name: detailTitle,
    title: detailTitle,
    type: 'movie',
    released: detail.release_date,
    genres: Array.isArray(detail.genres) ? detail.genres.map(genre => genre.name) : [],
    poster: ''
  };
}

async function fetchJson(url, timeoutMs = 18000) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'CINEMA-ARCHIVE-Add-Work/1.0 (+https://github.com/islamadel206/cinema-archive)'
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error('مصدر البيانات أعاد HTTP ' + response.status + '.');
  return response.json();
}

async function writeOutputs(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  const lines = Object.entries(values).map(([key, value]) =>
    key + '=' + String(value ?? '').replace(/[\r\n]/g, ' ')
  );
  await appendFile(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
}

async function checkOnly() {
  const source = await readFile(DATA_PATH, 'utf8');
  const data = parseData(source);
  const posterManifest = await readPosterManifest();
  const total = ['SERIES','MOVIES','OTHER_MOVIES','NETFLIX_SERIES','NETFLIX_MOVIES','POPULARITY_RECORDS']
    .reduce((sum, key) => sum + data[key].length, 0);
  if (total < 1200) throw new Error('عدد سجلات الأرشيف أقل من المتوقع: ' + total);
  for (const key of ['SERIES','MOVIES']) {
    if (new Set(data[key].map(uidFor)).size !== data[key].length) {
      throw new Error('يوجد تكرار في معرفات قائمة ' + key + '.');
    }
    const closing = findArrayClosingBracket(source, key);
    const beforeClosing = source.slice(0, closing).trimEnd();
    const separator = beforeClosing.endsWith(',') ? '' : ',';
    const probe = {
      year: 2200,
      rank: 999999,
      title: '__CINEMA_ADD_WORK_INSERTION_PROBE__',
      imdb_rating: null,
      imdb_votes: '—',
      kind: key === 'MOVIES' ? 'movie' : 'series',
      genres: ''
    };
    const candidate = source.slice(0, closing).trimEnd() + separator + '\n  ' +
      JSON.stringify(probe) + '\n' + source.slice(closing);
    const parsed = parseData(candidate);
    if (parsed[key].length !== data[key].length + 1 ||
        parsed[key].at(-1)?.title !== probe.title) {
      throw new Error('Safe insertion simulation failed for ' + key + '.');
    }
    for (const other of ['SERIES','MOVIES','OTHER_MOVIES','NETFLIX_SERIES','NETFLIX_MOVIES','POPULARITY_RECORDS']) {
      const expected = data[other].length + (other === key ? 1 : 0);
      if (parsed[other].length !== expected) {
        throw new Error('Insertion simulation unexpectedly changed ' + other + ' while testing ' + key + '.');
      }
    }
  }
  const justifiedCommunityRecord = data.POPULARITY_RECORDS.find(record =>
    record.kind === 'series' && Number(record.year) === 2010 && normalize(record.title) === 'justified'
  );
  if (justifiedCommunityRecord) {
    if (findTargetDuplicate(data.SERIES, {
      imdbId: 'tt1489428', year: 2010, title: 'Justified'
    }, posterManifest)) {
      throw new Error('A popularity-only Justified record must not block adding the same series to the main archive.');
    }
    const promotedJustified = {
      year: 2010, rank: 999999, title: 'Justified', kind: 'series', imdb_id: 'tt1489428'
    };
    const withMainArchiveCopy = [...data.SERIES, promotedJustified];
    if (findTargetDuplicate(withMainArchiveCopy, {
      imdbId: 'tt1489428', year: 2010, title: 'Justified'
    }, posterManifest) !== promotedJustified) {
      throw new Error('An existing Justified record in the main archive must still be detected as a duplicate.');
    }
  }
  if (releaseYear({
    released: '2010-03-16T00:00:00.000Z',
    releaseInfo: '2010–2015',
    year: 2010
  }) !== 2010) {
    throw new Error('The original release date must determine the archive year automatically.');
  }
  const readyOrNotAliasFixture = {
    id: 'tt33978029',
    type: 'MOVIE',
    primaryTitle: 'Ready or Not 2: Here I Come',
    originalTitle: 'Ready or Not: Here I Come',
    startYear: 2026,
    titleDisplay: [{ country: 'US', title: 'Ready or Not 2: Here I Come' }],
    akas: [{ country: 'GB', title: 'Ready or Not: Here I Come' }]
  };
  const verifiedAlias = verifiedImdbTitleDetails(readyOrNotAliasFixture, {
    imdbId: 'tt33978029', kind: 'movie', year: 2026, title: 'Ready or Not: Here I Come'
  });
  if (!verifiedAlias || verifiedAlias.canonicalTitle !== 'Ready or Not 2: Here I Come' ||
      !verifiedAlias.aliases.some(value => normalize(value) === normalize('Ready or Not: Here I Come')) ||
      matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
        imdbId: 'tt00000000', kind: 'movie', year: 2026, title: 'Ready or Not: Here I Come'
      }) || matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
        imdbId: 'tt33978029', kind: 'series', year: 2026, title: 'Ready or Not: Here I Come'
      }) || matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
        imdbId: 'tt33978029', kind: 'movie', year: 2025, title: 'Ready or Not: Here I Come'
      }) || matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
        imdbId: 'tt33978029', kind: 'movie', year: 2026, title: 'Completely Different Work'
      })) {
    throw new Error('IMDb title matching must normalize aliases and enforce the exact ID, type and year.');
  }
  const cinemetaAliasFallback = verifiedCinemetaAliasFallback({
    imdbId: 'tt33978029', kind: 'movie', year: 2026,
    title: 'Ready or Not: Here I Come',
    sourceMetaId: 'tt33978029', sourceYear: 2026, sourceTypeMatches: true,
    primaryTitle: 'Ready or Not 2: Here I Come',
    knownTitles: ['Ready or Not 2: Here I Come']
  });
  if (!cinemetaAliasFallback ||
      cinemetaAliasFallback.canonicalTitle !== 'Ready or Not 2: Here I Come' ||
      verifiedCinemetaAliasFallback({
        imdbId: 'tt33978029', kind: 'movie', year: 2026,
        title: 'Ready or Not: Here I Come',
        sourceMetaId: 'tt9999999', sourceYear: 2026, sourceTypeMatches: true,
        primaryTitle: 'Ready or Not 2: Here I Come',
        knownTitles: ['Ready or Not 2: Here I Come']
      }) ||
      verifiedCinemetaAliasFallback({
        imdbId: 'tt33978029', kind: 'movie', year: 2026,
        title: 'Ready or Not: Here I Come',
        sourceMetaId: 'tt33978029', sourceYear: 2025, sourceTypeMatches: true,
        primaryTitle: 'Ready or Not 2: Here I Come',
        knownTitles: ['Ready or Not 2: Here I Come']
      }) ||
      verifiedCinemetaAliasFallback({
        imdbId: 'tt33978029', kind: 'movie', year: 2026,
        title: 'Ready or Not: Here I Come',
        sourceMetaId: 'tt33978029', sourceYear: 2026, sourceTypeMatches: false,
        primaryTitle: 'Ready or Not 2: Here I Come',
        knownTitles: ['Ready or Not 2: Here I Come']
      })) {
    throw new Error('Cinemeta emergency fallback must require the exact IMDb ID, type and year before accepting a close title.');
  }
  const nestedImdbFixture = {
    data: {
      id: 'tt12345678',
      titleType: { id: 'TV_SERIES', text: 'TV Series' },
      startYear: 2020,
      titleText: { text: 'The Example Show' },
      originalTitleText: { text: 'The Example Show' },
      titleDisplay: [{ title: 'The Example Show' }, { title: 'Le Spectacle Exemple' }]
    }
  };
  if (!matchesVerifiedImdbTitle(nestedImdbFixture, {
    imdbId: 'tt12345678', kind: 'series', year: 2020, title: 'Le Spectacle Exemple'
  }) || !titlesMatch('The Exampel Show', ['The Example Show'])) {
    throw new Error('Nested IMDb title payloads, regional aliases and small spelling differences must be recognized.');
  }
  const posterIdentityFixture = { year: 2010, rank: 1, title: 'Justified', kind: 'series' };
  const posterIdentityManifest = {
    version: 1,
    posters: { [uidFor(posterIdentityFixture)]: { id: 'tt1489428' } }
  };
  if (findTargetDuplicate([posterIdentityFixture], {
    imdbId: 'tt1489428', year: 2010, title: 'Justified'
  }, posterIdentityManifest) !== posterIdentityFixture ||
      findTargetDuplicate([posterIdentityFixture], {
        imdbId: 'tt9999999', year: 2010, title: 'Justified'
      }, posterIdentityManifest)) {
    throw new Error('Poster-manifest IMDb identities must prevent alias duplicates without confusing another IMDb title.');
  }
  const aliasRecord = {
    year: 2026, rank: 1, title: 'Ready or Not 2: Here I Come', kind: 'movie',
    titleAliases: ['Ready or Not: Here I Come'], imdb_id: 'tt33978029'
  };
  if (findTargetDuplicate([aliasRecord], {
    imdbId: 'tt33978029', year: 2026, title: 'Ready or Not: Here I Come'
  }) !== aliasRecord || !titlesMatch('READY-OR-NOT: HERE I COME', aliasRecord.titleAliases)) {
    throw new Error('Saved title aliases must resolve to the same canonical IMDb work.');
  }
  console.log('Add-work parser, target-collection duplicate checks and automatic premiere-year checks passed: ' + total + ' source records; movie and series insertion simulation OK.');
}

async function main() {
  if (process.argv.includes('--check')) return checkOnly();

  const title = String(process.env.ADD_WORK_TITLE || '').trim();
  const kind = String(process.env.ADD_WORK_KIND || '').trim();
  const year = Number(process.env.ADD_WORK_YEAR);
  const imdbId = String(process.env.ADD_WORK_IMDB_ID || '').trim();
  const requestId = String(process.env.ADD_WORK_REQUEST_ID || '').trim();

  if (title.length < 2 || title.length > 140) throw new Error('اسم العمل غير صالح.');
  if (!['movie','series'].includes(kind)) throw new Error('نوع العمل يجب أن يكون فيلمًا أو مسلسلًا.');
  if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new Error('سنة العرض غير صالحة.');
  if (!/^tt\d{5,12}$/.test(imdbId)) throw new Error('معرّف IMDb غير صالح.');
  if (!/^[a-z0-9-]{20,80}$/i.test(requestId)) throw new Error('معرّف الطلب غير صالح.');

  // Check the authoritative source before any upstream request. Exact IMDb
  // matches are conclusive, so a duplicate click can finish without a network call.
  const source = await readFile(DATA_PATH, 'utf8');
  const data = parseData(source);
  const posterManifest = await readPosterManifest();
  const listName = kind === 'movie' ? 'MOVIES' : 'SERIES';
  const targetRecords = data[listName];
  const markAlreadyPresent = async duplicate => {
    const existingUid = String(duplicate.uid || uidFor(duplicate));
    await writeOutputs({
      uid: existingUid,
      title: duplicate.title,
      year: duplicate.year,
      kind: duplicate.kind,
      imdb_id: duplicate.imdb_id || imdbId,
      already_present: true
    });
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY,
        '## العمل موجود بالفعل في المكتبة\n\n' +
        '- **العنوان:** ' + String(duplicate.title || title) + '\n' +
        '- **السنة:** ' + Number(duplicate.year || year) + '\n' +
        '- **النتيجة:** لم تتم إضافة نسخة مكررة، ولا يلزم أي إجراء إضافي.\n');
    }
    console.log('[ADD WORK] Already present: ' + existingUid + '. No duplicate was created.');
  };
  const imdbDuplicate = findTargetDuplicate(targetRecords, { imdbId }, posterManifest);
  if (imdbDuplicate) return markAlreadyPresent(imdbDuplicate);

  let meta = null;
  let cinemetaError = null;
  try {
    const payload = await fetchJson('https://v3-cinemeta.strem.io/meta/' + kind + '/' + imdbId + '.json', 12000);
    if (payload?.meta && typeof payload.meta === 'object') meta = payload.meta;
  } catch (error) {
    cinemetaError = String(error?.message || error).slice(0, 180);
  }

  // Use TMDB whenever Cinemeta is absent or disagrees with the requested
  // work. The lookup starts from the exact IMDb ID and verifies title, year,
  // and the returned external ID again before accepting the fallback.
  if (kind === 'movie' && process.env.TMDB_API_KEY) {
    const cinemetaTitle = String(meta?.name || meta?.title || '').trim();
    const cinemetaYear = releaseYear(meta);
    const cinemetaType = String(meta?.type || '').toLowerCase();
    const cinemetaId = String(meta?.id || meta?.imdb_id || '').trim();
    const cinemetaTypeValid = !cinemetaType || ['movie', 'feature'].includes(cinemetaType);
    const cinemetaIdentityMatches = !cinemetaId || cinemetaId === imdbId;
    const cinemetaLooksExact = !!meta && typeof meta === 'object' &&
      normalize(cinemetaTitle) === normalize(title) &&
      cinemetaYear === year && cinemetaTypeValid && cinemetaIdentityMatches;
    if (!cinemetaLooksExact) {
      try {
        const fallback = await tmdbVerifiedMovieMeta({ imdbId, title, year });
        if (fallback) {
          meta = fallback;
          console.log('[ADD WORK] Used TMDB after exact IMDb ID, title and premiere-year verification.');
        }
      } catch (error) {
        cinemetaError = [cinemetaError, String(error?.message || error).slice(0, 180)]
          .filter(Boolean).join(' · ');
      }
    }
  }

  const batchIdentityVerified =
    process.env.ADD_WORK_IDENTITY_VERIFIED === 'true' && kind === 'movie';
  let batchGenres = [];
  try {
    const parsedGenres = JSON.parse(String(process.env.ADD_WORK_GENRES || '[]'));
    if (Array.isArray(parsedGenres)) {
      batchGenres = parsedGenres.filter(value => typeof value === 'string' && value.trim());
    }
  } catch {
    batchGenres = [];
  }

  const hasExpectedMetadata = !!meta && typeof meta === 'object' &&
    normalize(meta.name || meta.title || '') === normalize(title) &&
    releaseYear(meta) === year &&
    ['movie', 'feature'].includes(String(meta.type || 'movie').toLowerCase()) &&
    (!String(meta.id || meta.imdb_id || '').trim() ||
      String(meta.id || meta.imdb_id || '').trim() === imdbId);

  // The recommendation importer only sets this flag after TMDB exact
  // title/year + IMDb external-ID verification, IMDb ID/type/year verification,
  // or a curated IMDb title-page proof. When that identity proof exists but a
  // secondary metadata reader disagrees or is unavailable, keep the canonical
  // identity and let the existing poster/synopsis/ratings enrichers fill the
  // optional fields instead of rejecting the whole curated batch.
  if (!hasExpectedMetadata && batchIdentityVerified) {
    meta = {
      id: imdbId,
      name: title,
      title,
      type: 'movie',
      year,
      genres: batchGenres,
      poster: ''
    };
    console.log('[ADD WORK] Accepted a batch-verified IMDb identity; metadata enrichment will complete through the archive pipeline.');
  }

  if (!meta || typeof meta !== 'object') {
    throw new Error('تعذر الحصول على بيانات العمل من Cinemeta أو تأكيدها عبر TMDB بالمعرّف والعنوان والسنة نفسها. ' +
      (cinemetaError || 'لا توجد نتيجة موثوقة من مصدر احتياطي.'));
  }
  const metaTitle = String(meta.name || meta.title || '').trim();
  const metaType = String(meta.type || kind).toLowerCase();
  if (!metaTitle && !metaType) throw new Error('مصدر العمل لم يُرجع بيانات تعريف يمكن التحقق منها.');
  // Cinemeta may expose a different display title, media-type label or
  // release-year variant. Resolve disagreements against the selected IMDb ID
  // instead of rejecting a valid original/alternate title.
  const metaAliases = collectTitleValues({
    primaryTitle: metaTitle || title,
    originalTitle: meta.originalTitle,
    title: meta.title,
    name: meta.name,
    aliases: meta.aliases
  });
  const metaYear = releaseYear(meta);
  const metaTypeValid = kind === 'movie'
    ? ['movie', 'feature'].includes(metaType)
    : ['series','tvseries','tvminiseries'].includes(metaType);
  // Only the exact primary/display title gets the no-extra-request fast path.
  // An original, regional, reordered or misspelled name must be checked against
  // the selected IMDb ID before we accept it as an alias.
  const metaPrimaryTitleMatches = normalize(metaTitle) === normalize(title);
  const sourceMetaId = String(meta.id || meta.imdb_id || '').trim();
  const metaIdentityMatches = !sourceMetaId || sourceMetaId === imdbId;
  let imdbIdentity = null;

  if (!metaPrimaryTitleMatches || metaYear !== year || !metaTypeValid || !metaIdentityMatches) {
    let imdbDetails;
    const identityInput = { imdbId, kind, year, title };
    const identityFailures = [];
    try {
      imdbDetails = await fetchJson('https://api.imdbapi.dev/titles/' + imdbId, 8000);
      imdbIdentity = verifiedImdbTitleDetails(imdbDetails, identityInput);
      if (!imdbIdentity) identityFailures.push('تفاصيل المعرف لم تطابق العنوان أو النوع أو السنة');
    } catch (error) {
      identityFailures.push(String(error?.message || error).slice(0, 180));
    }

    // Fallback for transient /titles/{id} failures: search IMDb by the submitted
    // name, then select only the row whose permanent ID exactly matches the
    // already selected work. Search ranking or title similarity never chooses
    // an identity on its own.
    if (!imdbIdentity) {
      try {
        const searchUrl = new URL('https://api.imdbapi.dev/search/titles');
        searchUrl.searchParams.set('query', title);
        searchUrl.searchParams.set('limit', '12');
        const searchPayload = await fetchJson(searchUrl.toString(), 9000);
        imdbIdentity = verifiedImdbTitleDetails(searchPayload, identityInput);
        if (!imdbIdentity) identityFailures.push('بحث IMDb لم يُرجع نفس المعرف مع الاسم والسنة والنوع المطلوبين');
      } catch (error) {
        identityFailures.push(String(error?.message || error).slice(0, 180));
      }
    }

    if (!imdbIdentity) {
      // Last-resort same-ID proof: the response was fetched from Cinemeta using
      // this exact IMDb ID, and its own ID, type and year still agree. Only a
      // near-match to an explicit primary/original/AKA title is accepted.
      imdbIdentity = verifiedCinemetaAliasFallback({
        imdbId, kind, year, title,
        sourceMetaId,
        sourceYear: metaYear,
        sourceTypeMatches: metaTypeValid,
        primaryTitle: metaTitle,
        knownTitles: metaAliases
      });
      if (imdbIdentity) {
        console.log('[ADD WORK] IMDb endpoints unavailable; accepted a verified Cinemeta title variation using the exact same IMDb ID, type and year.');
      }
    }
    if (!imdbIdentity) {
      throw new Error('لم نتمكن من تأكيد تطابق الاسم مع معرّف IMDb المختار بعد فحص التفاصيل والبحث الاحتياطي ومطابقة Cinemeta. لم نضف أي سجل حتى لا تختلط الأعمال. ' +
        identityFailures.join(' · '));
    }
    console.log('[ADD WORK] Resolved title variation using exact IMDb ID, type and year.');
  }

  const canonicalTitle = String(imdbIdentity?.canonicalTitle || metaTitle || title).trim();
  const verifiedMetaAliases = imdbIdentity
    ? metaAliases.filter(value => titlesMatch(value, [imdbIdentity.canonicalTitle, ...(imdbIdentity.aliases || [])]))
    : (metaIdentityMatches ? metaAliases : []);
  const canonicalAliases = [...new Map([
    title, ...(metaPrimaryTitleMatches ? [metaTitle] : []),
    ...verifiedMetaAliases, ...(imdbIdentity?.aliases || [])
  ].map(value => String(value || '').trim()).filter(Boolean)
    .map(value => [normalize(value), value])).values()]
    .filter(value => normalize(value) !== normalize(canonicalTitle))
    .slice(0, 20);

  const duplicate = findTargetDuplicate(targetRecords, {
    year, imdbId, title: canonicalTitle, titleAliases: canonicalAliases
  }, posterManifest);
  if (duplicate) return markAlreadyPresent(duplicate);

  const rank = targetRecords
    .filter(record => Number(record.year) === year)
    .reduce((highest, record) => Math.max(highest, Number(record.rank) || 0), 0) + 1;
  const record = {
    year,
    rank,
    title: canonicalTitle,
    ...(canonicalAliases.length ? { titleAliases: canonicalAliases } : {}),
    ...(parseDate(meta.released) && parseYear(meta.released) === year
      ? { premiere_date: parseDate(meta.released) } : {}),
    imdb_rating: null,
    imdb_votes: '—',
    kind,
    genres: mapGenres(meta.genres),
    imdb_id: imdbId
  };

  const closing = findArrayClosingBracket(source, listName);
  const beforeClosing = source.slice(0, closing).trimEnd();
  const separator = beforeClosing.endsWith(',') ? '' : ',';
  const updated = beforeClosing + separator + '\n  ' + JSON.stringify(record) + '\n' +
    source.slice(closing);
  parseData(updated);
  await writeFile(DATA_PATH, updated, 'utf8');

  const uid = uidFor(record);
  const summary = [
    '## إضافة عمل جديد للأرشيف', '',
    '| الحقل | القيمة |', '|---|---|',
    '| العنوان | ' + canonicalTitle.replace(/\|/g, '\\|') + ' |',
    '| النوع | ' + (kind === 'movie' ? 'فيلم' : 'مسلسل') + ' |',
    '| السنة | ' + year + ' |',
    '| IMDb | ' + imdbId + ' |',
    '| القسم | الأرشيف الأساسي |',
    '| التصنيفات | ' + (record.genres || 'لا تتوفر تصنيفات قابلة للمطابقة') + ' |',
    '| البوستر | سيتولى مولّد البوسترات العثور على صورة موثقة والتحقق منها |',
    '', 'سيُستكمل الطاقم والتفاصيل والجوائز والقصة عبر خطوط البيانات الحالية؛ لن تُنشأ قصة تخمينية.'
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  }
  await writeOutputs({ uid, title: metaTitle, year, kind, imdb_id: imdbId, already_present: false });
  console.log('Added ' + uid + ' (' + canonicalTitle + ', ' + year + ', ' + kind + ').');
}

main().catch(error => {
  console.error('[ADD WORK] ' + String(error?.message || error));
  process.exitCode = 1;
});
