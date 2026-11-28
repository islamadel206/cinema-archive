<script lang="ts">
  import { onMount } from 'svelte';
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    year: number;
    records: CatalogRecord[];
    favorites: string[];
    watched: string[];
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
    onSelectYear: (year: number) => void;
  }

  let { year, records, favorites, watched, onFavorite, onWatched, onStory, onSelectYear }: Props = $props();
  let root: HTMLElement;
  let track = $state<HTMLElement | null>(null);
  let ready = $state(false);

  onMount(() => {
    if (!('IntersectionObserver' in window)) {
      ready = true;
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        ready = true;
        observer.disconnect();
      }
    }, { rootMargin: '1100px 0px' });
    observer.observe(root);
    return () => observer.disconnect();
  });

  function move(direction: -1 | 1) {
    if (!track) return;
    track.scrollBy({ left: direction * Math.max(280, track.clientWidth * 0.72), behavior: 'smooth' });
  }
</script>

<section class="year-shelf" bind:this={root} aria-labelledby="shelf-{year}">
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

  {#if ready}
    <div class="shelf-track" bind:this={track}>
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
  {:else}
    <div class="shelf-placeholder" aria-hidden="true">
      {#each Array.from({ length: Math.min(8, records.length) }) as _}
        <div></div>
      {/each}
    </div>
  {/if}
</section>
