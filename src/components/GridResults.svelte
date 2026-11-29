<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    records: CatalogRecord[];
    activeYear?: number | 'all';
    retainHiddenYears?: boolean;
    favorites: string[];
    watched: string[];
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let {
    records, activeYear = 'all', retainHiddenYears = false,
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
</script>

<div class="results-grid" data-result-count={visibleRecords.length}>
  {#each records as record, index (record.uid)}
    <PosterCard
      {record}
      {index}
      visible={!retainHiddenYears || activeYear === 'all' || record.year === activeYear}
      position={positionById.get(record.uid) ?? index + 1}
      favorite={favorites.includes(record.uid)}
      watched={watched.includes(record.uid)}
      onFavorite={() => onFavorite(record)}
      onWatched={() => onWatched(record)}
      onStory={() => onStory(record)}
    />
  {/each}
</div>
