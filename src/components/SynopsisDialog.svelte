<script lang="ts">
  import { onMount } from 'svelte';
  import type { CatalogRecord, SynopsisEntry } from '../lib/types';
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
  }

  type DetailField = { label: string; value: string };

  let { record, records, onClose, onSelectRecord }: Props = $props();
  let dialog: HTMLDialogElement;
  let entry = $state<SynopsisEntry | null>(null);
  let loading = $state(true);
  let error = $state('');
  let expanded = $state(false);
  let awardsExpanded = $state(false);
  let mainPoster = $state('');
  let mainPosterFailed = $state(false);
  let relatedPosterUrls = $state<Record<string, string>>({});
  let relatedPosterFailed = $state<Record<string, boolean>>({});
  let mainPosterDirectFallback = false;

  const story = $derived(verifiedStory(entry || undefined));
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
    const expectedId = declaredId || posterId;
    const idsConflict = /^tt\d{5,12}$/.test(declaredId) &&
      /^tt\d{5,12}$/.test(posterId) && declaredId !== posterId;
    const awardsId = String(entry.awards.imdbId || '').trim();
    const titleMatches = !!entry.title &&
      normalizeIdentityTitle(entry.title) === normalizeIdentityTitle(record.title);
    return !idsConflict && !!expectedId && /^tt\d{5,12}$/.test(expectedId) &&
      awardsId === expectedId && titleMatches &&
      Number(entry.year) === Number(record.year) && entry.kind === record.kind;
  });
  const awardsIdentityMismatch = $derived(!!entry?.awards && !awardsIdentityVerified);
  const awards = $derived(awardsIdentityVerified ? entry?.awards || null : null);
  const details = $derived(entry?.details?.fields || []);
  const usefulDetails = $derived(details.filter(isUsefulDetail));
  const primaryLabels = $derived(record.kind === 'movie'
    ? ['المدة / متوسط مدة الحلقة', 'المخرجون', 'أبرز الممثلين']
    : ['عدد المواسم', 'حالة العرض', 'المخرجون', 'أبرز الممثلين']);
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

  function awardStatusLabel(status: string): string {
    return status === 'win' || status === 'award' ? 'فوز' : 'ترشيح';
  }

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
    awardsExpanded = false;
    void prepareMainPoster();
    prepareRelatedPosters();

    void loadSynopsisForRecord(record).then(payload => {
      entry = payload;
      if (!payload) {
        error = 'لم يتم العثور على سجل موثوق لهذا العمل. أعد تحميل الصفحة لتحديث بيانات الأرشيف.';
      }
    }).catch(() => {
      error = 'تعذر الوصول إلى ملفات المعلومات. حاول تحديث الصفحة؛ سيعيد الأرشيف محاولة التحميل من المصدر الاحتياطي.';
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

    {#if loading}
      <div class="synopsis-quick-info quick-loading" aria-label="تحميل المعلومات الأساسية">
        <span></span><span></span><span></span>
      </div>
    {:else if error}
      <section class="synopsis-quick-info" aria-label="حالة تحميل المعلومات">
        <p class="story-empty" role="status">{error}</p>
      </section>
    {:else if primaryDetails.length}
      <section class="synopsis-quick-info" aria-label="أهم المعلومات">
        {#each primaryDetails as field}
          <div class="quick-info-item" class:wide={field.label === 'أبرز الممثلين'}>
            <span>{field.label}</span>
            <b>{field.value}</b>
          </div>
        {/each}
      </section>
    {/if}

    {#if secondaryDetails.length}
      <button class="details-mini-toggle" type="button" aria-expanded={expanded}
              aria-controls="synopsis-extra-details" onclick={() => expanded = !expanded}>
        <span>{expanded ? 'إخفاء التفاصيل الإضافية' : 'المزيد من المعلومات'}</span>
        <small>{secondaryDetails.length}</small>
        <b aria-hidden="true">{expanded ? '−' : '+'}</b>
      </button>
    {/if}

    <section id="synopsis-extra-details" class="synopsis-extra compact-extra" hidden={!expanded}
             aria-label="تفاصيل ومعلومات إضافية">
      <div class="extra-section-title">
        <span>تفاصيل إضافية</span>
        <small>{secondaryDetails.length} معلومات</small>
      </div>
      <div class="extra-grid">
        {#each secondaryDetails as field}
          <div class="extra-item">
            <span>{field.label}</span>
            <b>{field.value}</b>
          </div>
        {/each}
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

    <section class="synopsis-awards" aria-label="الجوائز والترشيحات الخاصة بـ {record.title}">
      {#if loading}
        <div class="awards-heading">
          <span class="awards-symbol" aria-hidden="true">✦</span>
          <div>
            <h3>الجوائز والترشيحات</h3>
            <p>الأوسكار والجوائز الأخرى</p>
          </div>
          <span class="awards-source-tag">AWARDS</span>
        </div>
        <div class="awards-loading" role="status" aria-live="polite">
          <span class="loading-spinner" aria-hidden="true"></span>
          <span>جارٍ تحميل بيانات الجوائز المحفوظة…</span>
        </div>
      {:else if awardsIdentityMismatch}
        <div class="awards-empty-content">
          <span class="awards-symbol" aria-hidden="true">✦</span>
          <div>
            <b>تم إخفاء سجل الجوائز لعدم تطابق هوية العمل</b>
            <p>المعرّف أو عنوان سجل الجوائز لا يطابق الفيلم أو المسلسل المفتوح حاليًا. أوقفنا عرضه بدلًا من إظهار أسماء أو ترشيحات قد تخص عملًا آخر.</p>
          </div>
        </div>
      {:else if awards?.status === 'available'}
        <div class="awards-heading">
          <span class="awards-symbol" aria-hidden="true">✦</span>
          <div>
            <h3>الجوائز والترشيحات</h3>
            <p>سجل موثق للجوائز الرئيسية الخاصة بـ {record.title}</p>
          </div>
          <span class="awards-source-tag">AWARDS</span>
        </div>

        <div class="awards-metrics">
          <div class="awards-metric oscar-win">
            <span>فوز بالأوسكار</span>
            <b>{awards.oscars ? awards.oscars.wins : '—'}</b>
            <small>{awards.oscars
              ? (awards.oscars.specialAwards == null
                ? 'فوز تنافسي · دون التكريمات الخاصة'
                : `فوز تنافسي · ${awards.oscars.specialAwards} تكريم خاص`)
              : 'لا توجد بيانات أوسكار موثقة في المصدر لهذا العمل'}</small>
          </div>
          <div class="awards-metric oscar-nominations">
            <span>ترشيحات الأوسكار</span>
            <b>{awards.oscars?.nominations ?? '—'}</b>
            <small>{awards.oscars ? 'تشمل الترشيحات الفائزة' : 'لا يوجد سجل أوسكار موثق لهذا العمل'}</small>
          </div>
          <div class="awards-metric other-wins">
            <span>جوائز أخرى</span>
            <b>{awards.other?.status === 'available' ? (awards.other.wins ?? 0) : '—'}</b>
            <small>{awards.other?.status === 'available'
              ? `${awards.other.nominations ?? 0} ترشيحات أخرى`
              : awards.other?.status === 'not_found'
                ? 'لم يُعثر على سجل آخر في المصدر المرتبط'
                : 'مصدر الجوائز الأخرى غير متصل'}</small>
          </div>
        </div>

        {#if awards.other?.status === 'available' && awards.other.items?.length}
          <div class="awards-list">
            <div class="awards-list-title">
              <b>أبرز الجوائز الأخرى</b>
              <span>{awards.other.items.length} سجلات</span>
            </div>
            {#each awards.other.items.slice(0, awardsExpanded ? awards.other.items.length : 4) as item}
              <div class="awards-list-item">
                <span class="awards-list-status" class:won={item.status === 'win' || item.status === 'award'}>
                  {awardStatusLabel(item.status)}
                </span>
                <div class="awards-list-copy">
                  <b>{item.category}</b>
                  <span>{item.organization}</span>
                </div>
                {#if item.year}
                  <time>{item.year}</time>
                {/if}
              </div>
            {/each}
          </div>
          {#if awards.other.items.length > 4}
            <button class="awards-more-toggle" type="button" aria-expanded={awardsExpanded}
                    onclick={() => awardsExpanded = !awardsExpanded}>
              {awardsExpanded ? 'عرض عدد أقل' : 'عرض كل الجوائز'}
              <b aria-hidden="true">{awardsExpanded ? '−' : '+'}</b>
            </button>
          {/if}
        {:else if awards.other?.status === 'available'}
          <p class="awards-no-other">لا توجد جوائز أخرى مسجلة لهذا العمل في المصدر الحالي.</p>
        {:else if awards.other?.status === 'not_found'}
          <p class="awards-no-other">لم يُعثر على سجل جوائز إضافي مطابق في المصدر المتصل. هذا لا يثبت أن العمل لم يحصل على جوائز أخرى.</p>
        {:else}
          <p class="awards-no-other">أرقام الجوائز غير الأوسكارية ستظهر عند تفعيل مصدرها، ولم يتم احتسابها كصفر.</p>
        {/if}

        <div class="awards-footnote">
          <span>تُدمج السجلات المتكررة للفئة والحفل الواحد حتى لا يُحسب ترشيح العمل أكثر من مرة. قد تختلف التغطية حسب المصدر.</span>
          <div class="awards-source-links">
            {#if awards.sourceUrl}
              <a href={awards.sourceUrl} target="_blank" rel="noopener noreferrer">السجل الكامل ↗</a>
            {/if}
            {#if awards.wikidataUrl}
              <a href={awards.wikidataUrl} target="_blank" rel="noopener noreferrer">Wikidata ↗</a>
            {/if}
          </div>
        </div>
        <div class="awards-attribution">{[
          awards.source.includes('AwardDB') ? 'AwardDB' : '',
          awards.source.includes('OscarBase') ? 'OscarBase' : '',
          awards.source.includes('Wikidata') ? 'Wikidata' : ''
        ].filter(Boolean).join(' + ') || awards.source} · بيانات محفوظة مسبقًا؛ تغطية Wikidata تعتمد على السجلات المتاحة ومراجعها.</div>
      {:else if awards?.status === 'not_found'}
        <div class="awards-empty-content">
          <span class="awards-symbol" aria-hidden="true">✦</span>
          <div>
            <b>بيانات الجوائز غير متاحة لهذا العمل</b>
            <p>لم نعثر على ترشيحات أو جوائز مرتبطة بهذا العمل في المصادر المتصلة حتى الآن. هذا لا يثبت أنه لم يحصل على جوائز؛ بعض الجهات والأعمال لا تملك سجلات مكتملة.</p>
          </div>
        </div>
      {:else if record.kind === 'series'}
        <div class="awards-empty-content">
          <span class="awards-symbol" aria-hidden="true">✦</span>
          <div>
            <b>جوائز المسلسلات</b>
            <p>جوائز الأوسكار مخصصة للأفلام السينمائية المؤهلة، أما المسلسلات فتُعرض جوائزها التلفزيونية عند وجود سجل موثق مثل Emmy وGolden Globes وSAG وCritics’ Choice. غياب السجل هنا لا يعني أن المسلسل لم يُرشّح أو يفز.</p>
          </div>
        </div>
      {:else}
        <div class="awards-empty-content">
          <span class="awards-symbol" aria-hidden="true">✦</span>
          <div>
            <b>{error ? 'تعذر تحميل سجل الجوائز' : 'لم نعثر على بيانات جوائز مرتبطة بهذا الفيلم في المصادر الحالية'}</b>
            <p>{error
              ? 'تعذر تحميل ملف تفاصيل العمل. أعد فتح التفاصيل بعد التأكد من الاتصال.'
              : 'لم يظهر سجل موثق لهذا الفيلم في OscarBase أو Wikidata. التغطية ليست مكتملة لكل الجوائز أو الأعمال، لذلك لا نعتبر غياب السجل دليلًا على عدم حصوله على جوائز.'}</p>
          </div>
        </div>
      {/if}
      <OscarCategoryGuide nominations={awards?.oscars?.items || []} workTitle={record.title} details={usefulDetails} />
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
