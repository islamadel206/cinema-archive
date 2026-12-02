import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('./add-work.mjs', import.meta.url), 'utf8');
const helper = source.indexOf('const markAlreadyPresent = async duplicate => {');
const idLookup = source.indexOf("const imdbDuplicate = allRecords.find(record => String(record.imdb_id || '') === imdbId);");
const networkLookup = source.indexOf("const payload = await fetchJson('https://v3-cinemeta.strem.io/meta/' + kind + '/' + imdbId + '.json');");
const titleLookup = source.indexOf('const duplicate = allRecords.find(record =>');

assert.ok(helper >= 0 && idLookup > helper,
  'Existing-work result handling must be defined before the IMDb duplicate lookup.');
assert.ok(networkLookup > idLookup,
  'Exact IMDb duplicates must be detected before calling Cinemeta.');
assert.ok(source.includes('if (imdbDuplicate) return markAlreadyPresent(imdbDuplicate);'),
  'An exact IMDb duplicate must end as a successful no-op.');
assert.ok(titleLookup > networkLookup,
  'Title/year fallback matching must run after external metadata has been verified.');
assert.ok(source.includes('if (duplicate) return markAlreadyPresent(duplicate);'),
  'The verified title/year fallback must also end as a successful no-op.');
assert.ok(source.includes('already_present: true'),
  'Existing-work no-op results must be distinguishable by the status API.');

console.log('Add-work duplicate short-circuit ordering and status contract passed.');
