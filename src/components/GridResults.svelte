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
</script>

<div class="results-grid" data-result-count={records.length}>
  {#each records as record, index (record.uid)}
    <PosterCard
      {record}
      {index}
      favorite={favorites.includes(record.uid)}
      watched={watched.includes(record.uid)}
      onFavorite={() => onFavorite(record)}
      onWatched={() => onWatched(record)}
      onStory={() => onStory(record)}
    />
  {/each}
</div>
