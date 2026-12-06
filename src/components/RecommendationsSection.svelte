<script lang="ts">
  import PosterCard from './PosterCard.svelte';
  import type { CatalogRecord } from '../lib/types';

  type Category = 'game-night' | 'crime-action' | 'mystery-dark';
  type View = 'watchlist' | 'watched' | 'favorites';
  type Selection = { uid: string; category: Category };

  interface Props {
    loading: boolean;
    records: CatalogRecord[];
    favorites: string[];
    watched: string[];
    workIdentityById: Record<string, string>;
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let {
    loading, records, favorites, watched, workIdentityById,
    onFavorite, onWatched, onStory
  }: Props = $props();

  // This file intentionally stores only stable IDs and category membership.
  // Posters, ratings, votes, genres, story, credits and awards all come from
  // the exact same live catalogue records used by every other archive section.
  const selections: Selection[] = [
    { uid: 'ca-archive-movie-2016-the-nice-guys', category: 'game-night' },
    { uid: 'ca-archive-movie-2018-tag', category: 'game-night' },
    { uid: 'ca-archive-movie-2014-22-jump-street', category: 'crime-action' },
    { uid: 'ca-archive-movie-2022-bullet-train', category: 'crime-action' },
    { uid: 'ca-archive-movie-2019-the-gentlemen', category: 'crime-action' },
    { uid: 'ca-archive-movie-2017-the-hitman-s-bodyguard', category: 'crime-action' },
    { uid: 'ca-archive-movie-2016-central-intelligence', category: 'crime-action' },
    { uid: 'ca-archive-movie-2013-we-re-the-millers', category: 'crime-action' },
    { uid: 'ca-archive-movie-2021-free-guy', category: 'crime-action' },
    { uid: 'ca-archive-movie-2020-bad-boys-for-life', category: 'crime-action' },
    { uid: 'ca-archive-movie-2019-knives-out', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2022-glass-onion-a-knives-out-mystery', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2018-a-simple-favor', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2019-ready-or-not', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2022-the-menu', category: 'mystery-dark' },
    { uid: 'ca-netflix-movie-2019-murder-mystery', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2020-palm-springs', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2016-the-invisible-guest', category: 'mystery-dark' },
    { uid: 'ca-popularity-movie-2014-wild-tales-community', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2015-the-man-from-u-n-c-l-e', category: 'game-night' },
    { uid: 'ca-archive-movie-2022-the-lost-city', category: 'game-night' },
    { uid: 'ca-archive-movie-2014-the-grand-budapest-hotel', category: 'game-night' },
    { uid: 'ca-archive-movie-2014-kingsman-the-secret-service', category: 'crime-action' },
    { uid: 'ca-archive-movie-2017-baby-driver', category: 'crime-action' },
    { uid: 'ca-archive-movie-2016-war-dogs', category: 'crime-action' },
    { uid: 'ca-archive-movie-2013-the-wolf-of-wall-street', category: 'crime-action' },
    { uid: 'ca-archive-movie-2016-deadpool', category: 'crime-action' },
    { uid: 'ca-archive-movie-2018-deadpool-2', category: 'crime-action' },
    { uid: 'ca-archive-movie-2018-blackkklansman', category: 'crime-action' },
    { uid: 'ca-archive-movie-2018-ocean-s-eight', category: 'crime-action' },
    { uid: 'ca-archive-movie-2013-american-hustle', category: 'crime-action' },
    { uid: 'ca-archive-movie-2017-american-made', category: 'crime-action' },
    { uid: 'ca-archive-movie-2021-red-notice', category: 'crime-action' },
    { uid: 'ca-netflix-movie-2020-spenser-confidential', category: 'crime-action' },
    { uid: 'ca-archive-movie-2019-parasite', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2014-gone-girl', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2017-get-out', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2018-searching', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2013-coherence', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2015-the-gift', category: 'mystery-dark' },
    { uid: 'ca-popularity-movie-2012-the-body-community', category: 'mystery-dark' },
    { uid: 'ca-popularity-movie-2003-oldboy-community', category: 'mystery-dark' },
    { uid: 'ca-popularity-movie-2000-nine-queens-community', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2023-anatomy-of-a-fall', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2015-the-hateful-eight', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2013-prisoners', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2014-nightcrawler', category: 'mystery-dark' },
    { uid: 'ca-popularity-movie-2008-the-chaser-community', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2013-now-you-see-me', category: 'mystery-dark' },
    { uid: 'ca-archive-movie-2020-i-care-a-lot', category: 'mystery-dark' },
    { uid: 'ca-popularity-movie-2017-forgotten-community', category: 'mystery-dark' },
    { uid: 'ca-popularity-movie-2007-timecrimes-community', category: 'mystery-dark' }
  ];

  const categoryLabels: Record<Category, string> = {
    'game-night': 'الأقرب إلى Game Night',
    'crime-action': 'جريمة وأكشن وكوميديا',
    'mystery-dark': 'غموض وتويستات وتشويق داكن وكوميديا سوداء'
  };

  let activeCategory = $state<'all' | Category>('all');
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

  const availableItems = $derived.by(() => selections.flatMap(selection => {
    const record = recordById.get(selection.uid);
    return record && record.kind === 'movie'
      ? [{ record, category: selection.category, identity: identity(record) }]
      : [];
  }));

  const visibleItems = $derived.by(() => {
    const term = search.trim().toLocaleLowerCase();
    return availableItems.filter(item => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (term && ![
        item.record.title, item.record.year, item.record.genres, item.record.imdb_id || ''
      ].join(' ').toLocaleLowerCase().includes(term)) return false;
      const isWatched = watchedIdentities.has(item.identity);
      const isFavorite = favoriteIdentities.has(item.identity);
      if (activeView === 'watchlist') return !isWatched;
      if (activeView === 'watched') return isWatched;
      return isFavorite;
    }).sort((a, b) =>
      (Number(b.record.imdb_rating) || 0) - (Number(a.record.imdb_rating) || 0) ||
      a.record.title.localeCompare(b.record.title)
    );
  });

  const missingSelectionCount = $derived(
    loading ? 0 : Math.max(0, selections.length - availableItems.length)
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
</script>

<section class="archive-shell recommendations-shell" dir="rtl" aria-labelledby="recommendations-heading">
  <div class="results-heading" id="recommendations-heading">
    <div>
      <span class="eyebrow">CINÉMA ARCHIVE · PERSONAL PICKS</span>
      <h1>ترشيحات خاصة</h1>
      <p>قائمة أفلام فقط — كل التفاصيل والصور والقصص من بيانات الأرشيف الأصلية.</p>
    </div>
    <div class="result-count">
      <b>{availableItems.length}</b>
      <span>فيلم</span>
    </div>
  </div>

  {#if missingSelectionCount > 0}
    <p class="recommendations-data-warning" role="status">
      يوجد {missingSelectionCount} ترشيحات غير متاحة في كتالوج الأرشيف الحالي؛ لم يتم استبدالها ببيانات أو صور خارجية.
    </p>
  {/if}

  <section class="filter-panel" aria-label="تصفية الترشيحات">
    <div class="filter-topline">
      <div class="filter-label"><span class="filter-mark">✦</span><b>فئات الترشيحات</b></div>
    </div>
    <div class="genre-chips recommendations-categories" role="group" aria-label="فئات الترشيحات">
      <button type="button" class="genre-chip" class:active={activeCategory === 'all'}
        aria-pressed={activeCategory === 'all'} onclick={() => activeCategory = 'all'}>كل الفئات</button>
      <button type="button" class="genre-chip" class:active={activeCategory === 'game-night'}
        aria-pressed={activeCategory === 'game-night'} onclick={() => activeCategory = 'game-night'}>الأقرب إلى Game Night</button>
      <button type="button" class="genre-chip" class:active={activeCategory === 'crime-action'}
        aria-pressed={activeCategory === 'crime-action'} onclick={() => activeCategory = 'crime-action'}>جريمة وأكشن وكوميديا</button>
      <button type="button" class="genre-chip" class:active={activeCategory === 'mystery-dark'}
        aria-pressed={activeCategory === 'mystery-dark'} onclick={() => activeCategory = 'mystery-dark'}>غموض وتويستات وتشويق داكن وكوميديا سوداء</button>
    </div>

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
      <h2>{activeCategory === 'all' ? 'كل الترشيحات' : categoryLabels[activeCategory]}</h2>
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
        'غيّر الفئة أو حالة المشاهدة، أو أزل البحث الحالي.'}</p>
      {#if search}
        <button type="button" onclick={() => search = ''}>مسح البحث</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .recommendations-shell { padding-top: 23px; }
  .recommendations-categories { margin-top: 2px; }
  .recommendations-data-warning {
    margin: 0 0 12px;
    padding: 9px 12px;
    border: 1px solid #55452f;
    border-radius: 8px;
    background: #17140f;
    color: #d4b77f;
    font-size: 11px;
  }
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
  @media(max-width:760px) {
    .recommendations-shell { padding-top: 12px; }
    .recommendations-tools { align-items: stretch; }
    .recommendations-search { max-width: none; }
    .recommendations-tools .filter-group { width: 100%; }
    .recommendations-tools .segmented { flex-wrap: wrap; }
  }
</style>
