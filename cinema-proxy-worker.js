// Cloudflare Worker for CINÉMA:
// 1) restricted JSON API relay on the root URL;
// 2) optimized poster delivery on /image?url=<encoded-image>&size=card|retina.
//
// Deploy this file as a Cloudflare Worker, then set window.CINEMA_PROXY in
// assets/js/config.js to the Worker URL. The same URL enables poster CDN delivery.

const API_HOSTS = new Set([
  "v3.sg.media-imdb.com",
  "v3-cinemeta.strem.io",
  "api.agregarr.org"
]);
const IMAGE_HOSTS = new Set([
  "images.metahub.space",
  "m.media-amazon.com",
  "images-na.ssl-images-amazon.com",
  "image.tmdb.org",
  "static.tvmaze.com",
  "upload.wikimedia.org",
  "images.contentstack.io",
  "d32qys9a6wm9no.cloudfront.net"
]);
const ORIGINS = ["https://islamadel206.github.io"];

function validBaseUrl(url) {
  return url.protocol === "https:" && !url.username && !url.password &&
    !url.port && !url.hash;
}

function allowedApiTarget(url) {
  if (!validBaseUrl(url)) return false;
  if (url.hostname === "v3.sg.media-imdb.com") {
    return /^\/suggestion\/x\/[^/]+\.json$/.test(url.pathname);
  }
  if (url.hostname === "v3-cinemeta.strem.io") {
    return /^\/(?:catalog\/(?:movie|series)\/top\/search=[^/]+\.json|meta\/(?:movie|series)\/tt\d{5,12}\.json)$/.test(url.pathname);
  }
  if (url.hostname === "api.agregarr.org") {
    const ids = url.searchParams.getAll("id");
    return url.pathname === "/api/ratings" &&
      ids.length > 0 && ids.length <= 100 &&
      ids.every(id => /^tt\d{5,12}$/.test(id));
  }
  return false;
}

function allowedImageTarget(url) {
  if (!validBaseUrl(url)) return false;
  const host = url.hostname.toLowerCase();
  if (!IMAGE_HOSTS.has(host) && !host.endsWith(".mzstatic.com")) return false;

  if (host === "images.metahub.space") {
    return /^\/poster\/(?:small|medium|large)\/tt\d{5,12}\/img$/.test(url.pathname);
  }
  if (host === "image.tmdb.org") {
    return /^\/t\/p\/(?:w\d+|original)\/[^?#]+\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname);
  }
  if (host === "static.tvmaze.com") {
    return /^\/uploads\/images\/[^?#]+\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname);
  }
  if (host === "m.media-amazon.com" || host === "images-na.ssl-images-amazon.com") {
    return /^\/images\/[^?#]+\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname);
  }
  if (host === "upload.wikimedia.org") {
    return /^\/[^?#]+\.(?:jpg|jpeg|png|webp|svg)$/i.test(url.pathname);
  }
  return /\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname);
}

function allowedPageRequest(request) {
  const origin = request.headers.get("Origin");
  if (ORIGINS.includes(origin)) return true;
  // Plain cross-origin <img> requests commonly omit Origin but send Referer.
  if (!origin) {
    const referer = request.headers.get("Referer") || "";
    return ORIGINS.some(allowed => referer.startsWith(allowed + "/"));
  }
  return false;
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  const headers = {
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin, Accept",
    "X-Content-Type-Options": "nosniff"
  };
  if (ORIGINS.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function imageOptions(size) {
  return size === "retina"
    ? { width: 684, height: 1026, quality: 82 }
    : { width: 342, height: 513, quality: 78 };
}

async function imageResponse(sourceUrl, size, headers, accept) {
  const options = imageOptions(size);
  try {
    const transformed = await fetch(sourceUrl.toString(), {
      headers: { "Accept": accept || "image/avif,image/webp,image/*,*/*;q=0.8" },
      cf: {
        image: {
          width: options.width,
          height: options.height,
          fit: "scale-down",
          format: "auto",
          quality: options.quality
        }
      }
    });
    const type = transformed.headers.get("Content-Type") || "";
    if (transformed.ok && /^image\//i.test(type)) {
      const responseHeaders = new Headers(transformed.headers);
      for (const [key, value] of Object.entries(headers)) responseHeaders.set(key, value);
      responseHeaders.set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      responseHeaders.set("Vary", "Origin, Accept");
      return new Response(transformed.body, {
        status: transformed.status,
        headers: responseHeaders
      });
    }
    try { await transformed.body?.cancel(); } catch {}
  } catch {
    // Fall through to the original image if a transformation is unavailable.
  }

  // Keep every poster usable when a transform is temporarily unavailable or the
  // free monthly transformation allowance has been reached.
  const original = await fetch(sourceUrl.toString(), {
    headers: { "Accept": "image/avif,image/webp,image/*,*/*;q=0.8" },
    redirect: "follow"
  });
  const responseHeaders = new Headers(original.headers);
  for (const [key, value] of Object.entries(headers)) responseHeaders.set(key, value);
  responseHeaders.set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  return new Response(original.body, { status: original.status, headers: responseHeaders });
}

export default {
  async fetch(request) {
    const requestUrl = new URL(request.url);
    const isImage = requestUrl.pathname === "/image";
    const headers = corsHeaders(request);

    if (request.method === "OPTIONS") {
      if (!allowedPageRequest(request)) return new Response("forbidden origin", { status: 403 });
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "GET") {
      return new Response("method not allowed", { status: 405, headers });
    }

    if (isImage) {
      if (!allowedPageRequest(request)) return new Response("forbidden origin", { status: 403 });
      const rawTarget = requestUrl.searchParams.get("url");
      const size = requestUrl.searchParams.get("size") || "card";
      if (!rawTarget || rawTarget.length > 4096 || !["card", "retina"].includes(size)) {
        return new Response("bad image request", { status: 400, headers });
      }
      let target;
      try { target = new URL(rawTarget); } catch {
        return new Response("bad image URL", { status: 400, headers });
      }
      if (!allowedImageTarget(target)) return new Response("forbidden image source", { status: 403, headers });
      try {
        return await imageResponse(target, size, headers, request.headers.get("Accept"));
      } catch {
        return new Response("image source unavailable", {
          status: 502,
          headers: { ...headers, "Cache-Control": "no-store" }
        });
      }
    }

    if (!ORIGINS.includes(request.headers.get("Origin"))) {
      return new Response("forbidden origin", { status: 403, headers });
    }

    const target = requestUrl.searchParams.get("url");
    if (!target || target.length > 8192) {
      return new Response("bad url", { status: 400, headers });
    }

    let url;
    try { url = new URL(target); } catch {
      return new Response("bad url", { status: 400, headers });
    }
    if (!API_HOSTS.has(url.hostname) || !allowedApiTarget(url)) {
      return new Response("forbidden target", { status: 403, headers });
    }

    // CORS is not authentication: add a Cloudflare WAF rate-limit rule to this Worker.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const upstream = await fetch(url.toString(), {
        method: "GET",
        headers: { "Accept": "application/json" },
        redirect: "manual",
        signal: controller.signal,
        cf: { cacheTtl: 86400, cacheEverything: true }
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        try { await upstream.body?.cancel(); } catch {}
        return new Response("upstream redirects are blocked", {
          status: 502,
          headers: { ...headers, "Cache-Control": "no-store" }
        });
      }

      const responseHeaders = {
        ...headers,
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        "Cache-Control": upstream.ok ? "public, max-age=86400" : "no-store"
      };
      return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
    } catch {
      return new Response("upstream unavailable", {
        status: 502,
        headers: { ...headers, "Cache-Control": "no-store" }
      });
    } finally {
      clearTimeout(timeout);
    }
  }
};
