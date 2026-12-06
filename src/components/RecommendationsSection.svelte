<script lang="ts">
  import PosterCard from './PosterCard.svelte';
  import type { CatalogRecord } from '../lib/types';
  import {
    curatedRecommendations, recommendationBacklogTotal, recommendationBatchSize
  } from '../lib/recommendations.generated';

  type View = 'watchlist' | 'watched' | 'favorites';
  type Selection = { uid: string; category: 'game-night'; priority: number };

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

  // The shortlist contains stable IDs only. Every displayed field still comes
  // from the same canonical archive records, poster manifest and synopsis data.
  const selections: Selection[] = curatedRecommendations;
  let activeView = $state<View>('watchlist');
  let search = $state('');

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

  // Until the new import commits, show only already-confirmed Game Night picks.
  // The import replaces this short interim set with the complete 120-film order.
  const allSelections = $derived(selections.filter(selection => selection.category === 'game-night'));

  const availableItems = $derived.by(() => allSelections.flatMap(selection => {
    const record = recordById.get(selection.uid);
    return record && record.kind === 'movie'
      ? [{ record, identity: identity(record), priority: selection.priority }]
      : [];
  }));

  const visibleItems = $derived.by(() => {
    const term = search.trim().toLocaleLowerCase();
    return availableItems.filter(item => {
      if (term && ![
        item.record.title, item.record.year, item.record.genres, item.record.imdb_id || ''
      ].join(' ').toLocaleLowerCase().includes(term)) return false;
      const isWatched = watchedIdentities.has(item.identity);
      const isFavorite = favoriteIdentities.has(item.identity);
      if (activeView === 'watchlist') return !isWatched;
      if (activeView === 'watched') return isWatched;
      return isFavorite;
    }).sort((a, b) => a.priority - b.priority);
  });

  const missingSelectionCount = $derived(
    loading ? 0 : Math.max(0, allSelections.length - availableItems.length)
  );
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
</script>

<section class="archive-shell recommendations-shell" dir="rtl" aria-labelledby="recommendations-heading">
  <div class="results-heading" id="recommendations-heading">
    <div>
      <span class="eyebrow">CINÉMA ARCHIVE · GAME NIGHT PICKS</span>
      <h1>ترشيحات خاصة</h1>
      <p>قائمة واحدة مرتبة حسب القرب من أجواء Game Night: ألغاز وجريمة وكوميديا ومجموعات أصدقاء ومواقف بتخرج عن السيطرة.</p>
    </div>
    <div class="result-count">
      <b>{availableItems.length}</b>
      <span>فيلم</span>
    </div>
  </div>

  {#if missingSelectionCount > 0}
    <p class="recommendations-data-warning" role="status">
      يوجد {missingSelectionCount} ترشيحات لم تكتمل بياناتها في كتالوج الأرشيف؛ لن نعرض لها صورًا أو معلومات بديلة غير موثقة.
    </p>
  {/if}

  <section class="filter-panel" aria-label="تصفية الترشيحات">
    <div class="filter-bottomline recommendations-tools">
      <div class="filter-group">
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
      <p>{activeView === 'watchlist' ? 'الأفلام التي لم تعلّمها كمشاهَدة بعد'
        : activeView === 'watched' ? 'أعمالك التي علّمتها كمشاهَدة'
        : 'أفلام الترشيحات التي أضفتها إلى مفضلتك'}</p>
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
  {:else}
    <div class="empty-state">
      <b>{!records.length ? 'جارٍ تحميل بيانات الأرشيف' :
        activeView === 'watchlist' ? 'لا توجد أفلام متبقية في قائمة المشاهدة'
        : activeView === 'watched' ? 'لم تعلّم أي فيلم كمشاهَد بعد'
        : 'لا توجد أفلام في المفضلة ضمن هذه الترشيحات'}</b>
      <p>{!records.length ? 'سيتم عرض البطاقات فور اكتمال تحميل الكتالوج.' :
        'غيّر حالة المشاهدة أو أزل البحث الحالي.'}</p>
      {#if search}
        <button type="button" onclick={() => search = ''}>مسح البحث</button>
      {/if}
    </div>
  {/if}

  {#if !loading && remainingRecommendationCount > 0}
    <section class="recommendations-more" aria-label="إضافة دفعة الترشيحات التالية">
      <div class="recommendations-more-copy">
        <span class="eyebrow">MORE GAME NIGHT PICKS</span>
        <b>القائمة بتتوسع على دفعات</b>
        <p>تم نشر {allSelections.length} من {recommendationBacklogTotal} فيلمًا. الدفعة التالية تُضاف للأرشيف في الخلفية مع مطابقة الهوية والصورة والتفاصيل، من غير إعادة معالجة الأعمال السابقة.</p>
        <div class="recommendations-progress" role="progressbar"
          aria-valuenow={publishedPercentage} aria-valuemin="0" aria-valuemax="100"
          aria-label="نسبة نشر قائمة الترشيحات">
          <span style={'width: ' + publishedPercentage + '%'}></span>
        </div>
      </div>
      <button class="recommendations-add-batch" type="button"
        disabled={addBatchBusy}
        aria-busy={addBatchBusy}
        onclick={() => onAddBatch(Math.min(recommendationBatchSize, remainingRecommendationCount))}>
        {#if addBatchBusy}
          <span class="recommendations-batch-spinner" aria-hidden="true"></span>
          جارٍ تجهيز الدفعة في الخلفية…
        {:else}
          <b>{ownerCanAdd ? 'إضافة الدفعة التالية' : 'تفعيل المالك وإضافة الدفعة'}</b>
          <small>{Math.min(recommendationBatchSize, remainingRecommendationCount)} فيلم جديد</small>
        {/if}
      </button>
    </section>
  {/if}
</section>

<style>
  .recommendations-shell { padding-top: 23px; }
  .recommendations-tools {
    align-items: end;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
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
    .recommendations-tools { align-items: stretch; }
    .recommendations-search { max-width: none; }
    .recommendations-tools .filter-group { width: 100%; }
    .recommendations-tools .segmented { flex-wrap: wrap; }
    .recommendations-more { align-items: stretch; flex-direction: column; padding: 15px; }
    .recommendations-add-batch { width: 100%; }
  }
</style>
