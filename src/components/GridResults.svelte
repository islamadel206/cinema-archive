<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    records: CatalogRecord[];
    activeYear?: number | 'all';
    sectionActive?: boolean;
    retainHiddenYears?: boolean;
    animateYearSwitch?: boolean;
    prewarmYears?: number[];
    favorites: string[];
    watched: string[];
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let {
    records, activeYear = 'all', sectionActive = true, retainHiddenYears = false,
    animateYearSwitch = false, prewarmYears = [], favorites, watched, onFavorite, onWatched, onStory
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
  const orderById = $derived(
    new Map(records.map((record, index) => [record.uid, index]))
  );
  const yearGroups = $derived.by(() => {
    const groups = new Map<number, CatalogRecord[]>();
    for (const record of records) {
      const group = groups.get(record.year) || [];
      group.push(record);
      groups.set(record.year, group);
    }
    return [...groups.entries()].map(([year, items]) => ({ year, records: items }));
  });

</script>

<div class="results-grid" class:animate-year-switch={animateYearSwitch}
  data-result-count={visibleRecords.length}>
  {#if retainHiddenYears}
    {#each yearGroups as group (group.year)}
      {@const groupActive = activeYear === 'all' || activeYear === group.year}
      <div class="archive-year-group" data-year-group={group.year}
        hidden={!groupActive} aria-hidden={!groupActive} inert={!groupActive}>
        {#each group.records as record, index (record.uid)}
          {@const visiblePosition = positionById.get(record.uid) ?? index + 1}
          <PosterCard
            {record}
            index={activeYear === 'all' ? (orderById.get(record.uid) ?? index) : index}
            gridOrder={orderById.get(record.uid) ?? index}
            visible={groupActive}
            sectionActive={sectionActive}
            stableLayout={activeYear !== 'all' && groupActive}
            prewarm={prewarmYears.includes(group.year) && index < 12}
            position={visiblePosition}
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
    {#each records as record, index (record.uid)}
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
</div>
