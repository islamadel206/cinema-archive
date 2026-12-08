// Collects IMDb ratings for titles that have none in assets/js/data.js, so the
// site ships them as static data instead of asking an API while people browse.
import { readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';

const OUT = 'assets/data/ratings.json';
const API = 'https://api.agregarr.org/api/ratings';
const BATCH = 100;

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'untitled';
}
function uidFor(record) {
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  return `ca-${collection}-${record.kind}-${record.year}-${stableSlug(record.slugTitle || record.title)}${record.collectionKey === 'popularity' ? '-community' : ''}`;
}

const sandbox = vm.createContext({});
vm.runInContext(`${await readFile('assets/js/data.js', 'utf8')}\n;globalThis.mainMovieRecords=[...MOVIES];globalThis.records=[...SERIES,...MOVIES,...OTHER_MOVIES,...NETFLIX_SERIES,...NETFLIX_MOVIES,...POPULARITY_RECORDS];`,
  sandbox, { timeout: 15000 });
const posters = JSON.parse(await readFile('assets/data/posters.json', 'utf8')).posters;
const mainMovieUids = new Set(sandbox.mainMovieRecords.map(uidFor));

const wanted = new Map(); // uid -> IMDb id
const onlyUids = new Set([
  String(process.argv.find(value => value.startsWith('--only-uid='))?.slice('--only-uid='.length) || '').trim(),
  ...String(process.argv.find(value => value.startsWith('--only-uids='))?.slice('--only-uids='.length) || '')
    .split(',').map(value => value.trim())
].filter(Boolean));
const targeted = onlyUids.size > 0;
const onlyUid = onlyUids.size === 1 ? [...onlyUids][0] : '';
for (const record of sandbox.records) {
  const uid = uidFor(record);
  // Keep the pre-existing Movies archive's rating/vote snapshots stable during full refreshes.
  // Explicit targeted refreshes remain allowed for a newly added archive title.
  if (!targeted && mainMovieUids.has(uid)) continue;
  if (targeted && !onlyUids.has(uid)) continue;
  if (Number(record.imdb_rating) > 0 && record.imdb_votes && record.imdb_votes !== '—') continue;
  const id = record.imdb_id || posters[uid]?.id;
  if (/^tt\d{5,12}$/.test(id || '')) wanted.set(uid, id);
}
if (targeted) {
  const available = new Set(sandbox.records.map(record => uidFor(record)));
  const missing = [...onlyUids].filter(uid => !available.has(uid));
  if (missing.length) throw new Error('Requested rating UIDs are not present in the source catalog: ' + missing.join(', '));
}
if (process.argv.includes('--check')) {
  console.log(`Ratings parser OK: ${wanted.size} titles need a rating.`);
  process.exit(0);
}

async function requestBatch(ids) {
  // Targeted batches are optional enrichment. Do not let an upstream outage
  // hold publication for repeated long retries; full refreshes retain their policy.
  const maxAttempts = onlyUid ? 1 : 3;
  const timeoutMs = onlyUid ? 9000 : 20000;
  const url = `${API}?${new URLSearchParams(ids.map(id => ['id', id]))}`;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      const rows = Array.isArray(body) ? body : body?.ratings;
      if (!Array.isArray(rows)) throw new Error('Unexpected response');
      return rows;
    } catch (error) {
      if (attempt === maxAttempts) throw error;
      await new Promise(resolve => setTimeout(resolve, attempt * 3000));
    }
  }
}

const ids = [...new Set(wanted.values())];
const found = new Map();
for (let index = 0; index < ids.length; index += BATCH) {
  let rows;
  try {
    rows = await requestBatch(ids.slice(index, index + BATCH));
  } catch (error) {
    if (!targeted) throw error;
    console.warn('The ratings provider was unavailable for this targeted recommendation batch; retaining existing ratings: ' +
      String(error?.message || error).slice(0, 200));
    continue;
  }
  for (const row of rows) {
    const rating = Number(row?.rating), votes = Number(row?.votes);
    if (rating > 0 && rating <= 10 && Number.isInteger(votes) && votes > 0) found.set(row.imdbId, { rating, votes });
  }
}
if (ids.length && !found.size && !targeted) throw new Error('The ratings service returned no usable rows; keeping the previous file.');
if (ids.length && !found.size && targeted) console.warn('No verified rating rows were returned for this targeted batch; existing ratings are preserved.');

let previous = {};
try { previous = JSON.parse(await readFile(OUT, 'utf8')).ratings || {}; } catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const ratings = { ...previous };
for (const [uid, id] of [...wanted].sort(([a], [b]) => a.localeCompare(b))) {
  // A title missing from one response keeps its last known value.
  const value = found.get(id) || (previous[uid]?.id === id ? previous[uid] : null);
  if (value) ratings[uid] = { id, rating: value.rating, votes: value.votes };
}
const summary = `${Object.keys(ratings).length} of ${wanted.size} titles have a rating`;
console.log(`::notice title=Ratings::${summary}`);
if (JSON.stringify(ratings) === JSON.stringify(previous)) {
  console.log('Ratings are already up to date.');
} else {
  await writeFile(OUT, `${JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), ratings }, null, 1)}\n`);
}
