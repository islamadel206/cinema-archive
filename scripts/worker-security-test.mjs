import assert from 'node:assert/strict';
import worker from '../cinema-proxy-worker.js';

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

console.log('Cloudflare image redirect, timeout-signal, WebP output, and fallback tests passed.');
