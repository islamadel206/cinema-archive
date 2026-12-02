import assert from 'node:assert/strict';
import { verifyLivePagesAbsence } from './verify-live-pages-delete.mjs';
import { DEFAULT_SITE_URL } from './verify-live-pages.mjs';

const expectedBuildInfo = {
  catalogVersion: 'd'.repeat(20),
  generatedAt: '2026-12-02T15:20:00.000Z',
  catalogRecords: 1278
};
const removedUids = [
  'ca-archive-series-2011-shameless',
  'ca-netflix-series-2011-shameless'
];
const staleBuildInfo = {
  ...expectedBuildInfo,
  catalogVersion: 'e'.repeat(20),
  generatedAt: '2026-12-02T15:19:00.000Z',
  catalogRecords: 1280
};
const jsonResponse = value => new Response(JSON.stringify(value), {
  status: 200,
  headers: { 'content-type': 'application/json' }
});

let infoRequests = 0;
const seen = [];
const result = await verifyLivePagesAbsence({
  expectedBuildInfo,
  removedUids,
  maxAttempts: 3,
  pollIntervalMs: 0,
  sleep: async () => {},
  fetchImpl: async input => {
    const url = new URL(String(input));
    seen.push(url.href);
    if (url.pathname.endsWith('/data/build-info.json')) {
      infoRequests++;
      return jsonResponse(infoRequests === 1 ? staleBuildInfo : expectedBuildInfo);
    }
    if (url.pathname.endsWith('/data/catalog.json')) {
      return jsonResponse({ schemaVersion: 1, records: [
        { uid: 'ca-archive-series-2010-sherlock' }
      ] });
    }
    throw new Error('Unexpected verification URL: ' + url.href);
  }
});
assert.equal(result.verified, true);
assert.equal(result.removedUids.length, 2);
assert.equal(result.attempts, 2);
assert.ok(seen.every(value => new URL(value).searchParams.has('ca_verify')));
assert.equal(new URL(DEFAULT_SITE_URL).hostname, 'islamadel206.github.io');

await assert.rejects(() => verifyLivePagesAbsence({
  expectedBuildInfo,
  removedUids,
  maxAttempts: 1,
  pollIntervalMs: 0,
  fetchImpl: async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/data/build-info.json')) return jsonResponse(expectedBuildInfo);
    return jsonResponse({ schemaVersion: 1, records: [{ uid: removedUids[0] }] });
  }
}), /still present/);

await assert.rejects(() => verifyLivePagesAbsence({
  expectedBuildInfo,
  removedUids,
  siteUrl: 'https://evil.example/',
  maxAttempts: 1,
  fetchImpl: async () => { throw new Error('Must not fetch an untrusted site.'); }
}), /restricted to the official/);

await assert.rejects(() => verifyLivePagesAbsence({
  expectedBuildInfo,
  removedUids: [],
  maxAttempts: 1,
  fetchImpl: async () => { throw new Error('Must not fetch an empty deletion set.'); }
}), /UID list is missing/);

console.log('Live GitHub Pages delete verifier tests passed: exact build version, cache-busting, and removed UID absence.');
