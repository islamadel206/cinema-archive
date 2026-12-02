import { appendFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const DEFAULT_SITE_URL = 'https://islamadel206.github.io/cinema-archive/';
const REQUEST_TIMEOUT_MS = 8000;

function safeSiteUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.hostname !== 'islamadel206.github.io' ||
      url.pathname !== '/cinema-archive/' || url.username || url.password) {
    throw new Error('Live verification is restricted to the official CINÉMA ARCHIVE Pages origin.');
  }
  return url;
}

function validHttpsPoster(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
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

export async function verifyLivePages({
  expectedBuildInfo,
  expectedRecord,
  fetchImpl = fetch,
  siteUrl = DEFAULT_SITE_URL,
  maxAttempts = 90,
  pollIntervalMs = 1500,
  sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms)),
  onAttempt = () => {}
}) {
  if (!expectedBuildInfo || !/^[a-f0-9]{20}$/.test(String(expectedBuildInfo.catalogVersion || '')) ||
      !expectedBuildInfo.generatedAt || !Number.isSafeInteger(Number(expectedBuildInfo.catalogRecords))) {
    throw new Error('The local production build-info is missing its expected catalog version.');
  }
  if (!expectedRecord?.uid || !/^ca-[a-z0-9-]{3,180}$/i.test(String(expectedRecord.uid))) {
    throw new Error('The expected new catalog record is missing or invalid.');
  }

  const base = safeSiteUrl(siteUrl);
  const startedAt = Date.now();
  let lastProblem = 'The new deployment has not reached GitHub Pages yet.';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const cacheKey = [
      String(process.env.GITHUB_RUN_ID || 'verify'),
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
        lastProblem = 'The live build-info is still on an older catalog version.';
      } else {
        const catalogUrl = new URL('data/catalog.json', base);
        catalogUrl.searchParams.set('ca_verify', cacheKey);
        const liveCatalog = await readJson(fetchImpl, catalogUrl.href);
        const record = Array.isArray(liveCatalog?.records)
          ? liveCatalog.records.find(item => item?.uid === expectedRecord.uid)
          : null;
        const recordMatches = liveCatalog?.schemaVersion === 1 && !!record &&
          record.title === expectedRecord.title &&
          Number(record.year) === Number(expectedRecord.year) &&
          String(record.kind).toLowerCase() === String(expectedRecord.kind).toLowerCase() &&
          validHttpsPoster(record.poster?.u || record.poster_url);

        if (recordMatches) {
          const result = {
            verified: true,
            uid: record.uid,
            title: record.title,
            year: record.year,
            kind: record.kind,
            catalogVersion: liveInfo.catalogVersion,
            catalogRecords: Number(liveInfo.catalogRecords),
            elapsedMs: Date.now() - startedAt,
            attempts: attempt
          };
          const summary = [
            '## GitHub Pages live catalog verification',
            '',
            '- Result: **verified**',
            '- Work: **' + result.title + '** (' + result.year + ', ' + result.kind + ')',
            '- UID: `' + result.uid + '`',
            '- Catalog records: **' + result.catalogRecords + '**',
            '- Catalog version: `' + result.catalogVersion + '`',
            '- Verification time: **' + result.elapsedMs + ' ms** (' + result.attempts + ' attempts)'
          ].join('\n') + '\n';
          if (process.env.GITHUB_STEP_SUMMARY) {
            await appendFile(process.env.GITHUB_STEP_SUMMARY, summary).catch(() => {});
          }
          console.log(JSON.stringify(result));
          return result;
        }
        lastProblem = !record
          ? 'The live catalog version is current, but the requested work is not present.'
          : 'The work is present, but its title, year, type, or HTTPS poster did not pass verification.';
      }
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : 'A temporary Pages verification request failed.';
    }

    onAttempt({ attempt, maxAttempts, lastProblem });
    if (attempt < maxAttempts) await sleep(pollIntervalMs);
  }

  throw new Error(
    'GitHub Pages did not serve the verified work before the live-publication check expired. ' +
    lastProblem + ' The source is saved, but the workflow will not report the work as published.'
  );
}

async function main() {
  const uid = String(process.env.ADD_WORK_UID || '').trim();
  if (!uid) throw new Error('ADD_WORK_UID is required for live Pages verification.');

  const [infoText, catalogText] = await Promise.all([
    readFile(resolve('data/build-info.json'), 'utf8'),
    readFile(resolve('data/catalog.json'), 'utf8')
  ]);
  const expectedBuildInfo = JSON.parse(infoText);
  const expectedCatalog = JSON.parse(catalogText);
  const expectedRecord = expectedCatalog.records?.find(item => item?.uid === uid);
  if (!expectedRecord) throw new Error('The requested UID is missing from the locally built production catalog.');

  console.log('Waiting for the official Pages URL to serve the exact catalog version and verified work record.');
  await verifyLivePages({ expectedBuildInfo, expectedRecord });
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
