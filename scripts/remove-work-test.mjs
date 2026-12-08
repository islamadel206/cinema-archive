import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { removeWorkFromSources, recordUid, parseSource } from './remove-work.mjs';

const fixtureSource = `const SERIES = [
  {"year":2011,"rank":1,"title":"Target Work","imdb_id":"tt1234567","kind":"series","genres":"دراما"},
  {"year":2011,"rank":2,"title":"Keep Work","imdb_id":"tt7654321","kind":"series","genres":"دراما"}
];
const MOVIES = [
  {"year":2011,"rank":1,"title":"Unrelated Film","imdb_id":"tt1111111","kind":"movie","genres":"دراما"}
];
const OTHER_MOVIES = [];
const NETFLIX_SERIES = [
  {"year":2011,"rank":20,"title":"Target Work","imdb_id":"tt1234567","kind":"series","collectionKey":"netflix","genres":"دراما"}
];
const NETFLIX_MOVIES = [];
const POPULARITY_RECORDS = [
  {"year":2011,"rank":3,"title":"Keep Popularity","imdb_id":"tt2222222","kind":"series","collectionKey":"popularity","genres":"دراما"}
];`;
const target = { year: 2011, title: 'Target Work', imdb_id: 'tt1234567', kind: 'series' };
const targetUid = recordUid(target);
const netflixUid = 'ca-netflix-series-2011-target-work';
const unrelatedUid = 'ca-archive-series-2011-keep-work';
const input = {
  sourceText: fixtureSource,
  targetUid,
  posterManifest: { version: 1, posters: {
    [targetUid]: { id: 'tt1234567', u: 'https://images.example/target.jpg' },
    [netflixUid]: { id: 'tt1234567', u: 'https://images.example/target.jpg' },
    [unrelatedUid]: { id: 'tt7654321', u: 'https://images.example/keep.jpg' }
  } },
  ratingsManifest: { version: 1, ratings: {
    [targetUid]: { id: 'tt1234567', rating: 8, votes: 1000 },
    [netflixUid]: { id: 'tt1234567', rating: 8, votes: 1000 },
    [unrelatedUid]: { id: 'tt7654321', rating: 7, votes: 500 }
  } },
  synopsisCatalog: { schemaVersion: 1, records: {
    [targetUid]: { title: 'Target Work' },
    [netflixUid]: { title: 'Target Work' },
    [unrelatedUid]: { title: 'Keep Work' }
  } },
  curatedOverrides: { schemaVersion: 1, records: {
    [targetUid]: { fields: {} },
    [unrelatedUid]: { fields: {} }
  } }
};
const result = removeWorkFromSources(input);
assert.deepEqual(new Set(result.removedUids), new Set([targetUid, netflixUid]));
assert.equal(result.removedSourceRecords, 2);
assert.ok(!result.sourceText.includes('"Target Work"'));
assert.ok(result.sourceText.includes('"Keep Work"'));
assert.deepEqual(Object.keys(result.posterManifest.posters), [unrelatedUid]);
assert.deepEqual(Object.keys(result.ratingsManifest.ratings), [unrelatedUid]);
assert.deepEqual(Object.keys(result.synopsisCatalog.records), [unrelatedUid]);
assert.deepEqual(Object.keys(result.curatedOverrides.records), [unrelatedUid]);
assert.equal(result.posterManifest.catalogRecords, 3);
assert.equal(result.posterManifest.resolvedWorks, 1);
assert.ok(result.title === 'Target Work' && result.kind === 'series' && result.year === 2011);
assert.throws(() => removeWorkFromSources({ ...input, targetUid: 'ca-archive-series-2011-not-here' }), /لم يتم العثور/);

// Dry-run against real repository data without writing any source or manifest file.
const [realSource, postersText, ratingsText, synopsisText, curatedText] = await Promise.all([
  readFile('assets/js/data.js', 'utf8'),
  readFile('assets/data/posters.json', 'utf8'),
  readFile('assets/data/ratings.json', 'utf8'),
  readFile('assets/data/synopsis-catalog.json', 'utf8'),
  readFile('assets/data/synopsis-curated-overrides.json', 'utf8')
]);
const realData = parseSource(realSource);
const arrays = ['SERIES', 'MOVIES', 'OTHER_MOVIES', 'NETFLIX_SERIES', 'NETFLIX_MOVIES', 'POPULARITY_RECORDS'];
const allRealRecords = arrays.flatMap(name => realData[name]);
assert.ok(allRealRecords.length >= 1200, 'The parser must read the complete source archive.');
const posters = JSON.parse(postersText);
const candidates = realData.SERIES.filter(record =>
  posters.posters?.[recordUid(record)]?.u
);
assert.ok(candidates.length > 0, 'The dry run requires a real series with a stored poster.');
const realTarget = candidates[0];
const realUid = recordUid(realTarget);
const realResult = removeWorkFromSources({
  sourceText: realSource,
  targetUid: realUid,
  posterManifest: posters,
  ratingsManifest: JSON.parse(ratingsText),
  synopsisCatalog: JSON.parse(synopsisText),
  curatedOverrides: JSON.parse(curatedText)
});
const realRemaining = parseSource(realResult.sourceText);
const remaining = arrays.flatMap(name => realRemaining[name]);
assert.ok(!remaining.some(record => realResult.removedUids.includes(recordUid(record))),
  'The real-data source rewrite must remove every exact matching UID.');
assert.equal(allRealRecords.length - remaining.length, realResult.removedSourceRecords);
for (const uid of realResult.removedUids) {
  assert.ok(!Object.prototype.hasOwnProperty.call(realResult.posterManifest.posters, uid));
  assert.ok(!Object.prototype.hasOwnProperty.call(realResult.ratingsManifest.ratings, uid));
  assert.ok(!Object.prototype.hasOwnProperty.call(realResult.synopsisCatalog.records, uid));
  assert.ok(!Object.prototype.hasOwnProperty.call(realResult.curatedOverrides.records, uid));
}
assert.ok(remaining.length >= 1200, 'The preview must preserve the rest of the archive.');
console.log('Remove-work tests passed: fixture safety, real-source dry run, cross-section removal, and manifest pruning.');
