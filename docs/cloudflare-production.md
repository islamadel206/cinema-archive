# Cloudflare Worker — production hardening

## Current deployment state

The application reads its Worker HTTPS origin from `assets/data/worker-config.json` (currently `https://cinema-archive.islamnew2040.workers.dev`). The production build injects this origin into the Service Worker and initial HTML; the live canary reads the same config.

The repository contains the Worker source and Wrangler configuration, but a GitHub push does not itself prove that Cloudflare deployed that source. The `worker-live-smoke.yml` workflow checks the deployed endpoint and requires the transformed-response headers added by the current source.

Cloudflare documents `workers.dev` as a Free/hobby-oriented hostname and recommends a Worker Route or Custom Domain for production use. Zone-level WAF Rate Limiting rules are configured for zones, so they cannot be applied to this managed `workers.dev` hostname in the same way as a hostname inside a zone you control.

## Required dashboard change

1. In Cloudflare, open **Workers & Pages → cinema-archive → Settings → Domains & Routes**.
2. Add a **Custom Domain** under a DNS zone that belongs to your Cloudflare account, for example `images.your-domain.example`. Use a real domain you control; do not copy this example literally.
3. Wait until Cloudflare shows the custom domain as active and verify that the Worker returns an image through it.
4. Change only `baseUrl` in `assets/data/worker-config.json` to the exact active HTTPS origin. The production build injects it into the Service Worker and HTML.
5. Run the full browser suite and Worker live canary against the configured hostname.
6. Set `workers_dev` in `wrangler.jsonc` to `false` only after the custom hostname is active and verified. Legacy `workers.dev` cache recognition remains enabled to promote existing cached image bytes.

## TMDB year-search routes

The add-work dialog uses the protected Worker routes `/tmdb/year?year=2014&page=1` and `/tmdb/resolve?kind=movie&id=550`.

1. Add `TMDB_READ_ACCESS_TOKEN` under **Workers & Pages → cinema-archive → Settings → Variables and Secrets** as a **Secret**. Use the API Read Access Token from TMDB, not the v3 API key. Never place it in `worker-config.json`, browser code, repository files, or workflow logs.
2. Deploy the updated `cinema-proxy-worker.js` from the repository to the existing `cinema-archive` Worker. The GitHub Pages deployment does not deploy this Worker. If the Worker is connected to Cloudflare Workers Builds, verify that the deployment source is this repository and that the build completes; otherwise use the Cloudflare editor, replace the Worker code with the current repository file, and click **Deploy**.
3. Confirm that the `TMDB_READ_ACCESS_TOKEN` Secret is still present after deployment.
4. Run `node scripts/worker-live-smoke.mjs` or the GitHub Actions workflow **Cloudflare image Worker verification**. The canary checks both the protected TMDB year-search route and the transformed poster endpoint.

The year-search Worker queries movie and TV discovery separately through TMDB, but uses TMDB only to discover candidate titles. For each candidate it resolves the IMDb ID, requests rating and vote count from Agregarr's proxy of IMDb's official daily ratings dataset, and sorts by IMDb rating then IMDb vote count. The minimum threshold is 1,000 IMDb votes, not TMDB votes. The Worker caches external-ID lookups for 30 days, ratings responses for one hour, and the combined discovery response for six hours. Results without a verified IMDb ID and rating record are omitted; if Agregarr is unavailable, the route returns an explicit error instead of silently falling back to TMDB statistics. The existing admin-only add-work workflow receives the verified IMDb ID directly from the search result. TMDB attribution and the approved logo/disclaimer remain required because TMDB is still used for candidate discovery.

## Storage and cache safety

CacheStorage is best-effort: if opening a cache or writing an entry fails, the Service Worker returns the network response instead of failing the page or image. The Chromium suite injects `QuotaExceededError` into image, catalog, and document requests to verify those fallbacks. Background poster warming checks `navigator.storage.estimate()`, reserves space, and skips or limits bulk downloads when free storage is low. Favorites and watched marks can be exported/imported as a JSON backup; browser cache bytes are intentionally not part of that backup. Failed localStorage writes are surfaced in the UI so a visitor knows that the current changes exist only in the current session.

The first visit also asks the active Service Worker to pin the current hashed JavaScript/CSS entry bundles. Old bundles are kept under a small LRU budget to bridge the short HTML revalidation window. This reduces the risk that cached HTML from a rolling deployment references a bundle that has already been deleted.

## Rate limiting

After the Worker is available on your custom hostname, create a Rate Limiting rule in the zone for the `/image` path. Use per-IP counting. A conservative starting point is 60 requests per 10 seconds with a short block/mitigation window; tune it from actual image traffic before tightening it further.

On plans that support the Host and Method fields, match the exact Worker hostname, `/image`, and GET. On plans with a restricted expression field set, scope the rule to the dedicated custom hostname and match the path only. Do not create a path-only rule on a shared hostname unless you are comfortable affecting other routes using the same path.

CORS, Origin, and Referer checks are useful browser controls but are not authentication or a dependable abuse limit.

## Verification

- Unit redirect tests: `npm run test:worker`
- Live endpoint canary: `node scripts/worker-live-smoke.mjs`
- Automated live check: GitHub Actions workflow **Cloudflare image Worker verification**

The repository cannot create the Custom Domain or WAF rule without access to your Cloudflare account and a domain already active in its zone. The Worker source requests explicit WebP when the page asks for it, and the live canary verifies the actual `image/webp` MIME type.
