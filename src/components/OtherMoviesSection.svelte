<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  type Order = 'year' | 'rating' | 'votes';

  interface Props {
    loading: boolean;
    records: CatalogRecord[];
    favorites: string[];
    watched: string[];
    workIdentityById: Record<string, string>;
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
    onBack: () => void;
  }

  let {
    loading, records, favorites, watched, workIdentityById,
    onFavorite, onWatched, onStory, onBack
  }: Props = $props();

  let search = $state('');
  let selectedYear = $state<number | 'all'>('all');
  let order = $state<Order>('year');
  let direction = $state<'asc' | 'desc'>('desc');

  const movies = $derived.by(() => records.filter(record =>
    record.kind === 'movie' && record.catalogSection === 'other-movies'
  ));

  function identity(record: CatalogRecord): string {
    return workIdentityById[record.uid] || record.workIdentity ||
      record.kind + '|' + record.title.toLocaleLowerCase() + '|' + record.year;
  }

  function parseVotes(value: unknown): number {
    const raw = String(value ?? '').trim().replace(/,/g, '');
    const match = raw.match(/^([0-9]+(?:\.[0-9]+)?)\s*([KMB])?$/i);
    if (!match) return 0;
    const scale = ({ K: 1_000, M: 1_000_000, B: 1_000_000_000 } as Record<string, number>)[
      String(match[2] || '').toUpperCase()
    ] || 1;
    return Math.round(Number(match[1]) * scale);
  }

  function rankValue(record: CatalogRecord): number {
    return Number.isFinite(Number(record.rank)) ? Number(record.rank) : Number.MAX_SAFE_INTEGER;
  }

  const favoriteIdentities = $derived(new Set(
    favorites.map(id => workIdentityById[id] || id)
  ));
  const watchedIdentities = $derived(new Set(
    watched.map(id => workIdentityById[id] || id)
  ));

  const searchedMovies = $derived.by(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return movies;
    return movies.filter(record => [
      record.title,
      record.year,
      record.original_title || '',
      record.imdb_id || '',
      record.genres || '',
      ...(Array.isArray(record.titleAliases) ? record.titleAliases : [])
    ].join(' ').toLocaleLowerCase().includes(term));
  });

  const yearOptions = $derived.by(() => {
    const counts = new Map<number, number>();
    for (const record of searchedMovies) {
      counts.set(record.year, (counts.get(record.year) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([year, count]) => ({ year, count }));
  });

  const visibleMovies = $derived.by(() => {
    const list = searchedMovies.filter(record =>
      selectedYear === 'all' || record.year === selectedYear
    );
    const dir = direction === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      if (order === 'year') {
        const yearDiff = (a.year - b.year) * dir;
        return yearDiff || rankValue(a) - rankValue(b) ||
          a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
      }

      const av = order === 'rating'
        ? (a.imdb_rating == null ? null : Number(a.imdb_rating))
        : parseVotes(a.imdb_votes);
      const bv = order === 'rating'
        ? (b.imdb_rating == null ? null : Number(b.imdb_rating))
        : parseVotes(b.imdb_votes);

      if (av == null && bv != null) return 1;
      if (bv == null && av != null) return -1;
      if (av != null && bv != null && av !== bv) return (av - bv) * dir;
      return (b.year - a.year) || rankValue(a) - rankValue(b) ||
        a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
    });
    return list;
  });
</script>

<section class="archive-shell other-movies-shell" dir="rtl" aria-labelledby="other-movies-heading">
  <div class="results-heading">
    <div>
      <span class="eyebrow">CINÉMA ARCHIVE · OTHER MOVIES</span>
      <h1 id="other-movies-heading">أفلام أخرى</h1>
      <p>أفلام إضافية خارج قائمة الأرشيف الأساسي. هذه قائمة مستقلة؛ الأفلام هنا لا تُضاف مرة أخرى إلى قسم «الأفلام».</p>
    </div>
    <div class="other-movies-heading-actions">
      <div class="result-count"><b>{movies.length}</b><span>فيلم في القسم</span></div>
      <button type="button" class="other-movies-back" onclick={onBack}>العودة للأرشيف</button>
    </div>
  </div>

  <section class="filter-panel other-movies-filter" aria-label="البحث وترتيب أفلام أخرى">
    <label class="other-movies-search">
      <span aria-hidden="true">⌕</span>
      <input type="search" bind:value={search}
        placeholder="ابحث باسم الفيلم أو السنة أو التصنيف…"
        aria-label="البحث في أفلام أخرى" autocomplete="off" />
      {#if search}
        <button class="clear-search" type="button" aria-label="مسح البحث" onclick={() => search = ''}>×</button>
      {/if}
    </label>

    <div class="other-movies-toolbar">
      <label class="other-movies-order">
        <span>ترتيب حسب</span>
        <select bind:value={order} aria-label="ترتيب الأفلام">
          <option value="year">سنة الإصدار</option>
          <option value="rating">تقييم IMDb</option>
          <option value="votes">عدد الأصوات</option>
        </select>
      </label>
      <button type="button" class="other-movies-direction"
        onclick={() => direction = direction === 'desc' ? 'asc' : 'desc'}>
        {direction === 'desc' ? 'تنازلي ↓' : 'تصاعدي ↑'}
      </button>
      <span class="other-movies-filter-count">{visibleMovies.length} من {movies.length} فيلم</span>
    </div>
  </section>

  {#if !loading && movies.length}
    <div class="other-movies-year-rail" role="group" aria-label="تصفية أفلام أخرى حسب السنة">
      <button class:active={selectedYear === 'all'} type="button"
        onclick={() => selectedYear = 'all'}>
        كل السنوات <small>{searchedMovies.length}</small>
      </button>
      {#each yearOptions as item (item.year)}
        <button class:active={selectedYear === item.year} type="button"
          aria-pressed={selectedYear === item.year}
          onclick={() => selectedYear = item.year}>
          {item.year} <small>{item.count}</small>
        </button>
      {/each}
    </div>
  {/if}

  {#if loading}
    <div class="other-movies-empty" role="status">جارٍ تحميل أفلام القسم…</div>
  {:else if visibleMovies.length}
    <div class="results-heading other-movies-results-heading">
      <div>
        <span class="eyebrow">INDEPENDENT COLLECTION</span>
        <h2>{selectedYear === 'all' ? 'كل أفلام أخرى' : 'أفلام ' + selectedYear}</h2>
      </div>
      <div class="result-count"><b>{visibleMovies.length}</b><span>فيلم ظاهر</span></div>
    </div>
    <div class="other-movies-grid">
      {#each visibleMovies as record, index (record.uid)}
        <PosterCard
          {record}
          {index}
          position={index + 1}
          favorite={favoriteIdentities.has(identity(record))}
          watched={watchedIdentities.has(identity(record))}
          sectionActive={true}
          onFavorite={() => onFavorite(record)}
          onWatched={() => onWatched(record)}
          onStory={() => onStory(record)}
        />
      {/each}
    </div>
  {:else if movies.length}
    <div class="other-movies-empty">
      <b>لا توجد نتائج مطابقة.</b>
      <p>جرّب اسمًا آخر أو غيّر السنة المختارة.</p>
      <button type="button" onclick={() => { search = ''; selectedYear = 'all'; }}>عرض كل الأفلام</button>
    </div>
  {:else}
    <div class="other-movies-empty">
      <b>لم يتم تحميل أفلام هذا القسم.</b>
      <p>الكتالوج لا يحتوي حاليًا على سجلات مصنفة ضمن «أفلام أخرى».</p>
    </div>
  {/if}
</section>

<style>
  .other-movies-shell { padding-bottom:56px; }
  .other-movies-heading-actions {
    display:flex; align-items:center; justify-content:flex-end; gap:12px; flex-wrap:wrap;
  }
  .other-movies-back, .other-movies-direction, .other-movies-empty button {
    border:1px solid var(--line,rgba(255,255,255,.14)); border-radius:10px;
    background:rgba(255,255,255,.045); color:inherit; padding:10px 14px;
    font:inherit; cursor:pointer;
  }
  .other-movies-filter { margin-block:18px 14px; }
  .other-movies-search {
    display:flex; align-items:center; gap:10px; min-height:48px;
    border:1px solid var(--line,rgba(255,255,255,.14)); border-radius:12px;
    background:rgba(0,0,0,.18); padding:0 14px;
  }
  .other-movies-search > span { color:var(--muted,#aaa); font-size:22px; }
  .other-movies-search input {
    width:100%; min-width:0; border:0; outline:0; background:transparent;
    color:inherit; font:inherit; padding:12px 0;
  }
  .clear-search { border:0; background:transparent; color:var(--muted,#aaa); font:inherit; font-size:22px; cursor:pointer; }
  .other-movies-toolbar {
    display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-top:14px;
  }
  .other-movies-order { display:flex; align-items:center; gap:9px; color:var(--muted,#aaa); font-size:13px; }
  .other-movies-order select {
    border:1px solid var(--line,rgba(255,255,255,.14)); border-radius:9px;
    background:#17181d; color:inherit; padding:9px 12px; font:inherit;
  }
  .other-movies-filter-count { margin-inline-start:auto; color:var(--muted,#aaa); font-size:12px; }
  .other-movies-year-rail {
    display:flex; gap:7px; overflow-x:auto; padding:7px 2px 12px;
    scrollbar-width:thin; overscroll-behavior-inline:contain;
  }
  .other-movies-year-rail button {
    display:flex; align-items:center; gap:7px; flex:0 0 auto;
    border:1px solid var(--line,rgba(255,255,255,.12)); border-radius:9px;
    background:rgba(255,255,255,.035); color:inherit; padding:8px 11px;
    font:inherit; font-size:12px; cursor:pointer;
  }
  .other-movies-year-rail button.active {
    border-color:rgba(211,170,91,.65); background:rgba(211,170,91,.12); color:#e6c17e;
  }
  .other-movies-year-rail small { color:var(--muted,#aaa); font-size:10px; }
  .other-movies-results-heading { margin-top:18px; }
  .other-movies-grid {
    display:grid; grid-template-columns:repeat(auto-fill,minmax(170px,1fr));
    gap:20px 14px; align-items:start;
  }
  .other-movies-empty {
    border:1px solid var(--line,rgba(255,255,255,.12)); border-radius:14px;
    background:rgba(255,255,255,.025); padding:24px; text-align:center; margin-block:18px;
  }
  .other-movies-empty b { display:block; margin-bottom:8px; }
  .other-movies-empty p { color:var(--muted,#aaa); margin:0 0 14px; line-height:1.8; }
  @media (max-width:560px) {
    .other-movies-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px 10px; }
    .other-movies-heading-actions { justify-content:flex-start; }
  }
</style>
