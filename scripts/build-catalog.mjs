import { mkdir, readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import { dirname, resolve } from 'node:path';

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
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '').replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const animeTitles = new Set([
  'Attack on Titan','One-Punch Man','My Hero Academia','Demon Slayer','Cyberpunk: Edgerunners',
  'Castlevania','Bleach: Thousand-Year Blood War','Chainsaw Man','Solo Leveling','Violet Evergarden',
  'Pluto','Vinland Saga','Jujutsu Kaisen','Spy x Family','Tokyo Revengers','Blue Period',
  'Dorohedoro','Devilman Crybaby','Beastars','Great Pretender','Baki','Record of Ragnarok',
  'JoJo’s Bizarre Adventure','Your Name.','Suzume','The Boy and the Heron','A Silent Voice',
  'Weathering with You','I Want to Eat Your Pancreas','The First Slam Dunk','Look Back'
].map(normalizeSearch));

const psychologicalTitles = new Set([
  'The Haunting of Hill House','The Haunting of Bly Manor','Midnight Mass',
  'The Fall of the House of Usher','Marianne','Archive 81','Brand New Cherry Flavor',
  'The Outsider','Servant','The Babadook','The Witch','Hereditary','Midsommar'
].map(normalizeSearch));

const limitedTitles = new Set([
  'Chernobyl','The Queen’s Gambit','The Night Of','Unbelievable','When They See Us',
  'Mare of Easttown','Sharp Objects','The Haunting of Hill House','The Haunting of Bly Manor',
  'Midnight Mass','The Fall of the House of Usher','Band of Brothers','The Pacific'
].map(normalizeSearch));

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

const appSource = await read('assets/js/app.js');
const aliasStart = appSource.indexOf('const ALIAS={');
const aliasEnd = appSource.indexOf('\nconst names=', aliasStart);
if (aliasStart < 0 || aliasEnd < 0) throw new Error('The archive title-alias table could not be exported.');
const aliasSandbox = vm.createContext({});
vm.runInContext(`${appSource.slice(aliasStart, aliasEnd)}\n;globalThis.__CINEMA_ALIASES=ALIAS;`, aliasSandbox, {
  timeout: 15000,
  filename: 'assets/js/app.js title aliases'
});
const genreStart = appSource.indexOf('const GEN=');
const genreEnd = appSource.indexOf('\\nconst hay=', genreStart);
if (genreStart < 0 || genreEnd < 0) throw new Error('The archive genre index could not be exported.');
vm.runInContext(`${appSource.slice(genreStart, genreEnd)}\\n;globalThis.__CINEMA_GENRES=GEN;`, aliasSandbox, {
  timeout: 15000,
  filename: 'assets/js/app.js genre index'
});
const aliases = aliasSandbox.__CINEMA_ALIASES || {};
const genreSearchTerms = aliasSandbox.__CINEMA_GENRES || [];

const posterManifest = JSON.parse(await read('assets/data/posters.json'));
if (posterManifest.version !== 1 || !posterManifest.posters) throw new Error('Poster manifest is invalid.');
const posterMap = posterManifest.posters;

const sourceGroups = [
  exported.SERIES,
  exported.MOVIES,
  exported.NETFLIX_SERIES,
  exported.NETFLIX_MOVIES,
  exported.POPULARITY_RECORDS
];
const identityPoster = new Map();
for (const group of sourceGroups.slice(0, 4)) {
  for (const record of group) {
    const identity = `${record.kind}|${record.year}|${normalizeSearch(record.title)}`;
    const key = uidFor(record);
    if (posterMap[key]?.u) identityPoster.set(identity, posterMap[key]);
  }
}

const records = [];
const seen = new Set();
for (const [groupIndex, group] of sourceGroups.entries()) {
  for (const raw of group) {
    const record = structuredClone(raw);
    record.uid = uidFor(record);
    record.catalogSection = ['series', 'movie', 'netflix-series', 'netflix-movie', `popularity-${record.kind}`][groupIndex];
    if (seen.has(record.uid)) throw new Error(`Duplicate stable archive ID: ${record.uid}`);
    seen.add(record.uid);
    const key = record.uid;
    const identity = `${record.kind}|${record.year}|${normalizeSearch(record.title)}`;
    record.poster = posterMap[key] || identityPoster.get(identity) || null;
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
    record.searchText = [
      ...record.searchAliases, record.slugTitle, record.year, record.premiere_date,
      record.genres, ...genreAliases, record.popOrigin, record.popEdition, record.popNote,
      record.popSourceName, record.catalog_scope, record.original_title, record.country,
      record.network, record.kind === 'movie' ? 'movie film فيلم افلام' : 'series tv show مسلسل مسلسلات'
    ].filter(Boolean).join(' ');
    records.push(record);
  }
}

if (records.length < 1200) throw new Error(`Unexpectedly small export: ${records.length} records`);
const counts = {
  total: records.length,
  series: records.filter(r => !r.collectionKey && !r.netflix && r.kind === 'series').length,
  movies: records.filter(r => !r.collectionKey && !r.netflix && r.kind === 'movie').length,
  netflixSeries: records.filter(r => r.netflix && r.kind === 'series').length,
  netflixMovies: records.filter(r => r.netflix && r.kind === 'movie').length,
  popularitySeries: records.filter(r => r.catalogSection === 'popularity-series').length,
  popularityMovies: records.filter(r => r.catalogSection === 'popularity-movie').length,
  withPoster: records.filter(r => r.poster?.u).length
};

await mkdir(output(''), { recursive: true });
await writeFile(output('catalog.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  counts,
  records
}));

const synopsis = JSON.parse(await read('assets/data/synopsis-catalog.json'));
if (synopsis.schemaVersion !== 1 || !synopsis.records) throw new Error('Synopsis catalog is invalid.');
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
let synopsisRecordCount = 0;
for (const [year, entries] of [...grouped.entries()].sort((a,b) => a[0]-b[0])) {
  const file = `synopsis/${year}.json`;
  files[String(year)] = file;
  synopsisRecordCount += Object.keys(entries).length;
  await writeFile(output(file), JSON.stringify({
    schemaVersion: 1,
    generatedAt: synopsis.generatedAt,
    recordCount: Object.keys(entries).length,
    records: entries
  }));
}
await writeFile(output('synopsis-index.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt: synopsis.generatedAt,
  recordCount: synopsisRecordCount,
  files
}));
await writeFile(output('build-info.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  catalogRecords: records.length,
  posterRecords: counts.withPoster,
  synopsisRecords: synopsisRecordCount,
  synopsisYears: Object.keys(files).length
}));

console.log('CINÉMA catalog export complete');
console.log(JSON.stringify({ ...counts, synopsisRecords: synopsisRecordCount, synopsisYears: Object.keys(files).length }, null, 2));
