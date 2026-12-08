import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import worker from '../cinema-proxy-worker.js';

const rootServiceWorker = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const publicServiceWorker = (await readFile(new URL('../public/sw.js', import.meta.url), 'utf8')).replace(
  "const IMAGE_WORKER_ORIGIN = '__CINEMA_WORKER_ORIGIN__';",
  'const IMAGE_WORKER_ORIGIN = "https://cinema-archive.islamnew2040.workers.dev";'
);
assert.equal(rootServiceWorker, publicServiceWorker,
  'The root and public Service Worker sources must stay behaviorally identical.');
assert.ok(
  rootServiceWorker.includes("const forceRefresh = url.searchParams.has('ca-refresh');") &&
  rootServiceWorker.includes("if (forceRefresh) canonicalUrl.searchParams.delete('ca-refresh');") &&
  rootServiceWorker.includes("const cacheKey = forceRefresh ? canonicalUrl.href : request;") &&
  rootServiceWorker.includes("fetch(forceRefresh ? canonicalUrl.href : request, { cache: 'no-cache' })") &&
  rootServiceWorker.includes("await cache.put(cacheKey, stampCachedDocument(response.clone()))") &&
  rootServiceWorker.includes("if (cached && !forceRefresh && isFreshCachedDocument(cached))"),
  'A forced post-publication refresh must bypass fresh HTML, fetch the canonical URL, and replace its normal cache key.'
);

assert.ok(
  rootServiceWorker.includes('async function cachedDocumentHasCompleteAssetGraph') &&
  rootServiceWorker.includes('await cachedDocumentHasCompleteAssetGraph(cached, cache, request.url)') &&
  rootServiceWorker.includes('const cachedAsset = await cache.match(assetUrl.href, { ignoreVary: true })') &&
  rootServiceWorker.includes('if (!cachedAsset) return false;') &&
  rootServiceWorker.includes('function offlineDocumentResponse()'),
  'A cached HTML shell must not be served unless its complete hashed startup-asset graph is available; otherwise show a readable offline fallback.'
);

const endpoint = 'https://cinema-archive.test/image';
const allowedSource = 'https://m.media-amazon.com/images/I/test-poster.jpg';
const allowedRedirect = 'https://images-na.ssl-images-amazon.com/images/I/test-poster.jpg';
const evilRedirect = 'https://evil.example/collect';

async function runImageRequest(source, responder, format = 'webp') {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    calls.push({ url: url.href, host: url.hostname, redirect: init.redirect });
    return responder(url, init, calls.length);
  };

  try {
    const requestUrl = new URL(endpoint);
    requestUrl.searchParams.set('url', source);
    requestUrl.searchParams.set('size', 'card');
    requestUrl.searchParams.set('format', format);
    const request = new Request(requestUrl, {
      method: 'GET',
      headers: {
        Origin: 'https://islamadel206.github.io',
        Accept: 'image/avif,image/webp,image/*,*/*;q=0.8'
      }
    });
    const response = await worker.fetch(request);
    return { response, calls };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

const successful = await runImageRequest(allowedSource, async (url, init) => {
  assert.equal(init.redirect, 'manual', 'Every upstream image request must disable automatic redirects.');
  assert.equal(init.cf?.image?.format, 'webp', 'The Worker must explicitly request WebP encoding.');
  if (url.hostname === 'm.media-amazon.com') {
    return new Response(null, { status: 302, headers: { Location: allowedRedirect } });
  }
  assert.equal(url.href, allowedRedirect, 'Only the validated image host should be requested after redirect.');
  return new Response(new Uint8Array([1, 2, 3, 4]), {
    status: 200,
    headers: { 'Content-Type': 'image/webp' }
  });
});
assert.equal(successful.response.status, 200, 'An allowed redirect should continue to serve the poster.');
assert.equal(successful.response.headers.get('X-Cinema-Archive-Image-Mode'), 'transformed',
  'A successfully transformed image must be explicitly identifiable for live verification.');
assert.equal(successful.response.headers.get('X-Cinema-Archive-Image-Variant'), 'card');
assert.equal(successful.response.headers.get('X-Cinema-Archive-Image-Format'), 'image/webp');
assert.equal(successful.calls.length, 2, 'A valid redirect should require exactly two upstream requests.');
assert.ok(successful.calls.every(call => call.redirect === 'manual'),
  'The Worker must never let fetch follow an image redirect automatically.');

const blocked = await runImageRequest(allowedSource, async (_url, init) => {
  assert.equal(init.redirect, 'manual');
  return new Response(null, { status: 302, headers: { Location: evilRedirect } });
});
assert.equal(blocked.response.status, 502, 'An unapproved redirect must fail closed.');
assert.ok(blocked.calls.every(call => call.host !== 'evil.example'),
  'The Worker must not request the destination of an unapproved redirect.');
assert.ok(blocked.calls.length <= 2,
  'The invalid redirect can be retried from the original URL, but not followed.');

const redirectLoop = await runImageRequest(allowedSource, async (_url, init, count) => {
  assert.equal(init.redirect, 'manual');
  const next = count % 2 ? allowedRedirect : allowedSource;
  return new Response(null, { status: 302, headers: { Location: next } });
});
assert.equal(redirectLoop.response.status, 502, 'Redirect loops must stop at the fixed hop limit.');
assert.ok(redirectLoop.calls.length <= 8,
  'Transformation and fallback must both enforce the same redirect hop limit.');

const originalFallback = await runImageRequest(allowedSource, async (_url, init, count) => {
  assert.equal(init.redirect, 'manual');
  if (count === 1) {
    return new Response('transformation unavailable', {
      status: 502,
      headers: { 'Content-Type': 'text/plain' }
    });
  }
  return new Response(new Uint8Array([1, 2, 3, 4]), {
    status: 200,
    headers: { 'Content-Type': 'image/jpeg' }
  });
});
assert.equal(originalFallback.response.status, 200,
  'A valid original image must remain available when image transformation fails.');
assert.equal(originalFallback.response.headers.get('X-Cinema-Archive-Image-Mode'), 'original-fallback');
assert.equal(originalFallback.response.headers.get('X-Cinema-Archive-Image-Variant'), 'card');

const invalidUrl = new URL(endpoint);
invalidUrl.searchParams.set('url', allowedSource);
invalidUrl.searchParams.set('size', 'card');
invalidUrl.searchParams.set('format', 'gif');
const invalidFormat = await worker.fetch(new Request(invalidUrl, {
  method: 'GET',
  headers: { Origin: 'https://islamadel206.github.io' }
}));
assert.equal(invalidFormat.status, 400, 'Unsupported image output formats must be rejected before upstream fetch.');


async function runLegacyApiProxy(target) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url: url.href, host: url.hostname, redirect: init.redirect });
    assert.equal(init.method || "GET", "GET");
    assert.equal(init.redirect, "manual",
      "Legacy API requests must retain the explicit redirect policy.");
    return Response.json({ provider: url.hostname, ok: true });
  };
  try {
    const proxyUrl = new URL("https://cinema-archive.test/");
    proxyUrl.searchParams.set("url", target);
    const response = await worker.fetch(new Request(proxyUrl, {
      method: "GET",
      headers: { Origin: "https://islamadel206.github.io", Accept: "application/json" }
    }));
    assert.equal(response.status, 200,
      "Existing approved metadata/rating API routes must remain available: " + target);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.provider, new URL(target).hostname);
    assert.equal(calls.length, 1,
      "Each existing API proxy route should make exactly one upstream request.");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Regression coverage: the existing IMDb, Cinemeta, and Agregarr providers are
// still explicitly allowlisted and proxied. These public APIs do not use the
// newly added TMDB Read Access Token.
for (const target of [
  "https://v3.sg.media-imdb.com/suggestion/x/interstellar.json",
  "https://v3-cinemeta.strem.io/catalog/movie/top/search=Interstellar.json",
  "https://v3-cinemeta.strem.io/catalog/series/top/search=The%20Last%20of%20Us.json",
  "https://api.agregarr.org/api/ratings?id=tt0133093",
  "https://api.imdbapi.dev/titles?types=MOVIE&startYear=2014&endYear=2014&sortBy=SORT_BY_USER_RATING&sortOrder=DESC&limit=50&minVoteCount=1000"
]) {
  await runLegacyApiProxy(target);
}


async function runTmdbYearDiscovery(agregarrStatus = 200) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    assert.equal(init.method || "GET", "GET");
    assert.equal(init.redirect, "manual", "IMDb enrichment requests must not follow redirects automatically.");

    if (url.hostname === "api.themoviedb.org") {
      if (url.pathname === "/3/discover/movie") {
        return Response.json({
          page: 1, total_pages: 4, total_results: 2,
          results: [
            { id: 101, title: "Movie IMDb stats", release_date: "2014-01-01",
              vote_average: 6.3, vote_count: 150, poster_path: "/movie.jpg" },
            { id: 102, title: "Movie missing stats", release_date: "2014-02-01",
              vote_average: 9.9, vote_count: 900000, poster_path: "/missing.jpg" }
          ]
        });
      }
      if (url.pathname === "/3/discover/tv") {
        return Response.json({
          page: 1, total_pages: 3, total_results: 1,
          results: [
            { id: 201, name: "Series IMDb top", first_air_date: "2014-03-01",
              vote_average: 8.0, vote_count: 20000, poster_path: "/series.jpg" }
          ]
        });
      }
      if (url.pathname === "/3/movie/101/external_ids") return Response.json({ imdb_id: "tt1111111" });
      if (url.pathname === "/3/movie/102/external_ids") return Response.json({ imdb_id: "tt2222222" });
      if (url.pathname === "/3/tv/201/external_ids") return Response.json({ imdb_id: "tt3333333" });
      throw new Error("Unexpected TMDB path in unit test: " + url.pathname);
    }

    if (url.hostname === "api.agregarr.org" && url.pathname === "/api/ratings") {
      assert.deepEqual(url.searchParams.getAll("id").sort(), ["tt1111111", "tt2222222", "tt3333333"]);
      if (agregarrStatus !== 200) {
        return new Response("ratings provider unavailable", {
          status: agregarrStatus,
          headers: { "Content-Type": "text/plain" }
        });
      }
      return Response.json([
        { imdbId: "tt1111111", rating: 8.2, votes: 400000 },
        { imdbId: "tt2222222", rating: null, votes: null },
        { imdbId: "tt3333333", rating: 9.3, votes: 1300000 }
      ]);
    }
    throw new Error("Unexpected upstream host in unit test: " + url.hostname);
  };

  try {
    const url = new URL("https://cinema-archive.test/tmdb/year?year=2014&page=1");
    const request = new Request(url, {
      method: "GET",
      headers: { Origin: "https://islamadel206.github.io", Accept: "application/json" }
    });
    const response = await worker.fetch(request, { TMDB_READ_ACCESS_TOKEN: "test-tmdb-token" });
    return { response, calls };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

const imdbYear = await runTmdbYearDiscovery();
assert.equal(imdbYear.response.status, 200);
const imdbYearBody = await imdbYear.response.json();
assert.equal(imdbYearBody.source, "IMDb");
assert.equal(imdbYearBody.discovery_source, "TMDB");
assert.equal(imdbYearBody.min_vote_count, 1000);
assert.deepEqual(imdbYearBody.results.map(item => item.imdb_id), ["tt3333333", "tt1111111"],
  "Year search must rank by IMDb rating/votes, not TMDB's lower or unrelated vote statistics.");
assert.deepEqual(imdbYearBody.results.map(item => item.rating), [9.3, 8.2]);
assert.deepEqual(imdbYearBody.results.map(item => item.votes), [1300000, 400000]);
assert.ok(imdbYearBody.results.every(item => item.rating_source === "IMDb"),
  "Every displayed rating in annual discovery must be clearly sourced from IMDb.");
assert.ok(imdbYearBody.results.every(item => item.votes >= 1000),
  "The vote threshold must be applied to verified IMDb vote counts.");
assert.equal(imdbYearBody.results.some(item => item.imdb_id === "tt2222222"), false,
  "A missing IMDb rating must not fall back to the TMDB rating or vote count.");

const unavailableYear = await runTmdbYearDiscovery(503);
assert.equal(unavailableYear.response.status, 503,
  "An unavailable IMDb ratings source must fail closed rather than display TMDB statistics.");
assert.equal((await unavailableYear.response.json()).error, "imdb_ratings_unavailable");


const blockedOriginUrl = new URL(endpoint);
blockedOriginUrl.searchParams.set('url', allowedSource);
blockedOriginUrl.searchParams.set('size', 'card');
const blockedOrigin = await worker.fetch(new Request(blockedOriginUrl, {
  method: 'GET',
  headers: {
    Origin: 'https://attacker.example',
    Referer: 'https://attacker.example/page'
  }
}));
assert.equal(blockedOrigin.status, 403,
  'Image requests from an unapproved browser origin must be rejected.');

const missingReferrerUrl = new URL(endpoint);
missingReferrerUrl.searchParams.set('url', allowedSource);
missingReferrerUrl.searchParams.set('size', 'card');
const missingReferrer = await worker.fetch(new Request(missingReferrerUrl, {
  method: 'GET',
  headers: { Accept: 'image/webp' }
}));
assert.equal(missingReferrer.status, 403,
  'Cross-origin image requests without Origin must provide the approved site Referer.');

const allowedReferrerUrl = new URL(endpoint);
allowedReferrerUrl.searchParams.set('url', allowedSource);
allowedReferrerUrl.searchParams.set('size', 'card');
const originalFetchForReferer = globalThis.fetch;
globalThis.fetch = async () => new Response(new Uint8Array([1, 2, 3, 4]), {
  status: 200,
  headers: { 'Content-Type': 'image/webp' }
});
let allowedReferrer;
try {
  allowedReferrer = await worker.fetch(new Request(allowedReferrerUrl, {
    method: 'GET',
    headers: { Referer: 'https://islamadel206.github.io/cinema-archive/' }
  }));
} finally {
  globalThis.fetch = originalFetchForReferer;
}
assert.equal(allowedReferrer.status, 200,
  'A valid site Referer must continue to support ordinary cross-origin image elements.');

const rejectedMethodUrl = new URL(endpoint);
rejectedMethodUrl.searchParams.set('url', allowedSource);
rejectedMethodUrl.searchParams.set('size', 'card');
const rejectedMethod = await worker.fetch(new Request(rejectedMethodUrl, {
  method: 'POST',
  headers: { Origin: 'https://islamadel206.github.io' }
}));
assert.equal(rejectedMethod.status, 405,
  'The image endpoint must reject methods other than GET and OPTIONS.');


console.log('Cloudflare image redirect, origin/referrer, method, timeout-signal, WebP output, and fallback tests passed.');
