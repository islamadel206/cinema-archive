<script lang="ts">
  import PosterCard from './PosterCard.svelte';
  import Shelf from './Shelf.svelte';
  import type { CatalogRecord } from '../lib/types';
  import {
    curatedRecommendations, recommendationBacklogTotal, recommendationBatchSize
  } from '../lib/recommendations.generated';

  type View = 'watchlist' | 'watched' | 'favorites';
  type Order = 'priority' | 'votes' | 'rating' | 'date';
  type DisplayMode = 'grid' | 'shelves';
  type Selection = {
    uid: string;
    category: 'game-night';
    priority: number;
    referenceFilm: { title: string; year: number; imdbId: string; tmdbId: number };
    similarityNote: string;
  };
  const MIN_RECOMMENDATION_YEAR = 1995;
  const GAME_NIGHT_GENRES = ['أكشن', 'كوميديا', 'جريمة', 'غموض'] as const;

  interface Props {
    loading: boolean;
    records: CatalogRecord[];
    favorites: string[];
    watched: string[];
    workIdentityById: Record<string, string>;
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
    addBatchBusy: boolean;
    ownerCanAdd: boolean;
    onAddBatch: (batchSize: number) => void;
  }

  let {
    loading, records, favorites, watched, workIdentityById,
    onFavorite, onWatched, onStory, addBatchBusy, ownerCanAdd, onAddBatch
  }: Props = $props();

  const selections: Selection[] = curatedRecommendations;
  let activeView = $state<View>('watchlist');
  let search = $state('');
  let selectedYear = $state<number | 'all'>('all');
  let selectedGenres = $state<string[]>([]);
  let minimumRating = $state(0);
  let order = $state<Order>('priority');
  let direction = $state<'asc' | 'desc'>('desc');
  let yearDirection = $state<'asc' | 'desc'>('desc');
  let displayMode = $state<DisplayMode>('grid');
  let netflixOnly = $state(false);

  const recordById = $derived(new Map(records.map(record => [record.uid, record])));
  const favoriteIdentities = $derived(new Set(
    favorites.map(id => workIdentityById[id] || id)
  ));
  const watchedIdentities = $derived(new Set(
    watched.map(id => workIdentityById[id] || id)
  ));

  function identity(record: CatalogRecord): string {
    return workIdentityById[record.uid] || record.workIdentity ||
      `${record.kind}|${record.title.toLowerCase()}|${record.year}`;
  }

  function tags(record: CatalogRecord): string[] {
    const raw = Array.isArray(record.genreTags) && record.genreTags.length
      ? record.genreTags
      : String(record.genres || '').split(/[،,;|]/);
    return [...new Set(raw.map(value => String(value).trim()).filter(Boolean))];
  }

  function hasRelatedGenre(record: CatalogRecord, genre: string): boolean {
    return tags(record).some(tag => tag === genre || tag.startsWith(genre + ' '));
  }

  function voteValue(value: unknown): number {
    const raw = String(value ?? '').trim().replace(/,/g, '');
    const compact = raw.match(/([0-9]+(?:\.[0-9]+)?)\s*([KMB])/i);
    if (compact) {
      const scale = compact[2].toUpperCase() === 'B' ? 1_000_000_000
        : compact[2].toUpperCase() === 'M' ? 1_000_000 : 1_000;
      return Number(compact[1]) * scale;
    }
    const parsed = Number(raw.replace(/[^0-9.]/g, ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function premiereValue(record: CatalogRecord): number {
    const value = String(record.premiere_date || '');
    const parsed = value ? Date.parse(value) : NaN;
    return Number.isFinite(parsed) ? parsed : record.year * 10_000;
  }

  function compareMetric(a: number, b: number, dir: number): number {
    return a === b ? 0 : (a > b ? dir : -dir);
  }

  const allSelections = $derived(
    selections.filter(selection => selection.category === 'game-night')
  );

  // Every recommendation is resolved against the archive's own catalog record.
  const availableItems = $derived.by(() => allSelections.flatMap(selection => {
    const record = recordById.get(selection.uid);
    return record && record.kind === 'movie' && record.year >= MIN_RECOMMENDATION_YEAR
      ? [{ record: { ...record, recommendationReference: selection.referenceFilm, recommendationSimilarityNote: selection.similarityNote }, identity: identity(record), priority: selection.priority }]
      : [];
  }));

  const genreOptions = GAME_NIGHT_GENRES;
  const genreCounts = $derived.by(() => new Map(
    GAME_NIGHT_GENRES.map(genre => [genre,
      availableItems.filter(item => hasRelatedGenre(item.record, genre)).length
    ])
  ));

  const filteredWithoutYear = $derived.by(() => {
    const term = search.trim().toLocaleLowerCase();
    return availableItems.filter(item => {
      const record = item.record;
      if (term && ![
        record.title, record.year, record.genres, record.imdb_id || '',
        ...(record.titleAliases || [])
      ].join(' ').toLocaleLowerCase().includes(term)) return false;
      if (selectedGenres.length && !selectedGenres.every(genre =>
        hasRelatedGenre(record, genre)
      )) return false;
      if (minimumRating > 0 &&
          (record.imdb_rating == null || Number(record.imdb_rating) < minimumRating)) return false;
      if (netflixOnly && !record.netflixAvailable) return false;
      const isWatched = watchedIdentities.has(item.identity);
      const isFavorite = favoriteIdentities.has(item.identity);
      if (activeView === 'watchlist' && isWatched) return false;
      if (activeView === 'watched' && !isWatched) return false;
      if (activeView === 'favorites' && !isFavorite) return false;
      return true;
    });
  });

  const yearOptions = $derived.by(() => {
    const counts = new Map<number, number>();
    for (const item of filteredWithoutYear) {
      counts.set(item.record.year, (counts.get(item.record.year) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => yearDirection === 'desc' ? b[0] - a[0] : a[0] - b[0])
      .map(([year, count]) => ({ year, count }));
  });

  const visibleItems = $derived.by(() => {
    const list = filteredWithoutYear.filter(item =>
      selectedYear === 'all' || item.record.year === selectedYear
    );
    const dir = direction === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      if (order === 'priority') return a.priority - b.priority;
      if (order === 'date') {
        const diff = compareMetric(premiereValue(a.record), premiereValue(b.record), dir);
        return diff || a.priority - b.priority;
      }
      const av = order === 'rating'
        ? (a.record.imdb_rating == null ? null : Number(a.record.imdb_rating))
        : voteValue(a.record.imdb_votes);
      const bv = order === 'rating'
        ? (b.record.imdb_rating == null ? null : Number(b.record.imdb_rating))
        : voteValue(b.record.imdb_votes);
      if (av == null && bv != null) return 1;
      if (bv == null && av != null) return -1;
      if (av != null && bv != null) {
        const diff = compareMetric(av, bv, dir);
        if (diff) return diff;
      }
      return a.priority - b.priority;
    });
    return list;
  });

  function toggleGenre(genre: string): void {
    selectedGenres = selectedGenres.includes(genre)
      ? selectedGenres.filter(item => item !== genre)
      : [...selectedGenres, genre];
  }

  function toggleOrder(next: Order): void {
    if (order === next && next !== 'priority') {
      direction = direction === 'desc' ? 'asc' : 'desc';
    } else {
      order = next;
      direction = 'desc';
    }
  }

  function clearFilters(): void {
    selectedYear = 'all';
    selectedGenres = [];
    minimumRating = 0;
    order = 'priority';
    direction = 'desc';
    yearDirection = 'desc';
    search = '';
    displayMode = 'grid';
    netflixOnly = false;
  }

  const hasFilters = $derived(
    selectedYear !== 'all' || selectedGenres.length > 0 || minimumRating > 0 ||
    netflixOnly || !!search.trim()
  );

  const missingSelectionCount = $derived(loading ? 0 : allSelections.filter(selection => {
    const yearMatch = selection.uid.match(/-([0-9][0-9][0-9][0-9])-/);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    if (year !== null && year < MIN_RECOMMENDATION_YEAR) return false;
    const record = recordById.get(selection.uid);
    return !record || record.kind !== 'movie' || record.year < MIN_RECOMMENDATION_YEAR;
  }).length);
  const totalCount = $derived(availableItems.length);
  const watchlistCount = $derived(availableItems.filter(item =>
    !watchedIdentities.has(item.identity)
  ).length);
  const watchedCount = $derived(availableItems.filter(item =>
    watchedIdentities.has(item.identity)
  ).length);
  const favoriteCount = $derived(availableItems.filter(item =>
    favoriteIdentities.has(item.identity)
  ).length);
  const remainingRecommendationCount = $derived(
    Math.max(0, recommendationBacklogTotal - allSelections.length)
  );
  const publishedPercentage = $derived(
    recommendationBacklogTotal > 0
      ? Math.min(100, Math.round(allSelections.length / recommendationBacklogTotal * 100))
      : 100
  );
  const visibleGenres = genreOptions;
  const shelfGroups = $derived.by(() => {
    const groups = new Map<number, CatalogRecord[]>();
    for (const item of visibleItems) {
      const group = groups.get(item.record.year) || [];
      group.push(item.record);
      groups.set(item.record.year, group);
    }
    const sorted = [...groups.entries()].sort((a, b) =>
      yearDirection === 'desc' ? b[0] - a[0] : a[0] - b[0]
    );
    let offset = 0;
    return sorted.map(([year, shelfRecords]) => {
      const result = { year, records: shelfRecords, priorityOffset: offset };
      offset += shelfRecords.length;
      return result;
    });
  });
</script>

<section class="archive-shell recommendations-shell" dir="rtl" aria-labelledby="recommendations-heading">
  <div class="results-heading" id="recommendations-heading">
    <div>
      <span class="eyebrow">CINÉMA ARCHIVE · GAME NIGHT PICKS</span>
      <h1>ترشيحات خاصة</h1>
      <p>ترشيحات مرتبطة بفكرة وحبكة وأجواء فيلم Game Night: لعبة أو سهرة تتحول إلى لغز أو جريمة، أو زوجان وأصدقاء يتورطون في تحقيق كوميدي وفوضى متصاعدة — لا مجرد تشابه في النوع.</p>
      <p class="recommendations-reference">الفيلم المرجعي الثابت لكل الترشيحات: <b>Game Night (2018)</b></p>
    </div>
    <div class="result-count">
      <b>{totalCount}</b>
      <span>فيلم</span>
    </div>
  </div>

  {#if missingSelectionCount > 0}
    <p class="recommendations-data-warning" role="status">
      يوجد {missingSelectionCount} ترشيحات لم تكتمل بياناتها في كتالوج الأرشيف؛ لن نعرض لها صورًا أو معلومات بديلة غير موثقة.
    </p>
  {/if}

  <div class="year-row recommendations-year-row">
    <div class="year-label"><span>◷</span><b>سنة الإصدار · 1995+</b></div>
    <div class="year-rail" role="group" aria-label="تصفية ترشيحات الأفلام حسب سنة الإصدار">
      <button class:active={selectedYear === 'all'} class="year-pill all-years" type="button"
        aria-pressed={selectedYear === 'all'} onclick={() => selectedYear = 'all'}>
        <b>الكل</b><small>{filteredWithoutYear.length}</small>
      </button>
      {#each yearOptions as item (item.year)}
        <button class:active={selectedYear === item.year} class="year-pill" type="button"
          aria-pressed={selectedYear === item.year} onclick={() => selectedYear = item.year}>
          <b>{item.year}</b><small>{item.count}</small>
        </button>
      {/each}
    </div>
    <button class="year-direction" type="button"
      aria-label={yearDirection === 'desc' ? 'الأحدث — عكس ترتيب السنوات' : 'الأقدم — عكس ترتيب السنوات'}
      onclick={() => yearDirection = yearDirection === 'desc' ? 'asc' : 'desc'}>
      {yearDirection === 'desc' ? 'الأحدث ↓' : 'الأقدم ↑'}
    </button>
  </div>

  <section class="filter-panel recommendations-filter-panel" aria-label="تصنيف وترتيب وتقييم الترشيحات">
    <div class="filter-topline">
      <div class="filter-label"><span class="filter-mark">✦</span><b>أفلام مختارة لتشابه فكرة وأجواء Game Night</b></div>
      {#if hasFilters}
        <button class="clear-filters" type="button" onclick={clearFilters}>مسح الفلاتر ×</button>
      {/if}
    </div>

    <div class="genre-controls">
      <span class="filter-caption">الأنواع المرتبطة</span>
      <div class="genre-chips">
        {#each visibleGenres as genre (genre)}
          <button class:active={selectedGenres.includes(genre)} class="genre-chip" type="button"
            aria-pressed={selectedGenres.includes(genre)} onclick={() => toggleGenre(genre)}>
            {genre} <small class="recommendations-genre-count">{genreCounts.get(genre) || 0}</small>
          </button>
        {/each}
      </div>
    </div>

    <div class="filter-bottomline recommendations-filter-bottomline">
      <div class="filter-group sort-group">
        <span class="filter-caption">الترتيب</span>
        <div class="segmented">
          <button class:active={order === 'priority'} type="button" aria-pressed={order === 'priority'}
            onclick={() => toggleOrder('priority')}>الأقرب</button>
          <button class:active={order === 'votes'} type="button" aria-pressed={order === 'votes'}
            onclick={() => toggleOrder('votes')}>الأصوات</button>
          <button class:active={order === 'rating'} type="button" aria-pressed={order === 'rating'}
            onclick={() => toggleOrder('rating')}>التقييم</button>
          <button class:active={order === 'date'} type="button" aria-pressed={order === 'date'}
            onclick={() => toggleOrder('date')}>الأحدث</button>
        </div>
      </div>

      <div class="filter-group view-group recommendations-view-group">
        <span class="filter-caption">العرض</span>
        <div class="segmented">
          <button class:active={displayMode === 'shelves'} type="button"
            aria-pressed={displayMode === 'shelves'} onclick={() => displayMode = 'shelves'}>رفوف</button>
          <button class:active={displayMode === 'grid'} type="button"
            aria-pressed={displayMode === 'grid'} onclick={() => displayMode = 'grid'}>شبكة</button>
        </div>
      </div>

      <div class="filter-group">
        <span class="filter-caption">IMDb · الحد الأدنى</span>
        <div class="rating-filters">
          {#each [0, 6, 7, 8, 9] as number}
            <button class:active={minimumRating === number} type="button" aria-pressed={minimumRating === number}
              onclick={() => minimumRating = number}>{number === 0 ? 'الكل' : number + '+'}</button>
          {/each}
        </div>
      </div>

      <div class="watch-filters recommendations-extra-filters">
        <button class:active={netflixOnly} type="button" aria-pressed={netflixOnly}
          title="عرض أفلام Netflix الموجودة في هذه الترشيحات فقط"
          onclick={() => netflixOnly = !netflixOnly}>Netflix فقط</button>
      </div>

      <div class="filter-group recommendations-watch-group">
        <span class="filter-caption">حالة المشاهدة</span>
        <div class="segmented">
          <button type="button" class:active={activeView === 'watchlist'}
            aria-pressed={activeView === 'watchlist'} onclick={() => activeView = 'watchlist'}>
            لم أشاهدها · {watchlistCount}
          </button>
          <button type="button" class:active={activeView === 'watched'}
            aria-pressed={activeView === 'watched'} onclick={() => activeView = 'watched'}>
            شاهدتها · {watchedCount}
          </button>
          <button type="button" class:active={activeView === 'favorites'}
            aria-pressed={activeView === 'favorites'} onclick={() => activeView = 'favorites'}>
            المفضلة · {favoriteCount}
          </button>
        </div>
      </div>

      <label class="recommendations-search">
        <span aria-hidden="true">⌕</span>
        <input type="search" bind:value={search} placeholder="ابحث في أفلام الترشيحات…"
          aria-label="البحث في أفلام الترشيحات" autocomplete="off" />
      </label>
    </div>
  </section>

  <div class="results-heading recommendations-results-heading">
    <div>
      <span class="eyebrow">YOUR NEXT MOVIE</span>
      <h2>أفلام بنفس أجواء Game Night</h2>
      <p>{order === 'priority' ? 'مرتبة حسب الأقرب لأجواء Game Night' :
        order === 'votes' ? 'مرتبة حسب عدد أصوات IMDb' :
        order === 'rating' ? 'مرتبة حسب تقييم IMDb' : 'مرتبة حسب تاريخ الإصدار'}
        {selectedYear !== 'all' ? ' · ' + selectedYear : ''}
        {selectedGenres.length ? ' · ' + selectedGenres.join('، ') : ''}</p>
    </div>
    <div class="result-count"><b>{visibleItems.length}</b><span>فيلم</span></div>
  </div>

  {#if loading}
    <div class="results-grid results-loading-grid" aria-label="جارٍ تحميل الترشيحات من كتالوج الأرشيف">
      {#each Array.from({ length: 10 }, (_, index) => index) as placeholder (placeholder)}
        <div class="results-loading-card">
          <div class="results-loading-poster"></div>
          <div class="results-loading-line"></div>
          <div class="results-loading-line short"></div>
        </div>
      {/each}
    </div>
  {:else if visibleItems.length}
    {#if displayMode === 'shelves'}
      <div class="shelves-list recommendations-shelves">
        {#each shelfGroups as shelf (shelf.year)}
          <Shelf
            year={shelf.year}
            records={shelf.records}
            priorityOffset={shelf.priorityOffset}
            {favorites}
            {watched}
            onFavorite={onFavorite}
            onWatched={onWatched}
            onStory={onStory}
            onSelectYear={(nextYear) => selectedYear = nextYear}
          />
        {/each}
      </div>
    {:else}
      <div class="results-grid recommendations-grid">
        {#each visibleItems as item, index (item.record.uid)}
          <PosterCard
            record={item.record}
            index={index}
            position={index + 1}
            favorite={favoriteIdentities.has(item.identity)}
            watched={watchedIdentities.has(item.identity)}
            sectionActive={true}
            onFavorite={() => onFavorite(item.record)}
            onWatched={() => onWatched(item.record)}
            onStory={() => onStory(item.record)}
          />
        {/each}
      </div>
    {/if}
  {:else}
    <div class="empty-state">
      <b>{!records.length ? 'جارٍ تحميل بيانات الأرشيف' :
        activeView === 'watchlist' ? 'لا توجد أفلام متبقية في قائمة المشاهدة'
        : activeView === 'watched' ? 'لم تعلّم أي فيلم كمشاهَد بعد'
        : 'لا توجد أفلام في المفضلة ضمن هذه الترشيحات'}</b>
      <p>{!records.length ? 'سيتم عرض البطاقات فور اكتمال تحميل الكتالوج.' :
        'غيّر السنة أو التصنيفات أو حد التقييم أو حالة المشاهدة.'}</p>
      {#if hasFilters}
        <button type="button" onclick={clearFilters}>مسح كل الفلاتر</button>
      {/if}
    </div>
  {/if}

  {#if !loading}
    <section class="recommendations-more" aria-label="إضافة دفعة ترشيحات جديدة">
      <div class="recommendations-more-copy">
        <span class="eyebrow">MORE GAME NIGHT PICKS</span>
        <b>وسّع قائمة الترشيحات كل مرة</b>
        {#if remainingRecommendationCount > 0}
          <p>تم إدراج {allSelections.length} من {recommendationBacklogTotal} فيلمًا. مرجع التشابه ثابت: Game Night (2018). عند الضغط، يضيف الموقع الدفعة التالية بعد تدقيق القصة وIMDb، ويجهز صورها وتفاصيلها بنفس نظام الأرشيف.</p>
        {:else}
          <p>استهلكت كل الترشيحات الموجودة حاليًا. عند الضغط، يبحث الموقع في توصيات Game Night والأفلام المشابهة، ثم يراجع صلة كل قصة قبل الاعتماد. مرجع كل فيلم هو Game Night (2018)، مع شرط 1995 فما بعد وIMDb 6.0+ و50,000 صوت على الأقل ومنع التكرار.</p>
        {/if}
        <div class="recommendations-progress" role="progressbar"
          aria-valuenow={publishedPercentage} aria-valuemin="0" aria-valuemax="100"
          aria-label="نسبة إضافة قائمة الترشيحات الحالية">
          <span style={'width: ' + publishedPercentage + '%'}></span>
        </div>
      </div>
      <button class="recommendations-add-batch" type="button"
        disabled={addBatchBusy}
        aria-busy={addBatchBusy}
        onclick={() => onAddBatch(recommendationBatchSize)}>
        {#if addBatchBusy}
          <span class="recommendations-batch-spinner" aria-hidden="true"></span>
          جارٍ تجهيز الدفعة في الخلفية…
        {:else}
          <b>{ownerCanAdd ? 'إضافة 40 ترشيحًا جديدًا' : 'تفعيل المالك وإضافة دفعة'}</b>
          <small>دفعة جديدة · 1995+ · IMDb 6.0+ · 50 ألف صوت+</small>
        {/if}
      </button>
    </section>
  {/if}
</section>

<style>
  .recommendations-shell { padding-top: 23px; }
  .recommendations-year-row {
    width: 100%;
    min-height: 58px;
    margin: 0 0 12px;
    padding: 0 12px;
    border: 1px solid #292e39;
    border-radius: 11px;
    background: linear-gradient(145deg, rgba(22,26,35,.96), rgba(16,19,27,.98));
  }
  .recommendations-filter-panel { margin-bottom: 17px; }
  .recommendations-filter-bottomline {
    align-items: end;
    justify-content: space-between;
    gap: 11px 18px;
  }
  .recommendations-watch-group { flex-wrap: wrap; }
  .recommendations-watch-group .segmented { flex-wrap: wrap; }
  .recommendations-search {
    min-width: 200px;
    max-width: 310px;
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border: 1px solid #303642;
    border-radius: 8px;
    background: #11151d;
    color: #c8a66d;
  }
  .recommendations-search input {
    width: 100%;
    min-width: 0;
    height: 35px;
    border: 0;
    outline: 0;
    background: transparent;
    color: #eef0f4;
    font: inherit;
    font-size: 11px;
  }
  .recommendations-results-heading { margin-top: 7px; }
  .recommendations-results-heading h2 { margin: 3px 0; font-size: 17px; color: #f0eef2; }
  .recommendations-grid { gap: 24px 17px; }
  .recommendations-more {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    margin: 34px 0 18px;
    padding: 18px 20px;
    border: 1px solid #343b47;
    border-radius: 12px;
    background: linear-gradient(135deg, #171c25, #11151d);
  }
  .recommendations-more-copy { min-width: 0; flex: 1; }
  .recommendations-more-copy b { display: block; margin: 5px 0; color: #f2edf0; font-size: 15px; }
  .recommendations-more-copy p { max-width: 680px; margin: 0; color: #aeb5c0; font-size: 11px; line-height: 1.8; }
  .recommendations-progress {
    height: 5px;
    max-width: 520px;
    margin-top: 12px;
    overflow: hidden;
    border-radius: 99px;
    background: #303642;
  }
  .recommendations-progress span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #b68b4a, #e0bd7b);
    transition: width .25s ease;
  }
  .recommendations-add-batch {
    min-width: 185px;
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 11px 16px;
    border: 1px solid #b28b53;
    border-radius: 8px;
    background: #251e17;
    color: #f2d6a0;
    cursor: pointer;
    font: inherit;
  }
  .recommendations-add-batch b { font-size: 12px; }
  .recommendations-add-batch small { color: #c4ae8b; font-size: 10px; }
  .recommendations-add-batch:disabled { opacity: .65; cursor: wait; }
  .recommendations-batch-spinner {
    width: 17px; height: 17px;
    border: 2px solid #6c5c46;
    border-top-color: #e0bd7b;
    border-radius: 50%;
    animation: recommendations-spin .7s linear infinite;
  }
  @keyframes recommendations-spin { to { transform: rotate(360deg); } }
  @media(max-width:760px) {
    .recommendations-shell { padding-top: 12px; }
    .recommendations-search { max-width: none; }
    .recommendations-filter-bottomline .segmented { flex-wrap: wrap; }
    .recommendations-year-row { min-height: 52px; gap: 8px; padding-inline: 8px; }
    .recommendations-year-row .year-label { gap: 4px; font-size: 10px; }
    .recommendations-year-row .year-pill { min-width: 52px; }
    .recommendations-year-row .year-direction { min-width: 62px; padding-inline: 5px; }
    .recommendations-filter-bottomline { align-items: stretch; }
    .recommendations-filter-bottomline > .filter-group,
    .recommendations-filter-bottomline > label { width: 100%; max-width: none; }
    .recommendations-filter-bottomline .filter-caption { min-width: 94px; }
    .recommendations-watch-group .segmented { flex: 1; }
    .recommendations-watch-group .segmented button { flex: 1; }
    .recommendations-view-group { flex-wrap: wrap; }
    .recommendations-extra-filters { margin-inline-start: 0; }
    .recommendations-extra-filters button { min-height: 32px; padding: 3px 10px; font-size: 11px; }

    .recommendations-more { align-items: stretch; flex-direction: column; padding: 15px; }
    .recommendations-add-batch { width: 100%; }
  }
</style>
