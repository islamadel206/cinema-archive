<script lang="ts">
  import type { CatalogRecord } from '../lib/types';
  import PosterCard from './PosterCard.svelte';
  import { scoreNarrativeSimilarity } from '../lib/narrative-similarity';

  interface Props {
    loading: boolean;
    records: CatalogRecord[];
    favorites: string[];
    watched: string[];
    workIdentityById: Record<string, string>;
    onFavorite: (record: CatalogRecord) => void;
    onWatched: (record: CatalogRecord) => void;
    onStory: (record: CatalogRecord) => void;
    onBack: () => void;
  }

  let {
    loading, records, favorites, watched, workIdentityById,
    onFavorite, onWatched, onStory, onBack
  }: Props = $props();

  let search = $state('');
  let selectedRecord = $state<CatalogRecord | null>(null);

  function identity(record: CatalogRecord): string {
    return workIdentityById[record.uid] || record.workIdentity ||
      record.kind + '|' + record.title.toLocaleLowerCase() + '|' + record.year;
  }

  function parseVotes(value: unknown): number {
    const raw = String(value ?? '').trim().replace(/,/g, '');
    const match = raw.match(/^([0-9]+(?:\.[0-9]+)?)\s*([KMB])?$/i);
    if (!match) return 0;
    const scale = ({ K: 1_000, M: 1_000_000, B: 1_000_000_000 } as Record<string, number>)[
      String(match[2] || '').toUpperCase()
    ] || 1;
    return Math.round(Number(match[1]) * scale);
  }

  const movies = $derived.by(() => {
    const unique = new Map<string, CatalogRecord>();
    for (const record of records) {
      if (record.kind !== 'movie') continue;
      const key = identity(record);
      if (!unique.has(key)) unique.set(key, record);
    }
    return [...unique.values()];
  });

  const searchResults = $derived.by(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term || loading) return [];
    return movies
      .filter(record => [
        record.title, record.year, record.original_title || '',
        ...(Array.isArray(record.titleAliases) ? record.titleAliases : [])
      ].join(' ').toLocaleLowerCase().includes(term))
      .sort((a, b) =>
        parseVotes(b.imdb_votes) - parseVotes(a.imdb_votes) ||
        (Number(b.imdb_rating) || 0) - (Number(a.imdb_rating) || 0)
      )
      .slice(0, 10);
  });

  function chooseReference(record: CatalogRecord): void {
    selectedRecord = record;
    search = '';
  }

  const favoriteIdentities = $derived(new Set(
    favorites.map(id => workIdentityById[id] || id)
  ));
  const watchedIdentities = $derived(new Set(
    watched.map(id => workIdentityById[id] || id)
  ));

  const recommendations = $derived.by(() => {
    const reference = selectedRecord;
    if (!reference) return [];
    const referenceId = /^tt\d{5,12}$/.test(reference.imdb_id || '')
      ? reference.imdb_id! : reference.poster?.id || '';
    return movies
      .filter(record => identity(record) !== identity(reference) &&
        record.year >= 1995 &&
        Number(record.imdb_rating) >= 6 &&
        parseVotes(record.imdb_votes) >= 50_000)
      .map(record => ({
        record,
        match: scoreNarrativeSimilarity(reference, record)
      }))
      .filter((item): item is { record: CatalogRecord; match: NonNullable<ReturnType<typeof scoreNarrativeSimilarity>> } =>
        item.match !== null
      )
      .sort((a, b) =>
        b.match.score - a.match.score ||
        (Number(b.record.imdb_rating) || 0) - (Number(a.record.imdb_rating) || 0) ||
        parseVotes(b.record.imdb_votes) - parseVotes(a.record.imdb_votes)
      )
      .slice(0, 36)
      .map(({ record, match }) => ({
        record: {
          ...record,
          recommendationReference: {
            title: reference.title,
            year: reference.year,
            imdbId: referenceId
          },
          recommendationSimilarityNote: match.note
        },
        identity: identity(record),
        note: match.note
      }));
  });

  const hasThemes = $derived(
    !!selectedRecord && Array.isArray(selectedRecord.storyThemes) &&
    selectedRecord.storyThemes.length >= 2
  );
</script>

<section class="archive-shell recommendations-shell other-movies-shell" dir="rtl" aria-labelledby="other-movies-heading">
  <div class="results-heading">
    <div>
      <span class="eyebrow">CINÉMA ARCHIVE · STORY MATCH</span>
      <h1 id="other-movies-heading">أفلام أخرى</h1>
      <p>اختَر فيلمًا من الأرشيف لاكتشاف أفلام تتقاطع معه في مواقف القصة وعناصر الحبكة. لا يكفي اشتراك في النوع أو وجود كلمة «جريمة» وحدها لظهور ترشيح.</p>
    </div>
    <div class="other-movies-actions">
      <button type="button" class="other-movies-back" onclick={onBack}>العودة للأرشيف</button>
    </div>
  </div>

  <section class="filter-panel other-movies-picker" aria-label="اختيار الفيلم المرجعي">
    <div class="filter-topline">
      <div class="filter-label"><span class="filter-mark">✦</span><b>الفيلم الأساسي</b></div>
      {#if selectedRecord}
        <button class="clear-filters" type="button" onclick={() => selectedRecord = null}>اختيار فيلم آخر ×</button>
      {/if}
    </div>

    {#if !selectedRecord}
      <label class="other-movies-search">
        <span aria-hidden="true">⌕</span>
        <input type="search" bind:value={search}
          placeholder="اكتب اسم الفيلم وسنبحث في أفلام الأرشيف…"
          aria-label="البحث عن الفيلم الأساسي" autocomplete="off" />
      </label>
      {#if search.trim() && !loading}
        {#if searchResults.length}
          <div class="other-movies-search-results" role="listbox" aria-label="نتائج البحث عن الفيلم الأساسي">
            {#each searchResults as result (result.uid)}
              <button type="button" role="option" aria-selected="false"
                class="other-movies-search-result" onclick={() => chooseReference(result)}>
                <span>
                  <b>{result.title}</b>
                  <small>{result.year} · {result.genres || 'التصنيف غير متاح'}</small>
                </span>
                <span class="other-movies-search-rating">
                  {result.imdb_rating != null ? '★ ' + Number(result.imdb_rating).toFixed(1) : '—'}
                </span>
              </button>
            {/each}
          </div>
        {:else}
          <p class="other-movies-hint">لم أجد هذا العنوان في أفلام الأرشيف. جرّب الاسم الإنجليزي أو جزءًا منه.</p>
        {/if}
      {:else}
        <p class="other-movies-hint">ابدأ بكتابة اسم فيلم شاهدته أو تريد العثور على أعمال قريبة من قصته.</p>
      {/if}
    {:else}
      <div class="other-movies-reference">
        <div>
          <b>{selectedRecord.title}</b>
          <span>{selectedRecord.year} · ★ {selectedRecord.imdb_rating != null ? Number(selectedRecord.imdb_rating).toFixed(1) : '—'} · {selectedRecord.genres || 'التصنيف غير متاح'}</span>
        </div>
        <button type="button" onclick={() => { selectedRecord = null; search = ''; }}>تغيير الفيلم</button>
      </div>
      {#if !hasThemes}
        <p class="other-movies-hint warning">قصة هذا الفيلم غير مكتملة أو غير معتمدة بعد؛ لن نخترع تشابهات له. لن تظهر ترشيحات مبنية على النوع وحده.</p>
      {/if}
    {/if}
  </section>

  {#if loading}
    <div class="other-movies-status" role="status">جارٍ تجهيز بيانات الأرشيف…</div>
  {:else if selectedRecord && hasThemes}
    <div class="results-heading other-movies-results-heading">
      <div>
        <span class="eyebrow">NARRATIVE CONNECTIONS</span>
        <h2>أفلام مرتبطة بـ {selectedRecord.title}</h2>
        <p>يشترط تطابق عنصرين سرديين على الأقل، منها رابط واضح في الفكرة أو الموقف. التقييم والتصنيف عوامل ترتيب فقط.</p>
      </div>
      <div class="result-count"><b>{recommendations.length}</b><span>فيلم</span></div>
    </div>

    {#if recommendations.length}
      <div class="other-movies-grid">
        {#each recommendations as item, index (item.record.uid)}
          <div class="other-movie-card">
            <PosterCard
              record={item.record}
              index={index}
              position={index + 1}
              favorite={favoriteIdentities.has(item.identity)}
              watched={watchedIdentities.has(item.identity)}
              sectionActive={true}
              onFavorite={() => onFavorite(item.record)}
              onWatched={() => onWatched(item.record)}
              onStory={() => onStory(item.record)}
            />
            <p class="other-movie-note">{item.note}</p>
          </div>
        {/each}
      </div>
    {:else}
      <div class="other-movies-empty">
        <b>لم نجد ترشيحات قوية لهذا الفيلم داخل الأرشيف.</b>
        <p>لن نعرض أفلامًا لمجرد أنها من نفس النوع. جرّب فيلمًا آخر أو ارجع بعد اكتمال قصص الأعمال الناقصة.</p>
      </div>
    {/if}
  {:else if selectedRecord && !hasThemes}
    <div class="other-movies-empty">
      <b>لا يمكن بناء ترشيحات موثوقة لهذا الفيلم حاليًا.</b>
      <p>يجب أن تكون قصة الفيلم موثقة وخالية من الحرق أولًا. لن أملأ القسم بأعمال بعيدة لمجرد زيادة العدد.</p>
    </div>
  {:else if !search.trim()}
    <div class="other-movies-empty">
      <b>القسم جاهز لاكتشاف أفلام من نفس الفكرة.</b>
      <p>اختَر فيلمًا أساسيًا من الأرشيف، وستظهر قائمة مستقلة لا تعتمد على النوع وحده.</p>
    </div>
  {/if}
</section>

<style>
  .other-movies-shell { padding-bottom: 56px; }
  .other-movies-actions { display:flex; align-items:center; justify-content:flex-end; }
  .other-movies-back, .other-movies-reference button {
    border:1px solid var(--line,rgba(255,255,255,.14)); border-radius:10px;
    background:rgba(255,255,255,.045); color:inherit; padding:10px 14px;
    font:inherit; cursor:pointer;
  }
  .other-movies-picker { margin-block:18px 24px; }
  .other-movies-search {
    display:flex; align-items:center; gap:10px; max-width:720px; min-height:48px;
    border:1px solid var(--line,rgba(255,255,255,.14)); border-radius:12px;
    background:rgba(0,0,0,.18); padding:0 14px;
  }
  .other-movies-search span { color:var(--muted,#aaa); font-size:22px; }
  .other-movies-search input {
    width:100%; min-width:0; border:0; outline:0; background:transparent;
    color:inherit; font:inherit; padding:12px 0;
  }
  .other-movies-search-results {
    display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));
    gap:8px; margin-top:14px;
  }
  .other-movies-search-result {
    display:flex; align-items:center; justify-content:space-between; gap:12px;
    min-width:0; text-align:right; color:inherit; font:inherit; cursor:pointer;
    border:1px solid var(--line,rgba(255,255,255,.12)); border-radius:10px;
    background:rgba(255,255,255,.035); padding:12px;
  }
  .other-movies-search-result:hover { background:rgba(255,255,255,.08); border-color:rgba(211,170,91,.45); }
  .other-movies-search-result span:first-child { display:grid; gap:4px; min-width:0; }
  .other-movies-search-result b { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .other-movies-search-result small, .other-movies-search-rating, .other-movies-hint {
    color:var(--muted,#aaa); font-size:12px;
  }
  .other-movies-search-rating { white-space:nowrap; }
  .other-movies-reference {
    display:flex; align-items:center; justify-content:space-between; gap:16px;
    flex-wrap:wrap; padding:10px 0 2px;
  }
  .other-movies-reference > div { display:grid; gap:5px; min-width:0; }
  .other-movies-reference b { font-size:18px; }
  .other-movies-reference span { color:var(--muted,#aaa); font-size:13px; }
  .other-movies-hint { margin:12px 0 2px; line-height:1.7; }
  .other-movies-hint.warning { color:#d9ad66; }
  .other-movies-results-heading { margin-top:22px; }
  .other-movies-grid {
    display:grid; grid-template-columns:repeat(auto-fill,minmax(170px,1fr));
    gap:20px 14px; align-items:start;
  }
  .other-movie-card { min-width:0; }
  .other-movie-note {
    margin:9px 3px 0; color:var(--muted,#aaa); font-size:12px; line-height:1.7;
  }
  .other-movies-empty, .other-movies-status {
    border:1px solid var(--line,rgba(255,255,255,.12)); border-radius:14px;
    background:rgba(255,255,255,.025); padding:24px; text-align:center; margin-block:18px;
  }
  .other-movies-empty b { display:block; margin-bottom:8px; }
  .other-movies-empty p { color:var(--muted,#aaa); margin:0; line-height:1.8; }
  @media (max-width:560px) {
    .other-movies-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px 10px; }
  }
</style>
