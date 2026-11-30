# Cloudflare Worker — production hardening

## Current deployment state

The application currently calls:

`https://cinema-archive.islamnew2040.workers.dev`

The repository contains the Worker source and Wrangler configuration, but a GitHub push does not itself prove that Cloudflare deployed that source. The `worker-live-smoke.yml` workflow checks the deployed endpoint and requires the transformed-response headers added by the current source.

Cloudflare documents `workers.dev` as a Free/hobby-oriented hostname and recommends a Worker Route or Custom Domain for production use. Zone-level WAF Rate Limiting rules are configured for zones, so they cannot be applied to this managed `workers.dev` hostname in the same way as a hostname inside a zone you control.

## Required dashboard change

1. In Cloudflare, open **Workers & Pages → cinema-archive → Settings → Domains & Routes**.
2. Add a **Custom Domain** under a DNS zone that belongs to your Cloudflare account, for example `images.your-domain.example`. Use a real domain you control; do not copy this example literally.
3. Wait until Cloudflare shows the custom domain as active and verify that the Worker returns an image through it.
4. Update the Worker base URL in `src/lib/posters.ts` and `scripts/finalize-build.mjs` to the exact active hostname.
5. Update `workers_dev` in `wrangler.jsonc` to `false` only after the custom hostname works, and run the worker security plus live canary tests.

## Rate limiting

After the Worker is available on your custom hostname, create a Rate Limiting rule in the zone for the `/image` path. Use per-IP counting. A conservative starting point is 60 requests per 10 seconds with a short block/mitigation window; tune it from actual image traffic before tightening it further.

On plans that support the Host and Method fields, match the exact Worker hostname, `/image`, and GET. On plans with a restricted expression field set, scope the rule to the dedicated custom hostname and match the path only. Do not create a path-only rule on a shared hostname unless you are comfortable affecting other routes using the same path.

CORS, Origin, and Referer checks are useful browser controls but are not authentication or a dependable abuse limit.

## Verification

- Unit redirect tests: `npm run test:worker`
- Live endpoint canary: `node scripts/worker-live-smoke.mjs`
- Automated live check: GitHub Actions workflow **Cloudflare image Worker verification**

The repository cannot create the Custom Domain or WAF rule without access to your Cloudflare account and a domain already active in its zone.
