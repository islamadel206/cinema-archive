<script lang="ts">
  import { onMount, tick } from 'svelte';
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
  let shown = $state(48);
  let sentinel: HTMLDivElement;
  let observer: IntersectionObserver | null = null;
  let loadingMore = $state(false);
  let visibleRecords = $derived(records.slice(0, shown));

  $effect(() => {
    records.length;
    shown = Math.min(48, records.length);
  });

  onMount(() => {
    let alive = true;
    void tick().then(() => {
      if (!alive || !sentinel || !('IntersectionObserver' in window)) return;
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) loadMore();
      }, { rootMargin: '1100px 0px' });
      observer.observe(sentinel);
    });
    return () => {
      alive = false;
      observer?.disconnect();
    };
  });

  function loadMore() {
    if (loadingMore || shown >= records.length) return;
    loadingMore = true;
    window.setTimeout(() => {
      shown = Math.min(records.length, shown + 48);
      loadingMore = false;
      if (shown >= records.length) observer?.disconnect();
    }, 24);
  }
</script>

<div class="results-grid">
  {#each visibleRecords as record, index (record.uid)}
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
<div class="grid-sentinel" bind:this={sentinel} hidden={shown >= records.length}>
  <span>{loadingMore ? 'جاري تجهيز المزيد…' : 'تحميل بقية النتائج تلقائيًا'}</span>
</div>
