// Cloudflare Worker: proxy محدود لمصادر CINÉMA المطلوبة فقط.
// النشر: Cloudflare Dashboard → Workers → Create → الصق الكود → Deploy.
// ضع رابط الـ Worker في window.CINEMA_PROXY داخل assets/js/config.js.
const ALLOWED = ['v3.sg.media-imdb.com', 'v3-cinemeta.strem.io', 'api.agregarr.org'];
const ORIGINS = ['https://islamadel206.github.io'];

function allowedTarget(url) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;

  if (url.hostname === 'v3.sg.media-imdb.com') {
    return /^\/suggestion\/x\/[^/]+\.json$/.test(url.pathname);
  }

  if (url.hostname === 'v3-cinemeta.strem.io') {
    return /^\/(?:catalog\/(?:movie|series)\/top\/search=[^/]+\.json|meta\/(?:movie|series)\/tt\d{5,12}\.json)$/.test(url.pathname);
  }

  if (url.hostname === 'api.agregarr.org') {
    const ids = url.searchParams.getAll('id');
    return url.pathname === '/api/ratings' &&
      ids.length > 0 && ids.length <= 100 &&
      ids.every(id => /^tt\d{5,12}$/.test(id));
  }

  return false;
}

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin');
    if (!ORIGINS.includes(origin)) {
      return new Response('forbidden origin', { status: 403 });
    }

    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff'
    };

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }
    if (req.method !== 'GET') {
      return new Response('method not allowed', { status: 405, headers: cors });
    }

    const target = new URL(req.url).searchParams.get('url');
    if (!target || target.length > 8192) {
      return new Response('bad url', { status: 400, headers: cors });
    }

    let url;
    try {
      url = new URL(target);
    } catch {
      return new Response('bad url', { status: 400, headers: cors });
    }

    if (!ALLOWED.includes(url.hostname) || !allowedTarget(url)) {
      return new Response('forbidden target', { status: 403, headers: cors });
    }

    // CORS is not authentication: apply a Cloudflare WAF rate-limit rule to this Worker.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const upstream = await fetch(url.toString(), {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        redirect: 'manual',
        signal: controller.signal,
        cf: { cacheTtl: 86400, cacheEverything: true }
      });

      // Do not follow a redirect from an allowed host to an arbitrary destination.
      if (upstream.status >= 300 && upstream.status < 400) {
        try { await upstream.body?.cancel(); } catch {}
        return new Response('upstream redirects are blocked', {
          status: 502,
          headers: { ...cors, 'Cache-Control': 'no-store' }
        });
      }

      const headers = {
        ...cors,
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
        'Cache-Control': upstream.ok ? 'public, max-age=86400' : 'no-store'
      };

      return new Response(upstream.body, { status: upstream.status, headers });
    } catch {
      return new Response('upstream unavailable', {
        status: 502,
        headers: { ...cors, 'Cache-Control': 'no-store' }
      });
    } finally {
      clearTimeout(timeout);
    }
  }
};