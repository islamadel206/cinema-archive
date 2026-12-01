import { readFile } from 'node:fs/promises';

const workerConfig = JSON.parse(await readFile(new URL('../assets/data/worker-config.json', import.meta.url), 'utf8'));
const WORKER_BASE = new URL(workerConfig.baseUrl).origin;
const SOURCE = 'https://images.metahub.space/poster/small/tt2467372/img';
const REFERER = 'https://islamadel206.github.io/cinema-archive/';
const MAX_ATTEMPTS = 12;
const RETRY_DELAY_MS = 15_000;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function verifyAddWorkRoute() {
  const url = new URL('/add-work', WORKER_BASE);
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Origin: 'https://untrusted.example',
      'Content-Type': 'application/json'
    },
    body: '{}',
    signal: AbortSignal.timeout(10_000)
  });
  const body = await response.json().catch(() => null);
  if (response.status !== 403 || body?.error !== 'forbidden_origin') {
    throw new Error('The live Worker does not expose the protected add-work route correctly: ' +
      JSON.stringify({ status: response.status, body }));
  }
  console.log('Live add-work route security check passed: untrusted origins are rejected before credentials are checked.');
}

async function verifyYearDiscovery() {
  const target = new URL('https://api.imdbapi.dev/titles');
  for (const type of ['MOVIE', 'TV_SERIES']) target.searchParams.append('types', type);
  target.searchParams.set('startYear', '2014');
  target.searchParams.set('endYear', '2014');
  target.searchParams.set('sortBy', 'SORT_BY_USER_RATING');
  target.searchParams.set('sortOrder', 'DESC');
  target.searchParams.set('limit', '5');

  const url = new URL('/', WORKER_BASE);
  url.searchParams.set('url', target.toString());
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Origin: 'https://islamadel206.github.io',
      Accept: 'application/json',
      'User-Agent': 'CINEMA-ARCHIVE-Year-Search-Canary/1.0 (+https://github.com/islamadel206/cinema-archive)'
    },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store'
  });
  const body = await response.json().catch(() => null);
  const titles = Array.isArray(body?.titles) ? body.titles : [];
  if (!response.ok || titles.length === 0) {
    throw new Error('The live Worker year-search route did not return IMDb titles: ' +
      JSON.stringify({ status: response.status, titleCount: titles.length, body }));
  }
  const first = titles[0];
  const firstRating = Number(first?.rating?.aggregateRating);
  const firstVotes = Number(first?.rating?.voteCount);
  if (!/^tt\\d{5,12}$/.test(String(first?.id || '')) ||
      !Number.isFinite(firstRating) || firstRating <= 0 || firstRating > 10 ||
      !Number.isSafeInteger(firstVotes) || firstVotes <= 0) {
    throw new Error('The live Worker year-search route returned no usable IMDb rating/vote data: ' +
      JSON.stringify({ id: first?.id, rating: first?.rating }));
  }
  console.log(JSON.stringify({
    liveYearSearch: 'passed',
    year: 2014,
    results: titles.length,
    firstTitle: first.primaryTitle || first.originalTitle,
    rating: firstRating,
    votes: firstVotes
  }));
}

async function verifyWorker() {
  await verifyAddWorkRoute();
  await verifyYearDiscovery();
  const url = new URL('/image', WORKER_BASE);
  url.searchParams.set('url', SOURCE);
  url.searchParams.set('size', 'card');
  url.searchParams.set('format', 'webp');

  let lastFailure = 'no response';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
          Referer: REFERER,
          'User-Agent': 'CINEMA-ARCHIVE-Worker-Canary/1.0 (+https://github.com/islamadel206/cinema-archive)'
        },
        signal: controller.signal
      });

      const mode = response.headers.get('x-cinema-archive-image-mode');
      const variant = response.headers.get('x-cinema-archive-image-variant');
      const type = response.headers.get('content-type') || '';
      const outputFormat = response.headers.get('x-cinema-archive-image-format') || '';
      if (response.ok && type.split(';')[0].trim().toLowerCase() === 'image/webp' &&
          outputFormat === 'image/webp' && mode === 'transformed' && variant === 'card') {
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > 0 && bytes.byteLength < 512 * 1024) {
          console.log(JSON.stringify({
            status: response.status,
            mode,
            variant,
            contentType: type,
            outputFormat,
            bytes: bytes.byteLength,
            attempt
          }));
          return;
        }
        lastFailure = 'unexpected transformed image byte size: ' + bytes.byteLength;
      } else {
        lastFailure = 'status=' + response.status + ', type=' + type +
          ', mode=' + mode + ', variant=' + variant;
        try { await response.body?.cancel(); } catch {}
      }
    } catch (error) {
      lastFailure = error instanceof Error ? error.message : String(error);
    } finally {
      clearTimeout(timer);
    }

    if (attempt < MAX_ATTEMPTS) {
      console.log('Worker canary attempt ' + attempt + ' not ready: ' + lastFailure);
      await wait(RETRY_DELAY_MS);
    }
  }

  throw new Error('Live Cloudflare image Worker is not serving a genuinely transformed WebP card preset: ' + lastFailure);
}

await verifyWorker();
