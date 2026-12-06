import { readFile } from 'node:fs/promises';
import { DEFAULT_SITE_URL, waitForPagesDeployment } from './verify-live-pages.mjs';

const REQUEST_TIMEOUT_MS = 9000;
const MAX_ATTEMPTS = 90;
const POLL_INTERVAL_MS = 1500;

function validHttps(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function readJson(url) {
  const response = await fetch(url, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache, no-store, max-age=0'
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) throw new Error('Live Pages returned HTTP ' + response.status);
  return response.json();
}

function parseGeneratedRecommendations(source) {
  const prefix = 'export const curatedRecommendations: CuratedRecommendation[] = ';
  const start = source.indexOf(prefix);
  const end = source.lastIndexOf(';');
  if (start < 0 || end <= start) throw new Error('Generated recommendation array is not valid.');
  const rows = JSON.parse(source.slice(start + prefix.length, end));
  if (!Array.isArray(rows) || !rows.length) throw new Error('No generated recommendations were found.');
  return rows;
}

async function main() {
  const publishCommitSha = String(process.env.PUBLISH_COMMIT_SHA || '').trim();
  const githubToken = String(process.env.GH_TOKEN || '').trim();
  const [source, localBuildText, localCatalogText, seedText] = await Promise.all([
    readFile('src/lib/recommendations.generated.ts', 'utf8'),
    readFile('dist/data/build-info.json', 'utf8'),
    readFile('dist/data/catalog.json', 'utf8'),
    readFile('data/recommendations-research.json', 'utf8')
  ]);
  const recommendations = parseGeneratedRecommendations(source);
  const buildInfo = JSON.parse(localBuildText);
  const localCatalog = JSON.parse(localCatalogText);
  const seed = JSON.parse(seedText);
  if (!Array.isArray(seed.films) || recommendations.length < 120 ||
      recommendations.length > seed.films.length ||
      Number(buildInfo.catalogRecords) !== Number(localCatalog.records?.length)) {
    throw new Error('Local production build and recommendation backlog do not agree.');
  }
  const localByUid = new Map((localCatalog.records || []).map(record => [record.uid, record]));
  const expected = recommendations.map(item => {
    const record = localByUid.get(item.uid);
    if (!record || record.kind !== 'movie' || !validHttps(record.poster?.u || record.poster_url)) {
      throw new Error('A local recommendation is missing its catalogue entry or secure poster: ' + item.uid);
    }
    return record;
  });

  const deployment = await waitForPagesDeployment({
    publishCommitSha,
    githubToken,
    maxAttempts: 90,
    pollIntervalMs: 1500
  });

  const base = new URL(DEFAULT_SITE_URL);
  let lastProblem = 'The live catalog has not switched to the expected build yet.';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const cacheKey = 'recommendations-' + publishCommitSha.slice(0, 12) + '-' +
        attempt + '-' + Date.now().toString(36);
      const infoUrl = new URL('data/build-info.json', base);
      infoUrl.searchParams.set('ca_verify', cacheKey);
      const liveInfo = await readJson(infoUrl.href);
      const infoMatches =
        liveInfo?.catalogVersion === buildInfo.catalogVersion &&
        liveInfo?.generatedAt === buildInfo.generatedAt &&
        Number(liveInfo?.catalogRecords) === Number(buildInfo.catalogRecords);
      if (!infoMatches) {
        lastProblem = 'The live build-info is still on a different catalogue version.';
      } else {
        const catalogUrl = new URL('data/catalog.json', base);
        catalogUrl.searchParams.set('ca_verify', cacheKey);
        const liveCatalog = await readJson(catalogUrl.href);
        const liveByUid = new Map((Array.isArray(liveCatalog?.records) ? liveCatalog.records : [])
          .map(record => [record.uid, record]));
        const missing = expected.filter(record => {
          const actual = liveByUid.get(record.uid);
          return !actual || actual.title !== record.title ||
            Number(actual.year) !== Number(record.year) ||
            !validHttps(actual.poster?.u || actual.poster_url);
        });
        if (!missing.length) {
          const result = {
            verified: true,
            recommendations: recommendations.length,
            backlogTotal: seed.films.length,
            catalogRecords: Number(liveInfo.catalogRecords),
            catalogVersion: liveInfo.catalogVersion,
            pagesRun: deployment.runId,
            pagesRunSuperseded: deployment.superseded === true,
            attempts: attempt
          };
          console.log(JSON.stringify(result, null, 2));
          if (process.env.GITHUB_STEP_SUMMARY) {
            const { appendFile } = await import('node:fs/promises');
            await appendFile(process.env.GITHUB_STEP_SUMMARY, [
              '## GitHub Pages recommendation batch verification',
              '',
              '- Published recommendations: **' + result.recommendations + ' / ' + result.backlogTotal + '**',
              '- Live catalogue records: **' + result.catalogRecords + '**',
              '- Secure posters and exact identities: **verified for every recommendation**',
              '- Pages deployment run: **' + result.pagesRun + '**'
            ].join('\\n') + '\\n');
          }
          return;
        }
        lastProblem = missing.length + ' recommendation identities or posters are not visible on Pages yet.';
      }
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : 'A temporary live Pages request failed.';
    }
    if (attempt < MAX_ATTEMPTS) await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error('Pages deployment finished, but the full recommendation list did not become live. ' + lastProblem);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
