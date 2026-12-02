import { readFile } from 'node:fs/promises';

const workerConfig = JSON.parse(await readFile(new URL('../assets/data/worker-config.json', import.meta.url), 'utf8'));
const WORKER_BASE = new URL(workerConfig.baseUrl).origin;
const SOURCE = 'https://images.metahub.space/poster/small/tt2467372/img';
const REFERER = 'https://islamadel206.github.io/cinema-archive/';
const ORIGIN = 'https://islamadel206.github.io';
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

async function verifyDeleteWorkHealth() {
  const response = await fetch(new URL('/delete-work/health', WORKER_BASE), {
    headers: { Origin: ORIGIN, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store'
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.delete_work_available !== true) {
    throw new Error('The live Worker delete service is not configured and ready: ' +
      JSON.stringify({ status: response.status, error: body?.error || null }));
  }
  console.log('Live delete-work readiness passed: endpoint and required Worker secrets are present.');
}

async function verifyDeleteWorkRoute() {
  const url = new URL('/delete-work', WORKER_BASE);
  let lastResult = null;
  for (let attempt = 1; attempt <= 18; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Origin: 'https://untrusted.example',
          'Content-Type': 'application/json'
        },
        body: '{}',
        signal: AbortSignal.timeout(10000)
      });
      const body = await response.json().catch(() => null);
      lastResult = { status: response.status, body };
      if (response.status === 403 && body?.error === 'forbidden_origin') {
        console.log('Live delete-work route origin check passed on attempt ' + attempt + '.');
        return;
      }
    } catch (error) {
      lastResult = { error: error instanceof Error ? error.message : String(error) };
    }
    // Cloudflare Workers Builds may still be rolling out the just-pushed source.
    if (attempt < 18) await new Promise(resolve => setTimeout(resolve, 5000));
  }
  throw new Error('The live Worker delete route did not become available or reject an untrusted origin: ' +
    JSON.stringify(lastResult));
}

async function verifyTmdbYearRoute() {
  const url = new URL('/tmdb/year', WORKER_BASE);
  url.searchParams.set('year', '2014');
  url.searchParams.set('page', '1');
  const response = await fetch(url, {
    method: 'GET',
    headers: { Origin: ORIGIN, Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000)
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.source !== 'IMDb' || body?.discovery_source !== 'TMDB' || body?.year !== 2014 ||
      body?.min_vote_count !== 1000 || !Array.isArray(body?.results) ||
      body.results.length === 0 ||
      !body.results.every(item => item && Number.isInteger(item.tmdb_id) &&
        /^tt\d{5,12}$/.test(item.imdb_id || '') &&
        ['movie', 'series'].includes(item.kind) && Number.isFinite(item.rating) &&
        Number.isInteger(item.votes) && item.votes >= 1000 && item.rating_source === 'IMDb')) {
    throw new Error('The live Worker IMDb-enriched year-discovery route is not ready. ' +
      JSON.stringify({ status: response.status, error: body?.error || null }));
  }
  console.log('Live IMDb year-discovery check passed: TMDB discovery is enriched with verified IMDb ratings and votes.');
}

async function verifyWorker() {
  await verifyAddWorkRoute();
  await verifyDeleteWorkHealth();
  await verifyDeleteWorkRoute();
  await verifyTmdbYearRoute();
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
