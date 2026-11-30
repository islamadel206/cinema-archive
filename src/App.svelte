<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type {
    CatalogMode, CatalogRecord, FilterRequest, FilterResponse,
    PopularityCategory, SortMode, ViewMode, YearSelection
  } from './lib/types';
  import { loadCatalog, readInitialBootSnapshot, restoreArray, saveArray } from './lib/catalog';
  import { warmPosterCatalog } from './lib/posters';
  import { startSynopsisPrefetch } from './lib/synopsis';
  import type { ExportProgress } from './lib/export';
  import PosterCard from './components/PosterCard.svelte';
  import Shelf from './components/Shelf.svelte';
  import GridResults from './components/GridResults.svelte';
  import SynopsisDialog from './components/SynopsisDialog.svelte';

  const FAVORITES_KEY = 'cinema-archive-favorites-v1';
  const WATCHED_KEY = 'cinema-archive-watched-v1';
  const HIDE_WATCHED_KEY = 'cinema-archive-hide-watched-v1';
  const ONLY_WATCHED_KEY = 'cinema-archive-only-watched-v1';
  const BASE = import.meta.env.BASE_URL;
  const DEBUG = new URLSearchParams(location.search).has('debug');
  const TEST_EXPORT = DEBUG && new URLSearchParams(location.search).has('testExport');


  const GENRES = [
    'أكشن','مغامرة','دراما','كوميديا','كوميديا سوداء','جريمة','إثارة','رعب','رعب نفسي',
    'غموض','خيال علمي','فانتازيا','رسوم متحركة','أنمي','مسلسلات قصيرة','وثائقي','تاريخي',
    'سيرة ذاتية','رومانسية','موسيقى','حرب','عائلي','رياضة','غربي','أخبار','حواري','طبي',
    'طبيعة','علمي','قانوني','واقعي','خيال','تجسس','سخرية','سياسي','إثارة نفسية',
    'إثارة سياسية','مراهقون','بقاء','نفسي'
  ];

  const initialBoot = readInitialBootSnapshot();
  const bootRecords = initialBoot?.records || [];
  const bootRecordMap = Object.fromEntries(bootRecords.map(record => [record.uid, record]));
  const bootIdentityById = Object.fromEntries(bootRecords.map(record => [
    record.uid, record.workIdentity || (record.kind + '|' + record.title.toLowerCase() + '|' + record.year)
  ]));
  const bootTwinGroups = new Map<string, string[]>();
  for (const record of bootRecords) {
    const identity = bootIdentityById[record.uid];
    const group = bootTwinGroups.get(identity) || [];
    group.push(record.uid);
    bootTwinGroups.set(identity, group);
  }
  const bootTwins = Object.fromEntries(bootTwinGroups);

  let records = $state<CatalogRecord[]>(bootRecords);
  let recordMap = $state<Record<string, CatalogRecord>>(bootRecordMap);
  let workTwins = $state<Record<string, string[]>>(bootTwins);
  let workIdentityById = $state<Record<string, string>>(bootIdentityById);
  let filteredIds = $state<string[]>(bootRecords.map(record => record.uid));
  let yearCounts = $state<Record<string, number>>(initialBoot?.yearCounts || {});
  let totalBeforeYear = $state(initialBoot?.total || 0);
  let totalResults = $state(initialBoot?.total || 0);
  let initialFilterReady = $state(!!initialBoot);
  let favorites = $state<string[]>(restoreArray(FAVORITES_KEY));
  let watched = $state<string[]>(restoreArray(WATCHED_KEY));
  let mode = $state<CatalogMode>('series');
  let year = $state<YearSelection>('all');
  let query = $state('');
  let genres = $state<string[]>([]);
  let ratingFloor = $state(0);
  let sortMode = $state<SortMode>('votes');
  let sortDirection = $state<'asc' | 'desc'>('desc');
  let viewMode = $state<ViewMode>('grid');
  let favoritesOnly = $state(false);
  let yearBeforeFavorites: YearSelection = 'all';
  let hideWatched = $state(false);
  let onlyWatched = $state(false);
  let popularityCategory = $state<PopularityCategory>('all');
  let netflixOnly = $state(false);
  let showAllGenres = $state(false);
  let activeRecord = $state<CatalogRecord | null>(null);
  let status = $state<'loading' | 'ready' | 'error'>('loading');
  let errorMessage = $state('');
  let workerReady = false;
  let worker: Worker | null = null;
  let requestSequence = 0;
  let pendingScrollSequence = 0;
  let yearScrollSequence = 0;
  let yearScrollTimer = 0;
  let yearScrollFinish: (() => void) | null = null;
  let yearScrollReservation = false;
  let scrollUpdateFrame = 0;
  let showBottomNavigation = $state(false);
  let searchTimer = 0;
  let warmScheduled = false;
  let synopsisWarmScheduled = false;
  let stopSynopsisPrefetch: (() => void) | null = null;
  let filterBusy = $state(false);
  interface YearGridBase {
    ids: string[];
    yearCounts: Record<string, number>;
    totalBeforeYear: number;
  }
  let yearGridBasesByMode = $state<Partial<Record<CatalogMode, YearGridBase>>>({});
  let yearGridBaseFilterSignature = $state('');
  let inFlightFilterContextKey = '';

  let exporting = $state(false);
  let exportProgress = $state<ExportProgress | null>(null);
  let exportMessage = $state('');
  let backupMessage = $state('');
  let backupInput: HTMLInputElement;
  let clearWatchedArmed = $state(false);
  let clearWatchedTimer = 0;

  function yearGridContextKey(favoritesOnlyValue = favoritesOnly): string {
    return JSON.stringify([
      query.trim(), ratingFloor, sortMode, sortDirection,
      favoritesOnlyValue, netflixOnly,
      [...favorites].sort(), [...watched].sort(), [...genres].sort(),
      hideWatched, onlyWatched, popularityCategory
    ]);
  }

  function sectionRequestKey(): string {
    return JSON.stringify([mode, yearGridContextKey()]);
  }

  function idsForYear(base: YearGridBase, selectedYear: YearSelection): string[] {
    return selectedYear === 'all'
      ? [...base.ids]
      : base.ids.filter(id => recordMap[id]?.year === selectedYear);
  }

  function applyYearGridBase(base: YearGridBase, selectedYear: YearSelection): void {
    requestSequence++;
    inFlightFilterContextKey = '';
    pendingScrollSequence = 0;
    year = selectedYear;
    filteredIds = idsForYear(base, selectedYear);
    yearCounts = base.yearCounts;
    totalBeforeYear = base.totalBeforeYear;
    totalResults = filteredIds.length;
    initialFilterReady = true;
    filterBusy = false;
    syncRoute();
  }

  const filteredRecords = $derived(filteredIds.map(id => recordMap[id]).filter((record): record is CatalogRecord => !!record));
  const activeYearGridBase = $derived(
    !favoritesOnly && !query.trim() &&
    yearGridBaseFilterSignature === yearGridContextKey(false)
      ? yearGridBasesByMode[mode] ?? null
      : null
  );
  const yearGridBaseActive = $derived(viewMode === 'grid' && !!activeYearGridBase);
  const yearGridRecords = $derived(yearGridBaseActive && activeYearGridBase
    ? activeYearGridBase.ids.map(id => recordMap[id]).filter((record): record is CatalogRecord => !!record)
    : filteredRecords);

  const isSearching = $derived(query.trim().length > 0);
  const isNetflix = $derived(mode.startsWith('netflix-'));
  const isPopularity = $derived(mode.startsWith('popularity-'));
  const modeIsMovie = $derived(mode.endsWith('movie'));
  const resultTitle = $derived(
    isSearching ? 'نتائج البحث في كل المكتبة' :
    favoritesOnly ? 'قائمتك المحفوظة' :
    isPopularity ? (modeIsMovie ? 'الأفلام ذات الشعبية العالمية' : 'المسلسلات ذات الشعبية العالمية') :
    isNetflix ? (modeIsMovie ? 'أفلام Netflix' : 'مسلسلات Netflix') :
    mode === 'movie' ? 'أرشيف الأفلام' : 'أرشيف المسلسلات'
  );
  const yearHeading = $derived(!isSearching && !favoritesOnly && year !== 'all'
    ? `${resultTitle} · ${year}`
    : resultTitle);
  // Keep the year rail's item set stable while per-section counts refresh.
  // The archive's curated range is 2013–2026; only the count labels change.
  const yearOptions = $derived.by(() => {
    const values = Array.from({ length: 14 }, (_, index) => {
      const value = 2013 + index;
      return { year: value, count: Number(yearCounts[String(value)] || 0) };
    });
    if (typeof year === 'number' && !values.some(item => item.year === year)) values.push({ year, count: 0 });
    values.sort((a, b) => sortDirection === 'desc' ? b.year - a.year : a.year - b.year);
    return values;
  });
  const olderYear = $derived.by(() => {
    if (typeof year !== 'number') return null;
    const selectedYear = year;
    const candidates = yearOptions.filter(item => item.year < selectedYear);
    return candidates.length ? Math.max(...candidates.map(item => item.year)) : null;
  });
  const newerYear = $derived.by(() => {
    if (typeof year !== 'number') return null;
    const selectedYear = year;
    const candidates = yearOptions.filter(item => item.year > selectedYear);
    return candidates.length ? Math.min(...candidates.map(item => item.year)) : null;
  });
  const shelves = $derived.by(() => {
    const groups = new Map<number, CatalogRecord[]>();
    for (const record of filteredRecords) {
      const bucket = groups.get(record.year) || [];
      bucket.push(record);
      groups.set(record.year, bucket);
    }
    return [...groups.entries()].sort((a, b) =>
      sortDirection === 'desc' ? b[0] - a[0] : a[0] - b[0]
    );
  });
  const shelfRows = $derived.by(() => {
    let priorityOffset = 0;
    return shelves.map(([shelfYear, shelfRecords]) => {
      const row = { year: shelfYear, records: shelfRecords, priorityOffset };
      priorityOffset += shelfRecords.length;
      return row;
    });
  });
  const visibleGenres = $derived(showAllGenres ? GENRES : GENRES.slice(0, 14));
  const hasFilters = $derived(genres.length > 0 || ratingFloor > 0 || hideWatched || onlyWatched || favoritesOnly || netflixOnly || (isPopularity && popularityCategory !== 'all'));
  const currentSectionWatched = $derived(new Set(watched
    .filter(id => recordMap[id]?.catalogSection === mode)
    .map(id => workIdentityById[id] || id)).size);
  const favoriteCount = $derived(new Set(favorites.map(id => workIdentityById[id] || id)).size);
  const exportRecords = $derived(records.filter(record => !record.catalogSection?.startsWith('popularity-')));

  function expandWorkMarks(values: string[]): string[] {
    const expanded = new Set(values);
    for (const id of values) {
      const identity = workIdentityById[id];
      if (!identity) continue;
      for (const twin of workTwins[identity] || []) expanded.add(twin);
    }
    return [...expanded];
  }

  function toggleWorkMark(values: string[], record: CatalogRecord): string[] {
    const identity = record.workIdentity || `${record.kind}|${record.title.toLowerCase()}|${record.year}`;
    const twins = workTwins[identity] || [record.uid];
    const next = new Set(values);
    if (twins.some(id => next.has(id))) twins.forEach(id => next.delete(id));
    else twins.forEach(id => next.add(id));
    return [...next];
  }

  onMount(() => {
    favorites = restoreArray(FAVORITES_KEY);
    watched = restoreArray(WATCHED_KEY);
    try {
      hideWatched = localStorage.getItem(HIDE_WATCHED_KEY) === '1';
      onlyWatched = localStorage.getItem(ONLY_WATCHED_KEY) === '1';
    } catch {
      hideWatched = false;
      onlyWatched = false;
    }
    if (hideWatched && onlyWatched) onlyWatched = false;
    restoreRoute();

    // Register the worker before the catalog request so returning visits are
    // controlled early and can read their cached document/data without delay.
    if ('serviceWorker' in navigator) {
      const pinCurrentAppAssets = (worker?: ServiceWorker | null) => {
        const active = worker || navigator.serviceWorker.controller;
        if (!active || active.state !== 'activated') return;
        const urls = [...document.querySelectorAll(
          'script[src], link[rel="stylesheet"][href], link[rel="modulepreload"][href]'
        )].map(element => element instanceof HTMLScriptElement
          ? element.src
          : (element as HTMLLinkElement).href
        ).filter(Boolean);
        // Pin the exact bundles used by this page. Resend after controllerchange:
        // the ready promise can resolve to the previous worker before an update activates.
        active.postMessage({ type: 'CACHE_APP_ASSETS', urls });
      };
      navigator.serviceWorker.addEventListener('controllerchange', () => pinCurrentAppAssets());
      void navigator.serviceWorker.register(`${BASE}sw.js`, {
        scope: BASE,
        updateViaCache: 'none'
      }).then(async registration => {
        try {
          const ready = await navigator.serviceWorker.ready;
          pinCurrentAppAssets(navigator.serviceWorker.controller || ready.active || registration.active);
        } catch {
          // Storage failures disable offline pinning only; the app stays network-first.
        }
      }).catch(() => {});
    }

    const updateBottomNavigation = () => {
      if (scrollUpdateFrame) return;
      scrollUpdateFrame = requestAnimationFrame(() => {
        scrollUpdateFrame = 0;
        const showThreshold = Math.min(220, Math.max(80, window.innerHeight * 0.15));
        const hideThreshold = Math.min(90, showThreshold * 0.5);
        // Hysteresis keeps the fixed bar mounted while a year change scrolls to its heading.
        showBottomNavigation = window.scrollY > (showBottomNavigation ? hideThreshold : showThreshold);
      });
    };
    window.addEventListener('scroll', updateBottomNavigation, { passive: true });
    window.addEventListener('resize', updateBottomNavigation);
    updateBottomNavigation();

    let disposed = false;
    void (async () => {
      try {
        const loaded = await loadCatalog();
        if (disposed) return;
        records = loaded;
        recordMap = Object.fromEntries(loaded.map(record => [record.uid, record]));
        const identityGroups = new Map<string, string[]>();
        const identityById: Record<string, string> = {};
        for (const record of loaded) {
          const identity = record.workIdentity || `${record.kind}|${record.title.toLowerCase()}|${record.year}`;
          identityById[record.uid] = identity;
          const group = identityGroups.get(identity) || [];
          group.push(record.uid);
          identityGroups.set(identity, group);
        }
        workTwins = Object.fromEntries(identityGroups);
        workIdentityById = identityById;
        // Migrate legacy kind-year-rank values and link every duplicate catalog appearance.
        const legacyIds = new Map(loaded
          .filter(record => !record.collectionKey && record.rank != null)
          .map(record => [`${record.kind}-${record.year}-${record.rank}`, record.uid]));
        const validIds = new Set(loaded.map(record => record.uid));
        const migrateIds = (values: string[]) => [...new Set(values
          .map(value => legacyIds.get(value) || value)
          .filter(value => validIds.has(value)))];
        const nextFavorites = expandWorkMarks(migrateIds(favorites));
        const nextWatched = expandWorkMarks(migrateIds(watched));
        if (JSON.stringify(nextFavorites) !== JSON.stringify(favorites)) {
          favorites = nextFavorites;
          persistUserArray(FAVORITES_KEY, favorites);
        }
        if (JSON.stringify(nextWatched) !== JSON.stringify(watched)) {
          watched = nextWatched;
          persistUserArray(WATCHED_KEY, watched);
        }
        primeInitialResults(loaded);
        worker = new Worker(new URL('./lib/search.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (event: MessageEvent) => {
          const message = event.data;
          if (message?.type === 'READY') {
            workerReady = true;
            if (DEBUG) console.info('[CINEMA DEBUG] Worker ready', message.count, message.popularityAvailable);
            runFilter();
            return;
          }
          if (message?.requestId !== requestSequence) return;
          const response = message as FilterResponse;
          if (DEBUG) console.info('[CINEMA DEBUG] Filter response', {
            requestId: response.requestId, ids: response.ids?.length,
            years: Object.keys(response.yearCounts || {}).length, totalBeforeYear: response.totalBeforeYear
          });
          const nextSectionBases: Partial<Record<CatalogMode, YearGridBase>> = {};
          for (const base of response.sectionBases || []) {
            nextSectionBases[base.mode] = {
              ids: base.ids,
              yearCounts: base.yearCounts,
              totalBeforeYear: base.totalBeforeYear
            };
          }
          if (!query.trim() && Object.keys(nextSectionBases).length) {
            yearGridBasesByMode = nextSectionBases;
            yearGridBaseFilterSignature = yearGridContextKey(false);
          } else if (query.trim()) {
            yearGridBasesByMode = {};
            yearGridBaseFilterSignature = '';
          }

          const activeBase = !query.trim() && yearGridBaseFilterSignature === yearGridContextKey(false) &&
            !favoritesOnly ? yearGridBasesByMode[mode] : null;
          if (activeBase) {
            filteredIds = idsForYear(activeBase, year);
            yearCounts = activeBase.yearCounts;
            totalBeforeYear = activeBase.totalBeforeYear;
            totalResults = filteredIds.length;
          } else if (!query.trim() && favoritesOnly) {
            const favoritesBase: YearGridBase = {
              ids: response.baseIds,
              yearCounts: response.yearCounts,
              totalBeforeYear: response.totalBeforeYear
            };
            filteredIds = idsForYear(favoritesBase, year);
            yearCounts = favoritesBase.yearCounts;
            totalBeforeYear = favoritesBase.totalBeforeYear;
            totalResults = filteredIds.length;
          } else {
            filteredIds = response.ids;
            yearCounts = response.yearCounts;
            totalBeforeYear = response.totalBeforeYear;
            totalResults = response.total;
          }
          inFlightFilterContextKey = '';
          initialFilterReady = true;
          filterBusy = false;
          if (!synopsisWarmScheduled) {
            synopsisWarmScheduled = true;
            // Once the first complete grid is painted, prefetch visible/nearby
            // synopsis years first, then warm the remaining archive at idle priority.
            void tick().then(() => {
              if (!disposed) stopSynopsisPrefetch = startSynopsisPrefetch(records);
            });
          }
          if (pendingScrollSequence) {
            const sequence = pendingScrollSequence;
            pendingScrollSequence = 0;
            void scrollToResults(sequence);
          }
          if (!warmScheduled) {
            warmScheduled = true;
            // Prioritize the first visible row of every archive section in the
            // existing background cache queue. The current section's first
            // fourteen visible cards are already loading eagerly, so let the
            // remaining sections enter Cache Storage before distant archive rows.
            const activeWarmBase = (response.sectionBases || [])
              .find(base => base.mode === mode);
            let warmRecords = records;
            if (activeWarmBase) {
              const currentVisibleIds = idsForYear(activeWarmBase, year).slice(0, 14);
              const currentVisibleSet = new Set(currentVisibleIds);
              const skipFillIds = activeWarmBase.ids
                .filter(id => !currentVisibleSet.has(id))
                .slice(0, Math.max(0, 14 - currentVisibleIds.length));
              const otherSectionFirstRows = (response.sectionBases || [])
                .filter(base => base.mode !== mode)
                .flatMap(base => base.ids.slice(0, 14));
              const priorityIds = new Set([
                ...currentVisibleIds,
                ...skipFillIds,
                ...otherSectionFirstRows
              ]);
              const orderedIds = [
                ...priorityIds,
                ...records.map(record => record.uid)
              ];
              warmRecords = [...new Set(orderedIds)]
                .map(id => recordMap[id])
                .filter((record): record is CatalogRecord => !!record);
            }
            requestAnimationFrame(() => requestAnimationFrame(() => {
              void warmPosterCatalog(warmRecords);
            }));
          }
        };
        worker.onerror = event => {
          if (DEBUG) console.error('[CINEMA DEBUG] Worker error', event.message, event.filename, event.lineno);
          workerReady = false;
          filterBusy = false;
          status = 'error';
          errorMessage = 'تعذر تشغيل محرك البحث الخلفي في هذا المتصفح.';
        };
        worker.onmessageerror = event => {
          if (DEBUG) console.error('[CINEMA DEBUG] Worker message error', event);
          workerReady = false;
          filterBusy = false;
          status = 'error';
          errorMessage = 'تعذر قراءة رسالة محرك البحث.';
        };
        // Keep the initial results area in one quiet loading state until the worker
        // has completed its first filter pass. This prevents a false empty-state flash.
        filterBusy = true;
        status = 'ready';
        worker.postMessage({ type: 'INIT', records: loaded });
      } catch (error) {
        status = 'error';
        errorMessage = error instanceof Error ? error.message : 'تعذر فتح المكتبة.';
      }
    })();

    const onHashChange = () => {
      restoreRoute();
      runFilter();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === FAVORITES_KEY) favorites = expandWorkMarks(restoreArray(FAVORITES_KEY));
      if (event.key === null || event.key === WATCHED_KEY) watched = expandWorkMarks(restoreArray(WATCHED_KEY));
      if (event.key === null || event.key === HIDE_WATCHED_KEY || event.key === ONLY_WATCHED_KEY) {
        try {
          hideWatched = localStorage.getItem(HIDE_WATCHED_KEY) === '1';
          onlyWatched = localStorage.getItem(ONLY_WATCHED_KEY) === '1';
        } catch {
          hideWatched = false;
          onlyWatched = false;
        }
        if (hideWatched && onlyWatched) onlyWatched = false;
      }
      runFilter();
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('storage', onStorage);
    return () => {
      disposed = true;
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('scroll', updateBottomNavigation);
      window.removeEventListener('resize', updateBottomNavigation);
      if (scrollUpdateFrame) cancelAnimationFrame(scrollUpdateFrame);
      worker?.terminate();
      stopSynopsisPrefetch?.();
      stopSynopsisPrefetch = null;
      window.clearTimeout(searchTimer);
      finishYearScroll();
      window.clearTimeout(clearWatchedTimer);
    };
  });

  function restoreRoute() {
    const raw = location.hash.slice(1);
    if (!raw.includes('=')) return;
    const params = new URLSearchParams(raw);

    const legacyMode = params.get('t');
    const modernMode = params.get('mode');
    if (legacyMode === 'popularity') {
      const popularityKind = params.get('pm') === 'series' ? 'series' : 'movie';
      mode = `popularity-${popularityKind}`;
    } else if (legacyMode && ['movie','netflix-series','netflix-movie'].includes(legacyMode)) {
      mode = legacyMode as CatalogMode;
    } else if (modernMode && ['series','movie','netflix-series','netflix-movie','popularity-series','popularity-movie'].includes(modernMode)) {
      mode = modernMode as CatalogMode;
    } else if (legacyMode === 'series') {
      mode = 'series';
    }

    const selectedCategory = params.get('pc') || params.get('popularityCategory');
    if (selectedCategory === 'all' || selectedCategory === 'talked' ||
        selectedCategory === 'rec' || selectedCategory === 'cult') {
      popularityCategory = selectedCategory;
    }

    const requestedYear = params.get('y') || params.get('year') || 'all';
    year = requestedYear === 'all'
      ? 'all'
      : Number.isInteger(Number(requestedYear)) && Number(requestedYear) >= 1900 && Number(requestedYear) <= 2200
        ? Number(requestedYear) : 'all';

    query = params.get('q') || '';
    const requestedSort = params.get('s') || params.get('sort');
    if (requestedSort === 'votes' || requestedSort === 'rating' || requestedSort === 'date') sortMode = requestedSort;
    else if (requestedSort === 'views' || requestedSort === 'community') sortMode = 'votes';

    const requestedView = params.get('v') || params.get('view');
    viewMode = requestedView === 'shelves' ? 'shelves' : 'grid';
    sortDirection = (params.get('d') || params.get('dir')) === 'asc' ? 'asc' : 'desc';

    const allowedGenres = new Set(GENRES);
    const selectedGenres = (params.get('g') || params.get('genres') || '')
      .split(',').filter(genre => allowedGenres.has(genre));
    genres = [...new Set(selectedGenres)];

    const rating = Number(params.get('r') || params.get('rating')) || 0;
    ratingFloor = [6, 7, 8, 9].includes(rating) ? rating : 0;
    netflixOnly = params.get('n') === '1' || params.get('netflixOnly') === '1';
  }

  function syncRoute() {
    const params = new URLSearchParams();
    if (mode.startsWith('popularity-')) {
      params.set('t', 'popularity');
      params.set('pm', mode === 'popularity-series' ? 'series' : 'movie');
    } else if (mode !== 'series') {
      params.set('t', mode);
    }
    if (popularityCategory !== 'all' && isPopularity) params.set('pc', popularityCategory);
    if (year !== 'all') params.set('y', String(year));
    if (sortMode !== 'votes') params.set('s', sortMode);
    if (viewMode === 'shelves') params.set('v', viewMode);
    if (sortDirection === 'asc') params.set('d', sortDirection);
    if (genres.length) params.set('g', genres.join(','));
    if (query.trim()) params.set('q', query.trim());
    if (ratingFloor) params.set('r', String(ratingFloor));
    if (netflixOnly && (mode === 'series' || mode === 'movie')) params.set('n', '1');

    const next = params.toString();
    const url = next ? `#${next}` : `${location.pathname}${location.search}`;
    if (location.hash !== (next ? `#${next}` : '')) history.replaceState(null, '', url);
  }

  function quickVoteValue(value: unknown): number {
    const source = String(value ?? '').toLowerCase().trim();
    if (!source || source === '—' || source === '-') return 0;
    const multiplier = /مليون|million|m$/.test(source) ? 1e6 : /ألف|الف|k$/.test(source) ? 1e3 : 1;
    let raw = (source.match(/[0-9][0-9.,\s]*/) || [''])[0].replace(/\s/g, '');
    if (raw.includes(',') && raw.includes('.')) raw = raw.replace(/,/g, '');
    else if (raw.includes(',')) {
      const tail = raw.split(',').pop() || '';
      raw = tail.length === 3 ? raw.replace(/,/g, '') : raw.replace(',', '.');
    }
    const number = Number(raw);
    return Number.isFinite(number) && number > 0 ? number * multiplier : 0;
  }

  function quickPremiereTimestamp(record: CatalogRecord): number | null {
    const match = String(record.premiere_date || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!match) return null;
    return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  }

  /**
   * Paint the common unfiltered archive view directly from the already-cached
   * catalog. The dedicated search worker still performs the authoritative pass
   * immediately afterward, but its startup/structured-clone time no longer
   * blocks the first poster row from mounting.
   */
  function primeInitialResults(loaded: CatalogRecord[]): boolean {
    if (query.trim() || favoritesOnly || mode.startsWith('popularity-') ||
        genres.length > 0 || ratingFloor > 0 || netflixOnly || hideWatched || onlyWatched) {
      return false;
    }

    let list = loaded.filter(record => record.catalogSection === mode);
    const fastYearCounts: Record<string, number> = {};
    for (const record of list) {
      const key = String(record.year);
      fastYearCounts[key] = (fastYearCounts[key] || 0) + 1;
    }
    const fastTotalBeforeYear = list.length;
    const direction = sortDirection === 'desc' ? -1 : 1;
    const tie = (a: CatalogRecord, b: CatalogRecord) =>
      (Number(a.rank) || 0) - (Number(b.rank) || 0) ||
      a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });

    list.sort((a, b) => {
      if (sortMode === 'date') {
        const yearDiff = a.year - b.year;
        if (yearDiff) return direction * yearDiff;
        const dateA = quickPremiereTimestamp(a);
        const dateB = quickPremiereTimestamp(b);
        if (dateA !== null && dateB !== null && dateA !== dateB) return direction * (dateA - dateB);
        if (dateA === null && dateB !== null) return 1;
        if (dateA !== null && dateB === null) return -1;
        return tie(a, b);
      }

      const av = sortMode === 'rating'
        ? (a.imdb_rating == null || !Number.isFinite(Number(a.imdb_rating)) ? null : Number(a.imdb_rating))
        : (quickVoteValue(a.imdb_votes) || null);
      const bv = sortMode === 'rating'
        ? (b.imdb_rating == null || !Number.isFinite(Number(b.imdb_rating)) ? null : Number(b.imdb_rating))
        : (quickVoteValue(b.imdb_votes) || null);
      if (av == null && bv != null) return 1;
      if (bv == null && av != null) return -1;
      if (av != null && bv != null && av !== bv) return direction * (av - bv);
      return tie(a, b);
    });

    const baseIds = list.map(record => record.uid);
    filteredIds = year === 'all' ? baseIds : baseIds.filter(id => recordMap[id]?.year === year);
    yearGridBasesByMode = {
      [mode]: { ids: baseIds, yearCounts: fastYearCounts, totalBeforeYear: fastTotalBeforeYear }
    };
    yearGridBaseFilterSignature = yearGridContextKey(false);
    yearCounts = fastYearCounts;
    totalBeforeYear = fastTotalBeforeYear;
    totalResults = filteredIds.length;
    initialFilterReady = true;
    return list.length > 0;
  }

  function runFilter() {
    if (!workerReady || !worker || status !== 'ready') return;
    const nextGridContext = yearGridContextKey(false);
    if (yearGridBaseFilterSignature && yearGridBaseFilterSignature !== nextGridContext) {
      yearGridBasesByMode = {};
      yearGridBaseFilterSignature = '';
    }
    requestSequence++;
    filterBusy = true;
    const request: FilterRequest = {
      requestId: requestSequence,
      type: 'FILTER',
      mode,
      query,
      year,
      minRating: ratingFloor,
      sort: sortMode,
      direction: sortDirection,
      favoritesOnly,
      netflixOnly,
      // Svelte 5 state arrays are reactive proxies; send plain arrays across the worker boundary.
      favorites: [...favorites],
      watched: [...watched],
      genres: [...genres],
      hideWatched,
      onlyWatched,
      popularityCategory
    };
    inFlightFilterContextKey = sectionRequestKey();
    try {
      worker.postMessage(request);
    } catch (error) {
      filterBusy = false;
      errorMessage = error instanceof Error ? error.message : 'تعذر إرسال طلب البحث إلى المحرك الخلفي.';
      if (DEBUG) console.error('[CINEMA DEBUG] Worker request serialization failed', error);
    }
    syncRoute();
  }

  function scheduleSearch() {
    window.clearTimeout(searchTimer);
    if (query.trim()) document.getElementById('archive-view')?.style.removeProperty('--year-scroll-spacer');
    searchTimer = window.setTimeout(runFilter, 120);
  }

  function setMode(next: CatalogMode) {
    if (mode === next) return;
    clearWatchedArmed = false;
    window.clearTimeout(clearWatchedTimer);
    clearWatchedTimer = 0;
    mode = next;
    if (favoritesOnly) {
      favoritesOnly = false;
      year = yearBeforeFavorites;
    }
    const cachedBase = !query.trim() && yearGridBaseFilterSignature === yearGridContextKey(false)
      ? yearGridBasesByMode[mode] : null;
    if (cachedBase) {
      applyYearGridBase(cachedBase, year);
      return;
    }
    runFilter();
  }

  function toggleFavoritesView() {
    document.getElementById('archive-view')?.style.removeProperty('--year-scroll-spacer');
    if (!favoritesOnly) {
      yearBeforeFavorites = year;
      year = 'all';
      favoritesOnly = true;
    } else {
      favoritesOnly = false;
      year = yearBeforeFavorites;
    }
    runFilter();
  }

  function selectYear(next: YearSelection) {
    const sequence = ++yearScrollSequence;
    const view = document.getElementById('archive-view');
    view?.style.removeProperty('--year-scroll-spacer');
    const sticky = document.getElementById('sticky-dock');
    const pinned = sticky?.getBoundingClientRect().height || 0;
    if (!yearScrollReservation && view && view.getBoundingClientRect().top < pinned + 8) {
      view.style.minHeight = `${view.offsetHeight}px`;
      yearScrollReservation = true;
    }
    const cachedBase = !query.trim() && yearGridBaseFilterSignature === yearGridContextKey(false) &&
      !favoritesOnly ? yearGridBasesByMode[mode] : null;
    if (cachedBase) {
      applyYearGridBase(cachedBase, next);
      void scrollToResults(sequence);
      return;
    }
    year = next;
    pendingScrollSequence = sequence;
    if (filterBusy && inFlightFilterContextKey === sectionRequestKey()) {
      syncRoute();
      return;
    }
    runFilter();
  }

  function scrollToTop() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }

  function selectAdjacentYear(direction: 'older' | 'newer') {
    const target = direction === 'older' ? olderYear : newerYear;
    if (target !== null) selectYear(target);
  }

  async function scrollToResults(sequence: number) {
    await tick();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (sequence !== yearScrollSequence) return;
    const heading = document.getElementById('results-heading');
    if (!heading) {
      finishYearScroll();
      return;
    }
    const sticky = document.getElementById('sticky-dock');
    const offset = sticky?.getBoundingClientRect().height || 0;
    const view = document.getElementById('archive-view');
    // Release the old full-list height reservation before measuring the short result.
    // Otherwise the spacer is calculated against the previous long page, then the
    // reservation disappears at scrollend and clamps the final position again.
    if (view) view.style.minHeight = '';

    // Content-visibility can settle intrinsic placeholder sizes over the next frame.
    // Measure after layout has had a chance to stabilize, then reserve any missing
    // scroll range so short year lists still align beneath the sticky dock.
    let targetTop = Math.max(0, window.scrollY + heading.getBoundingClientRect().top - offset - 12);
    let expandedMaxScroll = 0;
    for (let pass = 0; pass < 3; pass++) {
      const documentHeight = document.documentElement.scrollHeight;
      expandedMaxScroll = Math.max(0, documentHeight - window.innerHeight);
      if (!view || expandedMaxScroll >= targetTop) break;

      const viewportDeficit = Math.max(0, window.innerHeight - documentHeight);
      const currentSpacer = Number.parseFloat(getComputedStyle(view, '::after').height) || 0;
      const additionalSpacer = targetTop - expandedMaxScroll + viewportDeficit + 24;
      view.style.setProperty('--year-scroll-spacer', `${currentSpacer + additionalSpacer}px`);

      await new Promise<void>(resolve => requestAnimationFrame(() =>
        requestAnimationFrame(() => resolve())
      ));
      if (sequence !== yearScrollSequence) return;

      // Recalculate both values: layout may have changed as off-screen cards
      // switched between intrinsic placeholders and rendered content.
      targetTop = Math.max(0, window.scrollY + heading.getBoundingClientRect().top - offset - 12);
      expandedMaxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    }

    const top = Math.min(targetTop, expandedMaxScroll);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    finishYearScroll();
    yearScrollReservation = true;
    let done = false;
    const finish = () => {
      if (done || sequence !== yearScrollSequence) return;
      done = true;
      window.removeEventListener('scrollend', finish);
      if (yearScrollFinish === finish) yearScrollFinish = null;
      if (yearScrollTimer) window.clearTimeout(yearScrollTimer);
      yearScrollTimer = 0;
      if (view) view.style.minHeight = '';
      yearScrollReservation = false;
    };
    yearScrollFinish = finish;
    window.addEventListener('scrollend', finish, { once: true });
    yearScrollTimer = window.setTimeout(finish, 3000);
    window.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
    if (Math.abs(window.scrollY - top) < 2) requestAnimationFrame(finish);
  }

  function finishYearScroll() {
    if (yearScrollFinish) {
      window.removeEventListener('scrollend', yearScrollFinish);
      yearScrollFinish = null;
    }
    if (yearScrollTimer) window.clearTimeout(yearScrollTimer);
    yearScrollTimer = 0;
  }

  function persistUserArray(key: string, values: string[]): void {
    if (!saveArray(key, values)) {
      backupMessage = 'مساحة تخزين المتصفح ممتلئة؛ تم تحديث القائمة في الجلسة الحالية فقط. نزّل «نسخة بياناتي» حتى لا تفقد التغييرات.';
      return;
    }
    if (backupMessage.startsWith('مساحة تخزين المتصفح ممتلئة')) backupMessage = '';
  }

  function toggleGenre(genre: string) {
    genres = genres.includes(genre) ? genres.filter(item => item !== genre) : [...genres, genre];
    runFilter();
  }

  function toggleFavorite(record: CatalogRecord) {
    favorites = toggleWorkMark(favorites, record);
    persistUserArray(FAVORITES_KEY, favorites);
    runFilter();
  }

  function toggleWatched(record: CatalogRecord) {
    watched = toggleWorkMark(watched, record);
    persistUserArray(WATCHED_KEY, watched);
    runFilter();
  }

  function persistWatchPreferences(): void {
    try {
      localStorage.setItem(HIDE_WATCHED_KEY, hideWatched ? '1' : '0');
      localStorage.setItem(ONLY_WATCHED_KEY, onlyWatched ? '1' : '0');
      if (backupMessage.startsWith('مساحة تخزين المتصفح ممتلئة')) backupMessage = '';
    } catch {
      backupMessage = 'مساحة تخزين المتصفح ممتلئة؛ تفضيلات المشاهدة تعمل في الجلسة الحالية فقط. نزّل «نسخة بياناتي» لحفظ المفضلة والمشاهدة.';
    }
  }

  function setHideWatched(enabled: boolean) {
    hideWatched = enabled;
    if (enabled) onlyWatched = false;
    persistWatchPreferences();
    runFilter();
  }

  function clearWatchedForSection() {
    if (!clearWatchedArmed) {
      clearWatchedArmed = true;
      window.clearTimeout(clearWatchedTimer);
      clearWatchedTimer = window.setTimeout(() => { clearWatchedArmed = false; }, 3500);
      return;
    }
    window.clearTimeout(clearWatchedTimer);
    clearWatchedTimer = 0;
    clearWatchedArmed = false;
    const clearedWorks = new Set(watched
      .filter(id => recordMap[id]?.catalogSection === mode)
      .map(id => workIdentityById[id] || id));
    watched = watched.filter(id => !clearedWorks.has(workIdentityById[id] || id));
    persistUserArray(WATCHED_KEY, watched);
    runFilter();
  }

  function setOnlyWatched(enabled: boolean) {
    onlyWatched = enabled;
    if (enabled) hideWatched = false;
    persistWatchPreferences();
    runFilter();
  }

  function clearFilters() {
    genres = [];
    ratingFloor = 0;
    netflixOnly = false;
    popularityCategory = 'all';
    hideWatched = false;
    onlyWatched = false;
    if (favoritesOnly) {
      favoritesOnly = false;
      year = yearBeforeFavorites;
    }
    persistWatchPreferences();
    runFilter();
  }

  function toggleSort(next: SortMode) {
    if (sortMode === next) sortDirection = sortDirection === 'desc' ? 'asc' : 'desc';
    else {
      sortMode = next;
      sortDirection = 'desc';
    }
    runFilter();
  }

  function openStory(record: CatalogRecord) {
    // Keep the story dialog in the main app bundle so the first click always
    // opens synchronously; the small dialog is more reliable than a late chunk.
    activeRecord = record;
  }

  function closeSynopsis(record: CatalogRecord) {
    if (activeRecord?.uid === record.uid) activeRecord = null;
  }

  function downloadUserDataBackup() {
    const backup = {
      app: 'CINEMA_ARCHIVE_USER_DATA',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      favorites: [...favorites],
      watched: [...watched],
      hideWatched,
      onlyWatched
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'Cinema_Archive_User_Data.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    backupMessage = 'تم تنزيل نسخة احتياطية من المفضلة والمشاهدة والتفضيلات.';
  }

  async function restoreUserDataBackup(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('حجم ملف النسخة الاحتياطية أكبر من الحد المسموح.');
      const payload = JSON.parse(await file.text()) as {
        app?: unknown;
        schemaVersion?: unknown;
        favorites?: unknown;
        watched?: unknown;
        hideWatched?: unknown;
        onlyWatched?: unknown;
      };
      if (payload.app !== 'CINEMA_ARCHIVE_USER_DATA' || payload.schemaVersion !== 1 ||
          !Array.isArray(payload.favorites) || !Array.isArray(payload.watched)) {
        throw new Error('ملف النسخة الاحتياطية غير صالح أو غير متوافق.');
      }
      const validIds = new Set(records.map(record => record.uid));
      const clean = (values: unknown[]) => [...new Set(values.filter(
        (value): value is string => typeof value === 'string' && value.length <= 160 && validIds.has(value)
      ))].slice(0, 10_000);

      favorites = expandWorkMarks(clean(payload.favorites));
      watched = expandWorkMarks(clean(payload.watched));
      hideWatched = payload.hideWatched === true;
      onlyWatched = payload.onlyWatched === true && !hideWatched;
      const favoritesSaved = saveArray(FAVORITES_KEY, favorites);
      const watchedSaved = saveArray(WATCHED_KEY, watched);
      let preferencesSaved = true;
      try {
        localStorage.setItem(HIDE_WATCHED_KEY, hideWatched ? '1' : '0');
        localStorage.setItem(ONLY_WATCHED_KEY, onlyWatched ? '1' : '0');
      } catch {
        preferencesSaved = false;
      }
      runFilter();
      backupMessage = favoritesSaved && watchedSaved && preferencesSaved
        ? 'تمت استعادة النسخة الاحتياطية وحفظ البيانات على هذا الجهاز.'
        : 'تم تحميل البيانات في الجلسة الحالية، لكن تخزين المتصفح ممتلئ. احتفظ بملف النسخة الاحتياطية وأعد المحاولة بعد توفير مساحة.';
    } catch (error) {
      backupMessage = error instanceof Error ? error.message : 'تعذرت قراءة النسخة الاحتياطية.';
    } finally {
      input.value = '';
    }
  }

  async function downloadPosterArchive() {
    const selectedRecords = TEST_EXPORT ? exportRecords.slice(0, 3) : exportRecords;
    if (exporting || !selectedRecords.length || status !== 'ready') return;
    exporting = true;
    exportMessage = '';
    exportProgress = { completed: 0, total: selectedRecords.length, downloaded: 0, missing: 0, currentTitle: '' };
    try {
      const { createPosterArchive } = await import('./lib/export');
      const blob = await createPosterArchive(selectedRecords, progress => {
        exportProgress = progress;
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'Cinema_Archive_Posters_2013_2026.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 120000);
      exportMessage = `اكتمل الأرشيف: ${exportProgress?.downloaded || 0} صورة · الناقص موضح في MISSING.csv`;
    } catch (error) {
      exportMessage = error instanceof Error ? error.message : 'تعذر إنشاء ملف الأرشيف.';
    } finally {
      exporting = false;
    }
  }

  function toggleView(next: ViewMode) {
    viewMode = next;
    runFilter();
  }

  function formatCount(value: number): string {
    return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  }

  function headingMeta(): string {
    if (isSearching) return `${totalResults} نتيجة · البحث في كل الأقسام وكل السنوات`;
    if (favoritesOnly) return `${totalResults} عمل محفوظ`;
    const kind = modeIsMovie ? 'فيلم' : 'مسلسل';
    return `${totalResults} ${kind} · ${year === 'all' ? 'كل السنوات' : year}`;
  }
</script>

<svelte:head>
  <title>{resultTitle} — CINÉMA ARCHIVE</title>
  <meta name="description" content="أرشيف الأفلام والمسلسلات مع البحث العالمي والبوسترات الكبيرة وبيانات IMDb والقصص العربية." />
</svelte:head>

<header class="site-header">
  <a class="brand" href={BASE} onclick={(event) => { event.preventDefault(); mode = 'series'; year = 'all'; query = ''; favoritesOnly = false; genres = []; ratingFloor = 0; runFilter(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
    <span class="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48"><rect x="2.5" y="2.5" width="43" height="43" rx="11"/><rect class="inner" x="9" y="8.5" width="30" height="31" rx="3.5"/><path class="holes" d="M12 12h4v4h-4zm0 10h4v4h-4zm0 10h4v4h-4zm20-20h4v4h-4zm0 10h4v4h-4zm0 10h4v4h-4z"/><path class="play" d="M20 16.5 32 24 20 31.5z"/></svg>
    </span>
    <span class="brand-copy"><b>CINÉMA</b><small>THE CINEMA ARCHIVE</small></span>
  </a>

  <label class="global-search">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
    <input
      type="search"
      value={query}
      oninput={(event) => { query = event.currentTarget.value; scheduleSearch(); }}
      placeholder="ابحث عن فيلم أو مسلسل…"
      aria-label="بحث شامل في كل المكتبة"
      autocomplete="off"
      spellcheck="false"
    />
    {#if query}
      <button type="button" aria-label="مسح البحث" onclick={() => { query = ''; runFilter(); }}>×</button>
    {/if}
  </label>

  <button class:active={favoritesOnly} class="my-list-button" type="button" aria-pressed={favoritesOnly}
    onclick={toggleFavoritesView}>
    <span>{favoritesOnly ? '♥' : '♡'}</span>
    <b>قائمتي</b>
    <small>{favoriteCount}</small>
  </button>
</header>

<nav class="sticky-dock" id="sticky-dock" aria-label="التنقل في الأرشيف">
  <div class="mode-row">
    <div class="mode-tabs" role="group" aria-label="اختيار نوع المكتبة">
      <button class:active={mode === 'series'} type="button" aria-pressed={mode === 'series'} onclick={() => setMode('series')}>المسلسلات</button>
      <button class:active={mode === 'movie'} type="button" aria-pressed={mode === 'movie'} onclick={() => setMode('movie')}>الأفلام</button>
      <button class:active={mode === 'netflix-series'} class="netflix-tab" type="button" aria-pressed={mode === 'netflix-series'} onclick={() => setMode('netflix-series')}><b>N</b> Netflix · مسلسلات</button>
      <button class:active={mode === 'netflix-movie'} class="netflix-tab" type="button" aria-pressed={mode === 'netflix-movie'} onclick={() => setMode('netflix-movie')}><b>N</b> Netflix · أفلام</button>
      <button class:active={isPopularity} type="button" aria-pressed={isPopularity} onclick={() => setMode('popularity-movie')}>الشعبية العالمية</button>
    </div>

    {#if isPopularity}
      <div class="sub-tabs" role="group" aria-label="نوع أعمال الشعبية العالمية">
        <button class:active={mode === 'popularity-movie'} type="button" onclick={() => setMode('popularity-movie')}>أفلام</button>
        <button class:active={mode === 'popularity-series'} type="button" onclick={() => setMode('popularity-series')}>مسلسلات</button>
      </div>
    {/if}
  </div>

  <div class="year-row" hidden={isSearching}>
    <div class="year-label"><span>◷</span><b>سنة الإصدار</b></div>
    <div class="year-rail" role="group" aria-label="تصفية حسب سنة الإصدار">
      <button class:active={year === 'all'} class="year-pill all-years" type="button" aria-pressed={year === 'all'}
        onclick={() => selectYear('all')}><b>الكل</b><small>{initialFilterReady ? formatCount(totalBeforeYear) : ''}</small></button>
      {#each yearOptions as item (item.year)}
        <button class:active={year === item.year}
          class="year-pill" type="button" aria-pressed={year === item.year}
          onclick={() => selectYear(item.year)}><b>{item.year}</b><small>{item.count}</small></button>
      {/each}
    </div>
    <button class="year-direction" type="button"
      aria-label={sortDirection === 'desc' ? 'الأحدث — عكس ترتيب السنوات' : 'الأقدم — عكس ترتيب السنوات'}
      onclick={() => { sortDirection = sortDirection === 'desc' ? 'asc' : 'desc'; runFilter(); }}>
      {sortDirection === 'desc' ? 'الأحدث ↓' : 'الأقدم ↑'}
    </button>
  </div>
</nav>

<main class="archive-shell" id="archive-view" aria-busy={status === 'loading' || filterBusy}>
  <section class="filter-panel" aria-label="فلاتر وتصنيف الأعمال">
    <div class="filter-topline">
      <div class="filter-label"><span class="filter-mark">✦</span><b>تصفية واكتشاف</b></div>
      {#if hasFilters}
        <button class="clear-filters" type="button" onclick={clearFilters}>مسح الفلاتر ×</button>
      {/if}
    </div>

    <div class="genre-controls">
      <span class="filter-caption">التصنيفات</span>
      <div class="genre-chips">
        {#each visibleGenres as genre (genre)}
          <button class:active={genres.includes(genre)} class="genre-chip" type="button"
            aria-pressed={genres.includes(genre)} onclick={() => toggleGenre(genre)}>{genre}</button>
        {/each}
        <button class="more-genres" type="button" aria-expanded={showAllGenres}
          onclick={() => showAllGenres = !showAllGenres}>{showAllGenres ? 'أقل −' : 'المزيد +'}</button>
      </div>
    </div>

    <div class="filter-bottomline">
      <div class="filter-group sort-group">
        <span class="filter-caption">الترتيب</span>
        <div class="segmented">
          <button class:active={sortMode === 'votes'} type="button" onclick={() => toggleSort('votes')}>{isPopularity ? "الإشارة" : "الأصوات"}</button>
          <button class:active={sortMode === 'rating'} type="button" onclick={() => toggleSort('rating')}>التقييم</button>
          <button class:active={sortMode === 'date'} type="button" onclick={() => toggleSort('date')}>الأحدث</button>
        </div>
      </div>

      <div class="filter-group">
        <span class="filter-caption">IMDb · الحد الأدنى</span>
        <div class="rating-filters">
          {#each [0, 6, 7, 8, 9] as number}
            <button class:active={ratingFloor === number} type="button" aria-pressed={ratingFloor === number}
              onclick={() => { ratingFloor = number; runFilter(); }}>{number === 0 ? 'الكل' : `${number}+`}</button>
          {/each}
        </div>
      </div>

      <div class="filter-group view-group">
        <span class="filter-caption">العرض</span>
        <div class="segmented">
          <button class:active={viewMode === 'shelves'} type="button" onclick={() => toggleView('shelves')}>رفوف</button>
          <button class:active={viewMode === 'grid'} type="button" onclick={() => toggleView('grid')}>شبكة</button>
        </div>
      </div>

      <div class="user-backup-actions">
        <button class="archive-export-button backup-export-button" type="button"
          title="تنزيل نسخة احتياطية من المفضلة والمشاهدة"
          disabled={status !== 'ready'} onclick={downloadUserDataBackup}>نسخة بياناتي</button>
        <button class="archive-export-button backup-export-button" type="button"
          title="استعادة نسخة CINÉMA ARCHIVE الاحتياطية"
          disabled={status !== 'ready'} onclick={() => backupInput?.click()}>استعادة</button>
        <input bind:this={backupInput} type="file" accept=".json,application/json"
          aria-label="اختيار نسخة CINÉMA ARCHIVE الاحتياطية" hidden onchange={restoreUserDataBackup} />
      </div>
      <div class="watch-filters">
        {#if mode === 'series' || mode === 'movie'}
          <button class:active={netflixOnly} type="button" aria-pressed={netflixOnly}
            onclick={() => { netflixOnly = !netflixOnly; runFilter(); }}>المتاح على Netflix فقط</button>
        {/if}
        <button class:active={hideWatched} type="button" aria-pressed={hideWatched}
          onclick={() => setHideWatched(!hideWatched)}>إخفاء المشاهَد</button>
        <button class:active={onlyWatched} type="button" aria-pressed={onlyWatched}
          onclick={() => setOnlyWatched(!onlyWatched)}>المشاهَد فقط</button>
        {#if currentSectionWatched > 0}
          <button class:clear-armed={clearWatchedArmed} type="button"
            aria-label="حذف علامات المشاهدة للقسم الحالي"
            onclick={clearWatchedForSection}>{clearWatchedArmed ? 'اضغط للتأكيد' : `إلغاء المشاهدات · ${currentSectionWatched}`}</button>
        {/if}
      </div>
      <button class="archive-export-button sort-export-button" type="button"
        aria-label={exporting ? 'جارٍ تجهيز أرشيف البوسترات' : 'تصدير أرشيف البوسترات بصيغة ZIP'}
        title="تصدير أرشيف البوسترات · تحميل ZIP"
        aria-busy={exporting}
        disabled={exporting || status !== 'ready'}
        onclick={downloadPosterArchive}>
        {exporting ? 'جارٍ…' : '↓ ZIP'}
      </button>
    </div>

    {#if exportProgress}
      <div class="archive-export-progress" aria-live="polite">
        <progress class="archive-native-progress" max={exportProgress.total} value={exportProgress.completed}></progress>
        <span>{exportProgress.completed} / {exportProgress.total} · {exportProgress.downloaded} ناجحة · {exportProgress.missing} غير متاحة</span>
        {#if exportProgress.currentTitle}<small>{exportProgress.currentTitle}</small>{/if}
      </div>
    {/if}
    {#if exportMessage}
      <p class="archive-export-message" role="status">{exportMessage}</p>
    {/if}
    {#if backupMessage}
      <p class="archive-export-message" role="status">{backupMessage}</p>
    {/if}

    {#if isPopularity}
      <div class="popularity-categories" role="group" aria-label="تصنيف إشارات الشعبية">
        <button class:active={popularityCategory === 'all'} type="button" onclick={() => { popularityCategory = 'all'; runFilter(); }}>الكل</button>
        <button class:active={popularityCategory === 'talked'} type="button" onclick={() => { popularityCategory = 'talked'; runFilter(); }}>نقاشات جماهيرية</button>
        <button class:active={popularityCategory === 'rec'} type="button" onclick={() => { popularityCategory = 'rec'; runFilter(); }}>ترشيحات متكررة</button>
        <button class:active={popularityCategory === 'cult'} type="button" onclick={() => { popularityCategory = 'cult'; runFilter(); }}>جمهور وفيّ</button>
      </div>
    {/if}
  </section>

  <section class="results-section" aria-labelledby="results-heading">
    <div class="results-heading" id="results-heading">
      <div>
        <span class="eyebrow">CURATED COLLECTION · 2013—2026</span>
        <h1>{yearHeading}</h1>
        {#if initialFilterReady}<p>{headingMeta()}</p>{:else}<p class="results-meta-pending" aria-hidden="true"></p>{/if}
      </div>
      <div class="result-count" aria-hidden={!initialFilterReady}>
        {#if initialFilterReady}<b>{formatCount(totalResults)}</b><span>عمل</span>{:else}<b class="count-pending">0</b>{/if}
      </div>
    </div>

    {#if status === 'error'}
      <div class="empty-state">
        <b>تعذر فتح المكتبة</b>
        <p>{errorMessage}</p>
        <button type="button" onclick={() => location.reload()}>إعادة المحاولة</button>
      </div>
    {:else if (status === 'loading' && !initialFilterReady) || (filterBusy && !filteredRecords.length)}
      <div class="results-grid results-loading-grid" aria-hidden="true">
        {#each Array.from({ length: 10 }, (_, index) => index) as placeholder (placeholder)}
          <div class="results-loading-card">
            <div class="results-loading-poster"></div>
            <div class="results-loading-line"></div>
            <div class="results-loading-line short"></div>
          </div>
        {/each}
      </div>
    {:else if !filteredRecords.length}
      <div class="empty-state">
        <b>لا توجد نتائج مطابقة</b>
        <p>جرّب سنة أخرى أو غيّر التصنيفات أو امسح أحد الفلاتر.</p>
        <button type="button" onclick={clearFilters}>مسح الفلاتر</button>
      </div>
    {:else if viewMode === 'shelves' && year === 'all' && !isSearching}
      <div class="shelves-list">
        {#each shelfRows as shelf (shelf.year)}
          <Shelf
            year={shelf.year}
            records={shelf.records}
            priorityOffset={shelf.priorityOffset}
            {favorites}
            {watched}
            onFavorite={toggleFavorite}
            onWatched={toggleWatched}
            onStory={openStory}
            onSelectYear={selectYear}
          />
        {/each}
      </div>
    {:else}
      <GridResults
        records={yearGridRecords}
        activeYear={year}
        retainHiddenYears={yearGridBaseActive}
        {favorites}
        {watched}
        onFavorite={toggleFavorite}
        onWatched={toggleWatched}
        onStory={openStory}
      />
    {/if}

    {#if !isSearching && !favoritesOnly && year !== 'all'}
      <nav class="results-year-navigation" aria-label="التنقل بين سنوات الأرشيف">
        <button class="results-year-step newer" type="button" aria-label="السنة الأحدث {newerYear ?? 'غير متاحة'} بعد {year}"
          disabled={newerYear === null} onclick={() => selectAdjacentYear('newer')}>
          <span>السنة الأحدث</span><b>{newerYear ?? '—'}</b>
        </button>
        <button class="results-year-step older" type="button" aria-label="السنة الأقدم {olderYear ?? 'غير متاحة'} قبل {year}"
          disabled={olderYear === null} onclick={() => selectAdjacentYear('older')}>
          <span>السنة الأقدم</span><b>{olderYear ?? '—'}</b>
        </button>
      </nav>
    {/if}
  </section>
</main>

{#if showBottomNavigation}
  <button class="floating-to-top" type="button" aria-label="العودة إلى أعلى الصفحة" onclick={scrollToTop}>
    <span>↑</span><small>للأعلى</small>
  </button>
{/if}

{#if activeRecord}
  {#key activeRecord.uid}
    {@const dialogRecord = activeRecord}
    <SynopsisDialog
      record={dialogRecord}
      {records}
      onClose={() => closeSynopsis(dialogRecord)}
      onSelectRecord={(record: CatalogRecord) => activeRecord = record}
    />
  {/key}
{/if}
