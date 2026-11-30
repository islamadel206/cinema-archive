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

function imageOptions(size, format) {
  const dimensions = size === "retina"
    ? { width: 684, height: 1026, quality: 82 }
    : { width: 342, height: 513, quality: 78 };
  return { ...dimensions, format };
}

function imageFormatForAccept(accept) {
  const value = String(accept || "").toLowerCase();
  if (/image\/avif/.test(value)) return "avif";
  if (/image\/webp/.test(value)) return "webp";
  return "jpeg";
}

const MAX_IMAGE_REDIRECTS = 3;
const IMAGE_UPSTREAM_TIMEOUT_MS = 15_000;

// Do not let fetch() follow a redirect before the next URL has passed the
// same strict host/path allowlist as the original image URL. One deadline
// covers the complete redirect chain rather than resetting at every hop.
async function fetchAllowedImage(sourceUrl, init) {
  let current = new URL(sourceUrl);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(
    new DOMException("image upstream timed out", "TimeoutError")
  ), IMAGE_UPSTREAM_TIMEOUT_MS);

  try {
    for (let redirects = 0; redirects <= MAX_IMAGE_REDIRECTS; redirects++) {
      if (!allowedImageTarget(current)) {
        throw new Error("image redirect target is not allowed");
      }

      const response = await fetch(current.toString(), {
        ...init,
        redirect: "manual",
        signal: controller.signal
      });
      if (response.status < 300 || response.status >= 400) return response;

      const location = response.headers.get("Location");
      try { await response.body?.cancel(); } catch {}
      if (!location || redirects >= MAX_IMAGE_REDIRECTS) {
        throw new Error("image redirect limit exceeded");
      }

      let next;
      try { next = new URL(location, current); } catch {
        throw new Error("invalid image redirect");
      }
      if (!allowedImageTarget(next)) {
        throw new Error("image redirect target is not allowed");
      }
      current = next;
    }
    throw new Error("image redirect limit exceeded");
  } finally {
    clearTimeout(timeoutId);
  }
}

function imageErrorResponse(message,status,headers){
  const responseHeaders=new Headers(headers);
  responseHeaders.set("Content-Type","text/plain; charset=utf-8");
  responseHeaders.set("Cache-Control","no-store, max-age=0");
  responseHeaders.set("CDN-Cache-Control","no-store");
  responseHeaders.set("Cloudflare-CDN-Cache-Control","no-store");
  return new Response(message,{status,headers:responseHeaders});
}

async function imageResponse(sourceUrl,size,format,headers,accept){
  const outputFormat = format === 'auto' ? imageFormatForAccept(accept) : format;
  const options=imageOptions(size, outputFormat);
  const accepted=accept||"image/avif,image/webp,image/*,*/*;q=0.8";
  try{
    const transformed=await fetchAllowedImage(sourceUrl,{
      headers:{"Accept":accepted},
      cf:{
        image:{
          width:options.width,
          height:options.height,
          fit:"scale-down",
          format:options.format,
          quality:options.quality
        }
      }
    });
    const type=transformed.headers.get("Content-Type")||"";
    if(transformed.ok&&/^image\//i.test(type)){
      const responseHeaders=new Headers(transformed.headers);
      for(const [key,value] of Object.entries(headers))responseHeaders.set(key,value);
      responseHeaders.set("Cache-Control","public, max-age=86400, stale-while-revalidate=604800");
      responseHeaders.set("Vary","Origin, Accept");
      responseHeaders.set("X-Content-Type-Options","nosniff");
      responseHeaders.set("X-Cinema-Archive-Image-Mode","transformed");
      responseHeaders.set("X-Cinema-Archive-Image-Variant",size);
      responseHeaders.set("X-Cinema-Archive-Image-Format",type.split(";")[0].trim().toLowerCase());
      return new Response(transformed.body,{status:transformed.status,headers:responseHeaders});
    }
    try{await transformed.body?.cancel()}catch{}
  }catch{
    // Retry the trusted source directly if Cloudflare image transformation fails.
  }

  // Keep a poster available when transformations are unavailable or capped,
  // but never return an HTML/error body with an image cache lifetime.
  const original=await fetchAllowedImage(sourceUrl,{
    headers:{"Accept":accepted}
  });
  const originalType=original.headers.get("Content-Type")||"";
  if(!original.ok||!/^image\//i.test(originalType)){
    const status=original.status===404?404:502;
    try{await original.body?.cancel()}catch{}
    return imageErrorResponse("image source unavailable",status,headers);
  }

  const responseHeaders=new Headers(original.headers);
  for(const [key,value] of Object.entries(headers))responseHeaders.set(key,value);
  responseHeaders.set("Cache-Control","public, max-age=86400, stale-while-revalidate=604800");
  responseHeaders.set("Vary","Origin, Accept");
  responseHeaders.set("X-Content-Type-Options","nosniff");
  responseHeaders.set("X-Cinema-Archive-Image-Mode","original-fallback");
  responseHeaders.set("X-Cinema-Archive-Image-Variant",size);
  responseHeaders.set("X-Cinema-Archive-Image-Format",originalType.split(";")[0].trim().toLowerCase());
  return new Response(original.body,{status:original.status,headers:responseHeaders});
}

export default {
  async fetch(request) {
    const requestUrl = new URL(request.url);
    const isImage = requestUrl.pathname === "/image";
    const headers = corsHeaders(request);

    if (request.method === "OPTIONS") {
      if (!allowedPageRequest(request)) return imageErrorResponse("forbidden origin",403,headers);
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "GET") {
      return isImage
        ? imageErrorResponse("method not allowed",405,headers)
        : new Response("method not allowed", { status: 405, headers });
    }

    if (isImage) {
      if (!allowedPageRequest(request)) return imageErrorResponse("forbidden origin",403,headers);
      const rawTarget = requestUrl.searchParams.get("url");
      const size = requestUrl.searchParams.get("size") || "card";
      const format = requestUrl.searchParams.get("format") || "auto";
      if (!rawTarget || rawTarget.length > 4096 ||
          !["card", "retina"].includes(size) ||
          !["auto", "webp", "avif", "jpeg"].includes(format)) {
        return imageErrorResponse("bad image request",400,headers);
      }
      let target;
      try { target = new URL(rawTarget); } catch {
        return imageErrorResponse("bad image URL",400,headers);
      }
      if (!allowedImageTarget(target)) return imageErrorResponse("forbidden image source",403,headers);
      try {
        return await imageResponse(target, size, format, headers, request.headers.get("Accept"));
      } catch {
        return imageErrorResponse("image source unavailable",502,headers);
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
