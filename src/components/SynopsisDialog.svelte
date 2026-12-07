<script lang="ts">
  import { onMount } from 'svelte';
  import type { AwardRecognition, AwardRecipient, CatalogRecord, SynopsisEntry } from '../lib/types';
  import { loadSynopsisForRecord, verifiedStory } from '../lib/synopsis';
  import OscarCategoryGuide from './OscarCategoryGuide.svelte';
  import {
    cachePosterIfUncontrolled, deliveryUrl, originalSourceUrl, posterSet, resolvePoster
  } from '../lib/posters';

  interface Props {
    record: CatalogRecord;
    records: CatalogRecord[];
    onClose: () => void;
    onSelectRecord: (record: CatalogRecord) => void;
    onSearchPerson: (name: string) => void;
    canManageCatalog?: boolean;
    showDeleteServicePending?: boolean;
    onDeleteRecord: (record: CatalogRecord) => Promise<boolean>;
  }

  type DetailField = { label: string; value: string };

  let {
    record, records, onClose, onSelectRecord, onSearchPerson,
    canManageCatalog = false, showDeleteServicePending = false, onDeleteRecord
  }: Props = $props();
  let dialog: HTMLDialogElement;
  let deleteConfirmOpen = $state(false);
  let deleteBusy = $state(false);
  let deleteError = $state('');
  let entry = $state<SynopsisEntry | null>(null);
  let loading = $state(true);
  let error = $state('');
  let expanded = $state(false);
  let castExpanded = $state(false);
  let expandedCrew = $state<Record<string, boolean>>({});
  let awardsExpanded = $state(false);
  let mainPoster = $state('');
  let mainPosterFailed = $state(false);
  let relatedPosterUrls = $state<Record<string, string>>({});
  let relatedPosterFailed = $state<Record<string, boolean>>({});
  let mainPosterDirectFallback = false;
  let mainPosterProxyFallbackUsed = false;
  let relatedPosterProxyFallbackUsed = $state<Record<string, boolean>>({});
  let relatedReady = $state(false);
  let relatedWarmTimer = 0;
  let relatedIdleHandle: number | null = null;
  let shareStatus = $state('');
  let shareStatusTimer = 0;

  const story = $derived(verifiedStory(entry || undefined));
  const storyNeedsReview = $derived(entry?.plot?.qualityReviewRequired === true);

  const recommendationContext = $derived.by(() => {
    const rawReference = record.recommendationReference;
    if (!rawReference || typeof rawReference !== 'object') return null;
    const reference = rawReference as { title?: unknown; year?: unknown };
    const title = String(reference.title || '').trim();
    const year = Number(reference.year);
    if (!title || !Number.isInteger(year)) return null;
    const reason = typeof record.recommendationSimilarityNote === 'string'
      ? record.recommendationSimilarityNote.trim() : '';
    return { title, year, reason };
  });

  function storyMethodLabel(value?: string): string {
    const provider = String(value || '').trim().toLowerCase();
    if (provider === 'source-verified editorial') return 'صياغة تحريرية بمراجعة المصدر';
    if (provider === 'official-source editorial') return 'صياغة تحريرية من مصدر رسمي';
    if (provider === 'google translate') return 'ترجمة آلية · Google Translate';
    if (provider === 'mymemory') return 'ترجمة آلية · MyMemory';
    if (provider === 'wikipedia (arabic)') return 'النص من ويكيبيديا العربية';
    if (provider === 'other / legacy') return 'طريقة الإعداد غير محددة في السجل القديم';
    return 'طريقة إعداد النص غير مسجلة';
  }

  function formatStoryDate(value?: number): string {
    const timestamp = Number(value || 0);
    if (!Number.isFinite(timestamp) || timestamp <= 0) return '';
    return new Date(timestamp).toLocaleDateString('ar-EG', {
      day: 'numeric', month: 'long', year: 'numeric'
    });
  }

  async function copyWorkLink(): Promise<void> {
    const url = new URL(window.location.href);
    url.searchParams.set('work', record.uid);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(url.href);
      shareStatus = 'تم نسخ رابط العمل';
    } catch {
      shareStatus = 'تعذّر النسخ التلقائي؛ يمكنك نسخ الرابط من شريط العنوان.';
    }
    window.clearTimeout(shareStatusTimer);
    shareStatusTimer = window.setTimeout(() => {
      shareStatus = '';
      shareStatusTimer = 0;
    }, 2600);
  }

  function normalizeIdentityTitle(value: unknown): string {
    return String(value || '').normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’‘]/g, "'").toLocaleLowerCase()
      .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  const awardsIdentityVerified = $derived.by(() => {
    if (!entry?.awards) return true;
    const declaredId = String(record.imdb_id || '').trim();
    const posterId = String(record.poster?.id || '').trim();
    const detailId = String(detailImdbId || '').trim();
    const knownIds = [declaredId, posterId, detailId].filter(value => /^tt\d{5,12}$/.test(value));
    const idsConflict = new Set(knownIds).size > 1;
    const awardsId = String(entry.awards.imdbId || '').trim();
    const titleMatches = !!entry.title &&
      normalizeIdentityTitle(entry.title) === normalizeIdentityTitle(record.title);
    return !idsConflict && !!expectedAwardId &&
      awardsId === expectedAwardId && titleMatches &&
      Number(entry.year) === Number(record.year) && entry.kind === record.kind;
  });
  const awardsIdentityMismatch = $derived(!!entry?.awards && !awardsIdentityVerified);
  const awards = $derived(awardsIdentityVerified ? entry?.awards || null : null);
  const sourceDetails = $derived(entry?.details?.fields || []);
  // A film's main-director line should identify one lead credit, not merge every
  // episodic/secondary director into a single misleading name list. TV series
  // retain the distinct episode-director credit because they usually rotate staff.
  const details = $derived.by(() => sourceDetails.flatMap(field => {
    if (normalizeDetailLabel(field.label) !== normalizeDetailLabel('المخرجون')) return [field];
    const people = splitPersonCredits(field.value);
    return [{
      ...field,
      label: record.kind === 'movie' ? 'المخرج الرئيسي' : 'مخرجو الحلقات',
      value: people.length
        ? (record.kind === 'movie' ? people[0] : people.join('، '))
        : field.value
    }];
  }));
  const usefulDetails = $derived(details.filter(isUsefulDetail));
  const castDetail = $derived(usefulDetails.find(field =>
    normalizeDetailLabel(field.label) === normalizeDetailLabel('أبرز الممثلين')
  ) || null);
  const castPeople = $derived(castDetail ? splitPersonCredits(castDetail.value) : []);
  const primaryLabels = $derived(record.kind === 'movie'
    ? ['المدة / متوسط مدة الحلقة', 'المخرج الرئيسي', 'مدير التصوير', 'كتاب السيناريو']
    : ['عدد المواسم', 'حالة العرض', 'المدة / متوسط مدة الحلقة', 'مدير التصوير', 'كتاب السيناريو']);
  const primaryDetails = $derived.by(() =>
    primaryLabels
      .map(label => usefulDetails.find(field => normalizeDetailLabel(field.label) === normalizeDetailLabel(label)))
      .filter((field): field is DetailField => !!field)
  );
  const technicalLabels = /مصدر التقييم|تاريخ تدقيق|تنبيه جودة|مصادر التفاصيل|معرّف imdb|نوع الحضور|سياق النقاش|ملاحظة الترشيح|المجتمع المرجعي|^نوع العمل$/i;
  const secondaryDetails = $derived(
    usefulDetails.filter(field =>
      normalizeDetailLabel(field.label) !== normalizeDetailLabel('أبرز الممثلين') &&
      !primaryLabels.some(label => normalizeDetailLabel(label) === normalizeDetailLabel(field.label)) &&
      !technicalLabels.test(field.label)
    )
  );
  // Keep one compact set visible; the disclosure follows the final visible fact.
  // If no preferred fields exist, show the first useful detail before the overflow.
  const compactDetails = $derived(
    primaryDetails.length
      ? primaryDetails.filter(field => normalizeDetailLabel(field.label) !== normalizeDetailLabel('أبرز الممثلين'))
      : secondaryDetails.slice(0, 1)
  );
  const overflowDetails = $derived(
    primaryDetails.length ? secondaryDetails : secondaryDetails.slice(1)
  );
  const hasDisplayDetails = $derived(!!castDetail || compactDetails.length > 0 || overflowDetails.length > 0);
  const detailImdbId = $derived(
    String(details.find(field => /معرّف imdb/i.test(field.label))?.value || '').trim()
  );
  const expectedAwardId = $derived(
    /^tt\d{5,12}$/.test(record.imdb_id || '') ? record.imdb_id! :
    /^tt\d{5,12}$/.test(record.poster?.id || '') ? record.poster!.id! :
    /^tt\d{5,12}$/.test(detailImdbId) ? detailImdbId : ''
  );
  const awardItemCount = $derived(
    (awards?.oscars?.items?.length || 0) + (awards?.other?.items?.length || 0)
  );
  const releaseDate = $derived(
    usefulDetails.find(field => normalizeDetailLabel(field.label) === normalizeDetailLabel('تاريخ العرض الأول'))?.value ||
    record.premiere_date || ''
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
    if (!relatedReady) return [];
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

  function awardStatusLabel(status: string): string {
    return status === 'win' || status === 'award' ? 'فوز' : 'ترشيح';
  }

  function awardItemKey(item: AwardRecognition, index: number): string {
    return [item.id || 'award', item.year ?? 'undated', item.organization || '', item.category || '', index].join('|');
  }

  function awardRecipientKey(recipient: AwardRecipient, index: number): string {
    return [recipient.id || recipient.type || 'recipient', recipient.name, index].join('|');
  }

  function wikidataEntityUrl(value?: string): string {
    const raw = String(value || '').trim();
    const match = /^(?:https?:\/\/www\.wikidata\.org\/(?:entity|wiki)\/)?(Q\d+)$/i.exec(raw);
    return match ? 'https://www.wikidata.org/wiki/' + match[1].toUpperCase() : '';
  }

  function normalizeDetailLabel(value: unknown): string {
    return String(value || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
  }

  function isPersonCreditField(field: DetailField): boolean {
    const label = normalizeDetailLabel(field.label);
    return [
      'المخرجون', 'المخرج الرئيسي', 'مخرجو الحلقات', 'أبرز الممثلين',
      'مدير التصوير', 'كتاب السيناريو'
    ].includes(label);
  }

  function personCreditsForDisplay(field: DetailField): string[] {
    const people = splitPersonCredits(field.value);
    return expandedCrew[normalizeDetailLabel(field.label)] ? people : people.slice(0, 2);
  }

  function hiddenPersonCreditsCount(field: DetailField): number {
    const people = splitPersonCredits(field.value);
    return expandedCrew[normalizeDetailLabel(field.label)] ? 0 : Math.max(0, people.length - 2);
  }

  function togglePersonCredits(field: DetailField): void {
    const key = normalizeDetailLabel(field.label);
    expandedCrew = { ...expandedCrew, [key]: !expandedCrew[key] };
  }

  function splitPersonCredits(value: string): string[] {
    return [...new Set(String(value || '').split(/[،,;|]/)
      .map(name => name.replace(/\s+/g, ' ').trim())
      .filter(name => name.length >= 2 &&
        !/^(غير متاح|جارٍ|غير محدد|لا ينطبق)/i.test(name)))];
  }

  function isUsefulDetail(field: DetailField): boolean {
    const value = String(field?.value ?? '').trim();
    if (!value) return false;
    if (/^(غير متاح|جارٍ التحميل|غير محدد في السجل|لا ينطبق)/.test(value)) return false;
    if (value === 'لا يوجد تنبيه مسجل') return false;
    if (field.label === 'وضع Netflix' && value.startsWith('ليس ضمن قسم Netflix')) return false;
    return true;
  }

  function deliveredPoster(value: string): string {
    const original = originalSourceUrl(value) || value;
    return deliveryUrl(original, 'card', 'webp') || value;
  }

  function rememberPoster(event: Event): void {
    const image = event.currentTarget as HTMLImageElement;
    cachePosterIfUncontrolled(image.currentSrc || image.src);
  }

  function handleMainPosterError(): void {
    const direct = originalSourceUrl(mainPoster);
    if (direct && direct === mainPoster && !mainPosterProxyFallbackUsed) {
      // Keep direct CDN as primary, but preserve the Cloudflare image route as
      // a recovery path for a source CDN that fails for this visitor.
      mainPosterProxyFallbackUsed = true;
      mainPoster = deliveredPoster(direct);
      return;
    }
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
    if (direct && direct === current && !relatedPosterProxyFallbackUsed[item.uid]) {
      relatedPosterProxyFallbackUsed = { ...relatedPosterProxyFallbackUsed, [item.uid]: true };
      relatedPosterUrls = { ...relatedPosterUrls, [item.uid]: deliveredPoster(direct) };
      return;
    }
    if (direct && direct !== current) {
      relatedPosterProxyFallbackUsed = { ...relatedPosterProxyFallbackUsed, [item.uid]: true };
      relatedPosterUrls = { ...relatedPosterUrls, [item.uid]: direct };
      return;
    }
    relatedPosterFailed = { ...relatedPosterFailed, [item.uid]: true };
  }

  async function prepareMainPoster(): Promise<void> {
    const known = posterSet(record);
    mainPoster = known?.src ? deliveredPoster(known.src) : '';
    mainPosterFailed = false;
    mainPosterDirectFallback = false;
    mainPosterProxyFallbackUsed = false;
    if (mainPoster) return;

    const found = await resolvePoster(record);
    if (found) {
      mainPoster = deliveredPoster(found);
      mainPosterFailed = false;
    }
  }

  function prepareRelatedPosters(): void {
    relatedPosterProxyFallbackUsed = {};
    relatedPosterFailed = {};
    relatedPosterUrls = {};
    for (const item of related) {
      const known = posterSet(item);
      if (known?.src) {
        relatedPosterUrls = { ...relatedPosterUrls, [item.uid]: deliveredPoster(known.src) };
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

  let synopsisRequestId = 0;

  async function loadSynopsisDetails(): Promise<void> {
    const requestId = ++synopsisRequestId;
    loading = true;
    error = '';

    try {
      const payload = await loadSynopsisForRecord(record);
      if (requestId !== synopsisRequestId) return;
      entry = payload;
      if (!payload) {
        error = 'تعذر الوصول إلى سجل موثوق لهذا العمل. تحقق من اتصال الإنترنت ثم حاول مرة أخرى.';
      }
    } catch {
      if (requestId !== synopsisRequestId) return;
      error = 'انتهت مهلة تحميل المعلومات أو تعذر الاتصال. يمكنك إعادة المحاولة دون تحديث الصفحة.';
    } finally {
      if (requestId === synopsisRequestId) loading = false;
    }
  }

  onMount(() => {
    if (!dialog.open) dialog.showModal();
    performance.mark('cinema-detail-dialog-opened');
    try {
      performance.measure('cinema-detail-dialog-open', 'cinema-detail-dialog-click', 'cinema-detail-dialog-opened');
    } catch {}
    expanded = false;
    castExpanded = false;
    expandedCrew = {};
    awardsExpanded = false;

    // The dialog is visible before any nonessential recommendations are ranked
    // or their posters are resolved. The selected work's own data starts immediately.
    void prepareMainPoster();
    void loadSynopsisDetails();

    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    const warmRelated = () => {
      relatedReady = true;
      window.requestAnimationFrame(() => prepareRelatedPosters());
    };
    if (idleWindow.requestIdleCallback) {
      relatedIdleHandle = idleWindow.requestIdleCallback(warmRelated, { timeout: 900 });
    } else {
      relatedWarmTimer = window.setTimeout(warmRelated, 100);
    }

    return () => {
      synopsisRequestId++;
      if (relatedWarmTimer) window.clearTimeout(relatedWarmTimer);
      if (relatedIdleHandle !== null) idleWindow.cancelIdleCallback?.(relatedIdleHandle);
      if (shareStatusTimer) window.clearTimeout(shareStatusTimer);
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

  async function confirmDeleteRecord(): Promise<void> {
    if (!canManageCatalog || deleteBusy) return;
    deleteBusy = true;
    deleteError = '';
    try {
      const accepted = await onDeleteRecord(record);
      if (accepted) close();
      else deleteError = 'لم يتم قبول طلب الحذف. حاول مرة أخرى.';
    } catch (error) {
      deleteError = error instanceof Error ? error.message : 'تعذر إرسال طلب الحذف.';
    } finally {
      deleteBusy = false;
    }
  }
</script>


<dialog class="synopsis-dialog" bind:this={dialog} onclose={onClose} onclick={closeOnBackdrop}>
  <div class="synopsis-panel" dir="rtl">
    <header class="synopsis-header detail-topbar">
      <div class="detail-topbar-brand">
        <span class="detail-topbar-mark">C</span>
        <div>
          <b>ملف العمل</b>
          <small>معلومات وتفاصيل موثقة</small>
        </div>
      </div>
      <button class="modal-close" type="button" aria-label="إغلاق التفاصيل" onclick={close}>×</button>
    </header>

    <section class="synopsis-overview detail-hero" aria-label="ملصق العمل ومعلوماته">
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

      <div class="synopsis-heading detail-heading">
        <div class="detail-eyebrow">
          <span>{record.kind === 'movie' ? 'فيلم سينمائي' : 'مسلسل تلفزيوني'}</span>
          {#if releaseDate}
            <span>العرض الأول · {releaseDate}</span>
          {/if}
        </div>
        <div class="synopsis-heading-top">
          <h2>{record.title}</h2>
        </div>
        <div class="synopsis-meta detail-meta">
          <span class="synopsis-rating"><b>{rating}</b> IMDb</span>
          <span>{record.year}</span>
          <span>{votes} صوت</span>
        </div>
        {#if genres.length}
          <div class="synopsis-genres detail-genres">
            {#each genres as genre}
              <span>{genre}</span>
            {/each}
          </div>
        {/if}
        <div class="synopsis-external-links detail-links">
          <a class="synopsis-watch" href={imdbUrl} target="_blank" rel="noopener noreferrer">فتح صفحة IMDb ↗</a>
          <button type="button" onclick={copyWorkLink} aria-label="نسخ رابط صفحة العمل">نسخ رابط العمل ↗</button>
          {#if shareStatus}<span class="story-share-status" role="status" aria-live="polite">{shareStatus}</span>{/if}
        </div>
      </div>
    </section>

    <section class="synopsis-quick-info detail-facts detail-facts-unified" aria-label="المعلومات الفنية">
      {#if loading}
        <div class="quick-loading detail-skeleton" role="status" aria-live="polite">
          <span></span><span></span><span></span>
        </div>
      {:else if error}
        <div class="detail-unavailable" role="alert" aria-live="assertive">
          <b>تعذر تحميل المعلومات الفنية</b>
          <p>{error}</p>
          <button class="detail-retry-action" type="button" onclick={() => void loadSynopsisDetails()}>
            إعادة تحميل المعلومات
          </button>
        </div>
      {:else if hasDisplayDetails}
        {#if castDetail}
          <div class="detail-featured-cast">
            <div class="detail-featured-cast-head">
              <span>أبرز الممثلين</span>
              <small>{castPeople.length} أسماء</small>
            </div>
            <div class="detail-person-links" aria-label="أبرز الممثلين">
              {#each (castExpanded ? castPeople : castPeople.slice(0, 5)) as person (person)}
                <button class="detail-person-link" type="button"
                        aria-label={"عرض جميع أعمال " + person}
                        title={"البحث عن جميع أعمال " + person}
                        onclick={() => onSearchPerson(person)}>{person}</button>
              {/each}
            </div>
            {#if castPeople.length > 5}
              <button class="detail-person-more" type="button" aria-expanded={castExpanded}
                      onclick={() => castExpanded = !castExpanded}>
                {castExpanded ? 'عرض عدد أقل' : `عرض المزيد (${castPeople.length - 5})`}
              </button>
            {/if}
          </div>
        {/if}
        {#each compactDetails as field}
          <div class="detail-fact-cell">
            <span>{field.label}</span>
            {#if isPersonCreditField(field)}
              <div class="detail-person-links" aria-label={field.label}>
                {#each personCreditsForDisplay(field) as person (person)}
                  <button
                    class="detail-person-link"
                    type="button"
                    aria-label={"عرض جميع أعمال " + person}
                    title={"البحث عن جميع أعمال " + person}
                    onclick={() => onSearchPerson(person)}
                  >{person}</button>
                {/each}
                  {#if hiddenPersonCreditsCount(field) > 0}
                    <button class="detail-person-more" type="button"
                            aria-expanded={!!expandedCrew[normalizeDetailLabel(field.label)]}
                            onclick={() => togglePersonCredits(field)}>
                      المزيد ({hiddenPersonCreditsCount(field)})
                    </button>
                  {:else if expandedCrew[normalizeDetailLabel(field.label)]}
                    <button class="detail-person-more" type="button" aria-expanded="true"
                            onclick={() => togglePersonCredits(field)}>عرض أقل</button>
                  {/if}
              </div>
            {:else}
              <b>{field.value}</b>
            {/if}
          </div>
        {/each}
        <div id="synopsis-secondary-details" class="detail-secondary-details" class:expanded={expanded}>
          {#if expanded}
            {#each overflowDetails as field}
              <div class="detail-fact-cell secondary-detail-cell">
                <span>{field.label}</span>
                {#if isPersonCreditField(field)}
                  <div class="detail-person-links" aria-label={field.label}>
                    {#each personCreditsForDisplay(field) as person (person)}
                      <button
                        class="detail-person-link"
                        type="button"
                        aria-label={"عرض جميع أعمال " + person}
                        title={"البحث عن جميع أعمال " + person}
                        onclick={() => onSearchPerson(person)}
                      >{person}</button>
                    {/each}
                  {#if hiddenPersonCreditsCount(field) > 0}
                    <button class="detail-person-more" type="button"
                            aria-expanded={!!expandedCrew[normalizeDetailLabel(field.label)]}
                            onclick={() => togglePersonCredits(field)}>
                      المزيد ({hiddenPersonCreditsCount(field)})
                    </button>
                  {:else if expandedCrew[normalizeDetailLabel(field.label)]}
                    <button class="detail-person-more" type="button" aria-expanded="true"
                            onclick={() => togglePersonCredits(field)}>عرض أقل</button>
                  {/if}
                  </div>
                {:else}
                  <b>{field.value}</b>
                {/if}
              </div>
            {/each}
          {/if}
        </div>
        {#if overflowDetails.length}
          <button
            class="detail-inline-toggle"
            type="button"
            aria-expanded={expanded}
            aria-controls="synopsis-secondary-details"
            onclick={() => expanded = !expanded}
          >
            <span>{expanded ? 'إخفاء التفاصيل' : 'تفاصيل إضافية'}</span>
            <small>{overflowDetails.length}</small>
            <b aria-hidden="true">{expanded ? '−' : '+'}</b>
          </button>
        {/if}
      {:else}
        <div class="detail-data-empty">
          <b>المعلومات الفنية التفصيلية غير متاحة لهذا العمل</b>
          <span>بيانات التقييم والسنة والتصنيفات ظاهرة بالأعلى، ولن نعرض معلومات غير موثقة.</span>
        </div>
      {/if}
    </section>

    <section class="synopsis-story story-content detail-story">
      <div class="synopsis-story-head story-title-row">
        <div class="detail-section-symbol" aria-hidden="true">▤</div>
        <div class="detail-section-heading">
          <h3>قصة العمل</h3>
          <small>ملخص دون حرق للأحداث</small>
        </div>
        <span class="synopsis-story-sub">القصة</span>
      </div>
      {#if loading}
        <div class="story-loading">
          <span></span><span></span><span></span>
        </div>
      {:else if story}
        <p class="synopsis-text story-text">{story}</p>
      {:else if storyNeedsReview}
        <div class="detail-unavailable">
          <b>القصة محفوظة وتحتاج مراجعة تحريرية</b>
          <p>احتفظنا بالنص ومصدره، لكننا نحجبه مؤقتًا إذا كان إشعار خصوصية أو اشتراك، أو وصف حلقة منفردة، أو نصًا مكررًا لعمل آخر، أو لم يجتز فحص الصياغة وخلوه من الحرق. بقية التفاصيل والجوائز تظل متاحة.</p>
        </div>
      {:else}
        <div class="detail-unavailable">
          <b>{error ? 'تعذر تحميل القصة' : 'لا توجد قصة موثقة متاحة حاليًا'}</b>
          <p>{error || 'لم نعثر على ملخص اجتاز التحقق من هوية العمل وخلوه من الحرق. بقية المعلومات الفنية والجوائز تظل متاحة أدناه.'}</p>
          {#if error}
            <button class="detail-retry-action" type="button" onclick={() => void loadSynopsisDetails()}>
              إعادة المحاولة
            </button>
          {/if}
        </div>
      {/if}
      {#if entry?.plot?.sourceUrl}
        <div class="story-provenance" aria-label="مصدر القصة وطريقة إعدادها">
          <span class="story-provenance-label">مصدر القصة</span>
          <a href={entry.plot.sourceUrl} target="_blank" rel="noopener noreferrer">
            {entry.plot.source || 'المصدر الأصلي'} ↗
          </a>
          <span>{storyMethodLabel(entry.plot.translationProvider)}</span>
          {#if entry.plot.t}
            <time>{'آخر تحديث: ' + formatStoryDate(entry.plot.t)}</time>
          {/if}
        </div>
      {/if}
      {#if recommendationContext}
        <aside class="recommendation-context" aria-label="سبب ترشيح هذا العمل">
          <div class="recommendation-context-heading">تفاصيل التشابه</div>
          <div class="recommendation-reference">
            <span>مرجع التشابه</span>
            <strong>{recommendationContext.title} ({recommendationContext.year})</strong>
          </div>
          {#if recommendationContext.reason}
            <div class="recommendation-reason">
              <span>سبب التشابه</span>
              <p>{recommendationContext.reason}</p>
            </div>
          {/if}
        </aside>
      {/if}
      {#if showDeleteServicePending}
        <p class="detail-delete-pending">زر الحذف سيظهر هنا بعد تفعيل خدمة الحذف على الخادم</p>
      {/if}
      {#if canManageCatalog}
        <div class="detail-delete-work">
          {#if deleteConfirmOpen}
            <div class="detail-delete-confirm" role="alert">
              <b>تأكيد حذف العمل</b>
              <p>سيتم حذف {record.title} من الأرشيف والكتالوج، بما في ذلك أي ظهور مطابق له في الأقسام الأخرى. لا يمكن التراجع عن العملية من الموقع.</p>
              <div>
                <button class="detail-delete-confirm-action" type="button" disabled={deleteBusy}
                  onclick={confirmDeleteRecord}>
                  {deleteBusy ? 'جارٍ إرسال طلب الحذف…' : 'تأكيد الحذف'}
                </button>
                <button class="detail-delete-cancel" type="button" disabled={deleteBusy}
                  onclick={() => { deleteConfirmOpen = false; deleteError = ''; }}>إلغاء</button>
              </div>
              {#if deleteError}<small>{deleteError}</small>{/if}
            </div>
          {:else}
            <button class="detail-delete-trigger" type="button"
              onclick={() => { deleteConfirmOpen = true; deleteError = ''; }}>
              <span aria-hidden="true">⌫</span>
              حذف العمل من الموقع والكتالوج
            </button>
          {/if}
        </div>
      {/if}
    </section>

    <section class="synopsis-awards detail-awards" aria-label="الجوائز والترشيحات الخاصة بـ {record.title}">
      <div class="awards-heading detail-awards-heading">
        <div class="detail-section-symbol" aria-hidden="true">✦</div>
        <div class="detail-section-heading">
          <h3>الجوائز والترشيحات</h3>
          <small>السجلات المتاحة لهذا العمل فقط</small>
        </div>
        {#if loading}
          <span class="detail-awards-status muted">جارٍ التحميل</span>
        {:else if error}
          <span class="detail-awards-status muted">تعذر التحميل</span>
        {:else if awards?.status === 'available'}
          <span class="detail-awards-status">سجل متاح</span>
        {:else}
          <span class="detail-awards-status muted">توثيق محدود</span>
        {/if}
      </div>

      {#if loading}
        <div class="awards-loading" role="status" aria-live="polite">
          <span class="loading-spinner" aria-hidden="true"></span>
          <span>جارٍ تحميل سجل الجوائز…</span>
        </div>
      {:else if error}
        <div class="detail-unavailable" role="alert" aria-live="assertive">
          <b>تعذر تحميل سجل الجوائز</b>
          <p>{error} لم نعتبر البيانات المفقودة صفرًا ولم نستبدلها بأرقام تقديرية.</p>
          <button class="detail-retry-action" type="button" onclick={() => void loadSynopsisDetails()}>
            إعادة المحاولة
          </button>
        </div>
      {:else if awardsIdentityMismatch}
        <div class="detail-unavailable">
          <b>تم إخفاء سجل الجوائز لحماية دقة البيانات</b>
          <p>معرّف سجل الجوائز لا يطابق هوية {record.title}، لذلك لن نعرضه.</p>
        </div>
      {:else if awards?.status === 'available'}
        <div class="awards-metrics detail-award-metrics">
          {#if record.kind === 'movie'}
            <div class="awards-metric detail-award-metric">
              <span>فوز بالأوسكار</span>
              <b>{awards.oscars ? awards.oscars.wins : '—'}</b>
            </div>
            <div class="awards-metric detail-award-metric">
              <span>ترشيحات الأوسكار (شاملة للفوز)</span>
              <b>{awards.oscars ? awards.oscars.nominations : '—'}</b>
            </div>
            <div class="awards-metric detail-award-metric">
              <span>جوائز أخرى</span>
              <b>{awards.other?.status === 'available' ? (awards.other.wins ?? 0) + ' فوز' : '—'}</b>
              {#if awards.other?.status === 'available'}
                <small>{awards.other.nominations ?? 0} ترشيح</small>
              {/if}
            </div>
          {:else}
            <div class="awards-metric detail-award-metric">
              <span>جوائز موثقة</span>
              <b>{awards.other?.status === 'available' ? (awards.other.wins ?? 0) : '—'}</b>
            </div>
            <div class="awards-metric detail-award-metric">
              <span>ترشيحات موثقة</span>
              <b>{awards.other?.status === 'available' ? (awards.other.nominations ?? 0) : '—'}</b>
            </div>
            <div class="awards-metric detail-award-metric">
              <span>سجلات تفصيلية</span>
              <b>{awardItemCount}</b>
            </div>
          {/if}
        </div>

        {#if awards.other?.status === 'not_found'}
          <p class="awards-no-other detail-award-note">لم يُعثر على سجل إضافي في المصدر المرتبط. غياب السجل لا يعني أن العمل لم يحصل على جوائز.</p>
        {/if}

        {#if awardItemCount > 0 || (record.kind === 'movie' && awards.oscars?.items?.length)}
          <button class="awards-more-toggle detail-awards-toggle" type="button"
                  aria-expanded={awardsExpanded} onclick={() => awardsExpanded = !awardsExpanded}>
            <span>{awardsExpanded ? 'إخفاء السجلات التفصيلية' : 'عرض السجلات والتفاصيل'}</span>
            <small>{awardItemCount}</small>
            <b aria-hidden="true">{awardsExpanded ? '−' : '+'}</b>
          </button>
          {#if awardsExpanded}
            {#if awards.other?.items?.length}
              <div class="awards-list detail-awards-list">
                <div class="awards-list-title">
                  <b>الجوائز الأخرى المسجلة</b>
                  <span>{awards.other.items.length} سجل</span>
                </div>
                {#each awards.other.items as item, i (awardItemKey(item, i))}
                  <div class="awards-list-item">
                    <span class="awards-list-status" class:won={item.status === 'win' || item.status === 'award'}>
                      {awardStatusLabel(item.status)}
                    </span>
                    <div class="awards-list-copy">
                      <b>{item.category}</b>
                      {#if item.organization && item.organization !== 'جوائز أخرى'}
                        <span>{item.organization}</span>
                      {/if}
                      {#if item.recipients?.length}
                        <div class="detail-award-recipients" aria-label="مستلمو الجائزة">
                          {#each item.recipients as recipient, recipientIndex (awardRecipientKey(recipient, recipientIndex))}
                            <span class="detail-award-recipient">
                              <small class="detail-award-recipient-kind">
                                {recipient.type === 'work' ? 'العمل' : recipient.type === 'person' ? 'الشخص' : 'المستلم'}
                              </small>
                              {#if wikidataEntityUrl(recipient.id)}
                                <a href={wikidataEntityUrl(recipient.id)} target="_blank" rel="noopener noreferrer"
                                   aria-label={"فتح سجل " + recipient.name + " على Wikidata"}>{recipient.name}</a>
                              {:else}
                                <b>{recipient.name}</b>
                              {/if}
                              {#if recipient.status}
                                <small class:won={recipient.status === 'win' || recipient.status === 'award'}>
                                  {awardStatusLabel(recipient.status)}
                                </small>
                              {/if}
                            </span>
                          {/each}
                        </div>
                      {/if}
                    </div>
                    {#if item.year}<time>{item.year}</time>{/if}
                  </div>
                {/each}
              </div>
            {/if}
            {#if record.kind === 'movie' && awards.oscars?.items?.length}
              <OscarCategoryGuide nominations={awards.oscars.items} workTitle={record.title} details={usefulDetails} />
            {/if}
          {/if}
        {/if}

        <div class="awards-footnote detail-award-footnote">
          <span>الأرقام مقتصرة على السجلات الموثقة في المصادر المتصلة؛ وقد تعرض القائمة أحدث 12 سجلًا تفصيليًا فقط.</span>
          <div class="awards-source-links">
            {#if awards.sourceUrl}
              <a href={awards.sourceUrl} target="_blank" rel="noopener noreferrer">المصدر ↗</a>
            {/if}
            {#if awards.wikidataUrl}
              <a href={awards.wikidataUrl} target="_blank" rel="noopener noreferrer">Wikidata ↗</a>
            {/if}
          </div>
        </div>
      {:else}
        <div class="detail-awards-empty">
          <span class="detail-awards-empty-mark">✧</span>
          <div>
            <b>لا يوجد سجل جوائز موثق متاح حاليًا</b>
            <p>{record.kind === 'series'
              ? 'تغطية الجوائز التلفزيونية ليست مكتملة في المصادر الحالية.'
              : 'لم نعثر على سجل مطابق في المصادر المتصلة. هذا لا يثبت أن الفيلم لم يفز أو يُرشّح.'}</p>
          </div>
        </div>
      {/if}
    </section>

    {#if record.popNote}
      <section class="community-note detail-community">
        <div class="detail-section-symbol">✧</div>
        <div>
          <h3>لماذا اختير في قسم الشعبية؟</h3>
          <p>{record.popNote}</p>
          {#if record.popSourceUrl}
            <a class="source-link" href={record.popSourceUrl} target="_blank" rel="noopener noreferrer">مصدر نقاشات الجمهور ↗</a>
          {/if}
        </div>
      </section>
    {/if}

    {#if related.length}
      <section class="synopsis-similar related-section detail-related">
        <div class="detail-related-head">
          <div>
            <h3>قد يعجبك أيضًا</h3>
            <small>أعمال تشترك معه في النوع</small>
          </div>
        </div>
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
                {(item.imdb_rating != null ? '★ ' + Number(item.imdb_rating).toFixed(1) : '—')}
                · {item.year}
              </span>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <footer class="synopsis-footer detail-footer">
      <span>البيانات محفوظة ومراجعة قدر الإمكان</span>
      <div>
        <a class="synopsis-source" href={imdbUrl} target="_blank" rel="noopener noreferrer">IMDb ↗</a>
        {#if entry?.plot?.sourceUrl}
          <a class="synopsis-source" href={entry.plot.sourceUrl} target="_blank" rel="noopener noreferrer">مصدر القصة ↗</a>
        {/if}
      </div>
    </footer>
  </div>
</dialog>

<style>
  .detail-person-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 5px;
    min-width: 0;
  }

  .detail-person-link {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    min-height: 21px;
    max-width: 100%;
    padding: 2px 6px;
    border: 1px solid rgba(200, 166, 109, .24);
    border-radius: 5px;
    background: rgba(200, 166, 109, .07);
    color: #e6c48e;
    font: inherit;
    font-size: 10px;
    font-weight: 750;
    line-height: 1.45;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: border-color .16s ease, background .16s ease, color .16s ease;
  }

  .detail-person-link:hover {
    border-color: rgba(200, 166, 109, .58);
    background: rgba(200, 166, 109, .15);
    color: #f3d8a9;
  }

  .detail-person-link:focus-visible {
    outline: 2px solid #c8a66d;
    outline-offset: 2px;
  }

  .detail-featured-cast {
    grid-column: 1 / -1;
    display: grid;
    gap: 7px;
    min-width: 0;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(200, 166, 109, .2);
    background: linear-gradient(105deg, rgba(200, 166, 109, .09), rgba(200, 166, 109, .025));
  }

  .detail-featured-cast-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .detail-featured-cast-head > span {
    color: #d7c09b;
    font-size: 10px;
    font-weight: 850;
  }

  .detail-featured-cast-head > small {
    color: #858f9d;
    font-size: 8px;
    font-weight: 700;
  }

  .detail-person-more {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: fit-content;
    min-height: 21px;
    padding: 2px 7px;
    border: 1px solid rgba(200, 166, 109, .2);
    border-radius: 5px;
    background: rgba(200, 166, 109, .06);
    color: #c8ad7d;
    font: inherit;
    font-size: 9px;
    font-weight: 800;
    cursor: pointer;
  }

  .detail-person-more:hover {
    border-color: rgba(200, 166, 109, .48);
    background: rgba(200, 166, 109, .12);
    color: #f0d5a5;
  }

  .detail-person-more:focus-visible {
    outline: 2px solid #c8a66d;
    outline-offset: 2px;
  }

  @media (max-width: 560px) {
    .detail-person-links { gap: 3px 4px; }
    .detail-person-link { min-height: 20px; padding: 2px 5px; font-size: 9px; }
  }

  .recommendation-context {
    display: grid;
    gap: 9px;
    text-align: start;
    margin-top: 14px;
    padding: 12px 14px;
    border: 1px solid rgba(200, 166, 109, .3);
    border-radius: 9px;
    background: linear-gradient(120deg, rgba(200, 166, 109, .09), rgba(200, 166, 109, .025));
  }

  .recommendation-context-heading {
    color: #d9bd8e;
    font-size: 11px;
    font-weight: 850;
  }

  .recommendation-reference,
  .recommendation-reason {
    display: grid;
    gap: 4px;
  }

  .recommendation-reference > span,
  .recommendation-reason > span {
    color: #8e9aaa;
    font-size: 10px;
    font-weight: 750;
  }

  .recommendation-reference strong {
    color: #f0e1c3;
    font-size: 12px;
    line-height: 1.5;
  }

  .recommendation-reason p {
    margin: 0;
    color: #c1c8d2;
    font-size: 12px;
    line-height: 1.8;
  }

</style>
