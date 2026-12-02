import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import { dirname, resolve } from 'node:path';
import {
  ALIASES, GENRE_SEARCH_TERMS, ANIME_TITLES,
  PSYCHOLOGICAL_HORROR_TITLES, LIMITED_SERIES_TITLES
} from './catalog-enrichment.mjs';

const root = process.cwd();
const read = path => readFile(resolve(root, path), 'utf8');
const output = path => resolve(root, 'public/data', path);

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'untitled';
}

function uidFor(record) {
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  return `ca-${collection}-${record.kind}-${record.year}-${stableSlug(record.slugTitle || record.title)}${record.collectionKey === 'popularity' ? '-community' : ''}`;
}

function splitGenres(value) {
  return String(value || '').split(/[،,]/).map(item => item.trim()).filter(Boolean);
}

function normalizeSearch(value) {
  const decoded = String(value || '')
    .replace(/&apos;?|&#0*39;?|&#x0*27;?/gi, "'")
    .replace(/&quot;?|&#0*34;?|&#x0*22;?/gi, '"')
    .replace(/&nbsp;?/gi, ' ')
    .replace(/&amp;?/gi, '&');
  return decoded.normalize('NFKD').replace(/[’‘]/g, "'").toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const aliases = ALIASES;
const genreSearchTerms = GENRE_SEARCH_TERMS;
const animeTitles = ANIME_TITLES;
const psychologicalTitles = PSYCHOLOGICAL_HORROR_TITLES;
const limitedTitles = LIMITED_SERIES_TITLES;

const source = await read('assets/js/data.js');
const sandbox = vm.createContext({});
vm.runInContext(`${source}\n;globalThis.__CINEMA_EXPORT={SERIES,MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS};`, sandbox, {
  timeout: 15000,
  filename: 'assets/js/data.js'
});
const exported = sandbox.__CINEMA_EXPORT;
if (!exported || !Array.isArray(exported.SERIES) || !Array.isArray(exported.MOVIES)) {
  throw new Error('The authoritative archive arrays could not be exported.');
}

const posterManifest = JSON.parse(await read('assets/data/posters.json'));
if (posterManifest.version !== 1 || !posterManifest.posters) throw new Error('Poster manifest is invalid.');
const posterMap = posterManifest.posters;

const synopsis = JSON.parse(await read('assets/data/synopsis-catalog.json'));
if (synopsis.schemaVersion !== 1 || !synopsis.records) throw new Error('Synopsis catalog is invalid.');

const sourceGroups = [
  exported.SERIES,
  exported.MOVIES,
  exported.NETFLIX_SERIES,
  exported.NETFLIX_MOVIES,
  exported.POPULARITY_RECORDS
];
const netflixAvailability = new Set(
  [...exported.NETFLIX_SERIES, ...exported.NETFLIX_MOVIES]
    .map(record => `${record.kind}|${normalizeSearch(record.title)}`)
);
const identityPoster = new Map();
for (const group of sourceGroups.slice(0, 4)) {
  for (const record of group) {
    const identity = `${record.kind}|${record.year}|${normalizeSearch(record.title)}`;
    const key = uidFor(record);
    if (posterMap[key]?.u) identityPoster.set(identity, posterMap[key]);
  }
}

// Ratings collected by scripts/build-ratings.mjs. They only fill gaps; data.js always wins.
let ratings = {};
try {
  const payload = JSON.parse(await read('assets/data/ratings.json'));
  if (payload.version !== 1 || !payload.ratings) throw new Error('Ratings file is invalid.');
  ratings = payload.ratings;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
function formatVotes(count) {
  if (count >= 999500) return `${Number((count / 1e6).toFixed(1))}M`;
  if (count >= 1000) return `${Math.round(count / 1000)}K`;
  return String(count);
}

const records = [];
const seen = new Set();
for (const [groupIndex, group] of sourceGroups.entries()) {
  for (const raw of group) {
    const record = structuredClone(raw);
    record.uid = uidFor(record);
    record.workIdentity = `${record.kind}|${normalizeSearch(record.title)}|${record.year}`;
    record.catalogSection = ['series', 'movie', 'netflix-series', 'netflix-movie', `popularity-${record.kind}`][groupIndex];
    record.netflixAvailable = netflixAvailability.has(`${record.kind}|${normalizeSearch(record.title)}`);
    if (seen.has(record.uid)) throw new Error(`Duplicate stable archive ID: ${record.uid}`);
    seen.add(record.uid);
    const key = record.uid;
    const identity = `${record.kind}|${record.year}|${normalizeSearch(record.title)}`;
    record.poster = posterMap[key] || identityPoster.get(identity) || null;
    const rated = ratings[key];
    // Ignore a stored rating if the poster identity changed after it was collected.
    if (rated && (!record.poster?.id || record.poster.id === rated.id)) {
      if (!(Number(record.imdb_rating) > 0)) record.imdb_rating = rated.rating;
      if (!record.imdb_votes || record.imdb_votes === '—') record.imdb_votes = formatVotes(rated.votes);
    }
    record.genreTags = splitGenres(record.genres);
    const normalizedTitle = normalizeSearch(record.title);
    if (record.genres?.includes('أنمي') || animeTitles.has(normalizedTitle)) record.genreTags.push('أنمي');
    if (record.genres?.includes('رعب نفسي') || psychologicalTitles.has(normalizedTitle)) record.genreTags.push('رعب نفسي');
    if (record.kind === 'series' && limitedTitles.has(normalizedTitle)) record.genreTags.push('مسلسلات قصيرة');
    record.genreTags = [...new Set(record.genreTags)];
    record.searchAliases = [...new Set([record.title, ...(aliases[record.title] || [])])];
    const genreAliases = genreSearchTerms
      .filter(([label]) => record.genres?.includes(label) || record.genreTags.includes(label))
      .map(([, aliases]) => aliases);
    const synopsisFields = synopsis.records?.[record.uid]?.details?.fields;
    // Index every credited role exposed as a searchable person in the detail dialog.
    // The worker uses these exact names to distinguish people searches from title searches.
    const personSearchTerms = [...new Set((Array.isArray(synopsisFields) ? synopsisFields : [])
      .filter(field => [
        'المخرجون', 'أبرز الممثلين', 'مدير التصوير', 'كتاب السيناريو'
      ].includes(String(field?.label || '').trim()))
      .flatMap(field => String(field?.value || '').split(/[،,;|]/))
      .map(name => name.replace(/\s+/g, ' ').trim())
      .filter(name => name.length >= 2 && !/^(غير متاح|جارٍ|غير محدد|لا ينطبق)/i.test(name)))];
    record.peopleSearchNames = personSearchTerms;
    record.searchText = [
      ...record.searchAliases, record.slugTitle, record.year, record.premiere_date,
      record.genres, ...genreAliases, record.popOrigin, record.popEdition, record.popNote,
      record.popSourceName, record.catalog_scope, record.original_title, record.country,
      record.network,
      record.kind === 'movie' ? 'movie film فيلم افلام' : 'series tv show مسلسل مسلسلات'
    ].filter(Boolean).join(' ');
    records.push(record);
  }
}

if (records.length < 1200) throw new Error(`Unexpectedly small export: ${records.length} records`);

const trustedPosterHosts = new Set([
  'images.metahub.space',
  'image.tmdb.org',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'static.tvmaze.com',
  'upload.wikimedia.org',
  'images.contentstack.io',
  'd32qys9a6wm9no.cloudfront.net'
]);
function isSafePosterSource(value) {
  if (typeof value !== 'string' || value.length > 4096) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash &&
      (trustedPosterHosts.has(host) || host.endsWith('.mzstatic.com') || host.endsWith('.contentstack.io'));
  } catch {
    return false;
  }
}

const missingPosterRecords = records.filter(record =>
  !isSafePosterSource(record.poster?.u) && !isSafePosterSource(record.poster_url)
);
const counts = {
  total: records.length,
  series: records.filter(r => !r.collectionKey && !r.netflix && r.kind === 'series').length,
  movies: records.filter(r => !r.collectionKey && !r.netflix && r.kind === 'movie').length,
  netflixSeries: records.filter(r => r.netflix && r.kind === 'series').length,
  netflixMovies: records.filter(r => r.netflix && r.kind === 'movie').length,
  popularitySeries: records.filter(r => r.catalogSection === 'popularity-series').length,
  popularityMovies: records.filter(r => r.catalogSection === 'popularity-movie').length,
  withPoster: records.length - missingPosterRecords.length,
  missingPosters: missingPosterRecords.length
};

await mkdir(output(''), { recursive: true });
const generatedAt = new Date().toISOString();
const peopleIndex = {};
for (const record of records) {
  for (const rawName of record.peopleSearchNames || []) {
    const key = normalizeSearch(rawName);
    if (!key) continue;
    const item = peopleIndex[key] || (peopleIndex[key] = { name: String(rawName).trim(), ids: [] });
    if (!item.ids.includes(record.uid)) item.ids.push(record.uid);
  }
}
for (const record of records) delete record.peopleSearchNames;
const peopleIndexPayload = { schemaVersion: 1, generatedAt, people: peopleIndex };
const peopleIndexVersion = createHash('sha256').update(JSON.stringify(peopleIndex)).digest('hex').slice(0, 20);
await writeFile(output('people-index.json'), JSON.stringify(peopleIndexPayload));
await writeFile(output('catalog.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt,
  counts,
  records
}));
await writeFile(output('missing-posters.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt,
  count: missingPosterRecords.length,
  records: missingPosterRecords.map(record => ({
    uid: record.uid,
    title: record.title,
    year: record.year,
    kind: record.kind,
    catalogSection: record.catalogSection,
    ...(record.imdb_id ? { imdb_id: record.imdb_id } : {}),
    ...(record.genres ? { genres: record.genres } : {})
  }))
}));


// Refuse to publish a catalog whose records cannot resolve their own details.
// Normalize titles exactly like the synopsis builder to catch stale IDs and accidental cross-links.
function normalizeWorkTitle(value) {
  return String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ').replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function isVerifiedStory(record, entry) {
  const plot = entry?.plot;
  return plot?.verified === true &&
    plot?.spoilerFree === true &&
    plot?.qualityReviewRequired !== true &&
    typeof plot.text === 'string' &&
    plot.text.trim().length >= 90 &&
    plot.workTitle === normalizeWorkTitle(record.title) &&
    Number(plot.workYear) === Number(record.year) &&
    plot.workKind === record.kind &&
    String(plot.sourceUrl || '').startsWith('https://');
}
const unmatchedSynopsis = records.filter(record => {
  const entry = synopsis.records[record.uid];
  const fields = entry?.details?.fields;
  return !entry ||
    Number(entry.year) !== Number(record.year) ||
    String(entry.kind || '').toLowerCase() !== String(record.kind || '').toLowerCase() ||
    normalizeWorkTitle(entry.title) !== normalizeWorkTitle(record.title) ||
    !Array.isArray(fields) || fields.length < 5;
});
if (unmatchedSynopsis.length) {
  const sample = unmatchedSynopsis.slice(0, 12)
    .map(record => record.uid + ' (' + record.title + ')').join('\\n');
  throw new Error(
    'Synopsis integrity check failed: ' + unmatchedSynopsis.length +
    ' catalog records have no matching title/year/type record or have incomplete detail fields.\\n' + sample
  );
}

const storyBuckets = { byCollection: {}, byYear: {} };
const missingStories = [];
const missingByReason = {};
let verifiedStories = 0;
for (const record of records) {
  const entry = synopsis.records[record.uid];
  const verified = isVerifiedStory(record, entry);
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  const year = String(record.year);
  for (const [target, key] of [[storyBuckets.byCollection, collection], [storyBuckets.byYear, year]]) {
    const bucket = target[key] || (target[key] = { total: 0, verified: 0, missing: 0 });
    bucket.total++;
    bucket[verified ? 'verified' : 'missing']++;
  }
  if (verified) verifiedStories++;
  else {
    const reason = String(entry?.storyAudit?.reason || 'legacy-unclassified');
    missingByReason[reason] = (missingByReason[reason] || 0) + 1;
    missingStories.push({
      uid: record.uid, title: record.title, year: Number(record.year),
      kind: record.kind, collection, reason,
      sourceChecks: Array.isArray(entry?.storyAudit?.sourceChecks) ? entry.storyAudit.sourceChecks : []
    });
  }
}
const storyCoveragePercent = Number((verifiedStories / Math.max(1, records.length) * 100).toFixed(2));
const storyAuditReport = {
  schemaVersion: 1,
  generatedAt: synopsis.generatedAt,
  status: missingStories.length ? 'partial' : 'complete',
  total: records.length,
  verified: verifiedStories,
  missing: missingStories.length,
  coveragePercent: storyCoveragePercent,
  byCollection: storyBuckets.byCollection,
  byYear: storyBuckets.byYear,
  delta: synopsis.storyAudit?.delta || null,
  translationProviders: synopsis.storyAudit?.translationProviders || null,
  missingByReason,
  missingRecords: missingStories
};
await writeFile(output('story-audit.json'), JSON.stringify(storyAuditReport));

const invalidVerifiedStories = records.filter(record => {
  const entry = synopsis.records[record.uid];
  return entry?.plot?.verified === true && entry?.plot?.qualityReviewRequired !== true && !isVerifiedStory(record, entry);
});
if (invalidVerifiedStories.length) {
  throw new Error('Story quality/identity validation failed for ' +
    invalidVerifiedStories.length + ' records: ' +
    invalidVerifiedStories.slice(0, 10).map(record => record.uid).join(', '));
}

const grouped = new Map();
for (const [key, entry] of Object.entries(synopsis.records)) {
  const year = Number(entry?.year);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) continue;
  if (!grouped.has(year)) grouped.set(year, {});
  grouped.get(year)[key] = entry;
}

const synopsisDir = output('synopsis');
await mkdir(synopsisDir, { recursive: true });
const files = {};
const synopsisVersions = {};
let synopsisRecordCount = 0;
for (const [year, entries] of [...grouped.entries()].sort((a,b) => a[0]-b[0])) {
  const file = `synopsis/${year}.json`;
  files[String(year)] = file;
  synopsisRecordCount += Object.keys(entries).length;
  const shard = {
    schemaVersion: 1,
    generatedAt: synopsis.generatedAt,
    recordCount: Object.keys(entries).length,
    records: entries
  };
  await writeFile(output(file), JSON.stringify(shard));
  synopsisVersions[String(year)] = createHash('sha256')
    .update(JSON.stringify(entries))
    .digest('hex')
    .slice(0, 16);
}
await writeFile(output('synopsis-index.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt: synopsis.generatedAt,
  recordCount: synopsisRecordCount,
  files
}));
// Keep catalog and story cache keys independent. A catalog edit must not
// invalidate story shards; each story year changes only its own cache key.
const catalogVersion = createHash('sha256')
  .update(JSON.stringify({ schemaVersion: 1, catalog: records }))
  .digest('hex')
  .slice(0, 20);
const synopsisVersion = createHash('sha256')
  .update(JSON.stringify({ schemaVersion: 1, synopsisVersions }))
  .digest('hex')
  .slice(0, 20);

await writeFile(output('build-info.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  // Keep dataVersion as a compatibility alias for the first-paint snapshot.
  dataVersion: catalogVersion,
  catalogVersion,
  peopleIndexVersion,
  synopsisVersion,
  synopsisVersions,
  catalogRecords: records.length,
  posterRecords: counts.withPoster,
  missingPosters: counts.missingPosters,
  synopsisRecords: synopsisRecordCount,
  synopsisYears: Object.keys(files).length,
  verifiedStories,
  missingStories: missingStories.length,
  storyCoveragePercent,
  storyStatus: storyAuditReport.status
}));

console.log('CINÉMA catalog export complete');
console.log(JSON.stringify({
  ...counts,
  synopsisRecords: synopsisRecordCount,
  synopsisYears: Object.keys(files).length,
  verifiedStories,
  missingStories: missingStories.length,
  storyCoveragePercent,
  storyStatus: storyAuditReport.status
}, null, 2));
if (missingPosterRecords.length) {
  console.log('Missing poster review list:');
  for (const record of missingPosterRecords) {
    console.log(`- ${record.title} (${record.year}, ${record.kind}) [${record.uid}]`);
  }
}
