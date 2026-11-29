<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    records: CatalogRecord[];
    favorites: string[];
    watched: string[];
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let { records, favorites, watched, onFavorite, onWatched, onStory }: Props = $props();

  // Number posters independently within each release year in the active results section.
  // The sequence follows the current sorted/filtered result order, not source catalog ranks.
  const positionsByYear = $derived.by(() => {
    const counts = new Map<number, number>();
    return records.map(record => {
      const position = (counts.get(record.year) || 0) + 1;
      counts.set(record.year, position);
      return position;
    });
  });
</script>

<div class="results-grid" data-result-count={records.length}>
  {#each records as record, index (record.uid)}
    <PosterCard
      {record}
      {index}
      position={positionsByYear[index]}
      favorite={favorites.includes(record.uid)}
      watched={watched.includes(record.uid)}
      onFavorite={() => onFavorite(record)}
      onWatched={() => onWatched(record)}
      onStory={() => onStory(record)}
    />
  {/each}
</div>
