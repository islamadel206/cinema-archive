#!/usr/bin/env node
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
const SEED_PATH = path.join(ROOT, 'data/recommendations-research.json');
const SOURCE_PATH = path.join(ROOT, 'assets/js/data.js');
const OUTPUT_PATH = path.join(ROOT, 'src/lib/recommendations.generated.ts');
const CATEGORIES = ['game-night'];

function normalize(value) {
  return String(value ?? '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

function uidFor(record) {
  if (typeof record?.uid === 'string' && record.uid) return record.uid;
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  const suffix = record.collectionKey === 'popularity' ? '-community' : '';
  return 'ca-' + collection + '-' + record.kind + '-' + record.year + '-' +
    stableSlug(record.slugTitle || record.title) + suffix;
}

const TMDB_GENRE_NAMES = new Map([
  [28, 'أكشن'], [12, 'مغامرة'], [16, 'رسوم متحركة'], [35, 'كوميديا'],
  [80, 'جريمة'], [99, 'وثائقي'], [18, 'دراما'], [10751, 'عائلي'],
  [14, 'فانتازيا'], [36, 'تاريخي'], [27, 'رعب'], [10402, 'موسيقى'],
  [9648, 'غموض'], [10749, 'رومانسية'], [878, 'خيال علمي'],
  [10770, 'تلفزيوني'], [53, 'إثارة'], [10752, 'حرب'], [37, 'غربي']
]);

function mapTmdbGenres(ids) {
  return [...new Set((Array.isArray(ids) ? ids : [])
    .map(id => TMDB_GENRE_NAMES.get(Number(id)))
    .filter(Boolean))];
}

function parseSource(source) {
  const sandbox = vm.createContext({});
  vm.runInContext(source +
    '\n;globalThis.__RECOMMENDATION_DATA={SERIES,MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS};',
    sandbox, { timeout: 15000, filename: 'assets/js/data.js' });
  const data = sandbox.__RECOMMENDATION_DATA;
  for (const key of ['SERIES', 'MOVIES', 'NETFLIX_SERIES', 'NETFLIX_MOVIES', 'POPULARITY_RECORDS']) {
    if (!Array.isArray(data?.[key])) throw new Error('تعذر قراءة المصدر الأساسي: ' + key);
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

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }));
  return results;
}

function allMovieRecords(data) {
  return [
    ...data.MOVIES.map(record => ({ ...record, __section: 'movie' })),
    ...data.NETFLIX_MOVIES.map(record => ({ ...record, __section: 'netflix-movie' })),
    ...data.POPULARITY_RECORDS.filter(record => record.kind === 'movie')
      .map(record => ({ ...record, __section: 'popularity-movie' }))
  ];
}

function findExisting(records, item) {
  const exact = records.filter(record =>
    record.kind === 'movie' &&
    Number(record.year) === Number(item.year) &&
    [record.title, ...(Array.isArray(record.titleAliases) ? record.titleAliases : [])]
      .some(title => normalize(title) === normalize(item.title))
  );
  const priority = record =>
    record.__section === 'movie' ? 4 :
    record.__section === 'netflix-movie' ? 3 :
    record.__section === 'popularity-movie' ? 2 : 1;
  exact.sort((a, b) => priority(b) - priority(a));
  return exact[0] || null;
}

async function fetchJson(url, timeoutMs = 12000) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CINEMA-ARCHIVE-Recommendations/1.0 (+https://github.com/islamadel206/cinema-archive)'
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) {
        const error = new Error('HTTP ' + response.status + ' from ' + new URL(url).hostname);
        if (response.status !== 408 && response.status !== 429 && response.status < 500) throw error;
        lastError = error;
      } else {
        return await response.json();
      }
    } catch (error) {
      lastError = error;
      const status = Number(String(error?.message || '').match(/HTTP (\d{3})/)?.[1] || 0);
      // Permanent client errors (notably a revoked TMDB key) should not
      // consume three network retries; move directly to the next provider.
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) break;
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 400));
  }
  throw new Error('بعد 3 محاولات: ' + String(lastError?.message || lastError || 'تعذر الاتصال'));
}

function textValue(value) {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (!value || typeof value !== 'object') return '';
  return String(value.plainText || value.text || value.value || value.name || '').trim();
}

function candidatesFrom(payload) {
  const arrays = [
    payload?.titles, payload?.results,
    payload?.data?.titles, payload?.data?.results,
    payload?.data?.items, payload?.items
  ];
  const results = arrays.filter(Array.isArray).flat();
  if (payload?.title && typeof payload.title === 'object') results.push(payload.title);
  if (payload?.data?.title && typeof payload.data.title === 'object') results.push(payload.data.title);
  return [...new Set(results.filter(value => value && typeof value === 'object'))];
}

function imdbCandidateIdentity(record) {
  const id = String(record.id || record.titleId || record.title_id || '').trim();
  if (!/^tt\d{5,12}$/.test(id)) return null;
  const typeValue = record.titleType?.id || record.titleType?.text ||
    record.title_type?.id || record.title_type?.text ||
    record.type?.id || record.type?.text || record.type || '';
  const type = String(typeValue).toUpperCase().replace(/[ -]/g, '_');
  if (type && !['MOVIE', 'TV_MOVIE', 'FEATURE'].includes(type)) return null;
  const yearValue = record.startYear ?? record.start_year ??
    record.releaseYear?.year ?? record.releaseYear ??
    record.year ?? record.releaseDate?.year;
  if (Number(yearValue) !== Number(record.__requestedYear)) return null;
  const titleValues = [
    textValue(record.primaryTitle), textValue(record.titleText),
    textValue(record.title), textValue(record.name),
    textValue(record.originalTitle), textValue(record.originalTitleText)
  ].filter(Boolean);
  const names = titleValues.map(normalize);
  if (!names.includes(record.__requestedTitle)) return null;
  return id;
}

async function resolveImdbId(item) {
  const curatedId = String(item.imdb_id || item.imdbId || '').trim();
  if (curatedId) {
    if (!/^tt\d{5,12}$/.test(curatedId) || item.imdb_id_verified !== true ||
        String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + curatedId + '/') {
      throw new Error('معرّف IMDb المثبت في قائمة الترشيحات يفتقد إثباتًا مباشرًا من صفحة IMDb: ' + item.title);
    }
    item.genres = Array.isArray(item.genres) ? item.genres : [];
    return curatedId;
  }

  const reasons = [];
  const apiKey = String(process.env.TMDB_API_KEY || '').trim();

  // Use TMDB's exact title/year lookup first. Its external_ids endpoint returns
  // the canonical IMDb ID, then add-work independently verifies the same
  // title/year/IMDb triple before it modifies the authoritative catalog.
  if (apiKey) {
    try {
      const searchUrl = new URL('https://api.themoviedb.org/3/search/movie');
      searchUrl.searchParams.set('api_key', apiKey);
      searchUrl.searchParams.set('query', item.title);
      searchUrl.searchParams.set('year', String(item.year));
      const payload = await fetchJson(searchUrl.toString(), 10000);
      const results = Array.isArray(payload?.results) ? payload.results : [];
      const match = results.find(result =>
        Number(String(result.release_date || '').slice(0, 4)) === Number(item.year) &&
        [result.title, result.original_title].some(title => normalize(title) === normalize(item.title))
      );
      if (match?.id) {
        item.genres = mapTmdbGenres(match.genre_ids);
        const detailsUrl = new URL('https://api.themoviedb.org/3/movie/' + match.id + '/external_ids');
        detailsUrl.searchParams.set('api_key', apiKey);
        const external = await fetchJson(detailsUrl.toString(), 10000);
        const id = String(external?.imdb_id || '').trim();
        if (/^tt\d{5,12}$/.test(id)) return id;
        reasons.push('TMDB returned no IMDb ID for the exact title/year match');
      } else {
        reasons.push('TMDB did not return an exact title/year match');
      }
    } catch (error) {
      reasons.push('TMDB: ' + String(error?.message || error).slice(0, 140));
    }
  }

  // Fallbacks are still bounded and identity-checked. Search ranking alone
  // never chooses a work: type, title, year and permanent IMDb ID must agree.
  const queryList = [item.title + ' ' + item.year, item.title];
  for (const query of queryList) {
    try {
      const url = new URL('https://api.imdbapi.dev/search/titles');
      url.searchParams.set('query', query);
      url.searchParams.set('limit', '15');
      const payload = await fetchJson(url.toString(), 9000);
      const candidates = candidatesFrom(payload).map(candidate => ({
        ...candidate,
        __requestedYear: item.year,
        __requestedTitle: normalize(item.title)
      }));
      const matches = candidates.map(imdbCandidateIdentity).filter(Boolean);
      if (matches.length) return matches[0];
    } catch (error) {
      reasons.push('IMDb: ' + String(error?.message || error).slice(0, 140));
    }
  }

  // The archive's poster pipeline already uses IMDb's public suggestion
  // endpoint. It does not need an API key; require an exact title, year and
  // movie type so a high-ranked but unrelated search row can never be picked.
  for (const query of [item.title + ' ' + item.year, item.title]) {
    try {
      const url = 'https://v3.sg.media-imdb.com/suggestion/x/' +
        encodeURIComponent(query) + '.json';
      const payload = await fetchJson(url, 9000);
      const rows = Array.isArray(payload?.d) ? payload.d : [];
      const match = rows.find(row => {
        const id = String(row?.id || '').trim();
        const title = String(row?.l || '').trim();
        const year = Number(row?.y);
        const qid = String(row?.qid || '').toLowerCase().replace(/[^a-z]/g, '');
        return /^tt\d{5,12}$/.test(id) &&
          normalize(title) === normalize(item.title) &&
          year === Number(item.year) &&
          (!qid || ['movie', 'feature'].includes(qid));
      });
      if (match) return String(match.id);
    } catch (error) {
      reasons.push('IMDb suggestion: ' + String(error?.message || error).slice(0, 140));
    }
  }

  try {
    const url = 'https://v3-cinemeta.strem.io/catalog/movie/top/search=' +
      encodeURIComponent(item.title + ' ' + item.year) + '.json';
    const payload = await fetchJson(url, 9000);
    const matches = (Array.isArray(payload?.metas) ? payload.metas : []).filter(meta => {
      const sourceTitle = normalize(meta.name || meta.title || '');
      const sourceYear = Number(String(meta.releaseInfo || meta.released || meta.year || '')
        .match(/\b(?:19|20)\d{2}\b/)?.[0]);
      return sourceTitle === normalize(item.title) && sourceYear === Number(item.year) &&
        (!meta.type || ['movie', 'feature'].includes(String(meta.type).toLowerCase()));
    });
    const id = String(matches[0]?.imdb_id || matches[0]?.id || '').trim();
    if (/^tt\d{5,12}$/.test(id)) return id;
  } catch (error) {
    reasons.push('Cinemeta: ' + String(error?.message || error).slice(0, 140));
  }

  throw new Error('لم أجد تطابق IMDb مؤكدًا لـ "' + item.title + '" (' + item.year + '). ' + reasons.join(' · '));
}


async function main() {
  const seed = JSON.parse(await readFile(SEED_PATH, 'utf8'));
  if (seed.schemaVersion !== 1 || !Array.isArray(seed.films) || seed.films.length !== 120) {
    throw new Error('ملف الترشيحات يجب أن يحتوي على 120 فيلمًا بالضبط.');
  }
  for (const category of CATEGORIES) {
    const group = seed.films.filter(item => item.category === category);
    if (group.length !== 120) throw new Error(category + ': القائمة الموحدة يجب أن تحتوي على 120 فيلمًا، الموجود ' + group.length + '.');
    const priorities = group.map(item => Number(item.priority)).sort((a, b) => a - b);
    if (priorities.some((value, index) => value !== index + 1)) {
      throw new Error(category + ': ترتيب الأولوية يجب أن يكون متصلًا من 1 إلى 40 دون تكرار.');
    }
  }
  const seenTitles = new Set();
  for (const item of seed.films) {
    if (!CATEGORIES.includes(item.category) || !item.title || !Number.isInteger(Number(item.year)) ||
        Number(item.year) < 1900 || Number(item.year) > 2200) {
      throw new Error('يوجد اختيار غير صالح في ملف الترشيحات: ' + JSON.stringify(item));
    }
    if (item.imdb_id && (
      item.imdb_id_verified !== true ||
      String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + item.imdb_id + '/'
    )) {
      throw new Error('معرّف IMDb المثبت يفتقد صفحة مصدر مباشرة: ' + item.title);
    }
    const key = normalize(item.title) + '|' + Number(item.year);
    if (seenTitles.has(key)) throw new Error('ترشيح مكرر: ' + item.title + ' (' + item.year + ')');
    seenTitles.add(key);
  }

  let source = await readFile(SOURCE_PATH, 'utf8');
  let data = parseSource(source);
  let records = allMovieRecords(data);
  const posterManifest = JSON.parse(await readFile(path.join(ROOT, 'assets/data/posters.json'), 'utf8'));
  if (posterManifest?.version !== 1 || !posterManifest?.posters) {
    throw new Error('ملف هوية البوسترات غير صالح؛ أوقفنا الاستيراد لمنع التكرار.');
  }

  if (process.argv.includes('--check')) {
    const missingProof = seed.films.filter(item =>
      item.imdb_id && (item.imdb_id_verified !== true ||
        String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + item.imdb_id + '/')
    );
    if (missingProof.length) throw new Error('يوجد معرّف IMDb مثبت دون صفحة مصدر مباشرة: ' +
      missingProof.map(item => item.title).join(', '));
    for (const item of seed.films.filter(value => value.existingUid)) {
      const expected = records.find(record => uidFor(record) === item.existingUid);
      if (!expected || expected.kind !== 'movie' ||
          Number(expected.year) !== Number(item.year) ||
          normalize(expected.title) !== normalize(item.title)) {
        throw new Error('المعرف السابق لا يطابق العمل: ' + item.title + ' (' + item.year + ').');
      }
    }
    // Prove the authoritative MOVIES insertion is safe without writing the file.
    const closing = findArrayClosingBracket(source, 'MOVIES');
    const probe = {
      year: 2200, rank: 999999, title: '__CINEMA_RECOMMENDATION_INSERTION_PROBE__',
      imdb_rating: null, imdb_votes: '—', kind: 'movie', genres: '', imdb_id: 'tt99999999'
    };
    const beforeClosing = source.slice(0, closing).trimEnd();
    const separator = beforeClosing.endsWith(',') ? '' : ',';
    const simulated = source.slice(0, closing).trimEnd() + separator + '\n  ' +
      JSON.stringify(probe) + '\n' + source.slice(closing);
    const parsed = parseSource(simulated);
    if (parsed.MOVIES.length !== data.MOVIES.length + 1 ||
        parsed.MOVIES.at(-1)?.title !== probe.title) {
      throw new Error('Safe insertion simulation failed for the researched recommendation records.');
    }
    console.log('Recommendation seed check passed: 120 films, 120 Game Night-style films in one category, complete priority order, verified pinned IMDb IDs, all saved UIDs and safe MOVIES insertion.');
    return;
  }

  const outputByWork = new Map();
  const newCandidates = [];
  const newlyAddedUids = [];
  console.log('Preparing ' + seed.films.length + ' externally researched recommendations.');
  for (let index = 0; index < seed.films.length; index++) {
    const item = seed.films[index];
    const existing = findExisting(records, item);
    if (item.existingUid) {
      const expected = records.find(record => uidFor(record) === item.existingUid);
      if (!expected || Number(expected.year) !== Number(item.year) ||
          normalize(expected.title) !== normalize(item.title)) {
        throw new Error('المعرف السابق لا يطابق العمل: ' + item.title + ' (' + item.year + ') / ' + item.existingUid);
      }
    }
    const key = normalize(item.title) + '|' + Number(item.year);
    if (existing) {
      outputByWork.set(key, { uid: uidFor(existing), category: item.category, priority: item.priority });
      console.log('[' + (index + 1) + '/120] Reused exact existing identity: ' + item.title + ' (' + item.year + ')');
    } else {
      newCandidates.push({ item, index, key });
    }
  }

  // Resolve identities in parallel; each resolver accepts only an exact
  // title/year IMDb mapping, or a directly pinned IMDb title-page proof.
  const resolvedCandidates = await mapLimit(newCandidates, 4, async (candidate, batchIndex) => {
    const imdbId = await resolveImdbId(candidate.item);
    if (!/^tt\d{5,12}$/.test(imdbId)) {
      throw new Error('IMDb identity is invalid for ' + candidate.item.title + ' (' + candidate.item.year + ').');
    }
    return { ...candidate, imdbId };
  });

  const posterIds = posterManifest.posters || {};
  const knownImdbIds = new Map();
  for (const record of records) {
    const id = String(record.imdb_id || posterIds[uidFor(record)]?.id || '').trim();
    if (/^tt\d{5,12}$/.test(id)) knownImdbIds.set(id, record);
  }

  const nextRankByYear = new Map();
  for (const record of data.MOVIES) {
    const year = Number(record.year);
    const current = Math.max(nextRankByYear.get(year) || 0, Number(record.rank) || 0);
    nextRankByYear.set(year, current);
  }

  const newRecords = [];
  for (const candidate of resolvedCandidates) {
    const { item, index, key, imdbId } = candidate;
    const conflicting = knownImdbIds.get(imdbId);
    if (conflicting) {
      const sameWork = Number(conflicting.year) === Number(item.year) &&
        [conflicting.title, ...(Array.isArray(conflicting.titleAliases) ? conflicting.titleAliases : [])]
          .some(value => normalize(value) === normalize(item.title));
      if (!sameWork) {
        throw new Error('IMDb ID collision: ' + item.title + ' (' + item.year + ') shares ' +
          imdbId + ' with ' + conflicting.title + ' (' + conflicting.year + ').');
      }
      outputByWork.set(key, { uid: uidFor(conflicting), category: item.category, priority: item.priority });
      continue;
    }

    const year = Number(item.year);
    const rank = (nextRankByYear.get(year) || 0) + 1;
    nextRankByYear.set(year, rank);
    const genreValues = Array.isArray(item.genres) ? item.genres :
      String(item.genres || '').split(/[،,;|]/).map(value => value.trim()).filter(Boolean);
    const record = {
      year,
      rank,
      title: item.title,
      imdb_rating: null,
      imdb_votes: '—',
      kind: 'movie',
      genres: [...new Set(genreValues)].join('، '),
      imdb_id: imdbId,
      ...(typeof item.poster_url === 'string' &&
          /^https:\/\/(?:m\.media-amazon\.com\/images\/M|image\.tmdb\.org\/t\/p\/(?:original|w\d+))\/.+\.(?:jpg|jpeg|png|webp)$/i.test(item.poster_url)
        ? { poster_url: item.poster_url }
        : {})
    };
    const uid = uidFor(record);
    if (records.some(existing => uidFor(existing) === uid) ||
        newRecords.some(existing => uidFor(existing) === uid)) {
      throw new Error('Duplicate stable archive UID would be created for ' + item.title + ' (' + year + ').');
    }
    newRecords.push(record);
    knownImdbIds.set(imdbId, record);
    outputByWork.set(key, { uid, category: item.category, priority: item.priority });
    newlyAddedUids.push(uid);
    console.log('[' + (index + 1) + '/120] Prepared verified archive record: ' +
      item.title + ' (' + year + ') · ' + uid);
  }

  if (newRecords.length) {
    const closing = findArrayClosingBracket(source, 'MOVIES');
    const beforeClosing = source.slice(0, closing).trimEnd();
    const separator = beforeClosing.endsWith(',') ? '' : ',';
    const inserted = newRecords.map(record => '  ' + JSON.stringify(record)).join(',\n');
    const updatedSource = source.slice(0, closing).trimEnd() + separator + '\n' +
      inserted + '\n' + source.slice(closing);
    const parsed = parseSource(updatedSource);
    if (parsed.MOVIES.length !== data.MOVIES.length + newRecords.length) {
      throw new Error('The researched films could not be inserted into the authoritative MOVIES array safely.');
    }
    for (const record of newRecords) {
      const saved = parsed.MOVIES.find(item =>
        Number(item.year) === Number(record.year) &&
        String(item.imdb_id || '') === record.imdb_id &&
        normalize(item.title) === normalize(record.title)
      );
      if (!saved) throw new Error('The inserted source record failed its IMDb/title/year integrity check: ' + record.title);
    }
    source = updatedSource;
    data = parseSource(source);
    records = allMovieRecords(data);
    await writeFile(SOURCE_PATH, source, 'utf8');
    console.log('Inserted ' + newRecords.length + ' new movie records into the authoritative MOVIES source in one validated write.');
  }

  const output = seed.films.map(item => {
    const key = normalize(item.title) + '|' + Number(item.year);
    return outputByWork.get(key);
  }).filter(Boolean);
  if (output.length !== 120 || output.some(item => !item.uid) ||
      new Set(output.map(item => item.uid)).size !== 120) {
    throw new Error('لم تكتمل القائمة إلى 120 هوية فريدة؛ أوقفنا النشر لتجنب التكرار أو النقص.');
  }
  const generated = [
    "export type RecommendationCategory = 'game-night';",
    '',
    'export interface CuratedRecommendation {',
    '  uid: string;',
    '  category: RecommendationCategory;',
    '  priority: number;',
    '}',
    '',
    '// Generated only from the externally researched, reviewed shortlist.',
    'export const curatedRecommendations: CuratedRecommendation[] = ' +
      JSON.stringify(output, null, 2) + ';',
    ''
  ].join('\n');
  await writeFile(OUTPUT_PATH, generated, 'utf8');

  const counts = Object.fromEntries(CATEGORIES.map(category => [
    category, output.filter(item => item.category === category).length
  ]));
  const summary = [
    '## Curated film recommendations imported',
    '',
    '- Total recommendations: **' + output.length + '**',
    '- New archive records added: **' + newlyAddedUids.length + '**',
    '- Existing exact identities reused: **' + (output.length - newlyAddedUids.length) + '**',
    ...CATEGORIES.map(category => '- ' + category + ': **' + counts[category] + '** films'),
    '',
    'All 120 films stay in one Game Night-like list and use the normal catalogue, poster, synopsis, awards and PosterCard paths.'
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  const addedUnique = [...new Set(newlyAddedUids)];
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT,
      'added_uids=' + addedUnique.join(',') + '\n' +
      'added_count=' + addedUnique.length + '\n' +
      'recommendation_count=' + output.length + '\n');
  }
  console.log(JSON.stringify({ total: output.length, counts, newlyAdded: addedUnique.length }));
}

main().catch(error => {
  console.error('[RECOMMENDATION IMPORT] ' + String(error?.message || error));
  process.exitCode = 1;
});
