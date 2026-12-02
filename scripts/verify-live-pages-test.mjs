import assert from 'node:assert/strict';
import { verifyLivePages, waitForPagesDeployment, DEFAULT_SITE_URL } from './verify-live-pages.mjs';

const expectedBuildInfo = {
  catalogVersion: 'a'.repeat(20),
  generatedAt: '2026-12-02T15:00:00.000Z',
  catalogRecords: 1278
};
const expectedRecord = {
  uid: 'ca-archive-series-2011-shameless',
  title: 'Shameless',
  year: 2011,
  kind: 'series',
  poster: { u: 'https://images.metahub.space/poster/small/tt1586680/img' }
};
const staleBuildInfo = {
  ...expectedBuildInfo,
  catalogVersion: 'b'.repeat(20),
  generatedAt: '2026-12-02T14:59:00.000Z',
  catalogRecords: 1277
};
const jsonResponse = value => new Response(JSON.stringify(value), {
  status: 200,
  headers: { 'content-type': 'application/json' }
});
const commitSha = 'c'.repeat(40);

let pagesRequests = 0;
const pages = await waitForPagesDeployment({
  publishCommitSha: commitSha,
  githubToken: 'github-test-token-with-sufficient-length',
  maxAttempts: 3,
  pollIntervalMs: 0,
  sleep: async () => {},
  fetchImpl: async url => {
    assert.ok(String(url).includes('head_sha=' + commitSha));
    pagesRequests++;
    return jsonResponse({
      workflow_runs: pagesRequests === 1 ? [{
        id: 100, name: 'pages build and deployment', head_sha: commitSha, status: 'in_progress'
      }] : [{
        id: 100, name: 'pages build and deployment', head_sha: commitSha,
        status: 'completed', conclusion: 'success',
        html_url: 'https://github.com/islamadel206/cinema-archive/actions/runs/100'
      }]
    });
  }
});
assert.equal(pages.completed, true);
assert.equal(pages.superseded, false);
assert.equal(pages.attempts, 2);
assert.equal(pagesRequests, 2);

let infoRequests = 0;
const observedUrls = [];
const result = await verifyLivePages({
  expectedBuildInfo,
  expectedRecord,
  maxAttempts: 3,
  pollIntervalMs: 0,
  sleep: async () => {},
  fetchImpl: async input => {
    const url = new URL(String(input));
    observedUrls.push(url.href);
    if (url.pathname.endsWith('/data/build-info.json')) {
      infoRequests++;
      return jsonResponse(infoRequests === 1 ? staleBuildInfo : expectedBuildInfo);
    }
    if (url.pathname.endsWith('/data/catalog.json')) {
      return jsonResponse({ schemaVersion: 1, records: [expectedRecord] });
    }
    throw new Error('Unexpected verification URL: ' + url.href);
  }
});
assert.equal(result.verified, true);
assert.equal(result.uid, expectedRecord.uid);
assert.equal(result.attempts, 2);
assert.equal(observedUrls.length, 3);
assert.ok(observedUrls.every(value => new URL(value).searchParams.has('ca_verify')));
assert.equal(new URL(DEFAULT_SITE_URL).hostname, 'islamadel206.github.io');

await assert.rejects(() => waitForPagesDeployment({
  publishCommitSha: commitSha,
  githubToken: 'github-test-token-with-sufficient-length',
  maxAttempts: 1,
  fetchImpl: async () => jsonResponse({ workflow_runs: [{
    id: 101, name: 'pages build and deployment', head_sha: commitSha,
    status: 'completed', conclusion: 'failure'
  }] })
}), /GitHub Pages deployment failed/);

await assert.rejects(() => waitForPagesDeployment({
  publishCommitSha: 'bad-sha',
  githubToken: 'github-test-token-with-sufficient-length',
  maxAttempts: 1,
  fetchImpl: async () => { throw new Error('Must not fetch an invalid SHA.'); }
}), /PUBLISH_COMMIT_SHA/);

await assert.rejects(() => verifyLivePages({
  expectedBuildInfo,
  expectedRecord,
  maxAttempts: 1,
  pollIntervalMs: 0,
  fetchImpl: async input => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/data/build-info.json')) return jsonResponse(expectedBuildInfo);
    return jsonResponse({
      schemaVersion: 1,
      records: [{ ...expectedRecord, poster: { u: 'http://insecure.example/poster.jpg' } }]
    });
  }
}), /title, year, type, or HTTPS poster/);

await assert.rejects(() => verifyLivePages({
  expectedBuildInfo,
  expectedRecord,
  maxAttempts: 1,
  pollIntervalMs: 0,
  fetchImpl: async () => jsonResponse(staleBuildInfo)
}), /older catalog version/);

await assert.rejects(() => verifyLivePages({
  expectedBuildInfo,
  expectedRecord,
  siteUrl: 'https://example.com/',
  maxAttempts: 1,
  fetchImpl: async () => { throw new Error('This must never execute.'); }
}), /restricted to the official/);

console.log('Live Pages verifier tests passed: Pages deployment completion precedes exact-version catalog checks.');
