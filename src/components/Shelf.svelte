<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    year: number;
    records: CatalogRecord[];
    priorityOffset?: number;
    preloadYear?: number | null;
    favorites: string[];
    watched: string[];
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
    onSelectYear: (year: number) => void;
  }

  let { year, records, priorityOffset = 0, preloadYear = null, favorites, watched, onFavorite, onWatched, onStory, onSelectYear }: Props = $props();
  let track = $state<HTMLElement | null>(null);

  function move(direction: -1 | 1) {
    if (!track) return;
    track.scrollBy({ left: direction * Math.max(280, track.clientWidth * 0.72), behavior: 'smooth' });
  }
</script>

<section class="year-shelf" aria-labelledby="shelf-{year}">
  <div class="shelf-heading">
    <button class="shelf-title" type="button" onclick={() => onSelectYear(year)} aria-label="عرض كل نتائج سنة {year}">
      <strong id="shelf-{year}">{year}</strong>
      <span>{records.length} عمل</span>
    </button>
    <div class="shelf-controls">
      <button type="button" aria-label="عرض الأعمال التالية" onclick={() => move(-1)}>‹</button>
      <button type="button" aria-label="عرض الأعمال السابقة" onclick={() => move(1)}>›</button>
    </div>
  </div>

  <div class="shelf-track" bind:this={track}>
    {#each records as record, index (record.uid)}
      <PosterCard
        {record}
        index={preloadYear === year ? index : priorityOffset + index}
        preload={preloadYear === year}
        position={index + 1}
        favorite={favorites.includes(record.uid)}
        watched={watched.includes(record.uid)}
        onFavorite={() => onFavorite(record)}
        onWatched={() => onWatched(record)}
        onStory={() => onStory(record)}
      />
    {/each}
  </div>
</section>
