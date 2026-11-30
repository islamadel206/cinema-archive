<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    records: CatalogRecord[];
    activeYear?: number | 'all';
    retainHiddenYears?: boolean;
    preloadYear?: number | null;
    favorites: string[];
    watched: string[];
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let {
    records, activeYear = 'all', retainHiddenYears = false, preloadYear = null,
    favorites, watched, onFavorite, onWatched, onStory
  }: Props = $props();

  // Keep off-year cards mounted so their already-loaded poster elements and
  // decoded images survive year navigation. Re-number only the visible year.
  const visibleRecords = $derived(
    !retainHiddenYears || activeYear === 'all'
      ? records
      : records.filter(record => record.year === activeYear)
  );
  const positionById = $derived(
    new Map(visibleRecords.map((record, index) => [record.uid, index + 1]))
  );
  const preloadPositionById = $derived(
    new Map((preloadYear === null ? [] : records.filter(record => record.year === preloadYear))
      .map((record, index) => [record.uid, index]))
  );
</script>

<div class="results-grid" data-result-count={visibleRecords.length}>
  {#each records as record, index (record.uid)}
    {@const activeInYear = !retainHiddenYears || activeYear === 'all' || record.year === activeYear}
    {@const preloading = preloadYear === record.year}
    {@const visiblePosition = positionById.get(record.uid) ?? index + 1}
    {@const posterIndex = preloading
      ? (preloadPositionById.get(record.uid) ?? 999999)
      : activeInYear ? visiblePosition - 1 : 999999}
    <PosterCard
      {record}
      index={posterIndex}
      preload={preloading}
      visible={activeInYear}
      stableLayout={retainHiddenYears && activeYear !== 'all' && activeInYear}
      position={visiblePosition}
      favorite={favorites.includes(record.uid)}
      watched={watched.includes(record.uid)}
      onFavorite={() => onFavorite(record)}
      onWatched={() => onWatched(record)}
      onStory={() => onStory(record)}
    />
  {/each}
</div>
