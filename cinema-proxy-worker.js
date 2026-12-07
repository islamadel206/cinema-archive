// Cloudflare Worker for CINÉMA:
// 1) restricted JSON API relay on the root URL;
// 2) optimized poster delivery on /image?url=<encoded-image>&size=card|retina.
//
// Deploy this file as a Cloudflare Worker, then set window.CINEMA_PROXY in
// assets/js/config.js to the Worker URL. The same URL enables poster CDN delivery.

const API_HOSTS = new Set([
  "v3.sg.media-imdb.com",
  "v3-cinemeta.strem.io",
  "api.agregarr.org",
  "api.imdbapi.dev"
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
  if (url.hostname === "api.imdbapi.dev") {
    if (url.pathname === "/search/titles") {
      const allowedKeys = new Set(["query", "limit"]);
      for (const key of url.searchParams.keys()) {
        if (!allowedKeys.has(key)) return false;
      }
      const query = String(url.searchParams.get("query") || "").trim();
      const limit = Number(url.searchParams.get("limit"));
      return query.length >= 2 && query.length <= 120 &&
        Number.isInteger(limit) && limit >= 1 && limit <= 12;
    }
    if (url.pathname !== "/titles") return false;
    const allowedKeys = new Set([
      "types", "startYear", "endYear", "sortBy", "sortOrder", "limit", "minVoteCount"
    ]);
    for (const key of url.searchParams.keys()) {
      if (!allowedKeys.has(key)) return false;
    }
    const types = url.searchParams.getAll("types");
    const allowedTypes = new Set(["MOVIE", "TV_MOVIE", "TV_SERIES", "TV_MINI_SERIES"]);
    const startYear = Number(url.searchParams.get("startYear"));
    const endYear = Number(url.searchParams.get("endYear"));
    const limit = Number(url.searchParams.get("limit"));
    const minVotes = url.searchParams.has("minVoteCount")
      ? Number(url.searchParams.get("minVoteCount")) : 0;
    return types.length > 0 && types.length <= 4 &&
      new Set(types).size === types.length && types.every(type => allowedTypes.has(type)) &&
      Number.isInteger(startYear) && startYear >= 1900 && startYear <= 2200 &&
      Number.isInteger(endYear) && endYear === startYear &&
      url.searchParams.get("sortBy") === "SORT_BY_USER_RATING" &&
      url.searchParams.get("sortOrder") === "DESC" &&
      Number.isInteger(limit) && limit >= 1 && limit <= 50 &&
      Number.isInteger(minVotes) && minVotes >= 0 && minVotes <= 1000000000;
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
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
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

async function jsonApiResponse(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0"
    }
  });
}

function addWorkInputIsValid(input) {
  const hasAdminToken = typeof input?.admin_token === "string" &&
    input.admin_token.length >= 32 && input.admin_token.length <= 512;
  const hasSessionToken = typeof input?.session_token === "string" &&
    input.session_token.length >= 32 && input.session_token.length <= 2048;
  return !!input && typeof input === "object" &&
    typeof input.title === "string" && input.title.trim().length >= 2 && input.title.trim().length <= 140 &&
    ["movie", "series"].includes(input.kind) &&
    Number.isInteger(Number(input.year)) && Number(input.year) >= 1900 && Number(input.year) <= 2200 &&
    /^tt\d{5,12}$/.test(String(input.imdb_id || "")) &&
    /^[a-z0-9-]{20,80}$/i.test(String(input.request_id || "")) &&
    (hasSessionToken || (typeof input.turnstile_token === "string" &&
      input.turnstile_token.length >= 10 && input.turnstile_token.length <= 4096)) &&
    (hasAdminToken || hasSessionToken);
}

async function verifyAddWorkHuman(request, env, token) {
  const secret = String(env?.TURNSTILE_SECRET || "").trim();
  if (!secret) return { ok: false, unavailable: true };
  const params = new URLSearchParams({ secret, response: token });
  const remoteIp = request.headers.get("CF-Connecting-IP");
  if (remoteIp) params.set("remoteip", remoteIp);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return { ok: false, unavailable: true };
  const result = await response.json();
  return {
    ok: result?.success === true &&
      result?.hostname === "islamadel206.github.io" &&
      result?.action === "add_work",
    unavailable: false
  };
}

async function verifyAdminToken(provided, expected) {
  if (provided.length < 32 || provided.length > 512 ||
      expected.length < 32 || expected.length > 512) return false;
  const encoder = new TextEncoder();
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected))
  ]);
  const left = new Uint8Array(providedDigest);
  const right = new Uint8Array(expectedDigest);
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

const ADD_WORK_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const normalized = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function addWorkSessionKey(secret, usages) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages
  );
}

async function createAddWorkSession(secret) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = {
    scope: "cinema-archive:add-work",
    iat: issuedAt,
    exp: issuedAt + ADD_WORK_SESSION_TTL_SECONDS
  };
  const encodedPayload = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await addWorkSessionKey(secret, ["sign"]);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(encodedPayload)
  );
  return {
    token: encodedPayload + "." + base64UrlEncode(new Uint8Array(signature)),
    expiresAt: payload.exp
  };
}

async function verifyAddWorkSession(token, secret) {
  if (typeof token !== "string" || token.length < 32 || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
    const now = Math.floor(Date.now() / 1000);
    if (payload?.scope !== "cinema-archive:add-work" ||
        !Number.isInteger(payload?.iat) || !Number.isInteger(payload?.exp) ||
        payload.iat > now + 60 || payload.exp <= now ||
        payload.exp - payload.iat > ADD_WORK_SESSION_TTL_SECONDS) return null;
    const key = await addWorkSessionKey(secret, ["verify"]);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(parts[1]),
      new TextEncoder().encode(parts[0])
    );
    return valid ? { token, expiresAt: payload.exp } : null;
  } catch {
    return null;
  }
}

async function addWorkDispatch(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const adminSecret = String(env?.ADD_WORK_ADMIN_TOKEN || "").trim();
  if (!adminSecret) {
    return jsonApiResponse({ error: "admin_access_not_configured" }, 503, headers);
  }
  const token = String(env?.GITHUB_TOKEN || "").trim();
  if (!token) {
    return jsonApiResponse({ error: "add_work_not_configured" }, 503, headers);
  }
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 10_000) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 10_000) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
    input = JSON.parse(raw);
  } catch {
    return jsonApiResponse({ error: "invalid_json" }, 400, headers);
  }
  if (!addWorkInputIsValid(input)) {
    return jsonApiResponse({ error: "invalid_add_work_input" }, 400, headers);
  }

  let adminSession = null;
  try {
    if (typeof input.session_token === "string" && input.session_token) {
      // A previously issued, signed 30-day owner session is the authorization
      // check for repeat submissions. Do not make the owner solve Turnstile
      // again for every item while that session remains valid.
      adminSession = await verifyAddWorkSession(input.session_token, adminSecret);
      if (!adminSession) {
        return jsonApiResponse({ error: "admin_session_invalid" }, 403, headers);
      }
    } else {
      // First-time device activation still requires both human verification
      // and the owner-only secret before a scoped session can be issued.
      let verification;
      try {
        verification = await verifyAddWorkHuman(request, env, input.turnstile_token);
      } catch {
        return jsonApiResponse({ error: "human_verification_unavailable" }, 503, headers);
      }
      if (verification.unavailable) {
        return jsonApiResponse({ error: "human_verification_not_configured" }, 503, headers);
      }
      if (!verification.ok) {
        return jsonApiResponse({ error: "human_verification_failed" }, 403, headers);
      }

      const adminAuthorized = await verifyAdminToken(String(input.admin_token || ""), adminSecret);
      if (!adminAuthorized) {
        return jsonApiResponse({ error: "admin_verification_failed" }, 403, headers);
      }
      adminSession = await createAddWorkSession(adminSecret);
    }
  } catch {
    return jsonApiResponse({ error: "admin_verification_unavailable" }, 503, headers);
  }

  const workflowUrl = "https://api.github.com/repos/islamadel206/cinema-archive/actions/workflows/add-work.yml/dispatches";
  const dispatch = await fetch(workflowUrl, {
    method: "POST",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "CINEMA-ARCHIVE-Add-Work",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      ref: "main",
      inputs: {
        title: input.title.trim(),
        kind: input.kind,
        year: String(Number(input.year)),
        imdb_id: String(input.imdb_id),
        request_id: String(input.request_id)
      }
    }),
    signal: AbortSignal.timeout(12000)
  }).catch(() => null);
  if (!dispatch) return jsonApiResponse({ error: "github_unavailable" }, 502, headers);
  // GitHub's current workflow_dispatch API returns 200; accept 204 for older compatible responses.
  if (dispatch.status !== 200 && dispatch.status !== 204) {
    const detail = await dispatch.text().catch(() => "");
    return jsonApiResponse({
      error: "github_dispatch_failed",
      status: dispatch.status,
      detail: detail.slice(0, 500),
      session_token: adminSession.token,
      session_expires_at: adminSession.expiresAt
    }, 502, headers);
  }
  return jsonApiResponse({
    accepted: true,
    request_id: input.request_id,
    session_token: adminSession.token,
    session_expires_at: adminSession.expiresAt,
    message: "تم قبول طلب الإضافة وإرساله إلى خط تجهيز الأرشيف."
  }, 202, headers);
}

async function addWorkStatus(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const requestId = new URL(request.url).searchParams.get("id") || "";
  if (!/^[a-z0-9-]{20,80}$/i.test(requestId)) {
    return jsonApiResponse({ error: "invalid_request_id" }, 400, headers);
  }
  const token = String(env?.GITHUB_TOKEN || "").trim();
  if (!token) return jsonApiResponse({ error: "add_work_not_configured" }, 503, headers);
  const url = "https://api.github.com/repos/islamadel206/cinema-archive/actions/workflows/add-work.yml/runs?per_page=50&event=workflow_dispatch";
  const response = await fetch(url, {
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "CINEMA-ARCHIVE-Add-Work"
    },
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  if (!response?.ok) return jsonApiResponse({ error: "github_status_unavailable" }, 502, headers);
  const body = await response.json();
  const runs = Array.isArray(body?.workflow_runs) ? body.workflow_runs : [];
  const run = runs.find(item =>
    String(item?.display_title || "").includes(requestId) ||
    String(item?.name || "").includes(requestId)
  );
  if (!run) {
    return jsonApiResponse({ found: false, status: "queued", request_id: requestId }, 200, headers);
  }
  const status = String(run.status || "queued");
  const conclusion = run.conclusion || null;
  const failureReport = [];
  let alreadyPresent = false;

  // Inspect the completed job once: a named no-op step distinguishes an
  // existing catalog entry from a newly added work without exposing logs.
  if (status === "completed" && Number.isSafeInteger(Number(run.id))) {
    const jobsUrl = "https://api.github.com/repos/islamadel206/cinema-archive/actions/runs/" +
      Number(run.id) + "/jobs?per_page=100";
    const jobsResponse = await fetch(jobsUrl, {
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "CINEMA-ARCHIVE-Add-Work"
      },
      signal: AbortSignal.timeout(10000)
    }).catch(() => null);

    if (jobsResponse?.ok) {
      const jobsBody = await jobsResponse.json().catch(() => ({}));
      const jobs = Array.isArray(jobsBody?.jobs) ? jobsBody.jobs : [];
      for (const job of jobs) {
        const jobName = String(job?.name || "خطوة غير محددة").slice(0, 120);
        const steps = Array.isArray(job?.steps) ? job.steps : [];
        if (steps.some(step =>
          String(step?.name || "") === "Confirm the work is already present (no duplicate)" &&
          String(step?.conclusion || "").toLowerCase() === "success"
        )) alreadyPresent = true;
        const failedSteps = steps.filter(step => String(step?.conclusion || "").toLowerCase() === "failure");
        if (failedSteps.length) {
          for (const step of failedSteps.slice(0, 8)) {
            failureReport.push({
              job: jobName,
              step: String(step?.name || "خطوة غير مسماة").slice(0, 160),
              conclusion: "failure"
            });
          }
        } else if (job?.conclusion && !["success", "skipped"].includes(String(job.conclusion).toLowerCase())) {
          failureReport.push({
            job: jobName,
            step: "توقفت المهمة قبل تسجيل خطوة فاشلة محددة",
            conclusion: String(job.conclusion).slice(0, 40)
          });
        }
        if (failureReport.length >= 12) break;
      }
    }
  }

  return jsonApiResponse({
    found: true,
    request_id: requestId,
    status,
    conclusion,
    run_url: run.html_url || null,
    already_present: alreadyPresent,
    failure_report: failureReport
  }, 200, headers);
}


async function ownerSessionDispatch(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const adminSecret = String(env?.ADD_WORK_ADMIN_TOKEN || "").trim();
  if (!adminSecret) return jsonApiResponse({ error: "admin_access_not_configured" }, 503, headers);
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 8192) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
    input = JSON.parse(raw);
  } catch {
    return jsonApiResponse({ error: "invalid_json" }, 400, headers);
  }
  const adminToken = String(input?.admin_token || "");
  const turnstileToken = String(input?.turnstile_token || "");
  if (adminToken.length < 32 || adminToken.length > 512 ||
      turnstileToken.length < 10 || turnstileToken.length > 4096) {
    return jsonApiResponse({ error: "invalid_owner_activation_input" }, 400, headers);
  }

  try {
    const verification = await verifyAddWorkHuman(request, env, turnstileToken);
    if (verification.unavailable) {
      return jsonApiResponse({ error: "human_verification_not_configured" }, 503, headers);
    }
    if (!verification.ok) return jsonApiResponse({ error: "human_verification_failed" }, 403, headers);
    if (!await verifyAdminToken(adminToken, adminSecret)) {
      return jsonApiResponse({ error: "admin_verification_failed" }, 403, headers);
    }
    const session = await createAddWorkSession(adminSecret);
    return jsonApiResponse({
      activated: true,
      session_token: session.token,
      session_expires_at: session.expiresAt,
      message: "تم تفعيل جلسة المالك لهذا الجهاز دون إضافة أي عمل."
    }, 200, headers);
  } catch {
    return jsonApiResponse({ error: "admin_verification_unavailable" }, 503, headers);
  }
}

async function recommendationBatchDispatch(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const adminSecret = String(env?.ADD_WORK_ADMIN_TOKEN || "").trim();
  if (!adminSecret) return jsonApiResponse({ error: "admin_access_not_configured" }, 503, headers);
  const token = String(env?.GITHUB_TOKEN || "").trim();
  if (!token) return jsonApiResponse({ error: "add_work_not_configured" }, 503, headers);
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 4096) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
    input = JSON.parse(raw);
  } catch {
    return jsonApiResponse({ error: "invalid_json" }, 400, headers);
  }

  const requestId = String(input?.request_id || "").trim();
  const batchSize = Number(input?.batch_size);
  const sessionToken = String(input?.session_token || "");
  if (!/^cinema-recs-[a-f0-9]{24,40}$/i.test(requestId) ||
      ![20, 40].includes(batchSize) ||
      sessionToken.length < 32 || sessionToken.length > 2048) {
    return jsonApiResponse({ error: "invalid_recommendation_batch_input" }, 400, headers);
  }
  let adminSession;
  try {
    adminSession = await verifyAddWorkSession(sessionToken, adminSecret);
  } catch {
    return jsonApiResponse({ error: "admin_verification_unavailable" }, 503, headers);
  }
  if (!adminSession) return jsonApiResponse({ error: "admin_session_invalid" }, 403, headers);

  const workflowUrl = "https://api.github.com/repos/islamadel206/cinema-archive/actions/workflows/add-recommendations.yml/dispatches";
  const dispatch = await fetch(workflowUrl, {
    method: "POST",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "CINEMA-ARCHIVE-Recommendations",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      ref: "main",
      inputs: { request_id: requestId, batch_size: String(batchSize) }
    }),
    signal: AbortSignal.timeout(12000)
  }).catch(() => null);
  if (!dispatch) return jsonApiResponse({ error: "github_unavailable" }, 502, headers);
  if (dispatch.status !== 200 && dispatch.status !== 204) {
    const detail = await dispatch.text().catch(() => "");
    return jsonApiResponse({
      error: "github_dispatch_failed",
      status: dispatch.status,
      detail: detail.slice(0, 500)
    }, 502, headers);
  }
  return jsonApiResponse({
    accepted: true,
    request_id: requestId,
    batch_size: batchSize,
    session_expires_at: adminSession.expiresAt,
    message: "تم قبول دفعة الترشيحات وبدء تجهيزها في الخلفية."
  }, 202, headers);
}

async function recommendationBatchStatus(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const requestId = new URL(request.url).searchParams.get("id") || "";
  if (!/^cinema-recs-[a-f0-9]{24,40}$/i.test(requestId)) {
    return jsonApiResponse({ error: "invalid_request_id" }, 400, headers);
  }
  const token = String(env?.GITHUB_TOKEN || "").trim();
  if (!token) return jsonApiResponse({ error: "add_work_not_configured" }, 503, headers);
  const apiHeaders = {
    "Accept": "application/vnd.github+json",
    "Authorization": "Bearer " + token,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "CINEMA-ARCHIVE-Recommendations"
  };
  const url = "https://api.github.com/repos/islamadel206/cinema-archive/actions/workflows/add-recommendations.yml/runs?per_page=50&event=workflow_dispatch";
  const response = await fetch(url, {
    headers: apiHeaders,
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  if (!response?.ok) return jsonApiResponse({ error: "github_status_unavailable" }, 502, headers);
  const body = await response.json().catch(() => ({}));
  const runs = Array.isArray(body?.workflow_runs) ? body.workflow_runs : [];
  const run = runs.find(item =>
    String(item?.display_title || "").includes(requestId) ||
    String(item?.name || "").includes(requestId)
  );
  if (!run) return jsonApiResponse({ found: false, status: "queued", request_id: requestId }, 200, headers);

  const status = String(run.status || "queued");
  const failureReport = [];
  let activeStep = "";
  if (Number.isSafeInteger(Number(run.id))) {
    const jobsResponse = await fetch(
      "https://api.github.com/repos/islamadel206/cinema-archive/actions/runs/" + Number(run.id) + "/jobs?per_page=100",
      { headers: apiHeaders, signal: AbortSignal.timeout(10000) }
    ).catch(() => null);
    if (jobsResponse?.ok) {
      const jobsBody = await jobsResponse.json().catch(() => ({}));
      const jobs = Array.isArray(jobsBody?.jobs) ? jobsBody.jobs : [];
      for (const job of jobs) {
        const jobName = String(job?.name || "مهمة الترشيحات").slice(0, 120);
        const steps = Array.isArray(job?.steps) ? job.steps : [];
        const active = steps.find(step => String(step?.status || "") === "in_progress");
        if (active && !activeStep) activeStep = String(active.name || jobName).slice(0, 160);
        for (const step of steps.filter(item => String(item?.conclusion || "").toLowerCase() === "failure").slice(0, 8)) {
          failureReport.push({
            job: jobName,
            step: String(step?.name || "خطوة غير مسماة").slice(0, 160),
            conclusion: "failure"
          });
        }
        if (!steps.some(step => String(step?.conclusion || "").toLowerCase() === "failure") &&
            job?.conclusion && !["success", "skipped"].includes(String(job.conclusion).toLowerCase())) {
          failureReport.push({
            job: jobName,
            step: "توقفت المهمة قبل تسجيل خطوة فاشلة محددة",
            conclusion: String(job.conclusion).slice(0, 40)
          });
        }
        if (failureReport.length >= 12) break;
      }
    }
  }
  return jsonApiResponse({
    found: true,
    request_id: requestId,
    status,
    conclusion: run.conclusion || null,
    run_url: run.html_url || null,
    active_step: activeStep,
    failure_report: failureReport
  }, 200, headers);
}

async function deleteWorkDispatch(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const adminSecret = String(env?.ADD_WORK_ADMIN_TOKEN || "").trim();
  if (!adminSecret) return jsonApiResponse({ error: "admin_access_not_configured" }, 503, headers);
  const token = String(env?.GITHUB_TOKEN || "").trim();
  if (!token) return jsonApiResponse({ error: "delete_work_not_configured" }, 503, headers);

  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 4096) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
  let input;
  try {
    const raw = await request.text();
    if (raw.length > 4096) return jsonApiResponse({ error: "request_too_large" }, 413, headers);
    input = JSON.parse(raw);
  } catch {
    return jsonApiResponse({ error: "invalid_json" }, 400, headers);
  }

  const uid = String(input?.uid || "").trim();
  const requestId = String(input?.request_id || "").trim();
  const sessionToken = String(input?.session_token || "");
  if (!/^ca-[\p{L}\p{N}-]{8,180}$/u.test(uid) ||
      !/^[a-z0-9-]{20,80}$/i.test(requestId) ||
      sessionToken.length < 32 || sessionToken.length > 2048) {
    return jsonApiResponse({ error: "invalid_delete_work_input" }, 400, headers);
  }

  let adminSession;
  try {
    adminSession = await verifyAddWorkSession(sessionToken, adminSecret);
  } catch {
    return jsonApiResponse({ error: "admin_verification_unavailable" }, 503, headers);
  }
  if (!adminSession) return jsonApiResponse({ error: "admin_session_invalid" }, 403, headers);

  const workflowUrl = "https://api.github.com/repos/islamadel206/cinema-archive/actions/workflows/delete-work.yml/dispatches";
  const dispatch = await fetch(workflowUrl, {
    method: "POST",
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "CINEMA-ARCHIVE-Delete-Work",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ ref: "main", inputs: { uid, request_id: requestId } }),
    signal: AbortSignal.timeout(12000)
  }).catch(() => null);
  if (!dispatch) return jsonApiResponse({ error: "github_unavailable" }, 502, headers);
  if (dispatch.status !== 200 && dispatch.status !== 204) {
    const detail = await dispatch.text().catch(() => "");
    return jsonApiResponse({
      error: "github_dispatch_failed",
      status: dispatch.status,
      detail: detail.slice(0, 500)
    }, 502, headers);
  }
  return jsonApiResponse({
    accepted: true,
    request_id: requestId,
    uid,
    message: "تم قبول طلب الحذف وإرساله إلى خط إدارة الأرشيف."
  }, 202, headers);
}

async function deleteWorkStatus(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const requestId = new URL(request.url).searchParams.get("id") || "";
  if (!/^[a-z0-9-]{20,80}$/i.test(requestId)) {
    return jsonApiResponse({ error: "invalid_request_id" }, 400, headers);
  }
  const token = String(env?.GITHUB_TOKEN || "").trim();
  if (!token) return jsonApiResponse({ error: "delete_work_not_configured" }, 503, headers);

  const apiHeaders = {
    "Accept": "application/vnd.github+json",
    "Authorization": "Bearer " + token,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "CINEMA-ARCHIVE-Delete-Work"
  };
  const runsUrl = "https://api.github.com/repos/islamadel206/cinema-archive/actions/workflows/delete-work.yml/runs?per_page=50&event=workflow_dispatch";
  const response = await fetch(runsUrl, {
    headers: apiHeaders,
    signal: AbortSignal.timeout(10000)
  }).catch(() => null);
  if (!response?.ok) return jsonApiResponse({ error: "github_status_unavailable" }, 502, headers);

  const body = await response.json();
  const runs = Array.isArray(body?.workflow_runs) ? body.workflow_runs : [];
  const run = runs.find(item =>
    String(item?.display_title || "").includes(requestId) ||
    String(item?.name || "").includes(requestId)
  );
  if (!run) return jsonApiResponse({ found: false, status: "queued", request_id: requestId }, 200, headers);

  const status = String(run.status || "queued");
  const failureReport = [];
  if (status === "completed" && Number.isSafeInteger(Number(run.id))) {
    const jobsResponse = await fetch(
      "https://api.github.com/repos/islamadel206/cinema-archive/actions/runs/" + Number(run.id) + "/jobs?per_page=100",
      { headers: apiHeaders, signal: AbortSignal.timeout(10000) }
    ).catch(() => null);
    if (jobsResponse?.ok) {
      const jobsBody = await jobsResponse.json().catch(() => ({}));
      for (const job of Array.isArray(jobsBody?.jobs) ? jobsBody.jobs : []) {
        const jobName = String(job?.name || "مهمة الحذف").slice(0, 120);
        const steps = Array.isArray(job?.steps) ? job.steps : [];
        const failedSteps = steps.filter(step => String(step?.conclusion || "").toLowerCase() === "failure");
        for (const step of failedSteps.slice(0, 8)) {
          failureReport.push({
            job: jobName,
            step: String(step?.name || "خطوة غير مسماة").slice(0, 160),
            conclusion: "failure"
          });
        }
        if (!failedSteps.length && job?.conclusion &&
            !["success", "skipped"].includes(String(job.conclusion).toLowerCase())) {
          failureReport.push({
            job: jobName,
            step: "توقفت المهمة قبل تسجيل خطوة فاشلة محددة",
            conclusion: String(job.conclusion).slice(0, 40)
          });
        }
        if (failureReport.length >= 12) break;
      }
    }
  }

  return jsonApiResponse({
    found: true,
    request_id: requestId,
    status,
    conclusion: run.conclusion || null,
    run_url: run.html_url || null,
    failure_report: failureReport
  }, 200, headers);
}

async function deleteWorkHealth(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return jsonApiResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const ready = !!String(env?.ADD_WORK_ADMIN_TOKEN || "").trim() &&
    !!String(env?.GITHUB_TOKEN || "").trim();
  return jsonApiResponse({
    delete_work_available: ready,
    error: ready ? null : "delete_work_not_configured"
  }, ready ? 200 : 503, headers);
}

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const IMDB_MIN_VOTE_COUNT = 1000;
const TMDB_UPSTREAM_TIMEOUT_MS = 12_000;

function tmdbJsonResponse(body, status, headers, maxAge = 0) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status >= 200 && status < 300
        ? "public, max-age=" + maxAge
        : "no-store, max-age=0"
    }
  });
}

async function fetchTmdbJson(path, token, signal, cacheTtl) {
  const url = new URL(TMDB_BASE_URL + path);
  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      "Accept": "application/json",
      "Authorization": "Bearer " + token
    },
    redirect: "manual",
    signal,
    cf: { cacheTtl, cacheEverything: true }
  });
  if (response.status >= 300 && response.status < 400) {
    try { await response.body?.cancel(); } catch {}
    throw new Error("tmdb_redirect_blocked");
  }
  if (!response.ok) {
    try { await response.body?.cancel(); } catch {}
    throw new Error("tmdb_upstream_" + response.status);
  }
  const contentType = response.headers.get("Content-Type") || "";
  if (!/application\/json/i.test(contentType)) {
    try { await response.body?.cancel(); } catch {}
    throw new Error("tmdb_invalid_content_type");
  }
  return response.json();
}


async function mapWithConcurrency(items, concurrency, mapper) {
  const output = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      output[index] = await mapper(items[index], index);
    }
  }));
  return output;
}

async function fetchAgregarrRatings(imdbIds, signal) {
  const uniqueIds = [...new Set(imdbIds.filter(id => /^tt\d{5,12}$/.test(String(id || ""))))];
  if (!uniqueIds.length) return new Map();
  if (uniqueIds.length > 100) throw new Error("imdb_ratings_too_many_ids");

  const url = new URL("https://api.agregarr.org/api/ratings");
  for (const id of uniqueIds) url.searchParams.append("id", id);
  const response = await fetch(url.toString(), {
    method: "GET",
    headers: { "Accept": "application/json" },
    redirect: "manual",
    signal,
    cf: { cacheTtl: 3600, cacheEverything: true }
  });
  if (response.status >= 300 && response.status < 400) {
    try { await response.body?.cancel(); } catch {}
    throw new Error("imdb_ratings_redirect_blocked");
  }
  if (!response.ok) {
    try { await response.body?.cancel(); } catch {}
    throw new Error("imdb_ratings_upstream_" + response.status);
  }
  if (!/application\/json/i.test(response.headers.get("Content-Type") || "")) {
    try { await response.body?.cancel(); } catch {}
    throw new Error("imdb_ratings_invalid_content_type");
  }
  const payload = await response.json();
  const rows = Array.isArray(payload) ? payload : payload?.ratings;
  if (!Array.isArray(rows)) throw new Error("imdb_ratings_invalid_response");

  const requested = new Set(uniqueIds);
  const ratings = new Map();
  for (const row of rows) {
    const id = String(row?.imdbId || row?.id || "");
    const rating = Number(row?.rating);
    const votes = Number(row?.votes);
    if (requested.has(id) && /^tt\d{5,12}$/.test(id) &&
        Number.isFinite(rating) && rating > 0 && rating <= 10 &&
        Number.isSafeInteger(votes) && votes > 0) {
      ratings.set(id, { rating, votes });
    }
  }
  return ratings;
}


async function tmdbGameNightRecommendations(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return tmdbJsonResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const token = String(env?.TMDB_READ_ACCESS_TOKEN || "").trim();
  if (!token) return tmdbJsonResponse({ error: "tmdb_not_configured" }, 503, headers);

  const requestUrl = new URL(request.url);
  const genreIds = String(requestUrl.searchParams.get("genres") || "")
    .split(",").map(value => Number(value)).filter(Number.isInteger);
  const page = Number(requestUrl.searchParams.get("page") || 1);
  const coreGenres = new Set([28, 35, 80, 9648]);
  const validPair = genreIds.length === 2 &&
    new Set(genreIds).size === 2 &&
    genreIds.every(id => coreGenres.has(id));
  if (!validPair || !Number.isInteger(page) || page < 1 || page > 500 ||
      [...requestUrl.searchParams.keys()].some(key => !["genres", "page"].includes(key))) {
    return tmdbJsonResponse({ error: "invalid_recommendation_query" }, 400, headers);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TMDB_UPSTREAM_TIMEOUT_MS);
  try {
    const params = new URLSearchParams({
      include_adult: "false",
      include_video: "false",
      language: "en-US",
      page: String(page),
      primary_release_date_gte: "1995-01-01",
      primary_release_date_lte: new Date().toISOString().slice(0, 10),
      sort_by: "vote_average.desc",
      vote_average_gte: "6.7",
      vote_count_gte: "5000",
      with_genres: genreIds.join(",")
    });
    // TMDB expects dotted query keys. URLSearchParams above keeps the values
    // explicit while these names match its discover/movie API contract.
    params.delete("primary_release_date_gte");
    params.delete("primary_release_date_lte");
    params.delete("vote_average_gte");
    params.delete("vote_count_gte");
    params.set("primary_release_date.gte", "1995-01-01");
    params.set("primary_release_date.lte", new Date().toISOString().slice(0, 10));
    params.set("vote_average.gte", "6.7");
    params.set("vote_count.gte", "5000");

    const payload = await fetchTmdbJson(
      "/discover/movie?" + params.toString(),
      token,
      controller.signal,
      21_600
    );
    const rows = Array.isArray(payload?.results) ? payload.results : [];
    const candidates = rows.flatMap(item => {
      const tmdbId = Number(item?.id);
      const title = String(item?.title || item?.original_title || "").trim();
      const year = Number(String(item?.release_date || "").slice(0, 4));
      const actualGenres = [...new Set((Array.isArray(item?.genre_ids) ? item.genre_ids : [])
        .map(Number).filter(id => coreGenres.has(id)))];
      if (!Number.isSafeInteger(tmdbId) || !title || year < 1995 ||
          year > new Date().getFullYear() ||
          genreIds.some(id => !actualGenres.includes(id)) ||
          Number(item?.vote_average) < 6.7 || Number(item?.vote_count) < 5000) return [];
      return [{
        tmdb_id: tmdbId,
        title,
        year,
        genre_ids: [...new Set((Array.isArray(item?.genre_ids) ? item.genre_ids : []).map(Number))],
        poster_path: typeof item?.poster_path === "string" ? item.poster_path : "",
        tmdb_rating: Number(item?.vote_average),
        tmdb_votes: Number(item?.vote_count)
      }];
    }).slice(0, 12);

    const imdbIds = await mapWithConcurrency(candidates, 8, async item => {
      try {
        const external = await fetchTmdbJson(
          "/movie/" + item.tmdb_id + "/external_ids",
          token,
          controller.signal,
          2_592_000
        );
        const imdbId = String(external?.imdb_id || "").trim();
        return /^tt\d{5,12}$/.test(imdbId) ? imdbId : null;
      } catch (error) {
        if (/tmdb_upstream_404/.test(String(error?.message || ""))) return null;
        throw error;
      }
    });

    const validIds = imdbIds.filter(Boolean);
    let ratings = new Map();
    if (validIds.length) {
      try {
        ratings = await fetchAgregarrRatings(validIds, controller.signal);
      } catch {
        return tmdbJsonResponse({ error: "imdb_ratings_unavailable" }, 503, headers);
      }
    }

    const results = candidates.flatMap((item, index) => {
      const imdbId = imdbIds[index];
      const score = imdbId ? ratings.get(imdbId) : null;
      if (!imdbId || !score || score.rating < 7.0 || score.votes < 5000) return [];
      return [{
        tmdb_id: item.tmdb_id,
        imdb_id: imdbId,
        title: item.title,
        year: item.year,
        genre_ids: item.genre_ids,
        poster_path: item.poster_path,
        rating: score.rating,
        votes: score.votes
      }];
    }).sort((a, b) => b.rating - a.rating || b.votes - a.votes || a.title.localeCompare(b.title));

    return tmdbJsonResponse({
      source: "IMDb",
      discovery_source: "TMDB",
      genres: genreIds,
      page,
      total_pages: Math.min(500, Number(payload?.total_pages) || 0),
      min_rating: 7.0,
      min_vote_count: 5000,
      results
    }, 200, headers, 21_600);
  } catch (error) {
    const message = String(error?.message || "");
    const upstreamStatus = Number(message.match(/tmdb_upstream_(\d+)/)?.[1] || 0);
    if (upstreamStatus === 401 || upstreamStatus === 403) {
      return tmdbJsonResponse({ error: "tmdb_auth_failed" }, 503, headers);
    }
    if (upstreamStatus === 429) {
      return tmdbJsonResponse({ error: "tmdb_rate_limited" }, 503, headers);
    }
    return tmdbJsonResponse({ error: upstreamStatus ? "tmdb_upstream_error" : "tmdb_unavailable" }, 502, headers);
  } finally {
    clearTimeout(timeout);
  }
}

async function tmdbYearDiscovery(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return tmdbJsonResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const token = String(env?.TMDB_READ_ACCESS_TOKEN || "").trim();
  if (!token) return tmdbJsonResponse({ error: "tmdb_not_configured" }, 503, headers);

  const requestUrl = new URL(request.url);
  const year = Number(requestUrl.searchParams.get("year"));
  const page = Number(requestUrl.searchParams.get("page") || 1);
  if (!Number.isInteger(year) || year < 1900 || year > 2200 ||
      !Number.isInteger(page) || page < 1 || page > 500 ||
      [...requestUrl.searchParams.keys()].some(key => !["year", "page"].includes(key))) {
    return tmdbJsonResponse({ error: "invalid_tmdb_year_query" }, 400, headers);
  }

  const movieParams = new URLSearchParams({
    include_adult: "false",
    include_video: "false",
    language: "en-US",
    page: String(page),
    primary_release_year: String(year),
    sort_by: "vote_count.desc"
  });
  const tvParams = new URLSearchParams({
    include_adult: "false",
    language: "en-US",
    page: String(page),
    first_air_date_year: String(year),
    sort_by: "vote_count.desc"
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TMDB_UPSTREAM_TIMEOUT_MS);
  try {
    const [movies, shows] = await Promise.all([
      fetchTmdbJson("/discover/movie?" + movieParams.toString(), token, controller.signal, 21_600),
      fetchTmdbJson("/discover/tv?" + tvParams.toString(), token, controller.signal, 21_600)
    ]);
    const mapRows = (rows, kind) => (Array.isArray(rows) ? rows : []).flatMap(item => {
      const id = Number(item?.id);
      const title = String(kind === "movie" ? (item?.title || "") : (item?.name || "")).trim();
      const date = String(kind === "movie" ? (item?.release_date || "") : (item?.first_air_date || ""));
      const itemYear = Number(date.slice(0, 4));
      if (!Number.isSafeInteger(id) || id < 1 || !title || itemYear !== year) return [];
      return [{
        tmdb_id: id,
        kind: kind === "movie" ? "movie" : "series",
        title,
        year: itemYear,
        poster_path: typeof item?.poster_path === "string" ? item.poster_path : "",
        tmdb_votes: Number(item?.vote_count) || 0
      }];
    });

    // TMDB is used only to discover candidates. The displayed score and vote
    // count must come from IMDb's daily ratings dataset via Agregarr.
    const candidates = [...mapRows(movies?.results, "movie"), ...mapRows(shows?.results, "series")]
      .sort((a, b) => b.tmdb_votes - a.tmdb_votes || a.title.localeCompare(b.title))
      .slice(0, 40);

    const imdbIds = await mapWithConcurrency(candidates, 8, async item => {
      const type = item.kind === "movie" ? "movie" : "tv";
      try {
        const external = await fetchTmdbJson(
          "/" + type + "/" + item.tmdb_id + "/external_ids",
          token,
          controller.signal,
          2_592_000
        );
        const imdbId = String(external?.imdb_id || "").trim();
        return /^tt\d{5,12}$/.test(imdbId) ? imdbId : null;
      } catch (error) {
        if (/tmdb_upstream_404/.test(String(error?.message || ""))) return null;
        throw error;
      }
    });

    const validIds = imdbIds.filter(Boolean);
    let ratings = new Map();
    if (validIds.length) {
      try {
        ratings = await fetchAgregarrRatings(validIds, controller.signal);
      } catch {
        return tmdbJsonResponse({ error: "imdb_ratings_unavailable" }, 503, headers);
      }
    }

    const results = candidates.flatMap((item, index) => {
      const imdbId = imdbIds[index];
      const value = imdbId ? ratings.get(imdbId) : null;
      if (!imdbId || !value || value.votes < IMDB_MIN_VOTE_COUNT) return [];
      return [{
        tmdb_id: item.tmdb_id,
        imdb_id: imdbId,
        kind: item.kind,
        title: item.title,
        year: item.year,
        poster_path: item.poster_path,
        rating: value.rating,
        votes: value.votes,
        rating_source: "IMDb"
      }];
    }).sort((a, b) =>
      b.rating - a.rating || b.votes - a.votes || a.title.localeCompare(b.title)
    );

    const totalPages = Math.max(
      Math.min(500, Number(movies?.total_pages) || 0),
      Math.min(500, Number(shows?.total_pages) || 0)
    );
    return tmdbJsonResponse({
      source: "IMDb",
      discovery_source: "TMDB",
      year,
      page,
      min_vote_count: IMDB_MIN_VOTE_COUNT,
      total_pages: totalPages,
      total_results: (Number(movies?.total_results) || 0) + (Number(shows?.total_results) || 0),
      results
    }, 200, headers, 21_600);
  } catch (error) {
    const message = String(error?.message || "");
    const upstreamStatus = Number(message.match(/tmdb_upstream_(\d+)/)?.[1] || 0);
    if (upstreamStatus === 401 || upstreamStatus === 403) {
      return tmdbJsonResponse({ error: "tmdb_auth_failed" }, 503, headers);
    }
    if (upstreamStatus === 429) {
      return tmdbJsonResponse({ error: "tmdb_rate_limited" }, 503, headers);
    }
    return tmdbJsonResponse({ error: upstreamStatus ? "tmdb_upstream_error" : "tmdb_unavailable" }, 502, headers);
  } finally {
    clearTimeout(timeout);
  }
}

async function tmdbResolveExternalId(request, env, headers) {
  if (!ORIGINS.includes(request.headers.get("Origin"))) {
    return tmdbJsonResponse({ error: "forbidden_origin" }, 403, headers);
  }
  const token = String(env?.TMDB_READ_ACCESS_TOKEN || "").trim();
  if (!token) return tmdbJsonResponse({ error: "tmdb_not_configured" }, 503, headers);

  const requestUrl = new URL(request.url);
  const kind = requestUrl.searchParams.get("kind");
  const id = Number(requestUrl.searchParams.get("id"));
  if (!["movie", "series"].includes(kind) || !Number.isSafeInteger(id) || id < 1 ||
      [...requestUrl.searchParams.keys()].some(key => !["kind", "id"].includes(key))) {
    return tmdbJsonResponse({ error: "invalid_tmdb_resolve_query" }, 400, headers);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TMDB_UPSTREAM_TIMEOUT_MS);
  try {
    const type = kind === "movie" ? "movie" : "tv";
    const payload = await fetchTmdbJson("/" + type + "/" + id + "/external_ids", token, controller.signal, 2_592_000);
    const imdbId = String(payload?.imdb_id || "").trim();
    if (!/^tt\d{5,12}$/.test(imdbId)) {
      return tmdbJsonResponse({ error: "tmdb_imdb_id_missing" }, 404, headers);
    }
    return tmdbJsonResponse({ imdb_id: imdbId, tmdb_id: id, kind }, 200, headers, 2_592_000);
  } catch (error) {
    const message = String(error?.message || "");
    const upstreamStatus = Number(message.match(/tmdb_upstream_(\d+)/)?.[1] || 0);
    if (upstreamStatus === 401 || upstreamStatus === 403) {
      return tmdbJsonResponse({ error: "tmdb_auth_failed" }, 503, headers);
    }
    if (upstreamStatus === 404) return tmdbJsonResponse({ error: "tmdb_title_not_found" }, 404, headers);
    return tmdbJsonResponse({ error: "tmdb_unavailable" }, 502, headers);
  } finally {
    clearTimeout(timeout);
  }
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url);
    const isImage = requestUrl.pathname === "/image";
    const isAddWork = requestUrl.pathname === "/add-work";
    const isAddWorkStatus = requestUrl.pathname === "/add-work/status";
    const isOwnerSession = requestUrl.pathname === "/owner/session";
    const isRecommendationsAdd = requestUrl.pathname === "/recommendations/add";
    const isRecommendationsStatus = requestUrl.pathname === "/recommendations/status";
    const isDeleteWork = requestUrl.pathname === "/delete-work";
    const isDeleteWorkHealth = requestUrl.pathname === "/delete-work/health";
    const isDeleteWorkStatus = requestUrl.pathname === "/delete-work/status";
    const isTmdbYear = requestUrl.pathname === "/tmdb/year";
    const isTmdbResolve = requestUrl.pathname === "/tmdb/resolve";
    const isTmdbRecommendations = requestUrl.pathname === "/tmdb/recommendations";
    const headers = corsHeaders(request);

    if (request.method === "OPTIONS") {
      if (!ORIGINS.includes(request.headers.get("Origin"))) {
        return imageErrorResponse("forbidden origin",403,headers);
      }
      return new Response(null, { status: 204, headers });
    }
    if (isAddWork && request.method === "POST") {
      return addWorkDispatch(request, env, headers);
    }
    if (isAddWorkStatus && request.method === "GET") {
      return addWorkStatus(request, env, headers);
    }
    if (isOwnerSession && request.method === "POST") {
      return ownerSessionDispatch(request, env, headers);
    }
    if (isRecommendationsAdd && request.method === "POST") {
      return recommendationBatchDispatch(request, env, headers);
    }
    if (isRecommendationsStatus && request.method === "GET") {
      return recommendationBatchStatus(request, env, headers);
    }
    if (isDeleteWork && request.method === "POST") {
      return deleteWorkDispatch(request, env, headers);
    }
    if (isDeleteWorkHealth && request.method === "GET") {
      return deleteWorkHealth(request, env, headers);
    }
    if (isDeleteWorkStatus && request.method === "GET") {
      return deleteWorkStatus(request, env, headers);
    }
    if (isTmdbYear && request.method === "GET") {
      return tmdbYearDiscovery(request, env, headers);
    }
    if (isTmdbResolve && request.method === "GET") {
      return tmdbResolveExternalId(request, env, headers);
    }
    if (isTmdbRecommendations && request.method === "GET") {
      return tmdbGameNightRecommendations(request, env, headers);
    }
    if ((isTmdbYear || isTmdbResolve || isTmdbRecommendations) && request.method !== "GET") {
      return tmdbJsonResponse({ error: "method_not_allowed" }, 405, headers);
    }
    if ((isAddWork || isAddWorkStatus || isOwnerSession || isRecommendationsAdd ||
        isRecommendationsStatus || isDeleteWork || isDeleteWorkHealth || isDeleteWorkStatus) &&
        request.method !== "GET" && !(isAddWork && request.method === "POST") &&
        !(isOwnerSession && request.method === "POST") &&
        !(isRecommendationsAdd && request.method === "POST") &&
        !(isDeleteWork && request.method === "POST")) {
      return jsonApiResponse({ error: "method_not_allowed" }, 405, headers);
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
      const cacheTtl = url.hostname === "api.imdbapi.dev" ? 21600 : 86400;
      const upstream = await fetch(url.toString(), {
        method: "GET",
        headers: { "Accept": "application/json" },
        redirect: "manual",
        signal: controller.signal,
        cf: { cacheTtl, cacheEverything: true }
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
        "Cache-Control": upstream.ok ? "public, max-age=" + cacheTtl : "no-store"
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
