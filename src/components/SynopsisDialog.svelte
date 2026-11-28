<script lang="ts">
  import { onMount } from 'svelte';
  import type { CatalogRecord, SynopsisEntry } from '../lib/types';
  import { loadSynopsisYear, verifiedStory } from '../lib/synopsis';

  interface Props {
    record: CatalogRecord;
    records: CatalogRecord[];
    onClose: () => void;
    onSelectRecord: (record: CatalogRecord) => void;
  }

  let { record, records, onClose, onSelectRecord }: Props = $props();
  let dialog: HTMLDialogElement;
  let entry = $state<SynopsisEntry | null>(null);
  let loading = $state(true);
  let error = $state('');
  let expanded = $state(false);
  const story = $derived(verifiedStory(entry || undefined));
  const details = $derived(entry?.details?.fields || []);
  const imdbId = $derived(
    /^tt\d{5,12}$/.test(record.imdb_id || '') ? record.imdb_id! :
    /^tt\d{5,12}$/.test(record.poster?.id || '') ? record.poster!.id! : ''
  );
  const imdbUrl = $derived(imdbId
    ? `https://www.imdb.com/title/${imdbId}/`
    : `https://www.imdb.com/find/?q=${encodeURIComponent(record.title + ' ' + record.year)}`);
  const related = $derived(records
    .filter(item => item.uid !== record.uid && item.kind === record.kind &&
      item.genreTags.some(tag => record.genreTags.includes(tag)))
    .sort((a, b) => (Number(b.imdb_rating) || 0) - (Number(a.imdb_rating) || 0))
    .slice(0, 4));

  onMount(() => {
    dialog.showModal();
    void loadSynopsisYear(record.year).then(payload => {
      entry = payload[record.uid] || null;
    }).catch(() => {
      error = 'تعذر تحميل القصة الآن. تحقق من الاتصال وحاول مرة أخرى.';
    }).finally(() => { loading = false; });
    return () => {
      if (dialog.open) dialog.close();
    };
  });

  function close() {
    if (dialog.open) dialog.close();
    else onClose();
  }

  function closeOnBackdrop(event: MouseEvent) {
    if (event.target === dialog) close();
  }
</script>

<dialog class="synopsis-dialog" bind:this={dialog} onclose={onClose} onclick={closeOnBackdrop}>
  <div class="synopsis-panel" dir="rtl">
    <header class="synopsis-header">
      <div>
        <span class="eyebrow">CINÉMA ARCHIVE · STORY FILE</span>
        <h2>{record.title}</h2>
        <div class="synopsis-meta">
          <span>{record.kind === 'movie' ? 'فيلم' : 'مسلسل'}</span>
          <span>{record.year}</span>
          {#if record.imdb_rating}<span>★ {Number(record.imdb_rating).toFixed(1)} IMDb</span>{/if}
          {#if record.imdb_votes && record.imdb_votes !== '—'}<span>{record.imdb_votes} صوت</span>{/if}
        </div>
        <div class="synopsis-external-links">
          <a href={imdbUrl} target="_blank" rel="noopener noreferrer">صفحة IMDb ↗</a>
          {#if entry?.plot?.sourceUrl}
            <a href={entry.plot.sourceUrl} target="_blank" rel="noopener noreferrer">مصدر القصة ↗</a>
          {/if}
        </div>
      </div>
      <button class="modal-close" type="button" aria-label="إغلاق" onclick={close}>×</button>
    </header>

    <div class="story-content">
      <div class="story-title-row">
        <h3>القصة</h3>
        <span>دون حرق للأحداث</span>
      </div>
      {#if loading}
        <div class="story-loading"><span></span><span></span><span></span></div>
      {:else if story}
        <p class="story-text">{story}</p>
      {:else}
        <p class="story-empty">{error || 'لا توجد قصة عربية موثقة وخالية من الحرق لهذا العمل حتى الآن.'}</p>
      {/if}
    </div>

    {#if details.length}
      <section class="story-details">
        <button class="details-heading" type="button" aria-expanded={expanded} onclick={() => expanded = !expanded}>
          <span>تفاصيل ومعلومات العمل</span>
          <span>{expanded ? '−' : '+'}</span>
        </button>
        {#if expanded}
          <div class="details-grid">
            {#each details as field, index}
              <div class="detail-item" class:wide={index === 0}>
                <span>{field.label}</span>
                <b>{field.value}</b>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    {/if}

    {#if record.popNote}
      <section class="community-note">
        <h3>لماذا اختير للعمل قسم الشعبية؟</h3>
        <p>{record.popNote}</p>
        {#if record.popSourceUrl}
          <a class="source-link" href={record.popSourceUrl} target="_blank" rel="noopener noreferrer">مصدر نقاشات الجمهور ↗</a>
        {/if}
      </section>
    {/if}

    {#if related.length}
      <section class="related-section">
        <h3>أعمال قريبة من نفس النوع</h3>
        <div class="related-list">
          {#each related as item (item.uid)}
            <button class="related-item-button" type="button" onclick={() => onSelectRecord(item)}>
              <b>{item.title}</b>
              <span>{item.year} · {item.kind === 'movie' ? 'فيلم' : 'مسلسل'} · فتح التفاصيل</span>
            </button>
          {/each}
        </div>
      </section>
    {/if}
  </div>
</dialog>
