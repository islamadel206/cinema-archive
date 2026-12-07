<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import { cachePosterIfUncontrolled, deliveryUrl, isDeliveryUrl, observePosterImageWarmup, observePosterResolution, originalSourceUrl, posterSet, resolvePoster, safeImageUrl } from '../lib/posters';

  interface Props {
    record: CatalogRecord;
    favorite: boolean;
    watched: boolean;
    index?: number;
    position: number;
    visible?: boolean;
    sectionActive?: boolean;
    stableLayout?: boolean;
    hidden?: boolean;
    prewarm?: boolean;
    gridOrder?: number;
    onFavorite: () => void;
    onWatched: () => void;
    onStory: () => void;
    externalHref?: string;
    storyLabel?: string;
  }

  let {
    record, favorite, watched, index = 0, position, visible = true,
    sectionActive = true, stableLayout = false, hidden = false, prewarm = false, gridOrder = index,
    onFavorite, onWatched, onStory, externalHref = '', storyLabel = 'القصة'
  }: Props = $props();
  let shell: HTMLElement;
  let posterImage = $state<HTMLImageElement | null>(null);
  let imageSource = $state('');
  let rawSource = $state('');
  let retinaSource = $state('');
  let imageFailed = $state(false);
  let imageDecoded = $state(false);
  let resolutionSettled = $state(false);
  let scrollPreloaded = $state(false);
  let resolutionTask: Promise<void> | null = null;
  let bypassDelivery = $state(false);
  let alternateUsed = false;
  let recoveryUsed = false;
  let decodedImageSource = '';
  let decodeTask: Promise<void> | null = null;
  const initialPoster = $derived(posterSet(record));
  const initialRawSource = $derived(originalSourceUrl(record.poster?.u) || originalSourceUrl(record.poster_url));
  const initialRetinaSource = $derived(originalSourceUrl(record.poster?.f) || initialRawSource);
  const effectiveRawSource = $derived(rawSource || initialRawSource);
  const effectiveRetinaSource = $derived(retinaSource || initialRetinaSource || effectiveRawSource);
  const resolvedImageSource = $derived(
    bypassDelivery && effectiveRawSource
      ? effectiveRawSource
      : imageSource || initialPoster?.src || ''
  );
  const resolvedImageSrcSet = $derived.by(() => {
    if (!effectiveRawSource) return undefined;
    return effectiveRetinaSource && effectiveRetinaSource !== effectiveRawSource
      ? `${effectiveRawSource} 342w, ${effectiveRetinaSource} 684w`
      : undefined;
  });
  const resolvedImageWebpSrcSet = $derived.by(() => {
    if (bypassDelivery || !effectiveRawSource) return undefined;
    const card = deliveryUrl(effectiveRawSource, 'card', 'webp');
    const retina = deliveryUrl(effectiveRetinaSource, 'retina', 'webp');
    if (!card) return undefined;
    return retina && effectiveRetinaSource !== effectiveRawSource
      ? `${card} 342w, ${retina} 684w`
      : `${card} 342w`;
  });
  const alternateSources = $derived.by(() => [...new Set([
    originalSourceUrl(record.poster?.f),
    ...(Array.isArray(record.poster_fallbacks) ? record.poster_fallbacks.map(originalSourceUrl) : [])
  ].filter(Boolean))]);
  const initials = $derived((record.title.match(/[A-Za-z0-9\u0600-\u06ff]/)?.[0] || 'C').toUpperCase());
  const recommendationReference = $derived.by(() => {
    const value = record.recommendationReference;
    if (!value || typeof value !== 'object') return '';
    const reference = value as { title?: unknown; year?: unknown };
    const title = String(reference.title || '').trim();
    const year = Number(reference.year);
    return title && Number.isInteger(year) ? title + ' (' + year + ')' : '';
  });
  const recommendationSimilarityNote = $derived(
    typeof record.recommendationSimilarityNote === 'string'
      ? record.recommendationSimilarityNote.trim() : ''
  );
  const imdbId = $derived(
    /^tt\d{5,12}$/.test(record.imdb_id || '') ? record.imdb_id! :
    /^tt\d{5,12}$/.test(record.poster?.id || '') ? record.poster!.id! : ''
  );
  const externalSearch = $derived(externalHref || (imdbId
    ? `https://egydead.fyi/?s=${encodeURIComponent(record.title)}`
    : `https://egydead.fyi/?s=${encodeURIComponent(record.title + ' ' + record.year)}`));
  const rating = $derived(record.imdb_rating != null && Number(record.imdb_rating) > 0
    ? Number(record.imdb_rating).toFixed(1) : '');
  const posterReady = $derived(
    imageDecoded || imageFailed || (resolutionSettled && !resolvedImageSource)
  );

  // A cached image can already be complete when Svelte attaches its handlers.
  // Detect that state immediately instead of showing a false loading state.
  $effect(() => {
    const image = posterImage;
    const source = resolvedImageSource;
    if (!image || !source) return;
    if (image.complete && image.naturalWidth > 0) void markImageDecoded(image);
  });

  $effect(() => {
    const active = sectionActive;
    const currentIndex = index;
    const hasSource = !!resolvedImageSource;
    const settled = resolutionSettled;
    const shouldPrewarm = prewarm;
    const isVisible = visible;
    // Inactive section grids stay mounted without eagerly resolving their
    // missing posters or competing with the active section's first row.
    if (!active || hasSource || settled || (!isVisible && !shouldPrewarm)) return;
    if (currentIndex < 16 || shouldPrewarm || !('IntersectionObserver' in window)) {
      void resolveWhenVisible(isVisible && currentIndex < 14 ? 'high' : 'low');
      return;
    }
    return observePosterResolution(shell, () => {
      void resolveWhenVisible(isVisible && currentIndex < 14 ? 'high' : 'low');
    });
  });

  // Start fetching known posters before they enter the viewport. This is a
  // small, low-priority scroll buffer; visible images keep their normal priority.
  $effect(() => {
    const active = sectionActive;
    const isVisible = visible;
    const source = resolvedImageSource;
    const image = posterImage;
    const alreadyPreloaded = scrollPreloaded;
    if (!active || !isVisible || !source || !image || alreadyPreloaded ||
        image.loading === 'eager' || (image.complete && image.naturalWidth > 0)) return;
    return observePosterImageWarmup(shell, () => {
      const current = posterImage;
      if (!current?.isConnected || !resolvedImageSource) return;
      scrollPreloaded = true;
    });
  });

  function resolveWhenVisible(priority: 'low' | 'high' = 'low'): Promise<void> {
    if (resolutionTask) {
      if (priority === 'high') void resolvePoster(record, 'high');
      return resolutionTask;
    }
    resolutionTask = (async () => {
      try {
        const found = await resolvePoster(record, priority);
        if (found && safeImageUrl(found)) {
          rawSource = found;
          retinaSource = found;
          bypassDelivery = false;
          imageSource = found;
          imageFailed = false;
          imageDecoded = false;
          decodedImageSource = '';
          decodeTask = null;
        }
      } catch {
        // Keep the deterministic title placeholder if the metadata lookup fails.
      } finally {
        resolutionSettled = true;
      }
    })();
    return resolutionTask;
  }

  function markImageDecoded(image: HTMLImageElement): Promise<void> {
    const displayedSource = image.currentSrc || image.src;
    if (decodedImageSource === displayedSource && decodeTask) return decodeTask;
    decodedImageSource = displayedSource;
    decodeTask = (async () => {
      try {
        await image.decode();
      } catch {
        // A usable naturalWidth remains sufficient when decode() is unsupported.
      }
      if (image.isConnected && (image.currentSrc || image.src) === displayedSource &&
          image.complete && image.naturalWidth > 0) {
        imageFailed = false;
        imageDecoded = true;
      }
    })();
    return decodeTask;
  }

  function onImageLoad(event: Event) {
    const image = event.currentTarget as HTMLImageElement;
    const displayedSource = image.currentSrc || image.src;
    imageFailed = false;
    void markImageDecoded(image);
    cachePosterIfUncontrolled(displayedSource);
  }

  async function onImageError(event: Event) {
    imageDecoded = false;
    decodedImageSource = '';
    decodeTask = null;
    const directSource = rawSource || initialRawSource;
    const image = event.currentTarget as HTMLImageElement;
    const failedSource = image.currentSrc || image.src || '';

    // Remove the WebP Worker source after a failure, then use the original CDN.
    if (isDeliveryUrl(failedSource) && directSource && !bypassDelivery) {
      bypassDelivery = true;
      imageSource = directSource;
      imageFailed = false;
      return;
    }

    if (!alternateUsed) {
      alternateUsed = true;
      const fallback = alternateSources.find(source => source !== rawSource);
      if (fallback) {
        rawSource = fallback;
        retinaSource = fallback;
        bypassDelivery = true;
        imageSource = fallback;
        imageFailed = false;
        return;
      }
    }
    if (!recoveryUsed) {
      recoveryUsed = true;
      const found = await resolvePoster(record);
      const directFound = originalSourceUrl(found);
      if (directFound && directFound !== rawSource) {
        rawSource = directFound;
        retinaSource = directFound;
        bypassDelivery = true;
        imageSource = directFound;
        imageFailed = false;
        return;
      }
    }
    imageFailed = true;
    imageSource = '';
  }
</script>

<article class="poster-card" style:order={gridOrder} data-poster-renderer="full" data-record-id={record.uid}
  data-record-year={record.year} data-poster-ready={posterReady ? 'true' : 'false'}
  data-year-stable={stableLayout ? 'true' : undefined}
  hidden={hidden}
  bind:this={shell}>
  <a class="poster-link" href={externalSearch} target="_blank" rel="noopener noreferrer"
     referrerpolicy="no-referrer">
    <div class="poster-frame">
      {#if resolvedImageSource}
        <picture class="poster-picture">
          {#if resolvedImageWebpSrcSet}
            <source type="image/webp" srcset={resolvedImageWebpSrcSet}
              sizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw" />
          {/if}
          <img
          bind:this={posterImage}
          src={resolvedImageSource}
          srcset={resolvedImageSrcSet}
          sizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw"
          alt="بوستر {record.title}"
          width="342"
          height="513"
          loading={sectionActive && ((visible && index < 14) || prewarm || scrollPreloaded) ? 'eager' : 'lazy'}
          fetchpriority={sectionActive && visible && index < 8 ? 'high' : prewarm ? 'low' : scrollPreloaded ? 'auto' : sectionActive && visible ? 'auto' : 'low'}
          decoding="async"
          referrerpolicy="strict-origin-when-cross-origin"
          onload={onImageLoad}
          onerror={onImageError}
          />
        </picture>
      {:else}
        <div class="poster-placeholder" aria-hidden="true">
          <b>{initials}</b>
          <span>{record.title}</span>
          {#if imageFailed}<small>الصورة غير متاحة</small>{/if}
        </div>
      {/if}
      {#if rating}
        <span class="poster-rating">★ {rating}</span>
      {/if}
      <span class="poster-rank" aria-label="الترتيب {position}">{position}</span>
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
    {#if recommendationReference}
      <p class="poster-reference" title={recommendationSimilarityNote}
        style="margin:4px 0 2px;color:#c7a875;font-size:10px;line-height:1.4">
        مرجع التشابه: {recommendationReference}
      </p>
      {#if recommendationSimilarityNote}
        <details class="poster-similarity" style="margin:0 0 3px;color:#aeb5c0;font-size:10px">
          <summary style="cursor:pointer">سبب التشابه</summary>
          <p style="margin:3px 0;line-height:1.5">{recommendationSimilarityNote}</p>
        </details>
      {/if}
    {/if}
  </div>

  <div class="poster-actions">
    <button class="story-action" type="button" onclick={onStory}>{storyLabel}</button>
    <button class:active={favorite} class="icon-action favorite-action" type="button"
      aria-label={favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
      aria-pressed={favorite} onclick={onFavorite}>{favorite ? '♥' : '♡'}</button>
    <button class:active={watched} class="icon-action watched-action" type="button"
      aria-label={watched ? 'إلغاء المشاهدة' : 'تمييز كمشاهَد'}
      aria-pressed={watched} onclick={onWatched}>{watched ? '✓' : '○'}</button>
  </div>
</article>
