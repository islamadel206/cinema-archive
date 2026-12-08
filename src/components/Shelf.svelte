<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    year: number;
    records: CatalogRecord[];
    priorityOffset?: number;
    sectionActive?: boolean;
    favorites?: string[];
    watched?: string[];
    favoriteStatusByIdentity?: Record<string, boolean>;
    watchedStatusByIdentity?: Record<string, boolean>;
    workIdentityById?: Record<string, string>;
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
    onSelectYear: (year: number) => void;
  }

  let {
    year, records, priorityOffset = 0, sectionActive = true,
    favorites = [], watched = [], favoriteStatusByIdentity, watchedStatusByIdentity,
    workIdentityById = {}, onFavorite, onWatched, onStory, onSelectYear
  }: Props = $props();
  let track = $state<HTMLElement | null>(null);

  function identity(record: CatalogRecord): string {
    return workIdentityById[record.uid] || record.workIdentity || record.uid;
  }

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
        index={priorityOffset + index}
        position={index + 1}
        sectionActive={sectionActive}
        favorite={favoriteStatusByIdentity
          ? favoriteStatusByIdentity[identity(record)] === true
          : favorites.includes(record.uid)}
        watched={watchedStatusByIdentity
          ? watchedStatusByIdentity[identity(record)] === true
          : watched.includes(record.uid)}
        onFavorite={() => onFavorite(record)}
        onWatched={() => onWatched(record)}
        onStory={() => onStory(record)}
      />
    {/each}
  </div>
</section>
