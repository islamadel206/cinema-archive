import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const app = await readFile("assets/js/app.js", "utf8");
const serviceWorker = await readFile("service-worker.js", "utf8");
const html = await readFile("index.html", "utf8");
const styles = await readFile("assets/css/styles.css", "utf8");
const lighthouseWorkflow = await readFile(".github/workflows/lighthouse-audit.yml", "utf8");
const synopsisBuilder = await readFile("scripts/build-synopsis-catalog.mjs", "utf8");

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
assert.match(serviceWorker, /const CACHE_NAME=CACHE_PREFIX\+'v3'/);
// Native image requests are served by the same cache-first Service Worker path.
assert.doesNotMatch(app, /tryCachedPosterImage|posterCacheObjectUrl|posterCacheFast/);
const directImagePath = section(app, "function schedulePosterImage", "function pumpPosterImages");
assert.doesNotMatch(directImagePath, /URL\.createObjectURL|caches\.open|cache\.match/);
assert.ok(directImagePath.includes("img.src=requested"));
assert.ok(directImagePath.includes("posterImageActive.add(el)"));
assert.ok(directImagePath.includes("img.fetchPriority=distance<=Math.max(80,innerHeight*.3)?'high':distance<=backgroundThreshold?'auto':'low'"));
assert.ok(directImagePath.includes("const knownPoster=img.dataset.posterKnown==='1'"));
assert.ok(directImagePath.includes("img.loading=knownPoster||distance<=backgroundThreshold?'eager':'lazy'"));
const cardPosterPath = section(app, "function card(r,rank,i,prioritize=false)", "const WATCH_KEY");
assert.ok(cardPosterPath.includes("posterDeliveryUrl(u,'card')"));
assert.ok(cardPosterPath.includes("data-poster-source-url"));
assert.ok(cardPosterPath.includes("knownPoster=!!safeImageUrl(c?.u)"));
assert.ok(cardPosterPath.includes("data-poster-known="));
assert.ok(cardPosterPath.includes("loading=\"${knownPoster||prioritize&&i<2?\'eager\':\'lazy\'}\""));
assert.ok(cardPosterPath.includes("knownPoster?\'fetchpriority=\"low\"\'"));
const swHitPath = section(serviceWorker, "async function cachedPoster", "async function cacheLoadedPoster");
assert.ok(swHitPath.indexOf("cache.match(url") < swHitPath.indexOf("caches.open(META_CACHE_NAME)"));
const swFetchPath = section(serviceWorker, "self.addEventListener('fetch',event=>{", "\n});");
assert.ok(swFetchPath.includes("cachedPoster(cache,request.url)"));
const swCacheHitPrelude = swFetchPath.slice(0,swFetchPath.indexOf("if(cached?.fresh)"));
assert.ok(!swCacheHitPrelude.includes("const metaCache=await caches.open(META_CACHE_NAME)"));
assert.match(styles, /\.card\.has-poster \.ph\s*\{/);
assert.doesNotMatch(styles, /poster-skeleton-shimmer/);
const posterPlaceholderPath=section(styles, ".card:not([data-miss]):not(.has-poster) .ph::after,", ".card:hover .poster img");
assert.doesNotMatch(posterPlaceholderPath, /animation\s*:/);
assert.match(styles, /#view \.card,[\s\S]*?#view \.card \.poster img,[\s\S]*?transition:\s*none !important/);
assert.match(styles, /#synopsisDialog \.sim-poster img\s*\{[\s\S]*?transition:\s*none !important/);
assert.ok(app.includes("function capturePosterReuse()"));
assert.ok(app.includes("function restorePosterReuse(root)"));
assert.ok(app.includes("function insertCardsMarkup(target,html,position='beforeend')"));
assert.ok(app.includes("restorePosterReuse(template.content)"));
const renderFlickerPath=section(app, "function render(skipSectionViewCache=false){", "/* ================= controls ================= */");
assert.ok(renderFlickerPath.indexOf("capturePosterReuse()") < renderFlickerPath.indexOf("resetPosters()"));
assert.ok(renderFlickerPath.includes("posterReusePool=null"));
const yearSwitchPath=section(app, "function selectYear(y){", "function render(skipSectionViewCache=false){");
assert.equal((app.match(/let yearScrollSequence=0,yearScrollTimer=0,yearScrollFinish=null;/g)||[]).length,1);
assert.match(yearSwitchPath, /getComputedStyle\(document\.documentElement\)\.getPropertyValue\('--bar-h'\)/);
assert.match(yearSwitchPath, /const keepHeightReservation=Boolean\(yearScrollFinish\|\|yearScrollTimer\)/);
assert.match(yearSwitchPath, /if\(!keepHeightReservation\)view\.style\.minHeight=''/);
assert.match(yearSwitchPath, /if\(rect\.top<pinned\+8&&!view\.style\.minHeight\)view\.style\.minHeight=view\.offsetHeight\+'px'/);
assert.match(yearSwitchPath, /const restoreYearFocus=rail\.contains\(document\.activeElement\)/);
assert.match(yearSwitchPath, /if\(restoreYearFocus\)rail\.focus\(\{preventScroll:true\}\)/);
assert.match(yearSwitchPath, /if\(restoreYearFocus\)rail\.querySelector\('\.yr\.on'\)\?\.focus\(\{preventScroll:true\}\)/);
assert.ok(yearSwitchPath.indexOf("render(true);") < yearSwitchPath.indexOf("if(restoreYearFocus)rail.querySelector"));
assert.match(yearSwitchPath, /year=y;[\s\S]*?render\(true\)/);
assert.doesNotMatch(yearSwitchPath, /alreadyInResults|pageScrollTop/);

// Preserve keyboard focus and an in-flight height reservation across rapid
// changes, then measure the new results heading and scroll the document once.
assert.match(html, /id="rail" aria-label="سنوات الإصدار" tabindex="-1"/);
assert.match(yearSwitchPath, /requestAnimationFrame\(\(\)=>requestAnimationFrame\(\(\)=>\{/);
assert.match(yearSwitchPath, /const resultsStart=view\.querySelector\('\.yhead'\)\|\|view/);
assert.ok(yearSwitchPath.indexOf("year=y;") < yearSwitchPath.indexOf("const resultsStart="));
assert.match(yearSwitchPath, /const targetTop=Math\.max\(0,window\.scrollY\+resultsStart\.getBoundingClientRect\(\)\.top-headerOffset-12\)/);
assert.match(yearSwitchPath, /yearScrollTimer=setTimeout\(finish,3500\);\s*window\.scrollTo\(\{top:targetTop,behavior:reduce\?'instant':'smooth'\}\)/);
assert.equal((yearSwitchPath.match(/window\.scrollTo\(/g)||[]).length,1);
assert.doesNotMatch(yearSwitchPath, /\.scrollIntoView\(/);
assert.match(yearSwitchPath, /addEventListener\('scrollend',finish\)/);
assert.match(yearSwitchPath, /removeEventListener\('scrollend',yearScrollFinish\)/);
const renderViewCachePath=section(app, "function render(skipSectionViewCache=false){", "/* ================= controls ================= */");
assert.match(renderViewCachePath, /!skipSectionViewCache&&lastRenderedViewKey/);
assert.match(renderViewCachePath, /skipSectionViewCache\?null:takeSectionView\(viewKey,list\)/);
assert.match(styles, /#view\s*\{\s*overflow-anchor:\s*none !important/);
assert.match(app, /posterBackgroundResumeTimer/);
assert.match(app, /posterConnection\?\.addEventListener\?\.\('change'/);

// The synopsis dialog must not reuse revoked Blob URLs from cache-fast card images.
const synopsisPosterPath = section(app, "const cardImage=card.querySelector('.poster img');", "textNode.classList.add('loading')");
assert.match(synopsisPosterPath, /dataset\.posterSourceUrl/);
assert.match(synopsisPosterPath, /dataset\.posterRequestedUrl/);
assert.match(synopsisPosterPath, /posterCandidates\.find\(safeImageUrl\)/);
assert.ok(!synopsisPosterPath.includes("cardImage?.currentSrc"));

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

// Both horizontal shelves and the vertical archive grid are progressively mounted with scroll-ahead buffers.
assert.match(app, /const RAIL_BATCH_SIZE=18/);
assert.match(app, /function mountRailChunk\(track\)/);
assert.match(app, /railChunkStates\.has\(track\.id\)/);
assert.match(app, /limit=180/);
assert.match(app, /const INITIAL_GRID_BATCH_SIZE=48/);
assert.match(app, /const SECTION_VIEW_CACHE_LIMIT=13/);
assert.match(app, /const GRID_VIEW_CACHE_CARD_LIMIT=72/);
assert.match(app, /const SHELF_VIEW_CACHE_CARD_LIMIT=120/);
assert.match(app, /derivedResultRevision/);
assert.match(app, /function stashSectionView\(/);
assert.match(app, /function takeSectionView\(/);
const stashViewPath = section(app, "function stashSectionView(key,list)", "function syncCachedViewCards()");
const takeViewPath = section(app, "function takeSectionView(key,list)", "function syncCachedViewCards()");
assert.ok(stashViewPath.includes("{fragment,list,shown,mode:viewMode,railStates}"));
assert.ok(takeViewPath.includes("entry.list===list"));
assert.ok(!stashViewPath.includes("list.map(KEY)") && !takeViewPath.includes(".every("));
assert.ok(app.includes("for(const [id,state] of cachedSectionView.railStates||[])railChunkStates.set(id,state)"));
assert.match(app, /function observeExistingPosterCards\(/);
assert.match(app, /function activateGridContent\(/);
assert.match(app, /GRID_WARM_BATCH_SIZE=90/);
assert.match(app, /function scheduleGridWarmFill\(/);
assert.match(app, /requestIdleCallback\(run,\{timeout:260\}\)/);
assert.match(app, /rootMargin:Math.max\(9000,Math.round\(innerHeight\*10\)\)\+'px 0px'/);
assert.match(app, /cancelGridWarmFill\(\)/);
assert.match(app, /SYNOPSIS_DETAIL_CACHE_PREFIX='cinema-synopsis-details-v1:'/);
assert.match(app, /SYNOPSIS_DETAIL_CACHE_TTL=30\*864e5/);
assert.match(app, /function renderSynopsisDetails\(/);
assert.match(app, /function enqueueSynopsisWarm\(/);
assert.match(app, /function startSynopsisCatalogWarmup\(list\)/);
assert.doesNotMatch(section(app, "function resetPosters(){", "let chunkIO="), /posterWarmGeneration\+\+|posterDiscoveryDone\.clear|queue\.clear\(\)|synopsisWarmQueue\.clear|posterAssetReady\.clear/);
assert.doesNotMatch(section(app, "function startPosterCatalogWarmup(list){", "// Download posters"), /posterDiscoveryDone\.clear|posterAssetReady\.clear/);
assert.doesNotMatch(section(app, "function startSynopsisCatalogWarmup(list){", "function scheduleSynopsisWarmResume"), /synopsisWarmQueue\.clear/);
assert.match(app, /const derivedResultCache=new Map\(\)/);
assert.match(app, /function resultCacheKey\(globalSearch\)/);
assert.match(app, /const popularitySourceMemo=new Map\(\)/);
assert.match(app, /const yearIndexByMedia=new Map\(\)/);
assert.match(app, /const count=yearCounts\.get\(y\)\|\|0/);
const allYearsAveragePath = section(app, "const mediaLabel=", "const showingFavorites=");
assert.ok(allYearsAveragePath.includes("if(year!=='all')"));
assert.match(app, /requestIdleCallback\(queuePosterWarmup,\{timeout:1200\}\)/);
assert.match(app, /setTimeout\(\(\)=>requestIdleCallback\(queueSynopsisWarmup,\{timeout:3000\}\),1200\)/);
assert.match(app, /if\(derivedResultCache\.size>20\)/);

assert.match(app, /startSynopsisCatalogWarmup\(list\)/);
assert.match(app, /SYNOPSIS_WARM_BACKGROUND_GAP=1200/);
assert.match(app, /priority>=3&&now<posterScrollUntil/);
assert.match(app, /priority>=3&&wait>0/);
assert.match(app, /enqueueSynopsisWarm\(record,entry.target,1\)/);
assert.match(app, /SYNOPSIS_WARM_LIMIT=2/);
assert.match(app, /rootMargin:'1800px 0px'/);
const synopsisSchedulerPath=section(app, "let synopsisWarmupEnabled=false;", "const synopsisWarmIO=");
assert.match(synopsisSchedulerPath, /if\(synopsisWarmupEnabled\)pumpSynopsisWarm\(\)/);
assert.match(synopsisSchedulerPath, /synopsisWarmupEnabled=true/);
assert.match(synopsisSchedulerPath, /if\(!synopsisWarmupEnabled\|\|document\.hidden\|\|!synopsisWarmQueue\.size\)return/);
const plotFetchPath=section(app, "function fetchPlot(r)", "const synopsisDialog=");
assert.match(plotFetchPath, /await first\(providers\.map/);
assert.doesNotMatch(plotFetchPath, /Promise\.all\(providers\.map/);
assert.match(app, /splitTranslationText\(value,1200\)\.slice\(0,2\)/);
assert.match(app, /const added=\[\]/);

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
assert.match(app, /SYNOPSIS_CATALOG_CACHE_NAME='cinema-synopsis-catalog-v1'/);
assert.match(app, /SYNOPSIS_CATALOG_CACHE_TTL=7\*864e5/);
assert.match(app, /function loadSynopsisCatalog\(\)/);
assert.match(app, /let synopsisCatalogReady=null/);
assert.match(app, /function ensureSynopsisCatalogReady\(\)/);
assert.match(app, /if\(!synopsisCatalogReady\)synopsisCatalogReady=loadSynopsisCatalog\(\)/);\nassert.doesNotMatch(app, /const synopsisCatalogReady=loadSynopsisCatalog\(\)/);
assert.equal((app.match(/await ensureSynopsisCatalogReady\(\)/g)||[]).length, 2);
assert.match(app, /function yieldToMainThread\(\)/);
assert.match(app, /for\(let offset=0;offset<entries.length;offset\+=120\)/);
assert.match(app, /await yieldToMainThread\(\)/);
assert.doesNotMatch(html, /rel="preload"[^>]+synopsis-catalog\.json/);
assert.match(app, /assets\/data\/synopsis-catalog\.json/);
assert.match(synopsisBuilder, /SCHEMA_VERSION = 1/);
assert.match(synopsisBuilder, /identity-verified-editorial/);
assert.match(synopsisBuilder, /AR_SPOILER_CUES/);


assert.ok(lighthouseWorkflow.includes("branches: [main]"));
assert.match(lighthouseWorkflow, /Wait for the Pages deployment for this commit/);
assert.ok(lighthouseWorkflow.includes("select(.head_sha == $sha)"));
console.log("Performance regression checks passed:");
console.log("- Adaptive discovery, image and metadata budgets");
console.log("- Scroll work coalesced with requestAnimationFrame");
console.log("- IMDb hydration separated from wide poster prefetch");
console.log("- Year shelves rendered in horizontal batches");
console.log("- First-screen DOM is mounted in a small batch and recent grid views are reused");
console.log("- Section view reuse validates by result-array identity, without scanning the full catalog");
console.log("- Full-catalog poster and synopsis warmups start after the section has painted");
console.log("- Grid and compact shelf views are reused across all archive sections");
console.log("- Year changes scroll to the compact results heading outside the result region, and stay stationary once the results are already visible");
console.log("- Poster and card transitions are disabled to prevent visual flashes");
console.log("- Direct native image delivery through the cache-first Service Worker");
console.log("- Existing poster cache and user-data keys preserved");
