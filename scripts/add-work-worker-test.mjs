import assert from 'node:assert/strict';
import worker from '../cinema-proxy-worker.js';

const endpoint = 'https://cinema-archive.test/add-work';
const origin = 'https://islamadel206.github.io';
const requestId = 'cinema-add-work-test-2026-12-01';
const input = {
  title: 'The Test Work',
  kind: 'movie',
  year: 2026,
  imdb_id: 'tt1234567',
  request_id: requestId,
  turnstile_token: 'turnstile-token-for-tests',
  admin_token: 'this-is-a-long-admin-secret-for-tests-only'
};

async function withFetch(mock, callback) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return mock(String(url), init, calls.length);
  };
  try {
    return await callback(calls);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function request(url = endpoint, body = input, requestOrigin = origin, method = 'POST') {
  return new Request(url, {
    method,
    headers: {
      Origin: requestOrigin,
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {})
    },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {})
  });
}

const missingConfig = await worker.fetch(request(), {});
assert.equal(missingConfig.status, 503, 'The API must stay disabled until server-only credentials are configured.');

const missingAdminConfig = await worker.fetch(request(), {
  GITHUB_TOKEN: 'test-token',
  TURNSTILE_SECRET: 'test-secret'
});
assert.equal(missingAdminConfig.status, 503, 'The API must stay disabled until the owner-only admin token is configured.');

const forbiddenOrigin = await worker.fetch(request(endpoint, input, 'https://evil.example'), {
  GITHUB_TOKEN: 'test-token',
  TURNSTILE_SECRET: 'test-secret'
});
assert.equal(forbiddenOrigin.status, 403, 'Only the exact GitHub Pages origin may submit requests.');

const invalidPayload = await worker.fetch(request(endpoint, { ...input, imdb_id: 'not-an-imdb-id' }), {
  GITHUB_TOKEN: 'test-token',
  TURNSTILE_SECRET: 'test-secret',
  ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
});
assert.equal(invalidPayload.status, 400, 'Malformed IMDb IDs must be rejected before any upstream request.');

const rejectedAdmin = await withFetch(async url => {
  assert.ok(url.includes('siteverify'), 'Human verification must run before checking the admin credential.');
  return Response.json({
    success: true,
    hostname: 'islamadel206.github.io',
    action: 'add_work'
  });
}, async calls => {
  const response = await worker.fetch(request(endpoint, {
    ...input,
    admin_token: 'incorrect-admin-secret-that-is-long-enough'
  }), {
    GITHUB_TOKEN: 'test-token',
    TURNSTILE_SECRET: 'turnstile-test-secret',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 403, 'A valid Turnstile token must not replace admin authorization.');
  assert.equal(calls.length, 1, 'Invalid admin credentials must be rejected before any GitHub dispatch.');
});

const rejectedVerification = await withFetch(async url => {
  assert.ok(url.includes('siteverify'), 'Turnstile must be checked before the GitHub workflow is dispatched.');
  return Response.json({
    success: false,
    hostname: 'islamadel206.github.io',
    action: 'add_work'
  });
}, async calls => {
  const response = await worker.fetch(request(), {
    GITHUB_TOKEN: 'test-token',
    TURNSTILE_SECRET: 'test-secret',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 403, 'Failed human verification must be rejected.');
  assert.equal(calls.length, 1, 'No GitHub call may occur after failed verification.');
  return response;
});

let issuedSessionToken = "";
const success = await withFetch(async (url, init) => {
  if (url.includes('siteverify')) {
    const body = new URLSearchParams(init.body);
    assert.equal(body.get('secret'), 'turnstile-test-secret', 'The server-side secret must be sent only to Turnstile verification.');
    return Response.json({
      success: true,
      hostname: 'islamadel206.github.io',
      action: 'add_work'
    });
  }
  assert.ok(url.endsWith('/actions/workflows/add-work.yml/dispatches'));
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer github-test-token');
  const payload = JSON.parse(init.body);
  assert.equal(payload.ref, 'main');
  assert.equal(payload.inputs.title, input.title);
  assert.equal(payload.inputs.kind, input.kind);
  assert.equal(payload.inputs.year, '2026');
  assert.equal(payload.inputs.imdb_id, input.imdb_id);
  assert.equal(payload.inputs.request_id, input.request_id);
  return Response.json({ workflow_run_id: 123456, run_url: 'https://api.github.com/repos/islamadel206/cinema-archive/actions/runs/123456', html_url: 'https://github.com/islamadel206/cinema-archive/actions/runs/123456' }, { status: 200 });
}, async calls => {
  const response = await worker.fetch(request(), {
    GITHUB_TOKEN: 'github-test-token',
    TURNSTILE_SECRET: 'turnstile-test-secret',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 202, 'A verified request must be accepted.');
  const result = await response.json();
  assert.equal(result.accepted, true);
  assert.equal(result.request_id, requestId);
  assert.equal(typeof result.session_token, 'string', 'A successful first login must return a scoped browser session.');
  assert.ok(result.session_token.length >= 32 && result.session_token.length <= 2048);
  assert.ok(result.session_expires_at > Math.floor(Date.now() / 1000));
  issuedSessionToken = result.session_token;
  assert.equal(calls.length, 2, 'The endpoint should verify Turnstile and dispatch exactly one workflow.');
});

const sessionInput = { ...input, turnstile_token: '', session_token: issuedSessionToken };
delete sessionInput.admin_token;
await withFetch(async (url, init) => {
  assert.ok(!url.includes('siteverify'),
    'A valid signed owner session must not trigger another Cloudflare human-verification request.');
  assert.ok(url.endsWith('/actions/workflows/add-work.yml/dispatches'));
  const payload = JSON.parse(init.body);
  assert.equal(payload.inputs.request_id, requestId);
  return Response.json({ workflow_run_id: 123457 }, { status: 200 });
}, async calls => {
  const response = await worker.fetch(request(endpoint, sessionInput), {
    GITHUB_TOKEN: 'github-test-token',
    TURNSTILE_SECRET: 'turnstile-test-secret',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 202, 'A valid scoped session must authorize later additions without the admin token or a new Turnstile token.');
  const result = await response.json();
  assert.equal(result.accepted, true);
  assert.equal(result.session_token, issuedSessionToken, 'An existing session should be reused rather than replaced.');
  assert.equal(calls.length, 1, 'A repeat submission should go straight to the authorized workflow dispatch.');
});

const [sessionPayload, sessionSignature] = issuedSessionToken.split('.');
const tamperedSessionInput = {
  ...sessionInput,
  session_token: sessionPayload + '.' +
    (sessionSignature.startsWith('A') ? 'B' : 'A') + sessionSignature.slice(1)
};
await withFetch(async () => {
  throw new Error('An invalid signed session must be rejected before any upstream request.');
}, async calls => {
  const response = await worker.fetch(request(endpoint, tamperedSessionInput), {
    GITHUB_TOKEN: 'github-test-token',
    TURNSTILE_SECRET: 'turnstile-test-secret',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 403, 'A modified browser session must be rejected.');
  const result = await response.json();
  assert.equal(result.error, 'admin_session_invalid');
  assert.equal(calls.length, 0, 'An invalid session must not reach Turnstile or GitHub dispatch.');
});

// Keep compatibility with older GitHub responses that return 204 No Content.
await withFetch(async url => {
  if (url.includes('siteverify')) {
    return Response.json({
      success: true,
      hostname: 'islamadel206.github.io',
      action: 'add_work'
    });
  }
  return new Response(null, { status: 204 });
}, async () => {
  const response = await worker.fetch(request(), {
    GITHUB_TOKEN: 'github-test-token',
    TURNSTILE_SECRET: 'turnstile-test-secret',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 202, 'Legacy 204 dispatch responses must remain accepted.');
  const result = await response.json();
  assert.equal(result.accepted, true);
});

const statusUrl = 'https://cinema-archive.test/add-work/status?id=' + requestId;
await withFetch(async (url, init) => {
  assert.equal(init.headers.Authorization, 'Bearer github-test-token');
  if (url.endsWith('/actions/workflows/add-work.yml/runs?per_page=50&event=workflow_dispatch')) {
    return Response.json({
      workflow_runs: [{
        id: 123456,
        display_title: 'CINEMA ADD ' + requestId + ' - The Test Work',
        status: 'completed',
        conclusion: 'success',
        html_url: 'https://github.com/islamadel206/cinema-archive/actions/runs/123456'
      }]
    });
  }
  assert.ok(url.endsWith('/actions/runs/123456/jobs?per_page=100'));
  return Response.json({
    jobs: [{ name: 'add-work', conclusion: 'success', steps: [
      { name: 'Validate and add the selected work to the authoritative source', conclusion: 'success' }
    ] }]
  });
}, async () => {
  const response = await worker.fetch(request(statusUrl, null, origin, 'GET'), {
    GITHUB_TOKEN: 'github-test-token'
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.found, true);
  assert.equal(result.status, 'completed');
  assert.equal(result.conclusion, 'success');
  assert.equal(result.run_url, 'https://github.com/islamadel206/cinema-archive/actions/runs/123456');
  assert.equal(result.already_present, false);
  assert.deepEqual(result.failure_report, []);
});

const duplicateRequestId = 'cinema-add-work-duplicate-2026-12-02';
await withFetch(async (url, init) => {
  assert.equal(init.headers.Authorization, 'Bearer github-test-token');
  if (url.endsWith('/actions/workflows/add-work.yml/runs?per_page=50&event=workflow_dispatch')) {
    return Response.json({
      workflow_runs: [{
        id: 123458,
        display_title: 'CINEMA ADD ' + duplicateRequestId + ' - Existing Test Work',
        status: 'completed',
        conclusion: 'success',
        html_url: 'https://github.com/islamadel206/cinema-archive/actions/runs/123458'
      }]
    });
  }
  assert.ok(url.endsWith('/actions/runs/123458/jobs?per_page=100'));
  return Response.json({
    jobs: [{ name: 'add-work', conclusion: 'success', steps: [
      { name: 'Validate and add the selected work to the authoritative source', conclusion: 'success' },
      { name: 'Confirm the work is already present (no duplicate)', conclusion: 'success' },
      { name: 'Resolve and preserve the new work poster', conclusion: 'skipped' }
    ] }]
  });
}, async () => {
  const response = await worker.fetch(request(
    'https://cinema-archive.test/add-work/status?id=' + duplicateRequestId,
    null,
    origin,
    'GET'
  ), { GITHUB_TOKEN: 'github-test-token' });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.status, 'completed');
  assert.equal(result.conclusion, 'success');
  assert.equal(result.already_present, true,
    'A no-op duplicate request must be reported as already present, not as a failed addition.');
  assert.deepEqual(result.failure_report, []);
});

const failedRequestId = 'cinema-add-work-failure-2026-12-02';
await withFetch(async (url, init) => {
  assert.equal(init.headers.Authorization, 'Bearer github-test-token');
  if (url.endsWith('/actions/workflows/add-work.yml/runs?per_page=50&event=workflow_dispatch')) {
    return Response.json({
      workflow_runs: [{
        id: 123457,
        display_title: 'CINEMA ADD ' + failedRequestId + ' - Failed Test Work',
        status: 'completed',
        conclusion: 'failure',
        html_url: 'https://github.com/islamadel206/cinema-archive/actions/runs/123457'
      }]
    });
  }
  assert.ok(url.endsWith('/actions/runs/123457/jobs?per_page=100'));
  return Response.json({
    jobs: [{
      name: 'add-work',
      conclusion: 'failure',
      steps: [
        { name: 'Check out latest main', conclusion: 'success' },
        { name: 'Resolve and preserve the new work poster', conclusion: 'success' },
        { name: 'Enrich only the newly added work', conclusion: 'failure' }
      ]
    }]
  });
}, async calls => {
  const response = await worker.fetch(request(
    'https://cinema-archive.test/add-work/status?id=' + failedRequestId,
    null,
    origin,
    'GET'
  ), { GITHUB_TOKEN: 'github-test-token' });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.conclusion, 'failure');
  assert.equal(result.failure_report.length, 1);
  assert.equal(result.failure_report[0].job, 'add-work');
  assert.equal(result.failure_report[0].step, 'Enrich only the newly added work');
  assert.equal(calls.length, 2, 'A failed workflow should fetch the run summary and its failed-step report.');
});

const deleteHealthUntrusted = await worker.fetch(request(
  'https://cinema-archive.test/delete-work/health', null, 'https://evil.example', 'GET'
), {
  GITHUB_TOKEN: 'github-test-token',
  ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
});
assert.equal(deleteHealthUntrusted.status, 403,
  'Delete readiness must be restricted to the official site origin.');

const deleteHealthReady = await worker.fetch(request(
  'https://cinema-archive.test/delete-work/health', null, origin, 'GET'
), {
  GITHUB_TOKEN: 'github-test-token',
  ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
});
assert.equal(deleteHealthReady.status, 200);
const deleteHealthBody = await deleteHealthReady.json();
assert.equal(deleteHealthBody.delete_work_available, true);
assert.equal(deleteHealthBody.error, null);
assert.ok(!JSON.stringify(deleteHealthBody).includes('github-test-token') &&
  !JSON.stringify(deleteHealthBody).includes('this-is-a-long-admin-secret-for-tests-only'),
  'Delete readiness must never disclose secret contents.');

const deleteHealthMissing = await worker.fetch(request(
  'https://cinema-archive.test/delete-work/health', null, origin, 'GET'
), {});
assert.equal(deleteHealthMissing.status, 503);
assert.equal((await deleteHealthMissing.json()).delete_work_available, false);

const deleteRequestId = 'cinema-delete-work-test-2026-12-02';
const deleteInput = {
  uid: 'ca-archive-series-2011-shameless',
  request_id: deleteRequestId,
  session_token: issuedSessionToken
};
const deleteUntrustedOrigin = await worker.fetch(request(
  'https://cinema-archive.test/delete-work', deleteInput, 'https://evil.example'
), {
  GITHUB_TOKEN: 'github-test-token',
  ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
});
assert.equal(deleteUntrustedOrigin.status, 403,
  'The delete endpoint must reject untrusted origins before dispatching a privileged workflow.');

const deleteBadUid = await worker.fetch(request(
  'https://cinema-archive.test/delete-work', { ...deleteInput, uid: '../../data/catalog.json' }
), {
  GITHUB_TOKEN: 'github-test-token',
  ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
});
assert.equal(deleteBadUid.status, 400, 'Malformed catalog UIDs must be rejected before GitHub dispatch.');

await withFetch(async (url, init) => {
  assert.ok(!url.includes('siteverify'), 'A signed owner session must authorize deletion without repeating Turnstile.');
  assert.ok(url.endsWith('/actions/workflows/delete-work.yml/dispatches'));
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.Authorization, 'Bearer github-test-token');
  const payload = JSON.parse(init.body);
  assert.equal(payload.ref, 'main');
  assert.equal(payload.inputs.uid, deleteInput.uid);
  assert.equal(payload.inputs.request_id, deleteRequestId);
  return new Response(null, { status: 204 });
}, async calls => {
  const response = await worker.fetch(request('https://cinema-archive.test/delete-work', deleteInput), {
    GITHUB_TOKEN: 'github-test-token',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 202, 'An owner-session deletion request must be accepted.');
  const result = await response.json();
  assert.equal(result.accepted, true);
  assert.equal(result.uid, deleteInput.uid);
  assert.equal(result.request_id, deleteRequestId);
  assert.equal(calls.length, 1);
});

await withFetch(async url => {
  if (url.endsWith('/actions/workflows/delete-work.yml/runs?per_page=50&event=workflow_dispatch')) {
    return Response.json({ workflow_runs: [{
      id: 223456,
      display_title: 'CINEMA DELETE ' + deleteRequestId + ' - Shameless',
      status: 'completed',
      conclusion: 'success',
      html_url: 'https://github.com/islamadel206/cinema-archive/actions/runs/223456'
    }] });
  }
  assert.ok(url.endsWith('/actions/runs/223456/jobs?per_page=100'));
  return Response.json({ jobs: [{ name: 'delete-work', conclusion: 'success', steps: [
    { name: 'Remove selected work from authoritative source and all detail manifests', conclusion: 'success' },
    { name: 'Verify the deleted work is absent from GitHub Pages', conclusion: 'success' }
  ] }] });
}, async calls => {
  const response = await worker.fetch(request(
    'https://cinema-archive.test/delete-work/status?id=' + deleteRequestId,
    null, origin, 'GET'
  ), { GITHUB_TOKEN: 'github-test-token' });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.status, 'completed');
  assert.equal(result.conclusion, 'success');
  assert.equal(result.run_url, 'https://github.com/islamadel206/cinema-archive/actions/runs/223456');
  assert.deepEqual(result.failure_report, []);
  assert.equal(calls.length, 2);
});

const tamperedDeleteInput = {
  ...deleteInput,
  session_token: sessionPayload + '.' +
    (sessionSignature.startsWith('A') ? 'B' : 'A') + sessionSignature.slice(1)
};
await withFetch(async () => {
  throw new Error('An invalid owner session must never reach the delete workflow.');
}, async calls => {
  const response = await worker.fetch(request('https://cinema-archive.test/delete-work', tamperedDeleteInput), {
    GITHUB_TOKEN: 'github-test-token',
    ADD_WORK_ADMIN_TOKEN: 'this-is-a-long-admin-secret-for-tests-only'
  });
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.error, 'admin_session_invalid');
  assert.equal(calls.length, 0);
});

console.log('Secure add-work and delete-work API tests passed: origin checks, signed owner-session authorization, dispatch, and failure reporting.');


// IMDb year discovery is proxied only through the exact bounded endpoint.
const yearDiscovery = new URL('https://api.imdbapi.dev/titles');
for (const type of ['MOVIE', 'TV_MOVIE', 'TV_SERIES', 'TV_MINI_SERIES']) {
  yearDiscovery.searchParams.append('types', type);
}
yearDiscovery.searchParams.set('startYear', '2014');
yearDiscovery.searchParams.set('endYear', '2014');
yearDiscovery.searchParams.set('sortBy', 'SORT_BY_USER_RATING');
yearDiscovery.searchParams.set('sortOrder', 'DESC');
yearDiscovery.searchParams.set('limit', '50');
const yearProxyRequest = new Request('https://cinema-archive.test/?url=' +
  encodeURIComponent(yearDiscovery.toString()), {
  method: 'GET',
  headers: { Origin: origin, Accept: 'application/json' }
});
await withFetch(async (url, init) => {
  assert.equal(url, yearDiscovery.toString(), 'The Worker must relay only the exact IMDb year query.');
  assert.equal(init.method, 'GET');
  return Response.json({ titles: [{ id: 'tt0816692', primaryTitle: 'Interstellar' }] });
}, async calls => {
  const response = await worker.fetch(yearProxyRequest, {});
  assert.equal(response.status, 200, 'The approved IMDb year query must pass through the Worker.');
  const body = await response.json();
  assert.equal(body.titles[0].id, 'tt0816692');
  assert.equal(calls.length, 1);
});

const rejectedYearDiscovery = new URL(yearDiscovery);
rejectedYearDiscovery.searchParams.set('sortBy', 'SORT_BY_POPULARITY');
const rejectedYearRequest = new Request('https://cinema-archive.test/?url=' +
  encodeURIComponent(rejectedYearDiscovery.toString()), {
  method: 'GET',
  headers: { Origin: origin, Accept: 'application/json' }
});
await withFetch(async () => {
  throw new Error('An unapproved IMDb query must never reach the upstream service.');
}, async calls => {
  const response = await worker.fetch(rejectedYearRequest, {});
  assert.equal(response.status, 403, 'The Worker must reject unsupported IMDb sort modes.');
  assert.equal(calls.length, 0);
});

console.log('IMDb year discovery allowlist and query validation tests passed.');


// IMDb title search is allowed only through a bounded title/alias query.
const imdbTitleSearch = new URL('https://api.imdbapi.dev/search/titles');
imdbTitleSearch.searchParams.set('query', 'Ready or Not: Here I Come');
imdbTitleSearch.searchParams.set('limit', '12');
const imdbTitleSearchRequest = new Request('https://cinema-archive.test/?url=' +
  encodeURIComponent(imdbTitleSearch.toString()), {
  method: 'GET',
  headers: { Origin: origin, Accept: 'application/json' }
});
await withFetch(async (url, init) => {
  assert.equal(url, imdbTitleSearch.toString());
  assert.equal(init.method, 'GET');
  return Response.json({ titles: [{ id: 'tt33978029', primaryTitle: 'Ready or Not 2: Here I Come' }] });
}, async calls => {
  const response = await worker.fetch(imdbTitleSearchRequest, {});
  assert.equal(response.status, 200, 'The bounded IMDb title/AKA search must pass through the Worker.');
  const body = await response.json();
  assert.equal(body.titles[0].id, 'tt33978029');
  assert.equal(calls.length, 1);
});
const rejectedImdbTitleSearch = new URL(imdbTitleSearch);
rejectedImdbTitleSearch.searchParams.set('limit', '100');
const rejectedImdbTitleSearchRequest = new Request('https://cinema-archive.test/?url=' +
  encodeURIComponent(rejectedImdbTitleSearch.toString()), {
  method: 'GET',
  headers: { Origin: origin, Accept: 'application/json' }
});
await withFetch(async () => {
  throw new Error('An unbounded or modified IMDb title query must never reach upstream.');
}, async calls => {
  const response = await worker.fetch(rejectedImdbTitleSearchRequest, {});
  assert.equal(response.status, 403, 'IMDb title search must reject unbounded or unsupported query parameters.');
  assert.equal(calls.length, 0);
});
console.log('IMDb title/alternate-name search allowlist and bounded query tests passed.');


// TMDB year discovery keeps the Read Access Token exclusively inside the Worker.
const tmdbYearUrl = 'https://cinema-archive.test/tmdb/year?year=2014&page=1';
const tmdbYearRequest = new Request(tmdbYearUrl, {
  method: 'GET',
  headers: { Origin: origin, Accept: 'application/json' }
});
const missingTmdbSecret = await worker.fetch(tmdbYearRequest, {});
assert.equal(missingTmdbSecret.status, 503,
  'TMDB year discovery must remain unavailable until the server-side Read Access Token is configured.');

await withFetch(async () => {
  throw new Error('A forbidden origin must never call TMDB.');
}, async calls => {
  const response = await worker.fetch(new Request(tmdbYearUrl, {
    method: 'GET',
    headers: { Origin: 'https://evil.example', Accept: 'application/json' }
  }), { TMDB_READ_ACCESS_TOKEN: 'tmdb-test-read-access-token' });
  assert.equal(response.status, 403, 'TMDB discovery must enforce the exact archive origin.');
  assert.equal(calls.length, 0);
});

let yearMockFailure = '';
await withFetch(async (url, init) => {
  try {
  const target = new URL(url);
  assert.equal(init.method, 'GET');
  assert.equal(init.redirect, 'manual', 'Upstream API requests must not follow unvalidated redirects.');
  if (target.hostname === 'api.themoviedb.org') {
    assert.equal(init.headers.Authorization, 'Bearer tmdb-test-read-access-token',
      'The Worker must inject the TMDB secret as a Bearer token; it must never come from the browser.');
  }
  if (target.pathname === '/3/discover/movie') {
    assert.equal(target.searchParams.get('page'), '1');
    assert.equal(target.searchParams.get('primary_release_year'), '2014');
    assert.equal(target.searchParams.get('sort_by'), 'vote_count.desc');
    assert.equal(target.searchParams.has('vote_count.gte'), false,
      'TMDB vote counts must not be used as the IMDb vote threshold.');
    return Response.json({
      page: 1, total_pages: 2, total_results: 21,
      results: [{
        id: 550, title: 'TMDB Test Film', release_date: '2014-04-01',
        poster_path: '/film.jpg', vote_average: 9.1, vote_count: 9000
      }]
    });
  }
  if (target.pathname === '/3/discover/tv') {
    assert.equal(target.searchParams.get('page'), '1');
    assert.equal(target.searchParams.get('first_air_date_year'), '2014');
    assert.equal(target.searchParams.get('sort_by'), 'vote_count.desc');
    assert.equal(target.searchParams.has('vote_count.gte'), false);
    return Response.json({
      page: 1, total_pages: 3, total_results: 35,
      results: [{
        id: 1234, name: 'TMDB Test Series', first_air_date: '2014-03-01',
        poster_path: '/series.jpg', vote_average: 9.5, vote_count: 12000
      }]
    });
  }
  if (target.pathname === '/3/movie/550/external_ids') {
    return Response.json({ imdb_id: 'tt0133093' });
  }
  if (target.pathname === '/3/tv/1234/external_ids') {
    return Response.json({ imdb_id: 'tt0903747' });
  }
  if (target.hostname === 'api.agregarr.org' && target.pathname === '/api/ratings') {
    assert.deepEqual(target.searchParams.getAll('id').sort(), ['tt0133093', 'tt0903747']);
    assert.equal(init.redirect, 'manual');
    return Response.json([
      { imdbId: 'tt0133093', rating: 8.7, votes: 2100000 },
      { imdbId: 'tt0903747', rating: 8.1, votes: 650000 }
    ]);
  }
  throw new Error('Unexpected year search upstream endpoint: ' + target.href);
  } catch (error) {
    yearMockFailure = String(error?.stack || error?.message || error);
    throw error;
  }
}, async calls => {
  const response = await worker.fetch(tmdbYearRequest, {
    TMDB_READ_ACCESS_TOKEN: 'tmdb-test-read-access-token'
  });
  const body = await response.json();
  assert.equal(response.status, 200, 'The annual endpoint must return IMDb-enriched movie and series results: ' + JSON.stringify({ body, yearMockFailure }));
  assert.equal(body.source, 'IMDb');
  assert.equal(body.discovery_source, 'TMDB');
  assert.equal(body.year, 2014);
  assert.equal(body.min_vote_count, 1000);
  assert.equal(body.total_pages, 3, 'Pagination must include the larger movie or TV page count.');
  assert.equal(body.total_results, 56);
  assert.deepEqual(body.results.map(item => item.title), ['TMDB Test Film', 'TMDB Test Series'],
    'Results must be sorted using IMDb rating/votes, not TMDB ratings/votes.');
  assert.deepEqual(body.results.map(item => item.rating), [8.7, 8.1]);
  assert.deepEqual(body.results.map(item => item.votes), [2100000, 650000]);
  assert.equal(body.results[0].imdb_id, 'tt0133093');
  assert.ok(body.results.every(item => item.rating_source === 'IMDb'));
  assert.equal(calls.length, 5,
    'A year page should query movies/TV, resolve both IMDb IDs, and retrieve one ratings batch.');
  assert.ok(!JSON.stringify(body).includes('tmdb-test-read-access-token'),
    'The server-side TMDB token must never appear in the public response.');
});

const invalidTmdbYearUrl = 'https://cinema-archive.test/tmdb/year?year=2014&page=0';
await withFetch(async () => {
  throw new Error('Invalid TMDB pagination must be rejected before upstream fetch.');
}, async calls => {
  const response = await worker.fetch(new Request(invalidTmdbYearUrl, {
    method: 'GET',
    headers: { Origin: origin, Accept: 'application/json' }
  }), { TMDB_READ_ACCESS_TOKEN: 'tmdb-test-read-access-token' });
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

const tmdbResolveUrl = 'https://cinema-archive.test/tmdb/resolve?kind=movie&id=550';
await withFetch(async (url, init) => {
  const target = new URL(url);
  assert.equal(target.pathname, '/3/movie/550/external_ids',
    'Movie selection must request only TMDB external identifiers for that exact movie.');
  assert.equal(init.headers.Authorization, 'Bearer tmdb-test-read-access-token');
  return Response.json({ id: 550, imdb_id: 'tt0137523' });
}, async calls => {
  const response = await worker.fetch(new Request(tmdbResolveUrl, {
    method: 'GET',
    headers: { Origin: origin, Accept: 'application/json' }
  }), { TMDB_READ_ACCESS_TOKEN: 'tmdb-test-read-access-token' });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.imdb_id, 'tt0137523');
  assert.equal(body.tmdb_id, 550);
  assert.equal(calls.length, 1);
});

await withFetch(async () => Response.json({ id: 1234, imdb_id: null }), async calls => {
  const response = await worker.fetch(new Request(
    'https://cinema-archive.test/tmdb/resolve?kind=series&id=1234', {
      method: 'GET',
      headers: { Origin: origin, Accept: 'application/json' }
    }), { TMDB_READ_ACCESS_TOKEN: 'tmdb-test-read-access-token' });
  assert.equal(response.status, 404,
    'A TMDB result without a verified IMDb mapping must not enter the existing add-work pipeline.');
  assert.equal((await response.json()).error, 'tmdb_imdb_id_missing');
  assert.equal(calls.length, 1);
});

console.log('TMDB year discovery, pagination, secret isolation, and IMDb ID resolution tests passed.');
