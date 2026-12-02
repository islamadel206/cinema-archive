# CINÉMA ARCHIVE — Architecture v2

## 1. Goals and constraints

The rebuild targets a responsive, poster-first archive whose first meaningful results appear quickly and whose interactions remain smooth while thousands of cards, posters, and detail records are available.

The architecture intentionally separates:
- UI state and navigation;
- data ingestion and stable record identity;
- expensive filtering and sorting;
- poster resolution and delivery;
- long-form story hydration;
- user-owned persistence;
- offline/cache behavior.

The Vite source entry is `vite-entry.html`; the repository-root `index.html` is generated static output for GitHub Pages' existing `main:/` publishing source. The production UI uses Svelte 5 with TypeScript and Vite. It does not use React: the current application benefits more from small, explicit components and direct DOM ownership than from a second runtime abstraction.

## 2. Runtime flow

```mermaid
flowchart TD
  HTML["Vite HTML shell"] --> APP["Svelte 5 application"]
  APP --> CATALOG["Catalog loader"]
  CATALOG --> WORKER["Search Web Worker"]
  WORKER --> FILTER["Stable record ID results"]
  FILTER --> GRID["Progressive result grid"]
  FILTER --> SHELVES["Lazy year shelves"]
  GRID --> POSTERS["Poster cards"]
  SHELVES --> POSTERS
  POSTERS --> MEDIA["Poster scheduler / URL resolver"]
  MEDIA --> CDN["Cloudflare image Worker / trusted origins"]
  APP --> STORY["On-demand synopsis loader"]
  STORY --> YEARFILE["Year-specific story JSON"]
  APP --> STORAGE["Favorites / watched localStorage"]
  APP --> SW["Service Worker"]
  SW --> CACHES["App data + poster Cache Storage"]
```

## 3. Build-time data pipeline

### Authoritative source files
- `assets/js/data.js` is the editable catalog of series, films, Netflix works, and popularity records.
- `assets/data/posters.json` is the generated, identity-checked poster manifest.
- `assets/data/synopsis-catalog.json` is the verified story/detail catalog.

### Build output
`npm run build` runs `prebuild`, which executes `scripts/build-catalog.mjs`:
1. Evaluate the authoritative data declarations in an isolated VM context.
2. Compute stable IDs using the same slug/collection convention as the previous public app.
3. Attach the poster manifest, identity aliases, normalized search text, and precomputed genre tags.
4. Emit `public/data/catalog.json`.
5. Split synopsis entries by premiere year and emit `synopsis-index.json` plus year-specific JSON files.
6. Emit a build metadata file containing record counts.

The generated data lives under `public/data/` and is disposable build output. Edit the authoritative sources, not generated JSON.

## 4. Application components

| Module | Responsibility |
|---|---|
| `src/App.svelte` | Application state, routes, filtering requests, preferences, year-scroll coordination |
| `src/components/PosterCard.svelte` | Stable poster frame, title metadata, favorites/watched actions, story entry point |
| `src/components/GridResults.svelte` | Incremental grid rendering |
| `src/components/Shelf.svelte` | Horizontal year collection and near-viewport activation |
| `src/components/SynopsisDialog.svelte` | Story, metadata, IMDb/source links, related works |
| `src/lib/catalog.ts` | Fetch and validate the built catalog, migrate valid legacy poster URLs, read/write preference arrays |
| `src/lib/search.worker.ts` | Search, filtering, sorting, year counts, de-duplication |
| `src/lib/posters.ts` | Trusted image URL validation, Cloudflare image variants, request sharing, background warming |
| `src/lib/export.ts` | On-demand poster downloads and streamed ZIP generation |
| `src/lib/synopsis.ts` | On-demand synopsis index and year chunk loader |

## 5. Search and result computation

The full catalog is initialized once in a dedicated Web Worker. UI actions send a small filter request with a monotonically increasing request ID.

The Worker:
- uses precomputed search text and genre tags;
- normalizes Arabic letter variants, diacritics, punctuation, and English text;
- applies the archive/Netflix/popularity collection rules;
- keeps global search independent of the selected tab, year, and filters;
- de-duplicates repeated catalog appearances in global search;
- computes year counts before applying a selected year;
- sorts by votes, rating, date, or the editorial community signal.

Svelte 5 state arrays are proxies. Values crossing the Worker structured-clone boundary are copied into plain arrays before `postMessage`; serialization errors are surfaced instead of leaving the interface in a permanent busy state.

## 6. Rendering and navigation

- The initial grid mounts every filtered result so the native scrollbar represents the full result set and poster DOM/image nodes survive year navigation.
- Off-screen poster cards use CSS `content-visibility: auto` with an intrinsic size, reducing off-screen rendering work without unmounting loaded images.
- Year shelves defer card creation until near the viewport.
- Every card is keyed by the stable catalog ID.
- Poster frames reserve a 2:3 aspect ratio before the image arrives.
- This is intentionally not DOM virtualization: do not unmount off-year posters until a keep-alive/decoded-image strategy can preserve the no-flash year-navigation behavior.
- The year-navigation engine waits for the new result heading to exist, measures it after layout, and performs a single smooth scroll adjusted for the sticky dock.
- Rapid year changes invalidate earlier pending scroll sequences so stale callbacks cannot override the final selection.

## 7. Poster and cache engine

### URL resolution
- Only HTTPS poster URLs from the explicitly trusted image-provider allowlist are accepted.
- The poster manifest is preferred over title discovery.
- Pending poster resolution is shared by record ID to avoid duplicate upstream calls.
- Each metadata/title-discovery sequence has a 10-second AbortController deadline so stalled upstream requests cannot occupy a resolver slot indefinitely.
- Responsive card/retina candidates go through the Cloudflare image Worker (`342 × 513` and `684 × 1026`); the original safe CDN URL remains the direct `src` fallback.
- The first HTML paint and its preload hints use the same Worker `srcset` candidates as the hydrated Svelte cards, preventing preload/request mismatches.

### Scheduling
- Visible and near-viewport cards receive priority over catalog warm-up.
- Full-catalog poster warm-up remains enabled for offline reuse, runs in small batches, and waits for 900 ms of scroll inactivity between batches. It also pauses for Save-Data, offline, and slow-network signals.
- Image cards use browser-native lazy loading and async decoding.
- ZIP export uses a separate bounded four-request queue so it does not create an unbounded burst of downloads.

### Service Worker
`public/sw.js` manages:
- `cinema-archive-shell-v5` for application assets and data;
- `cinema-poster-cache-v3` for validated poster responses (the existing generation is intentionally reused);
- `cinema-poster-meta-v3` for the existing LRU timestamps;
- a bounded poster cache (2,000 entries, trimmed to 1,850 by last use).

Catalog, synopsis-index, and individual synopsis-year shards use independent content hashes. A catalog-only edit does not invalidate story caches, and changing one year's stories does not invalidate any other year. Data requests return a cached response immediately when present and refresh it in the background. Poster requests use cache-first behavior, then fetch and store a validated successful image response. During activation, compatible data migrates from previous shell caches before those shell generations are retired; poster, metadata, and dedicated synopsis caches remain untouched. The legacy `cat-s1-p22:` poster URL entries are read into the catalog as fallbacks, and old synopsis/IMDb localStorage keys remain untouched.

## 7.1. Cloudflare image proxy security

The image Worker validates the original image URL and every redirect destination before issuing the next upstream request. Redirects are manual, HTTPS-only, constrained by the same host/path allowlist, and limited to three hops. This prevents an approved CDN URL from redirecting the proxy to an unapproved host.

CORS and Referer checks are browser-origin controls, not authentication. The current Worker URL is a `workers.dev` subdomain; it is not covered by zone-level WAF Rate Limiting rules. For production protection, move the Worker to a custom domain or route in a Cloudflare zone you control, then add a path-scoped Rate Limiting rule for `/image`. This dashboard change is not provisioned by the repository; see [Cloudflare production setup](cloudflare-production.md).

## 8. Synopsis and story details

The complete story catalog is not requested during the first application render.

When a user opens a story:
1. fetch or reuse the small synopsis index;
2. load only the selected year's JSON chunk;
3. look up the stable work ID;
4. show a story only when it is verified, spoiler-free, long enough, and identity-matched;
5. show the source link and optional metadata details.

The currently selected year chunk stays in memory for reuse during the session.

Film and television award summaries follow the same prebuilt, versioned year-chunk path. Oscar nominations and wins are enriched from OscarBase's public, no-key read API. Wikidata adds wider film and TV recognitions by matching the exact IMDb identifier, including person-level awards linked to a work through the documented `for work` / `in work` qualifiers. Nominee/recipient rows are collapsed by award and year so a single work/category is not counted repeatedly. Official submission events are not treated as competitive Academy Award nominations. AwardDB remains an optional additional source for Academy and Cannes records when `AWARDDB_API_KEY` is configured. Missing Wikidata records are not interpreted as proof that a title received no awards; the source's coverage is community-maintained and incomplete. The builder never sends API credentials to the browser. Award data has an independent 90-day TTL and is persisted in the same synopsis year file, reused in memory and through the Service Worker cache, including offline reads.

## 8A. Synopsis quality gate

The synopsis builder applies identity, narrative, spoiler, and source checks to every year-sharded story. The independent `scripts/audit-synopsis-quality.mjs` audits the full source catalog and reports story coverage, source classes, quality-score bands, verified defects, and the weakest entries.

High-confidence defects include title/year/type mismatch, missing or invalid source URLs, encyclopedia-style lead paragraphs, short or truncated premises, box-office/award/reception text, release-date announcements, Wiki reference artifacts, wrong movie/series labels, and obvious ending spoilers. A refresh rechecks affected checkpoint records; curated official/industry-source synopses replace weaker translations or aggregator text only when title, year, type, and optional IMDb identity match. The catalog workflow runs the audit after refresh and blocks publication when a story still marked verified has a high-confidence defect.

The full-catalog audit is also available locally: run `npm run audit:synopsis` for the report, or `npm run audit:synopsis:strict` to fail on high-confidence defects still marked verified.

## 8B. First-frame detail dialog

The detail dialog is mounted synchronously on click. Its first frame is not gated by synopsis loading, main poster resolution, related-title ranking, or related poster resolution. The selected work's synopsis request starts immediately; recommendations and their poster work are scheduled for idle time after the dialog appears. The full-screen modal backdrop intentionally uses a translucent color without a viewport-wide blur. Browser smoke coverage measures click-to-visible time and guards the first-frame budget.

## 9. User data compatibility

The following localStorage keys are persistent user data and must not be renamed during routine refactors:

| Key | Meaning |
|---|---|
| `cinema-archive-favorites-v1` | Favorite record IDs |
| `cinema-archive-watched-v1` | Watched record IDs |
| `cinema-archive-hide-watched-v1` | Hide watched preference |
| `cinema-archive-only-watched-v1` | Watched-only preference |

Old `kind-year-rank` identifiers are migrated to stable IDs after the catalog is available. Legacy poster URL entries (`cat-s1-p22:`), poster Cache Storage (`cinema-poster-cache-v3`), poster LRU metadata (`cinema-poster-meta-v3`), synopsis cache (`cinema-synopsis-catalog-v1`), and legacy synopsis/IMDb localStorage caches are preserved. The new application reuses compatible poster URLs but does not delete or rewrite legacy detail entries.

## 10. Quality gates and deployment

- `npm run check`: Svelte and TypeScript diagnostics.
- `npm run build`: catalog generation and Vite production build.
- `npm run test:browser`: Chromium tests on the actual production build.
- `scripts/svelte-smoke.mjs` covers first render, deep year navigation, fast year changes, tabs, global search, favorites/watched persistence, and the story dialog.
- `deploy-svelte.yml` is the single site build/publish workflow. It builds and validates `dist/`, then copies the generated files to the repository root because GitHub Pages is configured to publish `main:/`. Pushing that root commit automatically starts one GitHub Pages deployment; the publish script does not enqueue a second Pages build.
- `lighthouse-audit.yml` waits for the deployment of the same commit before auditing the live site.

Do not report numerical performance gains unless the old and new Lighthouse reports are compared using the same category, viewport, and conditions.

## 11. Change protocol

1. Edit the source data or the responsible component/subsystem.
2. Preserve the user storage contracts and stable identity algorithm.
3. Run `npm test`.
4. Run Chromium smoke tests for behavior changes.
5. Review the full PR diff and wait for all GitHub Actions checks.
6. Deploy only the production artifact generated from a successful build.
7. Run the live Lighthouse audit on the deployed commit.
