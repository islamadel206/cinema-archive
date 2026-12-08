import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { unzipSync } from 'fflate';

const root = resolve('dist');
const webpImageFixture = Buffer.from('UklGRpAKAABXRUJQVlA4IIQKAAAQKQCdASowAEgAPl0gi0WjoiEcxAA4BcS2AE6ZQkFmQJXGmI0d5Aj93+N9QHmAeMB6gP5l/n/UB5Tn+3/zPuA/uPqAf0n/M+q1/dvYG/n/99///uAfrf6qX+j/cH4Bv2Z/br4Df2V//HsAegB6AGyh3k/hfyD9+/Mjj3xC/kH2k/g+RHeX7y9QL2N5Afl3+c7QrJP6R+p/sBeqfzb/ef3HxatQL1Q+c+wB/Iv53/u/On+xf53xKflH9C/2H90+AD+Ufzj/Xf3D8xPos/Tf+5/if8t6CPyT+h/8b+2/AB/JP53/u/75/lv2n+YP1h/q37Gv61fpQYcqCG7GpYa+iOLoH0RBFnODHEnIOqLZFJRzA2LBI7em/JXu2ihqwyh/E5105gNUoeiGn86ITCiOxsQzYVPn80X4zHNTyo8gdQjClfqr/hlEgOHQ7vIwOWXow7iAAP6wraA+nhm85TDL6j2YagZDZj3LElkqqQGpmDmgpR2z/MJAtR1Stkjs7MbVFF4tIRq51qUsWFfpIGNAdAFrvOaJrZ5ysj3LZrR4JTo2Xq6uc1u+x0ISZ2BcyFoNM8u4fTBWHDSi3rii7GVIe+Po+gtIC/Cu6vWDqRtawMwtKawEsH/lC1nNpmSe1c0xI+ZD8nqj42VcTKpeqebnxlEpBKEkJHlf2+M/Lhff91Ba6IeDZD1NcUHq+KiKgpZf/O3J8PRof5+x5SqcuGYW43B8/0kAjSl3liIrBAiHPigJdAg68Ew7onwI2u6LzEYuD3P0ry5tcUWML4xyOWXKmAg56Onb0XqbYiabXaNJco+pimK368Q5LjdhNwfn2vxK4W68MP4oQicl/v4/xihfk2FUztMiEOKSEhK/zpISklLi34srJJXd3RuzjMbyrIb1ub6MHnA3hoGsiACVjY3Tl54UDEivwVwc5l0Diq4bBsdasweeuSOUPL9A7cHm5Wr1BaB9CteN3FKWebdUBkEa5oxoXwEKLEwdcfh/RREj3a29hgEsgGTDzJt8liH9/PK5uwxAFdwmGebb7dylRBadzWq8Qxhtedo2S1kFpSMpfUV6rxUxDMikfVxlO6zVSYbTuHLGAzXtZmppl/dkWjPPuYzd4tv/C0c8euHRs92yaTR1R8pmfEMVFeshV8pyUffQrgbVpVMI6s82UvDtx83jVZy1o09Z1bCRmoBVlmujLZCgXEM2Y0eqkuL5ikzDI7owVzA4yaB3uHQAzQgGngVmENdTBaz3w67L8xd5AHnQIa1cq0qHp4KMrxqv7fCbh+N7hDhlloefqvylw1fsawS7RActqj0zWtWdCsps09hVxRoLOoKegvQQyEaDzzKVZJuR/yYveLd3VO/uaKdli2h03wu7SMZbo198xS3CnZUCJEXoN/PFIYs3Q90JbbMbWcoVhyt3VZko6NNQCwNckMFD5fITBvu8odeQY8yx0T3cAYDy52C95GEvmp/hnocyNOHGXflzveCfsAudomYDCtiV369e3dtMQMoK5dG3/VcT1fNUrK6vHu3rk032lKMGXs/aFWNFO9lvrDd6EFFCnbvJyY/u0T10/HpHO5JlA8Wop5iAcMpjJ8bErYWn8GCY+8yy3gSh2vEoKe0OE9minPaddLvylOq3G9yO9CKCfJFndMLmxVqutydHHJEFPHdVpZ86peqfLoqDEXPpLErusO/4N0p+YQzVBXDSnTZflXcmLANwYzCOex60Y8FSsUT18dEzo64E+2gy2hWxJ4n9gU4ysd2rXYE7ODkR5l0FOtCaRX86CerRgge6cnrYn6qj+Fh8t/mMG/yfKYhLjWFFaLr9k9MnKNLgnd5LugvNt9Jzq9d5kkTs7/XRgTkaEtnAMEoJQx8/ezNkgbuWZ4ZPtaGcmKjbMA9Kibem32E7pavvg7EZ1KSfZ4UEn0VB70VDODPdpYQwum5qk9DWKb7WFrgMbowM0rOwLwovGoxeGSPNpqn4Yas4guq7ZE5swNs9XFnYxH2RiT5B66JO+CXorr5fd7ZfbOUaJDZ4mTMHkXNxGGKoyjik6p0uQIe46Wm6Faxsyy/GjxPY/56VjJhL1dLBQRHLzYlC7bTZSRj/+g05TB2zcTnHqwMsQNCoqk9DurHHX1Cfxt3kY31xM2P/lYfiRu3ZwD0EmklU+sGUY36mEYTr7h4kMnr/8eii6tu88IjDOnNYgW369uodniu7jPU1B5ebFkVkiqfAw0RI7JCXuNX1rSei3rSqWN2cqm8F9FPMgx2UnWbsMi8J9Nl9V0L2kA0Qlaaj6zsPzRASsP/EvyebbT2zXcmPcxk+lm0iEwsDskWkoSxACm1NphWeTfm/k49PTISdIasicpdKuA59NVLSkizHeT7stB9feYqGR72hoiDrJVzFXbFgsRcd2e5jSzX1q5sbp8OzHLE4dz2b44VxAX/JYmyAQfvrdiXmWN2yqN6L8eR5pFg35MwAPl0CaBr34RaqKpzvHN+YqqNt2athYckuyIypyPLT/Fz7KF+3XiHe6NJOpP9WcbEbwMFM0OqUjczFGmcVTZdZq0dqllVqZtOZPtaiPuLeIy02smy6l4XEKfPZhMaBhqXNanju1uKCf/Au//oFsU21+Tpjp4TEg0fUZPwUSLfIDnohrgKoYaJKJM1W3ADGhrHGjdlWETFxcsw3M8STlxol9Hef9MXxOw9U3iVbnz6QzZPWSM/dUXpU39kRTPwoFPgAy2DK5SkvXRrVEa/EF3fzk1iVl8Mn65tUXiSHJZx1df7oFOK+0gavs5sWwMM7GgT7cWBgv4XG5OODDqPeCfDJdxF5Z8dPfkdSFd/j/T5Bn2tcAv9kUgkEhHLfdfdbBcLgbbIX6LfO1FaKqzyD2TQf4kWOdK7rkltxosLUkohjCeuJsQYgjccX7TU3ak+5LN1sXJym5YWjGGMqKqeKhqpQwhA+IPU4qsJbaWS8DE81ifZvMldwlpUeV5fKLya2IBOWtqRxNIWwAgDJsbFILIRSnyhBEtHEHe3STFrkeKGpv2O/5Qmb/ffs1txJ5nXt05Gu/YHk7Zvy1ZLuL3Oy4pGG+VhdA4gfdvt20ODVJ8BSV0ndFQ4d7AS4ouXeidV80MbWfP9X/5AuZDIDHt6u2io5JT0zf1OwxFftC01lXfRnJGdGb9X6fxHMMnzu+We+yH+HGYpeMEAB0HJomCdRQ/MKFxsUXbDpM/czJLVqdrIziiVABmGUj3uUFWNzBd6fjSBWHfpwmXDTnfsV6lU80F3mr8QuXNVc7PlLQjzbOP4O5PFoA3Q4bMIy9Ngicatayz6sb2PmOha/oUaVfJZIddt6Aud4yjOAMdXeuFOe9x+s+BkfUMJUS7dbbgcorS/Ke5JN8bCnjc4kc5DgNvYaRcyJjvDg9mTvRVTNCcm9uUEsrMeR1N/tgpvhE1dINFbppqAlzr5poAktUT1hlds8dP0aS6wAphLVeLhZzCGmElI4Vyq9R276/xc3eb9DC1+bujDz9/1Myy4d5NxOpL4MZgFlfzs892BHOrZCxHfluAg36d/28MUpHed+159STN2hnSXn3UvUPuAM/31DqqmDRLaZ+nJBIlg2zVsv1Xs/sBfWzsp4FjIkCvPwgAAA', 'base64');
const prefix = '/cinema-archive/';
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2'
};

// Audit every published catalog record against its exact, year-partitioned detail file.
function normalizeWorkTitle(value) {
  return String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ').replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
const publishedCatalog = JSON.parse(await readFile(resolve(root, 'data/catalog.json'), 'utf8'));
const publishedPeopleIndex = JSON.parse(await readFile(resolve(root, 'data/people-index.json'), 'utf8'));
const publishedSynopsisIndex = JSON.parse(await readFile(resolve(root, 'data/synopsis-index.json'), 'utf8'));
const publishedBuildInfo = JSON.parse(await readFile(resolve(root, 'data/build-info.json'), 'utf8'));
assert.ok(Array.isArray(publishedCatalog.records) && publishedCatalog.records.length >= 1200,
  'The published catalog must contain the full archive.');
assert.match(publishedBuildInfo.catalogVersion || '', /^[a-f0-9]{20}$/,
  'The build must publish a stable catalog content hash.');
assert.match(publishedBuildInfo.peopleIndexVersion || '', /^[a-f0-9]{20}$/,
  'The build must publish a separate person-search index content hash.');
assert.equal(publishedPeopleIndex.schemaVersion, 1, 'Person-search index schema must be supported.');
assert.ok(publishedPeopleIndex.people && typeof publishedPeopleIndex.people === 'object',
  'The separately published person-search index must contain its reverse map.');
assert.ok(publishedCatalog.records.every(record => !Object.prototype.hasOwnProperty.call(record, 'peopleSearchNames')),
  'The first-load catalog must not contain the heavy person-credit index.');
assert.match(publishedBuildInfo.synopsisVersion || '', /^[a-f0-9]{20}$/,
  'The build must publish a separate synopsis index content hash.');
assert.equal(publishedBuildInfo.dataVersion, publishedBuildInfo.catalogVersion,
  'The legacy dataVersion alias must remain equal to catalogVersion.');
assert.deepEqual(
  Object.keys(publishedBuildInfo.synopsisVersions || {}).sort(),
  Object.keys(publishedSynopsisIndex.files || {}).sort(),
  'Every synopsis year must publish exactly one independent cache version.'
);
const publishedHtml = await readFile(resolve(root, 'index.html'), 'utf8');
const workerConfig = JSON.parse(await readFile(resolve('assets/data/worker-config.json'), 'utf8'));
const publishedWorker = await readFile(resolve(root, 'sw.js'), 'utf8');
assert.ok(publishedWorker.includes(JSON.stringify(new URL(workerConfig.baseUrl).origin)),
  'The published Service Worker must use the single configured image Worker origin.');
const bootDataStartMarker = '<script id="cinema-boot-data" type="application/json">';
const bootDataStart = publishedHtml.indexOf(bootDataStartMarker);
const bootDataEnd = publishedHtml.indexOf('</script>', bootDataStart);
assert.ok(bootDataStart >= 0 && bootDataEnd > bootDataStart,
  'The HTML must embed a compact first-screen catalog snapshot.');
const bootPayload = JSON.parse(publishedHtml.slice(bootDataStart + bootDataStartMarker.length, bootDataEnd));
const bootSeries = bootPayload.modes?.series;
const bootRecords = bootPayload.records;
const bootRecordByUid = new Map((Array.isArray(bootRecords) ? bootRecords : []).map(record => [record.uid, record]));
const expectedBootModes = [
  'series', 'movie', 'netflix-series', 'netflix-movie',
  'popularity-series', 'popularity-movie', 'other-movies'
];
const identityForRecord = record => record.workIdentity ||
  `${record.kind}|${String(record.title).toLowerCase()}|${record.year}`;
const regularMovieIdentities = new Set(bootRecords
  .filter(record => record.catalogSection === 'movie')
  .map(identityForRecord));
const netflixMovieDuplicate = bootRecords.find(record =>
  record.catalogSection === 'netflix-movie' && regularMovieIdentities.has(identityForRecord(record))
);
assert.ok(netflixMovieDuplicate,
  'The catalog must contain at least one shared Movie / Netflix identity for watched-state regression coverage.');
assert.equal(bootPayload.schemaVersion, 2, 'The embedded complete archive snapshot must use the current schema.');
assert.equal(bootPayload.catalogVersion, publishedBuildInfo.catalogVersion,
  'The inline archive snapshot must match the published catalog content hash.');
assert.equal(bootPayload.dataVersion, publishedBuildInfo.catalogVersion,
  'The inline archive snapshot version must match the authoritative catalog.');
assert.equal(bootPayload.total, publishedCatalog.records.length,
  'The embedded archive must contain the complete catalog before the app starts.');
assert.equal(bootRecords?.length, publishedCatalog.records.length,
  'All archive records must be included once in the HTML startup payload.');
assert.equal(new Set(bootRecords.map(record => record.uid)).size, bootRecords.length,
  'The embedded full archive must not contain duplicate records.');
assert.ok(bootRecords.every(record => {
  const full = publishedCatalog.records.find(item => item.uid === record.uid);
  return full && JSON.stringify(full) === JSON.stringify(record);
}), 'Every embedded record must match its full authoritative catalog record.');
assert.deepEqual(Object.keys(bootPayload.modes || {}).sort(), [...expectedBootModes].sort(),
  'All seven archive sections must be ready from the embedded snapshot.');
for (const sectionMode of expectedBootModes) {
  const section = bootPayload.modes[sectionMode];
  const expected = publishedCatalog.records.filter(record => record.catalogSection === sectionMode);
  assert.ok(section && Array.isArray(section.ids) && section.ids.length === section.total &&
    section.totalBeforeYear === section.total && section.total === expected.length,
    'The startup snapshot must include every record in ' + sectionMode + '.');
  assert.equal(new Set(section.ids).size, section.ids.length,
    'The section index must not contain duplicate records: ' + sectionMode);
  assert.ok(section.ids.every(uid => bootRecordByUid.get(uid)?.catalogSection === sectionMode),
    'Every section ID must point to a record in its own catalog section: ' + sectionMode);
  assert.equal(Object.values(section.yearCounts).reduce((sum, count) => sum + count, 0), section.total,
    'The embedded year counts must cover the complete section: ' + sectionMode);
}
assert.ok(bootSeries && Array.isArray(bootSeries.ids) && bootSeries.ids.length === bootSeries.total &&
  bootSeries.total >= 100,
  'The default series section must be fully indexed for first paint.');
const initialHtmlCardCount = Math.min(56, bootSeries.total);
const initialWatchedSeriesUid = bootSeries.ids[0];
const bootArchiveStart = publishedHtml.indexOf('data-boot-archive');
const bootRecommendationsStart = publishedHtml.indexOf('data-boot-recommendations');
assert.ok(bootArchiveStart >= 0 && bootRecommendationsStart > bootArchiveStart,
  'The initial HTML must keep the default archive and Game Night first-paint sections separate.');
const bootArchiveHtml = publishedHtml.slice(bootArchiveStart, bootRecommendationsStart);
assert.equal((bootArchiveHtml.match(/class="poster-card boot-poster-card" data-boot-uid=/g) || []).length, initialHtmlCardCount,
  'The default archive must render its initial first batch while keeping the entire data snapshot inline.');
assert.equal((bootArchiveHtml.match(/loading="eager"/g) || []).length, 14,
  'Only the first fourteen default archive poster images should bypass native lazy loading.');
assert.equal((bootArchiveHtml.match(/loading="lazy"/g) || []).length,
  initialHtmlCardCount - 14,
  'Only the remaining default archive cards should use native lazy loading.');
const startupHtmlBytes = Buffer.byteLength(publishedHtml);
const startupHtmlGzipBytes = gzipSync(Buffer.from(publishedHtml)).byteLength;
assert.ok(startupHtmlBytes < 2_600_000 && startupHtmlGzipBytes < 300_000,
  'The all-sections startup HTML must remain reasonably compact, including all static Game Night cards: ' +
  JSON.stringify({ startupHtmlBytes, startupHtmlGzipBytes }));
console.log('Complete all-sections startup HTML budget passed: ' + JSON.stringify({
  startupHtmlBytes, startupHtmlGzipBytes, records: bootRecords.length, sections: expectedBootModes.length
}));
assert.ok((publishedHtml.match(/rel="preload" as="image"/g) || []).length >= 6,
  'The initial HTML must preload the first visible poster images.');
assert.ok((publishedHtml.match(/type="image\/webp"/g) || []).length >= 6 &&
  publishedHtml.includes('format=webp'),
  'First-paint HTML must preload explicitly transformed WebP posters, not only original JPEG sources.');
assert.ok((publishedHtml.match(/<picture>/g) || []).length >= 14,
  'The no-JavaScript first-paint snapshot must have WebP sources with original-image fallbacks.');
const mainScriptPath = publishedHtml.match(/<script[^>]+src="\/cinema-archive\/(assets\/[^"]+\.js)"/)?.[1];
assert.ok(mainScriptPath, 'The production HTML must reference its bootstrap bundle.');
const mainScript = await readFile(resolve(root, mainScriptPath), 'utf8');
const bootstrapSource = await readFile(resolve('src/bootstrap.ts'), 'utf8');
assert.ok(bootstrapSource.includes("void import('./main')") &&
  !bootstrapSource.includes('firstPoster.decode()') &&
  !bootstrapSource.includes('waitForFirstPoster') &&
  !bootstrapSource.includes('yieldOnePaint'),
  'The interactive application must start immediately without waiting for a poster decode or an extra paint.');
assert.ok(publishedHtml.includes('class="boot-first-paint" aria-busy="true"') &&
  !publishedHtml.includes('class="boot-first-paint" aria-hidden="true"') &&
  publishedHtml.includes('data-boot-mode="other-movies"') &&
  publishedHtml.includes('data-boot-year="all"') &&
  !publishedHtml.includes('const paintSelection =') &&
  bootstrapSource.includes('installBootNavigationBridge') &&
  bootstrapSource.includes('history.replaceState') &&
  bootstrapSource.includes('data-boot-mode') &&
  bootstrapSource.includes('data-boot-genre') &&
  bootstrapSource.includes('data-boot-sort') &&
  bootstrapSource.includes('data-boot-rating') &&
  bootstrapSource.includes('data-boot-view') &&
  bootstrapSource.includes('data-boot-query'),
  'The visible first-paint shell must expose fully interactive section, genre, sort, rating, view, and search controls through the CSP-approved external bootstrap.');
assert.equal((publishedHtml.match(/class="genre-chip" type="button" data-boot-genre=/g) || []).length, 40,
  'The first-paint shell must include every archive genre, not a shortened placeholder subset.');
assert.ok(publishedHtml.includes('data-boot-sort="rating"') &&
  publishedHtml.includes('data-boot-rating="9"') &&
  publishedHtml.includes('data-boot-view="shelves"') &&
  publishedHtml.includes('data-boot-query'),
  'The first-paint shell must expose sorting, rating, view, and live search controls before App hydration.');
const mainEntrySource = await readFile(resolve('src/main.ts'), 'utf8');
assert.ok(!mainEntrySource.includes('replaceChildren()') &&
  mainEntrySource.includes('const bootView = target.querySelector') &&
  mainEntrySource.includes('bootView?.remove()'),
  'Mounting the live app must remove only the static shell after the interactive shell exists.');
assert.ok((publishedHtml.match(/class="recommendations-mode-button"/g) || []).length >= 1 &&
  publishedHtml.includes('>أفلام أخرى</button>'),
  'The no-JavaScript first-paint shell must display all seven collection tabs, including Game Night and Other Movies.');
const bootGameNightCardCount = (publishedHtml.match(/data-boot-game-night-card/g) || []).length;
assert.ok(publishedHtml.includes('data-boot-recommendations') &&
  publishedHtml.includes('data-boot-recommendation-count') &&
  bootGameNightCardCount >= 40 &&
  bootstrapSource.includes("[data-boot-recommendations]") &&
  bootstrapSource.includes('data-boot-game-night-card'),
  'The first-paint HTML must contain real curated Game Night posters and the route bridge must show them before Svelte hydrates.');
assert.ok(bootGameNightCardCount >= 400 &&
  (publishedHtml.match(/<button[^>]*data-boot-gn-year=/g) || []).length >= 30 &&
  (publishedHtml.match(/<button[^>]*data-boot-gn-genre=/g) || []).length === 4 &&
  (publishedHtml.match(/<button[^>]*data-boot-gn-sort=/g) || []).length === 4 &&
  (publishedHtml.match(/<button[^>]*data-boot-gn-rating=/g) || []).length === 5 &&
  (publishedHtml.match(/<button[^>]*data-boot-gn-view=/g) || []).length === 2 &&
  (publishedHtml.match(/<button[^>]*data-boot-gn-watch=/g) || []).length === 3 &&
  publishedHtml.includes('data-boot-gn-query') &&
  publishedHtml.includes('data-boot-gn-netflix'),
  'Game Night first paint must embed its complete catalog and every year, genre, rating, sorting, view, watch, Netflix and search control.');
const builtScripts = await Promise.all((await readdir(resolve(root, 'assets')))
  .filter(name => name.endsWith('.js'))
  .map(name => readFile(resolve(root, 'assets', name), 'utf8')));
assert.ok(builtScripts.some(source => source.includes(publishedBuildInfo.catalogVersion)) &&
  builtScripts.some(source => source.includes(publishedBuildInfo.peopleIndexVersion)) &&
  builtScripts.some(source => source.includes(publishedBuildInfo.synopsisVersion)),
  'Catalog and synopsis requests must use independent content hashes, not the current Git commit SHA.');
for (const [year, hash] of Object.entries(publishedBuildInfo.synopsisVersions)) {
  assert.match(hash, /^[a-f0-9]{16}$/,
    'The synopsis year ' + year + ' must have an independent content hash.');
  const shardPath = resolve(root, 'data', publishedSynopsisIndex.files[year]);
  const shard = JSON.parse(await readFile(shardPath, 'utf8'));
  const expected = createHash('sha256').update(JSON.stringify(shard.records)).digest('hex').slice(0, 16);
  assert.equal(hash, expected, 'The synopsis year hash must match the exact year shard: ' + year);
}
const synopsisSourceForTests = await readFile(resolve('src/lib/synopsis.ts'), 'utf8');
assert.ok(synopsisSourceForTests.includes('synopsisYearVersions?.[year]'),
  'Each synopsis year request must use its own hash to avoid redownloading unchanged years.');
const workerSource = await readFile(resolve(root, 'sw.js'), 'utf8');
const rootWorkerMirror = await readFile(resolve('sw.js'), 'utf8');
const publicWorkerMirror = await readFile(resolve('public/sw.js'), 'utf8');
const normalizedPublicWorkerMirror = publicWorkerMirror.replace(
  "'__CINEMA_WORKER_ORIGIN__'", JSON.stringify(new URL(workerConfig.baseUrl).origin)
);
assert.equal(rootWorkerMirror, normalizedPublicWorkerMirror,
  'The deployment-root and source Service Worker copies must remain identical apart from the build-time Worker origin placeholder.');
assert.ok(workerSource.includes("const previous = await cache.match(request, { ignoreSearch: true }).catch(() => null);") &&
  workerSource.includes("headers.set('X-Cinema-Archive-Stale-Data', '1');") &&
  workerSource.includes('await cache.put(request, response.clone());') &&
  workerSource.includes('The refreshed synopsis was not found in Cache Storage.') &&
  synopsisSourceForTests.includes("response.headers.get('X-Cinema-Archive-Stale-Data') !== '1'"),
  'A stale synopsis must remain available offline but must never be stored under the new hash.');
assert.ok(workerSource.includes("const SYNOPSIS_CACHE = 'cinema-archive-synopsis-v1';") &&
  workerSource.includes('async function synopsisResponse(request)') &&
  workerSource.includes("caches.open(SYNOPSIS_CACHE)"),
  'Synopsis year shards must use their own persistent Cache Storage bucket.');
assert.ok(workerSource.includes('const APP_ASSET_LIMIT = 128;') &&
  workerSource.includes('const APP_ASSET_TRIM_TARGET = 96;') &&
  workerSource.includes('await touchAppAsset(current, request.url);') &&
  workerSource.includes('async function trimAppAssetCache(cache)') &&
  workerSource.includes('async function migrateLegacyAppCaches()') &&
  workerSource.includes('const existing = await cache.match(url);') &&
  workerSource.includes("cache: 'default'"),
  'The Service Worker must bound old build assets and reuse cached content-hashed bundles without refetching them.');
assert.ok(workerSource.includes('await cache.put(currentKey, response.clone());') &&
  workerSource.includes("throw new Error('The refreshed archive data was not found in Cache Storage.')"),
  'A new content-hash catalog must be persisted before the old cached version is removed.');
const synopsisSource = await readFile(resolve('src/lib/synopsis.ts'), 'utf8');
assert.ok(synopsisSource.includes("current.priority === 'low'") &&
  synopsisSource.includes('current.controller?.abort()'),
  'A story click must be able to preempt a low-priority synopsis shard request.');
assert.ok(synopsisSource.includes("['slow-2g', '2g', '3g']") &&
  synopsisSource.includes("connection?.addEventListener('change', onNetworkChange)"),
  'Synopsis archive prefetch must pause on constrained networks and resume when conditions improve.');
assert.ok(workerSource.includes('const parallel = 4;') &&
  workerSource.includes('const failed = [];') &&
  workerSource.includes('failed.push(url);') &&
  workerSource.includes('return { total: unique.length, cached, failed };'),
  'Poster archive warmup must cache in small concurrent batches and report failed URLs for safe retries.');
const posterSourceForTests = await readFile(resolve('src/lib/posters.ts'), 'utf8');
const uncachedFilterPosition = posterSourceForTests.indexOf('jobs = jobs.filter(url => !cachedUrls.has(url));');
const storageBudgetPosition = posterSourceForTests.indexOf('const warmupLimit = await posterWarmupLimit(jobs.length);');
assert.ok(uncachedFilterPosition >= 0 && storageBudgetPosition > uncachedFilterPosition,
  'Poster warmup must filter cached files before slicing to the available storage budget so later visits can resume.');
assert.ok(posterSourceForTests.includes('storage.persist') &&
  posterSourceForTests.includes('let retryJobs = [...new Set(failedJobs)]') &&
  posterSourceForTests.includes('attempt < 2'),
  'The personal archive should request persistent browser storage and retry temporarily failed posters.');
assert.ok(workerSource.includes('DOCUMENT_REVALIDATE_AFTER_MS = 10 * 1000') &&
  workerSource.includes('isFreshCachedDocument(cached)') &&
  workerSource.includes('stampCachedDocument(response.clone())') &&
  workerSource.includes('maintenance: fresh ? Promise.resolve() : update.then') &&
  workerSource.includes("const forceRefresh = url.searchParams.has('ca-refresh');") &&
  workerSource.includes('const cacheKey = forceRefresh ? canonicalUrl.href : request;'),
  'The production Service Worker must reuse cached HTML briefly, support a canonical forced refresh, and retain stale fallback.');
assert.ok(workerSource.includes('const previous = await cache.match(request, { ignoreSearch: true }).catch(() => null);'),
  'A new data content hash must reuse the previous cached JSON while refreshing in the background.');
assert.ok(workerSource.includes('cache.match(request, { ignoreSearch: true })') &&
  workerSource.includes('maintenance: update.then(() => undefined)'),
  'A changed content hash must be served from the previous cached data while the new copy downloads.');
assert.ok(workerSource.includes("data.type === 'CACHE_POSTERS'") &&
  workerSource.includes('async function cachePosterBatch(urls)') &&
  workerSource.includes("priority: 'low'"),
  'The active Service Worker must batch and persist poster files even before it controls the current page.');
const synopsisShards = new Map();
let recordsWithStories = 0;
let recordsWithAwards = 0;
let recordsWithDetailFields = 0;
for (const record of publishedCatalog.records) {
  const year = String(record.year);
  let shard = synopsisShards.get(year);
  if (!shard) {
    const path = publishedSynopsisIndex.files?.[year] || ('synopsis/' + year + '.json');
    shard = JSON.parse(await readFile(resolve(root, 'data', path), 'utf8'));
    synopsisShards.set(year, shard);
  }
  const entry = shard.records?.[record.uid];
  assert.ok(entry,
    'Missing detail record: ' + record.uid + ' (' + record.title + ')');
  assert.equal(Number(entry.year), Number(record.year),
    'Detail year mismatch for ' + record.uid);
  assert.equal(String(entry.kind || '').toLowerCase(), String(record.kind || '').toLowerCase(),
    'Detail type mismatch for ' + record.uid);
  assert.equal(normalizeWorkTitle(entry.title), normalizeWorkTitle(record.title),
    'Detail title mismatch for ' + record.uid + ': ' + entry.title + ' / ' + record.title);
  assert.ok(Array.isArray(entry.details?.fields) && entry.details.fields.length >= 5,
    'Incomplete detail fields for ' + record.uid);
  recordsWithDetailFields++;
  if (entry.plot?.verified === true && entry.plot?.spoilerFree === true) recordsWithStories++;
  if (entry.awards) recordsWithAwards++;
}
assert.equal(recordsWithDetailFields, publishedCatalog.records.length,
  'Every catalog entry must have matching detail fields.');
console.log('Complete synopsis coverage passed: ' + recordsWithDetailFields + '/' +
  publishedCatalog.records.length + ' records; stories ' + recordsWithStories +
  '; award ledgers ' + recordsWithAwards + '; year files ' + synopsisShards.size + '.');

const normalizeSearchAudit = value => String(value || '')
  .replace(/&apos;?|&#0*39;?|&#x0*27;?/gi, "'")
  .replace(/&quot;?|&#0*34;?|&#x0*22;?/gi, '"')
  .replace(/&nbsp;?/gi, ' ')
  .replace(/&amp;?/gi, '&')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/&/g, ' and ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
const expectedDamelio = normalizeSearchAudit("Vincent D'Amelio");
for (const encoded of ["Vincent D&apos;Amelio", "Vincent D&#39;Amelio", "Vincent D&#x27;Amelio"]) {
  assert.equal(normalizeSearchAudit(encoded), expectedDamelio,
    'Person search must normalize equivalent HTML apostrophe encodings: ' + encoded);
}
assert.equal(normalizeSearchAudit("A&amp;B"), normalizeSearchAudit("A&B"),
  'Person search must normalize HTML ampersand entities before indexing names.');
assert.equal(normalizeSearchAudit("张莱"), "张莱",
  'Person search must preserve non-Latin names instead of deleting them.');
assert.equal(normalizeSearchAudit("張萊"), "張萊",
  'Person search must preserve traditional Chinese credit names as well.');
for (const encoded of ["Vincent D’Amelio", "Vincent D‘Amelio"]) {
  assert.equal(normalizeSearchAudit(encoded), expectedDamelio,
    'Person search must normalize typographic apostrophes consistently: ' + encoded);
}
const personSearchWorkerSource = await readFile(resolve('src/lib/search.worker.ts'), 'utf8');
assert.ok(
  personSearchWorkerSource.includes(".replace(/&apos;?|&#0*39;?|&#x0*27;?/gi") &&
  personSearchWorkerSource.includes(".replace(/&amp;?/gi"),
  'The search Worker must decode the same HTML entities as its people-index audit.'
);
assert.ok(
  personSearchWorkerSource.includes('const FILTER_BASE_CACHE_LIMIT = 24;') &&
  personSearchWorkerSource.includes('function getOrBuildFilterBase(') &&
  personSearchWorkerSource.includes("Only send the active mode's sorted base.") &&
  personSearchWorkerSource.includes('recordSortMetricsById.set(record.uid'),
  'Search filtering must cache one mode at a time and precompute reusable sort metrics.'
);
const archiveFilterSource = await readFile(resolve('src/App.svelte'), 'utf8');
assert.ok(
  archiveFilterSource.includes('initialBoot?.modes || {}') &&
  archiveFilterSource.includes('initialBoot ? [initialRoute.mode] : []') &&
  archiveFilterSource.includes('initialBootBase = initialBoot?.modes[initialRoute.mode]') &&
  archiveFilterSource.includes('const loaded = initialBoot?.records ?? await loadCatalog()') &&
  archiveFilterSource.includes('sectionMode === mode && filterBusy'),
  'Every archive section must remain available from the embedded snapshot while only the requested section mounts at startup.'
);
const yearPreparationSourceForTests = await readFile(resolve('src/App.svelte'), 'utf8');
assert.ok(
  yearPreparationSourceForTests.includes("'.poster-card[data-year-group=\"' + targetYear + '\"]'") &&
  !yearPreparationSourceForTests.includes("const group = section?.querySelector<HTMLElement>('[data-year-group=\"' + targetYear + '\"]')"),
  'Year navigation must gather the selected year\'s first poster row from flat, rank-ordered cards.'
);
const recommendationFilterSource = await readFile(resolve('src/components/RecommendationsSection.svelte'), 'utf8');
const gridResultsSourceForTests = await readFile(resolve('src/components/GridResults.svelte'), 'utf8');
assert.ok(
  gridResultsSourceForTests.includes('const MAX_FULL_CARD_COUNT = 96;') &&
  gridResultsSourceForTests.includes('next.size >= MAX_FULL_CARD_COUNT') &&
  !gridResultsSourceForTests.includes('hydratedCardIds = activeCandidates.map(record => record.uid)'),
  'Poster hydration must remain bounded without observers and during scroll-ahead intersection bursts.'
);
assert.ok(
  recommendationFilterSource.includes('value.match(/^(\\d{2})\\/(\\d{2})\\/(\\d{4})$/)') &&
  recommendationFilterSource.includes('checked.getUTCDate() === day') &&
  recommendationFilterSource.includes('searchText: [') &&
  recommendationFilterSource.includes('votes: voteValue(record.imdb_votes)') &&
  recommendationFilterSource.includes('premiere: premiereValue(record)') &&
  recommendationFilterSource.includes('item.searchText.includes(term)') &&
  recommendationFilterSource.includes('compareMetric(a.premiere, b.premiere, dir)'),
  'Game Night must validate DD/MM/YYYY dates and reuse precomputed search, rating, vote and date metrics.'
);
console.log('Lazy people search index passed: ' + Object.keys(publishedPeopleIndex.people || {}).length + ' normalized names, including international credits.');
assert.ok(publishedPeopleIndex.people?.[normalizeSearchAudit("张莱")]?.ids?.includes("ca-popularity-series-2022-under-the-skin-community"),
  'The lazy index must retain the verified Chinese screenplay credit and link it to its work.');

const searchableCreditLabels = new Set([
  'المخرجون', 'أبرز الممثلين', 'مدير التصوير', 'كتاب السيناريو'
]);
const primaryClickablePeopleLabels = new Set(['المخرجون', 'أبرز الممثلين']);
for (const record of publishedCatalog.records) {
  const entry = synopsisShards.get(String(record.year))?.records?.[record.uid];
  const indexedNames = publishedPeopleIndex.people || {};
  for (const field of entry?.details?.fields || []) {
    if (!searchableCreditLabels.has(String(field?.label || '').trim())) continue;
    for (const rawName of String(field.value || '').split(/[،,;|]/)) {
      const name = rawName.replace(/\s+/g, ' ').trim();
      if (name.length < 2 || /^(غير متاح|جارٍ|غير محدد|لا ينطبق)/i.test(name)) continue;
      assert.ok(indexedNames[normalizeSearchAudit(name)]?.ids?.includes(record.uid),
        `Searchable ${field.label} credit is missing from the lazy people index for ${record.uid}: ${name}`);
    }
  }
}

const creditedPeople = new Map();
for (const record of publishedCatalog.records) {
  const entry = synopsisShards.get(String(record.year))?.records?.[record.uid];
  for (const field of entry?.details?.fields || []) {
    if (!primaryClickablePeopleLabels.has(String(field?.label || '').trim())) continue;
    for (const rawName of String(field.value || '').split(/[،,;|]/)) {
      const name = rawName.replace(/\s+/g, ' ').trim();
      const key = normalizeSearchAudit(name);
      if (name.length < 4 || key.split(' ').filter(Boolean).length < 2) continue;
      const candidate = creditedPeople.get(key) || { name, records: new Map() };
      candidate.records.set(record.uid, record);
      creditedPeople.set(key, candidate);
    }
  }
}
const personSearchFixture = [...creditedPeople.values()]
  .map(person => {
    const matching = (publishedPeopleIndex.people?.[normalizeSearchAudit(person.name)]?.ids || [])
      .map(uid => publishedCatalog.records.find(record => record.uid === uid))
      .filter(Boolean);
    const works = new Map();
    for (const record of matching) {
      const identity = record.workIdentity || `${record.kind}|${normalizeSearchAudit(record.title)}|${record.year}`;
      if (!works.has(identity)) works.set(identity, record.uid);
    }
    // The dialog initially shows only the first five featured actors.
    // Choose a real, visible actor button instead of a credit hidden behind
    // the "show more" disclosure; the test below is about global search, not
    // about expanding the cast list first.
    const personKey = normalizeSearchAudit(person.name);
    const sourceRecord = [...person.records.values()].find(record => {
      if (record.catalogSection !== 'series') return false;
      const entry = synopsisShards.get(String(record.year))?.records?.[record.uid];
      const cast = (entry?.details?.fields || []).find(field =>
        String(field?.label || '').trim() === 'أبرز الممثلين'
      );
      const visibleCast = String(cast?.value || '').split(/[،,;|]/)
        .map(name => name.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 5);
      return visibleCast.some(name => normalizeSearchAudit(name) === personKey);
    });
    return { name: person.name, sourceRecord, expectedIds: [...works.values()] };
  })
  .filter(person => person.sourceRecord && person.expectedIds.length >= 2)
  .sort((a, b) => b.expectedIds.length - a.expectedIds.length)[0];
assert.ok(personSearchFixture,
  'The archive must contain at least one searchable person credit with multiple works.');
if (personSearchFixture) {
  console.log('Clickable people-search fixture prepared: ' + JSON.stringify({
    name: personSearchFixture.name,
    sourceWork: personSearchFixture.sourceRecord.title,
    expectedWorks: personSearchFixture.expectedIds.length
  }));
}

function buildCrewSearchFixture(label) {
  const candidates = new Map();
  for (const record of publishedCatalog.records) {
    if (record.catalogSection !== 'series') continue;
    const entry = synopsisShards.get(String(record.year))?.records?.[record.uid];
    const field = (entry?.details?.fields || []).find(item =>
      String(item?.label || '').trim() === label
    );
    if (!field) continue;
    // The first two names are the ones initially visible in the dialog.
    for (const rawName of String(field.value || '').split(/[،,;|]/).slice(0, 2)) {
      const name = rawName.replace(/\s+/g, ' ').trim();
      const key = normalizeSearchAudit(name);
      if (name.length < 4 || key.split(' ').filter(Boolean).length < 2) continue;
      if (!candidates.has(key)) candidates.set(key, { name, sourceRecord: record });
    }
  }

  return [...candidates.values()].map(person => {
    const matching = (publishedPeopleIndex.people?.[normalizeSearchAudit(person.name)]?.ids || [])
      .map(uid => publishedCatalog.records.find(record => record.uid === uid))
      .filter(Boolean);
    const works = new Map();
    for (const record of matching) {
      const identity = record.workIdentity ||
        `${record.kind}|${normalizeSearchAudit(record.title)}|${record.year}`;
      if (!works.has(identity)) works.set(identity, record.uid);
    }
    return { ...person, expectedIds: [...works.values()] };
  }).filter(person => person.sourceRecord && person.expectedIds.length >= 1)
    .sort((a, b) => b.expectedIds.length - a.expectedIds.length)[0] || null;
}

const cinematographerSearchFixture = buildCrewSearchFixture('مدير التصوير');
const screenwriterSearchFixture = buildCrewSearchFixture('كتاب السيناريو');
assert.ok(cinematographerSearchFixture,
  'At least one visible cinematographer credit must be searchable.');
assert.ok(screenwriterSearchFixture,
  'At least one visible screenwriter credit must be searchable.');

let cacheTestMode = false;
let cacheTestQuotaPosterHits = 0;
let cacheTestQuotaCatalogHits = 0;
let cacheTestQuotaDocumentHits = 0;
let cacheTestFixtureHits = 0;
let cacheTestBatchPosterHits = 0;
let cacheTestDirectPosterHits = 0;
let cacheTestCatalogHits = 0;
let cacheTestSynopsisHits = 0;
let cacheTestDocumentHits = 0;
let cacheTestPinnedAssetHits = 0;
let cacheTestWorkerSource = '';

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || '/', 'http://127.0.0.1');
    if (!url.pathname.startsWith(prefix)) {
      response.writeHead(404).end('Not found');
      return;
    }
    if (cacheTestMode && url.pathname === prefix + 'sw.js') {
      response.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store',
        'Service-Worker-Allowed': prefix
      });
      response.end(cacheTestWorkerSource);
      return;
    }
    if (url.pathname === prefix + '__cache_test__/index.html') {
      if (cacheTestMode) cacheTestDocumentHits++;
      const html = [
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Poster cache test</title></head>',
        '<body><main id="status" data-cache-status="loading">Starting cache test</main><script>',
        '(() => {',
        '  const base = "/cinema-archive/";',
        '  const status = document.querySelector("#status");',
        '  window.__cacheTestReady = (async () => {',
        '    const existingRegistration = await navigator.serviceWorker.getRegistration(base);',
        '    if (!existingRegistration?.active) await navigator.serviceWorker.register(base + "sw.js", { scope: base });',
        '    await navigator.serviceWorker.ready;',
        '    if (!navigator.serviceWorker.controller) await new Promise((resolve, reject) => {',
        '      let timer = 0;',
        '      const checkController = () => {',
        '        if (!navigator.serviceWorker.controller) return;',
        '        clearTimeout(timer);',
        '        navigator.serviceWorker.removeEventListener("controllerchange", checkController);',
        '        resolve();',
        '      };',
        '      timer = setTimeout(() => {',
        '        navigator.serviceWorker.removeEventListener("controllerchange", checkController);',
        '        reject(new Error("Service Worker did not control the test page after activation"));',
        '      }, 10000);',
        '      navigator.serviceWorker.addEventListener("controllerchange", checkController);',
        '      checkController();',
        '    });',
        '    const dataResponse = await fetch(base + "data/catalog.json?v=sw-cache-test");',
        '    if (!dataResponse.ok) throw new Error("Cached data request failed: " + dataResponse.status);',
        '    const payload = await dataResponse.json();',
        '    if (!Array.isArray(payload.records) || payload.records.length < 100) throw new Error("Catalog payload was incomplete");',
        '    const legacySource = "https://images.metahub.space/poster/small/tt1856011/img";',
        '    const legacyCache = await caches.open("cinema-poster-cache-v3");',
        '    const legacyUrl = new URL("https://cinema-archive.islamnew2040.workers.dev/image");',
        '    legacyUrl.searchParams.set("url", legacySource); legacyUrl.searchParams.set("size", "retina");',
        '    await legacyCache.put(legacyUrl.href, new Response(',
        '      "<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\"684\\" height=\\"1026\\"><rect width=\\"684\\" height=\\"1026\\" fill=\\"#c8a66d\\"/></svg>",',
        '      { headers: { "content-type": "image/svg+xml" } }));',
        '    const image = new Image(); image.id = "poster"; image.src = base + "__cache_test__/poster.svg";',
        '    document.body.appendChild(image); await image.decode();',
        '    status.dataset.cacheStatus = "ready";',
        '    status.textContent = "ready";',
        '    return { records: payload.records.length, imageWidth: image.naturalWidth };',
        '  })().catch(error => { status.dataset.cacheStatus = "failed"; status.textContent = error.message; throw error; });',
        '})();',
        '</script></body></html>'
      ].join("");
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(html);
      return;
    }
    if (cacheTestMode && url.pathname === prefix + 'data/synopsis/2016.json') {
      cacheTestSynopsisHits++;
    }
    if (cacheTestMode && url.pathname === prefix + 'data/catalog.json') {
      if (url.searchParams.get('v') === 'sw-cache-quota-test') cacheTestQuotaCatalogHits++;
      else cacheTestCatalogHits++;
      if (url.searchParams.get('v') === 'sw-cache-new-version') {
        await new Promise(resolveDelay => setTimeout(resolveDelay, 400));
      }
    }
    if (url.pathname === prefix + '__cache_test__/quota-document.html') {
      cacheTestQuotaDocumentHits++;
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end('<!doctype html><title>quota-network-fallback</title><main>network document survived quota</main>');
      return;
    }
    if (cacheTestMode && url.pathname === prefix + '__cache_test__/quota-poster.svg') {
      cacheTestQuotaPosterHits++;
      response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      response.end('<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#c8a66d"/></svg>');
      return;
    }
    if (cacheTestMode && url.pathname === prefix + '__cache_test__/poster.svg') {
      cacheTestFixtureHits++;
      response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      response.end('<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513" viewBox="0 0 342 513"><rect width="342" height="513" fill="#171a22"/><circle cx="171" cy="256" r="80" fill="#c8a66d"/></svg>');
      return;
    }
    if (cacheTestMode && url.pathname === prefix + '__cache_test__/batch-poster.svg') {
      cacheTestBatchPosterHits++;
      response.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      response.end('<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#171a22"/></svg>');
      return;
    }
    if (cacheTestMode && url.pathname === prefix + 'assets/__cache_test_cache_asset__.js') {
      cacheTestPinnedAssetHits++;
      response.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      response.end('globalThis.__cinemaAssetCacheFixture = true;');
      return;
    }
    let relative = decodeURIComponent(url.pathname.slice(prefix.length));
    if (!relative || relative.endsWith('/')) relative += 'index.html';
    const file = resolve(root, relative);
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end('Forbidden');
      return;
    }
    const info = await stat(file);
    if (!info.isFile()) {
      response.writeHead(404).end('Not found');
      return;
    }
    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

let browser;
try {
  await new Promise((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolveListen);
  });
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}${prefix}`;
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

  // Cold HTML-first check: with JavaScript completely disabled, real poster
  // images must already be present and start decoding from the document itself.
  const noJsContext = await browser.newContext({
    viewport: { width: 1440, height: 980 },
    javaScriptEnabled: false,
    serviceWorkers: 'block'
  });
  const noJsPage = await noJsContext.newPage();
  await noJsPage.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/))/, route => {
    if (route.request().resourceType() === 'image') {
      return route.fulfill({
        status: 200,
        contentType: 'image/webp',
        body: webpImageFixture
      });
    }
    return route.abort();
  });
  const noJsStart = Date.now();
  await noJsPage.goto(origin, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await noJsPage.waitForFunction(() => [...document.querySelectorAll('[data-boot-archive] .boot-poster-card img')].filter(image =>
    image.complete && image.naturalWidth > 0
  ).length >= 8, null, { timeout: 1000 });
  const noJsFirstPaint = await noJsPage.evaluate(() => ({
    cards: document.querySelectorAll('[data-boot-archive] .boot-poster-card').length,
    eagerImages: document.querySelectorAll('[data-boot-archive] .boot-poster-card img[loading="eager"]').length,
    lazyImages: document.querySelectorAll('[data-boot-archive] .boot-poster-card img[loading="lazy"]').length,
    loadedImages: [...document.querySelectorAll('[data-boot-archive] .boot-poster-card img')].filter(image =>
      image.complete && image.naturalWidth > 0
    ).length,
    title: document.querySelector('[data-boot-archive] .results-heading h1')?.textContent?.trim(),
    hasBootJson: !!document.getElementById('cinema-boot-data'),
    modeTabs: [...document.querySelectorAll('.boot-first-paint .mode-tabs button')].map(button => button.textContent.trim()),
    netflixLogoCount: document.querySelectorAll('.boot-first-paint .mode-tabs .netflix-tab > b').length,
    hasClearWatchedControl: !!document.querySelector('.boot-first-paint [data-boot-clear-watched]'),
    clearWatchedVisible: !!document.querySelector('.boot-first-paint [data-boot-clear-watched]:not([hidden])'),
    clearWatchedDisabledBeforeState: !!document.querySelector('.boot-first-paint [data-boot-clear-watched]:disabled'),
    hasWatchedCardAction: !!document.querySelector('.boot-first-paint [data-boot-archive] .boot-poster-card[data-boot-uid] [data-boot-watched-action]'),
    hasGenres: document.querySelectorAll('.boot-first-paint [data-boot-archive] .genre-chip').length,
    visibleGenres: [...document.querySelectorAll('.boot-first-paint [data-boot-archive] .genre-chip')].filter(button => !button.hidden).length,
    hasSortControls: document.querySelectorAll('.boot-first-paint [data-boot-archive] .sort-group button').length,
    hasRatingControls: document.querySelectorAll('.boot-first-paint [data-boot-archive] [data-boot-rating]').length,
    hasViewControls: document.querySelectorAll('.boot-first-paint [data-boot-archive] [data-boot-view]').length,
    hasSearch: !!document.querySelector('.boot-first-paint [data-boot-query]'),
    hasYearOptions: document.querySelectorAll('.boot-first-paint .sticky-dock .year-pill').length
  }));
  const noJsElapsedMs = Date.now() - noJsStart;
  assert.ok(noJsFirstPaint.cards === initialHtmlCardCount &&
    noJsFirstPaint.eagerImages === 14 &&
    noJsFirstPaint.lazyImages === initialHtmlCardCount - 14 &&
    noJsFirstPaint.loadedImages >= 8 &&
    noJsFirstPaint.title === 'أرشيف المسلسلات' &&
    noJsFirstPaint.modeTabs.length === 7 &&
    noJsFirstPaint.netflixLogoCount === 2 &&
    noJsFirstPaint.hasClearWatchedControl &&
    noJsFirstPaint.clearWatchedVisible &&
    noJsFirstPaint.clearWatchedDisabledBeforeState &&
    noJsFirstPaint.hasWatchedCardAction &&
    noJsFirstPaint.hasGenres === 40 &&
    noJsFirstPaint.visibleGenres === 14 &&
    noJsFirstPaint.hasSortControls === 3 &&
    noJsFirstPaint.hasRatingControls === 5 &&
    noJsFirstPaint.hasViewControls === 2 &&
    noJsFirstPaint.hasSearch &&
    noJsFirstPaint.hasYearOptions >= 10 &&
    noJsElapsedMs < 1000,
    'The first result batch must arrive in HTML under one second while every catalog record remains in the inline data snapshot: ' +
    JSON.stringify({ ...noJsFirstPaint, expectedCards: initialHtmlCardCount, totalRecords: bootSeries.total, elapsedMs: noJsElapsedMs }));
  console.log('Complete HTML-only archive shell (seven tabs, genres, sort and years) under one second passed: ' +
    JSON.stringify({ ...noJsFirstPaint, elapsedMs: noJsElapsedMs }));
  await noJsContext.close();

  // Hold the lazy Svelte application chunk while allowing the tiny bootstrap
  // bridge to run. Every visible first-paint filter must remain usable before
  // the main application bundle has downloaded.
  const earlyContext = await browser.newContext({ viewport: { width: 1440, height: 980 }, serviceWorkers: 'block' });
  const earlyBootPage = await earlyContext.newPage();
  await earlyBootPage.addInitScript(watchedUids => {
    localStorage.setItem('cinema-archive-watched-v1', JSON.stringify(watchedUids));
  }, [netflixMovieDuplicate.uid, initialWatchedSeriesUid]);
  let releaseEarlyApp;
  const earlyAppGate = new Promise(resolve => { releaseEarlyApp = resolve; });
  await earlyBootPage.route(url =>
    url.pathname.endsWith('.js') && !url.pathname.endsWith('/' + mainScriptPath),
    async route => { await earlyAppGate; await route.continue(); }
  );
  await earlyBootPage.goto(origin, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await earlyBootPage.waitForFunction(() =>
    performance.getEntriesByName('cinema-bootstrap-started').length > 0 &&
    !!document.querySelector('.boot-first-paint [data-boot-genre]')
  , null, { timeout: 5000 });
  // A direct reload into Game Night must paint its own curated posters while
  // the Svelte/runtime chunks are deliberately held back.
  const gameNightReloadPage = await earlyContext.newPage();
  await gameNightReloadPage.route(url =>
    url.pathname.endsWith('.js') && !url.pathname.endsWith('/' + mainScriptPath),
    async route => { await earlyAppGate; await route.continue(); }
  );
  await gameNightReloadPage.goto(origin + '#gn=1', { waitUntil: 'domcontentloaded', timeout: 15000 });
  await gameNightReloadPage.waitForFunction(() =>
    performance.getEntriesByName('cinema-bootstrap-started').length > 0 &&
    document.querySelector('.boot-first-paint [data-boot-recommendations]:not([hidden])')
  , null, { timeout: 5000 });
  const gameNightFirstPaint = await gameNightReloadPage.evaluate(() => ({
    title: document.querySelector('.boot-first-paint [data-boot-recommendations] h1')?.textContent?.trim(),
    totalCards: document.querySelectorAll('.boot-first-paint [data-boot-game-night-card]').length,
    visibleCards: [...document.querySelectorAll('.boot-first-paint [data-boot-game-night-card]')]
      .filter(card => !card.hidden && card.getBoundingClientRect().height > 0).length,
    archiveHidden: document.querySelector('.boot-first-paint [data-boot-archive]')?.hidden === true,
    eagerImages: [...document.querySelectorAll('.boot-first-paint [data-boot-game-night-card] img[loading="eager"]')].length,
    yearControls: document.querySelectorAll('.boot-first-paint button[data-boot-gn-year]').length,
    genreControls: document.querySelectorAll('.boot-first-paint [data-boot-gn-genre]').length,
    sortControls: document.querySelectorAll('.boot-first-paint [data-boot-gn-sort]').length,
    ratingControls: document.querySelectorAll('.boot-first-paint button[data-boot-gn-rating]').length,
    viewControls: document.querySelectorAll('.boot-first-paint [data-boot-gn-view]').length,
    watchControls: document.querySelectorAll('.boot-first-paint [data-boot-gn-watch]').length,
    hasSearch: !!document.querySelector('.boot-first-paint [data-boot-gn-query]'),
    headingVisible: !!document.querySelector('.boot-first-paint [data-boot-recommendations]:not([hidden]) h1')
  }));
  assert.ok(gameNightFirstPaint.title === 'Game Night' &&
    gameNightFirstPaint.totalCards >= 400 &&
    gameNightFirstPaint.visibleCards >= 300 &&
    gameNightFirstPaint.eagerImages >= 8 &&
    gameNightFirstPaint.archiveHidden &&
    gameNightFirstPaint.yearControls >= 30 &&
    gameNightFirstPaint.genreControls === 4 &&
    gameNightFirstPaint.sortControls === 4 &&
    gameNightFirstPaint.ratingControls === 5 &&
    gameNightFirstPaint.viewControls === 2 &&
    gameNightFirstPaint.watchControls === 3 &&
    gameNightFirstPaint.hasSearch &&
    gameNightFirstPaint.headingVisible,
    'A direct Game Night reload must show the complete catalog and all of its real filters immediately before Svelte loads: ' +
    JSON.stringify(gameNightFirstPaint));

  // Check sticky years while the full unfiltered Game Night collection gives the page a long scroll range.
  await gameNightReloadPage.evaluate(() => window.scrollTo(0, 1400));
  await gameNightReloadPage.waitForTimeout(250);
  const firstPaintStickyYears = await gameNightReloadPage.evaluate(() => {
    const row = document.querySelector('.boot-recommendations-shell .recommendations-year-row');
    const dock = document.querySelector('.boot-first-paint .sticky-dock');
    const rowRect = row?.getBoundingClientRect();
    const dockRect = dock?.getBoundingClientRect();
    const rowStyle = row ? getComputedStyle(row) : null;
    const ancestorStyles = [];
    let ancestor = row?.parentElement || null;
    while (ancestor && ancestor !== document.body) {
      const style = getComputedStyle(ancestor);
      ancestorStyles.push({ tag: ancestor.tagName, className: String(ancestor.className || '').slice(0, 70),
        overflowX: style.overflowX, overflowY: style.overflowY, position: style.position });
      ancestor = ancestor.parentElement;
    }
    return {
      scrollY: window.scrollY, scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight,
      rowTop: rowRect?.top, rowHeight: rowRect?.height, rowPosition: rowStyle?.position, rowCssTop: rowStyle?.top,
      dockTop: dockRect?.top, dockBottom: dockRect?.bottom,
      visibleYears: [...document.querySelectorAll('.boot-recommendations-shell button[data-boot-gn-year]')]
        .filter(button => !button.hidden && button.getBoundingClientRect().height > 0).length,
      ancestorStyles
    };
  });
  assert.ok(firstPaintStickyYears.scrollY >= 1000 &&
    firstPaintStickyYears.visibleYears >= 30 &&
    Math.abs(firstPaintStickyYears.rowTop - firstPaintStickyYears.dockBottom) <= 4,
    'Game Night years must stay pinned immediately below the archive dock while scrolling before Svelte hydration: ' +
    JSON.stringify(firstPaintStickyYears));
  await gameNightReloadPage.evaluate(() => window.scrollTo(0, 0));
  console.log('Game Night year navigation remains sticky during HTML-first scrolling, before Svelte hydration.');

  // Exercise all Game Night controls while the Svelte bundle is still gated.
  await gameNightReloadPage.locator('[data-boot-gn-genre="غموض"]').click();
  assert.equal(await gameNightReloadPage.locator('[data-boot-gn-genre="غموض"].active').count(), 1);
  const mysteryVisible = await gameNightReloadPage.locator('[data-boot-game-night-card]:not([hidden])').count();
  assert.ok(mysteryVisible > 0 && mysteryVisible < gameNightFirstPaint.visibleCards,
    'Genre filters must update the already-rendered Game Night cards before Svelte loads.');
  await gameNightReloadPage.locator('[data-boot-gn-genre="غموض"]').click();
  await gameNightReloadPage.locator('[data-boot-gn-sort="rating"]').click();
  await gameNightReloadPage.locator('button[data-boot-gn-rating="7"]').click();
  await gameNightReloadPage.locator('[data-boot-gn-view="shelves"]').click();
  await gameNightReloadPage.locator('button[data-boot-gn-year="2013"]').click();
  await gameNightReloadPage.locator('[data-boot-gn-year-direction]').click();
  await gameNightReloadPage.locator('[data-boot-gn-query]').fill('Date Night');
  await gameNightReloadPage.locator('[data-boot-gn-query]').fill('');
  const earlyGameNightRoute = await gameNightReloadPage.evaluate(() =>
    Object.fromEntries(new URLSearchParams(location.hash.slice(1)).entries())
  );
  assert.equal(earlyGameNightRoute.gn, '1');
  assert.equal(earlyGameNightRoute.gs, 'rating');
  assert.equal(earlyGameNightRoute.gr, '7');
  assert.equal(earlyGameNightRoute.gv, 'shelves');
  assert.equal(earlyGameNightRoute.gy, '2013');
  assert.equal(earlyGameNightRoute.gyd, 'asc');
  assert.equal(earlyGameNightRoute.gq, undefined);


  assert.equal(await earlyBootPage.locator('.boot-first-paint [data-boot-archive] .genre-chip:not([hidden])').count(), 14,
    'The first interactive screen must show the same complete first genre set before App hydrates.');
  assert.equal(await earlyBootPage.locator('.boot-first-paint .netflix-tab > b').count(), 2,
    'Both Netflix tabs must retain their red N marks in the HTML-first shell.');
  assert.equal(await earlyBootPage.locator('.boot-first-paint [data-boot-game-night-card] img[loading="eager"]').count(), 0,
    'Game Night poster images must remain lazy while another archive section is active.');
  const firstPaintWatchedCard = earlyBootPage.locator(
    `.boot-first-paint .boot-poster-card[data-boot-uid="${initialWatchedSeriesUid}"] .watched-action`
  );
  await earlyBootPage.waitForFunction(uid => {
    const card = document.querySelector(`.boot-first-paint .boot-poster-card[data-boot-uid="${uid}"] .watched-action`);
    return !!card && card.getAttribute('aria-label') === 'إلغاء المشاهدة' && card.textContent.trim() === '✓';
  }, initialWatchedSeriesUid, { timeout: 5000 });
  assert.equal(await firstPaintWatchedCard.getAttribute('aria-pressed'), 'true',
    'The first-paint poster must restore its saved watched mark before the app mounts.');
  await earlyBootPage.locator('[data-boot-mode="movie"]').click();
  const bootClearWatched = earlyBootPage.locator('.boot-first-paint [data-boot-clear-watched]');
  await earlyBootPage.waitForFunction(() => {
    const button = document.querySelector('.boot-first-paint [data-boot-clear-watched]');
    return !!button && !button.hidden && button.textContent.includes('1');
  }, null, { timeout: 5000 });
  await bootClearWatched.click();
  assert.equal((await bootClearWatched.textContent()).trim(), 'اضغط للتأكيد',
    'The first-paint watched-clear action must use the same two-step confirmation as the live app.');
  await earlyBootPage.locator('[data-boot-genre="دراما"]').click();
  await earlyBootPage.locator('[data-boot-sort="rating"]').click();
  await earlyBootPage.locator('[data-boot-rating="8"]').click();
  await earlyBootPage.locator('[data-boot-view="shelves"]').click();
  await earlyBootPage.locator('[data-boot-year="2013"]').click();
  const earlyRoute = await earlyBootPage.evaluate(() =>
    Object.fromEntries(new URLSearchParams(location.hash.slice(1)).entries())
  );
  assert.deepEqual(earlyRoute, {
    t: 'movie', y: '2013', g: 'دراما', s: 'rating', r: '8', v: 'shelves'
  }, 'The boot screen must apply and preserve section, genre, sort, rating, view, and year choices before Svelte loads.');
  assert.equal(await earlyBootPage.locator('[data-boot-genre="دراما"].active').count(), 1);
  assert.equal(await earlyBootPage.locator('[data-boot-sort="rating"].active').count(), 1);
  assert.equal(await earlyBootPage.locator('[data-boot-rating="8"].active').count(), 1);
  assert.equal(await earlyBootPage.locator('[data-boot-view="shelves"].active').count(), 1);
  if (releaseEarlyApp) releaseEarlyApp();
  await gameNightReloadPage.locator('.recommendations-shell:not([hidden]) h1').waitFor({ state: 'visible', timeout: 20000 });
  await gameNightReloadPage.waitForFunction(() => {
    const root = document.querySelector('.recommendations-shell:not([hidden])');
    return !!root &&
      root.querySelector('.recommendations-year-row .year-pill.active:not(.all-years) b')?.textContent?.trim() === '2013' &&
      root.querySelector('.sort-group button.active')?.textContent?.trim() === 'التقييم' &&
      root.querySelector('.rating-filters button.active')?.textContent?.trim() === '7+' &&
      root.querySelector('.view-group button.active')?.textContent?.trim() === 'رفوف';
  }, null, { timeout: 10000 });
  await gameNightReloadPage.locator('.recommendations-shell:not([hidden]) .recommendations-filter-panel .clear-filters').click();
  await gameNightReloadPage.waitForFunction(() =>
    document.querySelectorAll('.recommendations-shell:not([hidden]) .recommendations-grid .poster-card').length >= 300
  , null, { timeout: 10000 });
  await gameNightReloadPage.evaluate(() => window.scrollTo(0, 1400));
  await gameNightReloadPage.waitForFunction(() => {
    const row = document.querySelector('.recommendations-shell:not([hidden]) .recommendations-year-row');
    const dock = document.querySelector('#sticky-dock');
    if (!row || !dock) return false;
    const rowRect = row.getBoundingClientRect();
    const dockRect = dock.getBoundingClientRect();
    return rowRect.height > 0 && Math.abs(rowRect.top - dockRect.bottom) <= 4;
  }, null, { timeout: 5000 });
  const liveStickyYears = await gameNightReloadPage.evaluate(() => ({
    scrollY: window.scrollY,
    rowTop: document.querySelector('.recommendations-shell:not([hidden]) .recommendations-year-row')?.getBoundingClientRect().top,
    dockBottom: document.querySelector('#sticky-dock')?.getBoundingClientRect().bottom,
    allYearActive: document.querySelector('.recommendations-shell:not([hidden]) .recommendations-year-row .year-pill.all-years.active') !== null
  }));
  assert.ok(liveStickyYears.scrollY >= 1000 && liveStickyYears.allYearActive &&
    Math.abs(liveStickyYears.rowTop - liveStickyYears.dockBottom) <= 4,
    'Game Night year navigation must stay pinned below the dock after Svelte hydration: ' +
    JSON.stringify(liveStickyYears));
  await gameNightReloadPage.close();
  await earlyBootPage.locator('#archive-view .results-heading h1').waitFor({ state: 'visible', timeout: 20000 });
  await earlyBootPage.waitForFunction(() => {
    const button = document.querySelector('#archive-view .watch-filters [aria-label="حذف علامات المشاهدة للقسم الحالي"]');
    return !!button && button.textContent.includes('1');
  }, null, { timeout: 10000 });
  const liveClearWatched = earlyBootPage.locator('#archive-view .watch-filters [aria-label="حذف علامات المشاهدة للقسم الحالي"]');
  await liveClearWatched.click();
  assert.equal((await liveClearWatched.textContent()).trim(), 'اضغط للتأكيد');
  await liveClearWatched.click();
  await earlyBootPage.waitForFunction(() => {
    const button = document.querySelector('#archive-view .watch-filters [aria-label="حذف علامات المشاهدة للقسم الحالي"]');
    return !!button && button.hasAttribute('disabled') && button.textContent.includes('· 0');
  }, null, { timeout: 5000 });
  assert.deepEqual(await earlyBootPage.evaluate(() =>
    JSON.parse(localStorage.getItem('cinema-archive-watched-v1') || '[]')
  ), [initialWatchedSeriesUid],
    'Clearing Movie marks must remove the matching Netflix twin while preserving an unrelated watched Series title.');
  await earlyBootPage.waitForFunction(() =>
    document.querySelector('.mode-tabs button[aria-pressed="true"]')?.textContent?.trim() === 'الأفلام' &&
    document.querySelector('.genre-chip[aria-pressed="true"]')?.textContent?.trim() === 'دراما' &&
    document.querySelector('.sort-group button.active')?.textContent?.trim() === 'التقييم' &&
    document.querySelector('.rating-filters button[aria-pressed="true"]')?.textContent?.trim() === '8+' &&
    document.querySelector('.view-group button.active')?.textContent?.trim() === 'رفوف' &&
    document.querySelector('#sticky-dock .year-pill.active:not(.all-years) b')?.textContent?.trim() === '2013',
    null, { timeout: 10000 }
  );
  console.log('First-paint controls remained interactive before main bundle download and App hydration.');
  await earlyContext.close();

  const context = await browser.newContext({
    viewport: { width: 1440, height: 980 },
    serviceWorkers: 'block',
    acceptDownloads: true,
    reducedMotion: 'reduce'
  });
  const page = await context.newPage();
  const pageErrors = [];
  const failedRequests = [];
  const badResponses = [];
  const clsSamples = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) badResponses.push({ status: response.status(), url: response.url() });
  });
  page.on('console', message => {
    if (message.type() === 'error') console.log(`[browser console] ${message.text()}`);
  });
  page.on('requestfailed', request => {
    if (request.url().startsWith('http://')) failedRequests.push(request.url());
  });

  await page.addInitScript(() => {
    window.__cinemaMetrics = {
      cls: 0, firstResultAt: 0, longTaskMs: 0, maxLongTaskMs: 0,
      emptyStateFlash: false, layoutShifts: [], shellGap: false
    };
    const shellObserver = new MutationObserver(() => {
      const target = document.getElementById('app');
      if (!target) return;
      const boot = target.querySelector('.boot-first-paint');
      const live = target.querySelector('#archive-view');
      if (!boot && !live) window.__cinemaMetrics.shellGap = true;
      if (boot && getComputedStyle(boot).display === 'none' && !live) {
        window.__cinemaMetrics.shellGap = true;
      }
    });
    if (document.documentElement) shellObserver.observe(document.documentElement, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['class','style']
    });
    // Simulate a poster URL saved by the previous production archive.
    localStorage.setItem('cat-s1-p22:ca-archive-series-2013-peaky-blinders', JSON.stringify({
      u: 'https://images.metahub.space/legacy-cache.jpg',
      f: 'https://images.metahub.space/legacy-cache-retina.jpg',
      t: Date.now()
    }));
    try {
      const observer = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            window.__cinemaMetrics.cls += entry.value;
            const rail = document.querySelector('.year-rail');
            const dock = document.querySelector('.sticky-dock');
            const archive = document.querySelector('#archive-view');
            const results = document.querySelector('.results-section');
            window.__cinemaMetrics.layoutShifts.push({
              value: entry.value,
              startTime: entry.startTime,
              viewport: {
                scrollX: window.scrollX,
                scrollY: window.scrollY,
                railScrollLeft: rail?.scrollLeft ?? null,
                railWidth: rail?.clientWidth ?? null,
                railScrollWidth: rail?.scrollWidth ?? null,
                railRect: rail ? {
                  x: rail.getBoundingClientRect().x,
                  y: rail.getBoundingClientRect().y,
                  width: rail.getBoundingClientRect().width
                } : null,
                dockHeight: dock?.getBoundingClientRect().height ?? null,
                archiveTop: archive?.getBoundingClientRect().top ?? null,
                archiveHeight: archive?.getBoundingClientRect().height ?? null,
                resultsTop: results?.getBoundingClientRect().top ?? null,
                activeYear: document.querySelector('#sticky-dock .year-pill.active b')?.textContent?.trim() || ''
              },
              sources: (entry.sources || []).map(source => ({
                tag: source.node?.tagName || '',
                id: source.node?.id || '',
                className: typeof source.node?.className === 'string' ? source.node.className : '',
                text: (source.node?.textContent || '').trim().slice(0, 60),
                previousRect: source.previousRect,
                currentRect: source.currentRect
              }))
            });
          }
        }
      });
      observer.observe({ type: 'layout-shift', buffered: true });
      const longTaskObserver = new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          window.__cinemaMetrics.longTaskMs += entry.duration;
          window.__cinemaMetrics.maxLongTaskMs = Math.max(
            window.__cinemaMetrics.maxLongTaskMs, entry.duration
          );
        }
      });
      longTaskObserver.observe({ type: 'longtask', buffered: true });
    } catch {}
    // Catch the false "no matching results" state that used to flash between
    // catalog loading and the first completed worker filter.
    const startupStateObserver = new MutationObserver(() => {
      const emptyTitle = document.querySelector('#archive-view .empty-state b')?.textContent?.trim();
      if (emptyTitle === 'لا توجد نتائج مطابقة' && !document.querySelector('.archive-current-results:not([hidden]) .poster-card')) {
        window.__cinemaMetrics.emptyStateFlash = true;
      }
    });
    startupStateObserver.observe(document, {
      subtree: true, childList: true, characterData: true
    });
  });

  // Keep the catalog endpoint gated as a regression guard. The production app
  // must render every section from the inline snapshot without requesting it.
  let catalogRequestHits = 0;
  let catalogRequestReleased = false;
  let releaseCatalogRequest = () => {};
  const catalogRequestGate = new Promise(resolveGate => { releaseCatalogRequest = resolveGate; });

  // Make one poster missing from the embedded snapshot in this test only.
  // The old localStorage entry must be adopted without a catalog.json request.
  const pagePath = new URL(origin).pathname;
  await page.route(url => new URL(url).pathname === pagePath, async route => {
    const response = await route.fetch();
    let html = await response.text();
    const marker = '<script id="cinema-boot-data" type="application/json">';
    const start = html.indexOf(marker);
    const end = html.indexOf('</script>', start);
    assert.ok(start >= 0 && end > start, 'The embedded startup archive must exist in the browser fixture.');
    const payload = JSON.parse(html.slice(start + marker.length, end));
    const legacyRecord = payload.records.find(record =>
      record.uid === 'ca-archive-series-2013-peaky-blinders'
    );
    assert.ok(legacyRecord, 'The legacy poster compatibility fixture must exist in the embedded catalog.');
    legacyRecord.poster = null;
    const encoded = JSON.stringify(payload)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\\u2028/g, '\\u2028')
      .replace(/\\u2029/g, '\\u2029');
    html = html.slice(0, start + marker.length) + encoded + html.slice(end);
    await route.fulfill({ response, body: html });
  });

  await page.route(url => new URL(url).pathname.endsWith('/data/catalog.json'), async route => {
    catalogRequestHits++;
    await catalogRequestGate;
    catalogRequestReleased = true;
    await route.continue();
  });

  // The archive must remain fully testable even when all third-party services are unavailable.
  await page.route(/^https?:\/\/(?!127\.0\.0\.1(?::|\/))/, route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === 'fetch' && url.pathname === '/image' &&
        url.hostname.endsWith('.workers.dev')) {
      return route.fulfill({
        status: 200,
        contentType: 'image/webp',
        headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' },
        body: webpImageFixture
      });
    }
    if (request.resourceType() === 'image') {
      // Force the legacy poster's Worker URL to fail once so the component must
      // disable its proxy-based srcset and fall back to the original CDN URL.
      if (url.hostname.endsWith('.workers.dev') && url.pathname === '/image' &&
          (url.searchParams.get('url') || '').includes('legacy-cache.jpg')) {
        return route.fulfill({ status: 503, contentType: 'text/plain', body: 'simulated proxy failure' });
      }
      return route.fulfill({
        status: 200,
        contentType: 'image/webp',
        body: webpImageFixture
      });
    }
    return route.abort();
  });
  await page.route(url => {
    const target = new URL(url);
    return target.hostname.endsWith('.workers.dev') && target.pathname === '/' &&
      target.searchParams.has('url');
  }, route => {
    const requestUrl = new URL(route.request().url());
    const target = new URL(requestUrl.searchParams.get('url'));
    if (target.pathname.includes('/catalog/movie/')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ metas: [{
          id: 'tt1234567',
          type: 'movie',
          name: 'CINEMA ADD TEST',
          releaseInfo: '2024',
          poster: 'https://image.tmdb.org/t/p/w500/cinema-add-test.jpg',
          genres: ['Drama']
        }] })
      });
    }
    if (target.pathname.includes('/catalog/series/')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ metas: [] })
      });
    }
    if (target.hostname === 'api.agregarr.org' && target.pathname === '/api/ratings') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify([{
          imdbId: 'tt1234567',
          rating: 8.4,
          votes: 34567
        }])
      });
    }
    return route.abort();
  });
  let tmdbResolveRequestHits = 0;
  await page.route(url => {
    const target = new URL(url);
    return target.hostname.endsWith('.workers.dev') &&
      ['/tmdb/year', '/tmdb/resolve'].includes(target.pathname);
  }, route => {
    const target = new URL(route.request().url());
    if (target.pathname === '/tmdb/year') {
      const pageNumber = Number(target.searchParams.get('page') || 1);
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' },
        body: JSON.stringify({
          source: 'IMDb',
          discovery_source: 'TMDB',
          year: 2014,
          page: pageNumber,
          min_vote_count: 1000,
          total_pages: 2,
          total_results: 3,
          results: pageNumber === 1 ? [
            { tmdb_id: 901, imdb_id: 'tt9876543', kind: 'series', title: 'IMDb TOP SERIES', year: 2014,
              poster_path: '/tmdb-top-series.jpg', rating: 8.9, votes: 1234567, rating_source: 'IMDb' },
            { tmdb_id: 902, imdb_id: 'tt7654321', kind: 'movie', title: 'IMDb TOP FILM', year: 2014,
              poster_path: '/tmdb-top-film.jpg', rating: 8.5, votes: 2345678, rating_source: 'IMDb' }
          ] : [
            { tmdb_id: 903, imdb_id: 'tt3344556', kind: 'movie', title: 'IMDb NEXT FILM', year: 2014,
              poster_path: '/tmdb-next-film.jpg', rating: 8.1, votes: 210000, rating_source: 'IMDb' }
          ]
        })
      });
    }
    if (target.pathname === '/tmdb/resolve') {
      tmdbResolveRequestHits++;
      assert.equal(target.searchParams.get('kind'), 'series');
      assert.equal(target.searchParams.get('id'), '901');
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ imdb_id: 'tt9876543', tmdb_id: 901, kind: 'series' })
      });
    }
    return route.abort();
  });
  let removedImdbIndexRequestHits = 0;
  page.on('request', request => {
    try {
      if (new URL(request.url()).pathname.endsWith('/data/year-search-index.json')) {
        removedImdbIndexRequestHits++;
      }
    } catch {}
  });
  await page.goto(origin + '?debug=1&testExport=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
  try {
    await page.locator('#archive-view .results-heading h1').waitFor({ state: 'visible', timeout: 20000 });
  } catch (error) {
    const initialFailure = await page.evaluate(() => ({
      title: document.title,
      text: document.body.innerText.slice(0, 1600),
      scripts: [...document.scripts].map(script => script.src || 'inline'),
      links: [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.href)
    }));
    console.log('Initial page failure diagnostics: ' + JSON.stringify({ ...initialFailure, badResponses }));
    throw error;
  }
  await page.locator('.archive-current-results:not([hidden]) .poster-card').first().waitFor({ state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card img')].filter(image => {
    const rect = image.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < innerHeight && image.complete && image.naturalWidth > 0;
  }).length >= 8, null, { timeout: 1000 });
  const catalogIndependentStartup = await page.evaluate(() => ({
    cards: document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card').length,
    count: document.querySelector('#archive-view .result-count b')?.textContent?.trim(),
    loadedVisibleImages: [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card img')].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight && image.complete && image.naturalWidth > 0;
    }).length,
    mountedSections: document.querySelectorAll('.archive-current-results[data-archive-mode]').length
  }));
  assert.ok(catalogRequestHits === 0 && !catalogRequestReleased &&
    catalogIndependentStartup.cards === bootSeries.total &&
    catalogIndependentStartup.mountedSections === 1 &&
    Number(catalogIndependentStartup.count) === bootSeries.total &&
    catalogIndependentStartup.loadedVisibleImages >= 8,
    'The first section and full default result count must render from the embedded snapshot without mounting hidden grids or requesting catalog.json: ' +
    JSON.stringify({ ...catalogIndependentStartup, expectedCount: bootSeries.total, expectedSections: 1, catalogRequestHits, catalogRequestReleased }));
  const startupTiming = await page.evaluate(() => ({
    bootstrapStarted: performance.getEntriesByName('cinema-bootstrap-started')[0]?.startTime ?? null,
    appMounted: performance.getEntriesByName('cinema-app-mounted')[0]?.startTime ?? null
  }));
  assert.ok(startupTiming.bootstrapStarted !== null && startupTiming.appMounted !== null &&
    startupTiming.appMounted >= startupTiming.bootstrapStarted,
    'The interactive app must mount after the CSP-approved bootstrap starts without an artificial poster wait: ' +
    JSON.stringify(startupTiming));
  console.log('Single-section startup with all archive data available passed: ' +
    JSON.stringify({ ...catalogIndependentStartup, catalogDownloadRequested: catalogRequestHits > 0 }));
  releaseCatalogRequest();

  // The search worker may be served from an in-memory/blob URL, so validate
  // actual worker readiness rather than expecting a network request for its asset.
  await page.waitForFunction(() =>
    performance.getEntriesByName('cinema-search-worker-ready').length > 0,
    null, { timeout: 20000 });
  const workerReadyTiming = await page.evaluate(() =>
    performance.getEntriesByName('cinema-search-worker-ready')[0]?.startTime ?? null);
  assert.ok(workerReadyTiming !== null,
    'The search worker must initialize successfully while the preloaded archive remains visible.');

  await page.waitForFunction(() => document.querySelectorAll('#sticky-dock .year-pill:not(.all-years)').length >= 8, null,
    { timeout: 20000 });
  await page.locator('.archive-current-results:not([hidden]) .poster-card').first().waitFor({ state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card').length > 48, null, { timeout: 20000 });
  assert.ok(workerReadyTiming >= 0,
    'The archive must remain mounted through worker initialization.');
  await page.waitForFunction(() => [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card img')].filter(image => {
    const rect = image.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < innerHeight && image.complete && image.naturalWidth > 0;
  }).length >= 8, null, { timeout: 1300 });
  const primedStartup = await page.evaluate(() => ({
    cards: document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card').length,
    visibleImages: [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card img')].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight;
    }).length,
    loadedVisibleImages: [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card img')].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight && image.complete && image.naturalWidth > 0;
    }).length,
    count: document.querySelector('#archive-view .result-count b')?.textContent?.trim()
  }));
  assert.ok(primedStartup.cards > 0 && Number(primedStartup.count) > 0 &&
    primedStartup.loadedVisibleImages >= 8,
    'The first visible poster images and result count must render before the search worker is ready: ' +
    JSON.stringify(primedStartup));
  console.log('Preloaded archive remained visible through worker initialization: ' +
    JSON.stringify({ ...primedStartup, workerReadyAtMs: workerReadyTiming }));
  const startupDiagnostics = await page.evaluate(() => ({
    cards: document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card').length,
    body: document.body.innerText.slice(0, 1800),
    heading: document.querySelector('#archive-view .results-heading h1')?.textContent?.trim(),
    yearPills: document.querySelectorAll('#sticky-dock .year-pill:not(.all-years)').length,
    busy: document.querySelector('#archive-view')?.getAttribute('aria-busy'),
    emptyStateFlash: window.__cinemaMetrics.emptyStateFlash,
    shellGap: window.__cinemaMetrics.shellGap,
    bootRemoved: !document.querySelector('.boot-first-paint'),
    liveShellMounted: !!document.querySelector('#app #archive-view')
  }));
  console.log('Startup diagnostics: ' + JSON.stringify(startupDiagnostics));
  assert.equal(startupDiagnostics.emptyStateFlash, false,
    'The initial catalog/worker handoff must never flash a false "no matching results" message.');
  assert.equal(startupDiagnostics.shellGap, false,
    'The visible static archive shell must never be removed before the live shell is mounted.');
  assert.equal(startupDiagnostics.bootRemoved, true);
  assert.equal(startupDiagnostics.liveShellMounted, true);
  await page.locator('.archive-current-results:not([hidden]) .poster-card').first().waitFor({ state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => document.querySelectorAll('#sticky-dock .year-pill:not(.all-years)').length >= 8);
  const preWorkerYearOrder = await page.locator('#sticky-dock .year-pill:not(.all-years)').evaluateAll(buttons =>
    buttons.map(button => button.querySelector('b')?.textContent?.trim() || '')
  );
  const initial = await page.evaluate(() => ({
    cards: document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card').length,
    fullPosterComponents: document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card[data-poster-renderer="full"]').length,
    litePosterCards: document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card[data-poster-renderer="lite"]').length,
    eagerPosters: document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card img[loading="eager"]').length,
    highPriorityPosters: document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card img[fetchpriority="high"]').length,
    optimizedWebpPosters: document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card picture source[type="image/webp"][srcset*="format=webp"]').length,
    eagerOptimizedWebpPosters: document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card img[loading="eager"]').length,
    title: document.querySelector('#archive-view .results-heading h1')?.textContent?.trim(),
    records: document.querySelector('#archive-view .result-count b')?.textContent?.trim()
  }));
  const yearRailAnchor = await page.locator('.year-rail').evaluate(element => getComputedStyle(element).overflowAnchor);
  assert.equal(yearRailAnchor, 'none',
    'Year count refreshes must not auto-adjust the horizontal scroll position of the RTL year rail.');
  assert.equal(initial.cards, Number(initial.records),
    'Every result card must be mounted immediately so the scrollbar represents the complete archive.');
  assert.ok(initial.eagerPosters >= 14 && initial.highPriorityPosters >= 8,
    'All fourteen desktop first-screen posters must be eager, with the first eight prioritized.');
  assert.ok(initial.eagerPosters <= 96,
    'First-load poster preparation must stay bounded instead of eagerly fetching every year at once: ' +
    initial.eagerPosters);
  assert.ok(initial.optimizedWebpPosters >= 14 && initial.eagerOptimizedWebpPosters >= 14,
    'Every first-screen poster must advertise an explicitly WebP-transformed Worker source while retaining a direct CDN fallback.');
  assert.ok(initial.cards <= Number(initial.records),
    'The result grid must not create cards outside the complete filtered result set.');
  assert.ok(initial.fullPosterComponents >= 14 && initial.fullPosterComponents <= 96 &&
    initial.litePosterCards > 0,
    'The initial view must keep the complete archive available while hydrating only a bounded set of full Svelte poster components: ' +
    JSON.stringify({ full: initial.fullPosterComponents, lite: initial.litePosterCards, total: initial.cards }));

  // A poster still outside the viewport must be promoted to eager loading
  // while it is in the scroll-ahead buffer, then decode before it is reached.
  const scrollAheadTarget = await page.evaluate(() => {
    const candidates = [...document.querySelectorAll(
      '.archive-current-results:not([hidden]) .results-grid .poster-card img[loading="lazy"]'
    )].map(image => ({ image, rect: image.getBoundingClientRect() }))
      .filter(item => item.rect.top > innerHeight + 1800 && item.image.getAttribute('src'))
      .sort((a, b) => a.rect.top - b.rect.top);
    const candidate = candidates[0];
    if (!candidate) return null;
    const documentTop = candidate.rect.top + scrollY;
    window.scrollTo({
      top: Math.max(0, documentTop - innerHeight - 500),
      behavior: 'instant'
    });
    return {
      title: candidate.image.alt,
      recordId: candidate.image.closest('.poster-card')?.getAttribute('data-record-id') || '',
      initialTop: candidate.rect.top
    };
  });
  assert.ok(scrollAheadTarget?.recordId,
    'The first archive load must expose a lazy poster outside the initial scroll-ahead window.');
  // The target starts as a lightweight card. Once it enters the hydration
  // buffer it becomes a full PosterCard, whose independent warmup observer
  // should promote the image before the card reaches the viewport.
  await page.waitForFunction(recordId => {
    const card = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card')]
      .find(item => item.getAttribute('data-record-id') === recordId);
    return card?.dataset.posterRenderer === 'full';
  }, scrollAheadTarget.recordId, { timeout: 8000 });
  await page.waitForFunction(recordId => {
    const card = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card[data-poster-renderer="full"]')]
      .find(item => item.getAttribute('data-record-id') === recordId);
    const image = card?.querySelector('img');
    // An image can finish from the background poster warmer before this
    // component is promoted. A decoded image is already ahead of the viewport
    // and no longer needs a loading="eager" attribute transition.
    return !!image && (image.loading === 'eager' || (image.complete && image.naturalWidth > 0));
  }, scrollAheadTarget.recordId, { timeout: 5000 });
  const scrollAheadPromoted = await page.evaluate(recordId => {
    const card = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card[data-poster-renderer="full"]')]
      .find(item => item.getAttribute('data-record-id') === recordId);
    const image = card?.querySelector('img') || null;
    const rect = image?.getBoundingClientRect();
    return {
      loading: image?.loading || '',
      top: rect?.top ?? -1,
      viewportBottom: innerHeight,
      decoded: !!image?.complete && image.naturalWidth > 0,
      ready: image?.closest('.poster-card')?.getAttribute('data-poster-ready') === 'true'
    };
  }, scrollAheadTarget.recordId);
  assert.ok(scrollAheadPromoted.loading === 'eager' || scrollAheadPromoted.decoded,
    'A near-future poster must be promoted or already decoded before it enters the viewport.');
  assert.ok(scrollAheadPromoted.top > scrollAheadPromoted.viewportBottom,
    'Scroll-ahead preparation must start before the poster becomes visible.');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  console.log('Scroll-ahead poster preparation passed: ' + JSON.stringify({
    ...scrollAheadTarget, ...scrollAheadPromoted
  }));

  // Wait for the authoritative initial filter pass before auditing the idle warm queue.
  await page.waitForFunction(() =>
    document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true',
    null, { timeout: 10000 }
  );
  const postWorkerYearOrder = await page.locator('#sticky-dock .year-pill:not(.all-years)').evaluateAll(buttons =>
    buttons.map(button => button.querySelector('b')?.textContent?.trim() || '')
  );
  assert.deepEqual(postWorkerYearOrder, preWorkerYearOrder,
    'The year rail must keep the same ordered year items while worker counts refresh.');
  const nearestVisibleYear = await page.locator('.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group]:not([hidden])').first()
    .getAttribute('data-record-year');
  const expectedSynopsisYearFiles = Object.keys(publishedSynopsisIndex.files || {}).length;
  let warmedSynopsisMetrics = { cachedYearFiles: 0, cachedMiB: 0, nearestYearCached: false };
  for (let attempt = 0; attempt < 120; attempt++) {
    warmedSynopsisMetrics = await page.evaluate(async year => {
      const cache = await caches.open('cinema-archive-synopsis-v1');
      const keys = await cache.keys();
      const yearKeys = keys.filter(key => {
        const path = new URL(key.url).pathname;
        const file = path.slice(path.lastIndexOf('/') + 1);
        return path.includes('/data/synopsis/') && file.length === 9 && file.endsWith('.json');
      });
      const bytes = await Promise.all(yearKeys.map(async key => {
        const response = await cache.match(key);
        return response ? (await response.arrayBuffer()).byteLength : 0;
      }));
      return {
        cachedYearFiles: yearKeys.length,
        cachedMiB: Number((bytes.reduce((sum, value) => sum + value, 0) / 1048576).toFixed(2)),
        nearestYearCached: yearKeys.some(key => new URL(key.url).pathname.endsWith('/synopsis/' + year + '.json'))
      };
    }, nearestVisibleYear);
    if (warmedSynopsisMetrics.cachedYearFiles >= expectedSynopsisYearFiles && warmedSynopsisMetrics.nearestYearCached) break;
    await page.waitForTimeout(250);
  }
  assert.ok(warmedSynopsisMetrics.nearestYearCached,
    'The synopsis shard for the first visible work should enter the cache before distant background work.');
  assert.equal(warmedSynopsisMetrics.cachedYearFiles, expectedSynopsisYearFiles,
    'The progressive synopsis warmer should eventually cache every published year shard.');
  console.log('Progressive full-archive synopsis warmup passed: ' + JSON.stringify(warmedSynopsisMetrics));

  // A story opened after the warmup should render its plot, technical facts and
  // awards from memory/cache without making another synopsis network request.
  const warmedStoryCard = page.locator('.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group]:not([hidden])').first();
  const warmedStoryTitle = (await warmedStoryCard.locator('h2').innerText()).trim();
  const warmedStoryStartedAt = Date.now();
  await warmedStoryCard.locator('.story-action').click();
  const warmedDialog = page.locator('dialog.synopsis-dialog[open]');
  await warmedDialog.waitFor({ state: 'visible', timeout: 7000 });
  await warmedDialog.locator('.synopsis-story .story-text').waitFor({ state: 'visible', timeout: 5000 });
  await warmedDialog.locator('.synopsis-quick-info .detail-fact-cell').first()
    .waitFor({ state: 'visible', timeout: 5000 });
  await warmedDialog.locator('.synopsis-awards .awards-metric').first()
    .waitFor({ state: 'visible', timeout: 5000 });
  const warmedStoryMetrics = await warmedDialog.evaluate(dialog => ({
    title: dialog.querySelector('.synopsis-panel h2')?.textContent?.trim() || '',
    storyLength: dialog.querySelector('.synopsis-story .story-text')?.textContent?.trim().length || 0,
    detailCount: dialog.querySelectorAll('.synopsis-quick-info .detail-fact-cell').length,
    awardMetricCount: dialog.querySelectorAll('.synopsis-awards .awards-metric').length
  }));
  const warmedStoryElapsedMs = Date.now() - warmedStoryStartedAt;
  assert.equal(warmedStoryMetrics.title, warmedStoryTitle,
    'The cached story dialog must remain bound to the selected work.');
  assert.ok(warmedStoryMetrics.storyLength >= 80 && warmedStoryMetrics.detailCount >= 3 &&
    warmedStoryMetrics.awardMetricCount === 3 && warmedStoryElapsedMs < 1000,
    'A warmed story must display its plot, core facts and award metrics promptly: ' +
    JSON.stringify({ ...warmedStoryMetrics, elapsedMs: warmedStoryElapsedMs }));
  const storyProvenance = warmedDialog.locator('.story-provenance');
  await storyProvenance.waitFor({ state: 'visible', timeout: 5000 });
  const provenanceText = (await storyProvenance.innerText()).trim();
  assert.match(provenanceText, /مصدر القصة/);
  assert.match(provenanceText, /طريقة|ترجمة|صياغة|ويكيبيديا/);
  const sharedWorkUid = await warmedStoryCard.getAttribute('data-record-id');
  assert.ok(sharedWorkUid, 'The selected work must expose its stable catalog UID.');
  await warmedDialog.getByRole('button', { name: 'نسخ رابط صفحة العمل' }).click();
  await page.waitForFunction(uid => new URL(location.href).searchParams.get('work') === uid, sharedWorkUid);
  await warmedDialog.locator('.modal-close').click();
  await page.locator('dialog.synopsis-dialog[open]').waitFor({ state: 'detached', timeout: 5000 });
  await page.waitForFunction(() => !new URL(location.href).searchParams.has('work'));
  const directWorkUrl = new URL(page.url());
  directWorkUrl.searchParams.set('work', sharedWorkUid);
  const directWorkPage = await page.context().newPage();
  await directWorkPage.goto(directWorkUrl.href, { waitUntil: 'domcontentloaded' });
  const directWorkDialog = directWorkPage.locator('dialog.synopsis-dialog[open]');
  await directWorkDialog.waitFor({ state: 'visible', timeout: 15000 });
  assert.equal(
    (await directWorkDialog.locator('.synopsis-panel h2').innerText()).trim(),
    warmedStoryTitle,
    'A standalone work URL must reopen the correct title after a fresh page load.'
  );
  await directWorkPage.close();
  console.log('Warmed story, provenance, copy link and direct work URLs passed: ' +
    JSON.stringify({ ...warmedStoryMetrics, elapsedMs: warmedStoryElapsedMs, provenance: provenanceText }));

  // A director, cast member, cinematographer, or screenwriter in a work's
  // detail card must launch a global search for every distinct credited work.
  // Find source records through the real global search first: the grid intentionally
  // mounts only a bounded batch until the visitor scrolls or narrows the results.
  const revealWorkBySearch = async record => {
    const searchInput = page.locator('.global-search input');
    await searchInput.fill(record.title);
    await page.waitForFunction(uid => {
      const active = document.querySelector('.archive-current-results:not([hidden])');
      const card = active?.querySelector('.poster-card[data-record-id="' + uid + '"]');
      return !!card && !card.hidden && !card.closest('[hidden]');
    }, record.uid, { timeout: 10000 });
    return page.locator(
      '.archive-current-results:not([hidden]) .poster-card[data-record-id="' + record.uid + '"]'
    );
  };
  const personSourceCard = await revealWorkBySearch(personSearchFixture.sourceRecord);
  await personSourceCard.locator('.story-action').click();
  const personSourceDialog = page.locator('dialog.synopsis-dialog[open]');
  await personSourceDialog.waitFor({ state: 'visible', timeout: 7000 });
  const personCreditButton = personSourceDialog.getByRole('button', {
    name: 'عرض جميع أعمال ' + personSearchFixture.name,
    exact: true
  }).first();
  await personCreditButton.waitFor({ state: 'visible', timeout: 7000 });
  await personCreditButton.click();
  await page.waitForFunction(fixture => {
    const input = document.querySelector('.global-search input');
    const heading = document.querySelector('#archive-view .results-heading h1')?.textContent?.trim();
    const grid = document.querySelector('.results-grid');
    return input?.value === fixture.name &&
      heading === 'نتائج البحث في كل المكتبة' &&
      !document.querySelector('dialog.synopsis-dialog[open]') &&
      !new URL(location.href).searchParams.has('work') &&
      Number(grid?.getAttribute('data-result-count')) === fixture.expectedIds.length;
  }, personSearchFixture, { timeout: 10000 });
  const actualPersonWorkIds = await page.locator('.archive-current-results:not([hidden]) .results-grid .poster-card:not([hidden])')
    .evaluateAll(cards => cards.map(card => card.getAttribute('data-record-id')).filter(Boolean));
  assert.deepEqual(
    [...actualPersonWorkIds].sort(),
    [...personSearchFixture.expectedIds].sort(),
    'Clicking a cast/director name must search across all sections and return every distinct matching work.'
  );
  console.log('Clickable director/cast global search passed: ' + JSON.stringify({
    person: personSearchFixture.name,
    works: actualPersonWorkIds.length,
    sourceWork: personSearchFixture.sourceRecord.title
  }));
  // Restore the full initial series grid before opening another source card.
  await page.locator('.global-search input').fill('');
  await page.waitForFunction(initialCount => {
    const heading = document.querySelector('#archive-view .results-heading h1')?.textContent?.trim();
    const count = Number(document.querySelector('.results-grid')?.getAttribute('data-result-count'));
    return !document.querySelector('.global-search input')?.value &&
      heading === 'أرشيف المسلسلات' && count === initialCount;
  }, Number(initial.records), { timeout: 10000 });

  for (const [role, fixture] of [
    ['مدير التصوير', cinematographerSearchFixture],
    ['كاتب السيناريو', screenwriterSearchFixture]
  ]) {
    const sourceCard = await revealWorkBySearch(fixture.sourceRecord);
    await sourceCard.locator('.story-action').click();
    const sourceDialog = page.locator('dialog.synopsis-dialog[open]');
    await sourceDialog.waitFor({ state: 'visible', timeout: 7000 });
    const creditButton = sourceDialog.getByRole('button', {
      name: 'عرض جميع أعمال ' + fixture.name,
      exact: true
    }).first();
    await creditButton.waitFor({ state: 'visible', timeout: 7000 });
    await creditButton.click();
    await page.waitForFunction(expected => {
      const input = document.querySelector('.global-search input');
      const heading = document.querySelector('#archive-view .results-heading h1')?.textContent?.trim();
      const grid = document.querySelector('.results-grid');
      return input?.value === expected.name &&
        heading === 'نتائج البحث في كل المكتبة' &&
        !document.querySelector('dialog.synopsis-dialog[open]') &&
        Number(grid?.getAttribute('data-result-count')) === expected.expectedIds.length;
    }, fixture, { timeout: 10000 });
    const actualIds = await page.locator('.archive-current-results:not([hidden]) .results-grid .poster-card:not([hidden])')
      .evaluateAll(cards => cards.map(card => card.getAttribute('data-record-id')).filter(Boolean));
    assert.deepEqual([...actualIds].sort(), [...fixture.expectedIds].sort(),
      `Clicking a ${role} credit must return every distinct matching work.`);
    console.log(`Clickable ${role} global search passed: ` + JSON.stringify({
      person: fixture.name,
      works: actualIds.length,
      sourceWork: fixture.sourceRecord.title
    }));
    await page.locator('.global-search input').fill('');
    await page.waitForFunction(initialCount => {
      const heading = document.querySelector('#archive-view .results-heading h1')?.textContent?.trim();
      const count = Number(document.querySelector('.results-grid')?.getAttribute('data-result-count'));
      return !document.querySelector('.global-search input')?.value &&
        heading === 'أرشيف المسلسلات' && count === initialCount;
    }, Number(initial.records), { timeout: 10000 });
  }
  await page.locator('.global-search input').fill('');
  await page.waitForFunction(initialCount => {
    const heading = document.querySelector('#archive-view .results-heading h1')?.textContent?.trim();
    const count = Number(document.querySelector('.results-grid')?.getAttribute('data-result-count'));
    return !document.querySelector('.global-search input')?.value &&
      heading === 'أرشيف المسلسلات' && count === initialCount;
  }, Number(initial.records), { timeout: 10000 });

  // Switching years must hide cards rather than unmount their already-loaded
  // image elements. Retain one decoded poster node, visit another year, then
  // return and assert it is the exact same DOM/image object.
  const retainedPosterSample = await page.evaluate(() => {
    const image = [...document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card:not([hidden]) img')]
      .find(candidate => candidate.complete && candidate.naturalWidth > 0);
    const card = image?.closest('.poster-card');
    if (!image || !card) throw new Error('No already-loaded poster is available for the year-retention test.');
    window.__stableYearPosterCard = card;
    window.__stableYearPosterImage = image;
    return { year: card.getAttribute('data-record-year'), id: card.getAttribute('data-record-id') };
  });
  const yearPills = page.locator('#sticky-dock .year-pill:not(.all-years)');
  const targetRowInfo = await page.evaluate(currentYear => {
    const grid = document.querySelector('.archive-current-results:not([hidden]) .results-grid');
    if (!grid) return null;
    const columns = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(/\s+/).filter(Boolean).length);
    const cardsByYear = new Map();
    for (const card of grid.querySelectorAll('.poster-card[data-year-group]')) {
      const year = card.getAttribute('data-year-group') || '';
      if (!cardsByYear.has(year)) cardsByYear.set(year, []);
      cardsByYear.get(year).push(card);
    }
    const candidates = [...cardsByYear.entries()].map(([year, cards]) => {
      const firstRow = cards.slice(0, columns);
      const secondRow = cards.slice(columns, columns * 2);
      return {
        year,
        firstRowIds: firstRow.map(card => card.getAttribute('data-record-id')).filter(Boolean),
        secondRowIds: secondRow.map(card => card.getAttribute('data-record-id')).filter(Boolean)
      };
    }).filter(item => item.year && item.year !== currentYear &&
      item.firstRowIds.length && item.secondRowIds.length);
    return candidates.sort((a, b) =>
      (b.firstRowIds.length + b.secondRowIds.length) -
      (a.firstRowIds.length + a.secondRowIds.length)
    )[0] || null;
  }, retainedPosterSample.year);
  assert.ok(targetRowInfo?.year, 'The archive must provide another year with at least two poster rows.');
  const targetYear = targetRowInfo.year;
  const otherYearIndex = await yearPills.evaluateAll((buttons, selectedYear) =>
    buttons.findIndex(button => button.querySelector('b')?.textContent?.trim() === selectedYear),
    targetYear
  );
  assert.ok(otherYearIndex >= 0, 'The archive must provide a selectable year for the first-visit stability test.');
  const otherYear = await yearPills.nth(otherYearIndex).locator('b').textContent();

  // Deterministically hold the readiness markers of the first two poster rows.
  // A ready marker is only published after image decoding; releasing the first row
  // while the second remains held verifies that year navigation needs only row one.
  await page.evaluate(({ year, firstRowIds, secondRowIds }) => {
    const section = document.querySelector('.archive-current-results:not([hidden])');
    const gate = {
      year: String(year), firstRowIds, secondRowIds,
      armed: false, releaseFirstRow: false, holdObserver: null
    };
    const heldIds = () => [
      ...(!gate.releaseFirstRow ? firstRowIds : []),
      ...secondRowIds
    ];
    const enforceGate = () => {
      if (!gate.armed || !section) return;
      for (const id of heldIds()) {
        const card = [...section.querySelectorAll('.poster-card')]
          .find(item => item.getAttribute('data-record-id') === id);
        if (card && card.dataset.posterReady !== 'false') card.dataset.posterReady = 'false';
      }
    };
    gate.holdObserver = new MutationObserver(enforceGate);
    if (section) gate.holdObserver.observe(section, {
      subtree: true, attributes: true, attributeFilter: ['data-poster-ready']
    });
    window.__cinemaYearDecodeGate = gate;
    const button = [...document.querySelectorAll('#sticky-dock .year-pill:not(.all-years)')]
      .find(item => item.querySelector('b')?.textContent?.trim() === String(year));
    if (!button) throw new Error('Target year button is missing from the year rail.');
    button.addEventListener('click', () => {
      gate.armed = true;
      enforceGate();
    }, { capture: true, once: true });
  }, targetRowInfo);
  const previousHeading = await page.locator('#archive-view .results-heading h1').innerText();
  const previousSelectedYear = await page.locator('#sticky-dock .year-pill.active b').innerText();
  const selectionStartedAt = Date.now();
  await yearPills.nth(otherYearIndex).click();
  await page.waitForFunction(({ previousHeading, previousSelectedYear, firstRowIds, secondRowIds }) => {
    const heading = document.querySelector('#archive-view .results-heading h1')?.textContent?.trim() || '';
    const selected = document.querySelector('#sticky-dock .year-pill.active b')?.textContent?.trim();
    const gate = window.__cinemaYearDecodeGate;
    const cards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card')];
    const isHeld = id => cards.find(card => card.getAttribute('data-record-id') === id)
      ?.getAttribute('data-poster-ready') === 'false';
    return gate?.armed && heading === previousHeading && selected === previousSelectedYear &&
      firstRowIds.every(isHeld) && secondRowIds.every(isHeld);
  }, {
    previousHeading, previousSelectedYear,
    firstRowIds: targetRowInfo.firstRowIds,
    secondRowIds: targetRowInfo.secondRowIds
  }, { timeout: 10000 });
  const stagedYearState = await page.evaluate(({ year, previousHeading, previousSelectedYear, elapsedMs }) => {
    const gate = window.__cinemaYearDecodeGate;
    const cards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card')];
    const isHeld = id => cards.find(card => card.getAttribute('data-record-id') === id)
      ?.getAttribute('data-poster-ready') === 'false';
    return {
      heading: document.querySelector('#archive-view .results-heading h1')?.textContent?.trim(),
      previousHeading,
      selectedYearPreserved: document.querySelector('#sticky-dock .year-pill.active b')?.textContent?.trim() === previousSelectedYear,
      targetYearSelected: document.querySelector('#sticky-dock .year-pill.active b')?.textContent?.trim() === year,
      firstRowHeld: gate.firstRowIds.every(isHeld),
      secondRowHeld: gate.secondRowIds.every(isHeld),
      elapsedMs
    };
  }, {
    year: targetYear,
    previousHeading,
    previousSelectedYear,
    elapsedMs: Date.now() - selectionStartedAt
  });
  assert.ok(stagedYearState.selectedYearPreserved && !stagedYearState.targetYearSelected &&
    stagedYearState.firstRowHeld && stagedYearState.secondRowHeld &&
    stagedYearState.heading === previousHeading,
    'The old year must stay visible while both poster rows are marked unready: ' +
    JSON.stringify(stagedYearState));
  assert.ok(stagedYearState.elapsedMs < 1000,
    'Starting the year preparation must not block the browser interaction: ' +
    JSON.stringify(stagedYearState));
  await page.evaluate(() => {
    const gate = window.__cinemaYearDecodeGate;
    if (gate) gate.releaseFirstRow = true;
    for (const id of gate?.firstRowIds || []) {
      const card = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card')]
        .find(item => item.getAttribute('data-record-id') === id);
      if (card) card.dataset.posterReady = 'true';
    }
  });
  await page.waitForTimeout(300);
  const firstRowReleaseDiagnostic = await page.evaluate(({ year, firstRowIds, secondRowIds }) => {
    const activeCards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card')];
    const stateFor = id => {
      const card = activeCards.find(item => item.getAttribute('data-record-id') === id);
      return card ? { id, ready: card.getAttribute('data-poster-ready'), connected: card.isConnected,
        parentHidden: !!card.hidden } : { id, missing: true };
    };
    const button = [...document.querySelectorAll('#sticky-dock .year-pill:not(.all-years)')]
      .find(item => item.querySelector('b')?.textContent?.trim() === year);
    return {
      heading: document.querySelector('#archive-view .results-heading h1')?.textContent?.trim(),
      selected: document.querySelector('#sticky-dock .year-pill.active b')?.textContent?.trim(),
      buttonBusy: button?.getAttribute('aria-busy'),
      buttonText: button?.innerText,
      error: document.querySelector('.year-preparation-note')?.textContent?.trim() || '',
      firstRow: firstRowIds.map(stateFor),
      secondRow: secondRowIds.map(stateFor)
    };
  }, { year: targetYear, firstRowIds: targetRowInfo.firstRowIds, secondRowIds: targetRowInfo.secondRowIds });
  console.log('First-row release diagnostic: ' + JSON.stringify(firstRowReleaseDiagnostic));
  await page.waitForFunction(year => {
    const heading = document.querySelector('#archive-view .results-heading h1')?.textContent?.trim() || '';
    const selected = document.querySelector('#sticky-dock .year-pill.active:not(.all-years) b')?.textContent?.trim();
    return heading.includes(year) && selected === year;
  }, targetYear, { timeout: 5000 });
  const switchedWithPendingSecondRow = await page.evaluate(() => {
    const gate = window.__cinemaYearDecodeGate;
    const cards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card')];
    return (gate?.secondRowIds || []).every(id =>
      cards.find(card => card.getAttribute('data-record-id') === id)
        ?.getAttribute('data-poster-ready') === 'false'
    );
  });
  assert.ok(switchedWithPendingSecondRow,
    'The archive should commit the new year after its first row is ready without waiting for the second row.');
  await page.evaluate(() => {
    const gate = window.__cinemaYearDecodeGate;
    gate?.holdObserver?.disconnect();
    for (const id of gate?.secondRowIds || []) {
      const card = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card')]
        .find(item => item.getAttribute('data-record-id') === id);
      if (card) card.dataset.posterReady = 'true';
    }
  });
  const selectedYearPriority = await page.evaluate(() => {
    const visibleCards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group]:not([hidden])')];
    const firstFourteenImages = visibleCards.slice(0, 14)
      .map(card => card.querySelector('img')).filter(Boolean);
    const firstEightImages = visibleCards.slice(0, 8)
      .map(card => card.querySelector('img')).filter(Boolean);
    return {
      visibleCards: visibleCards.length,
      firstFourteenImages: firstFourteenImages.length,
      eagerImages: firstFourteenImages.filter(image => image.loading === 'eager').length,
      highPriorityImages: firstEightImages.filter(image => image.fetchPriority === 'high').length,
      expectedHighPriorityImages: firstEightImages.length,
      hiddenHighPriorityImages: document.querySelectorAll(
        '.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group][hidden] img[fetchpriority="high"]'
      ).length,
      stableYearLayout: visibleCards.length > 0 && visibleCards.every(card => {
        const style = getComputedStyle(card);
        return card.getAttribute('data-year-stable') === 'true' &&
          style.contentVisibility === 'visible' &&
          style.containIntrinsicSize === 'none';
      })
    };
  });
  assert.ok(selectedYearPriority.firstFourteenImages > 0 &&
    selectedYearPriority.eagerImages === selectedYearPriority.firstFourteenImages &&
    selectedYearPriority.highPriorityImages === selectedYearPriority.expectedHighPriorityImages &&
    selectedYearPriority.hiddenHighPriorityImages === 0 &&
    selectedYearPriority.stableYearLayout,
    'The selected year must promote its own first fourteen posters and keep hidden years from stealing high network priority: ' +
    JSON.stringify(selectedYearPriority));
  const hiddenPosterState = await page.evaluate(() => {
    const card = window.__stableYearPosterCard;
    const image = window.__stableYearPosterImage;
    return {
      cardConnected: !!card?.isConnected,
      sameImage: !!card && card.querySelector('img') === image,
      hidden: !!card?.hidden,
      cardHidden: !!card?.hidden,
      imageLoaded: !!image?.complete && image.naturalWidth > 0,
      totalCards: document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card').length,
      visibleCards: document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group]:not([hidden]):not([hidden])').length,
      allVisibleCardsMatchYear: [...document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group]:not([hidden]):not([hidden])')]
        .every(item => item.getAttribute('data-record-year') === document.querySelector('#sticky-dock .year-pill[aria-pressed="true"]:not(.all-years) b')?.textContent?.trim())
    };
  });
  assert.ok(hiddenPosterState.cardConnected && hiddenPosterState.sameImage &&
    (hiddenPosterState.hidden || hiddenPosterState.cardHidden) && hiddenPosterState.imageLoaded &&
    hiddenPosterState.totalCards >= initial.cards && hiddenPosterState.visibleCards > 0 &&
    hiddenPosterState.allVisibleCardsMatchYear,
    'Year navigation must preserve the same loaded poster DOM/image nodes while hiding off-year cards: ' +
    JSON.stringify(hiddenPosterState));
  const originalYearIndex = await yearPills.evaluateAll((buttons, selectedYear) =>
    buttons.findIndex(button => button.querySelector('b')?.textContent?.trim() === selectedYear),
    retainedPosterSample.year
  );
  assert.ok(originalYearIndex >= 0, 'The original poster year must remain selectable.');
  await yearPills.nth(originalYearIndex).click();
  await page.waitForFunction(expectedYear =>
    document.querySelector('#archive-view .results-heading h1')?.textContent?.includes(expectedYear),
    retainedPosterSample.year
  );
  const restoredPosterState = await page.evaluate(() => ({
    cardConnected: !!window.__stableYearPosterCard?.isConnected,
    sameImage: window.__stableYearPosterCard?.querySelector('img') === window.__stableYearPosterImage,
    visible: !!window.__stableYearPosterCard &&
      !window.__stableYearPosterCard.hidden &&
      !window.__stableYearPosterCard.hidden,
    imageLoaded: !!window.__stableYearPosterImage?.complete && window.__stableYearPosterImage.naturalWidth > 0,
    totalCards: document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card').length
  }));
  assert.ok(restoredPosterState.cardConnected && restoredPosterState.sameImage &&
    restoredPosterState.visible && restoredPosterState.imageLoaded &&
    restoredPosterState.totalCards >= initial.cards,
    'Returning to a year must reuse the exact same loaded poster DOM/image nodes: ' +
    JSON.stringify(restoredPosterState));
  console.log('Stable poster DOM across year navigation passed: ' +
    JSON.stringify({ retainedPosterSample, hiddenPosterState, restoredPosterState }));

  // Regression guard: in grid view the story action must synchronously mount
  // the story dialog and show the selected work title.
  const lazyStoryAction = page.locator('.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group]:not([hidden]) .story-action').first();
  const firstDetailClickAt = Date.now();
  await lazyStoryAction.click();
  const lazyStoryDialog = page.locator('dialog.synopsis-dialog[open]');
  await lazyStoryDialog.waitFor({ state: 'visible', timeout: 7000 });
  const firstDetailOpenMs = Date.now() - firstDetailClickAt;
  assert.ok((await lazyStoryDialog.locator('h2').innerText()).trim().length > 0,
    'The grid story action must load and render the selected work title.');
  assert.ok(firstDetailOpenMs < 650,
    'The detail dialog should become visible within 650 ms of the click: ' + firstDetailOpenMs + ' ms.');
  const browserDetailTiming = await lazyStoryDialog.evaluate(() =>
    performance.getEntriesByName('cinema-detail-dialog-open').at(-1)?.duration ?? null
  );
  assert.ok(browserDetailTiming !== null && browserDetailTiming < 150,
    'The dialog mount itself should complete within 150 ms: ' + browserDetailTiming + ' ms.');
  console.log('Fast first-frame detail dialog passed: ' + JSON.stringify({
    clickToVisibleMs: firstDetailOpenMs,
    measuredDialogMountMs: browserDetailTiming
  }));
  await lazyStoryDialog.locator('.modal-close').click();
  await page.locator('dialog.synopsis-dialog[open]').waitFor({ state: 'detached', timeout: 5000 });
  console.log('Synchronous grid story dialog passed.');

  // Exercise the real production Service Worker with a deterministic same-origin
  // image fixture. Only the trusted-host guard is extended for this localhost test.
  const serviceWorkerPath = resolve(root, 'sw.js');
  let serviceWorkerSource = await readFile(serviceWorkerPath, 'utf8');
  const trustedSourceGuard = /return url\.protocol === 'https:' && !url\.username && !url\.password && !url\.port && !url\.hash &&\s+\(TRUSTED_HOSTS\.has\(host\) \|\| host\.endsWith\('\.mzstatic\.com'\) \|\| host\.endsWith\('\.contentstack\.io'\)\);/;
  const localPort = String(address.port);
  const trustedSourceTestGuard = [
    "const localCacheFixture = url.protocol === 'http:' && host === '127.0.0.1' && url.port === '" + localPort + "';",
    "return (localCacheFixture || (url.protocol === 'https:' && !url.port)) &&",
    "!url.username && !url.password && !url.hash &&",
    "(localCacheFixture || TRUSTED_HOSTS.has(host) || host.endsWith('.mzstatic.com') || host.endsWith('.contentstack.io'));"
  ].join('\n');
  assert.ok(trustedSourceGuard.test(serviceWorkerSource), 'The production Service Worker trust guard changed; update the isolated cache fixture safely.');
  serviceWorkerSource = serviceWorkerSource.replace(trustedSourceGuard, trustedSourceTestGuard);
  assert.ok(serviceWorkerSource.includes(trustedSourceTestGuard), 'The localhost-only cache fixture trust rule was not applied.');

  // Surface background data-refresh outcomes from the isolated test worker so a
  // cache regression reports the actual fetch/store result, not only a timeout.
  const refreshStoreMarker = [
    "    if (response.ok) {",
    "      try {",
    "        await storeCurrentData(cache, request, response);",
    "        if (previous) await notifyCatalogUpdated(request).catch(() => {});",
    "      } catch {",
    "        // Deliver the fresh response even if the browser cannot persist it.",
    "      }",
    "    }",
    "    return response;"
  ].join("\n");
  const refreshStoreDiagnostic = [
    "    let stored = false;",
    "    let storeError = '';",
    "    if (response.ok) {",
    "      try {",
    "        await storeCurrentData(cache, request, response);",
    "        if (previous) await notifyCatalogUpdated(request).catch(() => {});",
    "        stored = true;",
    "      } catch (error) {",
    "        storeError = String(error);",
    "      }",
    "    }",
    "    const refreshClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });",
    "    const cacheKeys = (await cache.keys()).map(key => key.url);",
    "    refreshClients.forEach(client => client.postMessage({",
    "      type: 'CACHE_TEST_REFRESH_DIAGNOSTIC', url: request.url, status: response.status,",
    "      ok: response.ok, stored, storeError, cacheKeys",
    "    }));",
    "    return response;"
  ].join("\n");
  assert.ok(serviceWorkerSource.includes(refreshStoreMarker), 'The data refresh test hook could not find the production cache path.');
  serviceWorkerSource = serviceWorkerSource.replace(refreshStoreMarker, refreshStoreDiagnostic);
  const refreshCatchMarker = "  }).catch(error => {\n    console.warn('[CINÉMA ARCHIVE] Background data refresh failed for ' + request.url, error);\n    return null;\n  });";
  const refreshCatchDiagnostic = [
    "  }).catch(async error => {",
    "    const refreshClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });",
    "    refreshClients.forEach(client => client.postMessage({",
    "      type: 'CACHE_TEST_REFRESH_DIAGNOSTIC', url: request.url, ok: false,",
    "      error: String(error), stack: error && error.stack ? error.stack : ''",
    "    }));",
    "    console.warn('[CINÉMA ARCHIVE] Background data refresh failed for ' + request.url, error);",
    "    return null;",
    "  });"
  ].join("\n");
  assert.ok(serviceWorkerSource.includes(refreshCatchMarker), 'The data refresh error test hook could not find the production catch path.');
  serviceWorkerSource = serviceWorkerSource.replace(refreshCatchMarker, refreshCatchDiagnostic);
  const imageRequestGuard = "if (request.destination === 'image' && url.protocol === 'https:' && trustedPosterUrl(request.url)) {";
  const imageRequestTestGuard = "if (request.destination === 'image' && (url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port === '" + localPort + "')) && trustedPosterUrl(request.url)) {";
  assert.ok(serviceWorkerSource.includes(imageRequestGuard), 'The production Service Worker image interception guard changed unexpectedly.');
  serviceWorkerSource = serviceWorkerSource.replace(imageRequestGuard, imageRequestTestGuard);
  assert.ok(serviceWorkerSource.includes(imageRequestTestGuard), 'The localhost-only image interception rule was not applied.');
  const posterQuotaStart = "async function posterResponse(request) {\n  let cache = null;";
  const posterQuotaReplacement = [
    "async function posterResponse(request) {",
    "  const forceQuotaTest = new URL(request.url).pathname.endsWith('/__cache_test__/quota-poster.svg');",
    "  const originalCacheOpen = caches.open.bind(caches);",
    "  if (forceQuotaTest) caches.open = async name => {",
    "    if (name === POSTER_CACHE || name === META_CACHE) throw new DOMException('Quota exceeded (test)', 'QuotaExceededError');",
    "    return originalCacheOpen(name);",
    "  };",
    "  let cache = null;"
  ].join("\n");
  assert.ok(serviceWorkerSource.includes(posterQuotaStart), 'The poster quota test hook could not locate posterResponse.');
  serviceWorkerSource = serviceWorkerSource.replace(posterQuotaStart, posterQuotaReplacement);
  const posterQuotaCatch = [
    "  } catch {",
    "    // CacheStorage may be unavailable or over quota. The image still loads via network."
  ].join("\n");
  const posterQuotaCatchReplacement = [
    "  } catch {",
    "    if (forceQuotaTest) caches.open = originalCacheOpen;",
    "    // CacheStorage may be unavailable or over quota. The image still loads via network."
  ].join("\n");
  assert.ok(serviceWorkerSource.includes(posterQuotaCatch), 'The poster quota test hook could not locate the cache failure branch.');
  serviceWorkerSource = serviceWorkerSource.replace(posterQuotaCatch, posterQuotaCatchReplacement);

  const catalogQuotaStart = 'async function dataResponse(request) {';
  const catalogQuotaReplacement = [
    "async function dataResponse(request) {",
    "  const forceQuotaTest = new URL(request.url).searchParams.get('v') === 'sw-cache-quota-test';",
    "  const originalCacheOpen = caches.open.bind(caches);",
    "  if (forceQuotaTest) caches.open = async name => {",
    "    if (name === APP_CACHE) throw new DOMException('Quota exceeded (test)', 'QuotaExceededError');",
    "    return originalCacheOpen(name);",
    "  };"
  ].join("\n");
  assert.ok(serviceWorkerSource.includes(catalogQuotaStart), 'The catalog quota test hook could not locate dataResponse.');
  serviceWorkerSource = serviceWorkerSource.replace(catalogQuotaStart, catalogQuotaReplacement);
  const catalogQuotaCatch = [
    "  } catch {",
    "    return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };"
  ].join("\n");
  const catalogQuotaCatchReplacement = [
    "  } catch {",
    "    if (forceQuotaTest) caches.open = originalCacheOpen;",
    "    return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };"
  ].join("\n");
  assert.ok(serviceWorkerSource.includes(catalogQuotaCatch), 'The catalog quota test hook could not locate the cache failure branch.');
  serviceWorkerSource = serviceWorkerSource.replace(catalogQuotaCatch, catalogQuotaCatchReplacement);

  const documentQuotaStart = [
    "      let cache;",
    "      try {",
    "        cache = await caches.open(APP_CACHE);",
    "      } catch {",
    "        return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };"
  ].join("\n");
  const documentQuotaReplacement = [
    "      const forceQuotaTest = url.pathname.endsWith('/__cache_test__/quota-document.html');",
    "      const originalCacheOpen = caches.open.bind(caches);",
    "      if (forceQuotaTest) caches.open = async name => {",
    "        if (name === APP_CACHE) throw new DOMException('Quota exceeded (test)', 'QuotaExceededError');",
    "        return originalCacheOpen(name);",
    "      };",
    "      let cache;",
    "      try {",
    "        cache = await caches.open(APP_CACHE);",
    "      } catch {",
    "        if (forceQuotaTest) caches.open = originalCacheOpen;",
    "        return { response: await fetch(request, { cache: 'no-cache' }), maintenance: Promise.resolve() };"
  ].join("\n");
  assert.ok(serviceWorkerSource.includes(documentQuotaStart), 'The document quota test hook could not locate the document fetch branch.');
  serviceWorkerSource = serviceWorkerSource.replace(documentQuotaStart, documentQuotaReplacement);

  assert.doesNotThrow(() => new Function(serviceWorkerSource),
    'The instrumented Service Worker cache fixture must remain valid JavaScript before browser registration.');
  cacheTestWorkerSource = serviceWorkerSource;
  cacheTestMode = true;

  const cacheContext = await browser.newContext({
    viewport: { width: 800, height: 700 },
    serviceWorkers: 'allow',
    reducedMotion: 'reduce'
  });
  await cacheContext.route('https://images.metahub.space/**', async route => {
    cacheTestDirectPosterHits++;
    await route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'cache-control': 'public, max-age=3600' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#171a22"/></svg>'
    });
  });
  const cachePage = await cacheContext.newPage();
  try {
    await cachePage.goto(origin + '__cache_test__/index.html', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await cachePage.waitForFunction(() => {
      const status = document.querySelector('#status')?.dataset.cacheStatus;
      return status === 'ready' || status === 'failed';
    }, null, { timeout: 15000 });
    const cacheBootState = await cachePage.locator('#status').evaluate(element => ({
      status: element.dataset.cacheStatus,
      message: element.textContent
    }));
    assert.equal(cacheBootState.status, 'ready',
      'The isolated Service Worker cache fixture failed during startup: ' + JSON.stringify(cacheBootState));
    const cacheUrl = origin + '__cache_test__/poster.svg';
    const batchCacheUrl = origin + '__cache_test__/batch-poster.svg';
    const directPosterCacheUrl = 'https://images.metahub.space/poster/small/tt1856010/img';
    let dataUrl = origin + 'data/catalog.json?v=sw-cache-test';
    const inspectCache = () => cachePage.evaluate(async ({ cacheUrl, dataUrl, batchCacheUrl, directPosterCacheUrl }) => {
      const posterCache = await caches.open('cinema-poster-cache-v3');
      const metaCache = await caches.open('cinema-poster-meta-v3');
      const appCache = await caches.open('cinema-archive-shell-v5');
      const poster = await posterCache.match(cacheUrl);
      const batchPoster = await posterCache.match(batchCacheUrl);
      const directPoster = await posterCache.match(directPosterCacheUrl);
      const data = await appCache.match(dataUrl);
      const pageResponse = await appCache.match(location.href);
      return {
        controlled: !!navigator.serviceWorker.controller,
        posterCached: !!poster,
        posterType: poster?.headers.get('content-type') || '',
        posterBytes: poster ? (await poster.clone().arrayBuffer()).byteLength : 0,
        batchPosterCached: !!batchPoster,
        directPosterCached: !!directPoster,
        directPosterType: directPoster?.type || '',
        posterMetaEntries: (await metaCache.keys()).length,
        catalogCached: !!data,
        pageCached: !!pageResponse,
        imageWidth: document.querySelector('#poster')?.naturalWidth || 0,
        status: document.querySelector('#status')?.dataset.cacheStatus
      };
    }, { cacheUrl, dataUrl, batchCacheUrl, directPosterCacheUrl });

    const firstCache = await inspectCache();
    assert.ok(firstCache.controlled && firstCache.posterCached && firstCache.posterType.startsWith('image/') &&
      firstCache.posterBytes > 100 && firstCache.posterMetaEntries >= 1 && firstCache.catalogCached &&
      firstCache.imageWidth > 0,
      'The active Service Worker must store a readable poster, LRU metadata, and catalog data: ' + JSON.stringify(firstCache));

    const quotaPoster = await cachePage.evaluate(async url => {
      const image = new Image();
      image.src = url;
      document.body.appendChild(image);
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight };
    }, origin + '__cache_test__/quota-poster.svg');
    assert.ok(quotaPoster.width === 342 && cacheTestQuotaPosterHits === 1,
      'A poster must still load when CacheStorage throws QuotaExceededError: ' +
      JSON.stringify({ quotaPoster, networkHits: cacheTestQuotaPosterHits }));

    const quotaCatalogUrl = origin + 'data/catalog.json?v=sw-cache-quota-test';
    const quotaCatalog = await cachePage.evaluate(async url => {
      const response = await fetch(url);
      const payload = await response.json();
      return { status: response.status, count: payload.records?.length || 0 };
    }, quotaCatalogUrl);
    assert.ok(quotaCatalog.status === 200 && quotaCatalog.count >= 100 && cacheTestQuotaCatalogHits === 1,
      'The catalog must load from the network when CacheStorage is full: ' +
      JSON.stringify({ quotaCatalog, networkHits: cacheTestQuotaCatalogHits }));
    console.log('Cache quota fallback passed for poster and catalog network delivery.');

    const quotaDocumentPage = await cacheContext.newPage();
    await quotaDocumentPage.goto(origin + '__cache_test__/quota-document.html', {
      waitUntil: 'domcontentloaded', timeout: 10000
    });
    assert.equal(await quotaDocumentPage.title(), 'quota-network-fallback',
      'The document must remain available from the network when its app cache is full.');
    assert.equal(cacheTestQuotaDocumentHits, 1,
      'The Service Worker must bypass document CacheStorage and still fetch the page under quota exhaustion.');
    await quotaDocumentPage.close();

    const synopsisTestUrl = origin + 'data/synopsis/2016.json?v=sw-synopsis-test';
    const synopsisFirstCache = await cachePage.evaluate(async url => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Synopsis shard request failed: ' + response.status);
      const payload = await response.json();
      const synopsisCache = await caches.open('cinema-archive-synopsis-v1');
      const appCache = await caches.open('cinema-archive-shell-v5');
      return {
        records: Object.keys(payload.records || {}).length,
        dedicatedCacheHit: !!(await synopsisCache.match(url)),
        storedSeparately: !(await appCache.match(url))
      };
    }, synopsisTestUrl);
    assert.ok(synopsisFirstCache.records >= 50 && synopsisFirstCache.dedicatedCacheHit &&
      synopsisFirstCache.storedSeparately && cacheTestSynopsisHits === 1,
      'A synopsis year shard must be stored once in its dedicated cache, not the shared app-data cache: ' +
      JSON.stringify({ synopsisFirstCache, networkHits: cacheTestSynopsisHits }));
    console.log('Dedicated synopsis cache write passed: ' + JSON.stringify(synopsisFirstCache));

    assert.equal(cacheTestFixtureHits, 1, 'The first poster display should make exactly one fixture network request.');
    assert.equal(cacheTestCatalogHits, 1, 'The first catalog load should make exactly one network request.');

    // Cache a poster explicitly through the message API while the page is already
    // controlled; this is the same path used on first visits before controllerchange.
    const batchResult = await cachePage.evaluate(url => new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => reject(new Error('Poster batch cache timed out')), 10000);
      channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data); };
      channel.port1.onmessageerror = () => { clearTimeout(timer); reject(new Error('Poster batch cache reply failed')); };
      navigator.serviceWorker.controller.postMessage({ type: 'CACHE_POSTERS', urls: [url] }, [channel.port2]);
    }), batchCacheUrl);
    const batchCacheState = await inspectCache();
    assert.ok(batchResult?.ok && batchResult.total === 1 && batchResult.cached === 1 &&
      batchCacheState.batchPosterCached && cacheTestBatchPosterHits === 1,
      'The worker batch API must download and persist a poster without a page <img> request: ' +
      JSON.stringify({ batchResult, batchCacheState, batchHits: cacheTestBatchPosterHits }));
    console.log('Service Worker batch poster persistence passed: ' +
      JSON.stringify({ batchResult, batchCacheState: batchCacheState.batchPosterCached, batchHits: cacheTestBatchPosterHits }));

    // Migrate bytes stored by the previous app under its image-Worker URL.
    // A direct CDN image request should reuse this old response without network.
    const legacyMigrationSourceUrl = 'https://images.metahub.space/poster/small/tt1856011/img';
    const legacyMigration = await cachePage.evaluate(async sourceUrl => {
      const cache = await caches.open('cinema-poster-cache-v3');
      const image = new Image();
      image.src = sourceUrl;
      document.body.appendChild(image);
      await image.decode();
      const promoted = await cache.match(sourceUrl);
      return {
        width: image.naturalWidth,
        cached: !!promoted,
        type: promoted?.headers.get('content-type') || '',
        bytes: promoted ? (await promoted.clone().arrayBuffer()).byteLength : 0
      };
    }, legacyMigrationSourceUrl);
    assert.ok(legacyMigration.width === 684 && legacyMigration.cached &&
      legacyMigration.type.startsWith('image/') && legacyMigration.bytes > 100 &&
      cacheTestDirectPosterHits === 0,
      'A previous proxy-cached poster must be promoted to its direct CDN URL without a network request: ' +
      JSON.stringify({ legacyMigration, directHits: cacheTestDirectPosterHits }));
    console.log('Legacy proxy poster promotion passed: ' + JSON.stringify(legacyMigration));

    // Real poster CDNs often omit CORS headers. The SW must still cache their
    // trusted opaque image responses, so subsequent visits can paint from disk.
    const directBatchResult = await cachePage.evaluate(url => new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => reject(new Error('Direct CDN poster cache timed out')), 10000);
      channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data); };
      channel.port1.onmessageerror = () => { clearTimeout(timer); reject(new Error('Direct CDN poster cache reply failed')); };
      navigator.serviceWorker.controller.postMessage({ type: 'CACHE_POSTERS', urls: [url] }, [channel.port2]);
    }), directPosterCacheUrl);
    const directCacheState = await inspectCache();
    assert.ok(directBatchResult?.ok && directBatchResult.total === 1 && directBatchResult.cached === 1 &&
      directCacheState.directPosterCached && directCacheState.directPosterType === 'opaque' &&
      cacheTestDirectPosterHits === 1,
      'Trusted direct CDN poster responses, including opaque no-CORS files, must persist in Cache Storage: ' +
      JSON.stringify({ directBatchResult, directCacheState, directHits: cacheTestDirectPosterHits }));
    console.log('Direct CDN opaque poster cache passed: ' +
      JSON.stringify({ directBatchResult, cached: directCacheState.directPosterCached, directHits: cacheTestDirectPosterHits }));

    // The next controlled navigation must reuse the poster response from Cache Storage.
    await cachePage.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await cachePage.waitForFunction(() => document.querySelector('#status')?.dataset.cacheStatus === 'ready', null, { timeout: 15000 });
    const secondCache = await inspectCache();
    assert.ok(secondCache.posterCached && secondCache.imageWidth > 0 && secondCache.pageCached,
      'A second controlled visit must display the poster and cache the page document: ' + JSON.stringify(secondCache));
    assert.equal(cacheTestDocumentHits, 2,
      'The first uncontrolled visit and first controlled cache fill may reach the network exactly once each.');
    await cachePage.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await cachePage.waitForFunction(() => document.querySelector('#status')?.dataset.cacheStatus === 'ready', null, { timeout: 15000 });
    assert.equal(cacheTestDocumentHits, 2,
      'A recently cached HTML document must be reused without another navigation network request.');

    // A post-publication forced refresh must bypass the fresh shell cache but
    // normalize the cache key so unique tokens never accumulate as HTML entries.
    const canonicalDocumentUrl = origin + '__cache_test__/index.html';
    const forcedDocumentUrl = canonicalDocumentUrl + '?ca-refresh=forced-cache-test';
    await cachePage.goto(forcedDocumentUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await cachePage.waitForFunction(() =>
      document.querySelector('#status')?.dataset.cacheStatus === 'ready', null, { timeout: 15000 });
    const forcedDocumentCache = await cachePage.evaluate(async ({ canonical, forced }) => {
      const cache = await caches.open('cinema-archive-shell-v5');
      return {
        canonicalCached: !!(await cache.match(canonical)),
        tokenVariantCached: !!(await cache.match(forced)),
        cacheEntries: (await cache.keys()).filter(key => key.url.includes('__cache_test__/index.html')).map(key => key.url)
      };
    }, { canonical: canonicalDocumentUrl, forced: forcedDocumentUrl });
    assert.ok(cacheTestDocumentHits === 3 && forcedDocumentCache.canonicalCached &&
      !forcedDocumentCache.tokenVariantCached &&
      forcedDocumentCache.cacheEntries.length === 1,
      'A forced document refresh must fetch once and replace only the canonical cache entry: ' +
      JSON.stringify({ networkHits: cacheTestDocumentHits, forcedDocumentCache }));

    await cachePage.goto(canonicalDocumentUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await cachePage.waitForFunction(() =>
      document.querySelector('#status')?.dataset.cacheStatus === 'ready', null, { timeout: 15000 });
    assert.equal(cacheTestDocumentHits, 3,
      'The canonical cached document must remain reusable after a forced refresh.');
    assert.equal(cacheTestFixtureHits, 1,
      'The second visit must be served from the poster cache without another image network request.');
    assert.equal(cacheTestBatchPosterHits, 1,
      'A poster fetched through CACHE_POSTERS must also be served from Cache Storage on repeat visits.');
    assert.equal(cacheTestDirectPosterHits, 1,
      'A direct CDN poster must be served from Cache Storage on repeat visits without a second CDN request.');
    assert.equal(cacheTestCatalogHits, 1,
      'A repeat visit to the same immutable build must not revalidate or redownload the catalog.');
    const synopsisRepeat = await cachePage.evaluate(async url => {
      const response = await fetch(url);
      const payload = await response.json();
      const cache = await caches.open('cinema-archive-synopsis-v1');
      return { records: Object.keys(payload.records || {}).length, cached: !!(await cache.match(url)) };
    }, synopsisTestUrl);
    assert.ok(synopsisRepeat.records >= 50 && synopsisRepeat.cached && cacheTestSynopsisHits === 1,
      'A repeated synopsis request must be served from the dedicated persistent cache: ' +
      JSON.stringify({ synopsisRepeat, networkHits: cacheTestSynopsisHits }));
    console.log('Dedicated synopsis cache repeat visit passed: ' + JSON.stringify(synopsisRepeat));

    // A new data hash must display the prior compatible catalog immediately while
    // the Service Worker refreshes the new version in the background.
    await cachePage.evaluate(() => {
      window.__cacheTestRefreshDiagnostics = [];
      window.__cacheTestCatalogUpdateMessages = [];
      navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.type === 'CACHE_TEST_REFRESH_DIAGNOSTIC') {
          window.__cacheTestRefreshDiagnostics.push(event.data);
        }
        if (event.data?.type === 'CINEMA_CATALOG_UPDATED') {
          window.__cacheTestCatalogUpdateMessages.push(event.data);
        }
      });
    });
    const nextDataUrl = origin + 'data/catalog.json?v=sw-cache-new-version';
    const staleFallbackMs = await cachePage.evaluate(async url => {
      const started = performance.now();
      const response = await fetch(url);
      if (!response.ok) throw new Error('Stale catalog fallback failed: ' + response.status);
      const payload = await response.json();
      return { elapsed: performance.now() - started, count: payload.records?.length || 0 };
    }, nextDataUrl);
    assert.ok(staleFallbackMs.count >= 100 && staleFallbackMs.elapsed < 250,
      'A cached catalog should render without waiting for the delayed new-version request: ' + JSON.stringify(staleFallbackMs));
    assert.equal(cacheTestCatalogHits, 2,
      'The updated catalog should revalidate exactly once in the background.');
    const previousDataUrl = dataUrl;
    await cachePage.waitForFunction(url => {
      return (window.__cacheTestRefreshDiagnostics || []).some(item => item.url === url);
    }, nextDataUrl, { timeout: 5000 });
    const refreshDiagnostic = await cachePage.evaluate(url =>
      (window.__cacheTestRefreshDiagnostics || []).find(item => item.url === url) || null,
      nextDataUrl
    );
    await cachePage.waitForFunction(async ({ nextUrl, previousUrl }) => {
      const cache = await caches.open('cinema-archive-shell-v5');
      return !!(await cache.match(nextUrl)) && !(await cache.match(previousUrl));
    }, { nextUrl: nextDataUrl, previousUrl: previousDataUrl }, { timeout: 5000 });
    const refreshedCatalogState = await cachePage.evaluate(async ({ nextUrl, previousUrl }) => {
      const cache = await caches.open('cinema-archive-shell-v5');
      return {
        currentCached: !!(await cache.match(nextUrl)),
        previousCached: !!(await cache.match(previousUrl)),
        keys: (await cache.keys()).map(key => key.url)
      };
    }, { nextUrl: nextDataUrl, previousUrl: previousDataUrl });
    assert.ok(refreshDiagnostic?.ok && refreshDiagnostic.status === 200 && refreshDiagnostic.stored === true,
      'The Service Worker must report a successful background refresh: ' +
      JSON.stringify({ refreshDiagnostic, refreshedCatalogState }));
    assert.ok(refreshedCatalogState.currentCached && !refreshedCatalogState.previousCached,
      'The refreshed content-hash catalog must be persisted and the previous cached version retired: ' +
      JSON.stringify(refreshedCatalogState));
    await cachePage.waitForFunction(version =>
      (window.__cacheTestCatalogUpdateMessages || []).some(item => item.version === version),
      'sw-cache-new-version', { timeout: 5000 });
    const catalogUpdateMessages = await cachePage.evaluate(() => window.__cacheTestCatalogUpdateMessages || []);
    assert.equal(catalogUpdateMessages.length, 1,
      'A successfully stored newer catalog must notify controlled pages exactly once: ' + JSON.stringify(catalogUpdateMessages));
    dataUrl = nextDataUrl;

    // Finally, take the browser offline and reload. The document, catalog, and poster
    // must all remain available from the existing Service Worker caches.
    await cacheContext.setOffline(true);
    await cachePage.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
    await cachePage.waitForFunction(() => document.querySelector('#status')?.dataset.cacheStatus === 'ready', null, { timeout: 15000 });
    const offlineCache = await inspectCache();
    assert.ok(offlineCache.controlled && offlineCache.posterCached && offlineCache.batchPosterCached &&
      offlineCache.directPosterCached && offlineCache.catalogCached && offlineCache.pageCached && offlineCache.imageWidth > 0,
      'The cached document, catalog, and poster must load while offline: ' + JSON.stringify(offlineCache));
    const offlineSynopsis = await cachePage.evaluate(async url => {
      try {
        const response = await fetch(url);
        const payload = await response.json();
        const cache = await caches.open('cinema-archive-synopsis-v1');
        return {
          ok: response.ok,
          records: Object.keys(payload.records || {}).length,
          cached: !!(await cache.match(url))
        };
      } catch {
        return { ok: false, records: 0, cached: false };
      }
    }, synopsisTestUrl);
    assert.ok(offlineSynopsis.ok && offlineSynopsis.records >= 50 && offlineSynopsis.cached,
      'A warmed story/detail shard must remain available from its dedicated cache while offline: ' +
      JSON.stringify(offlineSynopsis));
    assert.equal(cacheTestFixtureHits, 1, 'Offline poster display must not attempt another image network request.');
    assert.equal(cacheTestCatalogHits, 2, 'Offline catalog display must not issue another network request.');
    console.log('Real Service Worker cache passed: ' + JSON.stringify({ firstCache, secondCache, offlineCache, fixtureNetworkRequests: cacheTestFixtureHits, catalogNetworkRequests: cacheTestCatalogHits }));

    await cacheContext.setOffline(false);
    const reusableAssetUrl = origin + 'assets/__cache_test_cache_asset__.js';
    const pinnedAssetReuse = await cachePage.evaluate(async url => {
      const worker = navigator.serviceWorker.controller;
      const cache = await caches.open('cinema-archive-shell-v5');
      worker.postMessage({ type: 'CACHE_APP_ASSETS', urls: [url] });
      for (let attempt = 0; attempt < 40 && !(await cache.match(url)); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const firstPin = !!(await cache.match(url));
      worker.postMessage({ type: 'CACHE_APP_ASSETS', urls: [url] });
      await new Promise(resolve => setTimeout(resolve, 200));
      return { firstPin, stillCached: !!(await cache.match(url)) };
    }, reusableAssetUrl);
    assert.ok(pinnedAssetReuse.firstPin && pinnedAssetReuse.stillCached && cacheTestPinnedAssetHits === 1,
      'Repeating CACHE_APP_ASSETS must reuse the pinned bundle without another network request: ' +
      JSON.stringify({ pinnedAssetReuse, networkHits: cacheTestPinnedAssetHits }));
    const assetTrimState = await cachePage.evaluate(async ({ origin, mainScriptPath }) => {
      const cache = await caches.open('cinema-archive-shell-v5');
      const currentUrl = origin + mainScriptPath;
      navigator.serviceWorker.controller.postMessage({ type: 'CACHE_APP_ASSETS', urls: [currentUrl] });
      for (let attempt = 0; attempt < 40 && !(await cache.match(currentUrl)); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      const pinnedCurrentAsset = !!(await cache.match(currentUrl));
      for (let index = 0; index < 170; index++) {
        const oldUrl = origin + 'assets/__old-build-fixture-' + index + '.js';
        await cache.put(oldUrl, new Response('old build asset ' + index, {
          headers: { 'content-type': 'text/javascript' }
        }));
      }
      const response = await fetch(currentUrl);
      if (!response.ok) throw new Error('Current asset fetch failed: ' + response.status);

      let assetKeys = [];
      for (let attempt = 0; attempt < 30; attempt++) {
        assetKeys = (await cache.keys()).filter(request =>
          new URL(request.url).pathname.includes('/assets/')
        );
        if (assetKeys.length <= 128) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      return {
        assetCount: assetKeys.length,
        currentAssetCached: !!(await cache.match(currentUrl)),
        pinnedCurrentAsset,
        oldFixtureCount: assetKeys.filter(request => request.url.includes('__old-build-fixture-')).length
      };
    }, { origin, mainScriptPath });
    assert.ok(assetTrimState.assetCount <= 128 && assetTrimState.currentAssetCached &&
      assetTrimState.pinnedCurrentAsset && assetTrimState.oldFixtureCount < 170,
      'Old hashed app assets must be trimmed while the current entry bundle remains pinned for stale HTML: ' +
      JSON.stringify(assetTrimState));
    console.log('App asset cache limit passed: ' + JSON.stringify(assetTrimState));
  } finally {
    await cacheContext.close();
    cacheTestMode = false;
  }


  const exportControlLayout = await page.evaluate(() => {
    const button = document.querySelector('.filter-bottomline > .sort-export-button');
    const addButton = document.querySelector('.filter-bottomline > .archive-add-work-button');
    const row = button?.parentElement;
    const children = row ? [...row.children] : [];
    const watchIndex = children.findIndex(child => child.classList.contains('watch-filters'));
    const rect = button?.getBoundingClientRect();
    return {
      count: document.querySelectorAll('.sort-export-button').length,
      backupButtons: document.querySelectorAll('.backup-export-button').length,
      directChild: !!button && row?.classList.contains('filter-bottomline'),
      addButtonDirectChild: !!addButton && addButton.parentElement === row,
      followsWatchFilters: !!addButton && children.indexOf(addButton) === watchIndex + 1,
      zipFollowsAddWork: !!button && !!addButton && children.indexOf(button) === children.indexOf(addButton) + 1,
      standaloneRows: document.querySelectorAll('.archive-export-row').length,
      width: rect?.width ?? 0,
      height: rect?.height ?? 0,
      marginInlineStart: button ? getComputedStyle(button).marginInlineStart : '',
      label: button?.getAttribute('aria-label') || ''
    };
  });
  assert.ok(exportControlLayout.count === 1 && exportControlLayout.backupButtons === 0 &&
    exportControlLayout.directChild && exportControlLayout.addButtonDirectChild &&
    exportControlLayout.followsWatchFilters && exportControlLayout.zipFollowsAddWork &&
    exportControlLayout.standaloneRows === 0 &&
    exportControlLayout.width > 0 && exportControlLayout.width <= 90 &&
    exportControlLayout.height <= 34 &&
    Number.parseFloat(exportControlLayout.marginInlineStart) > 0 &&
    exportControlLayout.label.includes('أرشيف البوسترات'),
    `The add-work action should follow watch filters and ZIP should remain the final compact action: ${JSON.stringify(exportControlLayout)}`);

  assert.equal(await page.locator('footer.archive-credits').count(), 0,
    'The large TMDB attribution footer must be completely removed from the archive.');
  assert.equal(await page.locator('.archive-about-dialog').count(), 1,
    'TMDB attribution must be kept in the compact About dialog, not in a large footer.');
  assert.equal(await page.locator('.add-work-background-floating').count(), 0,
    'No empty background-job notification should occupy the page before a job is submitted.');

  await page.locator('.archive-add-work-button').click();
  await page.locator('dialog.add-work-dialog[open] #add-work-query').waitFor({ state: 'visible', timeout: 3000 });
  assert.equal(await page.locator('.add-work-dialog h2').textContent(), 'إضافة عمل جديد',
    'The toolbar add-work button must open the catalog manager dialog.');
  assert.equal(await page.evaluate(() => document.activeElement instanceof HTMLElement ? document.activeElement.id : ''), 'add-work-query',
    'Opening Add Work must focus the search field immediately.');
  await page.locator('#add-work-query').fill('CINEMA ADD TEST');
  await page.locator('.add-work-result').waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await page.locator('.add-work-result').count(), 1,
    'The add-work search must merge movie/series discovery and show the matching movie only.');
  await page.locator('.add-work-filter-button[data-kind="series"]').click();
  assert.equal(await page.locator('.add-work-result').count(), 0,
    'The series filter must hide movie-only results.');
  assert.match(await page.locator('.add-work-empty-filter').textContent(), /لا توجد نتائج/);
  await page.locator('.add-work-filter-button[data-kind="movie"]').click();
  assert.equal(await page.locator('.add-work-result').count(), 1,
    'The movie filter must keep the matching movie visible.');
  await page.locator('.add-work-filter-button[data-kind="all"]').click();
  await page.locator('.add-work-result').click();
  assert.equal(await page.locator('.add-work-selected h3').textContent(), 'CINEMA ADD TEST',
    'Selecting a search result must bind the exact confirmed title.');
  const selectedSummary = await page.locator('.add-work-selected p').first().textContent();
  assert.ok(selectedSummary.includes('فيلم') && selectedSummary.includes('2024'),
    'The selected result must preserve its verified work type and release year.');
  assert.ok((await page.locator('.add-work-selected-rating').textContent()).includes('8.4'));
  assert.ok((await page.locator('.add-work-selected-rating').textContent()).includes('34.6K'));
  assert.equal(await page.locator('#add-work-admin-token').count(), 1,
    'The confirmation screen must require the owner-only admin credential.');
  assert.equal(await page.locator('.add-work-submit').isDisabled(), true,
    'The submission button must remain disabled until Turnstile and server configuration are active.');
  // TMDB discovers candidates, but only IMDb ratings/vote counts determine the ranked list.
  await page.locator('.add-work-back').click();
  await page.locator('#add-work-query').fill('2014');
  await page.locator('.add-work-result').first().waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await page.locator('.add-work-result').count(), 2,
    'The year search must merge movie and series results with verified IMDb ratings.');
  const imdbYearTitles = await page.locator('.add-work-result-copy > b').allTextContents();
  assert.deepEqual(imdbYearTitles.map(title => title.trim()), ['IMDb TOP SERIES', 'IMDb TOP FILM'],
    'Year results must sort by IMDb rating descending, then IMDb vote count.');
  assert.match(await page.locator('.add-work-result-copy .add-work-imdb-id').first().textContent(), /IMDb · tt9876543/);
  assert.match(await page.locator('.add-work-result').first().textContent(), /1\.2M صوت/,
    'The result card must display the IMDb vote count rather than the smaller TMDB vote count.');
  await page.locator('.add-work-sort-button[data-sort="votes"]').click();
  assert.equal((await page.locator('.add-work-result-copy > b').first().textContent()).trim(), 'IMDb TOP FILM',
    'Selecting vote count must reorder results by the largest IMDb vote total, independently of rating.');
  await page.locator('.add-work-direction').click();
  assert.equal((await page.locator('.add-work-result-copy > b').first().textContent()).trim(), 'IMDb TOP SERIES',
    'Ascending vote sorting must put the smaller vote total first.');
  await page.locator('.add-work-direction').click();
  await page.locator('.add-work-sort-button[data-sort="rating"]').click();
  assert.equal((await page.locator('.add-work-result-copy > b').first().textContent()).trim(), 'IMDb TOP SERIES',
    'Rating sorting must restore the highest-rated work to the top.');
  await page.locator('.add-work-filter-button[data-kind="movie"]').click();
  assert.deepEqual((await page.locator('.add-work-result-copy > b').allTextContents()).map(title => title.trim()), ['IMDb TOP FILM']);
  await page.locator('.add-work-filter-button[data-kind="series"]').click();
  assert.deepEqual((await page.locator('.add-work-result-copy > b').allTextContents()).map(title => title.trim()), ['IMDb TOP SERIES']);
  await page.locator('.add-work-filter-button[data-kind="all"]').click();
  await page.locator('.add-work-load-more').click();
  await page.locator('.add-work-result').nth(2).waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await page.locator('.add-work-result').count(), 3,
    'The year search must allow loading the next page of IMDb-ranked results.');
  await page.locator('.add-work-result').first().click();
  await page.locator('.add-work-selected h3').waitFor({ state: 'visible', timeout: 5000 });
  assert.equal((await page.locator('.add-work-selected h3').textContent()).trim(), 'IMDb TOP SERIES');
  assert.ok((await page.locator('.add-work-selected-rating').textContent()).includes('IMDb'));
  assert.match(await page.locator('.add-work-selected div > span').textContent(), /tt9876543/,
    'A year result must carry its already-verified IMDb ID into the add-work workflow.');
  assert.equal(tmdbResolveRequestHits, 0,
    'A result that already has its verified IMDb ID must not trigger a redundant TMDB lookup.');
  assert.equal(removedImdbIndexRequestHits, 0,
    'The application must not request the removed public IMDb-derived dataset.');

  // Return from the IMDb confirmation screen before testing the existing
  // title-provider name + year search. Selecting a result leaves the dialog
  // in its confirmation phase by design.
  await page.locator('.add-work-back').click();
  await page.locator('#add-work-query').waitFor({ state: 'visible', timeout: 3000 });

  // Name + year remains available through the normal title discovery provider.
  await page.locator('#add-work-query').fill('CINEMA ADD TEST 2024');
  await page.locator('.add-work-result').waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await page.locator('.add-work-result').count(), 1,
    'Name + year search must still filter the title provider results by the requested year.');
  assert.equal((await page.locator('.add-work-result-copy > b').first().textContent()).trim(), 'CINEMA ADD TEST');
  assert.equal(removedImdbIndexRequestHits, 0);
  await page.locator('.add-work-close').click();
  await page.locator('dialog.add-work-dialog[open]').waitFor({ state: 'hidden', timeout: 3000 });

  await page.setViewportSize({ width: 390, height: 844 });
  // Wait for the responsive media query and layout pass before measuring the control.
  await page.waitForFunction(() => {
    const button = document.querySelector('.sort-export-button');
    return window.innerWidth === 390 &&
      window.matchMedia('(max-width: 760px)').matches &&
      button !== null &&
      getComputedStyle(button).height === '25px';
  }, null, { timeout: 3000 });
  const mobileExportLayout = await page.locator('.sort-export-button').evaluate(button => {
    const rect = button.getBoundingClientRect();
    const row = button.parentElement;
    const children = row ? [...row.children] : [];
    return {
      width: rect.width,
      height: rect.height,
      left: rect.left,
      right: rect.right,
      viewportWidth: window.innerWidth,
      directChild: row?.classList.contains('filter-bottomline'),
      followsAddWork: children.indexOf(button) === children.findIndex(child => child.classList.contains('archive-add-work-button')) + 1,
      addWorkFollowsWatchFilters: children.indexOf(document.querySelector('.archive-add-work-button')) ===
        children.findIndex(child => child.classList.contains('watch-filters')) + 1,
      marginInlineStart: getComputedStyle(button).marginInlineStart
    };
  });
  assert.ok(mobileExportLayout.directChild &&
    mobileExportLayout.followsAddWork && mobileExportLayout.addWorkFollowsWatchFilters &&
    mobileExportLayout.width > 0 && mobileExportLayout.width <= 90 &&
    mobileExportLayout.height <= 28 &&
    mobileExportLayout.right <= mobileExportLayout.viewportWidth &&
    Number.parseFloat(mobileExportLayout.marginInlineStart) > 0,
    `Mobile ZIP export should remain the final compact action at the end of the filter row: ${JSON.stringify(mobileExportLayout)}`);
  await page.setViewportSize({ width: 1440, height: 980 });

  // The previous DOM-retention check intentionally leaves a specific year
  // selected. Restore "all years" before asserting a single continuous rank
  // sequence; off-year cards stay mounted but are intentionally hidden.
  await page.locator('#sticky-dock .year-pill.all-years').click();
  await page.waitForFunction(() => {
    const cards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card:not([hidden])')];
    const visibleCards = document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card[data-year-group]:not([hidden]):not([hidden])').length;
    return document.querySelector('#sticky-dock .year-pill.all-years')?.getAttribute('aria-pressed') === 'true' &&
      cards.length > 0 && visibleCards === cards.length &&
      document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true';
  }, null, { timeout: 10000 });

  const initialPosterSequence = await page.evaluate(() => {
    // CSS Grid may keep the year-grouped DOM while visual order is restored
    // with each card's original rank; assert the actual left-to-right RTL rows.
    const cards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card:not([hidden])')]
      .sort((a, b) => {
        const first = a.getBoundingClientRect();
        const second = b.getBoundingClientRect();
        const rowDelta = Math.round(first.top) - Math.round(second.top);
        return rowDelta || second.right - first.right;
      });
    const rankElement = cards[0]?.querySelector('.poster-rank');
    const rankStyle = rankElement ? getComputedStyle(rankElement) : null;
    return {
      cards: cards.length,
      badges: cards.map((card, index) => ({
        position: index + 1,
        badge: card.querySelector('.poster-rank')?.textContent?.trim() || '',
        label: card.querySelector('.poster-rank')?.getAttribute('aria-label') || ''
      })),
      rankStyle: rankStyle ? {
        color: rankStyle.color,
        background: rankStyle.backgroundImage,
        borderWidth: rankStyle.borderTopWidth,
        borderColor: rankStyle.borderTopColor,
        radius: rankStyle.borderTopLeftRadius,
        shadow: rankStyle.boxShadow,
        blur: rankStyle.backdropFilter,
        fontWeight: rankStyle.fontWeight,
        fontSize: rankStyle.fontSize
      } : null,
      ratingStyle: cards[0]?.querySelector('.poster-rating')
        ? (() => {
            const style = getComputedStyle(cards[0].querySelector('.poster-rating'));
            return {
              color: style.color,
              background: style.backgroundImage,
              borderWidth: style.borderTopWidth,
              borderColor: style.borderTopColor,
              radius: style.borderTopLeftRadius,
              shadow: style.boxShadow,
              blur: style.backdropFilter
            };
          })()
        : null,
      watchedOverlays: document.querySelectorAll('.poster-watched').length
    };
  });
  assert.ok(initialPosterSequence.cards >= 48 && initialPosterSequence.cards <= Number(initial.records),
    'Only cards mounted so far should participate in the visible rank sequence.');
  assert.ok(initialPosterSequence.badges.every(item =>
    item.badge === String(item.position) && /^\d+$/.test(item.badge) &&
    item.label === `الترتيب ${item.position}`
  ), 'The all-years grid must use one continuous ascending sequence across year boundaries.');
  const hasRefinedBadgeSurface = style =>
    !!style &&
    style.background.includes('linear-gradient') &&
    style.borderWidth === '1px' &&
    style.borderColor.includes('200, 166, 109') &&
    style.radius === '7px' &&
    style.shadow !== 'none' &&
    style.blur.includes('blur(5px)');
  assert.ok(initialPosterSequence.rankStyle &&
    initialPosterSequence.rankStyle.color === 'rgb(200, 166, 109)' &&
    hasRefinedBadgeSurface(initialPosterSequence.rankStyle) &&
    Number(initialPosterSequence.rankStyle.fontWeight) >= 700 &&
    Number.parseFloat(initialPosterSequence.rankStyle.fontSize) >= 13 &&
    Number.parseFloat(initialPosterSequence.rankStyle.fontSize) <= 14,
    `Poster numbers should use a restrained translucent glass badge with gold text: ${JSON.stringify(initialPosterSequence.rankStyle)}`);
  assert.ok(initialPosterSequence.ratingStyle &&
    initialPosterSequence.ratingStyle.color === 'rgb(200, 166, 109)' &&
    hasRefinedBadgeSurface(initialPosterSequence.ratingStyle),
    `IMDb ratings should use the same subtle glass treatment: ${JSON.stringify(initialPosterSequence.ratingStyle)}`);
  assert.equal(initialPosterSequence.watchedOverlays, 0,
    'Watched state must not add a check mark overlay to the poster.');
  console.log('Continuous all-years poster numbering, refined glass badge contrast, and clean poster overlays passed.');

  const offscreenRendering = await page.evaluate(() => {
    const card = document.querySelector('.archive-current-results:not([hidden]) .results-grid .poster-card:not([hidden])');
    const style = card ? getComputedStyle(card) : null;
    return {
      contentVisibility: style?.contentVisibility,
      intrinsicSize: style?.containIntrinsicSize,
      documentHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight
    };
  });
  assert.equal(offscreenRendering.contentVisibility, 'auto',
    'Off-screen poster cards should skip rendering work without being removed from the DOM.');
  assert.ok(offscreenRendering.intrinsicSize?.includes('470px'),
    'Off-screen cards must reserve a stable intrinsic height for the full-page scrollbar.');
  assert.ok(offscreenRendering.documentHeight > offscreenRendering.viewportHeight,
    'The complete archive must contribute to the page scrollbar before scrolling.');
  console.log('Off-screen rendering containment passed: ' + JSON.stringify(offscreenRendering));

  // Each responsive layout reserves enough space for the real poster, caption, and
  // actions, preventing a lazy-rendered row from overlapping the previous row.
  const originalViewport = page.viewportSize();
  await page.setViewportSize({ width: 700, height: 844 });
  await page.waitForTimeout(80);
  const tabletIntrinsicSize = await page.locator('.archive-current-results:not([hidden]) .poster-card').first().evaluate(card => getComputedStyle(card).containIntrinsicSize);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
  const mobileIntrinsicSize = await page.locator('.archive-current-results:not([hidden]) .poster-card').first().evaluate(card => getComputedStyle(card).containIntrinsicSize);
  await page.setViewportSize(originalViewport || { width: 1440, height: 980 });
  assert.ok(tabletIntrinsicSize.includes('520px'),
    `Tablet cards must reserve enough vertical room: ${tabletIntrinsicSize}`);
  assert.ok(mobileIntrinsicSize.includes('450px'),
    `Mobile cards must reserve enough vertical room: ${mobileIntrinsicSize}`);

  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight * 0.48, behavior: 'instant' }));
  await page.waitForTimeout(160);
  const visibleCardGeometry = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card')];
    const measured = cards.flatMap(card => {
      const cardRect = card.getBoundingClientRect();
      if (cardRect.top < -900 || cardRect.top > innerHeight + 900) return [];
      const actionRect = card.querySelector('.poster-actions')?.getBoundingClientRect();
      if (!actionRect || actionRect.height === 0) return [];
      return [{
        top: cardRect.top,
        cardBottom: cardRect.bottom,
        actionsBottom: actionRect.bottom,
        clearance: cardRect.bottom - actionRect.bottom
      }];
    });
    return {
      measuredCards: measured.length,
      minimumActionClearance: measured.length ? Math.min(...measured.map(item => item.clearance)) : null,
      maximumActionOverflow: measured.length ? Math.max(...measured.map(item => -item.clearance)) : null
    };
  });
  assert.ok(visibleCardGeometry.measuredCards >= 8,
    `The layout check should inspect multiple rendered cards: ${JSON.stringify(visibleCardGeometry)}`);
  assert.ok(visibleCardGeometry.minimumActionClearance >= 0,
    `Poster actions must stay inside their reserved card height: ${JSON.stringify(visibleCardGeometry)}`);
  console.log('Responsive card spacing passed: ' + JSON.stringify({ tabletIntrinsicSize, mobileIntrinsicSize, ...visibleCardGeometry }));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

  // The generated report must list only records without a safe, supported poster source.
  const posterReportResponse = await page.request.get(origin + 'data/missing-posters.json');
  assert.equal(posterReportResponse.status(), 200, 'The missing-poster audit report must ship with the build.');
  const posterReport = await posterReportResponse.json();
  assert.equal(posterReport.schemaVersion, 1);
  assert.equal(posterReport.count, posterReport.records.length);
  assert.equal(new Set(posterReport.records.map(record => record.uid)).size, posterReport.count,
    'Missing-poster report IDs must be unique.');
  assert.ok(posterReport.records.every(record =>
    record.uid && record.title && Number.isInteger(record.year) &&
    ['movie', 'series'].includes(record.kind)
  ), 'Every missing-poster report row must include its identity, type, and year.');
  console.log(`Missing-poster audit report passed: ${posterReport.count} records.`);

  // The app keeps keyboard focus visible and honors reduced-motion preferences.
  await page.keyboard.press('Tab');
  const accessibilityBasics = await page.evaluate(() => {
    const active = document.activeElement;
    const style = active ? getComputedStyle(active) : null;
    return {
      mainLandmarks: document.querySelectorAll('main').length,
      headerLandmarks: document.querySelectorAll('header.site-header').length,
      focusVisible: !!active?.matches(':focus-visible'),
      outlineStyle: style?.outlineStyle,
      outlineWidth: style?.outlineWidth,
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      transitionDuration: getComputedStyle(document.querySelector('.archive-current-results:not([hidden])')).transitionDuration
    };
  });
  assert.equal(accessibilityBasics.mainLandmarks, 1);
  assert.equal(accessibilityBasics.headerLandmarks, 1);
  assert.ok(accessibilityBasics.focusVisible && accessibilityBasics.outlineStyle !== 'none' &&
    Number.parseFloat(accessibilityBasics.outlineWidth || '0') >= 2,
    `Keyboard navigation must show a visible focus indicator: ${JSON.stringify(accessibilityBasics)}`);
  assert.equal(accessibilityBasics.scrollBehavior, 'auto',
    'Reduced-motion users must not be forced into smooth document scrolling.');
  assert.equal(accessibilityBasics.reducedMotion, true,
    'The reduced-motion fixture must be active for the accessibility baseline.');
  assert.ok(Number.parseFloat(accessibilityBasics.transitionDuration || '0') <= 0.00001,
    'Archive result grids must not animate poster visibility, regardless of motion preference.');

  const cardAccessibility = await page.evaluate(() => {
    const firstCard = document.querySelector('.archive-current-results:not([hidden]) .poster-card');
    const posterLink = firstCard?.querySelector('.poster-link');
    const posterImage = posterLink?.querySelector('img');
    const actionRow = firstCard?.querySelector('.poster-actions');
    const direction = document.querySelector('.year-direction');
    const buttons = [...(actionRow?.querySelectorAll('button') || [])];
    const sizes = buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return { width: rect.width, height: rect.height };
    });
    const directionText = (direction?.textContent || '').trim().replace(/[↓↑]/g, '').trim();
    return {
      posterTitleTag: firstCard?.querySelector('.poster-caption h2')?.tagName,
      posterLinkHasAriaLabel: posterLink?.hasAttribute('aria-label') ?? false,
      posterImageAlt: posterImage?.getAttribute('alt') || '',
      brandHasAriaLabel: document.querySelector('.brand')?.hasAttribute('aria-label') ?? false,
      directionText,
      directionLabel: direction?.getAttribute('aria-label') || '',
      actionGap: Number.parseFloat(actionRow ? getComputedStyle(actionRow).columnGap : '0'),
      actionSizes: sizes
    };
  });
  assert.equal(cardAccessibility.posterTitleTag, 'H2',
    'Poster titles should follow the page H1 with a semantic H2.');
  assert.equal(cardAccessibility.posterLinkHasAriaLabel, false,
    'Poster links should derive their names from the image alt text and visible rating/rank labels.');
  assert.ok(cardAccessibility.posterImageAlt.includes('بوستر'),
    'Every poster image must retain a descriptive Arabic alt text.');
  assert.equal(cardAccessibility.brandHasAriaLabel, false,
    'The brand link accessible name should match its visible brand text.');
  assert.ok(cardAccessibility.directionLabel.includes(cardAccessibility.directionText),
    `The year-direction accessible name must include the visible label: ${JSON.stringify(cardAccessibility)}`);
  assert.ok(cardAccessibility.actionGap >= 12,
    `Poster actions need sufficient spacing for comfortable touch targets: ${JSON.stringify(cardAccessibility)}`);
  assert.ok(cardAccessibility.actionSizes.every(size => size.width >= 24 && size.height >= 28),
    `Poster action buttons must remain large enough to tap: ${JSON.stringify(cardAccessibility)}`);
  console.log('Poster heading, link names, and touch-target accessibility passed: ' + JSON.stringify(cardAccessibility));
  console.log('Keyboard focus and reduced-motion checks passed.');

  // Shelves retain their year rows; grid mode appends bounded batches ahead of scrolling.
  await page.getByRole('button', { name: 'رفوف', exact: true }).click();
  await page.locator('.year-shelf').first().waitFor({ state: 'attached', timeout: 7000 });
  await page.waitForFunction(() => {
    const expected = Number(document.querySelector('#archive-view .result-count b')?.textContent || 0);
    const rendered = document.querySelectorAll('.year-shelf .poster-card').length;
    return expected > 0 && rendered === expected &&
      !document.querySelector('.shelf-placeholder');
  }, null, { timeout: 7000 });
  const shelfPosterSequences = await page.evaluate(() => [...document.querySelectorAll('.year-shelf')].map(shelf => {
    const cards = [...shelf.querySelectorAll('.poster-card')];
    return {
      year: shelf.querySelector('.shelf-title strong')?.textContent?.trim() || '',
      numbers: cards.map(card => card.querySelector('.poster-rank')?.textContent?.trim() || '')
    };
  }));
  assert.ok(shelfPosterSequences.length > 1 &&
    shelfPosterSequences.every(shelf => shelf.numbers.every((value, index) => value === String(index + 1))),
    `Each year shelf must restart poster numbering at 1: ${JSON.stringify(shelfPosterSequences.slice(0, 4))}`);
  const shelfPriority = await page.evaluate(() => ({
    eager: document.querySelectorAll('.year-shelf .poster-card img[loading="eager"]').length,
    high: document.querySelectorAll('.year-shelf .poster-card img[fetchpriority="high"]').length
  }));
  assert.ok(shelfPriority.eager <= 32 && shelfPriority.high <= 8,
    `Only a small scroll-ahead buffer may join the first page-wide poster set; urgent priority stays capped at eight: ${JSON.stringify(shelfPriority)}`);
  console.log('Per-year shelf numbering and page-wide image priority passed: ' +
    JSON.stringify({ shelves: shelfPosterSequences.slice(0, 4), shelfPriority }));
  await page.getByRole('button', { name: 'شبكة', exact: true }).click();
  await page.waitForFunction(() => {
    const section = document.querySelector('.archive-current-results:not([hidden])');
    const grid = section?.querySelector('.results-grid');
    const expected = Number(document.querySelector('#archive-view .result-count b')?.textContent || 0);
    const rendered = grid?.querySelectorAll('.poster-card:not([hidden])').length || 0;
    return expected > 0 && rendered === expected &&
      Number(grid?.getAttribute('data-rendered-count') || 0) === expected;
  }, null, { timeout: 10000 });
  const completeGridAtOpen = await page.evaluate(() => {
    const section = document.querySelector('.archive-current-results:not([hidden])');
    const grid = section?.querySelector('.results-grid');
    return {
      count: Number(document.querySelector('#archive-view .result-count b')?.textContent || 0),
      rendered: grid?.querySelectorAll('.poster-card:not([hidden])').length || 0,
      hasLoadSentinel: !!grid?.querySelector('.grid-load-sentinel'),
      scrollHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight
    };
  });
  assert.equal(completeGridAtOpen.rendered, completeGridAtOpen.count,
    'Every result card must exist before the visitor starts scrolling.');
  assert.equal(completeGridAtOpen.hasLoadSentinel, false,
    'The complete grid must not depend on a scroll-triggered load sentinel.');
  assert.ok(completeGridAtOpen.scrollHeight > completeGridAtOpen.viewportHeight,
    'The full result list must contribute its complete scroll height immediately.');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  console.log('Full-height archive grid passed: ' + JSON.stringify(completeGridAtOpen));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForFunction(() => window.scrollY === 0);
  assert.equal(initial.title, 'أرشيف المسلسلات');
  const readableSizes = await page.evaluate(() => ({
    genre: Number.parseFloat(getComputedStyle(document.querySelector('.genre-chip')).fontSize),
    year: Number.parseFloat(getComputedStyle(document.querySelector('#sticky-dock .year-pill b')).fontSize),
    posterTitle: Number.parseFloat(getComputedStyle(document.querySelector('.poster-caption h2')).fontSize),
    posterMeta: Number.parseFloat(getComputedStyle(document.querySelector('.poster-meta')).fontSize)
  }));
  assert.ok(readableSizes.genre >= 12 && readableSizes.year >= 13 &&
    readableSizes.posterTitle >= 13 && readableSizes.posterMeta >= 10,
    `Archive typography must remain comfortably readable: ${JSON.stringify(readableSizes)}`);
  console.log('Readable archive typography passed: ' + JSON.stringify(readableSizes));
  console.log(`Initial render passed: ${initial.cards} cards mounted, count ${initial.records}.`);
  const desktopFirstScreen = await page.evaluate(() => {
    const first = document.querySelector('.archive-current-results:not([hidden]) .poster-card .poster-link');
    const header = document.querySelector('.site-header');
    const dock = document.querySelector('.sticky-dock');
    const filter = document.querySelector('#archive-view .filter-panel');
    const heading = document.querySelector('.results-heading');
    const rect = first?.getBoundingClientRect();
    return {
      viewport: innerHeight,
      posterTop: rect?.top ?? 9999,
      visiblePosterHeight: rect ? Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0)) : 0,
      headerHeight: header?.getBoundingClientRect().height ?? 0,
      dockHeight: dock?.getBoundingClientRect().height ?? 0,
      filterHeight: filter?.getBoundingClientRect().height ?? 0,
      headingHeight: heading?.getBoundingClientRect().height ?? 0,
      visibleCards: [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card .poster-link')]
        .filter(node => { const box = node.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0; }).length,
      goldToken: getComputedStyle(document.documentElement).getPropertyValue('--gold').trim(),
      logoStroke: getComputedStyle(document.querySelector('.brand-mark svg')).stroke,
      logoHoles: getComputedStyle(document.querySelector('.brand-mark .holes')).fill,
      playFill: getComputedStyle(document.querySelector('.brand-mark .play')).fill
    };
  });
  assert.ok(desktopFirstScreen.posterTop <= 395,
    `Desktop first poster should enter the first screen earlier: ${JSON.stringify(desktopFirstScreen)}`);
  assert.ok(desktopFirstScreen.visiblePosterHeight >= 220,
    `Desktop should show a substantial part of the first poster without scrolling: ${JSON.stringify(desktopFirstScreen)}`);
  assert.ok(desktopFirstScreen.visibleCards >= 7,
    `Several posters should be visible at once on desktop: ${JSON.stringify(desktopFirstScreen)}`);
  assert.equal(desktopFirstScreen.goldToken, '#c8a66d');
  assert.equal(desktopFirstScreen.logoStroke, 'rgb(200, 166, 109)');
  assert.equal(desktopFirstScreen.logoHoles, 'rgb(200, 166, 109)');
  console.log('Desktop first-screen poster visibility and gold identity passed: ' + JSON.stringify(desktopFirstScreen));

  await page.setViewportSize({ width:390, height:844 });
  await page.waitForTimeout(150);
  const mobileFirstScreen = await page.evaluate(() => {
    const first = document.querySelector('.archive-current-results:not([hidden]) .poster-card .poster-link');
    const rect = first?.getBoundingClientRect();
    return {
      viewport: innerHeight,
      posterTop: rect?.top ?? 9999,
      visiblePosterHeight: rect ? Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0)) : 0,
      visibleCards: [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card .poster-link')]
        .filter(node => { const box = node.getBoundingClientRect(); return box.top < innerHeight && box.bottom > 0; }).length,
      filterHeight: document.querySelector('#archive-view .filter-panel')?.getBoundingClientRect().height ?? 0,
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth
    };
  });
  assert.ok(mobileFirstScreen.posterTop <= 430,
    `Mobile first poster should enter the first screen earlier: ${JSON.stringify(mobileFirstScreen)}`);
  assert.ok(mobileFirstScreen.visiblePosterHeight >= 200,
    `Mobile should show a substantial part of the first poster without scrolling: ${JSON.stringify(mobileFirstScreen)}`);
  assert.ok(mobileFirstScreen.visibleCards >= 2 && !mobileFirstScreen.horizontalOverflow,
    `Mobile should show both first-row posters without horizontal page overflow: ${JSON.stringify(mobileFirstScreen)}`);
  assert.ok(mobileFirstScreen.filterHeight <= 190,
    `Mobile filter stack should stay compact: ${JSON.stringify(mobileFirstScreen)}`);
  console.log('Mobile first-screen poster visibility passed: ' + JSON.stringify(mobileFirstScreen));
  await page.setViewportSize({ width:1440, height:980 });
  await page.waitForTimeout(100);


  const years = page.locator('#sticky-dock .year-pill:not(.all-years)');
  const waitForHeading = async expected => {
    try {
      await page.waitForFunction(value => {
        const heading = document.getElementById('results-heading');
        const dock = document.getElementById('sticky-dock');
        const selected = document.querySelector('#sticky-dock .year-pill.active');
        const offset = dock?.getBoundingClientRect().height || 0;
        return !!heading && !!selected && selected.innerText.trim().startsWith(String(value)) &&
          Math.abs(heading.getBoundingClientRect().top - offset - 12) < 40;
      }, expected, { timeout: 20000 });
    } catch (error) {
      const diagnostics = await page.evaluate(() => {
        const heading = document.getElementById('results-heading');
        const dock = document.getElementById('sticky-dock');
        const selected = document.querySelector('#sticky-dock .year-pill.active');
        return {
          selected: selected?.innerText?.trim(),
          heading: heading?.getBoundingClientRect().top,
          dock: dock?.getBoundingClientRect().height,
          scrollY: window.scrollY,
          maxScroll: document.documentElement.scrollHeight - window.innerHeight,
          documentHeight: document.documentElement.scrollHeight,
          resultText: document.querySelector('#archive-view .results-heading h1')?.textContent,
          cardCount: document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card').length,
          spacerVariable: document.getElementById('archive-view')?.style.getPropertyValue('--year-scroll-spacer'),
          pseudoSpacerHeight: document.getElementById('archive-view')
            ? getComputedStyle(document.getElementById('archive-view'), '::after').height : null,
          inlineMinHeight: document.getElementById('archive-view')?.style.minHeight,
          inlinePaddingBottom: document.getElementById('archive-view')?.style.paddingBottom,
          computedPaddingBottom: document.getElementById('archive-view')
            ? getComputedStyle(document.getElementById('archive-view')).paddingBottom : null
        };
      });
      console.log('Year navigation diagnostics: ' + JSON.stringify(diagnostics));
      throw error;
    }
  };

  // Deep-page navigation, then a second selection from mid-page.
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  let selectedYear = Number((await years.first().locator('b').innerText()).trim());
  await years.first().click();
  await waitForHeading(selectedYear);
  const shortYearAlignment = await page.evaluate(() => {
    const heading = document.getElementById('results-heading');
    const dock = document.getElementById('sticky-dock');
    return {
      headingTop: heading?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
      dockHeight: dock?.getBoundingClientRect().height ?? 0,
      scrollY: window.scrollY,
      maxScroll: document.documentElement.scrollHeight - window.innerHeight
    };
  });
  console.log('Short-year final alignment: ' + JSON.stringify(shortYearAlignment));
  assert.ok(
    Math.abs(shortYearAlignment.headingTop - shortYearAlignment.dockHeight - 12) < 40 &&
    shortYearAlignment.scrollY <= shortYearAlignment.maxScroll + 1,
    'Short-year navigation must leave the results heading aligned and within the available document scroll range.'
  );
  assert.match(await page.locator('#archive-view .results-heading h1').innerText(), new RegExp(String(selectedYear)));

  await page.evaluate(() => window.scrollTo({
    top: Math.max(0, (document.documentElement.scrollHeight - innerHeight) / 2),
    behavior: 'instant'
  }));
  selectedYear = Number((await years.nth(2).locator('b').innerText()).trim());
  await years.nth(1).click();
  await years.nth(2).click();
  await waitForHeading(selectedYear);
  console.log('Year navigation passed from page bottom/middle and rapid repeated changes.');

  // In-page previous/next year controls show the destination year; top button stays isolated at the right edge.
  await page.evaluate(() => window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: 'instant'
  }));
  const yearNav = page.locator('.results-year-navigation');
  await yearNav.waitFor({ state: 'visible', timeout: 5000 });
  assert.equal(await yearNav.locator('.results-year-step').count(), 2);
  assert.equal(await yearNav.locator('.results-year-step').nth(0).getAttribute('class'), 'results-year-step newer');
  assert.equal(await yearNav.locator('.results-year-step').nth(1).getAttribute('class'), 'results-year-step older');
  const yearNavBox = await yearNav.boundingBox();
  assert.ok(yearNavBox && yearNavBox.height <= 38 && yearNavBox.width <= 450,
    `Year navigation must stay compact: ${JSON.stringify(yearNavBox)}`);
  const endingDiagnostics = await page.evaluate(() => {
    const nav = document.querySelector('.results-year-navigation');
    const activeGrid = document.querySelector('.archive-current-results:not([hidden]) .results-grid');
    const gridSentinelPresent = !!activeGrid?.querySelector('.grid-load-sentinel');
    const renderedCount = activeGrid?.querySelectorAll('.poster-card:not([hidden])').length || 0;
    const resultCount = Number(activeGrid?.getAttribute('data-result-count') || 0);
    const root = document.querySelector('#archive-view');
    return {
      navBottom: nav?.getBoundingClientRect().bottom,
      documentBottom: document.documentElement.scrollHeight,
      archivePaddingBottom: Number.parseFloat(root ? getComputedStyle(root).paddingBottom : '0'),
      gridSentinelPresent,
      renderedCount,
      resultCount,
      resultsFooter: !!document.querySelector('.results-footer'),
      siteFooter: !!document.querySelector('.site-footer'),
      logoStroke: getComputedStyle(document.querySelector('.brand-mark svg')).stroke,
      logoHoleFill: getComputedStyle(document.querySelector('.brand-mark .holes')).fill,
      taglineColor: getComputedStyle(document.querySelector('.brand-copy small')).color
    };
  });
  assert.equal(endingDiagnostics.resultsFooter, false);
  assert.equal(endingDiagnostics.siteFooter, false);
  assert.equal(endingDiagnostics.gridSentinelPresent, false,
    'A complete archive grid must not wait for scroll-triggered batches.');
  assert.equal(endingDiagnostics.renderedCount, endingDiagnostics.resultCount,
    'Every active archive result must already be represented in the page scroll.');
  assert.ok(endingDiagnostics.archivePaddingBottom <= 6,
    `Only a small page-end margin should remain: ${JSON.stringify(endingDiagnostics)}`);
  assert.equal(endingDiagnostics.logoStroke, 'rgb(200, 166, 109)',
    `The logo outline should use the restored gold palette: ${JSON.stringify(endingDiagnostics)}`);
  assert.equal(endingDiagnostics.logoHoleFill, 'rgb(200, 166, 109)');
  assert.equal(endingDiagnostics.taglineColor, 'rgb(200, 166, 109)');
  const initialYearNav = await yearNav.innerText();
  assert.match(initialYearNav, /السنة الأقدم/);
  assert.match(initialYearNav, /السنة الأحدث/);
  await yearNav.locator('.results-year-step.older').click();
  await waitForHeading(selectedYear - 1);
  selectedYear -= 1;
  await page.evaluate(() => window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: 'instant'
  }));
  await yearNav.locator('.results-year-step.newer').click();
  await waitForHeading(selectedYear + 1);
  await page.evaluate(() => window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: 'instant'
  }));
  const topButton = page.locator('.floating-to-top');
  await topButton.waitFor({ state: 'visible', timeout: 5000 });
  const topButtonBox = await topButton.boundingBox();
  const desktopTopButtonMetrics = await page.evaluate(() => {
    const button = document.querySelector('.floating-to-top');
    const rect = button?.getBoundingClientRect();
    return rect ? { width: rect.width, height: rect.height, rightGap: document.documentElement.clientWidth - rect.right } : null;
  });
  assert.ok(topButtonBox && topButtonBox.x > (await page.evaluate(() => innerWidth)) * 0.75,
    'Return-to-top must be a separate floating control at the far right.');
  assert.ok(desktopTopButtonMetrics && desktopTopButtonMetrics.width <= 39 &&
    desktopTopButtonMetrics.height <= 39 && desktopTopButtonMetrics.rightGap <= 10,
    `Desktop return-to-top should stay small and close to the right edge: ${JSON.stringify(desktopTopButtonMetrics)}`);

  await page.setViewportSize({ width:390, height:844 });
  await page.waitForTimeout(100);
  const mobileTopButtonMetrics = await page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    const button = document.querySelector('.floating-to-top');
    const rect = button?.getBoundingClientRect();
    return rect ? { width: rect.width, height: rect.height, rightGap: document.documentElement.clientWidth - rect.right } : null;
  });
  assert.ok(mobileTopButtonMetrics && mobileTopButtonMetrics.width <= 35 &&
    mobileTopButtonMetrics.height <= 35 && mobileTopButtonMetrics.rightGap <= 7,
    `Mobile return-to-top should be smaller and nearly flush to the right edge: ${JSON.stringify(mobileTopButtonMetrics)}`);
  await topButton.click();
  await page.waitForFunction(() => window.scrollY < 4, null, { timeout: 5000 });
  await page.setViewportSize({ width:1440, height:980 });
  console.log('In-page year navigation and compact, edge-aligned return-to-top passed.');

  // Section switches and adjacent Netflix movie / series shortcuts.
  await page.getByRole('button', { name: 'الأفلام', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.mode-tabs button.active')?.textContent?.trim() === 'الأفلام');
  assert.equal(await page.getByRole('button', { name: /Netflix.*مسلسلات/ }).count(), 1);
  assert.equal(await page.getByRole('button', { name: /Netflix.*أفلام/ }).count(), 1);
  await page.getByRole('button', { name: /Netflix.*مسلسلات/ }).click();
  await page.waitForFunction(() => document.querySelector('.mode-tabs button.active')?.textContent?.includes('مسلسلات'));
  await page.getByRole('button', { name: /Netflix.*أفلام/ }).click();
  await page.waitForFunction(() => document.querySelector('#archive-view .results-heading h1')?.textContent?.includes('أفلام Netflix'));
  await page.getByRole('button', { name: 'الشعبية العالمية' }).click();
  await page.waitForFunction(() => document.querySelector('.mode-tabs button.active')?.textContent?.includes('الشعبية'));
  await page.getByRole('button', { name: 'المسلسلات', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.mode-tabs button.active')?.textContent?.trim() === 'المسلسلات');
  await page.locator('#sticky-dock .year-pill.all-years').click();
  await page.waitForFunction(() =>
    document.querySelector('#sticky-dock .year-pill.all-years')?.getAttribute('aria-pressed') === 'true' &&
    document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true',
    null,
    { timeout: 10000 }
  );

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const modeButtonsForFastYear = page.locator('.mode-tabs button');
  const yearButtonIndex = async year => page.locator('#sticky-dock .year-pill:not(.all-years)').evaluateAll(
    (buttons, target) => buttons.findIndex(button => button.querySelector('b')?.textContent?.trim() === target),
    year
  );
  const selectFastYear = async year => {
    const index = await yearButtonIndex(year);
    assert.ok(index >= 0, `The year ${year} must be present in the year rail.`);
    const startedAt = Date.now();
    await page.locator('#sticky-dock .year-pill:not(.all-years)').nth(index).click();
    await page.waitForFunction(value =>
      document.querySelector('#sticky-dock .year-pill.active:not(.all-years) b')?.textContent?.trim() === value &&
      document.querySelector('#archive-view .results-heading h1')?.textContent?.includes(value) &&
      document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true',
      year,
      { timeout: 2000 }
    );
    const elapsedMs = Date.now() - startedAt;
    assert.ok(elapsedMs < 1000, `Cached year selection for ${year} should be immediate: ${elapsedMs}ms`);
    const yearMotion = await page.evaluate(targetYear => {
      const card = document.querySelector(`.archive-current-results:not([hidden]) .poster-card[data-year-group="${targetYear}"]`);
      const style = card ? getComputedStyle(card) : null;
      return {
        groupReady: !!card,
        cardReady: !!card,
        cardDisplay: style?.display || '',
        cardOpacity: style?.opacity || '',
        cardTransform: style?.transform || '',
        groupLayout: card?.parentElement ? getComputedStyle(card.parentElement).display : ''
      };
    }, year);
    assert.ok(yearMotion.groupReady && yearMotion.cardReady && yearMotion.cardDisplay !== 'none' &&
      yearMotion.cardOpacity === '1' && yearMotion.cardTransform === 'none',
      `A selected cached year must reveal normal, fully visible poster cards immediately: ${JSON.stringify(yearMotion)}`);
    return elapsedMs;
  };

  // Explicitly reproduce the reported path: start on 2013 in Series, switch
  // straight to Movies without returning to "All", then keep doing that across
  // all seven sections while preserving the active year and avoiding busy states.
  const initial2013Index = await yearButtonIndex('2013');
  assert.ok(initial2013Index >= 0, 'The regression fixture must contain year 2013.');
  await page.locator('#sticky-dock .year-pill:not(.all-years)').nth(initial2013Index).click();
  await page.waitForFunction(() =>
    document.querySelector('#sticky-dock .year-pill.active:not(.all-years) b')?.textContent?.trim() === '2013',
    null,
    { timeout: 2000 }
  );

  const switchSectionWithYearSelected = async (buttonIndex, sectionLabel, subtabIndex = null) => {
    const preservedYear = (await page.locator('#sticky-dock .year-pill.active:not(.all-years) b').innerText()).trim();
    const previousMode = await page.evaluate(() => {
      const active = document.querySelector('.archive-current-results:not([hidden])[data-archive-mode]');
      const card = active?.querySelector('.poster-card');
      if (!active || !card) return '';
      window.__archiveGridSnapshots = window.__archiveGridSnapshots || {};
      window.__archiveGridSnapshots[active.dataset.archiveMode] = {
        wrapper: active, card, cardId: card.dataset.recordId, image: card.querySelector('img'),
        filterContext: active.dataset.filterContext || ''
      };
      return active.dataset.archiveMode || '';
    });
    const targetMode = buttonIndex === 4
      ? (subtabIndex === 0 ? 'popularity-movie' : 'popularity-series')
      : buttonIndex === 6 ? 'other-movies'
      : (['series','movie','netflix-series','netflix-movie'][buttonIndex] || '');
    const startedAt = Date.now();
    await modeButtonsForFastYear.nth(buttonIndex).click();
    if (subtabIndex !== null) {
      await page.locator('.sub-tabs button').nth(subtabIndex).click();
    }
    await page.waitForFunction(target => !!document.querySelector(
      '.archive-current-results[data-archive-mode="' + target + '"]'
    ), targetMode, { timeout: 2000 });
    const expectedYear = buttonIndex === 4 || buttonIndex === 6
      ? await page.evaluate(({ targetMode, year }) => {
          const section = document.querySelector(`.archive-current-results[data-archive-mode="${targetMode}"]`);
          const hasYear = [...(section?.querySelectorAll('.poster-card') || [])]
            .some(card => card.getAttribute('data-record-year') === year);
          return hasYear ? year : 'all';
        }, { targetMode, year: preservedYear })
      : preservedYear;
    await page.waitForFunction(({ year, buttonIndex, subtabIndex }) => {
      const activeMode = document.querySelector('.mode-tabs button.active');
      const activeSubtab = document.querySelector('.sub-tabs button.active');
      const selectedYear = document.querySelector('#sticky-dock .year-pill.all-years')?.getAttribute('aria-pressed') === 'true'
        ? 'all'
        : document.querySelector('#sticky-dock .year-pill.active:not(.all-years) b')?.textContent?.trim();
      return !!activeMode &&
        (buttonIndex === 4 ? !!activeSubtab &&
          activeSubtab.textContent?.trim() === (subtabIndex === 0 ? 'أفلام' : 'مسلسلات')
          : activeMode === document.querySelectorAll('.mode-tabs button')[buttonIndex]) &&
        selectedYear === year &&
        document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true' &&
        !document.querySelector('.results-loading-grid');
    }, { year: expectedYear, buttonIndex, subtabIndex }, { timeout: 2000 });
    const modeElapsedMs = Date.now() - startedAt;
    assert.ok(modeElapsedMs < 1200,
      `Switching to ${sectionLabel} with year ${preservedYear} selected must remain immediate: ${modeElapsedMs}ms`);
    const sectionRetention = await page.evaluate(({ previousMode, targetMode }) => {
      const stage = document.querySelector('.archive-section-stage');
      const wrappers = [...document.querySelectorAll('.archive-current-results[data-archive-mode]')];
      const active = document.querySelector('.archive-current-results:not([hidden])[data-archive-mode]');
      const previous = previousMode ? window.__archiveGridSnapshots?.[previousMode] : null;
      const previousStyle = previous?.wrapper ? getComputedStyle(previous.wrapper) : null;
      const activeStyle = active ? getComputedStyle(active) : null;
      const sameFilterContext = !!previous?.wrapper?.isConnected && !!previous?.card?.isConnected &&
        !!active && previous.filterContext === (active.dataset.filterContext || '');
      const previousConnected = !!previous?.wrapper?.isConnected && !!previous?.card?.isConnected;
      const previousHidden = !!previous?.wrapper?.hidden;
      const previousSameCard = !!previous?.wrapper &&
        previous.wrapper.querySelector(`.poster-card[data-record-id="${previous.cardId}"]`) === previous.card;
      const previousSameImage = !previous?.image || previous?.card?.querySelector('img') === previous.image;
      const previousUnchanged = previousMode === targetMode || !previous || !sameFilterContext ||
        (previousConnected && previousHidden && previousSameCard && previousSameImage);
      return {
        wrapperCount: wrappers.length,
        activeMode: active?.dataset.archiveMode || '',
        allCapturedModesMounted: Object.keys(window.__archiveGridSnapshots || {}).every(mode =>
          wrappers.some(wrapper => wrapper.dataset.archiveMode === mode)),
        stageReady: !!stage && wrappers.every(wrapper => wrapper.parentElement === stage),
        activeDisplay: activeStyle?.display || '',
        inactiveDisplay: previousStyle?.display || '',
        sameFilterContext, previousConnected, previousHidden, previousSameCard, previousSameImage,
        previousUnchanged
      };
    }, { previousMode, targetMode });
      assert.ok(sectionRetention.wrapperCount >= 2 && sectionRetention.wrapperCount <= 7,
      'Only visited sections should be mounted, and they must remain cached.');
    assert.ok(sectionRetention.activeMode === targetMode &&
      sectionRetention.stageReady && sectionRetention.activeDisplay !== 'none' &&
      (!sectionRetention.sameFilterContext || (sectionRetention.inactiveDisplay === 'none' &&
        sectionRetention.previousUnchanged)),
      `Section navigation must retain previous cards within an unchanged filter context: ${JSON.stringify(sectionRetention)}`);

    if (targetMode.startsWith('popularity-')) {
      const audit = await page.evaluate(target => {
        const section = document.querySelector(`.archive-current-results[data-archive-mode="${target}"]`);
        return {
          titles: [...(section?.querySelectorAll('.poster-card h2') || [])]
            .map(node => node.textContent?.trim() || ''),
          years: [...document.querySelectorAll('#sticky-dock .year-pill:not(.all-years)')].map(button => ({
            year: button.querySelector('b')?.textContent?.trim() || '',
            count: Number((button.querySelector('small')?.textContent || '').replace(/,/g, ''))
          }))
        };
      }, targetMode);
      assert.ok(audit.years.length > 0 && audit.years.every(item => item.count > 0),
        `${sectionLabel} must not display empty year filters: ${JSON.stringify(audit.years)}`);
      const restoredTitles = targetMode === 'popularity-movie'
        ? ['Coherence', 'RRR', 'Train to Busan', 'The Invisible Guest', 'The Platform']
        : ['My Name', 'Banshee', 'Kingdom', 'The Americans', 'Sacred Games', 'The Family Man'];
      const missingRestoredTitles = restoredTitles.filter(title => !audit.titles.includes(title));
      assert.deepEqual(missingRestoredTitles, [],
        `Popularity works must remain visible even when the same title is also in the archive: ${missingRestoredTitles.join(', ')}`);
    }

    const availableYears = await page.locator('#sticky-dock .year-pill:not(.all-years)').evaluateAll((buttons, current) =>
      buttons.map(button => button.querySelector('b')?.textContent?.trim() || '')
        .filter(value => value && value !== current),
      expectedYear
    );
    assert.ok(availableYears.length > 0, `${sectionLabel} must expose another selectable year.`);
    const nextYear = availableYears[0];
    const yearElapsedMs = await selectFastYear(nextYear);
    console.log(`Year-preserving section switch passed for ${sectionLabel}: mode ${modeElapsedMs}ms, year ${yearElapsedMs}ms, selected ${nextYear}.`);
  };

  await page.evaluate(() => {
    const active = document.querySelector('.archive-current-results:not([hidden])[data-archive-mode]');
    const card = active?.querySelector('.poster-card');
    if (!active || !card) throw new Error('The initial active archive grid must be mounted.');
    window.__archiveGridSnapshots = window.__archiveGridSnapshots || {};
    window.__archiveGridSnapshots[active.dataset.archiveMode] = {
      wrapper: active, card, cardId: card.dataset.recordId, image: card.querySelector('img'),
      filterContext: active.dataset.filterContext || ''
    };
  });
  // Cold-start section count is asserted immediately after the first page load above.
  // This point intentionally comes after navigation has already visited multiple
  // sections; the checks in switchSectionWithYearSelected verify their retention.
  const previouslyMountedModes = await page.evaluate(() =>
    [...document.querySelectorAll('.archive-current-results[data-archive-mode]')]
      .map(node => node.dataset.archiveMode).sort()
  );
  const firstMovieSwitchAt = Date.now();
  await modeButtonsForFastYear.nth(1).click();
  await page.waitForFunction(() =>
    document.querySelector('.mode-tabs button.active')?.textContent?.trim() === 'الأفلام' &&
    document.querySelector('#sticky-dock .year-pill.active:not(.all-years) b')?.textContent?.trim() === '2013' &&
    document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true' &&
    !document.querySelector('.results-loading-grid'),
    null,
    { timeout: 2000 }
  );
  const firstMovieSwitchMs = Date.now() - firstMovieSwitchAt;
  assert.ok(firstMovieSwitchMs < 1000,
    `Series 2013 → Movies 2013 must not fall back to worker loading: ${firstMovieSwitchMs}ms`);
  const firstSwitchRetention = await page.evaluate(() => {
    const wrappers = [...document.querySelectorAll('.archive-current-results[data-archive-mode]')];
    const active = document.querySelector('.archive-current-results:not([hidden])[data-archive-mode]');
    const retained = window.__archiveGridSnapshots?.series;
    return {
      mountedModes: wrappers.map(node => node.dataset.archiveMode).sort(),
      activeMode: active?.dataset.archiveMode,
      retainedConnected: !!retained?.wrapper?.isConnected && !!retained?.card?.isConnected,
      retainedHidden: !!retained?.wrapper?.hidden,
      sameCard: !!retained?.wrapper && retained.wrapper.querySelector(`.poster-card[data-record-id="${retained.cardId}"]`) === retained.card,
      sameImage: !retained?.image || retained.card?.querySelector('img') === retained.image,
      inactiveEagerImages: document.querySelectorAll('.archive-current-results[hidden] img[loading="eager"]').length,
      inactiveHighPriorityImages: document.querySelectorAll('.archive-current-results[hidden] img[fetchpriority="high"]').length
    };
  });
  assert.deepEqual(firstSwitchRetention.mountedModes,
    [...new Set([...previouslyMountedModes, 'movie'])].sort(),
    'A section switch should mount only the selected section while preserving every previously visited section.');
  assert.equal(firstSwitchRetention.activeMode, 'movie');
  assert.ok(firstSwitchRetention.retainedConnected && firstSwitchRetention.retainedHidden &&
    firstSwitchRetention.sameCard && firstSwitchRetention.sameImage,
    'Switching sections must preserve the previous section card and poster image DOM.');
  assert.equal(firstSwitchRetention.inactiveEagerImages, 0,
    'Hidden section grids must not issue eager poster image requests.');
  assert.equal(firstSwitchRetention.inactiveHighPriorityImages, 0,
    'Hidden section grids must not compete for high-priority poster downloads.');
  console.log(`Direct 2013 Series → Movies switch passed: ${firstMovieSwitchMs}ms; the visited Series grid was retained.`);
  const firstMovieYears = await page.locator('#sticky-dock .year-pill:not(.all-years)').evaluateAll(buttons =>
    buttons.map(button => button.querySelector('b')?.textContent?.trim() || '').filter(Boolean)
  );
  const nextMovieYear = firstMovieYears.find(value => value !== '2013');
  assert.ok(nextMovieYear, 'Movies must provide a year different from 2013.');
  const movieYearElapsed = await selectFastYear(nextMovieYear);
  console.log(`Cached movie year selection passed: ${movieYearElapsed}ms.`);

  await switchSectionWithYearSelected(2, 'Netflix · مسلسلات');
  await switchSectionWithYearSelected(3, 'Netflix · أفلام');
  await switchSectionWithYearSelected(4, 'الشعبية العالمية · أفلام', 0);
  await switchSectionWithYearSelected(4, 'الشعبية العالمية · مسلسلات', 1);
  await switchSectionWithYearSelected(0, 'المسلسلات');
  await switchSectionWithYearSelected(6, 'أفلام أخرى');
  await switchSectionWithYearSelected(0, 'المسلسلات');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const allSectionRetention = await page.evaluate(() => {
    const wrappers = [...document.querySelectorAll('.archive-current-results[data-archive-mode]')];
    const active = wrappers.find(wrapper => !wrapper.hidden);
    return {
      capturedModes: Object.keys(window.__archiveGridSnapshots || {}).sort(),
      mountedModes: wrappers.map(wrapper => wrapper.dataset.archiveMode).sort(),
      activeMode: active?.dataset.archiveMode || '',
      activeVisible: !!active && getComputedStyle(active).display !== 'none',
      inactiveSectionsHidden: wrappers.filter(wrapper => wrapper !== active).every(wrapper =>
        wrapper.hidden && wrapper.getAttribute('aria-hidden') === 'true'
      ),
      allSevenCurrentlyMounted: wrappers.length === 7
    };
  });
  assert.deepEqual(allSectionRetention.capturedModes,
    ['movie','netflix-movie','netflix-series','other-movies','popularity-movie','popularity-series','series'].sort());
  assert.deepEqual(allSectionRetention.mountedModes,
    ['movie','netflix-movie','netflix-series','other-movies','popularity-movie','popularity-series','series'].sort());
  assert.ok(allSectionRetention.activeMode === 'series' &&
    allSectionRetention.activeVisible && allSectionRetention.inactiveSectionsHidden &&
    allSectionRetention.allSevenCurrentlyMounted,
    `Repeated section navigation must leave all seven grids mounted and only the active section visible: ${JSON.stringify(allSectionRetention)}`);

  // Other Movies uses the same plain archive-tab treatment as Movies / Series.
  const otherMoviesTab = page.getByRole('button', { name: 'أفلام أخرى', exact: true });
  assert.equal(await otherMoviesTab.evaluate(button => button.classList.contains('recommendations-mode-button')), false,
    'Other Movies must use the standard archive tab style, not the special Game Night treatment.');
  const otherMoviesNavStarted = Date.now();
  await otherMoviesTab.click();
  await page.waitForFunction(() =>
    !!document.querySelector('.archive-current-results:not([hidden])[data-archive-mode="other-movies"]') &&
    document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true',
    null, { timeout: 5000 }
  );
  assert.ok(Date.now() - otherMoviesNavStarted < 1500,
    'Other Movies navigation should reveal its retained grid without a slow worker round-trip.');

  // Marking a recommendation as watched should update immediately, not rebuild
  // the archive's seven section bases in the background.
  const otherMoviesCard = page.locator('.archive-current-results[data-archive-mode="other-movies"] .poster-card:not([hidden])').first();
  await otherMoviesCard.waitFor({ state: 'visible', timeout: 10000 });
  const otherMoviesUid = await otherMoviesCard.getAttribute('data-record-id');
  assert.ok(otherMoviesUid, 'Other Movies cards need stable record IDs.');
  const otherMoviesWatchedButton = otherMoviesCard.locator('.watched-action');
  const otherMoviesInitialWatched = await otherMoviesWatchedButton.getAttribute('aria-pressed');
  const otherMoviesMarkStarted = Date.now();
  await otherMoviesWatchedButton.click();
  await page.waitForFunction(({ id, previous }) => {
    const button = document.querySelector(
      '.archive-current-results[data-archive-mode="other-movies"] .poster-card[data-record-id="' + id + '"] .watched-action'
    );
    return !!button && button.getAttribute('aria-pressed') !== previous;
  }, { id: otherMoviesUid, previous: otherMoviesInitialWatched }, { timeout: 3000 });
  assert.ok(Date.now() - otherMoviesMarkStarted < 1000,
    'Marking an Other Movies card watched should update locally in under one second.');
  const otherMoviesUpdatedWatched = await otherMoviesWatchedButton.getAttribute('aria-pressed');
  await otherMoviesWatchedButton.click();
  await page.waitForFunction(({ id, previous }) => {
    const button = document.querySelector(
      '.archive-current-results[data-archive-mode="other-movies"] .poster-card[data-record-id="' + id + '"] .watched-action'
    );
    return !!button && button.getAttribute('aria-pressed') === previous;
  }, { id: otherMoviesUid, previous: otherMoviesInitialWatched }, { timeout: 3000 });
  assert.equal(otherMoviesUpdatedWatched, otherMoviesInitialWatched === 'true' ? 'false' : 'true');

  // Game Night keeps its existing visual design; only its watch-state update
  // is optimized so the recommendation list changes without a full archive scan.
  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
  const gameNightTab = page.locator('.mode-tabs button.recommendations-mode-button');
  await gameNightTab.click();
  await page.locator('.recommendations-shell h1').waitFor({ state: 'visible', timeout: 10000 });
  const gameNightCard = page.locator('.recommendations-grid .poster-card').first();
  await gameNightCard.waitFor({ state: 'visible', timeout: 10000 });
  const gameNightUid = await gameNightCard.getAttribute('data-record-id');
  assert.ok(gameNightUid, 'Game Night cards need stable record IDs.');
  const gameNightMarkStarted = Date.now();
  await gameNightCard.locator('.watched-action').click();
  await page.waitForFunction(id =>
    !document.querySelector('.recommendations-grid .poster-card[data-record-id="' + id + '"]'),
    gameNightUid, { timeout: 3000 }
  );
  assert.ok(Date.now() - gameNightMarkStarted < 1000,
    'Marking a Game Night recommendation watched should immediately remove it from the unwatched list.');
  const gameNightWatchedTab = page.locator('.recommendations-watch-group button').nth(1);
  await gameNightWatchedTab.click();
  const gameNightWatchedCard = page.locator('.recommendations-grid .poster-card[data-record-id="' + gameNightUid + '"]');
  await gameNightWatchedCard.waitFor({ state: 'visible', timeout: 5000 });
  await gameNightWatchedCard.locator('.watched-action').click();
  await page.locator('.recommendations-watch-group button').nth(0).click();
  await page.locator('.recommendations-grid .poster-card[data-record-id="' + gameNightUid + '"]').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByRole('button', { name: 'المسلسلات', exact: true }).click();
  await page.waitForFunction(() =>
    !!document.querySelector('.archive-current-results:not([hidden])[data-archive-mode="series"]') &&
    document.querySelector('.recommendations-shell')?.hidden === true,
    null, { timeout: 5000 }
  );
  assert.ok(await page.locator('.recommendations-shell').count() === 1,
    'Game Night must remain mounted when another archive section is selected.');
  const retainedGameNight = await page.locator('.recommendations-shell').evaluate(node => ({
    connected: node.isConnected,
    hidden: node.hidden,
    heading: node.querySelector('h1')?.textContent?.trim() || ''
  }));
  assert.deepEqual(retainedGameNight, { connected: true, hidden: true, heading: 'Game Night' });
  const revisitStarted = Date.now();
  await page.locator('.mode-tabs button.recommendations-mode-button').click();
  await page.waitForFunction(() => document.querySelector('.recommendations-shell')?.hidden === false);
  assert.ok(Date.now() - revisitStarted < 1000,
    'Returning to a previously opened Game Night section should reveal the retained component immediately.');
  await page.getByRole('button', { name: 'المسلسلات', exact: true }).click();
  await page.waitForFunction(() =>
    !!document.querySelector('.archive-current-results:not([hidden])[data-archive-mode="series"]'),
    null, { timeout: 5000 }
  );
  console.log('Other Movies and Game Night navigation / watched marks update instantly without rebuilding cached section grids.');

  // Search is global even while another year / collection was selected.
  const search = page.locator('.global-search input');
  await search.fill('Peaky Blinders');
  await page.waitForFunction(() => {
    const cards = [...document.querySelectorAll('.archive-current-results:not([hidden]) .poster-card h2')];
    return cards.some(card => card.textContent?.toLowerCase().includes('peaky blinders'));
  }, null, { timeout: 10000 });
  const searchPosterNumbers = await page.evaluate(() =>
    [...document.querySelectorAll('.archive-current-results:not([hidden]) .results-grid .poster-card')].map((card, index) => ({
      expected: index + 1,
      actual: card.querySelector('.poster-rank')?.textContent?.trim() || ''
    }))
  );
  assert.ok(searchPosterNumbers.length > 0 && searchPosterNumbers.every(item =>
    item.actual === String(item.expected) && /^\d+$/.test(item.actual)
  ), `Global search grid numbering must also be continuously ascending: ${JSON.stringify(searchPosterNumbers)}`);
  const legacyPoster = page.locator('.archive-current-results:not([hidden]) .poster-card[data-record-id="ca-archive-series-2013-peaky-blinders"] .poster-link img').first();
  await legacyPoster.waitFor({ state: 'attached', timeout: 5000 });
  await page.waitForFunction(id => {
    const image = document.querySelector(`.archive-current-results:not([hidden]) .poster-card[data-record-id="${id}"] .poster-link img`);
    return !!image && image.complete && image.naturalWidth > 0 &&
      decodeURIComponent(image.src).includes('legacy-cache.jpg') &&
      new URL(image.currentSrc).hostname === 'images.metahub.space';
  }, 'ca-archive-series-2013-peaky-blinders', { timeout: 8000 });
  const legacyPosterSrc = decodeURIComponent(await legacyPoster.getAttribute('src') || '');
  const legacyPosterCurrentSrc = decodeURIComponent(await legacyPoster.evaluate(image => image.currentSrc));
  assert.ok(legacyPosterSrc.includes('legacy-cache.jpg'),
    'The inline snapshot must reuse the old cat-s1-p22 poster URL without fetching catalog.json.');
  assert.ok(legacyPosterCurrentSrc.includes('images.metahub.space') &&
    !legacyPosterCurrentSrc.includes('.workers.dev/image'),
    'A failed Worker poster URL must recover using the original CDN source, not retry the proxy srcset.');
  assert.ok((await legacyPoster.locator('xpath=ancestor::a[contains(@class,"poster-link")]').getAttribute('href') || '').startsWith('https://egydead.fyi/'),
    'Clicking a poster must open the EgyDead title search again.');
  console.log('Legacy cached poster URL restored directly from the embedded archive without a catalog request.');
  assert.equal(await page.locator('#sticky-dock .year-row').evaluate(element => getComputedStyle(element).display), 'none');
  await search.fill('');
  await page.locator('#sticky-dock .year-pill.all-years').click();
  // All matching results must already be present; scrolling never requests another page.
  await page.waitForFunction(() => {
    const section = document.querySelector('.archive-current-results:not([hidden])');
    const grid = section?.querySelector('.results-grid');
    const rendered = grid?.querySelectorAll('.poster-card:not([hidden])').length || 0;
    const expected = Number(document.querySelector('#archive-view .result-count b')?.textContent || 0);
    return expected > 0 && rendered === expected;
  }, null, { timeout: 10000 });
  console.log('Section tabs, global search, and year-filter independence passed.');

  // Favorites and watched use the exact legacy storage keys and values.
  const waitForVisibleSearchRecord = async (uid, title, maximumCount = Number(initial.records)) => {
    await page.waitForFunction(({ uid, title, maximumCount }) => {
      const input = document.querySelector('.global-search input');
      const grid = document.querySelector('.archive-current-results:not([hidden]) .results-grid');
      const count = Number(grid?.getAttribute('data-result-count') || 0);
      const card = grid?.querySelector('.poster-card[data-record-id="' + uid + '"]');
      return input?.value === title &&
        document.querySelector('#archive-view .results-heading h1')?.textContent?.trim() === 'نتائج البحث في كل المكتبة' &&
        document.querySelector('#archive-view')?.getAttribute('aria-busy') !== 'true' &&
        count > 0 && count < maximumCount &&
        !!card && !card.hidden && !card.closest('[hidden]');
    }, { uid, title, maximumCount }, { timeout: 10000 });
  };

  const recordId = await page.locator('.archive-current-results:not([hidden]) .poster-card').first().getAttribute('data-record-id');
  assert.ok(recordId, 'Every rendered poster needs a stable legacy-compatible record ID.');
  // Pin the card by ID: a positional locator could point at another record by the next action.
  const firstCard = page.locator(`.archive-current-results:not([hidden]) .poster-card[data-record-id="${recordId}"]`).first();
  await firstCard.locator('.favorite-action').click();
  await firstCard.locator('.watched-action').click();
  assert.equal(await firstCard.locator('.watched-action.active').count(), 1,
    'The watched control must keep its active state when selected.');
  assert.equal(await firstCard.locator('.poster-watched').count(), 0,
    'Marking an item as watched must not restore the removed poster check overlay.');
  const saved = await page.evaluate(() => ({
    favorites: JSON.parse(localStorage.getItem('cinema-archive-favorites-v1') || '[]'),
    watched: JSON.parse(localStorage.getItem('cinema-archive-watched-v1') || '[]')
  }));
  assert.ok(
    Array.isArray(saved.favorites) && saved.favorites.length > 0,
    'Favorite was not persisted as a non-empty array under the legacy key.'
  );
  assert.ok(
    Array.isArray(saved.watched) && saved.watched.length > 0,
    'Watched mark was not persisted as a non-empty array under the legacy key.'
  );

  assert.ok(saved.favorites.includes(recordId) && saved.watched.includes(recordId),
    `Marks must be saved for the clicked record ${recordId}: ${JSON.stringify(saved)}`);

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
  const restored = page.locator(`.archive-current-results:not([hidden]) .poster-card[data-record-id="${recordId}"]`).first();
  await restored.waitFor({ state: 'attached', timeout: 15000 });
  await page.waitForFunction(id => {
    const card = document.querySelector(`.archive-current-results:not([hidden]) .poster-card[data-record-id="${id}"]`);
    return !!card?.querySelector('.favorite-action.active') &&
      !!card?.querySelector('.watched-action.active');
  }, recordId, { timeout: 30000 });
  assert.equal(await restored.locator('.poster-watched').count(), 0,
    'A watched item must remain clean after reload with no poster overlay.');
  console.log('Favorites and watched status survived a reload without poster check overlays.');

  // The favorites collection must span all years and return to the previous year when closed.
  const previousYear = (await years.first().locator('b').innerText()).trim();
  await years.first().click();
  await waitForHeading(Number(previousYear));
  await page.locator('.my-list-button').click();
  await page.waitForFunction(() => document.querySelector('#sticky-dock .year-pill.all-years')?.classList.contains('active'));
  await page.waitForFunction(id =>
    !!document.querySelector(`.archive-current-results:not([hidden]) .poster-card[data-record-id="${id}"]`),
    recordId,
    { timeout: 7000 }
  );
  assert.ok(await restored.count(), 'Favorites must show saved works regardless of the previously selected year.');
  await page.locator('.my-list-button').click();
  await page.waitForFunction(value => {
    const active = document.querySelector('#sticky-dock .year-pill.active');
    return !!active && active.innerText.trim().startsWith(value);
  }, previousYear);
  await page.locator('#sticky-dock .year-pill.all-years').click();
  console.log('Favorites spans all years and restores the previous year on exit.');

  // Duplicate appearances share favorite and watched marks across the archive and Netflix.
  await search.fill('Peaky Blinders');
  await waitForVisibleSearchRecord('ca-archive-series-2013-peaky-blinders', 'Peaky Blinders');
  const archivePeaky = page.locator('.archive-current-results:not([hidden]) .poster-card[data-record-id="ca-archive-series-2013-peaky-blinders"]:not([hidden])').first();
  await archivePeaky.waitFor({ state: 'attached', timeout: 8000 });
  const peakyTwinIds = ['ca-archive-series-2013-peaky-blinders', 'ca-netflix-series-2013-peaky-blinders'];
  const previousPeakyMarks = await page.evaluate(ids => ({
    favorites: JSON.parse(localStorage.getItem('cinema-archive-favorites-v1') || '[]').filter(id => ids.includes(id)),
    watched: JSON.parse(localStorage.getItem('cinema-archive-watched-v1') || '[]').filter(id => ids.includes(id))
  }), peakyTwinIds);
  if (previousPeakyMarks.favorites.length) await archivePeaky.locator('.favorite-action').click();
  if (previousPeakyMarks.watched.length) await archivePeaky.locator('.watched-action').click();
  await page.waitForFunction(ids => {
    const favorites = JSON.parse(localStorage.getItem('cinema-archive-favorites-v1') || '[]');
    const watched = JSON.parse(localStorage.getItem('cinema-archive-watched-v1') || '[]');
    return !ids.some(id => favorites.includes(id) || watched.includes(id));
  }, peakyTwinIds, { timeout: 5000 });
  await archivePeaky.locator('.favorite-action').click();
  await archivePeaky.locator('.watched-action').click();
  let linkedMarks = await page.evaluate(() => ({
    favorites: JSON.parse(localStorage.getItem('cinema-archive-favorites-v1') || '[]'),
    watched: JSON.parse(localStorage.getItem('cinema-archive-watched-v1') || '[]')
  }));
  assert.ok(linkedMarks.favorites.includes('ca-netflix-series-2013-peaky-blinders'));
  assert.ok(linkedMarks.watched.includes('ca-netflix-series-2013-peaky-blinders'));
  await search.fill('');
  await page.getByRole('button', { name: /Netflix.*مسلسلات/ }).click();
  await search.fill('Peaky Blinders');
  await waitForVisibleSearchRecord('ca-netflix-series-2013-peaky-blinders', 'Peaky Blinders');
  const netflixPeaky = page.locator('.archive-current-results:not([hidden]) .poster-card[data-record-id="ca-netflix-series-2013-peaky-blinders"]:visible').first();
  await netflixPeaky.waitFor({ state: 'attached', timeout: 10000 });
  await page.waitForFunction(() => {
    const visible = [...document.querySelectorAll(
      '.archive-current-results:not([hidden]) .poster-card[data-record-id="ca-netflix-series-2013-peaky-blinders"]:not([hidden])'
    )].find(card => card.getClientRects().length > 0);
    return visible?.querySelector('.favorite-action')?.getAttribute('aria-pressed') === 'true' &&
      visible?.querySelector('.watched-action')?.getAttribute('aria-pressed') === 'true';
  }, null, { timeout: 7000 });
  assert.ok(await netflixPeaky.locator('.favorite-action[aria-pressed="true"]').count(),
    'The Netflix duplicate must expose its persisted favorite state semantically.');
  assert.ok(await netflixPeaky.locator('.watched-action[aria-pressed="true"]').count(),
    'The Netflix duplicate must expose its persisted watched state semantically.');
  // The archive-side toggle already persisted both shared IDs; seeing the
  // same active marks on Netflix verifies cross-section synchronization without
  // a second animated click while the filtered grid is being replaced.
  console.log('Duplicate archive / Netflix cards share one favorite and watched identity.');
  await search.fill('');

  // Clearing watched marks from Netflix must remove the matching archive duplicate too.
  const clearNetflixWatched = page.locator('.watch-filters button[aria-label="حذف علامات المشاهدة للقسم الحالي"]');
  await clearNetflixWatched.waitFor({ state: 'visible', timeout: 5000 });
  await clearNetflixWatched.click();
  assert.equal((await clearNetflixWatched.innerText()).trim(), 'اضغط للتأكيد');
  await clearNetflixWatched.click();
  await page.waitForFunction(() => {
    const watchedIds = JSON.parse(localStorage.getItem('cinema-archive-watched-v1') || '[]');
    return !watchedIds.includes('ca-archive-series-2013-peaky-blinders') &&
      !watchedIds.includes('ca-netflix-series-2013-peaky-blinders');
  }, null, { timeout: 5000 });

  await page.getByRole('button', { name: 'المسلسلات', exact: true }).click();
  await page.locator('#sticky-dock .year-pill.all-years').click();
  await restored.waitFor({ state: 'attached', timeout: 7000 });

  // Story dialog must open independently from poster delivery and close cleanly.
  await restored.locator('.story-action').click();
  await page.locator('dialog.synopsis-dialog[open]').waitFor({ state: 'visible', timeout: 7000 });
  assert.ok(await page.locator('dialog.synopsis-dialog h2').innerText());
  assert.ok(await page.locator('dialog.synopsis-dialog a[href*="imdb.com"]').count(),
    'The story dialog should contain a direct IMDb or exact-title search link.');
  const storyPoster = page.locator('dialog.synopsis-dialog .synopsis-poster-wrap');
  await storyPoster.waitFor({ state: 'visible', timeout: 5000 });
  assert.ok(await storyPoster.locator('.synopsis-poster, .synopsis-poster-fallback').count(),
    'The story dialog should restore the main work poster or its deliberate fallback.');
  const storySurface = page.locator('dialog.synopsis-dialog .synopsis-story');
  await storySurface.waitFor({ state: 'visible', timeout: 5000 });
  await page.locator('dialog.synopsis-dialog .synopsis-story .story-text, dialog.synopsis-dialog .synopsis-story .story-empty')
    .waitFor({ state: 'visible', timeout: 10000 });
  const storyReadingMetrics = await page.evaluate(() => {
    const section = document.querySelector('.synopsis-dialog .synopsis-story');
    const copy = section?.querySelector('.story-text, .story-empty');
    const sectionStyle = section ? getComputedStyle(section) : null;
    const copyStyle = copy ? getComputedStyle(copy) : null;
    const fontSize = Number.parseFloat(copyStyle?.fontSize || '0');
    const lineHeight = Number.parseFloat(copyStyle?.lineHeight || '0');
    const cardRect = section?.getBoundingClientRect();
    const copyRect = copy?.getBoundingClientRect();
    return {
      accent: sectionStyle?.borderInlineStartColor,
      fontSize,
      lineHeightRatio: fontSize > 0 ? lineHeight / fontSize : 0,
      cardWidth: cardRect?.width || 0,
      copyWidth: copyRect?.width || 0,
      widthRatio: cardRect?.width ? (copyRect?.width || 0) / cardRect.width : 0,
      cardPadding: Number.parseFloat(sectionStyle?.paddingInlineStart || '0'),
      cardRadius: Number.parseFloat(sectionStyle?.borderTopLeftRadius || '0'),
      scrollWidth: copy?.scrollWidth || 0,
      clientWidth: copy?.clientWidth || 0,
      textAlign: copyStyle?.textAlign,
      wordBreak: copyStyle?.wordBreak,
      isStoryText: !!copy?.classList.contains('story-text')
    };
  });
  assert.equal(storyReadingMetrics.accent, 'rgb(167, 134, 85)');
  const dialogWidth = await page.locator('dialog.synopsis-dialog').evaluate(el => el.getBoundingClientRect().width);
  assert.ok(dialogWidth <= 1440 / 2,
    `The desktop work dialog must not exceed half of the viewport: ${dialogWidth}px`);
  assert.ok(storyReadingMetrics.cardWidth >= 560 && storyReadingMetrics.cardPadding >= 12 &&
    storyReadingMetrics.cardRadius >= 10 && storyReadingMetrics.widthRatio >= 0.85 &&
    storyReadingMetrics.scrollWidth <= storyReadingMetrics.clientWidth &&
    storyReadingMetrics.textAlign === 'start' && storyReadingMetrics.wordBreak === 'normal',
    `The compact desktop story card should remain readable without wasted space: ${JSON.stringify(storyReadingMetrics)}`);
  assert.ok(
    (storyReadingMetrics.isStoryText
      ? storyReadingMetrics.fontSize >= 15 && storyReadingMetrics.fontSize <= 17
      : storyReadingMetrics.fontSize >= 13.5 && storyReadingMetrics.fontSize <= 14.5) &&
    storyReadingMetrics.lineHeightRatio >= 1.9,
    `Desktop story text should be comfortably readable, not undersized: ${JSON.stringify(storyReadingMetrics)}`
  );
  await page.setViewportSize({ width:390, height:844 });
  await page.waitForTimeout(100);
  const mobileStoryMetrics = await page.evaluate(() => {
    const section = document.querySelector('.synopsis-dialog .synopsis-story');
    const copy = section?.querySelector('.story-text, .story-empty');
    const sectionStyle = section ? getComputedStyle(section) : null;
    const style = copy ? getComputedStyle(copy) : null;
    const size = Number.parseFloat(style?.fontSize || '0');
    const line = Number.parseFloat(style?.lineHeight || '0');
    const cardWidth = section?.getBoundingClientRect().width || 0;
    const copyWidth = copy?.getBoundingClientRect().width || 0;
    return {
      fontSize: size,
      lineHeightRatio: size > 0 ? line / size : 0,
      cardWidth,
      widthRatio: cardWidth ? copyWidth / cardWidth : 0,
      cardPadding: Number.parseFloat(sectionStyle?.paddingInlineStart || '0'),
      scrollWidth: copy?.scrollWidth || 0,
      clientWidth: copy?.clientWidth || 0,
      isStoryText: !!copy?.classList.contains('story-text')
    };
  });
  assert.ok(
    (mobileStoryMetrics.isStoryText
      ? mobileStoryMetrics.fontSize >= 14 && mobileStoryMetrics.fontSize <= 14.8
      : mobileStoryMetrics.fontSize >= 12.8 && mobileStoryMetrics.fontSize <= 13.8) &&
    mobileStoryMetrics.lineHeightRatio >= 1.85 &&
    mobileStoryMetrics.widthRatio >= 0.82 &&
    mobileStoryMetrics.cardPadding >= 12 &&
    mobileStoryMetrics.scrollWidth <= mobileStoryMetrics.clientWidth,
    `Mobile story card should stay spacious and readable without horizontal overflow: ${JSON.stringify(mobileStoryMetrics)}`
  );
  await page.setViewportSize({ width:1440, height:980 });
  const quickFacts = page.locator('dialog.synopsis-dialog .synopsis-quick-info .detail-fact-cell');
  await quickFacts.first().waitFor({ state: 'visible', timeout: 7000 });
  assert.ok(await quickFacts.count() >= 2,
    'The story dialog should place the key work details directly under the title and poster.');
  const detailsToggle = page.locator('dialog.synopsis-dialog .detail-inline-toggle');
  if (await detailsToggle.count()) {
    const compactMetrics = await detailsToggle.evaluate(el => {
      const grid = el.closest('.detail-facts-unified');
      const cells = [...(grid?.querySelectorAll('.detail-fact-cell') || [])]
        .filter(item => item.getBoundingClientRect().width > 0);
      const button = el.getBoundingClientRect();
      const last = cells.at(-1)?.getBoundingClientRect();
      const style = getComputedStyle(grid);
      const columns = style.gridTemplateColumns.split(' ').length;
      const rect = element => {
        const box = element.getBoundingClientRect();
        const computed = getComputedStyle(element);
        return {
          className: element.className,
          display: computed.display,
          gridColumn: computed.gridColumn,
          gridRow: computed.gridRow,
          left: Math.round(box.left),
          top: Math.round(box.top),
          right: Math.round(box.right),
          bottom: Math.round(box.bottom),
          width: Math.round(box.width),
          height: Math.round(box.height)
        };
      };
      return {
        width: button.width,
        height: button.height,
        parentIsGrid: el.parentElement === grid,
        columns,
        gridAutoFlow: style.gridAutoFlow,
        gridTemplateColumns: style.gridTemplateColumns,
        visibleFacts: cells.length,
        facts: cells.map(rect),
        gridChildren: [...grid.children].map(rect),
        secondary: rect(grid.querySelector('.detail-secondary-details')),
        buttonRect: rect(el),
        hasOpenSlot: cells.length % columns !== 0,
        sharesFinalRow: !!last && button.top >= last.top - 1 && button.bottom <= last.bottom + 1,
        buttonIsPhysicallyLeft: !!last && button.right <= last.left + 1,
        followsLastFact: !!last && (cells.length % columns !== 0
          ? button.top >= last.top - 1 && button.bottom <= last.bottom + 1 && button.right <= last.left + 1
          : button.top >= last.bottom - 1),
        justifySelf: getComputedStyle(el).justifySelf
      };
    });
    assert.ok(
      compactMetrics.width > 0 &&
      compactMetrics.height <= 26 &&
      compactMetrics.parentIsGrid &&
      compactMetrics.followsLastFact &&
      compactMetrics.justifySelf === 'left' &&
      compactMetrics.gridAutoFlow.includes('dense'),
      `The compact disclosure must use the empty grid slot to the physical left of the last fact, not sit inside a fact or on its own row. ${JSON.stringify(compactMetrics)}`
    );
    await detailsToggle.click();
    const expandedDetails = page.locator('dialog.synopsis-dialog .detail-secondary-details .secondary-detail-cell');
    await expandedDetails.first().waitFor({ state: 'visible', timeout: 3000 });
    assert.ok(await expandedDetails.count() > 0,
      'The control should reveal additional facts inside the same technical grid.');
    const expandedMetrics = await detailsToggle.evaluate(el => {
      const grid = el.closest('.detail-facts-unified');
      const cells = [...(grid?.querySelectorAll('.detail-fact-cell') || [])]
        .filter(item => item.getBoundingClientRect().width > 0);
      const button = el.getBoundingClientRect();
      const last = cells.at(-1)?.getBoundingClientRect();
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const remainder = cells.length % columns;
      return {
        parentIsGrid: el.parentElement === grid,
        visibleFacts: cells.length,
        columns,
        remainder,
        lastCellIsAdditional: cells.at(-1)?.classList.contains('secondary-detail-cell') || false,
        sharesFinalRow: !!last && button.top >= last.top - 1 && button.bottom <= last.bottom + 1,
        buttonIsPhysicallyLeft: !!last && button.right <= last.left + 1,
        isNextRowOnlyWhenNoSlot: remainder === 0
          ? button.top >= last.bottom - 1
          : !!last && button.top >= last.top - 1 && button.bottom <= last.bottom + 1,
        justifySelf: getComputedStyle(el).justifySelf
      };
    });
    assert.ok(
      expandedMetrics.parentIsGrid &&
      expandedMetrics.lastCellIsAdditional &&
      expandedMetrics.isNextRowOnlyWhenNoSlot &&
      (expandedMetrics.remainder === 0 || expandedMetrics.buttonIsPhysicallyLeft) &&
      expandedMetrics.justifySelf === 'left',
      `When expanded, the control must follow the final additional fact and occupy its next free cell. ${JSON.stringify(expandedMetrics)}`
    );
    const unifiedGridMetrics = await page.locator('dialog.synopsis-dialog .detail-facts-unified').evaluate(grid => {
      const style = getComputedStyle(grid);
      const cells = [...grid.querySelectorAll('.detail-fact-cell')];
      const toggle = grid.querySelector('.detail-inline-toggle');
      const button = toggle?.getBoundingClientRect();
      const lastVisible = cells.filter(cell => cell.getBoundingClientRect().width > 0).at(-1);
      const lastRect = lastVisible?.getBoundingClientRect();
      const buttonRowMatchesLast = !!button && !!lastRect && button.top >= lastRect.top - 1 && button.bottom <= lastRect.bottom + 1;
      return {
        columnGap: Number.parseFloat(style.columnGap) || 0,
        rowGap: Number.parseFloat(style.rowGap) || 0,
        borderRadius: cells[0] ? getComputedStyle(cells[0]).borderRadius : '',
        buttonIsDirectGridItem: !!toggle && toggle.parentElement === grid,
        hasOpenSlot: cells.filter(cell => cell.getBoundingClientRect().width > 0).length %
          style.gridTemplateColumns.split(' ').length !== 0,
        buttonFillsAdjacentSlot: buttonRowMatchesLast && !!lastRect && button.right <= lastRect.left + 1,
        gridAutoFlow: style.gridAutoFlow
      };
    });
    assert.ok(
      unifiedGridMetrics.columnGap === 0 &&
      unifiedGridMetrics.rowGap === 0 &&
      unifiedGridMetrics.borderRadius === '0px' &&
      unifiedGridMetrics.buttonIsDirectGridItem &&
      (!unifiedGridMetrics.hasOpenSlot || unifiedGridMetrics.buttonFillsAdjacentSlot) &&
      unifiedGridMetrics.gridAutoFlow.includes('dense'),
      `Facts and the disclosure should form one continuous grid, with the control using a free grid slot. ${JSON.stringify(unifiedGridMetrics)}`
    );
    await detailsToggle.click();
    assert.equal(await expandedDetails.first().isVisible(), false,
      'The disclosure should collapse all additional facts.');
    const breakpointResults = [];
    const expandedBreakpointResults = [];
    for (const viewport of [{ width: 1440, height: 980 }, { width: 768, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      breakpointResults.push(await detailsToggle.evaluate(el => {
        const grid = el.closest('.detail-facts-unified');
        const cells = [...(grid?.querySelectorAll('.detail-fact-cell') || [])]
          .filter(item => item.getBoundingClientRect().width > 0);
        const button = el.getBoundingClientRect();
        const last = cells.at(-1)?.getBoundingClientRect();
        const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        const hasOpenSlot = cells.length % columns !== 0;
        return {
          isDirectGridItem: el.parentElement === grid,
          sharesFinalRow: !!last && button.top >= last.top - 1 && button.bottom <= last.bottom + 1,
          buttonIsPhysicallyLeft: !!last && button.right <= last.left + 1,
          followsLastFact: !!last && (hasOpenSlot
            ? button.top >= last.top - 1 && button.bottom <= last.bottom + 1 && button.right <= last.left + 1
            : button.top >= last.bottom - 1)
        };
      }));
      await detailsToggle.click();
      await expandedDetails.first().waitFor({ state: 'visible', timeout: 3000 });
      expandedBreakpointResults.push(await detailsToggle.evaluate(el => {
        const grid = el.closest('.detail-facts-unified');
        const cells = [...(grid?.querySelectorAll('.detail-fact-cell') || [])]
          .filter(item => item.getBoundingClientRect().width > 0);
        const button = el.getBoundingClientRect();
        const last = cells.at(-1)?.getBoundingClientRect();
        const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        return {
          isDirectGridItem: el.parentElement === grid,
          lastCellIsAdditional: cells.at(-1)?.classList.contains('secondary-detail-cell') || false,
          sharesFinalRow: !!last && button.top >= last.top - 1 && button.bottom <= last.bottom + 1,
          buttonIsPhysicallyLeft: !!last && button.right <= last.left + 1,
          hasOpenSlot: cells.length % columns !== 0
        };
      }));
      await detailsToggle.click();
      assert.equal(await expandedDetails.first().isVisible(), false,
        'The disclosure should return to its compact grid position after collapsing at every viewport size.');
    }
    assert.ok(
      breakpointResults.every(item => item.isDirectGridItem && item.followsLastFact),
      `The collapsed disclosure must fill the free slot to the left of the final fact on desktop, tablet, and mobile. ${JSON.stringify(breakpointResults)}`
    );
    assert.ok(
      expandedBreakpointResults.every(item => item.isDirectGridItem && item.lastCellIsAdditional &&
        (!item.hasOpenSlot || (item.sharesFinalRow && item.buttonIsPhysicallyLeft))),
      `The expanded disclosure must use the next free slot beside the final additional fact on desktop, tablet, and mobile. ${JSON.stringify(expandedBreakpointResults)}`
    );
    await page.setViewportSize({ width: 1440, height: 980 });
  }
  const awardsCard = page.locator('dialog.synopsis-dialog .synopsis-awards');
  if (await awardsCard.count()) {
    await awardsCard.first().waitFor({ state: 'visible', timeout: 3000 });
    const awardMetrics = awardsCard.locator('.awards-metric');
    if (await awardMetrics.count()) {
      assert.equal(await awardMetrics.count(), 3,
        'Available award data should render the three compact Oscar/other-award summary metrics.');
      assert.ok(await awardsCard.locator('.awards-footnote').count(),
        'Award figures should include a definition/source note.');
    }
    assert.equal(await awardsCard.evaluate(el => el.scrollWidth <= el.clientWidth), true,
      'The responsive awards section should not overflow horizontally.');
  }
  const related = page.locator('dialog.synopsis-dialog .related-item-button').first();
  if (await related.count()) {
    assert.ok(await related.locator('.related-item-poster').count(),
      'Related work cards should include a poster frame.');
    const relatedTitle = (await related.locator('.related-item-title').innerText()).trim();
    await related.click();
    await page.waitForFunction(title =>
      document.querySelector('dialog.synopsis-dialog h2')?.textContent?.trim() === title,
      relatedTitle,
      { timeout: 7000 }
    );
    console.log('Related-work navigation opened the matching story dialog.');
  }
  await page.locator('dialog.synopsis-dialog .modal-close').click();
  await page.locator('dialog.synopsis-dialog[open]').waitFor({ state: 'detached', timeout: 5000 });
  console.log('Synopsis dialog, IMDb link, and close passed.');

  console.log('Watched cleanup confirmation clears shared archive / Netflix duplicates.');

  // Personal favorites and watch history remain local; only their optional
  // JSON export/import controls have been removed from the interface.
  assert.equal(await page.locator('.user-backup-actions').count(), 0,
    'The user backup and restore controls must not be rendered.');
  assert.equal(await page.locator('input[aria-label="اختيار نسخة CINÉMA ARCHIVE الاحتياطية"]').count(), 0,
    'The hidden backup file picker must also be removed.');

  // ZIP export is generated in a worker-friendly streaming path and includes its audit manifests.
  const downloadPromise = page.waitForEvent('download');
  await page.locator('.sort-export-button').click();
  const archiveDownload = await downloadPromise;
  assert.equal(archiveDownload.suggestedFilename(), 'Cinema_Archive_Posters_2013_2026.zip');
  const archivePath = await archiveDownload.path();
  assert.ok(archivePath);
  const zipContents = unzipSync(new Uint8Array(await readFile(archivePath)));
  assert.ok(zipContents['MANIFEST.csv'], 'ZIP must include MANIFEST.csv');
  assert.ok(zipContents['MANIFEST.json'], 'ZIP must include MANIFEST.json');
  assert.ok(zipContents['MISSING.csv'], 'ZIP must include MISSING.csv');
  assert.ok(Object.keys(zipContents).some(name => /^(Movies|Series)\//.test(name)),
    'ZIP must include at least one poster file.');
  await page.waitForFunction(() => document.querySelector('.archive-export-message')?.textContent?.includes('اكتمل الأرشيف'), null, { timeout: 10000 });
  console.log('Poster ZIP export and all three manifest files passed.');

  // Returning to the same underlying archive mode must also leave Game Night.
  await page.getByRole('button', { name: 'المسلسلات', exact: true }).click();
  await page.waitForFunction(() => !!document.querySelector(
    '.archive-current-results:not([hidden])[data-archive-mode="series"]'
  ), null, { timeout: 5000 });

  // Game Night is an independent archive section and must survive a full reload.
  // The export can leave the page scrolled near the bottom, where the sticky dock
  // may be tucked away; bring the dock back before interacting with its tab.
  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
  const gameNightReloadTab = page.locator('.mode-tabs button.recommendations-mode-button:not(.other-movies-mode-button)');
  await gameNightReloadTab.waitFor({ state: 'visible', timeout: 5000 });
  await gameNightReloadTab.click();
  await page.locator('.recommendations-shell h1').waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForFunction(() => new URL(location.href).hash.includes('gn=1'), null, { timeout: 5000 });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.locator('.recommendations-shell h1').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForFunction(() =>
    document.querySelector('.recommendations-mode-button[aria-pressed="true"]')?.textContent?.trim() === 'Game Night' &&
    new URL(location.href).hash.includes('gn=1'),
    null,
    { timeout: 10000 }
  );
  const restoredGameNight = await page.evaluate(() => ({
    heading: document.querySelector('.recommendations-shell h1')?.textContent?.trim() || '',
    activeButton: [...document.querySelectorAll('.mode-tabs button')]
      .find(button => button.textContent?.trim() === 'Game Night')?.getAttribute('aria-pressed') || '',
    hash: location.hash
  }));
  assert.equal(restoredGameNight.heading, 'Game Night');
  assert.equal(restoredGameNight.activeButton, 'true');
  assert.ok(restoredGameNight.hash.includes('gn=1'),
    `Game Night route must remain selected after reload: ${JSON.stringify(restoredGameNight)}`);
  console.log('Game Night section and active navigation survive a full page reload.');

  // The same-mode tab click must clear the independent Game Night route flag.
  await page.getByRole('button', { name: 'المسلسلات', exact: true }).click();
  await page.waitForFunction(() => {
    const recommendations = document.querySelector('.recommendations-shell');
    return !new URL(location.href).hash.includes('gn=1') &&
      !!recommendations?.isConnected && recommendations.hidden === true &&
      !!document.querySelector('.archive-current-results:not([hidden])[data-archive-mode="series"]');
  }, null, { timeout: 10000 });
  console.log('Switching from Game Night back to the same underlying archive section clears its route flag.');

  await page.waitForTimeout(800);
  const browserMetrics = await page.evaluate(() => ({
    cls: window.__cinemaMetrics.cls,
    longTaskMs: window.__cinemaMetrics.longTaskMs,
    maxLongTaskMs: window.__cinemaMetrics.maxLongTaskMs,
    layoutShifts: window.__cinemaMetrics.layoutShifts,
    usedHeapBytes: performance.memory?.usedJSHeapSize ?? null
  }));
  console.log('Browser stability and resource diagnostics: ' + JSON.stringify(browserMetrics));
  assert.ok(browserMetrics.cls < 0.1,
    `Cumulative layout shift should remain below the "good" 0.1 budget: ${browserMetrics.cls.toFixed(3)}`);
  assert.deepEqual(pageErrors, [], `Browser runtime errors: ${pageErrors.join(' | ')}`);

  console.log('Svelte browser smoke tests passed.');

  // Report the real production first-load transfer budget (raw and compressed)
  // separately from poster prewarming, which is measured against the live Worker below.
  const html = await readFile(resolve(root, 'index.html'), 'utf8');
  const activeAssetPaths = new Set(['index.html', 'sw.js', 'data/catalog.json']);
  for (const match of html.matchAll(/<script[^>]+src="\/cinema-archive\/([^"?]+)"|<link[^>]+href="\/cinema-archive\/([^"?]+)"/g)) {
    const relative = match[1] || match[2];
    if (relative && (relative.startsWith('assets/') && /\.(?:js|css)$/.test(relative))) activeAssetPaths.add(relative);
  }
  const assetNames = await readdir(resolve(root, 'assets'));
  const searchWorker = assetNames.find(name => /^search\.worker-.*\.js$/.test(name));
  if (searchWorker) activeAssetPaths.add('assets/' + searchWorker);
  const firstLoadAssets = [];
  for (const relative of activeAssetPaths) {
    try {
      const bytes = await readFile(resolve(root, relative));
      firstLoadAssets.push({
        path: relative,
        rawBytes: bytes.byteLength,
        gzipBytes: gzipSync(bytes, { level: 6 }).byteLength,
        brotliBytes: brotliCompressSync(bytes).byteLength
      });
    } catch {}
  }
  const firstLoadTotals = firstLoadAssets.reduce((sum, asset) => ({
    rawBytes: sum.rawBytes + asset.rawBytes,
    gzipBytes: sum.gzipBytes + asset.gzipBytes,
    brotliBytes: sum.brotliBytes + asset.brotliBytes
  }), { rawBytes: 0, gzipBytes: 0, brotliBytes: 0 });
  console.log('First-load app payload budget (excluding posters and optional synopsis): ' +
    JSON.stringify({
      files: firstLoadAssets,
      totals: firstLoadTotals,
      rawMiB: Number((firstLoadTotals.rawBytes / 1048576).toFixed(3)),
      gzipMiB: Number((firstLoadTotals.gzipBytes / 1048576).toFixed(3)),
      brotliMiB: Number((firstLoadTotals.brotliBytes / 1048576).toFixed(3))
    }));


  // Probe the deployed Cloudflare image Worker against a real known poster URL.
  // This is diagnostic (not a hard gate) because third-party availability can vary.
  const liveWorkerUrl = new URL('/image', workerConfig.baseUrl);
  liveWorkerUrl.searchParams.set('url', 'https://images.metahub.space/poster/small/tt2442560/img');
  liveWorkerUrl.searchParams.set('size', 'card');
  liveWorkerUrl.searchParams.set('format', 'webp');
  const liveWorkerAbort = new AbortController();
  const liveWorkerTimer = setTimeout(() => liveWorkerAbort.abort(), 15000);
  try {
    const liveWorkerResponse = await fetch(liveWorkerUrl, {
      headers: {
        Origin: 'https://islamadel206.github.io',
        Accept: 'image/avif,image/webp,image/*,*/*;q=0.8'
      },
      signal: liveWorkerAbort.signal
    });
    const liveWorkerType = liveWorkerResponse.headers.get('content-type') || '';
    const liveWorkerBytes = await liveWorkerResponse.arrayBuffer();
    const liveWorkerResult = {
      status: liveWorkerResponse.status,
      contentType: liveWorkerType,
      bytes: liveWorkerBytes.byteLength,
      corsOrigin: liveWorkerResponse.headers.get('access-control-allow-origin'),
      cacheControl: liveWorkerResponse.headers.get('cache-control'),
      passed: liveWorkerResponse.ok && liveWorkerType.split(';')[0].trim().toLowerCase() === 'image/webp' &&
        liveWorkerBytes.byteLength > 500 &&
        liveWorkerResponse.headers.get('access-control-allow-origin') === 'https://islamadel206.github.io'
    };
    console.log('Live Cloudflare image Worker probe: ' + JSON.stringify(liveWorkerResult));

    // Sample 24 evenly spaced unique poster URLs so first-visit background
    // prewarming can be estimated from real transformed image response bodies.
    const posterManifest = JSON.parse(await readFile(resolve('assets/data/posters.json'), 'utf8'));
    const uniquePosterSources = [...new Set(Object.values(posterManifest.posters || {})
      .map(poster => poster?.u).filter(Boolean))];
    const sampleCount = Math.min(24, uniquePosterSources.length);
    const posterSample = Array.from({ length: sampleCount }, (_, index) =>
      uniquePosterSources[Math.round(index * (uniquePosterSources.length - 1) / Math.max(1, sampleCount - 1))]
    );
    const posterBytes = [];
    const posterFailures = [];
    for (let start = 0; start < posterSample.length; start += 4) {
      const batch = posterSample.slice(start, start + 4);
      const results = await Promise.all(batch.map(async source => {
        const url = new URL('/image', workerConfig.baseUrl);
        url.searchParams.set('url', source);
        url.searchParams.set('size', 'card');
        url.searchParams.set('format', 'webp');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const response = await fetch(url, {
            headers: { Origin: 'https://islamadel206.github.io', Accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
            signal: controller.signal
          });
          const contentType = response.headers.get('content-type') || '';
          const bytes = await response.arrayBuffer();
          if (!response.ok || contentType.split(';')[0].trim().toLowerCase() !== 'image/webp' || bytes.byteLength === 0) {
            return { error: 'HTTP ' + response.status + ' ' + contentType };
          }
          return { bytes: bytes.byteLength, type: contentType };
        } catch (error) {
          return { error: error instanceof Error ? error.message : String(error) };
        } finally {
          clearTimeout(timer);
        }
      }));
      for (const result of results) {
        if (result.bytes) posterBytes.push(result.bytes);
        else posterFailures.push(result.error);
      }
    }
    if (posterBytes.length) {
      const sorted = [...posterBytes].sort((a, b) => a - b);
      const sum = posterBytes.reduce((total, bytes) => total + bytes, 0);
      const average = sum / posterBytes.length;
      const median = sorted[Math.floor(sorted.length / 2)];
      const p90 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)];
      const estimatedAllCardsBytes = average * uniquePosterSources.length;
      console.log('Live poster prewarm payload estimate (card images only): ' + JSON.stringify({
        uniquePosterUrls: uniquePosterSources.length,
        sampleCount: posterSample.length,
        successfulSamples: posterBytes.length,
        failedSamples: posterFailures.length,
        sampleMinKiB: Number((sorted[0] / 1024).toFixed(1)),
        sampleAverageKiB: Number((average / 1024).toFixed(1)),
        sampleMedianKiB: Number((median / 1024).toFixed(1)),
        sampleP90KiB: Number((p90 / 1024).toFixed(1)),
        estimatedAllCardsMiB: Number((estimatedAllCardsBytes / 1048576).toFixed(2)),
        estimatedAllCardsMB: Number((estimatedAllCardsBytes / 1000000).toFixed(2)),
        note: 'Estimate from a small evenly spaced sample; actual bytes vary by image and selected resolution.'
      }));
    } else {
      console.log('Live poster prewarm payload estimate unavailable: ' + JSON.stringify(posterFailures));
    }
  } catch (error) {
    console.log('Live Cloudflare image Worker probe unavailable: ' +
      (error instanceof Error ? error.message : String(error)));
  } finally {
    clearTimeout(liveWorkerTimer);
  }

  // Check whether the deployed static catalog supports a body-free 304 revalidation.
  try {
    const catalogUrl = 'https://islamadel206.github.io/cinema-archive/data/catalog.json?v=cache-audit';
    const catalogHead = await fetch(catalogUrl, { method: 'HEAD' });
    const etag = catalogHead.headers.get('etag');
    const conditional = etag
      ? await fetch(catalogUrl, { headers: { 'If-None-Match': etag } })
      : null;
    const conditionalBodyBytes = conditional ? (await conditional.arrayBuffer()).byteLength : null;
    console.log('Live catalog cache revalidation: ' + JSON.stringify({
      headStatus: catalogHead.status,
      etagPresent: !!etag,
      cacheControl: catalogHead.headers.get('cache-control'),
      contentLength: catalogHead.headers.get('content-length'),
      contentEncoding: catalogHead.headers.get('content-encoding'),
      conditionalStatus: conditional?.status ?? null,
      conditionalBodyBytes
    }));
  } catch (error) {
    console.log('Live catalog cache revalidation unavailable: ' +
      (error instanceof Error ? error.message : String(error)));
  }
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
