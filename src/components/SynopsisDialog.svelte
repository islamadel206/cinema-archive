<script lang="ts">
  import { onMount } from 'svelte';
  import type { CatalogRecord, SynopsisEntry } from '../lib/types';
  import { loadSynopsisYear, verifiedStory } from '../lib/synopsis';
  import {
    cachePosterIfUncontrolled, deliveryUrl, originalSourceUrl, posterSet, resolvePoster
  } from '../lib/posters';

  interface Props {
    record: CatalogRecord;
    records: CatalogRecord[];
    onClose: () => void;
    onSelectRecord: (record: CatalogRecord) => void;
  }

  type DetailField = { label: string; value: string };

  let { record, records, onClose, onSelectRecord }: Props = $props();
  let dialog: HTMLDialogElement;
  let entry = $state<SynopsisEntry | null>(null);
  let loading = $state(true);
  let error = $state('');
  let expanded = $state(false);
  let mainPoster = $state('');
  let mainPosterFailed = $state(false);
  let relatedPosterUrls = $state<Record<string, string>>({});
  let relatedPosterFailed = $state<Record<string, boolean>>({});
  let mainPosterDirectFallback = false;

  const story = $derived(verifiedStory(entry || undefined));
  const details = $derived(entry?.details?.fields || []);
  const usefulDetails = $derived(details.filter(isUsefulDetail));
  const primaryLabels = $derived(record.kind === 'movie'
    ? ['تاريخ العرض الأول', 'نوع العمل', 'المدة / متوسط مدة الحلقة', 'المخرجون', 'أبرز الممثلين', 'بلد الإنتاج / المنشأ']
    : ['تاريخ العرض الأول', 'نوع العمل', 'عدد المواسم', 'حالة العرض', 'المخرجون', 'أبرز الممثلين']);
  const primaryDetails = $derived.by(() =>
    primaryLabels
      .map(label => usefulDetails.find(field => field.label === label))
      .filter((field): field is DetailField => !!field)
  );
  const secondaryDetails = $derived(
    usefulDetails.filter(field => !primaryLabels.includes(field.label))
  );
  const genres = $derived(String(record.genres || '').split(/[،,]/).map(value => value.trim()).filter(Boolean));
  const initials = $derived((record.title.match(/[A-Za-z0-9\u0600-\u06ff]/)?.[0] || 'C').toUpperCase());
  const rating = $derived(
    record.imdb_rating != null && Number(record.imdb_rating) > 0
      ? Number(record.imdb_rating).toFixed(1) : '—'
  );
  const votes = $derived(record.imdb_votes && record.imdb_votes !== '—' ? record.imdb_votes : 'غير متاح');
  const imdbId = $derived(
    /^tt\d{5,12}$/.test(record.imdb_id || '') ? record.imdb_id! :
    /^tt\d{5,12}$/.test(record.poster?.id || '') ? record.poster!.id! : ''
  );
  const imdbUrl = $derived(imdbId
    ? `https://www.imdb.com/title/${imdbId}/`
    : `https://www.imdb.com/find/?q=${encodeURIComponent(record.title + ' ' + record.year)}`);
  const related = $derived.by(() => {
    const ownTags = new Set((record.genreTags?.length
      ? record.genreTags
      : String(record.genres || '').split(/[،,]/))
      .map(tag => String(tag).trim().toLocaleLowerCase())
      .filter(Boolean));
    if (!ownTags.size) return [];

    const ranked = records
      .filter(item => item.kind === record.kind && item.uid !== record.uid &&
        !(record.workIdentity && item.workIdentity === record.workIdentity))
      .map(item => {
        const tags = item.genreTags?.length
          ? item.genreTags
          : String(item.genres || '').split(/[،,]/);
        const shared = tags.filter(tag => ownTags.has(String(tag).trim().toLocaleLowerCase())).length;
        const union = new Set([...ownTags, ...tags.map(tag => String(tag).trim().toLocaleLowerCase())]).size;
        const score = (shared / Math.max(1, union)) * 10 +
          (Math.abs(item.year - record.year) <= 1 ? 1 : 0) +
          Math.min((Number(item.imdb_rating) || 0) / 10, 1);
        return { item, score, shared };
      })
      .filter(result => result.shared > 0)
      .sort((a, b) => b.score - a.score || (Number(b.item.imdb_rating) || 0) - (Number(a.item.imdb_rating) || 0));

    const seen = new Set<string>();
    const output: CatalogRecord[] = [];
    for (const candidate of ranked) {
      const identity = candidate.item.workIdentity ||
        `${candidate.item.kind}|${candidate.item.title.toLowerCase()}|${candidate.item.year}`;
      if (seen.has(identity)) continue;
      seen.add(identity);
      output.push(candidate.item);
      if (output.length === 6) break;
    }
    return output;
  });

  function isUsefulDetail(field: DetailField): boolean {
    const value = String(field?.value ?? '').trim();
    if (!value || [
      'غير متاح في المصدر حاليًا',
      'جارٍ التحميل…',
      'غير محدد في السجل الأصلي',
      'لا ينطبق على الأفلام'
    ].includes(value)) return false;
    if (field.label === 'وضع Netflix' && value.startsWith('ليس ضمن قسم Netflix')) return false;
    return true;
  }

  function deliveredPoster(value: string): string {
    const original = originalSourceUrl(value) || value;
    return deliveryUrl(original, 'card') || value;
  }

  function rememberPoster(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    cachePosterIfUncontrolled(image.currentSrc || image.src);
  }

  function handleMainPosterError(): void {
    const direct = originalSourceUrl(mainPoster);
    if (!mainPosterDirectFallback && direct && direct !== mainPoster) {
      mainPosterDirectFallback = true;
      mainPoster = direct;
      return;
    }
    mainPosterFailed = true;
  }

  function handleRelatedPosterError(item: CatalogRecord): void {
    const current = relatedPosterUrls[item.uid] || '';
    const direct = originalSourceUrl(current);
    if (direct && direct !== current) {
      relatedPosterUrls = { ...relatedPosterUrls, [item.uid]: direct };
      return;
    }
    relatedPosterFailed = { ...relatedPosterFailed, [item.uid]: true };
  }

  async function prepareMainPoster(): Promise<void> {
    const known = posterSet(record);
    mainPoster = known?.src || '';
    mainPosterFailed = false;
    mainPosterDirectFallback = false;
    if (mainPoster) return;

    const found = await resolvePoster(record);
    if (found) {
      mainPoster = deliveredPoster(found);
      mainPosterFailed = false;
    }
  }

  function prepareRelatedPosters(): void {
    for (const item of related) {
      const known = posterSet(item);
      if (known?.src) {
        relatedPosterUrls = { ...relatedPosterUrls, [item.uid]: known.src };
        continue;
      }
      void resolvePoster(item).then(found => {
        if (found) {
          relatedPosterUrls = { ...relatedPosterUrls, [item.uid]: deliveredPoster(found) };
          relatedPosterFailed = { ...relatedPosterFailed, [item.uid]: false };
        }
      }).catch(() => {
        relatedPosterFailed = { ...relatedPosterFailed, [item.uid]: true };
      });
    }
  }

  onMount(() => {
    if (!dialog.open) dialog.showModal();
    expanded = false;
    void prepareMainPoster();
    prepareRelatedPosters();

    void loadSynopsisYear(record.year).then(payload => {
      entry = payload[record.uid] || null;
    }).catch(() => {
      error = 'تعذر تحميل القصة والمعلومات الآن. تحقق من الاتصال وحاول مرة أخرى.';
    }).finally(() => {
      loading = false;
    });

    return () => {
      if (dialog.open) dialog.close();
    };
  });

  function close(): void {
    if (dialog.open) dialog.close();
    else onClose();
  }

  function closeOnBackdrop(event: MouseEvent): void {
    if (event.target === dialog) close();
  }
</script>

<dialog class="synopsis-dialog" bind:this={dialog} onclose={onClose} onclick={closeOnBackdrop}>
  <div class="synopsis-panel" dir="rtl">
    <header class="synopsis-header">
      <span class="synopsis-kicker">تفاصيل العمل</span>
      <button class="modal-close" type="button" aria-label="إغلاق القصة" onclick={close}>×</button>
    </header>

    <section class="synopsis-overview" aria-label="ملصق العمل ومعلوماته">
      <a class="synopsis-poster-wrap" href={imdbUrl} target="_blank" rel="noopener noreferrer"
         aria-label="فتح صفحة IMDb للعمل">
        {#if mainPoster && !mainPosterFailed}
          <img class="synopsis-poster" src={mainPoster} alt="بوستر {record.title}"
               width="342" height="513" decoding="async"
               onload={rememberPoster} onerror={handleMainPosterError} />
        {:else}
          <div class="synopsis-poster-fallback">
            <b>{initials}</b>
            <strong>{record.title}</strong>
            <small>CINÉMA ARCHIVE</small>
          </div>
        {/if}
      </a>

      <div class="synopsis-heading">
        <div class="synopsis-heading-top">
          <h2>{record.title}</h2>
          <a class="synopsis-watch" href={imdbUrl} target="_blank" rel="noopener noreferrer">صفحة IMDb ↗</a>
        </div>
        <div class="synopsis-meta">
          <span class="synopsis-rating">★ {rating} IMDb</span>
          <span>{record.kind === 'movie' ? 'فيلم' : 'مسلسل'}</span>
          <span>{record.year}</span>
          <span>{votes} صوت</span>
        </div>
        {#if genres.length}
          <div class="synopsis-genres">
            {#each genres as genre}
              <span>{genre}</span>
            {/each}
          </div>
        {/if}
        <div class="synopsis-external-links">
          {#if entry?.plot?.sourceUrl}
            <a href={entry.plot.sourceUrl} target="_blank" rel="noopener noreferrer">مصدر القصة ↗</a>
          {/if}
        </div>
      </div>
    </section>

    <section class="synopsis-story story-content">
      <div class="synopsis-story-head story-title-row">
        <span class="synopsis-story-mark" aria-hidden="true">▤</span>
        <h3>قصة العمل</h3>
        <span class="synopsis-story-sub">دون حرق للأحداث</span>
      </div>
      {#if loading}
        <div class="story-loading">
          <span></span><span></span><span></span>
        </div>
      {:else if story}
        <div class="synopsis-text story-text">{story}</div>
      {:else}
        <p class="story-empty">{error || 'لا توجد قصة عربية موثقة وخالية من الحرق لهذا العمل حتى الآن.'}</p>
      {/if}
    </section>

    <section class="synopsis-extra story-details" aria-label="تفاصيل ومعلومات العمل">
      <div class="extra-section-title">
        <span>المعلومات الأساسية</span>
        <small>{primaryDetails.length} معلومات متاحة</small>
      </div>
      {#if loading}
        <div class="extra-loading">
          <span class="synopsis-spinner" aria-hidden="true"></span>
          <span>جارٍ تحميل المعلومات الأساسية المتاحة…</span>
        </div>
      {:else if primaryDetails.length}
        <div class="extra-grid">
          {#each primaryDetails as field}
            <div class="extra-item" class:wide={field.label === 'أبرز الممثلين'}>
              <span>{field.label}</span>
              <b>{field.value}</b>
            </div>
          {/each}
        </div>
      {:else}
        <p class="extra-empty">لا تتوفر معلومات أساسية موثوقة لهذا العمل حاليًا.</p>
      {/if}

      {#if !loading && secondaryDetails.length}
        <div class="extra-secondary" hidden={!expanded}>
          <div class="extra-section-title">
            <span>تفاصيل إضافية</span>
            <small>{secondaryDetails.length} معلومات أخرى</small>
          </div>
          <div class="extra-grid">
            {#each secondaryDetails as field}
              <div class="extra-item">
                <span>{field.label}</span>
                <b>{field.value}</b>
              </div>
            {/each}
          </div>
        </div>
        <button class="extra-toggle" type="button" aria-expanded={expanded}
                onclick={() => expanded = !expanded}>
          <span>{expanded ? 'عرض معلومات أقل' : 'عرض المزيد من المعلومات'}</span>
          <b aria-hidden="true">{expanded ? '⌃' : '⌄'}</b>
        </button>
      {/if}
    </section>

    {#if record.popNote}
      <section class="community-note">
        <h3>لماذا اختير للعمل قسم الشعبية؟</h3>
        <p>{record.popNote}</p>
        {#if record.popSourceUrl}
          <a class="source-link" href={record.popSourceUrl} target="_blank" rel="noopener noreferrer">
            مصدر نقاشات الجمهور ↗
          </a>
        {/if}
      </section>
    {/if}

    {#if related.length}
      <section class="synopsis-similar related-section">
        <h3>أعمال قريبة من نفس النوع</h3>
        <div class="sim-list related-list">
          {#each related as item (item.uid)}
            <button class="related-item-button sim" type="button" onclick={() => onSelectRecord(item)}>
              <span class="related-item-poster sim-poster">
                <b>{(item.title.match(/[A-Za-z0-9\u0600-\u06ff]/)?.[0] || 'C').toUpperCase()}</b>
                {#if relatedPosterUrls[item.uid] && !relatedPosterFailed[item.uid]}
                  <img src={relatedPosterUrls[item.uid]} alt="بوستر {item.title}"
                       width="184" height="276" loading="lazy" decoding="async"
                       onload={rememberPoster} onerror={() => handleRelatedPosterError(item)} />
                {/if}
              </span>
              <span class="related-item-title sim-t">{item.title}</span>
              <span class="related-item-meta sim-r">
                {item.imdb_rating != null ? `★ ${Number(item.imdb_rating).toFixed(1)}` : '—'}
                · {item.year}
              </span>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <footer class="synopsis-footer">
      {#if entry?.plot?.sourceUrl}
        <a class="synopsis-source" href={entry.plot.sourceUrl} target="_blank" rel="noopener noreferrer">مصدر القصة ↗</a>
      {/if}
      <a class="synopsis-source" href={imdbUrl} target="_blank" rel="noopener noreferrer">صفحة IMDb ↗</a>
    </footer>
  </div>
</dialog>
