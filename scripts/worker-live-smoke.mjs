const WORKER_BASE = 'https://cinema-archive.islamnew2040.workers.dev';
const SOURCE = 'https://images.metahub.space/poster/small/tt2467372/img';
const REFERER = 'https://islamadel206.github.io/cinema-archive/';
const MAX_ATTEMPTS = 12;
const RETRY_DELAY_MS = 15_000;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function verifyWorker() {
  const url = new URL('/image', WORKER_BASE);
  url.searchParams.set('url', SOURCE);
  url.searchParams.set('size', 'card');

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
      if (response.ok && /^image\//i.test(type) && mode === 'transformed' && variant === 'card') {
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > 0 && bytes.byteLength < 512 * 1024) {
          console.log(JSON.stringify({
            status: response.status,
            mode,
            variant,
            contentType: type,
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

  throw new Error('Live Cloudflare image Worker is not serving the transformed card preset: ' + lastFailure);
}

await verifyWorker();
