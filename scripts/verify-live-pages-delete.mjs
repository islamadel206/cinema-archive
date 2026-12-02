import { appendFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DEFAULT_SITE_URL, waitForPagesDeployment } from './verify-live-pages.mjs';

const REQUEST_TIMEOUT_MS = 8000;

function safeSiteUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== 'islamadel206.github.io' ||
      url.pathname !== '/cinema-archive/' || url.username || url.password) {
    throw new Error('Delete verification is restricted to the official CINÉMA ARCHIVE Pages origin.');
  }
  return url;
}

async function readJson(fetchImpl, url) {
  const response = await fetchImpl(url, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-cache, no-store, max-age=0'
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response?.ok) throw new Error('HTTP ' + (response?.status || 'network error'));
  return response.json();
}

export async function verifyLivePagesAbsence({
  expectedBuildInfo,
  removedUids,
  fetchImpl = fetch,
  siteUrl = DEFAULT_SITE_URL,
  maxAttempts = 60,
  pollIntervalMs = 1500,
  sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms)),
  onAttempt = () => {}
}) {
  if (!expectedBuildInfo || !/^[a-f0-9]{20}$/.test(String(expectedBuildInfo.catalogVersion || '')) ||
      !expectedBuildInfo.generatedAt || !Number.isSafeInteger(Number(expectedBuildInfo.catalogRecords))) {
    throw new Error('The local production build-info is missing its expected catalog version.');
  }
  const targets = [...new Set((removedUids || []).map(value => String(value || '').trim()).filter(Boolean))];
  if (!targets.length || targets.some(uid => !/^ca-[\p{L}\p{N}-]{8,180}$/u.test(uid))) {
    throw new Error('The removed UID list is missing or invalid.');
  }

  const base = safeSiteUrl(siteUrl);
  const startedAt = Date.now();
  let lastProblem = 'The deletion build has not reached GitHub Pages yet.';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const cacheKey = [
      String(process.env.GITHUB_RUN_ID || 'delete-verify'),
      String(attempt),
      Date.now().toString(36)
    ].join('-');
    try {
      const infoUrl = new URL('data/build-info.json', base);
      infoUrl.searchParams.set('ca_verify', cacheKey);
      const liveInfo = await readJson(fetchImpl, infoUrl.href);
      const infoMatches =
        liveInfo?.catalogVersion === expectedBuildInfo.catalogVersion &&
        liveInfo?.generatedAt === expectedBuildInfo.generatedAt &&
        Number(liveInfo?.catalogRecords) === Number(expectedBuildInfo.catalogRecords);

      if (!infoMatches) {
        lastProblem = 'The live Pages build-info is still on an older catalog version.';
      } else {
        const catalogUrl = new URL('data/catalog.json', base);
        catalogUrl.searchParams.set('ca_verify', cacheKey);
        const liveCatalog = await readJson(fetchImpl, catalogUrl.href);
        const remaining = Array.isArray(liveCatalog?.records)
          ? liveCatalog.records.filter(record => targets.includes(String(record?.uid || '')))
          : targets.map(uid => ({ uid }));

        if (liveCatalog?.schemaVersion === 1 && remaining.length === 0) {
          const result = {
            verified: true,
            removedUids: targets,
            catalogVersion: liveInfo.catalogVersion,
            catalogRecords: Number(liveInfo.catalogRecords),
            elapsedMs: Date.now() - startedAt,
            attempts: attempt
          };
          const summary = [
            '## GitHub Pages live deletion verification',
            '',
            '- Result: **verified**',
            '- Removed UID count: **' + targets.length + '**',
            '- Removed UIDs: ' + targets.join(', '),
            '- Catalog records after deletion: **' + result.catalogRecords + '**',
            '- Catalog version: ' + result.catalogVersion,
            '- Verification time: **' + result.elapsedMs + ' ms** (' + result.attempts + ' attempts)'
          ].join('\n') + '\n';
          if (process.env.GITHUB_STEP_SUMMARY) {
            await appendFile(process.env.GITHUB_STEP_SUMMARY, summary).catch(() => {});
          }
          console.log(JSON.stringify(result));
          return result;
        }
        lastProblem = 'The exact new catalog version is live, but one or more removed UIDs are still present: ' +
          remaining.map(record => record.uid).join(', ');
      }
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : 'A temporary Pages verification request failed.';
    }

    onAttempt({ attempt, maxAttempts, lastProblem });
    if (attempt < maxAttempts) await sleep(pollIntervalMs);
  }

  throw new Error('GitHub Pages did not confirm the deleted work was absent. ' + lastProblem +
    ' The source was updated, but the workflow will not report the deletion as published.');
}

async function main() {
  const removedUids = String(process.env.DELETE_WORK_UIDS || '').split(',').map(value => value.trim()).filter(Boolean);
  if (!removedUids.length) throw new Error('DELETE_WORK_UIDS is required.');

  const [infoText, catalogText] = await Promise.all([
    readFile(resolve('data/build-info.json'), 'utf8'),
    readFile(resolve('data/catalog.json'), 'utf8')
  ]);
  const expectedBuildInfo = JSON.parse(infoText);
  const localCatalog = JSON.parse(catalogText);
  const remaining = (localCatalog.records || []).filter(record => removedUids.includes(record?.uid));
  if (remaining.length) {
    throw new Error('The locally built production catalog still contains deleted UIDs: ' +
      remaining.map(record => record.uid).join(', '));
  }

  const deployment = await waitForPagesDeployment({
    publishCommitSha: process.env.PUBLISH_COMMIT_SHA,
    githubToken: process.env.GH_TOKEN || '',
    maxAttempts: 60
  });
  if (deployment.superseded) {
    console.log('The exact Pages run was superseded; the live catalog must still prove all removed UIDs are absent.');
  }
  await verifyLivePagesAbsence({ expectedBuildInfo, removedUids, maxAttempts: 60 });
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
