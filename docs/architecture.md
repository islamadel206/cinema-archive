# CINÉMA ARCHIVE — Engineering Architecture

## Architectural decision

The production site remains a static, dependency-light application served from the repository root by GitHub Pages. It does **not** adopt React or a client-side application framework at this stage.

This is a deliberate performance and compatibility decision, not a restriction against future tooling:

- The application already uses direct DOM rendering, stable record identities, bounded grid batches, detached section snapshots, and poster-node reuse.
- Replacing those paths with a component framework would require migrating the entire interaction and rendering lifecycle. It would add a framework runtime and a build/deployment pipeline without a measured performance benefit.
- The site also supports opening `index.html` directly. Introducing module-only code or a mandatory build would change that behavior.
- Build tooling can be introduced later for data generation, validation, and tests without forcing a UI-framework migration.

The engineering strategy is therefore **progressive internal re-architecture**: establish stronger boundaries and tests, then replace individual subsystems only when measurements show a concrete benefit.

## Runtime overview

```mermaid
flowchart TB
  UI["Static RTL application shell"] --> APP["Application runtime"]
  DATA["Catalog records + generated manifests"] --> APP
  APP --> STATE["State, filtering and stable record identity"]
  APP --> RENDER["DOM renderer, section snapshots and progressive mounting"]
  APP --> NAV["Year / section navigation"]
  APP --> MEDIA["Poster discovery and image-priority queues"]
  APP --> STORY["Synopsis catalog and detail hydration"]
  STATE --> STORE["Local user state"]
  MEDIA --> SW["Service Worker"]
  STORY --> CACHE["Synopsis Cache API + local detail caches"]
  SW --> CACHEIMG["Poster Cache API + LRU metadata"]
```

### Application shell

- `index.html` owns semantic structure, Arabic RTL direction, metadata, security policy, and script order.
- `assets/css/styles.css` owns visual presentation and responsive layout.
- `assets/js/config.js` contains optional Worker configuration.
- `assets/js/data.js` contains the authoritative catalog records and shared globals.
- `assets/js/app.js` currently coordinates runtime state and the specialized subsystems below.

### Catalog and identity

- `SERIES`, `MOVIES`, `NETFLIX_SERIES`, `NETFLIX_MOVIES`, and popularity records remain the authoritative catalog.
- Stable record keys are derived from collection, type, premiere year, and normalized title.
- Search is global by design; year and section selections do not constrain global search.
- Generated poster and synopsis catalogs are lookup accelerators, not authorities that may silently invent or replace catalog identities.

### Rendering and navigation

- Initial cards mount in bounded batches; subsequent cards and horizontal shelves are appended progressively.
- Recent section DOM snapshots and poster image nodes can be reused across section changes.
- Year changes bypass detached section snapshots and measure the new results heading after the replacement DOM has been laid out.
- Year navigation is a protected behavior: it must work from the top, middle, and bottom of the page, including rapid repeated changes. Browser smoke tests cover this path.

### Media engine

The image pipeline has distinct responsibilities:

1. Resolve a trustworthy poster URL for a stable record.
2. Prefer URLs already present in the poster manifest or browser metadata cache.
3. Schedule image requests by viewport distance and priority.
4. Reuse an already-loaded image node when the same work appears after a render.
5. Store validated poster responses in the existing cache-first Service Worker.

Discovery, card-image downloads, and background cache warming use separate queues. Their concurrency is adaptive; increasing all limits together is not considered an optimization.

### Synopsis engine

- The synopsis catalog is a generated, identity-verified data file.
- It is fetched only when a story/detail operation needs it or the lower-priority background warmer is enabled.
- Background synopsis work waits behind initial rendering and poster discovery.
- Catalog records are hydrated in bounded batches, yielding to the browser between batches.
- A user opening a story does not wait for the background schedule; it can start the shared catalog request immediately.

### Storage contracts — do not change casually

The following keys and formats are compatibility contracts:

| Purpose | Existing contract |
|---|---|
| Poster response cache | `cinema-poster-cache-v3` |
| Poster LRU metadata | `cinema-poster-meta-v3` |
| Synopsis catalog cache | `cinema-synopsis-catalog-v1` |
| Favorites | `cinema-archive-favorites-v1` |
| Watched marks | `cinema-archive-watched-v1` |
| Hide watched | `cinema-archive-hide-watched-v1` |
| Only watched | `cinema-archive-only-watched-v1` |
| Synopsis detail records | `cinema-synopsis-details-v1:` |
| Verified Arabic plot records | `cinema-plot-ar-v36-identity-verified:` |
| App cache generation | `CACHE_VERSION='1'` |

A deployment must not clear, rename, or migrate these contracts unless a dedicated compatibility migration is implemented and tested. Favorites and watched state must survive reloads and application releases. A cache version bump is not a routine deployment step.

## Performance and quality gates

The repository has three complementary checks:

1. **Static regression checks** validate source invariants, concurrency safeguards, year-navigation logic, and cache-key preservation.
2. **Chromium browser smoke tests** exercise initial rendering, deferred synopsis loading, year navigation from deep scroll positions, rapid year changes, section tabs, global search, favorites, watched state, and reload persistence.
3. **Live Lighthouse audit** measures the deployed GitHub Pages build after deployment.

Browser tests block third-party hosts so routine CI is deterministic and does not depend on external API uptime. The test server changes only the local test response's CSP to permit same-origin HTTP requests; the production policy remains unchanged.

## Release procedure

- Work on an isolated branch.
- Keep the last published `main` revision deployable.
- Review the complete pull-request diff, not only the summary.
- Require static regression checks and Chromium smoke tests to pass.
- Deploy through GitHub Pages, then inspect the matching Lighthouse run.
- Keep the previous main commit available for rollback.
- Do not report a performance improvement as a percentage unless it is measured against the same baseline, browser profile, viewport, and network conditions.

## Current improvement in this branch

- Removed the eager preload of the approximately 2.5 MB synopsis catalog.
- Replaced startup-time catalog loading with a shared lazy promise, preserving immediate on-demand access.
- Separated near-card synopsis queueing from permission to run background synopsis work.
- Lowered background synopsis warm-up priority behind initial rendering and poster discovery.
- Hydrates synopsis records in batches of 120 with a yield between batches.
- Added automated Chromium coverage for the most regression-sensitive user journeys.
- Preserved all existing poster, synopsis, favorites, watched, and application cache contracts.
