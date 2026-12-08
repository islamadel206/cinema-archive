import { readFile, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const source = resolve('dist/vite-entry.html');
const destination = resolve('dist/index.html');
const catalogPath = resolve('dist/data/catalog.json');
const buildInfoPath = resolve('dist/data/build-info.json');
const workerConfigPath = resolve('assets/data/worker-config.json');
const INITIAL_HTML_CARD_LIMIT = 56;
let workerBase = '';
const BOOT_GENRES = ["أكشن","مغامرة","دراما","كوميديا","كوميديا سوداء","جريمة","إثارة","رعب","رعب نفسي","غموض","خيال علمي","فانتازيا","رسوم متحركة","أنمي","مسلسلات قصيرة","وثائقي","تاريخي","سيرة ذاتية","رومانسية","موسيقى","حرب","عائلي","رياضة","غربي","أخبار","حواري","طبي","طبيعة","علمي","قانوني","واقعي","خيال","تجسس","سخرية","سياسي","إثارة نفسية","إثارة سياسية","مراهقون","بقاء","نفسي"];
const GAME_NIGHT_GENRES = ["أكشن","كوميديا","جريمة","غموض"];
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function safePoster(value) {
  if (typeof value !== 'string' || value.length > 4096) return '';
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const trusted = new Set([
      'images.metahub.space', 'image.tmdb.org', 'm.media-amazon.com',
      'images-na.ssl-images-amazon.com', 'static.tvmaze.com',
      'upload.wikimedia.org', 'images.contentstack.io',
      'd32qys9a6wm9no.cloudfront.net'
    ]);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return '';
    if (!(trusted.has(host) || host.endsWith('.mzstatic.com') || host.endsWith('.contentstack.io'))) return '';
    return url.href;
  } catch {
    return '';
  }
}

function deliveryUrl(source, size = 'card', format = 'webp') {
  const url = new URL('/image', workerBase);
  url.searchParams.set('url', source);
  url.searchParams.set('size', size);
  url.searchParams.set('format', format);
  return url.href;
}

function voteValue(value) {
  const source = String(value ?? '').toLowerCase().trim();
  if (!source || source === '—' || source === '-') return 0;
  const multiplier = /مليون|million|m$/.test(source) ? 1e6 : /ألف|الف|k$/.test(source) ? 1e3 : 1;
  let raw = (source.match(/[0-9][0-9.,\\s]*/) || [''])[0].replace(/\\s/g, '');
  if (raw.includes(',') && raw.includes('.')) raw = raw.replace(/,/g, '');
  else if (raw.includes(',')) {
    const tail = raw.split(',').pop() || '';
    raw = tail.length === 3 ? raw.replace(/,/g, '') : raw.replace(',', '.');
  }
  const number = Number(raw);
  return Number.isFinite(number) && number > 0 ? number * multiplier : 0;
}

function compareForDefault(a, b, mode) {
  const av = mode.startsWith('popularity-')
    ? (Number(a.popCommunityScore) || 0)
    : (voteValue(a.imdb_votes) || null);
  const bv = mode.startsWith('popularity-')
    ? (Number(b.popCommunityScore) || 0)
    : (voteValue(b.imdb_votes) || null);
  if (av == null && bv != null) return 1;
  if (bv == null && av != null) return -1;
  if (av != null && bv != null && av !== bv) return bv - av;
  return (Number(a.rank) || 0) - (Number(b.rank) || 0) ||
    String(a.title || '').localeCompare(String(b.title || ''), 'en', { sensitivity: 'base' });
}

function renderPoster(record, index) {
  const poster = record.poster || {};
  const source = safePoster(poster.u) || safePoster(record.poster_url);
  const retina = safePoster(poster.f) || source;
  const initials = (String(record.title || 'C').match(/[A-Za-z0-9\u0600-\u06ff]/)?.[0] || 'C').toUpperCase();
  const responsiveSrcset = retina && retina !== source
    ? " srcset=\"" + escapeHtml(source) + " 342w, " + escapeHtml(retina) + " 684w\""
    : "";
  const optimizedSrcset = source
    ? (retina !== source
      ? escapeHtml(deliveryUrl(source, 'card', 'webp')) + " 342w, " + escapeHtml(deliveryUrl(retina, 'retina', 'webp')) + " 684w"
      : escapeHtml(deliveryUrl(source, 'card', 'webp')) + " 342w")
    : "";
  const image = source
    ? "<picture><source type=\"image/webp\" srcset=\"" + optimizedSrcset + "\" sizes=\"(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw\" />" +
      "<img src=\"" + escapeHtml(source) + "\"" + responsiveSrcset +
      " sizes=\"(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw\" alt=\"\" width=\"342\" height=\"513\"" +
      " loading=\"" + (index < 14 ? "eager" : "lazy") + "\" fetchpriority=\"" +
      (index < 8 ? "high" : index < 14 ? "auto" : "low") +
      "\" decoding=\"async\" referrerpolicy=\"strict-origin-when-cross-origin\" /></picture>"
    : "<div class=\"poster-placeholder\" aria-hidden=\"true\"><b>" + escapeHtml(initials) +
      "</b><span>" + escapeHtml(record.title) + "</span></div>";
  const rating = Number(record.imdb_rating) > 0
    ? "<span class=\"poster-rating\">★ " + Number(record.imdb_rating).toFixed(1) + "</span>" : "";
  const genres = escapeHtml(String(record.genres || "").replaceAll("،", " · "));
  return "<article class=\"poster-card boot-poster-card\" data-boot-uid=\"" + escapeHtml(record.uid) + "\">" +
    "<a class=\"poster-link\" href=\"#\" tabindex=\"-1\" aria-hidden=\"true\"><div class=\"poster-frame\">" +
      image + rating + "<span class=\"poster-rank\">" + (index + 1) + "</span>" +
    "</div></a><div class=\"poster-caption\"><h2 dir=\"auto\">" + escapeHtml(record.title) + "</h2>" +
      "<div class=\"poster-meta\"><span>" + (record.kind === "movie" ? "فيلم" : "مسلسل") + " · " + escapeHtml(record.year) + "</span>" +
        "<span class=\"poster-votes\">" + escapeHtml(record.imdb_votes || "—") + " صوت</span></div>" +
      "<p class=\"poster-genres\">" + (genres || "—") + "</p></div>" +
    "<div class=\"poster-actions\"><button class=\"story-action\" type=\"button\" disabled>القصة</button>" +
      "<button class=\"icon-action favorite-action\" type=\"button\" disabled aria-label=\"المفضلة\">♡</button>" +
      "<button class=\"icon-action watched-action\" type=\"button\" data-boot-watched-action disabled aria-label=\"تمييز كمشاهَد\" aria-pressed=\"false\">○</button></div></article>";
}

function renderBootView(series, seriesRecords, gameNightRecords) {
  const yearPills = Object.entries(series.yearCounts)
    .map(([year, count]) => ({ year: Number(year), count }))
    .sort((a, b) => b.year - a.year)
    .map(item => "<button class=\"year-pill\" type=\"button\" data-boot-year=\"" + item.year + "\" aria-pressed=\"false\"><b>" + item.year + "</b><small>" + item.count + "</small></button>")
    .join("");
  const genres = BOOT_GENRES.map((genre, index) =>
    "<button class=\"genre-chip\" type=\"button\" data-boot-genre=\"" + escapeHtml(genre) + "\"" +
    (index >= 14 ? " hidden" : "") + ">" + escapeHtml(genre) + "</button>"
  ).join("");
  const posters = seriesRecords.slice(0, INITIAL_HTML_CARD_LIMIT).map(renderPoster).join("");
  const gameNightYearCounts = new Map();
  const gameNightGenreCounts = new Map(GAME_NIGHT_GENRES.map(genre => [genre, 0]));
  const gameNightPosters = gameNightRecords.map((record, index) => {
    const tags = (Array.isArray(record.genreTags) && record.genreTags.length
      ? record.genreTags : String(record.genres || "").split(/[،,;|]/))
      .map(value => String(value).trim()).filter(Boolean);
    gameNightYearCounts.set(Number(record.year), (gameNightYearCounts.get(Number(record.year)) || 0) + 1);
    for (const genre of GAME_NIGHT_GENRES) {
      if (tags.some(tag => tag === genre || tag.startsWith(genre + " "))) {
        gameNightGenreCounts.set(genre, (gameNightGenreCounts.get(genre) || 0) + 1);
      }
    }
    const premiere = String(record.premiere_date || "").trim();
    const dayFirst = premiere.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    let premiereValue = Number(record.year) * 10_000;
    if (dayFirst) {
      const timestamp = Date.UTC(Number(dayFirst[3]), Number(dayFirst[2]) - 1, Number(dayFirst[1]));
      if (Number.isFinite(timestamp)) premiereValue = timestamp;
    } else {
      const timestamp = Date.parse(premiere);
      if (Number.isFinite(timestamp)) premiereValue = timestamp;
    }
    const rating = record.imdb_rating == null || !Number.isFinite(Number(record.imdb_rating))
      ? "" : String(Number(record.imdb_rating));
    const searchText = [
      record.title, record.year, record.genres, record.imdb_id || "",
      ...(record.titleAliases || [])
    ].join(" ").toLocaleLowerCase();
    const attributes = [
      'data-boot-game-night-card',
      'data-boot-gn-year="' + escapeHtml(record.year) + '"',
      'data-boot-gn-genres="' + escapeHtml(tags.join("|")) + '"',
      'data-boot-gn-rating="' + escapeHtml(rating) + '"',
      'data-boot-gn-votes="' + voteValue(record.imdb_votes) + '"',
      'data-boot-gn-premiere="' + premiereValue + '"',
      'data-boot-gn-priority="' + index + '"',
      'data-boot-gn-netflix="' + (record.netflixAvailable ? "1" : "0") + '"',
      'data-boot-gn-search="' + escapeHtml(searchText) + '"'
    ].join(" ");
    return renderPoster(record, index)
      .replace('data-boot-uid="' + escapeHtml(record.uid) + '"',
        'data-boot-uid="' + escapeHtml(record.uid) + '" ' + attributes)
      .replaceAll('loading="eager"', 'loading="lazy"')
      .replaceAll('fetchpriority="high"', 'fetchpriority="low"');
  }).join("");
  const gameNightYearPills = [...gameNightYearCounts.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, count]) =>
      '<button class="year-pill" type="button" data-boot-gn-year="' + year + '" aria-pressed="false"><b>' +
      year + '</b><small>' + count + '</small></button>'
    ).join("");
  const gameNightGenreButtons = GAME_NIGHT_GENRES.map(genre =>
    '<button class="genre-chip" type="button" data-boot-gn-genre="' + escapeHtml(genre) +
    '" aria-pressed="false">' + escapeHtml(genre) +
    ' <small class="recommendations-genre-count">' + (gameNightGenreCounts.get(genre) || 0) + '</small></button>'
  ).join("");
  const gameNightView =
    '<main class="archive-shell boot-recommendations-shell" data-boot-recommendations hidden aria-hidden="true">' +
      '<div class="year-row recommendations-year-row boot-recommendations-year-row">' +
        '<div class="year-label"><span>◷</span><b>سنة الإصدار · 1995+</b></div>' +
        '<div class="year-rail" role="group" aria-label="تصفية ترشيحات الأفلام حسب سنة الإصدار">' +
          '<button class="year-pill all-years active" type="button" data-boot-gn-year="all" aria-pressed="true"><b>الكل</b><small>' + gameNightRecords.length + '</small></button>' +
          gameNightYearPills +
        '</div><button class="year-direction" type="button" data-boot-gn-year-direction aria-label="عكس ترتيب السنوات">الأحدث ↓</button>' +
      '</div>' +      '<div class="results-heading" id="boot-recommendations-heading"><div>' +
        '<span class="eyebrow">CINÉMA ARCHIVE · GAME NIGHT</span>' +
        '<h1>Game Night</h1>' +
        '<p>ترشيحات مرتبطة بفكرة وحبكة وأجواء فيلم Game Night: لعبة أو سهرة تتحول إلى لغز أو جريمة، أو زوجان وأصدقاء يتورطون في تحقيق كوميدي وفوضى متصاعدة — لا مجرد تشابه في النوع.</p>' +
      '</div><div class="result-count"><b data-boot-recommendation-count>' + gameNightRecords.length + '</b><span>فيلم</span></div></div>' +
      '<div class="year-row recommendations-year-row boot-recommendations-year-row">' +
        '<div class="year-label"><span>◷</span><b>سنة الإصدار · 1995+</b></div>' +
        '<div class="year-rail" role="group" aria-label="تصفية ترشيحات الأفلام حسب سنة الإصدار">' +
          '<button class="year-pill all-years active" type="button" data-boot-gn-year="all" aria-pressed="true"><b>الكل</b><small>' + gameNightRecords.length + '</small></button>' +
          gameNightYearPills +
        '</div><button class="year-direction" type="button" data-boot-gn-year-direction aria-label="عكس ترتيب السنوات">الأحدث ↓</button>' +
      '</div>' +
      '<section class="filter-panel recommendations-filter-panel boot-recommendations-filter-panel" aria-label="تصنيف وترتيب وتقييم الترشيحات">' +
        '<div class="filter-topline"><div class="filter-label"><span class="filter-mark">✦</span><b>أفلام مختارة لتشابه فكرة وأجواء Game Night</b></div>' +
          '<button class="clear-filters" type="button" data-boot-gn-clear hidden>مسح الفلاتر ×</button></div>' +
        '<div class="genre-controls"><span class="filter-caption">الأنواع المرتبطة</span><div class="genre-chips">' +
          gameNightGenreButtons +
        '</div></div>' +
        '<div class="filter-bottomline recommendations-filter-bottomline">' +
          '<div class="filter-group sort-group"><span class="filter-caption">الترتيب</span><div class="segmented">' +
            '<button class="active" type="button" data-boot-gn-sort="priority" aria-pressed="true">الأقرب</button>' +
            '<button type="button" data-boot-gn-sort="votes" aria-pressed="false">الأصوات</button>' +
            '<button type="button" data-boot-gn-sort="rating" aria-pressed="false">التقييم</button>' +
            '<button type="button" data-boot-gn-sort="date" aria-pressed="false">الأحدث</button>' +
          '</div></div>' +
          '<div class="filter-group"><span class="filter-caption">IMDb · الحد الأدنى</span><div class="rating-filters">' +
            '<button class="active" type="button" data-boot-gn-rating="0" aria-pressed="true">الكل</button>' +
            '<button type="button" data-boot-gn-rating="6" aria-pressed="false">6+</button>' +
            '<button type="button" data-boot-gn-rating="7" aria-pressed="false">7+</button>' +
            '<button type="button" data-boot-gn-rating="8" aria-pressed="false">8+</button>' +
            '<button type="button" data-boot-gn-rating="9" aria-pressed="false">9+</button>' +
          '</div></div>' +
          '<div class="filter-group view-group"><span class="filter-caption">العرض</span><div class="segmented">' +
            '<button type="button" data-boot-gn-view="shelves" aria-pressed="false">رفوف</button>' +
            '<button class="active" type="button" data-boot-gn-view="grid" aria-pressed="true">شبكة</button>' +
          '</div></div>' +
          '<div class="watch-filters recommendations-extra-filters">' +
            '<button type="button" data-boot-gn-netflix aria-pressed="false">Netflix فقط</button>' +
          '</div>' +
          '<div class="filter-group recommendations-watch-group"><span class="filter-caption">حالة المشاهدة</span><div class="segmented">' +
            '<button class="active" type="button" data-boot-gn-watch="watchlist" aria-pressed="true">لم أشاهدها</button>' +
            '<button type="button" data-boot-gn-watch="watched" aria-pressed="false">شاهدتها</button>' +
            '<button type="button" data-boot-gn-watch="favorites" aria-pressed="false">المفضلة</button>' +
          '</div></div>' +
          '<label class="recommendations-search"><span aria-hidden="true">⌕</span>' +
            '<input type="search" data-boot-gn-query placeholder="ابحث في أفلام الترشيحات…" aria-label="البحث في أفلام الترشيحات" autocomplete="off" />' +
          '</label>' +
        '</div>' +
      '</section>' +
      '<div class="results-heading recommendations-results-heading"><div>' +
        '<span class="eyebrow">YOUR NEXT MOVIE</span><h2>أفلام مرتبطة بـ Game Night</h2>' +
        '<p data-boot-gn-sort-description>مرتبة حسب الأقرب لأجواء Game Night</p>' +
      '</div><div class="result-count"><b data-boot-gn-visible-count>' + gameNightRecords.length + '</b><span>فيلم</span></div></div>' +
      '<div class="results-grid boot-recommendations-grid" data-boot-gn-grid>' + gameNightPosters + '</div>' +
      '<div class="empty-state" data-boot-gn-empty hidden><b>لا توجد أفلام مطابقة لهذه الفلاتر</b><p>غيّر السنة أو التصنيفات أو حد التقييم أو حالة المشاهدة.</p></div>' +
    '</main>';
  return "<div class=\"boot-first-paint\" aria-busy=\"true\">" +
    "<header class=\"site-header\">" +
      "<a class=\"brand\" tabindex=\"-1\">" +
        "<span class=\"brand-mark\"><svg viewBox=\"0 0 48 48\"><rect x=\"2.5\" y=\"2.5\" width=\"43\" height=\"43\" rx=\"11\"/><rect class=\"inner\" x=\"9\" y=\"8.5\" width=\"30\" height=\"31\" rx=\"3.5\"/><path class=\"holes\" d=\"M12 12h4v4h-4zm0 10h4v4h-4zm0 10h4v4h-4zm20-20h4v4h-4zm0 10h4v4h-4zm0 10h4v4h-4z\"/><path class=\"play\" d=\"M20 16.5 32 24 20 31.5z\"/></svg></span>" +
        "<span class=\"brand-copy\"><b>CINÉMA</b><small>THE CINEMA ARCHIVE</small></span>" +
      "</a>" +
      "<label class=\"global-search\"><svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"><circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m20 20-4-4\"/></svg>" +
        "<input type=\"search\" data-boot-query placeholder=\"ابحث عن فيلم أو مسلسل أو شخص…\" aria-label=\"بحث شامل عن الأعمال والممثلين والمخرجين\" autocomplete=\"off\" spellcheck=\"false\" />" +
      "</label>" +
      "<button class=\"my-list-button\" type=\"button\" disabled title=\"ستتاح قائمتك فور تشغيل التفاعل\"><span>♡</span><b>قائمتي</b><small>0</small></button>" +
    "</header>" +
    "<nav class=\"sticky-dock\"><div class=\"mode-row\"><div class=\"mode-tabs\">" +
      "<button class=\"active\" type=\"button\" data-boot-mode=\"series\" aria-pressed=\"true\">المسلسلات</button>" +
      "<button type=\"button\" data-boot-mode=\"movie\" aria-pressed=\"false\">الأفلام</button>" +
      "<button class=\"netflix-tab\" type=\"button\" data-boot-mode=\"netflix-series\" aria-pressed=\"false\" title=\"إنتاجات Netflix والعناوين التي توزعها أو ترخّصها في هذا الأرشيف\"><b aria-hidden=\"true\">N</b> Netflix · مسلسلات</button>" +
      "<button class=\"netflix-tab\" type=\"button\" data-boot-mode=\"netflix-movie\" aria-pressed=\"false\" title=\"إنتاجات Netflix والعناوين التي توزعها أو ترخّصها في هذا الأرشيف\"><b aria-hidden=\"true\">N</b> Netflix · أفلام</button>" +
      "<button type=\"button\" data-boot-mode=\"popularity-movie\" aria-pressed=\"false\">الشعبية العالمية</button>" +
      "<button class=\"recommendations-mode-button\" type=\"button\" data-boot-mode=\"game-night\" aria-pressed=\"false\">Game Night</button>" +
      "<button type=\"button\" data-boot-mode=\"other-movies\" aria-pressed=\"false\">أفلام أخرى</button>" +
    "</div><div class=\"sub-tabs\" data-boot-popularity-tabs hidden>" +
      "<button type=\"button\" data-boot-mode=\"popularity-movie\">أفلام</button><button type=\"button\" data-boot-mode=\"popularity-series\">مسلسلات</button>" +
    "</div></div>" +
    "<div class=\"year-row\"><div class=\"year-label\"><span>◷</span><b>سنة الإصدار</b></div>" +
      "<div class=\"year-rail\"><button class=\"year-pill all-years active\" type=\"button\" data-boot-year=\"all\" aria-pressed=\"true\"><b>الكل</b><small>" + series.total + "</small></button>" + yearPills + "</div>" +
      "<button class=\"year-direction\" type=\"button\" data-boot-direction aria-label=\"عكس ترتيب السنوات\">الأحدث ↓</button>" +
    "</div></nav>" +
    "<main class=\"archive-shell\" data-boot-archive><section class=\"filter-panel\" aria-label=\"فلاتر وتصنيف الأعمال\">" +
      "<div class=\"filter-topline\"><div class=\"filter-label\"><span class=\"filter-mark\">✦</span><b>تصفية واكتشاف</b></div><button class=\"clear-filters\" type=\"button\" data-boot-clear hidden>مسح الفلاتر ×</button></div>" +
      "<div class=\"genre-controls\"><span class=\"filter-caption\">التصنيفات</span><div class=\"genre-chips\">" + genres +
        "<button class=\"more-genres\" type=\"button\" data-boot-genre-more aria-expanded=\"false\">المزيد +</button>" +
      "</div></div>" +
      "<div class=\"filter-bottomline\">" +
        "<div class=\"filter-group sort-group\"><span class=\"filter-caption\">الترتيب</span><div class=\"segmented\">" +
          "<button class=\"active\" type=\"button\" data-boot-sort=\"votes\" aria-pressed=\"true\">الأصوات</button>" +
          "<button type=\"button\" data-boot-sort=\"rating\" aria-pressed=\"false\">التقييم</button>" +
          "<button type=\"button\" data-boot-sort=\"date\" aria-pressed=\"false\">الأحدث</button>" +
        "</div></div>" +
        "<div class=\"filter-group\"><span class=\"filter-caption\">IMDb · الحد الأدنى</span><div class=\"rating-filters\">" +
          "<button class=\"active\" type=\"button\" data-boot-rating=\"0\" aria-pressed=\"true\">الكل</button>" +
          "<button type=\"button\" data-boot-rating=\"6\" aria-pressed=\"false\">6+</button>" +
          "<button type=\"button\" data-boot-rating=\"7\" aria-pressed=\"false\">7+</button>" +
          "<button type=\"button\" data-boot-rating=\"8\" aria-pressed=\"false\">8+</button>" +
          "<button type=\"button\" data-boot-rating=\"9\" aria-pressed=\"false\">9+</button>" +
        "</div></div>" +
        "<div class=\"filter-group view-group\"><span class=\"filter-caption\">العرض</span><div class=\"segmented\">" +
          "<button type=\"button\" data-boot-view=\"shelves\" aria-pressed=\"false\">رفوف</button>" +
          "<button class=\"active\" type=\"button\" data-boot-view=\"grid\" aria-pressed=\"true\">شبكة</button>" +
        "</div></div>" +
        "<div class=\"watch-filters\">" +
          "<button type=\"button\" data-boot-netflix title=\"إنتاجات Netflix وحصريات\">إنتاجات Netflix وحصريات</button>" +
          "<button type=\"button\" data-boot-watch=\"hide\">إخفاء المشاهَد</button>" +
          "<button type=\"button\" data-boot-watch=\"only\">المشاهَد فقط</button>" +
          "<button class=\"clear-watched-button\" type=\"button\" data-boot-clear-watched disabled aria-label=\"حذف علامات المشاهدة للقسم الحالي\">إلغاء المشاهدات · 0</button>" +
        "</div>" +
        "<button class=\"archive-add-work-button\" type=\"button\" disabled title=\"ستتاح الإضافة فور تشغيل التفاعل\"><span aria-hidden=\"true\">＋</span> إضافة عمل</button>" +
        "<button class=\"archive-export-button sort-export-button\" type=\"button\" disabled title=\"ستتاح عملية التصدير فور تشغيل التفاعل\">↓ ZIP</button>" +
      "</div>" +
      "<div class=\"popularity-categories\" data-boot-popularity-categories hidden>" +
        "<button class=\"active\" type=\"button\" data-boot-popularity-category=\"all\">الكل</button>" +
        "<button type=\"button\" data-boot-popularity-category=\"talked\">نقاشات جماهيرية</button>" +
        "<button type=\"button\" data-boot-popularity-category=\"rec\">ترشيحات متكررة</button>" +
        "<button type=\"button\" data-boot-popularity-category=\"cult\">جمهور وفيّ</button>" +
      "</div>" +
    "</section><section class=\"results-section\"><div class=\"results-heading\"><div>" +
      "<span class=\"eyebrow\">CURATED COLLECTION · 2013—2026</span>" +
      "<h1 data-boot-result-title>أرشيف المسلسلات</h1><p>" + series.total + " مسلسل · كل السنوات</p>" +
    "</div><div class=\"result-count\"><b>" + series.total + "</b><span>عمل</span></div></div>" +
    "<div class=\"results-grid\">" + posters + "</div></section></main>" + gameNightView + "</div>";
}

async function finalize() {
  const htmlSource = await readFile(source, 'utf8');
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  const buildInfo = JSON.parse(await readFile(buildInfoPath, 'utf8'));
  const workerConfig = JSON.parse(await readFile(workerConfigPath, 'utf8'));
  const workerUrl = new URL(String(workerConfig.baseUrl || ''));
  if (workerUrl.protocol !== 'https:' || workerUrl.pathname !== '/' ||
      workerUrl.search || workerUrl.hash || workerUrl.username || workerUrl.password) {
    throw new Error('Image Worker baseUrl must be an HTTPS origin without path or credentials.');
  }
  workerBase = workerUrl.origin;
  const serviceWorkerPath = resolve('dist/sw.js');
  let serviceWorker = await readFile(serviceWorkerPath, 'utf8');
  if (!serviceWorker.includes("'__CINEMA_WORKER_ORIGIN__'")) {
    throw new Error('The Service Worker is missing its Worker-origin configuration marker.');
  }
  serviceWorker = serviceWorker.replaceAll("'__CINEMA_WORKER_ORIGIN__'", JSON.stringify(workerBase));
  await writeFile(serviceWorkerPath, serviceWorker);
  if (!Array.isArray(catalog.records) || catalog.records.length < 1200 ||
      !/^[a-f0-9]{20}$/.test(buildInfo.dataVersion || '')) {
    throw new Error('Cannot create the first-paint snapshot from an invalid archive catalog.');
  }

  const modes = [
    'series', 'movie', 'netflix-series', 'netflix-movie',
    'popularity-series', 'popularity-movie', 'other-movies'
  ];
  const snapshots = {};
  for (const mode of modes) {
    const all = catalog.records.filter(record => record.catalogSection === mode);
    const yearCounts = {};
    for (const record of all) yearCounts[String(record.year)] = (yearCounts[String(record.year)] || 0) + 1;
    const sorted = [...all].sort((a, b) => compareForDefault(a, b, mode));
    snapshots[mode] = {
      total: sorted.length,
      totalBeforeYear: sorted.length,
      yearCounts,
      ids: sorted.map(record => record.uid)
    };
  }

  const recordByUid = new Map(catalog.records.map(record => [record.uid, record]));
  const defaultSnapshot = snapshots.series;
  const defaultRecords = defaultSnapshot?.ids.map(uid => recordByUid.get(uid)).filter(Boolean) || [];
  const recommendationsSource = await readFile(resolve('src/lib/recommendations.generated.ts'), 'utf8');
  const recommendationsMatch = recommendationsSource.match(
    /export const curatedRecommendations:\s*CuratedRecommendation\[\]\s*=\s*(\[[\s\S]*?\n\]);/
  );
  if (!recommendationsMatch) throw new Error('The reviewed Game Night shortlist could not be read for first paint.');
  const curatedRecommendations = JSON.parse(recommendationsMatch[1]);
  if (!Array.isArray(curatedRecommendations) || curatedRecommendations.length < 40) {
    throw new Error('The curated Game Night shortlist is incomplete.');
  }
  const gameNightRecords = curatedRecommendations
    .filter(selection => selection?.category === 'game-night' && Number.isInteger(Number(selection.priority)))
    .sort((a, b) => Number(a.priority) - Number(b.priority))
    .map(selection => recordByUid.get(selection.uid))
    .filter(record => record && record.kind === 'movie' && Number(record.year) >= 1995);
  if (gameNightRecords.length < 40) {
    throw new Error('Too few reviewed Game Night recommendations are available in the archive catalog.');
  }
  if (!defaultSnapshot || defaultRecords.length !== defaultSnapshot.total ||
      defaultSnapshot.total < 100 || modes.some(mode =>
        !snapshots[mode] || snapshots[mode].ids.length !== snapshots[mode].total)) {
    throw new Error('The complete section startup snapshot is missing one or more archive collections.');
  }

  const bootPayload = {
    schemaVersion: 2,
    catalogVersion: buildInfo.catalogVersion || buildInfo.dataVersion,
    dataVersion: buildInfo.catalogVersion || buildInfo.dataVersion,
    total: catalog.records.length,
    // Embed the authoritative full catalog once; each section carries only its
    // sorted IDs and year counts, so all sections are immediately ready.
    records: catalog.records,
    modes: snapshots
  };
  const bootJson = JSON.stringify(bootPayload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')

  const preloadedPosters = new Set();
  const preloadRecords = defaultRecords.slice(0, 8);
  const preloadLinks = preloadRecords.flatMap(record => {
    const small = safePoster(record.poster?.u) || safePoster(record.poster_url);
    if (!small || preloadedPosters.has(small)) return [];
    preloadedPosters.add(small);
    const large = safePoster(record.poster?.f) || small;
    const optimizedSmall = deliveryUrl(small, 'card', 'webp');
    const optimizedLarge = deliveryUrl(large, 'retina', 'webp');
    const srcset = large !== small
      ? ' imagesrcset="' + escapeHtml(optimizedSmall) + ' 342w, ' +
        escapeHtml(optimizedLarge) + ' 684w" imagesizes="(max-width: 600px) 44vw, (max-width: 980px) 22vw, 16vw"'
      : '';
    return ['<link rel="preload" as="image" type="image/webp" href="' +
      escapeHtml(optimizedSmall) + '"' + srcset + ' fetchpriority="high" />'];
  });
  const preloadCount = preloadLinks.length;
  const preloadMarkup = preloadLinks.join(' ');

  let html = htmlSource;
  const replacements = [
    ['<!-- CINEMA_PRELOADS -->', preloadMarkup],
    ['<!-- CINEMA_WORKER_PRECONNECT -->', `<link rel="preconnect" href="${escapeHtml(workerBase)}" crossorigin />`],
    ['<!-- CINEMA_BOOT_VIEW -->', renderBootView(defaultSnapshot, defaultRecords, gameNightRecords)],
    ['__CINEMA_BOOT_DATA__', bootJson]
  ];
  for (const [marker, value] of replacements) {
    if (!html.includes(marker)) throw new Error(`Missing production HTML marker: ${marker}`);
    html = html.replace(marker, value);
  }

  await writeFile(destination, html);
  await unlink(source);
  process.stdout.write(
    `Production HTML finalized with all ${catalog.records.length} archive records, ${modes.length} complete sections, ${preloadCount} preload hints, and ${defaultSnapshot.total} first-paint series.\n`
  );
}

try {
  await finalize();
} catch (error) {
  throw new Error('Could not finalize the production HTML with its first-paint snapshot.', { cause: error });
}
