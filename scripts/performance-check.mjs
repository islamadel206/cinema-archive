import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const app = await readFile("assets/js/app.js", "utf8");
const serviceWorker = await readFile("service-worker.js", "utf8");
const html = await readFile("index.html", "utf8");
const lighthouseWorkflow = await readFile(".github/workflows/lighthouse-audit.yml", "utf8");

function section(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a + start.length);
  assert.notEqual(a, -1, `Missing section start: ${start}`);
  assert.notEqual(b, -1, `Missing section end: ${end}`);
  return source.slice(a, b);
}

// A standard desktop connection retains the current throughput ceiling.
// Constrained links/devices get smaller queues instead of competing for bandwidth/CPU.
assert.match(app, /function posterNetworkBudget\(\)/);
assert.match(app, /connection\?\.saveData/);
assert.match(app, /type==='slow-2g'\|\|type==='2g'/);
assert.match(app, /return\{discoveries:3,backgroundDiscoveries:1,cardImages:6/);
assert.match(app, /return\{discoveries:6,backgroundDiscoveries:2,cardImages:10/);
assert.match(app, /return\{discoveries:14,backgroundDiscoveries:4,cardImages:20/);
assert.match(app, /const POSTER_CACHE_NAME='cinema-poster-cache-v3'/);
assert.match(app, /function tryCachedPosterImage/);
assert.match(app, /Cache hits never wait behind other poster downloads/);
// A Cache Storage hit must reuse the returned body instead of assigning the
// original Worker URL and triggering another Service Worker fetch event.
const cachedImagePath = section(app, "function tryCachedPosterImage", "function schedulePosterImage");
assert.ok(cachedImagePath.includes("const blob=await response.blob()"));
assert.ok(!cachedImagePath.includes("navigator.serviceWorker?.controller"));
assert.ok(cachedImagePath.includes("URL.createObjectURL(blob)"));
assert.ok(app.includes("data-poster-cache-object-url"));
assert.ok(app.includes("forEach(revokePosterCacheObjectUrl)"));
assert.match(app, /posterBackgroundResumeTimer/);
assert.match(app, /posterConnection\?\.addEventListener\?\.\('change'/);

// The synopsis dialog must not reuse revoked Blob URLs from cache-fast card images.
const synopsisPosterPath = section(app, "const cardImage=card.querySelector('.poster img');", "textNode.classList.add('loading')");
assert.match(synopsisPosterPath, /dataset\\.posterSourceUrl/);
assert.match(synopsisPosterPath, /dataset\\.posterRequestedUrl/);
assert.match(synopsisPosterPath, /posterCandidates\\.find\\(safeImageUrl\\)/);
assert.doesNotMatch(synopsisPosterPath, /cardImage\\?\\.currentSrc/);

// Scroll scheduling must be coalesced to one scheduler pass per animation frame.
const scrollBlock = section(app, "function onPosterScroll()", "window.addEventListener('scroll',onPosterScroll");
assert.match(scrollBlock, /requestAnimationFrame/);
assert.match(scrollBlock, /posterScrollRaf/);

// Metadata is independent from poster discovery and only requested near the viewport.
assert.match(app, /posterMetadataRootMargin='520px 0px'/);
assert.match(app, /const posterMetaIO=/);
const wideObserver = section(app, "const io='IntersectionObserver'", "const posterNearIO=");
assert.doesNotMatch(wideObserver, /scheduleIMDbMetadata/);
assert.match(app, /metaRunning<posterNetworkBudget\(\)\.metadata/);
const allPopularityMeta = section(app, "function scheduleAllPopularityMeta()", "async function fullCinemetaDetails");
assert.match(allPopularityMeta, /if\(minRating<=0\)return/);

// Horizontal shelves are progressively mounted; grid rendering remains progressive too.
assert.match(app, /const RAIL_BATCH_SIZE=18/);
assert.match(app, /function mountRailChunk\(track\)/);
assert.match(app, /railChunkStates\.has\(track\.id\)/);
assert.match(app, /const batchSize=limit/);

// Cache changes must preserve warmed v3 posters and must not wipe user marks.
assert.match(serviceWorker, /META_CACHE_NAME='cinema-poster-meta-v3'/);
assert.match(serviceWorker, /CACHE_PREFIX='cinema-poster-cache-'[\s\S]*?CACHE_PREFIX\+'v3'/);
assert.match(serviceWorker, /META_TOUCH_INTERVAL=6\*60\*60\*1000/);
assert.match(serviceWorker, /TRIM_TARGET_POSTERS=1850/);
assert.match(serviceWorker, /if\(now-lastTouch>=META_TOUCH_INTERVAL\)/);
assert.match(serviceWorker, /cache\.match\(url,\{ignoreVary:true\}\)/);
assert.match(app, /const FAV_KEY='cinema-archive-favorites-v1'/);
assert.match(app, /const WATCH_KEY='cinema-archive-watched-v1'/);
assert.match(app, /const CACHE_VERSION='1'/);
const appAssetVersion = html.split("assets/js/app.js?v=")[1]?.match(/^[0-9]+/)?.[0];
assert.ok(appAssetVersion, "App script must have a versioned URL.");

assert.ok(lighthouseWorkflow.includes("branches: [main]"));
assert.match(lighthouseWorkflow, /Wait for the Pages deployment for this commit/);
assert.ok(lighthouseWorkflow.includes("select(.head_sha == $sha)"));
console.log("Performance regression checks passed:");
console.log("- Adaptive discovery, image and metadata budgets");
console.log("- Scroll work coalesced with requestAnimationFrame");
console.log("- IMDb hydration separated from wide poster prefetch");
console.log("- Year shelves rendered in horizontal batches");
console.log("- Existing poster cache and user-data keys preserved");
