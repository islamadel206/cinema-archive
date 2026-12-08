<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type {
    CatalogMode, CatalogRecord, FilterRequest, FilterResponse,
    PopularityCategory, SortMode, ViewMode, YearSelection
  } from './lib/types';
  import { loadCatalog, readInitialBootSnapshot, restoreArray, saveArray } from './lib/catalog';
  import { deliveryUrl, resolvePoster, warmPosterCatalog } from './lib/posters';
  import workerConfig from '../assets/data/worker-config.json';
  import { startSynopsisPrefetch } from './lib/synopsis';
  import type { ExportProgress } from './lib/export';
  import PosterCard from './components/PosterCard.svelte';
  import Shelf from './components/Shelf.svelte';
  import GridResults from './components/GridResults.svelte';
  import SynopsisDialog from './components/SynopsisDialog.svelte';
  import RecommendationsSection from './components/RecommendationsSection.svelte';
  import { withRecommendationContext } from './lib/recommendation-context';

  type AddWorkCandidate = {
    id: string;
    title: string;
    year: number;
    kind: 'movie' | 'series';
    poster: string;
    genres: string[];
    rating: number | null;
    votes: number | null;
    titleAliases?: string[];
    tmdbId?: number;
    imdbId?: string;
    ratingSource?: 'IMDb';
  };
  type AddWorkPhase = 'search' | 'resolving' | 'confirm' | 'processing' | 'complete' | 'failed';
  type TurnstileApi = {
    render: (container: HTMLElement, options: {
      sitekey: string;
      action: string;
      theme?: 'light' | 'dark' | 'auto';
      callback: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }) => string;
    reset: (widgetId?: string) => void;
    remove?: (widgetId: string) => void;
  };
  type TurnstileWindow = Window & { turnstile?: TurnstileApi };
  type AddWorkFailureStep = { job: string; step: string; conclusion?: string };
  type AddWorkBackgroundJob = {
    requestId: string;
    operation?: 'add' | 'delete' | 'recommendations';
    batchSize?: number;
    uid?: string;
    imdbId?: string;
    title: string;
    kind: 'movie' | 'series';
    year: number;
    status: 'processing' | 'completed' | 'failed';
    message: string;
    runUrl: string;
    failureReport: AddWorkFailureStep[];
    startedAt: number;
    finishedAt?: number;
  };

  const WORKER_BASE = new URL(workerConfig.baseUrl).origin;
  const ADD_WORK_SITE_KEY = String(workerConfig.turnstileSiteKey || '').trim();
  const DELETE_WORK_MAX_WAIT_MS = 180_000;
  const ADD_WORK_SUCCESS_NOTICE_MS = 5_500;
  const ADD_WORK_SUCCESS_MESSAGE_MS = 4_500;
  const FAVORITES_KEY = 'cinema-archive-favorites-v1';
  const WATCHED_KEY = 'cinema-archive-watched-v1';
  const HIDE_WATCHED_KEY = 'cinema-archive-hide-watched-v1';
  const ONLY_WATCHED_KEY = 'cinema-archive-only-watched-v1';
  const ADD_WORK_SESSION_KEY = 'cinema-archive-add-work-session-v1';
  const ADD_WORK_BACKGROUND_JOBS_KEY = 'cinema-archive-add-work-background-v1';
  function readSavedAddWorkSession(): { token: string; expiresAt: number } | null {
    try {
      const raw = localStorage.getItem(ADD_WORK_SESSION_KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      const token = typeof saved?.token === 'string' ? saved.token : '';
      const expiresAt = Number(saved?.expiresAt);
      if (token.length >= 32 && Number.isFinite(expiresAt) &&
          expiresAt > Math.floor(Date.now() / 1000)) return { token, expiresAt };
      localStorage.removeItem(ADD_WORK_SESSION_KEY);
    } catch {
      try { localStorage.removeItem(ADD_WORK_SESSION_KEY); } catch {}
    }
    return null;
  }
  function readSavedAddWorkJobs(): AddWorkBackgroundJob[] {
    try {
      const raw = localStorage.getItem(ADD_WORK_BACKGROUND_JOBS_KEY);
      if (!raw) return [];
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved)) return [];
      const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
      return saved.filter(item =>
        item && typeof item.requestId === 'string' && /^[a-z0-9-]{20,80}$/i.test(item.requestId) &&
        typeof item.title === 'string' && ['movie', 'series'].includes(item.kind) &&
        Number.isInteger(Number(item.year)) &&
        ['processing', 'completed', 'failed'].includes(item.status) &&
        Number(item.startedAt) >= cutoff &&
        (item.status !== 'completed' ||
          Date.now() - (Number(item.finishedAt) || Number(item.startedAt)) <= ADD_WORK_SUCCESS_NOTICE_MS)
      ).slice(-8).map(item => ({
        requestId: item.requestId,
        operation: item.operation === 'delete' ? 'delete' : item.operation === 'recommendations' ? 'recommendations' : 'add',
        batchSize: Number.isInteger(Number(item.batchSize)) && Number(item.batchSize) >= 20 && Number(item.batchSize) <= 40 ? Number(item.batchSize) : undefined,
        uid: typeof item.uid === 'string' && /^ca-[\p{L}\p{N}-]{8,180}$/u.test(item.uid) ? item.uid : undefined,
        imdbId: typeof item.imdbId === 'string' && /^tt\d{5,12}$/.test(item.imdbId) ? item.imdbId : undefined,
        title: item.title.slice(0, 140),
        kind: item.kind as 'movie' | 'series',
        year: Number(item.year),
        status: item.status as AddWorkBackgroundJob['status'],
        message: typeof item.message === 'string' ? item.message.slice(0, 500) : '',
        runUrl: typeof item.runUrl === 'string' &&
          /^https:\/\/github\.com\/islamadel206\/cinema-archive\/actions\/runs\/\d+$/.test(item.runUrl)
          ? item.runUrl : '',
        failureReport: Array.isArray(item.failureReport) ? (item.failureReport as unknown[]).slice(0, 12)
          .filter((step: unknown): step is Record<string, unknown> => !!step && typeof step === 'object')
          .map((step: Record<string, unknown>) => ({
            job: String(step.job || '').slice(0, 120),
            step: String(step.step || '').slice(0, 160),
            conclusion: String(step.conclusion || '').slice(0, 40)
          })) : [],
        startedAt: Number(item.startedAt),
        finishedAt: Number.isFinite(Number(item.finishedAt)) && Number(item.finishedAt) > 0
          ? Number(item.finishedAt) : undefined
      }));
    } catch {
      return [];
    }
  }
  const savedAddWorkSession = readSavedAddWorkSession();
  const savedAddWorkJobs = readSavedAddWorkJobs();
  const BASE = import.meta.env.BASE_URL;
  const CATALOG_VERSION = import.meta.env.VITE_CATALOG_VERSION || 'dev';
  const PEOPLE_INDEX_VERSION = import.meta.env.VITE_PEOPLE_INDEX_VERSION || CATALOG_VERSION;
  const DEBUG = new URLSearchParams(location.search).has('debug');
  const TEST_EXPORT = DEBUG && new URLSearchParams(location.search).has('testExport');

  let publishedCatalogRefreshPending = false;
  let publishedCatalogRefreshObserver: MutationObserver | null = null;
  let publishedCatalogChannel: BroadcastChannel | null = null;

  function navigateToFreshArchiveShell(): void {
    const url = new URL(window.location.href);
    url.searchParams.set('ca-refresh', Date.now().toString(36) + '-' + crypto.randomUUID());
    window.location.replace(url.href);
  }

  function clearPublishedCatalogRefreshQueue(): void {
    publishedCatalogRefreshPending = false;
    publishedCatalogRefreshObserver?.disconnect();
    publishedCatalogRefreshObserver = null;
    document.removeEventListener('focusout', onPublishedCatalogRefreshFocusOut);
    document.removeEventListener('visibilitychange', tryPublishedCatalogRefresh);
  }

  function tryPublishedCatalogRefresh(): void {
    if (!publishedCatalogRefreshPending || document.visibilityState !== 'visible') return;
    if (activeAddWorkToastId && addWorkBackgroundJobs.some(job =>
      job.requestId === activeAddWorkToastId && job.status === 'completed'
    )) return;
    const active = document.activeElement;
    const editing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ||
      active instanceof HTMLSelectElement || (active instanceof HTMLElement && active.isContentEditable);
    if (editing || document.querySelector('dialog[open]')) return;
    clearPublishedCatalogRefreshQueue();
    navigateToFreshArchiveShell();
  }

  function onPublishedCatalogRefreshFocusOut(): void {
    window.setTimeout(tryPublishedCatalogRefresh, 0);
  }

  function queuePublishedCatalogRefresh(broadcast = true): void {
    if (broadcast) {
      try { publishedCatalogChannel?.postMessage({ type: 'CINEMA_ARCHIVE_CATALOG_PUBLISHED' }); } catch {}
    }
    if (publishedCatalogRefreshPending) return;
    publishedCatalogRefreshPending = true;
    document.addEventListener('focusout', onPublishedCatalogRefreshFocusOut);
    document.addEventListener('visibilitychange', tryPublishedCatalogRefresh);
    publishedCatalogRefreshObserver = new MutationObserver(() => tryPublishedCatalogRefresh());
    if (document.documentElement) {
      publishedCatalogRefreshObserver.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['open']
      });
    }
    window.setTimeout(tryPublishedCatalogRefresh, 0);
  }


  const GENRES = [
    'أكشن','مغامرة','دراما','كوميديا','كوميديا سوداء','جريمة','إثارة','رعب','رعب نفسي',
    'غموض','خيال علمي','فانتازيا','رسوم متحركة','أنمي','مسلسلات قصيرة','وثائقي','تاريخي',
    'سيرة ذاتية','رومانسية','موسيقى','حرب','عائلي','رياضة','غربي','أخبار','حواري','طبي',
    'طبيعة','علمي','قانوني','واقعي','خيال','تجسس','سخرية','سياسي','إثارة نفسية',
    'إثارة سياسية','مراهقون','بقاء','نفسي'
  ];
  const ARCHIVE_GRID_MODES: CatalogMode[] = [
    'series', 'movie', 'netflix-series', 'netflix-movie',
    'popularity-series', 'popularity-movie', 'other-movies'
  ];

  // Resolve the requested route before the first Svelte render. This prevents a
  // reload on Movies / Other Movies / Game Night from briefly mounting Series
  // and then replacing the page after onMount.
  const initialRoute = (() => {
    const params = new URLSearchParams(location.hash.slice(1));
    let mode: CatalogMode = 'series';
    const legacyMode = params.get('t');
    const modernMode = params.get('mode');
    if (legacyMode === 'popularity') {
      mode = params.get('pm') === 'series' ? 'popularity-series' : 'popularity-movie';
    } else if (legacyMode && ['movie', 'other-movies', 'netflix-series', 'netflix-movie'].includes(legacyMode)) {
      mode = legacyMode as CatalogMode;
    } else if (modernMode && ARCHIVE_GRID_MODES.includes(modernMode as CatalogMode)) {
      mode = modernMode as CatalogMode;
    }
    const rawYear = params.get('y') || params.get('year') || 'all';
    const year: YearSelection = rawYear === 'all' ? 'all' :
      Number.isInteger(Number(rawYear)) && Number(rawYear) >= 1900 && Number(rawYear) <= 2200
        ? Number(rawYear) : 'all';
    const rawSort = params.get('s') || params.get('sort');
    const sortMode: SortMode = rawSort === 'rating' || rawSort === 'date' ? rawSort : 'votes';
    const rawView = params.get('v') || params.get('view');
    const viewMode: ViewMode = rawView === 'shelves' ? 'shelves' : 'grid';
    const sortDirection: 'asc' | 'desc' = (params.get('d') || params.get('dir')) === 'asc' ? 'asc' : 'desc';
    const selectedGenres = (params.get('g') || params.get('genres') || '')
      .split(',').filter(genre => GENRES.includes(genre));
    const rating = Number(params.get('r') || params.get('rating')) || 0;
    const popularity = params.get('pc') || params.get('popularityCategory') || 'all';
    const popularityCategory: PopularityCategory =
      popularity === 'talked' || popularity === 'rec' || popularity === 'cult' ? popularity : 'all';
    return {
      mode, year, sortMode, viewMode, sortDirection,
      genres: [...new Set(selectedGenres)],
      ratingFloor: [6, 7, 8, 9].includes(rating) ? rating : 0,
      query: params.get('q') || '',
      netflixOnly: params.get('n') === '1' || params.get('netflixOnly') === '1',
      popularityCategory,
      showRecommendations: params.get('gn') === '1'
    };
  })();

  const initialBoot = readInitialBootSnapshot();
  const bootRecords = initialBoot?.records || [];
  const bootRecordMap = Object.fromEntries(bootRecords.map(record => [record.uid, record]));
  const initialBootBase = initialBoot?.modes[initialRoute.mode] || initialBoot?.modes.series;
  const initialSelectedYear: YearSelection =
    (initialRoute.mode.startsWith('popularity-') || initialRoute.mode === 'other-movies') &&
    typeof initialRoute.year === 'number' &&
    !(Number(initialBootBase?.yearCounts[String(initialRoute.year)] || 0) > 0)
      ? 'all' : initialRoute.year;
  const initialBootIds = initialBootBase?.ids.filter(uid =>
    initialSelectedYear === 'all' || bootRecordMap[uid]?.year === initialSelectedYear
  ) || [];
  const initialRouteUsesDefaultArchiveFilters = !initialRoute.query.trim() &&
    initialRoute.ratingFloor === 0 && initialRoute.sortMode === 'votes' &&
    initialRoute.sortDirection === 'desc' && initialRoute.viewMode === 'grid' &&
    !initialRoute.netflixOnly && initialRoute.genres.length === 0 &&
    initialRoute.popularityCategory === 'all';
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

  function buildWorkMarkIndex(values: string[], identities: Record<string, string>): Record<string, boolean> {
    const index: Record<string, boolean> = {};
    for (const id of values) index[identities[id] || id] = true;
    return index;
  }

  let records = $state<CatalogRecord[]>(bootRecords);
  let recordMap = $state<Record<string, CatalogRecord>>(bootRecordMap);
  let workTwins = $state<Record<string, string[]>>(bootTwins);
  let workIdentityById = $state<Record<string, string>>(bootIdentityById);
  let filteredIds = $state<string[]>(initialBootIds);
  let yearCounts = $state<Record<string, number>>(initialBootBase?.yearCounts || {});
  let totalBeforeYear = $state(initialBootBase?.totalBeforeYear || 0);
  let totalResults = $state(initialBootIds.length);
  let initialFilterReady = $state(!!initialBoot);
  const initialFavorites = restoreArray(FAVORITES_KEY);
  const initialWatched = restoreArray(WATCHED_KEY);
  let favorites = $state<string[]>(initialFavorites);
  let watched = $state<string[]>(initialWatched);
  // Deep reactive identity maps update only the card whose mark changed.
  let favoriteStatusByIdentity = $state<Record<string, boolean>>(
    buildWorkMarkIndex(initialFavorites, bootIdentityById)
  );
  let watchedStatusByIdentity = $state<Record<string, boolean>>(
    buildWorkMarkIndex(initialWatched, bootIdentityById)
  );
  let mode = $state<CatalogMode>(initialRoute.mode);
  // Keep all seven data indexes ready, but mount only the requested section.
  // First visits mount from the embedded snapshot; returning to a visited
  // section reuses its existing grid and poster DOM without another load.
  let mountedArchiveModes = $state<CatalogMode[]>(initialBoot ? [initialRoute.mode] : []);
  let year = $state<YearSelection>(initialSelectedYear);
  let query = $state(initialRoute.query);
  let genres = $state<string[]>(initialRoute.genres);
  let ratingFloor = $state(initialRoute.ratingFloor);
  let sortMode = $state<SortMode>(initialRoute.sortMode);
  let sortDirection = $state<'asc' | 'desc'>(initialRoute.sortDirection);
  let viewMode = $state<ViewMode>(initialRoute.viewMode);
  let favoritesOnly = $state(false);
  let showRecommendations = $state(initialRoute.showRecommendations);
  // Keep the recommendations component mounted after its first visit so returning
  // to Game Night preserves its filters, cards and hydrated posters.
  let mountedRecommendations = $state(initialRoute.showRecommendations);
  let yearBeforeFavorites: YearSelection = 'all';
  let hideWatched = $state(false);
  let onlyWatched = $state(false);
  let popularityCategory = $state<PopularityCategory>(initialRoute.popularityCategory);
  let netflixOnly = $state(initialRoute.netflixOnly);
  let showAllGenres = $state(false);
  let activeRecord = $state<CatalogRecord | null>(null);
  let workRoutePushed = false;
  let status = $state<'loading' | 'ready' | 'error'>(initialBoot ? 'ready' : 'loading');
  let errorMessage = $state('');
  let workerReady = false;
  let worker: Worker | null = null;
  let peopleIndexReady = false;
  let peopleIndexRequested = false;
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
  let preparingYear = $state<YearSelection | null>(null);
  let yearPreparationError = $state('');
  let prewarmYears = $state<number[]>([]);
  let yearRowWarmupSequence = 0;
  let pendingYearRowWarmupMode: CatalogMode | null = null;

  $effect(() => {
    const selectedMode = mode;
    if (!mountedArchiveModes.includes(selectedMode)) {
      mountedArchiveModes = [...mountedArchiveModes, selectedMode];
    }
  });
  interface YearGridBase {
    ids: string[];
    yearCounts: Record<string, number>;
    totalBeforeYear: number;
  }
  interface YearGridResultCacheEntry extends YearGridBase {
    total: number;
  }
  const YEAR_GRID_RESULT_CACHE_LIMIT = 120;
  // Keep exact year results in memory so returning to a visited year never
  // waits for another worker round-trip (especially in the favorites view).
  const yearGridResultsCache = new Map<string, YearGridResultCacheEntry>();
  let yearGridResultsCacheContext = '';
  let inFlightYearGridResultsCacheKey = '';
  let yearGridBasesByMode = $state<Partial<Record<CatalogMode, YearGridBase>>>(initialBoot?.modes || {});
  // The embedded section indexes are sorted by the default votes-desc view.
  let yearGridBaseFilterSignature = $state(initialBoot && initialRouteUsesDefaultArchiveFilters
    ? JSON.stringify(['', 0, 'votes', 'desc', false, false, [], [], [], false, false, 'all'])
    : '');
  let inFlightFilterContextKey = '';

  let exporting = $state(false);
  let exportProgress = $state<ExportProgress | null>(null);
  let exportMessage = $state('');
  let storageMessage = $state('');
  let clearWatchedArmed = $state(false);
  let clearWatchedTimer = 0;

  let addWorkDialog: HTMLDialogElement | null = null;
  let creditsDialog: HTMLDialogElement | null = null;
  let addWorkBackgroundJobs = $state<AddWorkBackgroundJob[]>(savedAddWorkJobs);
  let activeAddWorkToastId = $state(
    [...savedAddWorkJobs].reverse().find(job => job.status === 'processing')?.requestId || ''
  );
  let expandedAddWorkToastId = $state('');
  let addWorkBackgroundPollTimers: Record<string, number> = {};
  let addWorkToastTimers: Record<string, number> = {};
  let addWorkClock = $state(Date.now());
  const addWorkBackgroundPollInFlight = new Set<string>();
  let activeAddWorkToast = $derived(
    addWorkBackgroundJobs.find(job => job.requestId === activeAddWorkToastId) || null
  );
  let addWorkQuery = $state('');
  let addWorkResults = $state<AddWorkCandidate[]>([]);
  let addWorkKindFilter = $state<'all' | 'movie' | 'series'>('all');
  let addWorkSortBy = $state<'rating' | 'votes'>('rating');
  let addWorkSortDirection = $state<'desc' | 'asc'>('desc');
  let addWorkVisibleResults = $derived.by(() => {
    const filtered = addWorkKindFilter === 'all'
      ? addWorkResults
      : addWorkResults.filter(item => item.kind === addWorkKindFilter);
    return sortAddWorkResults(filtered, normalizeAddWorkText(addWorkQueryParts(addWorkQuery).title));
  });
  let addWorkSearchSource = $state<'title' | 'year'>('title');
  let addWorkYearValue = $state<number | null>(null);
  let addWorkYearPage = $state(0);
  let addWorkYearTotalPages = $state(0);
  let addWorkSelected = $state<AddWorkCandidate | null>(null);
  let addWorkPhase = $state<AddWorkPhase>('search');
  let addWorkSearching = $state(false);
  let addWorkSubmitting = $state(false);
  let addWorkMessage = $state('');
  let addWorkMessageTimer = 0;
  let addWorkTurnstileToken = $state('');
  let addWorkAdminToken = $state('');
  let addWorkSessionToken = $state(savedAddWorkSession?.token || '');
  let addWorkSessionExpiresAt = $state(savedAddWorkSession?.expiresAt || 0);
  let ownerSessionActive = $derived(
    !!addWorkSessionToken && addWorkSessionExpiresAt > Math.floor(addWorkClock / 1000)
  );
  let deleteWorkServiceAvailable = $state(false);
  let addWorkSessionPersisted = $state(!!savedAddWorkSession);
  let addWorkRememberDevice = $state(true);
  let addWorkSearchController: AbortController | null = null;
  let addWorkSearchTimer = 0;
  let addWorkTurnstileWidget: string | null = null;
  let addWorkScriptLoading: Promise<void> | null = null;

  function normalizeAddWorkText(value: unknown): string {
    return String(value ?? '').normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }

  function normalizeAddWorkDigits(value: unknown): string {
    return String(value ?? '').replace(/[٠-٩۰-۹]/g, digit => {
      const code = digit.charCodeAt(0);
      return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
    });
  }

  function addWorkYear(value: unknown): number | null {
    const match = normalizeAddWorkDigits(value).match(/\b((?:19|20)\d{2})\b/);
    return match ? Number(match[1]) : null;
  }

  function addWorkQueryParts(value: string): { yearOnly: number | null; title: string; yearFilter: number | null } {
    const normalized = normalizeAddWorkDigits(value).trim();
    const yearMatch = normalized.match(/^((?:19|20)\d{2})$/);
    if (yearMatch) return { yearOnly: Number(yearMatch[1]), title: '', yearFilter: null };
    const suffix = normalized.match(/^(.+?)\s+((?:19|20)\d{2})$/);
    if (suffix) return { yearOnly: null, title: suffix[1].trim(), yearFilter: Number(suffix[2]) };
    return { yearOnly: null, title: normalized, yearFilter: null };
  }

  function addWorkCandidates(payload: unknown, kind: 'movie' | 'series'): AddWorkCandidate[] {
    const root = payload as Record<string, any> | null;
    const rows = Array.isArray(root?.metas) ? root.metas
      : Array.isArray(root?.titles) ? root.titles
      : Array.isArray(root?.results) ? root.results
      : Array.isArray(root?.data?.titles) ? root.data.titles
      : Array.isArray(root?.data?.results) ? root.data.results
      : [];
    const results: AddWorkCandidate[] = [];
    for (const meta of rows as Record<string, any>[]) {
      const id = String(meta?.id || meta?.titleId || meta?.title_id || '').trim();
      const title = String(
        meta?.name || meta?.primaryTitle || meta?.titleText?.text ||
        meta?.title || meta?.originalTitle || meta?.originalTitleText?.text || ''
      ).trim();
      const rawType = String(
        meta?.type?.id || meta?.titleType?.id || meta?.title_type?.id ||
        meta?.type || meta?.titleType || kind
      ).toLowerCase().replace(/[\s-]+/g, '_');
      const normalizedType = rawType.replace(/_/g, '');
      const itemKind = ['movie', 'feature', 'tvmovie'].includes(normalizedType)
        ? 'movie'
        : ['series', 'tvseries', 'tvminiseries', 'tvspecial'].includes(normalizedType)
          ? 'series' : null;
      const year = addWorkYear(meta?.released) ?? addWorkYear(meta?.releaseInfo) ??
        addWorkYear(meta?.startYear) ?? addWorkYear(meta?.start_year) ?? addWorkYear(meta?.year);
      if (!/^tt\d{5,12}$/.test(id) || !title || !year ||
          year < 1900 || year > 2200 || itemKind !== kind) continue;
      const image = meta?.primaryImage?.url || meta?.poster;
      const poster = typeof image === 'string' ? image : '';
      const genres = Array.isArray(meta?.genres)
        ? meta.genres.map(value => String(value?.text || value || '').trim()).filter(Boolean).slice(0, 4)
        : [];
      const titleAliases = [
        meta?.originalTitle,
        meta?.originalTitleText?.text,
        ...(Array.isArray(meta?.akas) ? meta.akas.map((value: any) => value?.title || value?.name || value) : []),
        ...(Array.isArray(meta?.titleDisplay) ? meta.titleDisplay.map((value: any) => value?.title || value?.name || value) : []),
        ...(Array.isArray(meta?.aliases) ? meta.aliases.map((value: any) => value?.title || value?.name || value) : [])
      ].map(value => String(value || '').trim()).filter(value => value && normalizeAddWorkText(value) !== normalizeAddWorkText(title));
      results.push({
        id, title, year, kind, poster, genres,
        titleAliases: [...new Set(titleAliases)].slice(0, 20),
        rating: null, votes: null
      });
    }
    return results;
  }

  async function fetchAddWorkProxy(target: string, signal: AbortSignal): Promise<unknown> {
    const proxy = new URL(WORKER_BASE);
    proxy.searchParams.set('url', target);
    const response = await fetch(proxy, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
      cache: 'no-store'
    });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' من مصدر البحث.');
    return response.json();
  }

  async function searchAddWorkKind(
    kind: 'movie' | 'series',
    searchText: string,
    signal: AbortSignal
  ): Promise<AddWorkCandidate[]> {
    const target = 'https://v3-cinemeta.strem.io/catalog/' + kind +
      '/top/search=' + encodeURIComponent(searchText) + '.json';
    let cinemetaResults: AddWorkCandidate[] = [];
    let cinemetaError: unknown = null;
    try {
      cinemetaResults = addWorkCandidates(await fetchAddWorkProxy(target, signal), kind);
    } catch (error) {
      if (signal.aborted) throw error;
      cinemetaError = error;
    }
    const normalizedQuery = normalizeAddWorkText(searchText);
    const hasExactCinemetaName = cinemetaResults.some(item =>
      [item.title, ...(item.titleAliases || [])]
        .some(value => normalizeAddWorkText(value) === normalizedQuery)
    );
    // Cinemeta often indexes only one display name. When the query does not
    // exactly match it, fall back to IMDb's title search so regional/original
    // names can still resolve to the same stable IMDb ID.
    if (!hasExactCinemetaName) {
      const imdbTarget = new URL('https://api.imdbapi.dev/search/titles');
      imdbTarget.searchParams.set('query', searchText);
      imdbTarget.searchParams.set('limit', '12');
      try {
        const imdbResults = addWorkCandidates(await fetchAddWorkProxy(imdbTarget.toString(), signal), kind);
        const merged = new Map<string, AddWorkCandidate>();
        for (const item of [...cinemetaResults, ...imdbResults]) {
          const key = kind + '|' + item.id;
          const existing = merged.get(key);
          merged.set(key, existing ? {
            ...existing,
            titleAliases: [...new Set([...(existing.titleAliases || []), item.title, ...(item.titleAliases || [])])]
              .filter(value => normalizeAddWorkText(value) !== normalizeAddWorkText(existing.title))
              .slice(0, 20)
          } : item);
        }
        return [...merged.values()];
      } catch (error) {
        if (signal.aborted) throw error;
        if (cinemetaResults.length) return cinemetaResults;
        throw error;
      }
    }
    if (!cinemetaResults.length && cinemetaError) throw cinemetaError;
    return cinemetaResults;
  }

  async function addWorkRatings(candidates: AddWorkCandidate[], signal: AbortSignal): Promise<AddWorkCandidate[]> {
    if (!candidates.length) return candidates;
    const target = new URL('https://api.agregarr.org/api/ratings');
    for (const item of candidates) target.searchParams.append('id', item.id);
    try {
      const payload = await fetchAddWorkProxy(target.toString(), signal);
      const rows = Array.isArray(payload) ? payload :
        Array.isArray((payload as { ratings?: unknown[] })?.ratings)
          ? (payload as { ratings: Record<string, unknown>[] }).ratings : [];
      const ratings = new Map<string, { rating: number; votes: number }>();
      for (const row of rows as Record<string, unknown>[]) {
        const id = String(row?.imdbId || row?.id || '');
        const rating = Number(row?.rating);
        const votes = Number(row?.votes);
        if (/^tt\d{5,12}$/.test(id) && rating > 0 && rating <= 10 &&
            Number.isSafeInteger(votes) && votes > 0) {
          ratings.set(id, { rating, votes });
        }
      }
      return candidates.map(item => {
        const value = ratings.get(item.id);
        return {
          ...item,
          rating: value?.rating ?? null,
          votes: value?.votes ?? null,
          ratingSource: 'IMDb' as const
        };
      });
    } catch (error) {
      if (signal.aborted) throw error;
      // Never fall back to Cinemeta's sparse or stale values and present them as
      // verified IMDb statistics. Missing provider data stays explicitly empty.
      return candidates.map(item => ({ ...item, rating: null, votes: null, ratingSource: 'IMDb' as const }));
    }
  }

  function sortAddWorkResults(items: AddWorkCandidate[], normalizedQuery: string): AddWorkCandidate[] {
    return [...items].sort((a, b) => {
      const primaryA = addWorkSortBy === 'rating' ? a.rating : a.votes;
      const primaryB = addWorkSortBy === 'rating' ? b.rating : b.votes;
      if (primaryA == null && primaryB != null) return 1;
      if (primaryA != null && primaryB == null) return -1;
      if (primaryA != null && primaryB != null && primaryA !== primaryB) {
        const difference = primaryA - primaryB;
        return addWorkSortDirection === 'desc' ? -difference : difference;
      }

      const secondaryA = addWorkSortBy === 'rating' ? a.votes : a.rating;
      const secondaryB = addWorkSortBy === 'rating' ? b.votes : b.rating;
      if (secondaryA == null && secondaryB != null) return 1;
      if (secondaryA != null && secondaryB == null) return -1;
      if (secondaryA != null && secondaryB != null && secondaryA !== secondaryB) {
        return secondaryB - secondaryA;
      }

      const aExact = normalizedQuery && [a.title, ...(a.titleAliases || [])]
        .some(value => normalizeAddWorkText(value) === normalizedQuery) ? 0 : 1;
      const bExact = normalizedQuery && [b.title, ...(b.titleAliases || [])]
        .some(value => normalizeAddWorkText(value) === normalizedQuery) ? 0 : 1;
      return aExact - bExact || b.year - a.year || a.title.localeCompare(b.title);
    });
  }

  async function searchAddWorkByYear(
    selectedYear: number,
    page: number,
    signal: AbortSignal
  ): Promise<{ results: AddWorkCandidate[]; totalPages: number }> {
    const endpoint = new URL('/tmdb/year', WORKER_BASE);
    endpoint.searchParams.set('year', String(selectedYear));
    endpoint.searchParams.set('page', String(page));
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
      cache: 'no-store'
    });
    const payload = await response.json().catch(() => ({})) as {
      error?: string;
      total_pages?: number;
      results?: Array<{
        tmdb_id?: number;
        imdb_id?: string;
        kind?: 'movie' | 'series';
        title?: string;
        year?: number;
        poster_path?: string;
        rating?: number;
        votes?: number;
      }>;
    };
    if (!response.ok) {
      const messages: Record<string, string> = {
        tmdb_not_configured: 'لم يتم ربط مفتاح TMDB على الخادم بعد.',
        tmdb_auth_failed: 'مفتاح TMDB غير صحيح أو لم يتم تفعيله في Cloudflare.',
        tmdb_rate_limited: 'وصلنا إلى حد طلبات TMDB مؤقتًا. جرّب بعد قليل.',
        imdb_ratings_unavailable: 'تعذر تحميل تقييمات IMDb الموثقة حاليًا. جرّب مرة أخرى بعد قليل.',
        invalid_tmdb_year_query: 'السنة أو رقم الصفحة غير صالح.'
      };
      throw new Error(messages[String(payload?.error || '')] ||
        'تعذر الاتصال بمصدر TMDB حاليًا. راجع إعدادات المفتاح وحاول مرة أخرى.');
    }
    const results = (Array.isArray(payload.results) ? payload.results : []).flatMap(item => {
      const tmdbId = Number(item?.tmdb_id);
      const imdbId = String(item?.imdb_id || '').trim();
      const kind = item?.kind;
      const title = String(item?.title || '').trim();
      const itemYear = Number(item?.year);
      const rating = Number(item?.rating);
      const votes = Number(item?.votes);
      if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || !/^tt\d{5,12}$/.test(imdbId) ||
          !['movie', 'series'].includes(String(kind)) || !title ||
          itemYear !== selectedYear || !Number.isFinite(rating) || rating <= 0 || rating > 10 ||
          !Number.isSafeInteger(votes) || votes < 1000) return [];
      const posterPath = String(item?.poster_path || '');
      const poster = posterPath.startsWith('/') && !posterPath.includes('..')
        ? 'https://image.tmdb.org/t/p/w500' + posterPath
        : '';
      return [{
        id: imdbId,
        imdbId,
        tmdbId,
        title,
        year: itemYear,
        kind: kind as 'movie' | 'series',
        poster,
        genres: [],
        rating,
        votes,
        ratingSource: 'IMDb' as const
      }];
    });
    return {
      results: sortAddWorkResults(results, ''),
      totalPages: Math.max(1, Math.min(500, Number(payload.total_pages) || 1))
    };
  }

  function handleAddWorkQueryInput(value: string): void {
    addWorkQuery = value;
    if (addWorkSearchTimer) window.clearTimeout(addWorkSearchTimer);
    addWorkSearchTimer = 0;

    // Cancel an in-flight request immediately so stale responses cannot
    // replace results for the text currently in the search field.
    addWorkSearchController?.abort();
    addWorkSearchController = null;
    addWorkSearching = false;
    addWorkResults = [];
    addWorkMessage = '';
    addWorkSelected = null;
    addWorkYearPage = 0;
    addWorkYearTotalPages = 0;
    addWorkYearValue = null;

    const trimmed = value.trim();
    const normalized = normalizeAddWorkDigits(trimmed);
    if (normalized.length < 2 || /^\d{1,3}$/.test(normalized)) return;
    const queryParts = addWorkQueryParts(trimmed);
    if (!queryParts.yearOnly && queryParts.title.length < 2) return;

    addWorkSearchTimer = window.setTimeout(() => {
      addWorkSearchTimer = 0;
      void searchAddWork();
    }, 260);
  }

  async function searchAddWork(): Promise<void> {
    const value = addWorkQuery.trim();
    if (value.length < 2) return;
    if (addWorkSearchTimer) window.clearTimeout(addWorkSearchTimer);
    addWorkSearchTimer = 0;
    const queryParts = addWorkQueryParts(value);
    if (!queryParts.yearOnly && queryParts.title.length < 2) {
      addWorkMessage = 'اكتب اسم العمل، ويمكنك إضافة سنة الإصدار مثل Interstellar 2014.';
      return;
    }
    addWorkSearchController?.abort();
    const controller = new AbortController();
    addWorkSearchController = controller;
    addWorkSearching = true;
    addWorkMessage = '';
    addWorkResults = [];
    addWorkSelected = null;
    addWorkYearPage = 0;
    addWorkYearTotalPages = 0;
    addWorkYearValue = queryParts.yearOnly;
    addWorkSearchSource = queryParts.yearOnly ? 'year' : 'title';
    try {
      if (queryParts.yearOnly) {
        const discovery = await searchAddWorkByYear(queryParts.yearOnly, 1, controller.signal);
        if (controller.signal.aborted) return;
        addWorkResults = discovery.results;
        addWorkYearPage = 1;
        addWorkYearTotalPages = discovery.totalPages;
        if (!addWorkResults.length) {
          addWorkMessage = 'لم نعثر على أعمال مرتبطة بمعرّف IMDb وتقييم موثّق بما لا يقل عن 1,000 صوت في هذه السنة.';
        }
        return;
      }

      const responses = await Promise.allSettled([
        searchAddWorkKind('movie', queryParts.title, controller.signal),
        searchAddWorkKind('series', queryParts.title, controller.signal)
      ]);
      if (controller.signal.aborted) return;
      const failures = responses.filter(item => item.status === 'rejected');
      let results = responses.flatMap(item => item.status === 'fulfilled' ? item.value : []);
      if (queryParts.yearFilter) results = results.filter(item => item.year === queryParts.yearFilter);
      const unique = new Map<string, AddWorkCandidate>();
      for (const item of results) {
        const key = item.kind + '|' + item.id;
        if (!unique.has(key)) unique.set(key, item);
      }
      const uniqueResults = [...unique.values()].slice(0, 30);
      results = await addWorkRatings(uniqueResults, controller.signal);
      if (controller.signal.aborted) return;
      addWorkResults = sortAddWorkResults(results, normalizeAddWorkText(queryParts.title)).slice(0, 20);
      const missingRatings = addWorkResults.some(item => item.rating == null || item.votes == null);
      if (!addWorkResults.length) {
        addWorkMessage = failures.length === 2
          ? 'تعذر الاتصال بمصادر البحث حاليًا. جرّب مرة أخرى.'
          : queryParts.yearFilter
            ? 'لم نعثر على نتيجة موثوقة بالاسم والسنة المحددين. جرّب الاسم الإنجليزي أو تأكد من سنة الإصدار.'
            : 'لم نعثر على نتيجة موثوقة بالعنوان ده. جرّب الاسم الإنجليزي أو أضف سنة الإصدار.';
      } else if (failures.length) {
        addWorkMessage = 'بعض مصادر البحث غير متاحة؛ النتائج المعروضة من المصدر الذي استجاب فقط.';
      } else if (missingRatings) {
        addWorkMessage = 'بعض النتائج لا تتوفر لها أرقام تقييم وأصوات IMDb موثقة؛ لم نستخدم أرقامًا تقديرية أو من مصدر آخر.';
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        addWorkMessage = error instanceof Error ? error.message :
          'تعذر البحث الآن. تأكد من اتصال البحث وحاول مرة أخرى.';
      }
    } finally {
      if (!controller.signal.aborted) addWorkSearching = false;
    }
  }

  async function loadMoreAddWorkYear(): Promise<void> {
    if (addWorkSearching || addWorkSearchSource !== 'year' ||
        !addWorkYearValue || addWorkYearPage >= addWorkYearTotalPages) return;
    const nextPage = addWorkYearPage + 1;
    addWorkSearchController?.abort();
    const controller = new AbortController();
    addWorkSearchController = controller;
    addWorkSearching = true;
    addWorkMessage = '';
    try {
      const discovery = await searchAddWorkByYear(addWorkYearValue, nextPage, controller.signal);
      if (controller.signal.aborted) return;
      const unique = new Map<string, AddWorkCandidate>();
      for (const item of [...addWorkResults, ...discovery.results]) {
        const key = item.kind + '|' + item.tmdbId;
        if (!unique.has(key)) unique.set(key, item);
      }
      addWorkResults = sortAddWorkResults([...unique.values()], '');
      addWorkYearPage = nextPage;
      addWorkYearTotalPages = discovery.totalPages;
    } catch (error) {
      if (!controller.signal.aborted) {
        addWorkMessage = error instanceof Error ? error.message : 'تعذر تحميل الصفحة التالية من IMDb.';
      }
    } finally {
      if (!controller.signal.aborted) addWorkSearching = false;
    }
  }

  function formatAddWorkVotes(value: number | null): string {
    if (!value || !Number.isFinite(value)) return 'لا توجد أصوات موثقة';
    return new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: 1
    }).format(value) + ' صوت';
  }

  function formatAddWorkRating(value: number | null): string {
    return value && Number.isFinite(value) ? value.toFixed(1) : '—';
  }


  function loadTurnstileApi(): Promise<void> {
    if ((window as TurnstileWindow).turnstile) return Promise.resolve();
    if (addWorkScriptLoading) return addWorkScriptLoading;
    addWorkScriptLoading = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[data-cinema-turnstile]');
      const script = existing || document.createElement('script');
      const finish = () => resolve();
      const fail = () => reject(new Error('تعذر تحميل خدمة التحقق الأمني.'));
      script.addEventListener('load', finish, { once: true });
      script.addEventListener('error', fail, { once: true });
      if (!existing) {
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.dataset.cinemaTurnstile = 'true';
        document.head.appendChild(script);
      } else if ((window as TurnstileWindow).turnstile) {
        resolve();
      }
    }).catch(error => {
      addWorkScriptLoading = null;
      throw error;
    });
    return addWorkScriptLoading;
  }

  async function prepareAddWorkVerification(): Promise<void> {
    // A valid signed owner session has already completed human verification.
    if (!ADD_WORK_SITE_KEY || (addWorkSessionToken && addWorkSessionExpiresAt > Math.floor(Date.now() / 1000))) return;
    try {
      await loadTurnstileApi();
      await tick();
      const api = (window as TurnstileWindow).turnstile;
      const container = document.getElementById('add-work-turnstile');
      if (!api || !container || addWorkTurnstileWidget) return;
      addWorkTurnstileWidget = api.render(container, {
        sitekey: ADD_WORK_SITE_KEY,
        action: 'add_work',
        theme: 'dark',
        callback: token => {
          addWorkTurnstileToken = token;
          addWorkMessage = '';
        },
        'expired-callback': () => {
          addWorkTurnstileToken = '';
          addWorkMessage = 'انتهت صلاحية التحقق الأمني. أكمل التحقق مرة أخرى.';
        },
        'error-callback': () => {
          addWorkTurnstileToken = '';
          addWorkMessage = 'تعذر إكمال التحقق الأمني. أعد المحاولة.';
        }
      });
    } catch (error) {
      addWorkMessage = error instanceof Error ? error.message : 'تعذر تهيئة التحقق الأمني.';
    }
  }

  async function openAddWork(): Promise<void> {
    if (!addWorkDialog) return;
    const selectedYear = typeof year === 'number' ? year : null;
    if (addWorkSessionToken && addWorkSessionExpiresAt <= Math.floor(Date.now() / 1000)) {
      forgetAddWorkSession();
    }
    resetAddWorkForm();
    // When the archive is already filtered to one year, reuse that year as
    // the add-work search query and let the existing year-search flow run.
    if (selectedYear !== null) handleAddWorkQueryInput(String(selectedYear));
    if (!addWorkDialog.open) addWorkDialog.showModal();
    await tick();
    if (!addWorkSessionToken || addWorkSessionExpiresAt <= Math.floor(Date.now() / 1000)) {
      void prepareAddWorkVerification();
    }
    document.getElementById('add-work-query')?.focus();
  }

  function saveAddWorkSession(token: string, expiresAt: number): void {
    if (!token || !Number.isFinite(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return;
    addWorkSessionToken = token;
    addWorkSessionExpiresAt = expiresAt;
    addWorkSessionPersisted = false;
    try {
      if (addWorkRememberDevice) {
        localStorage.setItem(ADD_WORK_SESSION_KEY, JSON.stringify({ token, expiresAt }));
        addWorkSessionPersisted = true;
      } else {
        localStorage.removeItem(ADD_WORK_SESSION_KEY);
      }
    } catch {
      addWorkMessage = 'تعذر حفظ جلسة الجهاز في المتصفح؛ ستظل متاحة حتى إغلاق الصفحة فقط.';
    }
  }

  function removeAddWorkTurnstileWidget(): void {
    const api = (window as TurnstileWindow).turnstile;
    if (addWorkTurnstileWidget && api) {
      try { api.remove?.(addWorkTurnstileWidget); } catch {}
    }
    addWorkTurnstileWidget = null;
    addWorkTurnstileToken = '';
  }

  function forgetAddWorkSession(): void {
    addWorkSessionToken = '';
    addWorkSessionExpiresAt = 0;
    addWorkSessionPersisted = false;
    try { localStorage.removeItem(ADD_WORK_SESSION_KEY); } catch {}
    removeAddWorkTurnstileWidget();
    void tick().then(() => prepareAddWorkVerification());
  }

  function saveAddWorkBackgroundJobs(jobs: AddWorkBackgroundJob[]): void {
    addWorkBackgroundJobs = jobs.slice(-8);
    try {
      localStorage.setItem(ADD_WORK_BACKGROUND_JOBS_KEY, JSON.stringify(addWorkBackgroundJobs));
    } catch {
      // The current-page status still works even when browser storage is unavailable.
    }
  }

  function showTransientAddWorkMessage(message: string, delay = ADD_WORK_SUCCESS_MESSAGE_MS): void {
    if (addWorkMessageTimer) window.clearTimeout(addWorkMessageTimer);
    addWorkMessage = message;
    addWorkMessageTimer = window.setTimeout(() => {
      if (addWorkMessage === message) addWorkMessage = '';
      addWorkMessageTimer = 0;
    }, delay);
  }

  function formatAddWorkElapsed(job: AddWorkBackgroundJob): string {
    const endAt = job.finishedAt || addWorkClock;
    const seconds = Math.max(0, Math.floor((endAt - job.startedAt) / 1000));
    return seconds.toLocaleString('en-US') + 'ث';
  }

  function updateAddWorkBackgroundJob(requestId: string, updates: Partial<AddWorkBackgroundJob>): void {
    if (!addWorkBackgroundJobs.some(job => job.requestId === requestId)) return;
    const normalizedUpdates = updates.status === 'completed' || updates.status === 'failed'
      ? { ...updates, finishedAt: updates.finishedAt || Date.now() }
      : updates;
    saveAddWorkBackgroundJobs(addWorkBackgroundJobs.map(job =>
      job.requestId === requestId ? { ...job, ...normalizedUpdates } : job
    ));
    if (updates.status === 'completed') {
      // Every successful job expires, even when a newer job owns the floating toast.
      scheduleAddWorkToastDismiss(requestId, ADD_WORK_SUCCESS_NOTICE_MS);
    } else if (updates.status === 'failed' && activeAddWorkToastId === requestId) {
      // Keep a failed job's inline report available after its compact toast closes.
      scheduleAddWorkToastDismiss(requestId, 10000);
    }
  }

  function scheduleAddWorkToastDismiss(requestId: string, delay = 4500): void {
    if (addWorkToastTimers[requestId]) window.clearTimeout(addWorkToastTimers[requestId]);
    addWorkToastTimers[requestId] = window.setTimeout(() => {
      delete addWorkToastTimers[requestId];
      const job = addWorkBackgroundJobs.find(item => item.requestId === requestId);
      if (job?.status === 'completed') {
        // Remove a successful job from both the floating toast and the
        // persistent inline cards. Failed jobs remain available for review.
        dismissAddWorkBackgroundJob(requestId);
        return;
      }
      if (activeAddWorkToastId === requestId) {
        activeAddWorkToastId = '';
        expandedAddWorkToastId = '';
      }
      tryPublishedCatalogRefresh();
    }, delay);
  }

  function toggleAddWorkToast(requestId: string): void {
    const job = addWorkBackgroundJobs.find(item => item.requestId === requestId);
    if (!job) return;
    expandedAddWorkToastId = expandedAddWorkToastId === requestId ? '' : requestId;
    if (job.status === 'completed' || job.status === 'failed') {
      scheduleAddWorkToastDismiss(requestId, job.status === 'completed' ? 6500 : 10000);
    }
  }

  function dismissAddWorkToast(requestId: string): void {
    if (addWorkToastTimers[requestId]) {
      window.clearTimeout(addWorkToastTimers[requestId]);
      delete addWorkToastTimers[requestId];
    }
    if (activeAddWorkToastId === requestId) activeAddWorkToastId = '';
    if (expandedAddWorkToastId === requestId) expandedAddWorkToastId = '';
    tryPublishedCatalogRefresh();
  }

  function dismissAddWorkBackgroundJob(requestId: string): void {
    const job = addWorkBackgroundJobs.find(item => item.requestId === requestId);
    if (!job || job.status === 'processing') return;
    if (addWorkBackgroundPollTimers[requestId]) {
      window.clearTimeout(addWorkBackgroundPollTimers[requestId]);
      delete addWorkBackgroundPollTimers[requestId];
    }
    dismissAddWorkToast(requestId);
    saveAddWorkBackgroundJobs(addWorkBackgroundJobs.filter(item => item.requestId !== requestId));
  }

  function resetAddWorkForm(): void {
    if (addWorkSearchTimer) window.clearTimeout(addWorkSearchTimer);
    addWorkSearchTimer = 0;
    addWorkSearchController?.abort();
    addWorkSearchController = null;
    removeAddWorkTurnstileWidget();
    addWorkQuery = '';
    addWorkResults = [];
    addWorkKindFilter = 'all';
    addWorkSortBy = 'rating';
    addWorkSortDirection = 'desc';
    addWorkSearchSource = 'title';
    addWorkYearValue = null;
    addWorkYearPage = 0;
    addWorkYearTotalPages = 0;
    addWorkSelected = null;
    addWorkPhase = 'search';
    addWorkSearching = false;
    addWorkSubmitting = false;
    addWorkMessage = '';
    addWorkTurnstileToken = '';
    addWorkAdminToken = '';
  }

  async function chooseAddWork(candidate: AddWorkCandidate): Promise<void> {
    addWorkSelected = candidate;
    addWorkTurnstileToken = '';
    addWorkMessage = '';
    if (!candidate.tmdbId || candidate.imdbId) {
      addWorkSelected = { ...candidate, id: candidate.imdbId || candidate.id };
      addWorkPhase = 'confirm';
      void prepareAddWorkVerification();
      return;
    }

    addWorkPhase = 'resolving';
    addWorkMessage = 'جارٍ مطابقة نتيجة TMDB مع معرّف IMDb المطلوب لخط تجهيز الأرشيف…';
    try {
      const endpoint = new URL('/tmdb/resolve', WORKER_BASE);
      endpoint.searchParams.set('kind', candidate.kind);
      endpoint.searchParams.set('id', String(candidate.tmdbId));
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(12_000)
      });
      const payload = await response.json().catch(() => ({})) as { imdb_id?: string; error?: string };
      const imdbId = String(payload?.imdb_id || '');
      if (!response.ok || !/^tt\d{5,12}$/.test(imdbId)) {
        const messages: Record<string, string> = {
          tmdb_not_configured: 'مفتاح TMDB غير مضبوط على الخادم.',
          tmdb_auth_failed: 'تعذر المصادقة مع TMDB. راجع المفتاح المحفوظ في Cloudflare.',
          tmdb_imdb_id_missing: 'هذا العمل موجود في TMDB، لكن لا يوجد له معرّف IMDb موثق؛ اختر نتيجة أخرى.',
          tmdb_title_not_found: 'لم يعد العمل موجودًا في TMDB. حدّث البحث وحاول مرة أخرى.'
        };
        throw new Error(messages[String(payload?.error || '')] ||
          'تعذر مطابقة العمل مع IMDb حاليًا. اختر نتيجة أخرى أو أعد المحاولة.');
      }
      addWorkSelected = { ...candidate, id: imdbId, tmdbId: undefined };
      addWorkPhase = 'confirm';
      addWorkMessage = '';
      void prepareAddWorkVerification();
    } catch (error) {
      addWorkSelected = null;
      addWorkPhase = 'search';
      addWorkMessage = error instanceof Error ? error.message :
        'تعذر استخراج معرّف IMDb من TMDB. اختر نتيجة أخرى.';
    }
  }

  async function submitAddWork(): Promise<void> {
    if (!addWorkSelected || (!addWorkSessionToken && !ADD_WORK_SITE_KEY) ||
        (!addWorkSessionToken && !addWorkTurnstileToken) ||
        (!addWorkSessionToken && addWorkAdminToken.trim().length < 32) || addWorkSubmitting) return;

    addWorkSubmitting = true;
    addWorkMessage = '';
    const requestId = 'cinema-add-' + crypto.randomUUID().replace(/-/g, '');
    const selected = { ...addWorkSelected };

    try {
      const response = await fetch(new URL('/add-work', WORKER_BASE), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          title: selected.title,
          kind: selected.kind,
          year: selected.year,
          imdb_id: selected.id,
          request_id: requestId,
          turnstile_token: addWorkSessionToken ? '' : addWorkTurnstileToken,
          ...(addWorkSessionToken
            ? { session_token: addWorkSessionToken }
            : { admin_token: addWorkAdminToken.trim() })
        }),
        signal: AbortSignal.timeout(15000)
      });
      const payload = await response.json().catch(() => ({}));
      if (typeof payload?.session_token === 'string' && Number.isFinite(Number(payload?.session_expires_at))) {
        saveAddWorkSession(payload.session_token, Number(payload.session_expires_at));
      }
      if (String(payload?.error || '') === 'admin_session_invalid') {
        forgetAddWorkSession();
        addWorkPhase = 'confirm';
        addWorkMessage = 'انتهت جلسة هذا الجهاز. أدخل رمز الإدارة وأكمل التحقق مرة واحدة لتجديدها.';
        await tick();
        void prepareAddWorkVerification();
        return;
      }
      if (!response.ok || payload?.accepted !== true) {
        if (String(payload?.error || '') === 'github_dispatch_failed') {
          const upstreamStatus = Number(payload?.status) || response.status;
          let upstreamDetail = String(payload?.detail || '').trim();
          try {
            const parsedDetail = JSON.parse(upstreamDetail);
            if (typeof parsedDetail?.message === 'string') upstreamDetail = parsedDetail.message;
          } catch {
            // Keep plain-text upstream diagnostics when GitHub does not return JSON.
          }
          upstreamDetail = upstreamDetail
            .replace(/(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[secret hidden]')
            .replace(/Bearer\s+[^\s,"]+/gi, 'Bearer [secret hidden]')
            .slice(0, 280);
          throw new Error(
            'GitHub رفض تشغيل عملية الإضافة (HTTP ' + upstreamStatus + ')' +
            (upstreamDetail ? ': ' + upstreamDetail : '. راجع صلاحيات GITHUB_TOKEN وإعداد Workflow.')
          );
        }
        const messages: Record<string, string> = {
          add_work_not_configured: 'ميزة الإضافة غير مفعّلة على الخادم؛ راجع إعدادات العامل ومفاتيح الخدمة.',
          admin_access_not_configured: 'لم تُضبط صلاحية مدير الأرشيف على الخادم.',
          admin_verification_failed: 'رمز الإدارة غير صحيح. راجعه وحاول مرة أخرى.',
          admin_session_invalid: 'انتهت جلسة هذا الجهاز. أعد تفعيلها.',
          human_verification_not_configured: 'إعداد الحماية الأمنية غير مكتمل على الخادم.',
          human_verification_failed: 'فشل التحقق الأمني. أعد التحقق مرة واحدة ثم حاول.',
          github_dispatch_failed: 'تعذر إرسال الطلب إلى خط تجهيز المستودع.',
          github_unavailable: 'خدمة GitHub غير متاحة مؤقتًا.',
          human_verification_unavailable: 'خدمة التحقق الأمني غير متاحة مؤقتًا.'
        };
        throw new Error(messages[String(payload?.error || '')] ||
          String(payload?.error || 'تعذر إرسال طلب الإضافة.'));
      }

      removeAddWorkTurnstileWidget();
      addWorkAdminToken = '';
      addWorkSubmitting = false;
      addWorkPhase = 'search';
      showTransientAddWorkMessage('تم إرسال الطلب بنجاح. بدأ التجهيز في الخلفية، ويمكنك مواصلة البحث وإضافة أعمال أخرى.');
      const backgroundJob: AddWorkBackgroundJob = {
        requestId,
        title: selected.title,
        kind: selected.kind,
        year: selected.year,
        status: 'processing',
        message: 'تم قبول الطلب؛ يجري تجهيز البيانات والصور والطاقم والقصة ثم فحوصات الأمان والنشر.',
        runUrl: '',
        failureReport: [],
        startedAt: Date.now()
      };
      saveAddWorkBackgroundJobs([...addWorkBackgroundJobs, backgroundJob]);
      activeAddWorkToastId = requestId;
      expandedAddWorkToastId = '';
      void pollAddWorkStatus(requestId);
    } catch (error) {
      addWorkPhase = 'confirm';
      addWorkAdminToken = '';
      if (!addWorkSessionToken) {
        addWorkTurnstileToken = '';
        const api = (window as TurnstileWindow).turnstile;
        if (addWorkTurnstileWidget && api) {
          try { api.reset(addWorkTurnstileWidget); } catch {}
        }
      }
      addWorkMessage = error instanceof Error ? error.message : 'تعذر إرسال طلب الإضافة.';
    } finally {
      addWorkSubmitting = false;
    }
  }

  async function activateAddWorkOwnerSessionOnly(): Promise<void> {
    if (addWorkSessionToken && addWorkSessionExpiresAt > Math.floor(Date.now() / 1000)) return;
    if (!ADD_WORK_SITE_KEY || !addWorkTurnstileToken || addWorkAdminToken.trim().length < 32 || addWorkSubmitting) {
      addWorkMessage = 'أدخل رمز المالك وأكمل التحقق الأمني أولًا.';
      return;
    }
    addWorkSubmitting = true;
    addWorkMessage = '';
    try {
      const response = await fetch(new URL('/add-work', WORKER_BASE), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          title: 'Clue',
          kind: 'movie',
          year: 1985,
          imdb_id: 'tt0088930',
          request_id: 'cinema-owner-activation-' + crypto.randomUUID().replace(/-/g, ''),
          admin_token: addWorkAdminToken.trim(),
          turnstile_token: addWorkTurnstileToken
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000)
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.accepted !== true ||
          typeof payload?.session_token !== 'string' ||
          !Number.isFinite(Number(payload?.session_expires_at))) {
        const messages: Record<string, string> = {
          admin_access_not_configured: 'صلاحية المالك غير مهيأة على الخادم.',
          admin_verification_failed: 'رمز الإدارة غير صحيح. راجعه وحاول مرة أخرى.',
          human_verification_not_configured: 'التحقق الأمني غير مضبوط على الخادم.',
          human_verification_failed: 'فشل التحقق الأمني. أعد المحاولة.',
          human_verification_unavailable: 'خدمة التحقق الأمني غير متاحة مؤقتًا.'
        };
        throw new Error(messages[String(payload?.error || '')] || String(payload?.error || 'تعذر تفعيل جلسة المالك.'));
      }
      saveAddWorkSession(payload.session_token, Number(payload.session_expires_at));
      removeAddWorkTurnstileWidget();
      addWorkAdminToken = '';
      addWorkTurnstileToken = '';
      addWorkMessage = 'تم تفعيل الجهاز. استخدمنا سجل Clue الموجود مسبقًا للتأكد من الصلاحية، ولم نضف نسخة جديدة.';
    } catch (error) {
      addWorkMessage = error instanceof Error ? error.message : 'تعذر تفعيل جلسة المالك.';
      const api = (window as TurnstileWindow).turnstile;
      if (addWorkTurnstileWidget && api) {
        try { api.reset(addWorkTurnstileWidget); } catch {}
      }
      addWorkTurnstileToken = '';
    } finally {
      addWorkSubmitting = false;
    }
  }

  async function isAddWorkVisibleOnPublishedSite(job: AddWorkBackgroundJob): Promise<boolean> {
    const catalogUrl = new URL(`${BASE}data/catalog.json`, window.location.origin);
    catalogUrl.searchParams.set('ca_status', job.requestId + '-' + Date.now().toString(36));
    const response = await fetch(catalogUrl, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache, no-store, max-age=0' },
      cache: 'no-store',
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return false;
    const catalog = await response.json();
    if (catalog?.schemaVersion !== 1 || !Array.isArray(catalog.records)) return false;
    return catalog.records.some((record: { title?: unknown; year?: unknown; kind?: unknown; poster?: { u?: unknown }; poster_url?: unknown }) => {
      if (normalizeAddWorkText(record?.title) !== normalizeAddWorkText(job.title) ||
          Number(record?.year) !== job.year || String(record?.kind || '').toLowerCase() !== job.kind) return false;
      try {
        const poster = new URL(String(record?.poster?.u || record?.poster_url || ''));
        return poster.protocol === 'https:';
      } catch {
        return false;
      }
    });
  }

  async function pollAddWorkStatus(requestId: string): Promise<void> {
    const current = addWorkBackgroundJobs.find(job => job.requestId === requestId);
    if (!current || current.status !== 'processing' || addWorkBackgroundPollInFlight.has(requestId)) return;
    addWorkBackgroundPollInFlight.add(requestId);
    let confirmFromLiveCatalog = false;

    try {
      const url = new URL('/add-work/status', WORKER_BASE);
      url.searchParams.set('id', requestId);
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result = await response.json();
      const proposedRunUrl = typeof result?.run_url === 'string' ? result.run_url : '';
      const runUrl = /^https:\/\/github\.com\/islamadel206\/cinema-archive\/actions\/runs\/\d+$/.test(proposedRunUrl)
        ? proposedRunUrl : current.runUrl;

      if (result?.status === 'completed') {
        const failureReport: AddWorkFailureStep[] = Array.isArray(result?.failure_report)
          ? result.failure_report.slice(0, 12).map((step: { job?: unknown; step?: unknown; conclusion?: unknown }) => ({
              job: String(step.job || 'مهمة التجهيز'),
              step: String(step.step || 'خطوة غير محددة'),
              conclusion: typeof step.conclusion === 'string' ? step.conclusion : undefined
            }))
          : [];
        const succeeded = result?.conclusion === 'success';
        const failedStepNames = failureReport.map(step => step.step).filter(Boolean);
        updateAddWorkBackgroundJob(requestId, {
          status: succeeded ? 'completed' : 'failed',
          runUrl,
          failureReport,
          message: succeeded
            ? current.operation === 'recommendations'
              ? 'اكتملت الدفعة ونُشرت الترشيحات الجديدة في الموقع.'
              : (result?.already_present === true
                  ? 'العمل موجود بالفعل في المكتبة؛ لم نضف نسخة مكررة، ولا يلزم إعادة التجهيز.'
                  : 'اكتمل النشر وتم التأكد من ظهور العمل والبوستر على الموقع.')
            : (current.operation === 'recommendations'
                ? 'لم تكتمل دفعة الترشيحات. '
                : 'لم تكتمل الإضافة؛ لم يتم اعتبار العمل منشورًا. ') +
              (failedStepNames.length ? 'الخطوة التي فشلت: ' + failedStepNames.join('، ') : 'افتح تقرير التنفيذ لمعرفة السبب.')
        });
        if (succeeded && (current.operation === 'recommendations' || result?.already_present !== true)) {
          queuePublishedCatalogRefresh();
        }
      } else {
        confirmFromLiveCatalog = current.operation !== 'recommendations';
        updateAddWorkBackgroundJob(requestId, {
          runUrl,
          message: current.operation === 'recommendations'
            ? (result?.active_step
                ? 'الدفعة تعمل الآن: ' + String(result.active_step).slice(0, 140)
                : result?.found === false
                  ? 'تم قبول الدفعة؛ يجري إدراجها في قائمة التجهيز.'
                  : 'يجري تجهيز الأفلام الجديدة وفحصها ونشرها في الخلفية.')
            : result?.found === false
              ? 'تم قبول الطلب؛ يجري إدراجه في قائمة التجهيز.'
              : 'العمل قيد التجهيز والفحص والنشر في الخلفية.'
        });
      }
    } catch (error) {
      confirmFromLiveCatalog = current.operation !== 'recommendations';
      updateAddWorkBackgroundJob(requestId, {
        message: current.operation === 'recommendations'
          ? 'تعذر تحديث حالة GitHub مؤقتًا؛ سيستمر فحص حالة دفعة الترشيحات.'
          : 'تعذر تحديث حالة GitHub مؤقتًا؛ نتحقق من ظهور العمل على الموقع مباشرة.'
      });
    } finally {
      addWorkBackgroundPollInFlight.delete(requestId);
    }

    // GitHub status polling can lag behind a completed Pages publish. The live
    // catalog is the authoritative fallback: only mark success when the exact
    // title/year/type and a secure poster are actually served by the site.
    if (confirmFromLiveCatalog && current.operation !== 'recommendations' && Date.now() - current.startedAt >= 8000) {
      try {
        if (await isAddWorkVisibleOnPublishedSite(current)) {
          updateAddWorkBackgroundJob(requestId, {
            status: 'completed',
            message: 'ظهر العمل بالفعل في الكتالوج المنشور وتم التأكد من وجود البوستر.'
          });
          queuePublishedCatalogRefresh();
        }
      } catch {
        // Keep polling GitHub; a temporary Pages/cache/network issue is not success.
      }
    }

    const latest = addWorkBackgroundJobs.find(job => job.requestId === requestId);
    if (latest?.status === 'processing') {
      if (addWorkBackgroundPollTimers[requestId]) window.clearTimeout(addWorkBackgroundPollTimers[requestId]);
      addWorkBackgroundPollTimers[requestId] = window.setTimeout(() => {
        delete addWorkBackgroundPollTimers[requestId];
        void pollAddWorkStatus(requestId);
      }, 3500);
    }
  }
  async function refreshDeleteWorkAvailability(): Promise<void> {
    try {
      const response = await fetch(new URL('/delete-work/health', WORKER_BASE), {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(8000)
      });
      const payload = await response.json().catch(() => ({}));
      deleteWorkServiceAvailable = response.ok && payload?.delete_work_available === true;
    } catch {
      deleteWorkServiceAvailable = false;
    }
  }

  async function requestDeleteWork(record: CatalogRecord): Promise<boolean> {
    if (!addWorkSessionToken || addWorkSessionExpiresAt <= Math.floor(Date.now() / 1000)) {
      throw new Error('يجب تفعيل جلسة المالك على هذا الجهاز قبل حذف الأعمال.');
    }
    const requestId = 'cinema-delete-' + crypto.randomUUID().replace(/-/g, '');
    const response = await fetch(new URL('/delete-work', WORKER_BASE), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ uid: record.uid, request_id: requestId, session_token: addWorkSessionToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000)
    });
    const payload = await response.json().catch(() => ({}));
    if (String(payload?.error || '') === 'admin_session_invalid') {
      forgetAddWorkSession();
      throw new Error('انتهت جلسة المالك. أعد تفعيل الجهاز من نافذة إضافة عمل ثم حاول الحذف مرة أخرى.');
    }
    if (!response.ok || payload?.accepted !== true) {
      const messages: Record<string, string> = {
        delete_work_not_configured: 'خدمة الحذف غير مهيأة على الخادم.',
        admin_access_not_configured: 'صلاحية المالك غير مهيأة على الخادم.',
        github_dispatch_failed: 'تعذر إرسال طلب الحذف إلى GitHub.',
        github_unavailable: 'خدمة GitHub غير متاحة مؤقتًا.',
        admin_session_invalid: 'انتهت جلسة المالك. أعد تفعيل الجهاز.'
      };
      throw new Error(messages[String(payload?.error || '')] || String(payload?.error || 'تعذر إرسال طلب الحذف.'));
    }
    const job: AddWorkBackgroundJob = {
      requestId, operation: 'delete', uid: record.uid,
      imdbId: /^tt\d{5,12}$/.test(String(record.imdb_id || record.poster?.id || ''))
        ? String(record.imdb_id || record.poster?.id || '') : undefined,
      title: record.title, kind: record.kind,
      year: Number(record.year), status: 'processing',
      message: 'تم قبول الحذف؛ يجري التحقق من سجل العمل ثم حذفه وإعادة نشر الموقع.',
      runUrl: '', failureReport: [], startedAt: Date.now()
    };
    saveAddWorkBackgroundJobs([...addWorkBackgroundJobs, job]);
    activeAddWorkToastId = requestId;
    expandedAddWorkToastId = '';
    void pollDeleteWorkStatus(requestId);
    return true;
  }

  async function isDeleteWorkAbsentOnPublishedSite(job: AddWorkBackgroundJob): Promise<boolean | null> {
    const cacheKey = job.requestId + '-' + Date.now().toString(36);
    const infoUrl = new URL(BASE + 'data/build-info.json', window.location.origin);
    infoUrl.searchParams.set('ca_delete_status', cacheKey);
    const fetchJson = async (url: URL): Promise<any | null> => {
      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache, no-store, max-age=0' },
        cache: 'no-store',
        signal: AbortSignal.timeout(7000)
      });
      return response.ok ? response.json() : null;
    };
    const info = await fetchJson(infoUrl);
    const generatedAt = Date.parse(String(info?.generatedAt || ''));
    if (!info || !/^[a-f0-9]{20}$/.test(String(info?.catalogVersion || '')) ||
        !Number.isFinite(generatedAt) || generatedAt < job.startedAt - 15000) return null;

    const catalogUrl = new URL(BASE + 'data/catalog.json', window.location.origin);
    catalogUrl.searchParams.set('ca_delete_status', cacheKey);
    const catalog = await fetchJson(catalogUrl);
    if (catalog?.schemaVersion !== 1 || !Array.isArray(catalog.records) ||
        Number(info?.catalogRecords) !== catalog.records.length) return null;
    const stillPresent = catalog.records.some((record: {
      uid?: unknown; kind?: unknown; title?: unknown; year?: unknown;
      imdb_id?: unknown; poster?: { id?: unknown }
    }) => {
      if (String(record?.kind || '').toLowerCase() !== job.kind) return false;
      if (job.uid && String(record?.uid || '') === job.uid) return true;
      const recordImdbId = String(record?.imdb_id || record?.poster?.id || '');
      if (job.imdbId && recordImdbId === job.imdbId) return true;
      return normalizeAddWorkText(record?.title) === normalizeAddWorkText(job.title) &&
        Number(record?.year) === job.year;
    });
    return !stillPresent;
  }

  async function pollDeleteWorkStatus(requestId: string): Promise<void> {
    const current = addWorkBackgroundJobs.find(job => job.requestId === requestId);
    if (!current || current.status !== 'processing' || addWorkBackgroundPollInFlight.has(requestId)) return;
    addWorkBackgroundPollInFlight.add(requestId);
    let result: Record<string, unknown> | null = null;
    let statusError: unknown = null;
    const liveCheck = Date.now() - current.startedAt >= 2500
      ? isDeleteWorkAbsentOnPublishedSite(current).catch(() => null)
      : Promise.resolve(null);
    const statusCheck = (async () => {
      const url = new URL('/delete-work/status', WORKER_BASE);
      url.searchParams.set('id', requestId);
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6000),
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return await response.json() as Record<string, unknown>;
    })();

    try {
      const first = await Promise.race([
        statusCheck.then(value => ({ type: 'status' as const, value }),
          error => ({ type: 'error' as const, error })),
        liveCheck.then(state => state === true ? ({ type: 'deleted' as const }) :
          state === false ? ({ type: 'still-present' as const }) : null)
      ]);
      if (first?.type === 'deleted') {
        updateAddWorkBackgroundJob(requestId, {
          status: 'completed',
          message: 'تم التأكد من اختفاء العمل من الكتالوج المنشور بعد اكتمال الحذف.'
        });
        queuePublishedCatalogRefresh();
        return;
      }
      if (first?.type === 'status') {
        result = first.value;
      } else {
        try { result = await statusCheck; }
        catch (error) { statusError = error; }
      }

      const candidateUrl = typeof result?.run_url === 'string' ? result.run_url : '';
      const runUrl = /^https:\/\/github\.com\/islamadel206\/cinema-archive\/actions\/runs\/\d+$/.test(candidateUrl)
        ? candidateUrl : current.runUrl;
      const liveState = await liveCheck;
      const liveDeleted = liveState === true;
      const liveStillPresent = liveState === false;

      if (result?.status === 'completed') {
        const failureReport: AddWorkFailureStep[] = Array.isArray(result?.failure_report)
          ? result.failure_report.slice(0, 12).map((step: { job?: unknown; step?: unknown; conclusion?: unknown }) => ({
              job: String(step.job || 'مهمة الحذف'),
              step: String(step.step || 'خطوة غير محددة'),
              conclusion: typeof step.conclusion === 'string' ? step.conclusion : undefined
            }))
          : [];
        const succeeded = liveDeleted || (liveState === null && result?.conclusion === 'success');
        updateAddWorkBackgroundJob(requestId, {
          status: succeeded ? 'completed' : 'failed',
          runUrl, failureReport: succeeded ? [] : failureReport,
          message: succeeded
            ? 'تم حذف العمل من الكتالوج المنشور والتأكد من اختفائه.'
            : liveStillPresent
              ? 'انتهى تشغيل الحذف، لكن العمل ما زال ظاهرًا في أحدث نسخة منشورة. لن نعرض الحذف كنجاح؛ قد يكون نشر لاحق قد أعاده.'
              : 'لم يكتمل الحذف؛ لم نعتبر العمل محذوفًا من الموقع. ' +
                (failureReport.map(step => step.step).filter(Boolean).join('، ') || 'افتح تقرير التنفيذ لمعرفة السبب.')
        });
        if (succeeded) queuePublishedCatalogRefresh();
      } else if (liveDeleted) {
        updateAddWorkBackgroundJob(requestId, {
          status: 'completed',
          runUrl,
          message: 'تم حذف العمل من الكتالوج المنشور والتأكد من اختفائه.'
        });
        queuePublishedCatalogRefresh();
      } else if (Date.now() - current.startedAt >= DELETE_WORK_MAX_WAIT_MS) {
        updateAddWorkBackgroundJob(requestId, {
          status: 'failed',
          runUrl,
          failureReport: statusError
            ? [{ job: 'متابعة حالة الحذف', step: 'انتهت مهلة التحقق دون استجابة مؤكدة من GitHub', conclusion: 'timeout' }]
            : [],
          message: liveStillPresent
            ? 'توقف الحذف بعد 3 دقائق: العمل ما زال موجودًا في الكتالوج المنشور. أوقفنا المتابعة التلقائية حتى لا يظل المؤشر عالقًا. يمكنك إعادة محاولة الحذف.'
            : 'توقف الحذف بعد 3 دقائق دون تأكيد النتيجة من GitHub أو الكتالوج المنشور. أوقفنا المؤشر بدل تركه يعمل بلا نهاية؛ افتح تقرير التنفيذ أو أعد المحاولة.'
        });
      } else {
        updateAddWorkBackgroundJob(requestId, {
          runUrl,
          message: liveStillPresent
            ? 'العمل ما زال ظاهرًا في النسخة المنشورة؛ ننتظر تأكيد انتهاء الحذف والنشر.'
            : statusError
              ? 'تعذر تحديث حالة GitHub مؤقتًا؛ نتحقق من الكتالوج المنشور ونعيد المحاولة تلقائيًا.'
              : 'الحذف قيد التنفيذ؛ يتم فحص الكتالوج المنشور بالتوازي مع متابعة النشر.'
        });
      }
    } finally {
      addWorkBackgroundPollInFlight.delete(requestId);
    }
    const latest = addWorkBackgroundJobs.find(job => job.requestId === requestId);
    if (latest?.status === 'processing') {
      if (addWorkBackgroundPollTimers[requestId]) window.clearTimeout(addWorkBackgroundPollTimers[requestId]);
      addWorkBackgroundPollTimers[requestId] = window.setTimeout(() => {
        delete addWorkBackgroundPollTimers[requestId];
        void pollDeleteWorkStatus(requestId);
      }, 2300);
    }
  }

  function addWorkKindLabel(kind: 'movie' | 'series'): string {
    return kind === 'movie' ? 'فيلم' : 'مسلسل';
  }

  function yearGridContextKey(favoritesOnlyValue = favoritesOnly): string {
    // Favorites only affect a dedicated favorites view. Watched marks only affect
    // archive results when the user explicitly filters watched works. Do not
    // invalidate all seven cached section grids for ordinary mark/unmark clicks.
    const relevantFavorites = favoritesOnlyValue ? [...favorites].sort() : [];
    const relevantWatched = hideWatched || onlyWatched ? [...watched].sort() : [];
    return JSON.stringify([
      query.trim(), ratingFloor, sortMode, sortDirection,
      favoritesOnlyValue, netflixOnly,
      relevantFavorites, relevantWatched, [...genres].sort(),
      hideWatched, onlyWatched, popularityCategory
    ]);
  }

  function sectionRequestKey(): string {
    return JSON.stringify([mode, yearGridContextKey()]);
  }

  function yearGridResultsCacheKey(targetMode: CatalogMode, selectedYear: YearSelection): string {
    return JSON.stringify([targetMode, yearGridContextKey(), selectedYear]);
  }

  function rememberYearGridResultSnapshot(
    key: string,
    snapshot: YearGridResultCacheEntry
  ): void {
    if (!key) return;
    if (!yearGridResultsCache.has(key) && yearGridResultsCache.size >= YEAR_GRID_RESULT_CACHE_LIMIT) {
      const oldestKey = yearGridResultsCache.keys().next().value;
      if (oldestKey) yearGridResultsCache.delete(oldestKey);
    }
    yearGridResultsCache.set(key, {
      ids: [...snapshot.ids],
      yearCounts: { ...snapshot.yearCounts },
      totalBeforeYear: snapshot.totalBeforeYear,
      total: snapshot.total
    });
  }

  function rememberYearGridResults(key: string, response: FilterResponse): void {
    rememberYearGridResultSnapshot(key, {
      ids: response.ids,
      yearCounts: response.yearCounts,
      totalBeforeYear: response.totalBeforeYear,
      total: response.total
    });
  }

  function applyCachedYearGridResults(
    result: YearGridResultCacheEntry,
    selectedYear: YearSelection
  ): void {
    requestSequence++;
    inFlightFilterContextKey = '';
    inFlightYearGridResultsCacheKey = '';
    pendingScrollSequence = 0;
    year = selectedYear;
    filteredIds = [...result.ids];
    yearCounts = result.yearCounts;
    totalBeforeYear = result.totalBeforeYear;
    totalResults = result.total;
    initialFilterReady = true;
    filterBusy = false;
    syncRoute();
  }

  function idsForYear(base: YearGridBase, selectedYear: YearSelection): string[] {
    return selectedYear === 'all'
      ? [...base.ids]
      : base.ids.filter(id => recordMap[id]?.year === selectedYear);
  }

  function applyYearGridBase(base: YearGridBase, selectedYear: YearSelection): void {
    requestSequence++;
    inFlightFilterContextKey = '';
    inFlightYearGridResultsCacheKey = '';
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
  // Keep filter results cached for all seven sections, but mount card components
  // only when a section is first opened. Visited sections remain ready in memory.
  const allSectionGridsReady = $derived(
    viewMode === 'grid' && !favoritesOnly && !query.trim() &&
    yearGridBaseFilterSignature === yearGridContextKey(false) &&
    Object.keys(yearGridBasesByMode).length > 0
  );
  const sectionGridRecords = $derived.by(() => {
    const result = {} as Record<CatalogMode, CatalogRecord[]>;
    for (const sectionMode of ARCHIVE_GRID_MODES) {
      result[sectionMode] = (yearGridBasesByMode[sectionMode]?.ids || [])
        .map(id => recordMap[id])
        .filter((record): record is CatalogRecord => !!record);
    }
    return result;
  });

  const isSearching = $derived(query.trim().length > 0);
  const isNetflix = $derived(mode.startsWith('netflix-'));
  const isPopularity = $derived(mode.startsWith('popularity-'));
  const modeIsMovie = $derived(mode === 'other-movies' || mode.endsWith('movie'));
  const resultTitle = $derived(
    isSearching ? 'نتائج البحث في كل المكتبة' :
    favoritesOnly ? 'قائمتك المحفوظة' :
    isPopularity ? (modeIsMovie ? 'الأفلام ذات الشعبية العالمية' : 'المسلسلات ذات الشعبية العالمية') :
    isNetflix ? (modeIsMovie ? 'أفلام Netflix' : 'مسلسلات Netflix') :
    mode === 'other-movies' ? 'أفلام أخرى' : mode === 'movie' ? 'أرشيف الأفلام' : 'أرشيف المسلسلات'
  );
  const yearHeading = $derived(!isSearching && !favoritesOnly && year !== 'all'
    ? `${resultTitle} · ${year}`
    : resultTitle);
  // Popularity and Other Movies are cross-year collections, not fixed 2013–2026 archives.
  // Show only years that actually contain matching works; never offer empty years.
  const yearOptions = $derived.by(() => {
    const values = isPopularity || mode === 'other-movies'
      ? Object.entries(yearCounts)
        .map(([key, count]) => ({ year: Number(key), count: Number(count) || 0 }))
        .filter(item => Number.isInteger(item.year) && item.year >= 1900 &&
          item.year <= 2200 && item.count > 0)
      : Array.from({ length: 14 }, (_, index) => {
        const value = 2013 + index;
        return { year: value, count: Number(yearCounts[String(value)] || 0) };
      });
    // Keep archive years selectable beyond the curated rail; popularity years
    // are already generated directly from their non-empty result counts.
    for (const [key, count] of Object.entries(yearCounts)) {
      const value = Number(key);
      if (!Number.isInteger(value) || value < 1900 || value > 2200 ||
          values.some(item => item.year === value)) continue;
      if (isPopularity && !(Number(count) > 0)) continue;
      values.push({ year: value, count: Number(count) || 0 });
    }
    if (!isPopularity && typeof year === 'number' &&
        !values.some(item => item.year === year)) values.push({ year, count: 0 });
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
  const currentSectionIdentities = $derived(new Set(records
    .filter(record => record.catalogSection === mode)
    .map(record => workIdentityById[record.uid] || record.workIdentity || record.uid)));
  const currentSectionWatched = $derived([...currentSectionIdentities]
    .filter(identity => watchedStatusByIdentity[identity] === true).length);
  const favoriteCount = $derived(new Set(favorites.map(id => workIdentityById[id] || id)).size);
  const exportRecords = $derived(records.filter(record =>
    record.catalogSection !== 'other-movies' && !record.catalogSection?.startsWith('popularity-')
  ));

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
    const addWorkClockTimer = window.setInterval(() => {
      if (addWorkBackgroundJobs.some(job => job.status === 'processing')) addWorkClock = Date.now();
    }, 1000);
    const refreshAddWorkStatuses = () => {
      if (document.visibilityState !== 'visible') return;
      addWorkClock = Date.now();
      for (const job of addWorkBackgroundJobs) {
        if (job.status !== 'processing' || addWorkBackgroundPollInFlight.has(job.requestId)) continue;
        if (job.operation === 'delete') void pollDeleteWorkStatus(job.requestId);
        else void pollAddWorkStatus(job.requestId);
      }
    };
    window.addEventListener('focus', refreshAddWorkStatuses);
    document.addEventListener('visibilitychange', refreshAddWorkStatuses);
    favorites = restoreArray(FAVORITES_KEY);
    watched = restoreArray(WATCHED_KEY);
    favoriteStatusByIdentity = buildWorkMarkIndex(favorites, workIdentityById);
    watchedStatusByIdentity = buildWorkMarkIndex(watched, workIdentityById);
    try {
      hideWatched = localStorage.getItem(HIDE_WATCHED_KEY) === '1';
      onlyWatched = localStorage.getItem(ONLY_WATCHED_KEY) === '1';
    } catch {
      hideWatched = false;
      onlyWatched = false;
    }
    if (hideWatched && onlyWatched) onlyWatched = false;
    const navigationUrl = new URL(window.location.href);
    if (navigationUrl.searchParams.has('ca-refresh')) {
      navigationUrl.searchParams.delete('ca-refresh');
      history.replaceState(null, '', navigationUrl.pathname + navigationUrl.search + navigationUrl.hash);
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        publishedCatalogChannel = new BroadcastChannel('cinema-archive-catalog-published-v1');
        publishedCatalogChannel.onmessage = event => {
          if (event.data?.type === 'CINEMA_ARCHIVE_CATALOG_PUBLISHED') {
            queuePublishedCatalogRefresh(false);
          }
        };
      } catch {
        publishedCatalogChannel = null;
      }
    }
    void refreshDeleteWorkAvailability();
    // The active section, year and route filters were resolved before the
    // first render from the embedded snapshot. Do not reset them here: doing so
    // briefly replaced a restored section with the Series base on every reload.
    restoreRoute();
    // The browser may still be waiting for the search worker bundle or its INIT
    // message. Re-apply route and saved watch filters synchronously from the
    // embedded catalog before the first interactive paint.
    if (initialBoot) primeInitialResults(records);
    for (const job of addWorkBackgroundJobs) {
      if (job.status === 'processing') {
        if (job.operation === 'delete') void pollDeleteWorkStatus(job.requestId);
        else void pollAddWorkStatus(job.requestId);
        if (!activeAddWorkToastId) activeAddWorkToastId = job.requestId;
      } else if (job.status === 'completed') {
        const finishedAt = job.finishedAt || job.startedAt;
        const remaining = ADD_WORK_SUCCESS_NOTICE_MS - (Date.now() - finishedAt);
        if (remaining <= 0) {
          dismissAddWorkBackgroundJob(job.requestId);
        } else {
          addWorkToastTimers[job.requestId] = window.setTimeout(() => {
            delete addWorkToastTimers[job.requestId];
            dismissAddWorkBackgroundJob(job.requestId);
          }, remaining);
        }
      }
    }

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
      // A new worker may activate before GitHub Pages deploys the matching build.
      // Pin assets only; wait for the exact Pages-published catalog before reloading the tab.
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
        // Production embeds the complete, version-checked catalog. Reuse it directly
        // for identity maps and the search worker: no second catalog download or
        // section-by-section rehydration is needed after a page reload.
        const loaded = initialBoot?.records ?? await loadCatalog();
        if (disposed) return;
        records = loaded;
        recordMap = Object.fromEntries(loaded.map(record => [record.uid, record]));
        const requestedWorkUid = new URLSearchParams(location.search).get('work');
        if (requestedWorkUid) {
          const requestedRecord = recordMap[requestedWorkUid];
          activeRecord = requestedRecord ? withRecommendationContext(requestedRecord, loaded) : null;
        }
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
        favoriteStatusByIdentity = buildWorkMarkIndex(favorites, identityById);
        watchedStatusByIdentity = buildWorkMarkIndex(watched, identityById);
        if (!initialBoot) primeInitialResults(loaded);
        worker = new Worker(new URL('./lib/search.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (event: MessageEvent) => {
          const message = event.data;
          if (message?.type === 'READY') {
            workerReady = true;
            performance.mark('cinema-search-worker-ready');
            if (DEBUG) console.info('[CINEMA DEBUG] Worker ready', message.count, message.popularityAvailable);
            runFilter();
            return;
          }
          if (message?.type === 'PEOPLE_READY') {
            peopleIndexReady = true;
            if (DEBUG) console.info('[CINEMA DEBUG] Lazy people index ready');
            if (query.trim()) runFilter();
            return;
          }
          if (message?.requestId !== requestSequence) return;
          const response = message as FilterResponse;
          rememberYearGridResults(inFlightYearGridResultsCacheKey, response);
          inFlightYearGridResultsCacheKey = '';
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
            const sameBaseContext = yearGridBaseFilterSignature === yearGridContextKey(false);
            yearGridBasesByMode = {
              ...(sameBaseContext ? yearGridBasesByMode : {}),
              ...nextSectionBases
            };
            yearGridBaseFilterSignature = yearGridContextKey(false);
          } else if (query.trim()) {
            yearGridBasesByMode = {};
            yearGridBaseFilterSignature = '';
          }

          // A year carried over from another section may not exist in the
          // selected popularity collection. Fall back to all instead of showing
          // an empty result page for a year with no matching works.
          const sectionBase = nextSectionBases[mode];
          if (!query.trim() && !favoritesOnly &&
              (mode.startsWith('popularity-') || mode === 'other-movies') &&
              typeof year === 'number' &&
              !(Number(sectionBase?.yearCounts[String(year)] || 0) > 0)) {
            year = 'all';
            pendingScrollSequence = 0;
            syncRoute();
          }

          const activeBase = !query.trim() && yearGridBaseFilterSignature === yearGridContextKey(false) &&
            !favoritesOnly ? yearGridBasesByMode[mode] : null;
          if (pendingYearRowWarmupMode === mode && activeBase) {
            pendingYearRowWarmupMode = null;
            void scheduleYearRowWarmup(mode);
          }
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
          // Cache the exact view now on screen as well. A year can be selected
          // while another request is already in flight; in that case the worker
          // response began with the previous year but this final list is correct.
          rememberYearGridResultSnapshot(yearGridResultsCacheKey(mode, year), {
            ids: filteredIds,
            yearCounts,
            totalBeforeYear,
            total: totalResults
          });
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
              void scheduleYearRowWarmup(mode).then(() => {
                if (!disposed) void warmPosterCatalog(warmRecords);
              });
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
    const onPopState = () => {
      const workUid = new URLSearchParams(location.search).get('work');
      workRoutePushed = false;
      const requestedRecord = workUid ? recordMap[workUid] : null;
      activeRecord = requestedRecord ? withRecommendationContext(requestedRecord, records) : null;
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === FAVORITES_KEY) {
        favorites = expandWorkMarks(restoreArray(FAVORITES_KEY));
        favoriteStatusByIdentity = buildWorkMarkIndex(favorites, workIdentityById);
      }
      if (event.key === null || event.key === WATCHED_KEY) {
        watched = expandWorkMarks(restoreArray(WATCHED_KEY));
        watchedStatusByIdentity = buildWorkMarkIndex(watched, workIdentityById);
      }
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
    window.addEventListener('popstate', onPopState);
    window.addEventListener('storage', onStorage);
    return () => {
      disposed = true;
      window.clearInterval(addWorkClockTimer);
      window.removeEventListener('focus', refreshAddWorkStatuses);
      document.removeEventListener('visibilitychange', refreshAddWorkStatuses);
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onPopState);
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
      Object.values(addWorkBackgroundPollTimers).forEach(timer => window.clearTimeout(timer));
      Object.values(addWorkToastTimers).forEach(timer => window.clearTimeout(timer));
      if (addWorkMessageTimer) window.clearTimeout(addWorkMessageTimer);
      addWorkMessageTimer = 0;
      addWorkBackgroundPollTimers = {};
      addWorkToastTimers = {};
      publishedCatalogChannel?.close();
      publishedCatalogChannel = null;
      clearPublishedCatalogRefreshQueue();
      addWorkSearchController?.abort();
    };
  });

  function restoreRoute() {
    const raw = location.hash.slice(1);
    if (!raw.includes('=')) {
      showRecommendations = false;
      return;
    }
    const params = new URLSearchParams(raw);
    showRecommendations = params.get('gn') === '1';
    if (showRecommendations) mountedRecommendations = true;

    const legacyMode = params.get('t');
    const modernMode = params.get('mode');
    if (legacyMode === 'popularity') {
      const popularityKind = params.get('pm') === 'series' ? 'series' : 'movie';
      mode = `popularity-${popularityKind}`;
    } else if (legacyMode && ['movie','other-movies','netflix-series','netflix-movie'].includes(legacyMode)) {
      mode = legacyMode as CatalogMode;
    } else if (modernMode && ['series','movie','other-movies','netflix-series','netflix-movie','popularity-series','popularity-movie'].includes(modernMode)) {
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
    const parsedYear: YearSelection = requestedYear === 'all'
      ? 'all'
      : Number.isInteger(Number(requestedYear)) && Number(requestedYear) >= 1900 && Number(requestedYear) <= 2200
        ? Number(requestedYear) : 'all';
    const routeBase = initialBoot?.modes[mode];
    year = (mode.startsWith('popularity-') || mode === 'other-movies') &&
      typeof parsedYear === 'number' &&
      !(Number(routeBase?.yearCounts[String(parsedYear)] || 0) > 0)
        ? 'all' : parsedYear;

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
    if (showRecommendations) params.set('gn', '1');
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
    const search = location.search;
    const url = `${location.pathname}${search}${next ? `#${next}` : ''}`;
    if (`${location.pathname}${location.search}${location.hash}` !== url) {
      history.replaceState(history.state, '', url);
    }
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
    // While the search worker is initializing, keep every filter usable by
    // applying the selected section's small in-memory catalog synchronously.
    // Global text search is the only operation that waits for the worker.
    if (query.trim()) return false;

    const favoriteIds = new Set(favorites);
    const watchedIds = new Set(watched);
    const seenIdentities = new Set<string>();
    let list = loaded.filter(record => {
      const identity = workIdentityById[record.uid] || record.workIdentity ||
        `${record.kind}|${record.title.toLowerCase()}|${record.year}`;
      const isWatched = watchedIds.has(record.uid) || watchedStatusByIdentity[identity] === true;
      if (favoritesOnly) {
        if (!favoriteIds.has(record.uid)) return false;
        if (seenIdentities.has(identity)) return false;
        seenIdentities.add(identity);
      } else if (record.catalogSection !== mode) return false;
      if (mode.startsWith('popularity-') && popularityCategory !== 'all' &&
          record.popCategory !== popularityCategory) return false;
      if (netflixOnly && (mode === 'series' || mode === 'movie') && !record.netflixAvailable) return false;
      if (ratingFloor > 0 && Number(record.imdb_rating || 0) < ratingFloor) return false;
      if (genres.length && !genres.every(genre =>
        (record.genreTags || []).includes(genre) ||
        (genre !== 'خيال' && (record.genreTags || []).some(tag => tag.startsWith(genre + ' ')))
      )) return false;
      if (hideWatched && isWatched) return false;
      if (onlyWatched && !isWatched) return false;
      return true;
    });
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
        : (mode.startsWith('popularity-') ? (Number(a.popCommunityScore) || null) : (quickVoteValue(a.imdb_votes) || null));
      const bv = sortMode === 'rating'
        ? (b.imdb_rating == null || !Number.isFinite(Number(b.imdb_rating)) ? null : Number(b.imdb_rating))
        : (mode.startsWith('popularity-') ? (Number(b.popCommunityScore) || null) : (quickVoteValue(b.imdb_votes) || null));
      if (av == null && bv != null) return 1;
      if (bv == null && av != null) return -1;
      if (av != null && bv != null && av !== bv) return direction * (av - bv);
      return tie(a, b);
    });

    const baseIds = list.map(record => record.uid);
    filteredIds = year === 'all' ? baseIds : baseIds.filter(id => recordMap[id]?.year === year);
    const sameBaseContext = yearGridBaseFilterSignature === yearGridContextKey(false);
    yearGridBasesByMode = favoritesOnly ? {} : {
      ...(sameBaseContext ? yearGridBasesByMode : {}),
      [mode]: { ids: baseIds, yearCounts: fastYearCounts, totalBeforeYear: fastTotalBeforeYear }
    };
    yearGridBaseFilterSignature = favoritesOnly ? '' : yearGridContextKey(false);
    yearCounts = fastYearCounts;
    totalBeforeYear = fastTotalBeforeYear;
    totalResults = filteredIds.length;
    initialFilterReady = true;
    return true;
  }

  function runFilter() {
    if (status !== 'ready') return;
    if (!workerReady || !worker) {
      if (initialBoot) {
        primeInitialResults(records);
        filterBusy = false;
        syncRoute();
      }
      return;
    }
    if (query.trim()) ensurePeopleSearchIndex();
    const nextResultCacheContext = yearGridContextKey();
    if (yearGridResultsCacheContext !== nextResultCacheContext) {
      yearGridResultsCache.clear();
      yearGridResultsCacheContext = nextResultCacheContext;
    }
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
    inFlightYearGridResultsCacheKey = yearGridResultsCacheKey(mode, year);
    try {
      worker.postMessage(request);
    } catch (error) {
      inFlightYearGridResultsCacheKey = '';
      filterBusy = false;
      errorMessage = error instanceof Error ? error.message : 'تعذر إرسال طلب البحث إلى المحرك الخلفي.';
      if (DEBUG) console.error('[CINEMA DEBUG] Worker request serialization failed', error);
    }
    syncRoute();
  }

  function ensurePeopleSearchIndex(): void {
    if (peopleIndexReady || peopleIndexRequested || !worker || status !== 'ready') return;
    peopleIndexRequested = true;
    const targetWorker = worker;
    void (async () => {
      const response = await fetch(`${BASE}data/people-index.json?v=${encodeURIComponent(PEOPLE_INDEX_VERSION)}`, {
        cache: 'force-cache'
      });
      if (!response.ok) throw new Error(`People search index request failed: ${response.status}`);
      const payload = await response.json();
      if (payload?.schemaVersion !== 1 || !payload.people ||
          typeof payload.people !== 'object' || Array.isArray(payload.people)) {
        throw new Error('People search index has an unsupported or invalid schema.');
      }
      targetWorker.postMessage({ type: 'PEOPLE_INDEX', people: payload.people });
    })().catch(error => {
      peopleIndexRequested = false;
      if (DEBUG) console.warn('[CINEMA DEBUG] Lazy people index could not be loaded', error);
    });
  }

  function scheduleSearch() {
    window.clearTimeout(searchTimer);
    if (query.trim()) document.getElementById('archive-view')?.style.removeProperty('--year-scroll-spacer');
    searchTimer = window.setTimeout(runFilter, 120);
  }

  function setMode(next: CatalogMode) {
    const wasShowingRecommendations = showRecommendations;
    showRecommendations = false;
    if (mode === next) {
      if (wasShowingRecommendations) syncRoute();
      return;
    }
    yearScrollSequence++;
    yearRowWarmupSequence++;
    pendingYearRowWarmupMode = next;
    prewarmYears = [];
    preparingYear = null;
    yearPreparationError = '';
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
      const targetYear = (next.startsWith('popularity-') || next === 'other-movies') &&
        typeof year === 'number' &&
        !(Number(cachedBase.yearCounts[String(year)] || 0) > 0) ? 'all' : year;
      applyYearGridBase(cachedBase, targetYear);
      pendingYearRowWarmupMode = null;
      void scheduleYearRowWarmup(mode);
      return;
    }
    // If the worker is still starting, show this section's embedded records
    // instead of clearing the grid and flashing a false zero-results state.
    const bootFallback = !workerReady ? initialBoot?.modes[mode] : null;
    if (bootFallback) {
      const fallbackYear = (mode.startsWith('popularity-') || mode === 'other-movies') &&
        typeof year === 'number' && !(Number(bootFallback.yearCounts[String(year)] || 0) > 0)
        ? 'all' : year;
      year = fallbackYear;
      if (!primeInitialResults(records)) {
        filteredIds = idsForYear(bootFallback, fallbackYear);
        yearCounts = bootFallback.yearCounts;
        totalBeforeYear = bootFallback.totalBeforeYear;
        totalResults = filteredIds.length;
        initialFilterReady = true;
      }
      filterBusy = false;
      syncRoute();
      return;
    }
    // Avoid showing the previous section's cards under the newly selected heading.
    filteredIds = [];
    yearCounts = {};
    totalBeforeYear = 0;
    totalResults = 0;
    runFilter();
  }

  function toggleFavoritesView() {
    showRecommendations = false;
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

  function waitForPosterCardReady(card: HTMLElement): Promise<boolean> {
    if (card.dataset.posterReady === 'true') return Promise.resolve(true);
    return new Promise(resolve => {
      let settled = false;
      let timer = 0;
      let observer: MutationObserver | null = null;
      const finish = (ready: boolean) => {
        if (settled) return;
        settled = true;
        observer?.disconnect();
        window.clearTimeout(timer);
        resolve(ready);
      };
      const check = () => {
        if (card.dataset.posterReady === 'true') finish(true);
        else if (!card.isConnected) finish(false);
      };
      observer = new MutationObserver(check);
      observer.observe(card, { attributes: true, attributeFilter: ['data-poster-ready'] });
      // The image may still be resolving from its manifest when this waiter is attached.
      timer = window.setTimeout(() => finish(card.dataset.posterReady === 'true'), 25000);
      check();
    });
  }

  async function prepareYearPosters(
    targetMode: CatalogMode,
    targetYear: number,
    priority: 'low' | 'high' = 'high'
  ): Promise<boolean> {
    await tick();
    const section = document.querySelector<HTMLElement>(
      '.archive-current-results[data-archive-mode="' + targetMode + '"]'
    );
    if (!section) return true;
    const grid = section.querySelector<HTMLElement>('.results-grid');
    const columns = Math.max(1, grid
      ? getComputedStyle(grid).gridTemplateColumns.split(/\s+/).filter(Boolean).length
      : 6);
    const firstRow = [...section.querySelectorAll<HTMLElement>(
      '.poster-card[data-year-group="' + targetYear + '"]'
    )].slice(0, columns);
    if (!firstRow.length) return true;

    const pending: Promise<boolean>[] = [];
    for (const card of firstRow) {
      const image = card.querySelector<HTMLImageElement>('img');
      if (image) {
        // Promote only the requested first row; the rest stay background/lazy.
        image.loading = 'eager';
        image.fetchPriority = priority;
      } else {
        const record = recordMap[card.dataset.recordId || ''];
        if (record) void resolvePoster(record, priority);
      }
      if (card.dataset.posterReady !== 'true') pending.push(waitForPosterCardReady(card));
    }
    const ready = await Promise.all(pending);
    return ready.every(Boolean);
  }

  function canWarmYearRowsInBackground(): boolean {
    const connection = (navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }).connection;
    return navigator.onLine && !connection?.saveData &&
      !['slow-2g', '2g', '3g'].includes(connection?.effectiveType || '');
  }

  async function scheduleYearRowWarmup(targetMode: CatalogMode): Promise<void> {
    const sequence = ++yearRowWarmupSequence;
    if (!canWarmYearRowsInBackground() || query.trim() || favoritesOnly || viewMode !== 'grid') return;
    await tick();
    if (mode !== targetMode || sequence !== yearRowWarmupSequence) return;

    const section = document.querySelector<HTMLElement>(
      '.archive-current-results[data-archive-mode="' + targetMode + '"]'
    );
    const years = [...(section?.querySelectorAll<HTMLElement>('[data-year-group]') || [])]
      .map(group => Number(group.dataset.yearGroup))
      .filter(value => Number.isInteger(value));
    if (!years.length) return;

    const direction = sortDirection === 'desc' ? -1 : 1;
    const anchor = typeof year === 'number' && years.includes(year)
      ? year
      : direction < 0 ? Math.max(...years) : Math.min(...years);
    const orderedYears = years.sort((a, b) =>
      Math.abs(a - anchor) - Math.abs(b - anchor) || direction * (b - a)
    );

    // Prime just the nearest year in the background. Warming every year's
    // first twelve images at once competes with posters the visitor is scrolling toward.
    const warmYears = orderedYears.slice(0, 1);
    prewarmYears = warmYears;
    await tick();
    if (mode !== targetMode || sequence !== yearRowWarmupSequence) return;
    for (const value of warmYears) {
      void prepareYearPosters(targetMode, value, 'low');
    }
  }

  function hintYearPosters(targetYear: number): void {
    const targetMode = mode;
    prewarmYears = [targetYear];
    void prepareYearPosters(targetMode, targetYear, 'low');
  }

  async function commitCachedYearSelection(
    next: YearSelection,
    sequence: number,
    targetMode: CatalogMode,
    apply: () => void
  ): Promise<void> {
    yearPreparationError = '';
    if (next === 'all') {
      preparingYear = null;
      apply();
      void scrollToResults(sequence);
      return;
    }

    preparingYear = next;
    const context = yearGridContextKey(false);
    let ready = false;
    try {
      ready = await prepareYearPosters(targetMode, next);
    } catch {
      ready = false;
    }
    if (sequence !== yearScrollSequence || mode !== targetMode) return;
    if (context !== yearGridContextKey(false)) {
      if (preparingYear === next) preparingYear = null;
      return;
    }
    if (!ready) {
      preparingYear = null;
      yearPreparationError = 'تعذر تجهيز الصف الأول من بوسترات سنة ' + next + '. لم أبدّل الشبكة قبل جاهزية الصور؛ جرّب اختيار السنة مرة أخرى.';
      return;
    }
    apply();
    preparingYear = null;
    void scrollToResults(sequence);
  }

  function selectYear(next: YearSelection) {
    if (next === year && preparingYear === null) return;
    const sequence = ++yearScrollSequence;
    const view = document.getElementById('archive-view');
    view?.style.removeProperty('--year-scroll-spacer');
    const sticky = document.getElementById('sticky-dock');
    const pinned = sticky?.getBoundingClientRect().height || 0;
    if (!yearScrollReservation && view && view.getBoundingClientRect().top < pinned + 8) {
      view.style.minHeight = `${view.offsetHeight}px`;
      yearScrollReservation = true;
    }
    const targetMode = mode;
    if (typeof next === 'number') hintYearPosters(next);
    const cachedBase = !query.trim() && yearGridBaseFilterSignature === yearGridContextKey(false) &&
      !favoritesOnly ? yearGridBasesByMode[targetMode] : null;
    if (cachedBase) {
      void commitCachedYearSelection(next, sequence, targetMode, () => applyYearGridBase(cachedBase, next));
      return;
    }
    const cachedYearResults = yearGridResultsCache.get(yearGridResultsCacheKey(targetMode, next));
    if (cachedYearResults) {
      void commitCachedYearSelection(next, sequence, targetMode, () => applyCachedYearGridResults(cachedYearResults, next));
      return;
    }
    preparingYear = null;
    yearPreparationError = '';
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
      storageMessage = 'مساحة تخزين المتصفح ممتلئة؛ تم تحديث القائمة في الجلسة الحالية فقط، وقد لا تُحفظ بعد إغلاق الصفحة.';
      return;
    }
    if (storageMessage.startsWith('مساحة تخزين المتصفح ممتلئة')) storageMessage = '';
  }

  function toggleGenre(genre: string) {
    genres = genres.includes(genre) ? genres.filter(item => item !== genre) : [...genres, genre];
    runFilter();
  }

  function toggleFavorite(record: CatalogRecord) {
    favorites = toggleWorkMark(favorites, record);
    // Replace the identity index so every mounted archive / Netflix duplicate
    // receives the same update, including retained grids in inactive sections.
    favoriteStatusByIdentity = buildWorkMarkIndex(favorites, workIdentityById);
    persistUserArray(FAVORITES_KEY, favorites);
    // The card UI and Game Night's favorites filter react directly to this
    // state. The archive worker is needed only while the favorites-only view
    // itself is active.
    if (favoritesOnly && !showRecommendations) runFilter();
  }

  function toggleWatched(record: CatalogRecord) {
    watched = toggleWorkMark(watched, record);
    // Keep the watched identity index in sync across every mounted duplicate.
    watchedStatusByIdentity = buildWorkMarkIndex(watched, workIdentityById);
    persistUserArray(WATCHED_KEY, watched);
    // Poster buttons and Game Night's watchlist react immediately. Rebuild the
    // archive worker results only when hide/show-watched filters depend on it.
    if (!showRecommendations && (hideWatched || onlyWatched)) runFilter();
  }

  function persistWatchPreferences(): void {
    try {
      localStorage.setItem(HIDE_WATCHED_KEY, hideWatched ? '1' : '0');
      localStorage.setItem(ONLY_WATCHED_KEY, onlyWatched ? '1' : '0');
      if (storageMessage.startsWith('مساحة تخزين المتصفح ممتلئة')) storageMessage = '';
    } catch {
      storageMessage = 'مساحة تخزين المتصفح ممتلئة؛ تفضيلات المشاهدة تعمل في الجلسة الحالية فقط، وقد لا تُحفظ بعد إغلاق الصفحة.';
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
    // Resolve the whole section by shared work identity, not only the
    // specific catalog IDs stored in localStorage. A watched Netflix/archive
    // twin must still be counted and removable from either matching section.
    const clearedWorks = currentSectionIdentities;
    watched = watched.filter(id =>
      !clearedWorks.has(workIdentityById[id] || recordMap[id]?.workIdentity || id)
    );
    watchedStatusByIdentity = buildWorkMarkIndex(watched, workIdentityById);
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
    // Resolve recommendation metadata centrally so it survives navigation
    // from related posters and can be reconstructed from a shared/reloaded URL.
    const selectedRecord = withRecommendationContext(record, records);
    // Keep the story dialog in the main app bundle so the first click always
    // opens synchronously; the small dialog is more reliable than a late chunk.
    try {
      performance.clearMarks('cinema-detail-dialog-click');
      performance.clearMarks('cinema-detail-dialog-opened');
      performance.clearMeasures('cinema-detail-dialog-open');
      performance.mark('cinema-detail-dialog-click');
    } catch {}
    const url = new URL(location.href);
    url.searchParams.set('work', selectedRecord.uid);
    if (activeRecord) {
      history.replaceState(history.state, '', url);
    } else {
      history.pushState({ ...(history.state || {}), cinemaArchiveWork: true }, '', url);
      workRoutePushed = true;
    }
    activeRecord = selectedRecord;
  }

  function closeSynopsis(record: CatalogRecord) {
    if (activeRecord?.uid !== record.uid) return;
    activeRecord = null;
    const url = new URL(location.href);
    if (workRoutePushed && url.searchParams.get('work') === record.uid) {
      workRoutePushed = false;
      history.back();
      return;
    }
    url.searchParams.delete('work');
    history.replaceState(history.state, '', url);
  }

  function searchPerson(personName: string) {
    showRecommendations = false;
    const person = String(personName || '').replace(/\s+/g, ' ').trim();
    if (!person) return;

    window.clearTimeout(searchTimer);
    query = person;
    year = 'all';
    favoritesOnly = false;
    pendingScrollSequence = 0;
    document.getElementById('archive-view')?.style.removeProperty('--year-scroll-spacer');
    // A person search leaves the detail dialog and replaces the selected-work
    // history entry; otherwise a later Back action could reopen the stale work.
    const route = new URL(location.href);
    route.searchParams.delete('work');
    if (route.href !== location.href) history.replaceState(history.state, '', route);
    workRoutePushed = false;
    activeRecord = null;
    runFilter();
    scrollToTop();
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
  <title>{activeRecord
    ? `${activeRecord.title} (${activeRecord.year}) — CINÉMA ARCHIVE`
    : `${resultTitle} — CINÉMA ARCHIVE`}</title>
  <meta name="description" content={activeRecord
    ? `${activeRecord.kind === 'movie' ? 'فيلم' : 'مسلسل'} ${activeRecord.title} (${activeRecord.year}) — تفاصيل وبيانات IMDb وقصة العمل دون حرق في CINÉMA ARCHIVE.`
    : 'أرشيف الأفلام والمسلسلات مع البحث العالمي والبوسترات الكبيرة وبيانات IMDb والقصص العربية دون حرق.'} />
</svelte:head>

<header class="site-header">
  <a class="brand" href={BASE} onclick={(event) => { event.preventDefault(); showRecommendations = false; mode = 'series'; year = 'all'; query = ''; favoritesOnly = false; genres = []; ratingFloor = 0; runFilter(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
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
      oninput={(event) => { showRecommendations = false; query = event.currentTarget.value; scheduleSearch(); }}
      placeholder="ابحث عن فيلم أو مسلسل أو شخص…"
      aria-label="بحث شامل عن الأعمال والممثلين والمخرجين في كل المكتبة"
      autocomplete="off"
      spellcheck="false"
    />
    {#if query}
      <button type="button" aria-label="مسح البحث" onclick={() => { query = ''; runFilter(); }}>×</button>
    {/if}
  </label>

  <div class="header-actions">
    <button class="credits-trigger" type="button" aria-label="عن الأرشيف ومصادر البيانات"
      title="عن الأرشيف ومصادر البيانات" onclick={() => creditsDialog?.showModal()}>ⓘ</button>
    <button class:active={favoritesOnly} class="my-list-button" type="button" aria-pressed={favoritesOnly}
      onclick={toggleFavoritesView}>
      <span>{favoritesOnly ? '♥' : '♡'}</span>
      <b>قائمتي</b>
      <small>{favoriteCount}</small>
    </button>
  </div>
</header>

<dialog class="archive-about-dialog" bind:this={creditsDialog} aria-label="عن الأرشيف ومصادر البيانات">
  <section>
    <header class="archive-about-heading">
      <div><small>CINÉMA ARCHIVE</small><h2>عن الأرشيف ومصادر البيانات</h2></div>
      <button type="button" aria-label="إغلاق" onclick={() => creditsDialog?.close()}>×</button>
    </header>
    <div class="archive-about-tmdb">
      <img src="https://www.themoviedb.org/assets/2/v4/logos/stacked-white.svg"
        alt="The Movie Database (TMDB)" width="92" height="48" loading="lazy" />
      <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
      <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer">The Movie Database</a>
    </div>
  </section>
</dialog>

<nav class="sticky-dock" id="sticky-dock" aria-label="التنقل في الأرشيف">
  <div class="mode-row">
    <div class="mode-tabs" role="group" aria-label="اختيار نوع المكتبة">
      <button class:active={mode === 'series'} type="button" aria-pressed={mode === 'series'} onclick={() => setMode('series')}>المسلسلات</button>
      <button class:active={mode === 'movie'} type="button" aria-pressed={mode === 'movie'} onclick={() => setMode('movie')}>الأفلام</button>
      <button class:active={mode === 'netflix-series'} class="netflix-tab" type="button" aria-pressed={mode === 'netflix-series'} title="إنتاجات Netflix والعناوين التي توزعها أو ترخّصها في هذا الأرشيف" onclick={() => setMode('netflix-series')}><b>N</b> Netflix · مسلسلات</button>
      <button class:active={mode === 'netflix-movie'} class="netflix-tab" type="button" aria-pressed={mode === 'netflix-movie'} title="إنتاجات Netflix والعناوين التي توزعها أو ترخّصها في هذا الأرشيف" onclick={() => setMode('netflix-movie')}><b>N</b> Netflix · أفلام</button>
      <button class:active={isPopularity} type="button" aria-pressed={isPopularity} onclick={() => setMode('popularity-movie')}>الشعبية العالمية</button>
      <button class:active={showRecommendations} class="recommendations-mode-button" type="button" aria-pressed={showRecommendations}
        onclick={() => { showRecommendations = true; mountedRecommendations = true; syncRoute(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Game Night</button>
      <button class:active={mode === 'other-movies'} type="button" aria-pressed={mode === 'other-movies'}
        onclick={() => setMode('other-movies')}>أفلام أخرى</button>
    </div>

    {#if isPopularity}
      <div class="sub-tabs" role="group" aria-label="نوع أعمال الشعبية العالمية">
        <button class:active={mode === 'popularity-movie'} type="button" onclick={() => setMode('popularity-movie')}>أفلام</button>
        <button class:active={mode === 'popularity-series'} type="button" onclick={() => setMode('popularity-series')}>مسلسلات</button>
      </div>
    {/if}
  </div>

  <div class="year-row" hidden={isSearching || showRecommendations}>
    <div class="year-label"><span>◷</span><b>سنة الإصدار</b></div>
    <div class="year-rail" role="group" aria-label="تصفية حسب سنة الإصدار">
      <button class:active={year === 'all'} class="year-pill all-years" type="button" aria-pressed={year === 'all'}
        onclick={() => selectYear('all')}><b>الكل</b><small>{initialFilterReady ? formatCount(totalBeforeYear) : ''}</small></button>
      {#each yearOptions as item (item.year)}
        <button class:active={year === item.year}
          class:preparing={preparingYear === item.year}
          class="year-pill" type="button" aria-pressed={year === item.year}
          aria-busy={preparingYear === item.year}
          onpointerenter={() => hintYearPosters(item.year)}
           onfocus={() => hintYearPosters(item.year)}
           onclick={() => selectYear(item.year)}><b>{item.year}</b><small>{preparingYear === item.year ? 'تجهيز…' : item.count}</small></button>
      {/each}
    </div>
    <button class="year-direction" type="button"
      aria-label={sortDirection === 'desc' ? 'الأحدث — عكس ترتيب السنوات' : 'الأقدم — عكس ترتيب السنوات'}
      onclick={() => { sortDirection = sortDirection === 'desc' ? 'asc' : 'desc'; runFilter(); }}>
      {sortDirection === 'desc' ? 'الأحدث ↓' : 'الأقدم ↑'}
    </button>
  </div>
</nav>

{#if mountedRecommendations}
  <RecommendationsSection
    active={showRecommendations}
    loading={status !== 'ready'}
    {records}
    {favorites}
    {watched}
    {workIdentityById}
    onFavorite={toggleFavorite}
    onWatched={toggleWatched}
    onStory={openStory}
  />
{/if}

<main class="archive-shell" id="archive-view" hidden={showRecommendations} aria-busy={status === 'loading' || filterBusy}>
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

      <div class="watch-filters">
        {#if mode === 'series' || mode === 'movie'}
          <button class:active={netflixOnly} type="button" aria-pressed={netflixOnly}
            title="تصفية الأعمال المصنّفة ضمن إنتاجات Netflix أو عناوينها الحصرية/المرخّصة في الأرشيف، وليس التحقق من التوفر الحالي في مصر."
            onclick={() => { netflixOnly = !netflixOnly; runFilter(); }}>إنتاجات Netflix وحصريات</button>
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
      <button class="archive-add-work-button" type="button"
        aria-label="إضافة فيلم أو مسلسل جديد إلى الأرشيف"
        title="البحث عن عمل جديد وإضافته إلى الأرشيف"
        disabled={status !== 'ready'}
        onclick={openAddWork}>
        <span aria-hidden="true">＋</span> إضافة عمل
      </button>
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
    {#if storageMessage}
      <p class="archive-export-message" role="status">{storageMessage}</p>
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
  {#if isNetflix}
    <p class="netflix-scope-note">
      هذا القسم يجمع إنتاجات Netflix والعناوين التي توزعها أو ترخّصها. وجود العمل هنا لا يؤكد أنه متاح للمشاهدة حاليًا في مصر.
    </p>
  {/if}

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
    {#if yearPreparationError}
      <p class="year-preparation-note" role="status">{yearPreparationError}</p>
    {/if}

    {#if status === 'error' && !initialFilterReady}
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
    {:else if allSectionGridsReady}
      <div class="archive-section-stage" aria-live="off">
        {#each ARCHIVE_GRID_MODES as sectionMode (sectionMode)}
          {#if mountedArchiveModes.includes(sectionMode)}
            {#if yearGridBasesByMode[sectionMode]}
              {@const sectionHasResults = year === 'all' ||
                Number(yearGridBasesByMode[sectionMode]?.yearCounts[String(year)] || 0) > 0}
              {@const sectionYear = mode === sectionMode ? year : 'all'}
              {@const sectionPrewarmYears = mode === sectionMode ? prewarmYears : []}
              <div class="archive-current-results" data-archive-mode={sectionMode}
                data-filter-context={yearGridBaseFilterSignature}
                hidden={mode !== sectionMode} aria-hidden={mode !== sectionMode}
                inert={mode !== sectionMode}>
                <GridResults
                  records={sectionGridRecords[sectionMode]}
                  activeYear={sectionYear}
                  retainHiddenYears={true}
                  sectionActive={mode === sectionMode}
                  prewarmYears={sectionPrewarmYears}
                  {favoriteStatusByIdentity}
                  {watchedStatusByIdentity}
                  {workIdentityById}
                  onFavorite={toggleFavorite}
                  onWatched={toggleWatched}
                  onStory={openStory}
                />
                {#if !sectionHasResults}
                  <div class="empty-state">
                    <b>لا توجد نتائج مطابقة</b>
                    <p>جرّب سنة أخرى أو غيّر التصنيفات أو امسح أحد الفلاتر.</p>
                    <button type="button" onclick={clearFilters}>مسح الفلاتر</button>
                  </div>
                {/if}
              </div>
            {:else if sectionMode === mode && filterBusy}
              <div class="archive-current-results" data-archive-mode={sectionMode}
                hidden={false} aria-live="polite">
                <div class="results-grid results-loading-grid" aria-hidden="true">
                  {#each Array.from({ length: 10 }, (_, index) => index) as placeholder (placeholder)}
                    <div class="results-loading-card">
                      <div class="results-loading-poster"></div>
                      <div class="results-loading-line"></div>
                      <div class="results-loading-line short"></div>
                    </div>
                  {/each}
                </div>
              </div>
            {/if}
          {/if}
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
            {favoriteStatusByIdentity}
            {watchedStatusByIdentity}
            {workIdentityById}
            onFavorite={toggleFavorite}
            onWatched={toggleWatched}
            onStory={openStory}
            onSelectYear={selectYear}
          />
        {/each}
      </div>
    {:else}
      <div class="archive-current-results" data-archive-mode={mode}>
        <GridResults
          records={yearGridRecords}
          activeYear={year}
          retainHiddenYears={yearGridBaseActive}
          {favoriteStatusByIdentity}
          {watchedStatusByIdentity}
          {workIdentityById}
          onFavorite={toggleFavorite}
          onWatched={toggleWatched}
          onStory={openStory}
        />
      </div>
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

<dialog class="add-work-dialog" bind:this={addWorkDialog}
  >
  <div class="add-work-shell" dir="rtl">
    <header class="add-work-header">
      <div>
        <span class="add-work-eyebrow">CINÉMA ARCHIVE · CATALOG MANAGER</span>
        <h2>إضافة عمل جديد</h2>
        <p>ابحث باسم العمل أو السنة، واختر نوع العمل ورتّب النتائج حسب تقييم IMDb أو عدد الأصوات.</p>
      </div>
      <button class="add-work-close" type="button" aria-label="إغلاق نافذة الإضافة"
        onclick={() => addWorkDialog?.close()}>×</button>
    </header>

    {#if !ownerSessionActive}
      <section class="add-work-owner-activation" aria-label="تفعيل جلسة المالك">
        <div>
          <b>تفعيل الجهاز لإدارة الأرشيف</b>
          <p>التفعيل مرة واحدة فقط لإدارة الأرشيف وإضافة الأعمال يدويًا. لا توجد إضافة تلقائية للأعمال. رمز الإدارة لا يُحفظ في المتصفح.</p>
        </div>
        <label for="add-work-admin-token">رمز الإدارة الخاص بالمالك</label>
        <input id="add-work-admin-token" type="password" autocomplete="current-password"
          bind:value={addWorkAdminToken} minlength="32" maxlength="512"
          placeholder="أدخل الرمز الإداري السري" />
        <label class="add-work-remember-device">
          <input type="checkbox" bind:checked={addWorkRememberDevice} />
          <span>تذكر هذا الجهاز لمدة 30 يومًا</span>
        </label>
        <small class="add-work-remember-note">احفظ التذكّر على جهازك الشخصي فقط، وليس على جهاز مشترك.</small>
        {#if !ADD_WORK_SITE_KEY}
          <p class="add-work-setup-warning">لم يكتمل إعداد Cloudflare Turnstile على الخادم؛ لا يمكن تفعيل جلسة المالك.</p>
        {:else}
          <div class="add-work-verification">
            <span>تحقق أمني لمرة واحدة عند تفعيل الجهاز</span>
            <div id="add-work-turnstile"></div>
          </div>
        {/if}
        <button class="add-work-owner-activate" type="button"
          disabled={!ADD_WORK_SITE_KEY || !addWorkTurnstileToken || addWorkAdminToken.trim().length < 32 || addWorkSubmitting}
          onclick={activateAddWorkOwnerSessionOnly}>
          {addWorkSubmitting ? 'جارٍ التفعيل…' : 'تفعيل الجهاز فقط'}
        </button>
      </section>
    {/if}

    {#if addWorkPhase === 'search'}
      <div class="add-work-search">
        <label for="add-work-query">ابحث باسم العمل أو سنة الإصدار</label>
        <div class="add-work-search-row">
          <input id="add-work-query" type="search" value={addWorkQuery}
            oninput={(event) => handleAddWorkQueryInput((event.currentTarget as HTMLInputElement).value)}
            placeholder="ابدأ الكتابة… مثال: The Last of Us أو 2014" autocomplete="off" spellcheck="false" />
          <span class="add-work-search-indicator" aria-live="polite">
            {#if addWorkSearching}
              <span class="add-work-spinner small"></span>
            {:else}
              <span class="add-work-search-icon">⌕</span>
            {/if}
          </span>
        </div>
        <small>البحث تلقائي أثناء الكتابة. اكتب اسمًا من حرفين على الأقل، أو سنة كاملة من 4 أرقام. الأرقام والترتيب من IMDb.</small>
      </div>

      <div class="add-work-controls" aria-label="خيارات تصفية وترتيب النتائج">
        <div class="add-work-control-block">
          <span class="add-work-control-label">نوع العمل</span>
          <div class="add-work-segmented" role="group" aria-label="تصفية حسب نوع العمل">
            <button type="button" class="add-work-filter-button" data-kind="all" class:active={addWorkKindFilter === 'all'} aria-pressed={addWorkKindFilter === 'all'}
              onclick={() => addWorkKindFilter = 'all'}>الكل</button>
            <button type="button" class="add-work-filter-button" class:active={addWorkKindFilter === 'movie'} aria-pressed={addWorkKindFilter === 'movie'}
              data-kind="movie" onclick={() => addWorkKindFilter = 'movie'}>أفلام</button>
            <button type="button" class="add-work-filter-button" class:active={addWorkKindFilter === 'series'} aria-pressed={addWorkKindFilter === 'series'}
              data-kind="series" onclick={() => addWorkKindFilter = 'series'}>مسلسلات</button>
          </div>
        </div>
        <div class="add-work-control-block">
          <span class="add-work-control-label">ترتيب حسب</span>
          <div class="add-work-segmented" role="group" aria-label="ترتيب النتائج حسب">
            <button type="button" class="add-work-sort-button" data-sort="rating" class:active={addWorkSortBy === 'rating'} aria-pressed={addWorkSortBy === 'rating'}
              onclick={() => addWorkSortBy = 'rating'}>التقييم</button>
            <button type="button" class="add-work-sort-button" data-sort="votes" class:active={addWorkSortBy === 'votes'} aria-pressed={addWorkSortBy === 'votes'}
              onclick={() => addWorkSortBy = 'votes'}>عدد الأصوات</button>
          </div>
        </div>
        <button class="add-work-direction" type="button"
          aria-label={addWorkSortDirection === 'desc' ? 'الترتيب من الأعلى إلى الأقل' : 'الترتيب من الأقل إلى الأعلى'}
          aria-pressed={addWorkSortDirection === 'asc'}
          onclick={() => addWorkSortDirection = addWorkSortDirection === 'desc' ? 'asc' : 'desc'}>
          <span>{addWorkSortDirection === 'desc' ? 'الأعلى أولًا' : 'الأقل أولًا'}</span>
          <b aria-hidden="true">{addWorkSortDirection === 'desc' ? '↓' : '↑'}</b>
        </button>
      </div>

      {#if addWorkSearching}
        <div class="add-work-loading" role="status"><span class="add-work-spinner"></span> جاري البحث في مصادر البيانات…</div>
      {/if}
      {#if addWorkBackgroundJobs.length}
        <section class="add-work-background-inline" aria-label="حالة تجهيز الأعمال" aria-live="polite">
          {#each [...addWorkBackgroundJobs].reverse().slice(0, 3) as job (job.requestId)}
            <article class="add-work-background-row" class:success={job.status === 'completed'} class:failed={job.status === 'failed'}>
              <span class="add-work-background-icon" aria-hidden="true">
                {#if job.status === 'processing'}<span class="add-work-spinner small"></span>
                {:else if job.status === 'completed'}✓{:else}!{/if}
              </span>
              <div class="add-work-background-copy">
                <b>{job.operation === 'recommendations'
                ? job.status === 'processing' ? 'جاري تجهيز دفعة الترشيحات' : job.status === 'completed' ? 'نُشرت دفعة الترشيحات' : 'تعذر نشر دفعة الترشيحات'
                : job.status === 'processing' ? 'جاري التجهيز في الخلفية' : job.status === 'completed' ? 'تمت الإضافة بنجاح' : 'تعذر إكمال الإضافة'}</b>
                <span>{job.operation === 'recommendations'
                  ? (job.batchSize || 0) + ' فيلم · Game Night'
                  : job.title + ' · ' + addWorkKindLabel(job.kind) + ' · ' + job.year}</span>
                <small>{job.message}</small>
                {#if job.failureReport.length}
                  <ul>
                    {#each job.failureReport as failure, index}
                      <li><b>{failure.job}</b> — الخطوة: {failure.step}</li>
                    {/each}
                  </ul>
                {/if}
                {#if job.runUrl}<a href={job.runUrl} target="_blank" rel="noreferrer">فتح تقرير التنفيذ الكامل ↗</a>{/if}
              </div>
              {#if job.status !== 'processing'}
                <button class="add-work-background-dismiss" type="button" aria-label="إخفاء تقرير {job.title}"
                  onclick={() => dismissAddWorkBackgroundJob(job.requestId)}>×</button>
              {/if}
            </article>
          {/each}
        </section>
      {/if}

      {#if addWorkMessage}
        <p class="add-work-message" role="status">{addWorkMessage}</p>
      {/if}
      {#if addWorkResults.length}
        <div class="add-work-results-head">
          <b>{addWorkSearchSource === 'year' && addWorkYearValue ? 'أعمال سنة ' + addWorkYearValue : 'نتائج البحث'}</b>
          <span>{addWorkSortBy === 'rating' ? 'التقييم' : 'عدد الأصوات'} · {addWorkSortDirection === 'desc' ? 'الأعلى أولًا' : 'الأقل أولًا'} · {addWorkVisibleResults.length} نتيجة</span>
        </div>
        {#if addWorkVisibleResults.length}
          <div class="add-work-results">
            {#each addWorkVisibleResults as item (item.kind + '-' + item.id)}
              <button class="add-work-result" type="button" onclick={() => chooseAddWork(item)}>
                {#if item.poster}
                  <img src={deliveryUrl(item.poster, 'card')} alt="" loading="lazy" />
                {:else}
                  <span class="add-work-no-poster">CA</span>
                {/if}
                <span class="add-work-result-copy">
                  <b>{item.title}</b>
                  <span>{addWorkKindLabel(item.kind)} · {item.year}</span>
                  <span class="add-work-result-stats">
                    <b class="add-work-result-rating">★ {formatAddWorkRating(item.rating)}</b>
                    <small>{formatAddWorkVotes(item.votes)}</small>
                  </span>
                  {#if item.genres.length}<small>{item.genres.slice(0, 3).join(' · ')}</small>{/if}
                  <small class="add-work-imdb-id">{'IMDb · ' + (item.imdbId || item.id)}</small>
                </span>
                <span class="add-work-result-arrow" aria-hidden="true">←</span>
              </button>
            {/each}
          </div>
        {:else}
          <p class="add-work-empty-filter">لا توجد نتائج من نوع العمل المحدد ضمن البحث الحالي.</p>
        {/if}
        {#if addWorkSearchSource === 'year' && addWorkYearPage < addWorkYearTotalPages}
          <button class="add-work-load-more" type="button" disabled={addWorkSearching}
            onclick={loadMoreAddWorkYear}>
            {addWorkSearching ? 'جارٍ تحميل المزيد…' : 'تحميل المزيد من النتائج'}
          </button>
        {/if}
      {/if}
    {:else if addWorkPhase === 'resolving'}
      <div class="add-work-loading" role="status">
        <span class="add-work-spinner"></span>
        جارٍ ربط نتيجة TMDB بمعرّف IMDb للتحقق من هوية العمل…
      </div>
      {#if addWorkMessage}<p class="add-work-message" role="status">{addWorkMessage}</p>{/if}
    {:else if addWorkPhase === 'confirm' && addWorkSelected}
      <div class="add-work-confirm">
        <div class="add-work-selected">
          {#if addWorkSelected.poster}
            <img src={deliveryUrl(addWorkSelected.poster, 'retina')} alt="" />
          {:else}
            <span class="add-work-no-poster large">CA</span>
          {/if}
          <div>
            <small>العمل المحدد</small>
            <h3>{addWorkSelected.title}</h3>
            <p>{addWorkKindLabel(addWorkSelected.kind)} · {addWorkSelected.year}</p>
            <p class="add-work-selected-rating">★ {formatAddWorkRating(addWorkSelected.rating)} · {formatAddWorkVotes(addWorkSelected.votes)} · {addWorkSelected.ratingSource ?? 'IMDb'}</p>
            <span>IMDb · {addWorkSelected.id}</span>
          </div>
        </div>
        <div class="add-work-confirm-note">
          <b>ما الذي سيحدث بعد التأكيد؟</b>
          <p>سيُضاف العمل إلى الأرشيف الأساسي، ثم تُجهّز صورته وتقييمه وتفاصيله والطاقم والجوائز. القصة لن تُعرض إلا إذا اجتازت التحقق من المصدر وخلوها من الحرق.</p>
        </div>
        {#if addWorkSessionToken}
          <div class="add-work-session-active" role="status">
            <div>
              <b>الحماية مفعّلة على هذا الجهاز</b>
              {#if addWorkSessionPersisted}
                <small>تم التحقق مرة واحدة. لن تحتاج لإعادة التحقق مع كل إضافة حتى {new Date(addWorkSessionExpiresAt * 1000).toLocaleDateString('ar-EG')}.</small>
              {:else}
                <small>تم التحقق مرة واحدة؛ الجلسة مستمرة طوال بقاء الصفحة مفتوحة.</small>
              {/if}
            </div>
            <button type="button" onclick={forgetAddWorkSession}>إلغاء تفعيل الجهاز</button>
          </div>
        {:else}
          <div class="add-work-session-active" role="status">
            <div>
              <b>تفعيل المالك مطلوب قبل الإضافة</b>
              <small>استخدم لوحة تفعيل الجهاز أعلى النافذة؛ لا يلزم إضافة هذا العمل لتفعيل الجلسة.</small>
            </div>
          </div>
        {/if}
        {#if addWorkMessage}<p class="add-work-message" role="status">{addWorkMessage}</p>{/if}
        <div class="add-work-actions">
          <button class="add-work-back" type="button" onclick={() => { removeAddWorkTurnstileWidget(); addWorkPhase = 'search'; addWorkSelected = null; addWorkAdminToken = ''; }}>
            رجوع للنتائج
          </button>
          <button class="add-work-submit" type="button"
            disabled={(!addWorkSessionToken && (!ADD_WORK_SITE_KEY || !addWorkTurnstileToken || addWorkAdminToken.trim().length < 32)) || addWorkSubmitting}
            onclick={submitAddWork}>
            {addWorkSubmitting ? 'جارٍ إرسال الطلب…' : 'تأكيد إضافة العمل'}
          </button>
        </div>
      </div>
    {/if}
  </div>
</dialog>

{#if activeAddWorkToast}
  <aside class="add-work-background-floating" aria-label="حالة تحديث المكتبة" aria-live="polite">
    <article class="add-work-background-row"
      class:success={activeAddWorkToast.status === 'completed'}
      class:failed={activeAddWorkToast.status === 'failed'}>
      <button class="add-work-toast-trigger" type="button"
        aria-expanded={expandedAddWorkToastId === activeAddWorkToast.requestId}
        onclick={() => toggleAddWorkToast(activeAddWorkToast.requestId)}>
        <span class="add-work-background-icon" aria-hidden="true">
          {#if activeAddWorkToast.status === 'processing'}<span class="add-work-spinner small"></span>
          {:else if activeAddWorkToast.status === 'completed'}✓{:else}!{/if}
        </span>
        <span class="add-work-toast-title">
          <b>{activeAddWorkToast.status === 'processing'
            ? activeAddWorkToast.operation === 'recommendations'
              ? 'جارٍ إضافة دفعة ترشيحات'
              : (activeAddWorkToast.operation === 'delete' ? 'جارٍ حذف العمل' : 'جارٍ تجهيز العمل')
            : activeAddWorkToast.status === 'completed'
              ? activeAddWorkToast.operation === 'recommendations'
                ? 'نُشرت دفعة الترشيحات'
                : (activeAddWorkToast.operation === 'delete' ? 'تم الحذف بنجاح' : 'تمت الإضافة بنجاح')
              : activeAddWorkToast.operation === 'recommendations'
                ? 'تعذر نشر دفعة الترشيحات'
                : (activeAddWorkToast.operation === 'delete' ? 'تعذر حذف العمل' : 'تعذر إكمال الإضافة')}</b>
          <small>{activeAddWorkToast.operation === 'recommendations'
            ? (activeAddWorkToast.batchSize || 0) + ' فيلم · Game Night'
            : activeAddWorkToast.title + ' · ' + activeAddWorkToast.year}</small>
        </span>
        <span class="add-work-toast-end">
          <span class="add-work-toast-time">{formatAddWorkElapsed(activeAddWorkToast)}</span>
          <span class="add-work-toast-chevron" aria-hidden="true">
            {expandedAddWorkToastId === activeAddWorkToast.requestId ? '−' : '⌄'}
          </span>
        </span>
      </button>
      {#if expandedAddWorkToastId === activeAddWorkToast.requestId}
        <div class="add-work-toast-details">
          <p>{activeAddWorkToast.message}</p>
          {#if activeAddWorkToast.failureReport.length}
            <ul>
              {#each activeAddWorkToast.failureReport as failure, index}
                <li><b>{failure.job}</b> — {failure.step}</li>
              {/each}
            </ul>
          {/if}
          {#if activeAddWorkToast.runUrl}
            <a href={activeAddWorkToast.runUrl} target="_blank" rel="noreferrer">فتح تقرير التنفيذ الكامل ↗</a>
          {/if}
          {#if activeAddWorkToast.status !== 'processing'}
            <button class="add-work-toast-dismiss" type="button"
              onclick={() => dismissAddWorkToast(activeAddWorkToast.requestId)}>إغلاق</button>
          {/if}
        </div>
      {/if}
    </article>
  </aside>
{/if}

{#if activeRecord}
  {#key activeRecord.uid}
    {@const dialogRecord = activeRecord}
    <SynopsisDialog
      record={dialogRecord}
      {records}
      onClose={() => closeSynopsis(dialogRecord)}
      onSelectRecord={openStory}
      onSearchPerson={searchPerson}
      canManageCatalog={!!addWorkSessionToken && deleteWorkServiceAvailable}
      showDeleteServicePending={!!addWorkSessionToken && !deleteWorkServiceAvailable}
      onDeleteRecord={requestDeleteWork}
    />
  {/key}
{/if}