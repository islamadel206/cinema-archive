<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    records: CatalogRecord[];
    activeYear?: number | 'all';
    sectionActive?: boolean;
    retainHiddenYears?: boolean;
    prewarmYears?: number[];
    favorites: string[];
    watched: string[];
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let {
    records, activeYear = 'all', sectionActive = true, retainHiddenYears = false,
    prewarmYears = [], favorites, watched, onFavorite, onWatched, onStory
  }: Props = $props();

  // Keep the first screen substantial, then add cards before they approach the
  // viewport. The catalog itself remains complete and searchable in memory.
  const INITIAL_GRID_BATCH_SIZE = 56;
  const NEXT_GRID_BATCH_SIZE = 42;
  const YEAR_PREWARM_BATCH_SIZE = 12;

  let allLoadedCount = $state(INITIAL_GRID_BATCH_SIZE);
  let yearLoadedCounts = $state<Record<string, number>>({});
  let loadSentinel = $state<HTMLDivElement | undefined>(undefined);
  let observerUnavailable = $state(false);
  let loadingMore = false;

  const activeCandidates = $derived(
    retainHiddenYears && activeYear !== 'all'
      ? records.filter(record => record.year === activeYear)
      : records
  );
  const activeScope = $derived(
    retainHiddenYears && activeYear !== 'all' ? String(activeYear) : 'all'
  );
  const activeLoadedCount = $derived(
    activeScope === 'all'
      ? allLoadedCount
      : (yearLoadedCounts[activeScope] ?? INITIAL_GRID_BATCH_SIZE)
  );
  const activeLoadedRecords = $derived(activeCandidates.slice(0, activeLoadedCount));
  const activeIds = $derived(new Set(activeLoadedRecords.map(record => record.uid)));
  const orderById = $derived(
    new Map(records.map((record, index) => [record.uid, index]))
  );
  const activePositionById = $derived(
    new Map(activeCandidates.map((record, index) => [record.uid, index + 1]))
  );
  const renderRecords = $derived.by(() => {
    const unique = new Map<string, CatalogRecord>();
    // Retain the globally ranked slice even while a year is selected. Returning
    // to "all" therefore reuses the same already-created cards and image nodes.
    for (const record of records.slice(0, allLoadedCount)) unique.set(record.uid, record);
    for (const record of activeLoadedRecords) unique.set(record.uid, record);

    if (retainHiddenYears) {
      const retainedCounts = new Map<number, number>();
      for (const [rawYear, count] of Object.entries(yearLoadedCounts)) {
        const value = Number(rawYear);
        if (Number.isInteger(value) && count > 0) retainedCounts.set(value, count);
      }
      for (const value of prewarmYears) {
        if (!retainedCounts.has(value)) retainedCounts.set(value, YEAR_PREWARM_BATCH_SIZE);
      }
      for (const [targetYear, limit] of retainedCounts) {
        let added = 0;
        for (const record of records) {
          if (record.year !== targetYear) continue;
          unique.set(record.uid, record);
          added++;
          if (added >= limit) break;
        }
      }
    }

    return [...unique.values()].sort((a, b) =>
      (orderById.get(a.uid) ?? Number.MAX_SAFE_INTEGER) -
      (orderById.get(b.uid) ?? Number.MAX_SAFE_INTEGER)
    );
  });
  const hasMore = $derived(activeLoadedCount < activeCandidates.length);

  const yearGroups = $derived.by(() => {
    const groups = new Map<number, CatalogRecord[]>();
    for (const record of renderRecords) {
      const group = groups.get(record.year) || [];
      group.push(record);
      groups.set(record.year, group);
    }
    return [...groups.entries()].map(([year, items]) => ({
      year,
      records: items,
      indexById: new Map(items.map((record, index) => [record.uid, index]))
    }));
  });

  // Remember the first batch of a year as soon as the year becomes active.
  // Other visited years remain mounted but hidden, preserving decoded posters.
  $effect(() => {
    if (!retainHiddenYears || activeYear === 'all') return;
    const key = String(activeYear);
    if (yearLoadedCounts[key]) return;
    yearLoadedCounts = { ...yearLoadedCounts, [key]: INITIAL_GRID_BATCH_SIZE };
  });

  function loadMore(): void {
    if (!hasMore || loadingMore) return;
    loadingMore = true;
    if (activeScope === 'all') {
      allLoadedCount = Math.min(activeCandidates.length, allLoadedCount + NEXT_GRID_BATCH_SIZE);
    } else {
      const current = yearLoadedCounts[activeScope] ?? INITIAL_GRID_BATCH_SIZE;
      yearLoadedCounts = {
        ...yearLoadedCounts,
        [activeScope]: Math.min(activeCandidates.length, current + NEXT_GRID_BATCH_SIZE)
      };
    }
    loadingMore = false;
  }

  // One shared, generously-ahead observer feeds the next batch before the
  // visitor reaches the end of the currently rendered cards.
  $effect(() => {
    const sentinel = loadSentinel;
    const active = sectionActive;
    const more = hasMore;
    if (!sentinel || !active || !more) {
      observerUnavailable = false;
      return;
    }
    if (!('IntersectionObserver' in window)) {
      observerUnavailable = true;
      return;
    }

    observerUnavailable = false;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      requestAnimationFrame(loadMore);
    }, { rootMargin: '2200px 0px' });
    observer.observe(sentinel);
    return () => observer.disconnect();
  });
</script>

<div class="results-grid" data-result-count={activeCandidates.length}
  data-rendered-count={activeLoadedRecords.length}>
  {#if retainHiddenYears}
    {#each yearGroups as group (group.year)}
      {@const groupActive = group.records.some(record => activeIds.has(record.uid))}
      <div class="archive-year-group" data-year-group={group.year}
        hidden={!groupActive} aria-hidden={!groupActive} inert={!groupActive}>
        {#each group.records as record, index (record.uid)}
          {@const cardActive = activeIds.has(record.uid)}
          {@const globalIndex = orderById.get(record.uid) ?? index}
          {@const yearPosition = activePositionById.get(record.uid) ?? index + 1}
          <PosterCard
            {record}
            index={activeYear === 'all' ? globalIndex : yearPosition - 1}
            gridOrder={globalIndex}
            visible={cardActive}
            hidden={!cardActive}
            sectionActive={sectionActive}
            stableLayout={activeYear !== 'all' && cardActive}
            prewarm={prewarmYears.includes(group.year) && index < YEAR_PREWARM_BATCH_SIZE}
            position={activeYear === 'all' ? globalIndex + 1 : yearPosition}
            favorite={favorites.includes(record.uid)}
            watched={watched.includes(record.uid)}
            onFavorite={() => onFavorite(record)}
            onWatched={() => onWatched(record)}
            onStory={() => onStory(record)}
          />
        {/each}
      </div>
    {/each}
  {:else}
    {#each activeLoadedRecords as record, index (record.uid)}
      <PosterCard
        {record}
        index={index}
        gridOrder={index}
        visible={true}
        sectionActive={sectionActive}
        position={index + 1}
        favorite={favorites.includes(record.uid)}
        watched={watched.includes(record.uid)}
        onFavorite={() => onFavorite(record)}
        onWatched={() => onWatched(record)}
        onStory={() => onStory(record)}
      />
    {/each}
  {/if}

  {#if hasMore}
    <div class="grid-load-sentinel" bind:this={loadSentinel} aria-hidden="true"></div>
    {#if observerUnavailable}
      <button class="grid-load-more-fallback" type="button" onclick={loadMore}>
        تحميل المزيد من النتائج
      </button>
    {/if}
  {/if}
</div>
