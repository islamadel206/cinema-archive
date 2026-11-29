import assert from 'node:assert/strict';
import worker from '../cinema-proxy-worker.js';

const endpoint = 'https://cinema-archive.test/image';
const allowedSource = 'https://m.media-amazon.com/images/I/test-poster.jpg';
const allowedRedirect = 'https://images-na.ssl-images-amazon.com/images/I/test-poster.jpg';
const evilRedirect = 'https://evil.example/collect';

async function runImageRequest(source, responder) {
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
  if (url.hostname === 'm.media-amazon.com') {
    return new Response(null, { status: 302, headers: { Location: allowedRedirect } });
  }
  assert.equal(url.href, allowedRedirect, 'Only the validated image host should be requested after redirect.');
  return new Response(new Uint8Array([1, 2, 3, 4]), {
    status: 200,
    headers: { 'Content-Type': 'image/jpeg' }
  });
});
assert.equal(successful.response.status, 200, 'An allowed redirect should continue to serve the poster.');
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

console.log('Cloudflare image redirect allowlist tests passed.');
