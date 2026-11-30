<script lang="ts">
  import { onMount } from 'svelte';
  import type { CatalogRecord } from '../lib/types';
  import { cachePosterIfUncontrolled, deliveryUrl, isDeliveryUrl, observePosterResolution, originalSourceUrl, posterSet, resolvePoster, safeImageUrl } from '../lib/posters';

  interface Props {
    record: CatalogRecord;
    favorite: boolean;
    watched: boolean;
    index?: number;
    position: number;
    visible?: boolean;
    preload?: boolean;
    stableLayout?: boolean;
    onFavorite: () => void;
    onWatched: () => void;
    onStory: () => void;
  }

  let {
    record, favorite, watched, index = 0, position, visible = true, preload = false, stableLayout = false,
    onFavorite, onWatched, onStory
  }: Props = $props();
  let shell: HTMLElement;
  let imageSource = $state('');
  let rawSource = $state('');
  let retinaSource = $state('');
  let imageFailed = $state(false);
  let imageDecoded = $state(false);
  let resolutionSettled = $state(false);
  let resolutionTask: Promise<void> | null = null;
  let bypassDelivery = $state(false);
  let alternateUsed = false;
  let recoveryUsed = false;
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
  const imdbId = $derived(
    /^tt\d{5,12}$/.test(record.imdb_id || '') ? record.imdb_id! :
    /^tt\d{5,12}$/.test(record.poster?.id || '') ? record.poster!.id! : ''
  );
  const externalSearch = $derived(imdbId
    ? `https://egydead.fyi/?s=${encodeURIComponent(record.title)}`
    : `https://egydead.fyi/?s=${encodeURIComponent(record.title + ' ' + record.year)}`);
  const rating = $derived(record.imdb_rating != null && Number(record.imdb_rating) > 0
    ? Number(record.imdb_rating).toFixed(1) : '');
  const posterReady = $derived(
    imageDecoded || imageFailed || (resolutionSettled && !resolvedImageSource)
  );

  // Resolve source-less cards while they are still hidden in the pending year.
  $effect(() => {
    if (preload && !resolvedImageSource && !resolutionSettled) {
      void resolveWhenVisible();
    }
  });

  onMount(() => {
    // Prime the first visible poster rows immediately; defer only below-the-fold images.
    if (index < 16) {
      if (!resolvedImageSource) void resolveWhenVisible();
      return;
    }
    if (resolvedImageSource || !('IntersectionObserver' in window)) {
      if (!resolvedImageSource) void resolveWhenVisible();
      return;
    }
    return observePosterResolution(shell, () => {
      void resolveWhenVisible();
    });
  });

  function resolveWhenVisible(): Promise<void> {
    if (resolutionTask) return resolutionTask;
    resolutionTask = (async () => {
      try {
        const found = await resolvePoster(record);
        if (found && safeImageUrl(found)) {
          rawSource = found;
          retinaSource = found;
          bypassDelivery = false;
          imageSource = found;
          imageFailed = false;
          imageDecoded = false;
        }
      } catch {
        // Keep the deterministic title placeholder if the metadata lookup fails.
      } finally {
        resolutionSettled = true;
      }
    })();
    return resolutionTask;
  }

  async function onImageLoad(event: Event) {
    imageFailed = false;
    imageDecoded = false;
    const image = event.currentTarget as HTMLImageElement;
    const displayedSource = image.currentSrc || image.src;
    try {
      await image.decode();
    } catch {
      // Ignore transient decode errors; naturalWidth still identifies a usable image.
    }
    if (image.isConnected && (image.currentSrc || image.src) === displayedSource &&
        image.complete && image.naturalWidth > 0) {
      imageDecoded = true;
    }
    cachePosterIfUncontrolled(displayedSource);
  }

  async function onImageError(event: Event) {
    imageDecoded = false;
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

<article class="poster-card" hidden={!visible} data-record-id={record.uid}
  data-record-year={record.year} data-poster-ready={posterReady ? 'true' : 'false'}
  data-year-stable={stableLayout ? 'true' : undefined}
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
          src={resolvedImageSource}
          srcset={resolvedImageSrcSet}
          sizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw"
          alt="بوستر {record.title}"
          width="342"
          height="513"
          loading={preload || index < 14 ? 'eager' : 'lazy'}
          fetchpriority={index < 8 ? 'high' : 'auto'}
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
  </div>

  <div class="poster-actions">
    <button class="story-action" type="button" onclick={onStory}>القصة</button>
    <button class:active={favorite} class="icon-action favorite-action" type="button"
      aria-label={favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
      aria-pressed={favorite} onclick={onFavorite}>{favorite ? '♥' : '♡'}</button>
    <button class:active={watched} class="icon-action watched-action" type="button"
      aria-label={watched ? 'إلغاء المشاهدة' : 'تمييز كمشاهَد'}
      aria-pressed={watched} onclick={onWatched}>{watched ? '✓' : '○'}</button>
  </div>
</article>
