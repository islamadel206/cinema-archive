import assert from 'node:assert/strict';
import {
  compareYearSearchRecords,
  createYearSearchRecord,
  insertTopYearRecord,
  toYearSearchPayload
} from './lib/year-search-index.mjs';

const record = (id, type, title, year, rating, votes, isAdult = '0') =>
  createYearSearchRecord([
    id, type, title, title, isAdult, String(year), '\\N', '\\N', 'Drama,Thriller'
  ], { rating, votes });

assert.equal(record('tt1234567', 'movie', 'Film', 2014, 8.2, 120).kind, 'movie');
assert.equal(record('tt1234567', 'tvSeries', 'Series', 2014, 8.2, 120).kind, 'series');
assert.equal(record('tt1234567', 'tvMiniSeries', 'Mini', 2014, 8.2, 120).kind, 'series');
assert.equal(record('tt1234567', 'tvMovie', 'TV Film', 2014, 8.2, 120).kind, 'movie');
assert.equal(record('tt1234567', 'movie', 'Adult', 2014, 9.9, 100, '1'), null);
assert.equal(record('tt1234567', 'tvEpisode', 'Episode', 2014, 9.9, 100), null);
assert.equal(record('tt1234567', 'movie', 'No rating', 2014, null, null), null);
assert.equal(createYearSearchRecord(
  ['tt1234567', 'movie', 'Invalid threshold', 'Invalid threshold', '0', '2014', '\\N', '\\N', 'Drama'],
  { rating: 9.0, votes: 1000 }, 0
), null);
assert.equal(createYearSearchRecord(
  ['tt1234567', 'movie', 'Below threshold', 'Below threshold', '0', '2014', '\\N', '\\N', 'Drama'],
  { rating: 9.8, votes: 999 }, 1000
), null);
assert.equal(createYearSearchRecord(
  ['tt1234567', 'movie', 'At threshold', 'At threshold', '0', '2014', '\\N', '\\N', 'Drama'],
  { rating: 8.0, votes: 1000 }, 1000
).votes, 1000);

const topScore = record('tt2000001', 'tvSeries', 'Top score', 2014, 9.3, 210000);
const tieFewer = record('tt2000003', 'movie', 'Tie fewer votes', 2014, 9.0, 120000);
const tieMore = record('tt2000002', 'movie', 'Tie more votes', 2014, 9.0, 800000);
assert.ok(topScore.poster.includes('/tt2000001/img'));
assert.deepEqual(topScore.genres, ['Drama', 'Thriller']);
assert.ok(compareYearSearchRecords(topScore, tieMore) < 0);

const years = new Map();
insertTopYearRecord(years, tieFewer);
insertTopYearRecord(years, topScore);
insertTopYearRecord(years, tieMore);
assert.deepEqual(years.get('2014').map(item => item.id), [
  'tt2000001', 'tt2000002', 'tt2000003'
]);

const capped = new Map();
for (let i = 1; i <= 105; i++) {
  insertTopYearRecord(capped, record(
    'tt' + String(3000000 + i),
    'movie',
    'Candidate ' + i,
    2000,
    5 + (i % 5),
    i * 100
  ), 100);
}
assert.equal(capped.get('2000').length, 100);
assert.ok(capped.get('2000')[0].rating >= capped.get('2000')[99].rating);

const payload = toYearSearchPayload(years, '2026-12-02T00:00:00.000Z', 100, 1000);
assert.equal(payload.version, 1);
assert.equal(payload.minimumVoteCount, 1000);
assert.equal(payload.totalYears, 1);
assert.equal(payload.totalTitles, 3);
assert.deepEqual(Object.keys(payload.byYear), ['2014']);
console.log('IMDb year-search index mapping, ranking, adult filtering and cap tests passed.');
