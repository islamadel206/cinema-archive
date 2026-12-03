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
    workIdentityById: Record<string, string>;
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let {
    records, activeYear = 'all', sectionActive = true, retainHiddenYears = false,
    prewarmYears = [], favorites, watched, workIdentityById,
    onFavorite, onWatched, onStory
  }: Props = $props();

  const favoriteIdentities = $derived(new Set(
    favorites.map(id => workIdentityById[id] || id)
  ));
  const watchedIdentities = $derived(new Set(
    watched.map(id => workIdentityById[id] || id)
  ));
  function workIdentity(record: CatalogRecord): string {
    return workIdentityById[record.uid] ||
      record.workIdentity ||
      `${record.kind}|${record.title.toLowerCase()}|${record.year}`;
  }

  // Keep every result card in the document from the start. Poster images remain
  // natively lazy-loaded and off-screen card rendering is contained by CSS.
  const YEAR_PREWARM_BATCH_SIZE = 12;

  const activeCandidates = $derived(
    retainHiddenYears && activeYear !== 'all'
      ? records.filter(record => record.year === activeYear)
      : records
  );
  const activeIds = $derived(new Set(activeCandidates.map(record => record.uid)));
  const orderById = $derived(
    new Map(records.map((record, index) => [record.uid, index]))
  );
  const activePositionById = $derived(
    new Map(activeCandidates.map((record, index) => [record.uid, index + 1]))
  );
  const renderRecords = $derived(records);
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
</script>

<div class="results-grid" data-result-count={activeCandidates.length}
  data-rendered-count={activeCandidates.length}>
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
            favorite={favoriteIdentities.has(workIdentity(record))}
            watched={watchedIdentities.has(workIdentity(record))}
            onFavorite={() => onFavorite(record)}
            onWatched={() => onWatched(record)}
            onStory={() => onStory(record)}
          />
        {/each}
      </div>
    {/each}
  {:else}
    {#each activeCandidates as record, index (record.uid)}
      <PosterCard
        {record}
        index={index}
        gridOrder={index}
        visible={true}
        sectionActive={sectionActive}
        position={index + 1}
        favorite={favoriteIdentities.has(workIdentity(record))}
        watched={watchedIdentities.has(workIdentity(record))}
        onFavorite={() => onFavorite(record)}
        onWatched={() => onWatched(record)}
        onStory={() => onStory(record)}
      />
    {/each}
  {/if}
</div>
