<script lang="ts">
  import { onMount } from 'svelte';
  import type { CatalogRecord } from '../lib/types';
  import {
    cachePosterIfUncontrolled, deliveryUrl, originalSourceUrl, posterSet, safeImageUrl
  } from '../lib/posters';
  import PosterCard from './PosterCard.svelte';

  interface Props {
    records: CatalogRecord[];
    activeYear?: number | 'all';
    sectionActive?: boolean;
    retainHiddenYears?: boolean;
    prewarmYears?: number[];
    favoriteStatusByIdentity: Record<string, boolean>;
    watchedStatusByIdentity: Record<string, boolean>;
    workIdentityById: Record<string, string>;
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
  }

  let {
    records, activeYear = 'all', sectionActive = true, retainHiddenYears = false,
    prewarmYears = [], favoriteStatusByIdentity, watchedStatusByIdentity, workIdentityById,
    onFavorite, onWatched, onStory
  }: Props = $props();

  const INITIAL_FULL_CARD_COUNT = 16;
  const HYDRATION_ROOT_MARGIN = '1600px 0px';
  let gridElement = $state<HTMLDivElement | null>(null);
  let hydratedCardIds = $state<string[]>([]);
  let cardObserver: IntersectionObserver | null = null;
  let domObserver: MutationObserver | null = null;
  let pendingHydration = new Map<string, boolean>();
  let hydrationFrame = 0;

  const activeCandidates = $derived(
    retainHiddenYears && activeYear !== 'all'
      ? records.filter(record => record.year === activeYear)
      : records
  );
  const activeIds = $derived(new Set(activeCandidates.map(record => record.uid)));
  const initialFullCardIds = $derived(new Set(
    activeCandidates.slice(0, INITIAL_FULL_CARD_COUNT).map(record => record.uid)
  ));
  const fullCardIds = $derived(new Set([...initialFullCardIds, ...hydratedCardIds]));

  // Preserve the initial/full first row when the selected year changes so
  // previously painted poster DOM and decoded images are never replaced.
  $effect(() => {
    const retained = new Set(hydratedCardIds);
    for (const uid of initialFullCardIds) retained.add(uid);
    if (retained.size !== hydratedCardIds.length) {
      hydratedCardIds = [...retained];
    }
  });

  const orderById = $derived(new Map(records.map((record, index) => [record.uid, index])));
  const activePositionById = $derived(new Map(
    activeCandidates.map((record, index) => [record.uid, index + 1])
  ));
  const recordById = $derived(new Map(records.map(record => [record.uid, record])));
  function workIdentity(record: CatalogRecord): string {
    return workIdentityById[record.uid] ||
      record.workIdentity ||
      `${record.kind}|${record.title.toLowerCase()}|${record.year}`;
  }

  const yearGroups = $derived.by(() => {
    const groups = new Map<number, CatalogRecord[]>();
    for (const record of records) {
      const group = groups.get(record.year) || [];
      group.push(record);
      groups.set(record.year, group);
    }
    return [...groups.entries()].map(([year, items]) => ({ year, records: items }));
  });

  function posterLinks(record: CatalogRecord) {
    const poster = posterSet(record);
    if (!poster) return null;
    const fallback = originalSourceUrl(record.poster?.f) || poster.src;
    const cardWebp = deliveryUrl(poster.src, 'card', 'webp');
    const retinaWebp = deliveryUrl(fallback, 'retina', 'webp');
    return {
      src: poster.src,
      srcset: poster.srcset || undefined,
      fallback,
      webpSrcset: cardWebp
        ? (fallback !== poster.src && retinaWebp
          ? `${cardWebp} 342w, ${retinaWebp} 684w`
          : `${cardWebp} 342w`)
        : ''
    };
  }

  function externalSearch(record: CatalogRecord): string {
    const hasImdbId = /^tt\\d{5,12}$/.test(record.imdb_id || '') ||
      /^tt\\d{5,12}$/.test(record.poster?.id || '');
    return `https://egydead.fyi/?s=${encodeURIComponent(record.title + (hasImdbId ? '' : ' ' + record.year))}`;
  }

  function initials(record: CatalogRecord): string {
    return (record.title.match(/[A-Za-z0-9\u0600-\u06ff]/)?.[0] || 'C').toUpperCase();
  }

  function rating(record: CatalogRecord): string {
    return record.imdb_rating != null && Number(record.imdb_rating) > 0
      ? Number(record.imdb_rating).toFixed(1) : '';
  }

  function markLitePosterReady(image: HTMLImageElement): void {
    const card = image.closest<HTMLElement>('.poster-card');
    if (card) card.dataset.posterReady = 'true';
  }

  function onLiteImageLoad(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    markLitePosterReady(image);
    cachePosterIfUncontrolled(image.currentSrc || image.src);
  }

  function onLiteImageError(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    const original = image.dataset.originalSource || '';
    const fallback = image.dataset.fallbackSource || '';
    const picture = image.closest('picture');
    picture?.querySelector('source')?.remove();

    if (image.dataset.directFallbackUsed !== 'true' && original && safeImageUrl(original)) {
      image.dataset.directFallbackUsed = 'true';
      image.src = original;
      return;
    }
    if (image.dataset.alternateFallbackUsed !== 'true' && fallback &&
        fallback !== original && safeImageUrl(fallback)) {
      image.dataset.alternateFallbackUsed = 'true';
      image.src = fallback;
      return;
    }

    image.hidden = true;
    const placeholder = image.closest('.poster-frame')?.querySelector<HTMLElement>('.poster-lite-fallback');
    if (placeholder) placeholder.hidden = false;
    markLitePosterReady(image);
  }

  function handleLiteAction(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLButtonElement>('button[data-lite-action]');
    if (!button) return;
    const uid = button.closest<HTMLElement>('.poster-card')?.dataset.recordId || '';
    const record = recordById.get(uid);
    if (!record) return;

    switch (button.dataset.liteAction) {
      case 'story': onStory(record); break;
      case 'favorite': onFavorite(record); break;
      case 'watched': onWatched(record); break;
    }
  }

  function scheduleHydrationFlush(): void {
    if (hydrationFrame) return;
    hydrationFrame = requestAnimationFrame(() => {
      hydrationFrame = 0;
      if (!pendingHydration.size) return;
      const next = new Set(hydratedCardIds);
      let changed = false;
      for (const [uid, shouldHydrate] of pendingHydration) {
        if (!shouldHydrate) continue;
        // An IntersectionObserver callback can race a section/year switch.
        // Keep observing skipped cards; they will be promoted when visible again.
        if (!sectionActive) continue;
        const card = gridElement?.querySelector<HTMLElement>(
          '.poster-card[data-record-id="' + uid + '"]'
        );
        if (!card || card.hidden || card.closest('[hidden]')) continue;
        if (!next.has(uid)) {
          next.add(uid);
          changed = true;
        }
        cardObserver?.unobserve(card);
      }
      pendingHydration.clear();
      if (changed) hydratedCardIds = [...next];
    });
  }

  onMount(() => {
    const root = gridElement;
    if (!root) return;

    root.addEventListener('click', handleLiteAction);

    if (!('IntersectionObserver' in window)) {
      hydratedCardIds = activeCandidates.map(record => record.uid);
      return () => root.removeEventListener('click', handleLiteAction);
    }

    const observeCard = (node: Element): void => {
      if (!(node instanceof HTMLElement) || !node.classList.contains('poster-card') ||
          node.dataset.posterRenderer === 'full' || node.dataset.posterObserved === 'true') return;
      node.dataset.posterObserved = 'true';
      cardObserver?.observe(node);
    };

    cardObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = entry.target as HTMLElement;
        const uid = card.dataset.recordId || '';
        if (!uid) continue;

        // Delay unobserve until the scheduled flush confirms that the card
        // still belongs to the active, visible section/year.
        pendingHydration.set(uid, entry.isIntersecting);
      }
      scheduleHydrationFlush();
    }, { rootMargin: HYDRATION_ROOT_MARGIN, threshold: 0 });

    const observeTree = (node: Node): void => {
      if (!(node instanceof Element)) return;
      observeCard(node);
      node.querySelectorAll('.poster-card').forEach(observeCard);
    };

    root.querySelectorAll('.poster-card').forEach(observeCard);
    domObserver = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) observeTree(node);
      }
    });
    domObserver.observe(root, { childList: true, subtree: true });

    return () => {
      root.removeEventListener('click', handleLiteAction);
      cardObserver?.disconnect();
      cardObserver = null;
      domObserver?.disconnect();
      domObserver = null;
      if (hydrationFrame) cancelAnimationFrame(hydrationFrame);
      hydrationFrame = 0;
      pendingHydration.clear();
    };
  });
</script>

<div class="results-grid" data-result-count={activeCandidates.length}
  data-rendered-count={activeCandidates.length}
  data-full-card-count={fullCardIds.size}
  bind:this={gridElement}>
  {#if retainHiddenYears}
    {#each yearGroups as group (group.year)}
      {@const groupActive = group.records.some(record => activeIds.has(record.uid))}
      <div class="archive-year-group" data-year-group={group.year}
        hidden={!groupActive} aria-hidden={!groupActive} inert={!groupActive}>
        {#each group.records as record, index (record.uid)}
          {@const globalIndex = orderById.get(record.uid) ?? index}
          {@const yearPosition = activePositionById.get(record.uid) ?? index + 1}
          {@const cardIndex = activeYear === 'all' ? globalIndex : yearPosition - 1}
          {@const cardPosition = activeYear === 'all' ? globalIndex + 1 : yearPosition}
          {@const cardActive = activeIds.has(record.uid)}
          {@const prewarm = sectionActive && prewarmYears.includes(group.year) && index < 12}
          {@const fullCard = fullCardIds.has(record.uid) || prewarm}
          {#if fullCard}
            <PosterCard
              {record}
              index={cardIndex}
              position={cardPosition}
              visible={cardActive}
              hidden={!cardActive}
              sectionActive={sectionActive}
              stableLayout={activeYear !== 'all' && cardActive}
              {prewarm}
              gridOrder={globalIndex}
              favorite={favoriteStatusByIdentity[workIdentity(record)] === true}
              watched={watchedStatusByIdentity[workIdentity(record)] === true}
              onFavorite={() => onFavorite(record)}
              onWatched={() => onWatched(record)}
              onStory={() => onStory(record)}
            />
          {:else}
            {@const poster = posterLinks(record)}
            <article class="poster-card poster-card-lite"
              style:order={globalIndex}
              data-record-id={record.uid}
              data-record-year={record.year}
              data-poster-ready={poster ? 'false' : 'true'}
              data-poster-renderer="lite"
              data-year-stable={activeYear !== 'all' && cardActive ? 'true' : undefined}
              hidden={!cardActive}>
              <a class="poster-link" href={externalSearch(record)} target="_blank"
                rel="noopener noreferrer" referrerpolicy="no-referrer">
                <div class="poster-frame">
                  {#if poster}
                    <picture class="poster-picture">
                      {#if poster.webpSrcset}
                        <source type="image/webp" srcset={poster.webpSrcset}
                          sizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw" />
                      {/if}
                      <img
                        src={poster.src}
                        srcset={poster.srcset}
                        sizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw"
                        alt="بوستر {record.title}"
                        width="342"
                        height="513"
                        loading={sectionActive && (cardIndex < 14 || prewarm) ? 'eager' : 'lazy'}
                        fetchpriority={sectionActive && cardActive && cardIndex < 8 ? 'high' : prewarm ? 'low' : 'auto'}
                        decoding="async"
                        referrerpolicy="strict-origin-when-cross-origin"
                        data-original-source={poster.src}
                        data-fallback-source={poster.fallback}
                        onload={onLiteImageLoad}
                        onerror={onLiteImageError}
                      />
                    </picture>
                    <div class="poster-placeholder poster-lite-fallback" aria-hidden="true" hidden>
                      <b>{initials(record)}</b>
                      <span>{record.title}</span>
                    </div>
                  {:else}
                    <div class="poster-placeholder" aria-hidden="true">
                      <b>{initials(record)}</b>
                      <span>{record.title}</span>
                    </div>
                  {/if}
                  {#if rating(record)}
                    <span class="poster-rating">★ {rating(record)}</span>
                  {/if}
                  <span class="poster-rank" aria-label="الترتيب {cardPosition}">{cardPosition}</span>
                </div>
              </a>

              <div class="poster-caption">
                <h2 dir="auto" translate="no" title={record.title}>{record.title}</h2>
                <div class="poster-meta">
                  <span>{record.kind === 'movie' ? 'فيلم' : 'مسلسل'} · {record.year}</span>
                  <span class="poster-votes">{record.imdb_votes && record.imdb_votes !== '—' ? record.imdb_votes : '—'} صوت</span>
                </div>
                {#if record.genres}
                  <p class="poster-genres" title={record.genres}>{record.genres.replaceAll('،', ' · ')}</p>
                {:else}
                  <p class="poster-genres poster-genres-empty">—</p>
                {/if}
              </div>

              <div class="poster-actions">
                <button data-lite-action="story" class="story-action" type="button">القصة</button>
                <button data-lite-action="favorite"
                  class={`icon-action favorite-action${favoriteStatusByIdentity[workIdentity(record)] === true ? ' active' : ''}`}
                  type="button"
                  aria-label={favoriteStatusByIdentity[workIdentity(record)] === true ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
                  aria-pressed={favoriteStatusByIdentity[workIdentity(record)] === true}>
                  {favoriteStatusByIdentity[workIdentity(record)] === true ? '♥' : '♡'}
                </button>
                <button data-lite-action="watched"
                  class={`icon-action watched-action${watchedStatusByIdentity[workIdentity(record)] === true ? ' active' : ''}`}
                  type="button"
                  aria-label={watchedStatusByIdentity[workIdentity(record)] === true ? 'إلغاء المشاهدة' : 'تمييز كمشاهَد'}
                  aria-pressed={watchedStatusByIdentity[workIdentity(record)] === true}>
                  {watchedStatusByIdentity[workIdentity(record)] === true ? '✓' : '○'}
                </button>
              </div>
            </article>
          {/if}
        {/each}
      </div>
    {/each}
  {:else}
    {#each activeCandidates as record, index (record.uid)}
      {@const globalIndex = orderById.get(record.uid) ?? index}
      {@const fullCard = fullCardIds.has(record.uid)}
      {#if fullCard}
        <PosterCard
          {record}
          index={index}
          position={index + 1}
          visible={true}
          sectionActive={true}
          gridOrder={index}
          favorite={favoriteStatusByIdentity[workIdentity(record)] === true}
          watched={watchedStatusByIdentity[workIdentity(record)] === true}
          onFavorite={() => onFavorite(record)}
          onWatched={() => onWatched(record)}
          onStory={() => onStory(record)}
        />
      {:else}
        {@const poster = posterLinks(record)}
        <article class="poster-card poster-card-lite"
          style:order={index}
          data-record-id={record.uid}
          data-record-year={record.year}
          data-poster-ready={poster ? 'false' : 'true'}
          data-poster-renderer="lite">
          <a class="poster-link" href={externalSearch(record)} target="_blank"
            rel="noopener noreferrer" referrerpolicy="no-referrer">
            <div class="poster-frame">
              {#if poster}
                <picture class="poster-picture">
                  {#if poster.webpSrcset}
                    <source type="image/webp" srcset={poster.webpSrcset}
                      sizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw" />
                  {/if}
                  <img
                    src={poster.src}
                    srcset={poster.srcset}
                    sizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw"
                    alt="بوستر {record.title}"
                    width="342"
                    height="513"
                    loading={index < 14 ? 'eager' : 'lazy'}
                    fetchpriority={index < 8 ? 'high' : 'auto'}
                    decoding="async"
                    referrerpolicy="strict-origin-when-cross-origin"
                    data-original-source={poster.src}
                    data-fallback-source={poster.fallback}
                    onload={onLiteImageLoad}
                    onerror={onLiteImageError}
                  />
                </picture>
                <div class="poster-placeholder poster-lite-fallback" aria-hidden="true" hidden>
                  <b>{initials(record)}</b>
                  <span>{record.title}</span>
                </div>
              {:else}
                <div class="poster-placeholder" aria-hidden="true">
                  <b>{initials(record)}</b>
                  <span>{record.title}</span>
                </div>
              {/if}
              {#if rating(record)}
                <span class="poster-rating">★ {rating(record)}</span>
              {/if}
              <span class="poster-rank" aria-label="الترتيب {index + 1}">{index + 1}</span>
            </div>
          </a>

          <div class="poster-caption">
            <h2 dir="auto" translate="no" title={record.title}>{record.title}</h2>
            <div class="poster-meta">
              <span>{record.kind === 'movie' ? 'فيلم' : 'مسلسل'} · {record.year}</span>
              <span class="poster-votes">{record.imdb_votes && record.imdb_votes !== '—' ? record.imdb_votes : '—'} صوت</span>
            </div>
            {#if record.genres}
              <p class="poster-genres" title={record.genres}>{record.genres.replaceAll('،', ' · ')}</p>
            {:else}
              <p class="poster-genres poster-genres-empty">—</p>
            {/if}
          </div>

          <div class="poster-actions">
            <button data-lite-action="story" class="story-action" type="button">القصة</button>
            <button data-lite-action="favorite"
              class={`icon-action favorite-action${favoriteStatusByIdentity[workIdentity(record)] === true ? ' active' : ''}`}
              type="button"
              aria-label={favoriteStatusByIdentity[workIdentity(record)] === true ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
              aria-pressed={favoriteStatusByIdentity[workIdentity(record)] === true}>
              {favoriteStatusByIdentity[workIdentity(record)] === true ? '♥' : '♡'}
            </button>
            <button data-lite-action="watched"
              class={`icon-action watched-action${watchedStatusByIdentity[workIdentity(record)] === true ? ' active' : ''}`}
              type="button"
              aria-label={watchedStatusByIdentity[workIdentity(record)] === true ? 'إلغاء المشاهدة' : 'تمييز كمشاهَد'}
              aria-pressed={watchedStatusByIdentity[workIdentity(record)] === true}>
              {watchedStatusByIdentity[workIdentity(record)] === true ? '✓' : '○'}
            </button>
          </div>
        </article>
      {/if}
    {/each}
  {/if}
</div>
