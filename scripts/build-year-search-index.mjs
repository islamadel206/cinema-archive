import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  createYearSearchRecord,
  insertTopYearRecord,
  toYearSearchPayload
} from './lib/year-search-index.mjs';

const BASICS_URL = 'https://datasets.imdbws.com/title.basics.tsv.gz';
const RATINGS_URL = 'https://datasets.imdbws.com/title.ratings.tsv.gz';
const OUTPUT_PATH = fileURLToPath(new URL('../public/data/year-search-index.json', import.meta.url));
const RESULTS_PER_YEAR = 100;
const MINIMUM_VOTE_COUNT = 1000;
const USER_AGENT = 'CINEMA-ARCHIVE-Year-Index/1.0 (+https://github.com/islamadel206/cinema-archive)';
const TIMEOUT_MS = 20 * 60 * 1000;

async function* readGzipTsv(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/gzip, application/octet-stream;q=0.9, */*;q=0.8',
      'Accept-Encoding': 'identity',
      'User-Agent': USER_AGENT
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: 'follow'
  });
  if (!response.ok || !response.body) {
    throw new Error('IMDb dataset download failed: ' + url + ' (HTTP ' + response.status + ')');
  }
  const compressed = Readable.fromWeb(response.body);
  const decompressed = compressed.pipe(createGunzip());
  const lines = createInterface({ input: decompressed, crlfDelay: Infinity });
  try {
    for await (const line of lines) yield line;
  } finally {
    lines.close();
    compressed.destroy();
    decompressed.destroy();
  }
}

async function loadRatings() {
  const ratings = new Map();
  let count = 0;
  for await (const line of readGzipTsv(RATINGS_URL)) {
    if (!line || line.startsWith('tconst\t')) continue;
    const fields = line.split('\t');
    if (fields.length < 3) continue;
    const id = fields[0];
    const rating = Number(fields[1]);
    const votes = Number(fields[2]);
    if (/^tt\d{5,12}$/.test(id) &&
        Number.isFinite(rating) && rating > 0 && rating <= 10 &&
        Number.isSafeInteger(votes) && votes >= MINIMUM_VOTE_COUNT) {
      ratings.set(id, { rating, votes });
      count++;
    }
  }
  console.log('Loaded ' + count.toLocaleString('en-US') + ' IMDb rating rows.');
  return ratings;
}

async function buildYearIndex(ratings) {
  const byYear = new Map();
  const currentYear = new Date().getUTCFullYear();
  let scanned = 0;
  let included = 0;
  for await (const line of readGzipTsv(BASICS_URL)) {
    if (!line || line.startsWith('tconst\t')) continue;
    scanned++;
    const fields = line.split('\t');
    if (fields.length < 9) continue;
    const year = Number(fields[5]);
    if (!Number.isInteger(year) || year < 1900 || year > currentYear) continue;
    const type = fields[1];
    if (!['movie', 'tvMovie', 'tvSeries', 'tvMiniSeries'].includes(type)) continue;
    if (fields[4] === '1') continue;
    const rating = ratings.get(fields[0]);
    if (!rating) continue;
    const record = createYearSearchRecord(fields, rating, MINIMUM_VOTE_COUNT);
    if (!record) continue;
    insertTopYearRecord(byYear, record, RESULTS_PER_YEAR);
    included++;
  }
  console.log('Scanned ' + scanned.toLocaleString('en-US') +
    ' IMDb title rows; indexed ' + included.toLocaleString('en-US') + ' eligible titles.');
  return byYear;
}

async function main() {
  const ratings = await loadRatings();
  const byYear = await buildYearIndex(ratings);
  if (!byYear.size) throw new Error('The IMDb year index is empty; refusing to replace the last good index.');
  const payload = toYearSearchPayload(byYear, new Date().toISOString(), RESULTS_PER_YEAR, MINIMUM_VOTE_COUNT);
  let previous = null;
  try {
    previous = JSON.parse(await readFile(OUTPUT_PATH, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (previous?.version === payload.version &&
      JSON.stringify(previous.byYear) === JSON.stringify(payload.byYear)) {
    console.log('IMDb year-search index is already current: ' +
      payload.totalTitles.toLocaleString('en-US') + ' titles across ' + payload.totalYears + ' years.');
    return;
  }
  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  const temporary = OUTPUT_PATH + '.tmp';
  await writeFile(temporary, JSON.stringify(payload));
  await rename(temporary, OUTPUT_PATH);
  console.log(JSON.stringify({
    yearSearchIndex: 'updated',
    generatedAt: payload.generatedAt,
    totalTitles: payload.totalTitles,
    totalYears: payload.totalYears,
    resultsPerYear: payload.resultsPerYear
  }));
}

const invokedDirectly = process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
