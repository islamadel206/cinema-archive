import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import { dirname, resolve } from 'node:path';
import {
  ALIASES, GENRE_SEARCH_TERMS, ANIME_TITLES,
  PSYCHOLOGICAL_HORROR_TITLES, LIMITED_SERIES_TITLES
} from './catalog-enrichment.mjs';

const root = process.cwd();
const read = path => readFile(resolve(root, path), 'utf8');
const output = path => resolve(root, 'public/data', path);

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'untitled';
}

function uidFor(record) {
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  return `ca-${collection}-${record.kind}-${record.year}-${stableSlug(record.slugTitle || record.title)}${record.collectionKey === 'popularity' ? '-community' : ''}`;
}

function splitGenres(value) {
  return String(value || '').split(/[،,]/).map(item => item.trim()).filter(Boolean);
}

function normalizeSearch(value) {
  const decoded = String(value || '')
    .replace(/&apos;?|&#0*39;?|&#x0*27;?/gi, "'")
    .replace(/&quot;?|&#0*34;?|&#x0*22;?/gi, '"')
    .replace(/&nbsp;?/gi, ' ')
    .replace(/&amp;?/gi, '&');
  return decoded.normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

const aliases = ALIASES;
const genreSearchTerms = GENRE_SEARCH_TERMS;
const animeTitles = ANIME_TITLES;
const psychologicalTitles = PSYCHOLOGICAL_HORROR_TITLES;
const limitedTitles = LIMITED_SERIES_TITLES;

const source = await read('assets/js/data.js');
const sandbox = vm.createContext({});
vm.runInContext(`${source}\n;globalThis.__CINEMA_EXPORT={SERIES,MOVIES,OTHER_MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS};`, sandbox, {
  timeout: 15000,
  filename: 'assets/js/data.js'
});
const exported = sandbox.__CINEMA_EXPORT;
if (!exported || !Array.isArray(exported.SERIES) || !Array.isArray(exported.MOVIES) || !Array.isArray(exported.OTHER_MOVIES)) {
  throw new Error('The authoritative archive arrays could not be exported.');
}

const posterManifest = JSON.parse(await read('assets/data/posters.json'));
if (posterManifest.version !== 1 || !posterManifest.posters) throw new Error('Poster manifest is invalid.');
const posterMap = posterManifest.posters;

const synopsis = JSON.parse(await read('assets/data/synopsis-catalog.json'));
if (synopsis.schemaVersion !== 1 || !synopsis.records) throw new Error('Synopsis catalog is invalid.');

const sourceGroups = [
  exported.SERIES,
  exported.MOVIES,
  exported.OTHER_MOVIES,
  exported.NETFLIX_SERIES,
  exported.NETFLIX_MOVIES,
  exported.POPULARITY_RECORDS
];
const netflixAvailability = new Set(
  [...exported.NETFLIX_SERIES, ...exported.NETFLIX_MOVIES]
    .map(record => `${record.kind}|${normalizeSearch(record.title)}`)
);
const identityPoster = new Map();
for (const group of sourceGroups.slice(0, 5)) {
  for (const record of group) {
    const identity = `${record.kind}|${record.year}|${normalizeSearch(record.title)}`;
    const key = uidFor(record);
    if (posterMap[key]?.u) identityPoster.set(identity, posterMap[key]);
  }
}

// Ratings collected by scripts/build-ratings.mjs. They only fill gaps; data.js always wins.
let ratings = {};
try {
  const payload = JSON.parse(await read('assets/data/ratings.json'));
  if (payload.version !== 1 || !payload.ratings) throw new Error('Ratings file is invalid.');
  ratings = payload.ratings;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
function formatVotes(count) {
  if (count >= 999500) return `${Number((count / 1e6).toFixed(1))}M`;
  if (count >= 1000) return `${Math.round(count / 1000)}K`;
  return String(count);
}


const STORY_THEME_PATTERNS = [
  ['group', /مجموعة|شلة|\bgroup\b|\bteam\b|\bcrew\b|\bduo\b|\btrio\b/i],
  ['friend_group', /مجموعة من الأصدقاء|مجموعة أصدقاء|مجموعة من الرفاق|مجموعة رفاق|الأصدقاء المقربون|أصدقاء طفولة|أصدقاء منذ الطفولة|أصدقاء يجتمعون|ثلاثة أصدقاء|أربعة أصدقاء|ثلاثة رفاق|أربعة رفاق|رفاق الطفولة|صديقين|صديقان|\bgroup of friends\b|\bfriends? gather\b|\bchildhood friends\b|\bclose friends\b|\blifelong friends\b|\bold friends\b/i],
  ['game_night', /ليالي اللعب|ليالي ألعاب|ليلة لعب|ليلة ألعاب|سهرة لعب|أمسية لعب|\bgame nights?\b|\bgame-night\b|\bboard game night\b/i],
  ['gathering', /حفلة|سهرة|حفل زفاف|حفل توديع العزوبية|حفل ما قبل الزفاف|زفاف|ليالي اللعب|ليالي ألعاب|ليلة لعب|ليلة ألعاب|لم شمل|يجتمع مجددًا|يلتقي مجددًا|\bparty\b|\bdinner party\b|\bwedding\b|\breunion\b|\bcelebration\b|\bbachelor party\b/i],
  ['game', /ليالي اللعب|ليلة لعب|لعبة جماعية|لعبة قتل|لعبة حفلات|لعبة غامضة|لعبة سرية|لعبة تحدي|لعبة الطاولة|لعبة لوحية|ألعاب لوحية|لعبة بين الأصدقاء|لعبة حفلة|لعبة ورق|لعبة البوكر|لعب الورق|لعب البوكر|يلعبون الورق|يلعبون العلامة|لعب العلامة|يلعبون لعبة|يلعبوا لعبة|لعبوا لعبة|لعبة تبديل الأجساد|لعبة تبديل الأدوار|قمار|\bgame nights?\b|\bboard game\b|\bparty game\b|\bdrinking game\b|\btruth or dare\b|\bplaying tag\b|\btag game\b|\bpoker\b|\bcard game\b/i],
  ['competition', /مسابقة|منافسة|سباق|بطولة|تحدي|يتنافس|\brace\b|\bcontest\b|\bcompetition\b|\btournament\b/i],
  ['deception', /خداع|خدعة|كذب|يكذب|احتيال|محتال|يتظاهر|انتحال|متنكر|مقلب|\bscam\b|\bcon\b|\bdeception\b|\bdisguise\b|impersonat|pretend|\blie\b/i],
  ['identity', /هوية|هوية مزيفة|شخصية مزيفة|ينتحل شخصية|اسم مستعار|شخص آخر|mistaken identity|false identity|\balias\b/i],
  ['heist', /سرقة|يسرق|سرق|لصوص|لص\b|سطو|نهب|سلب|\brobbery\b|\bheist\b|\btheft\b|\bthief\b|\bthieves\b|\bburglary\b/i],
  ['serial_killer', /قاتل متسلسل|قاتلة متسلسلة|قاتل متسلسلًا|سلسلة من جرائم القتل|جرائم قتل متسلسلة|\bserial killer\b|\bserial murderer\b|\bserial killings?\b/i],
  ['murder_mystery', /لغز جريمة قتل|لغز حول جريمة قتل|تحقيق في جريمة قتل|جريمة قتل غامضة|من قتل|من هو القاتل|\bmurder mystery\b|\bwhodunit\b|\bwho killed\b/i],
  ['pursuit', /مطاردة|يطارد|تطارده|يطاردهم|مطاردة الشرطة|يهربان من الشرطة|تلاحقه الشرطة|\bcar chase\b|\bpolice chase\b|\bpursuit\b|\bchased by\b/i],
  ['mistaken_identity', /هوية ملتبسة|هوية خاطئة|انتحال الهوية|ينتحل الهوية|ينتحلان هوية|يتقمص شخصية|يتقمصان شخصية|شخصية شخص آخر|mistaken identity|false identity|impersonat/i],
  ['investigation', /تحقيق|يحقق|محقق|استجواب|شرطة|ضابط|قضية|لغز|مشتبه|جريمة قتل|\bdetective\b|investigat|\bmystery\b|\bsuspect\b|murder case/i],
  ['plan_chaos', /خطة|مخطط|تدبير|تتعقد|تنقلب الخطة|تخرج عن السيطرة|يخرج عن السيطرة|فوضى|ورطة|مأزق|سوء فهم|goes wrong|go awry|out of control|\bchaos\b|\bscheme\b|plan backfires/i],
  ['family', /عائلة|أسرة|أبناء|والدان|إخوة|أخوة|أخ|أخت|\bfamily\b|\bparents?\b|\bsiblings?\b|\bbrothers?\b|\bsisters?\b/i],
  ['couple', /زوجان|زوج|زوجة|حبيبان|خطيبان|خطيب|خطيبة|\bcouple\b|\bhusband\b|\bwife\b|\bfianc[eé]\b|\bboyfriend\b|\bgirlfriend\b/i],
  ['team', /فريق|طاقم|زملاء|شركاء|زميل عمل|زملاء العمل|\bcrew\b|\bteam\b|\bcolleagues?\b|\bcoworkers?\b|\bpartners?\b/i],
  ['kidnapping', /اختطاف|خطف|مخطوف|مخطوفة|يختطف|يختطفون|\bkidnapp?ed?\b|\bkidnapping\b|\babducted\b|\babduction\b/i],
  ['missing_person', /اختفاء|يختفي|اختفى|مفقود|مفقودة|المفقود|المفقودة|فقد صديقه|فقد صديق|يفقد العريس|فقد العريس|يفقد العازب|فقد العازب|يختفي العريس|العريس المفقود|العازب المفقود|\bmissing person\b|\bmissing friend\b|\bdisappears?\b|\bvanished\b/i],
  ['secret', /سرية|سر|أسرار|يخفي|كشف الأسرار|\bsecrets?\b|hidden truth/i],
  ['escape', /هروب|يهرب|فرار|يفر من|هرب من|\bescape\b|\bgetaway\b|\bfugitive\b|on the run/i],
  ['survival', /نجاة|ينجو|بقاء|للبقاء على قيد الحياة|\bsurvival\b|\bsurvive\b|\bstranded\b|\btrapped\b/i],
  ['time_loop', /حلقة زمنية|تكرار اليوم|يعيد اليوم|يعيش اليوم نفسه|الزمن يتكرر|\btime loop\b|repeats? the same day|\bgroundhog day\b/i],
  ['conspiracy', /مؤامرة|يتآمر|مؤامرات|منظمة سرية|شبكة سرية|conspirac|secret organization/i],
  ['revenge', /انتقام|ينتقم|ثأر|\brevenge\b|\bvengeance\b/i],
  ['journey', /رحلة|يسافر|سفر|إجازة|عطلة|\broad trip\b|\bvacation\b|\bjourney\b|\btrip\b/i],
  ['school', /مدرسة|جامعة|طلاب|طالب|مدرس|حرم جامعي|\bschool\b|\bcollege\b|\buniversity\b|\bstudents?\b/i],
  ['workplace', /مكتب|شركة|موظفون|موظفين|مكان العمل|\boffice\b|\bworkplace\b|\bcompany\b|\bemployees?\b/i]
];

function extractStoryThemes(entry) {
  const plot = entry?.plot;
  if (plot?.verified !== true || plot?.spoilerFree !== true ||
      plot?.qualityReviewRequired === true || typeof plot.text !== 'string' ||
      plot.text.trim().length < 90) return [];
  const text = plot.text.trim();
  const themes = STORY_THEME_PATTERNS
    .filter(([, pattern]) => pattern.test(text))
    .map(([id]) => id);
  // A kidnapping is also a missing-person situation for matching stories
  // such as a friend disappearing after a group event.
  if (themes.includes('kidnapping') && !themes.includes('missing_person')) {
    themes.push('missing_person');
  }
  return themes;
}

function normalizePremiereDate(value) {
  const raw = String(value || '').trim();
  if (!raw || /^\d{4}$/.test(raw) || /^\d{4}[-/.]\d{1,2}$/.test(raw) ||
      /^(?:غير متاح|غير محدد|لا ينطبق|—|n\/a)$/i.test(raw)) return '';
  const pad = number => String(number).padStart(2, '0');
  const valid = (year, month, day) => {
    const date = new Date(Date.UTC(year, month - 1, day));
    return Number.isInteger(year) && year >= 1880 && year <= 2200 &&
      date.getUTCFullYear() === year && date.getUTCMonth() + 1 === month &&
      date.getUTCDate() === day;
  };
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(raw);
  if (match) {
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    if (valid(year, month, day)) return match[1] + '-' + pad(month) + '-' + pad(day);
  }
  // Synopsis detail dates are stored in day/month/year order.
  match = /^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/.exec(raw);
  if (match) {
    const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
    if (valid(year, month, day)) return year + '-' + pad(month) + '-' + pad(day);
  }
  const timestamp = Date.parse(raw);
  if (Number.isFinite(timestamp)) {
    const date = new Date(timestamp);
    const year = date.getUTCFullYear(), month = date.getUTCMonth() + 1, day = date.getUTCDate();
    if (valid(year, month, day)) return year + '-' + pad(month) + '-' + pad(day);
  }
  return '';
}

function premiereDateFromDetails(fields) {
  const accepted = new Set(['تاريخ العرض الأول', 'تاريخ الإصدار', 'تاريخ العرض', 'تاريخ البث الأول']);
  const field = (Array.isArray(fields) ? fields : []).find(item =>
    accepted.has(String(item?.label || '').trim()) && String(item?.value || '').trim()
  );
  return normalizePremiereDate(field?.value);
}

const records = [];
const seen = new Set();
for (const [groupIndex, group] of sourceGroups.entries()) {
  for (const raw of group) {
    const record = structuredClone(raw);
    record.uid = uidFor(record);
    record.workIdentity = `${record.kind}|${normalizeSearch(record.title)}|${record.year}`;
    record.catalogSection = ['series', 'movie', 'other-movies', 'netflix-series', 'netflix-movie', `popularity-${record.kind}`][groupIndex];
    record.netflixAvailable = netflixAvailability.has(`${record.kind}|${normalizeSearch(record.title)}`);
    if (seen.has(record.uid)) throw new Error(`Duplicate stable archive ID: ${record.uid}`);
    seen.add(record.uid);
    const key = record.uid;
    const identity = `${record.kind}|${record.year}|${normalizeSearch(record.title)}`;
    record.poster = posterMap[key] || identityPoster.get(identity) || null;
    const rated = ratings[key];
    // Ignore a stored rating if the poster identity changed after it was collected.
    if (rated && (!record.poster?.id || record.poster.id === rated.id)) {
      if (!(Number(record.imdb_rating) > 0)) record.imdb_rating = rated.rating;
      if (!record.imdb_votes || record.imdb_votes === '—') record.imdb_votes = formatVotes(rated.votes);
    }
    record.genreTags = splitGenres(record.genres);
    const normalizedTitle = normalizeSearch(record.title);
    if (record.genres?.includes('أنمي') || animeTitles.has(normalizedTitle)) record.genreTags.push('أنمي');
    if (record.genres?.includes('رعب نفسي') || psychologicalTitles.has(normalizedTitle)) record.genreTags.push('رعب نفسي');
    if (record.kind === 'series' && limitedTitles.has(normalizedTitle)) record.genreTags.push('مسلسلات قصيرة');
    record.genreTags = [...new Set(record.genreTags)];
    record.searchAliases = [...new Set([
      record.title,
      ...(Array.isArray(record.titleAliases) ? record.titleAliases : []),
      ...(aliases[record.title] || [])
    ].map(value => String(value || '').trim()).filter(Boolean))];
    const genreAliases = genreSearchTerms
      .filter(([label]) => record.genres?.includes(label) || record.genreTags.includes(label))
      .map(([, aliases]) => aliases);
    const synopsisEntry = synopsis.records?.[record.uid];
    const synopsisFields = synopsisEntry?.details?.fields;
    record.premiere_date = normalizePremiereDate(record.premiere_date) ||
      premiereDateFromDetails(synopsisFields) || String(record.premiere_date || '').trim();
    record.storyThemes = extractStoryThemes(synopsisEntry);
    // Index every credited role exposed as a searchable person in the detail dialog.
    // The worker uses these exact names to distinguish people searches from title searches.
    const personSearchTerms = [...new Set((Array.isArray(synopsisFields) ? synopsisFields : [])
      .filter(field => [
        'المخرجون', 'أبرز الممثلين', 'مدير التصوير', 'كتاب السيناريو'
      ].includes(String(field?.label || '').trim()))
      .flatMap(field => String(field?.value || '').split(/[،,;|]/))
      .map(name => name.replace(/\s+/g, ' ').trim())
      .filter(name => name.length >= 2 && !/^(غير متاح|جارٍ|غير محدد|لا ينطبق)/i.test(name)))];
    record.peopleSearchNames = personSearchTerms;
    record.searchText = [
      ...record.searchAliases, record.slugTitle, record.year, record.premiere_date,
      record.genres, ...genreAliases, record.popOrigin, record.popEdition, record.popNote,
      record.popSourceName, record.catalog_scope, record.original_title, record.country,
      record.network,
      record.kind === 'movie' ? 'movie film فيلم افلام' : 'series tv show مسلسل مسلسلات'
    ].filter(Boolean).join(' ');
    records.push(record);
  }
}

if (records.length < 1200) throw new Error(`Unexpectedly small export: ${records.length} records`);

const trustedPosterHosts = new Set([
  'images.metahub.space',
  'image.tmdb.org',
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'static.tvmaze.com',
  'upload.wikimedia.org',
  'images.contentstack.io',
  'd32qys9a6wm9no.cloudfront.net'
]);
function isSafePosterSource(value) {
  if (typeof value !== 'string' || value.length > 4096) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash &&
      (trustedPosterHosts.has(host) || host.endsWith('.mzstatic.com') || host.endsWith('.contentstack.io'));
  } catch {
    return false;
  }
}

const missingPosterRecords = records.filter(record =>
  !isSafePosterSource(record.poster?.u) && !isSafePosterSource(record.poster_url)
);
const counts = {
  total: records.length,
  series: records.filter(r => !r.collectionKey && !r.netflix && r.kind === 'series').length,
  movies: records.filter(r => r.catalogSection === 'movie').length,
  otherMovies: records.filter(r => r.catalogSection === 'other-movies').length,
  netflixSeries: records.filter(r => r.netflix && r.kind === 'series').length,
  netflixMovies: records.filter(r => r.netflix && r.kind === 'movie').length,
  popularitySeries: records.filter(r => r.catalogSection === 'popularity-series').length,
  popularityMovies: records.filter(r => r.catalogSection === 'popularity-movie').length,
  withPoster: records.length - missingPosterRecords.length,
  missingPosters: missingPosterRecords.length,
  missingPremiereDates: records.filter(record => !normalizePremiereDate(record.premiere_date)).length,
  moviesWithStoryThemes: records.filter(record => record.kind === 'movie' && Array.isArray(record.storyThemes) && record.storyThemes.length >= 2).length
};

await mkdir(output(''), { recursive: true });
const generatedAt = new Date().toISOString();
const peopleIndex = {};
for (const record of records) {
  for (const rawName of record.peopleSearchNames || []) {
    const key = normalizeSearch(rawName);
    if (!key) continue;
    const item = peopleIndex[key] || (peopleIndex[key] = { name: String(rawName).trim(), ids: [] });
    if (!item.ids.includes(record.uid)) item.ids.push(record.uid);
  }
}
for (const record of records) delete record.peopleSearchNames;
const peopleIndexPayload = { schemaVersion: 1, generatedAt, people: peopleIndex };
const peopleIndexVersion = createHash('sha256').update(JSON.stringify(peopleIndex)).digest('hex').slice(0, 20);
await writeFile(output('people-index.json'), JSON.stringify(peopleIndexPayload));
await writeFile(output('catalog.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt,
  counts,
  records
}));
await writeFile(output('missing-posters.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt,
  count: missingPosterRecords.length,
  records: missingPosterRecords.map(record => ({
    uid: record.uid,
    title: record.title,
    year: record.year,
    kind: record.kind,
    catalogSection: record.catalogSection,
    ...(record.imdb_id ? { imdb_id: record.imdb_id } : {}),
    ...(record.genres ? { genres: record.genres } : {})
  }))
}));


// Refuse to publish a catalog whose records cannot resolve their own details.
// Normalize titles exactly like the synopsis builder to catch stale IDs and accidental cross-links.
function normalizeWorkTitle(value) {
  return String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ').replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function isVerifiedStory(record, entry) {
  const plot = entry?.plot;
  return plot?.verified === true &&
    plot?.spoilerFree === true &&
    plot?.qualityReviewRequired !== true &&
    typeof plot.text === 'string' &&
    plot.text.trim().length >= 90 &&
    plot.workTitle === normalizeWorkTitle(record.title) &&
    Number(plot.workYear) === Number(record.year) &&
    plot.workKind === record.kind &&
    String(plot.sourceUrl || '').startsWith('https://');
}
const unmatchedSynopsis = records.filter(record => {
  const entry = synopsis.records[record.uid];
  const fields = entry?.details?.fields;
  return !entry ||
    Number(entry.year) !== Number(record.year) ||
    String(entry.kind || '').toLowerCase() !== String(record.kind || '').toLowerCase() ||
    normalizeWorkTitle(entry.title) !== normalizeWorkTitle(record.title) ||
    !Array.isArray(fields) || fields.length < 5;
});
if (unmatchedSynopsis.length) {
  const sample = unmatchedSynopsis.slice(0, 12)
    .map(record => record.uid + ' (' + record.title + ')').join('\\n');
  throw new Error(
    'Synopsis integrity check failed: ' + unmatchedSynopsis.length +
    ' catalog records have no matching title/year/type record or have incomplete detail fields.\\n' + sample
  );
}

const strictStoryAudit = synopsis.storyAudit;
if (!strictStoryAudit || strictStoryAudit.schemaVersion !== 2 ||
    Number(strictStoryAudit.total) !== records.length ||
    !Number.isInteger(Number(strictStoryAudit.verified)) ||
    !Number.isInteger(Number(strictStoryAudit.review)) ||
    !Number.isInteger(Number(strictStoryAudit.missing)) ||
    Number(strictStoryAudit.verified) + Number(strictStoryAudit.review) +
      Number(strictStoryAudit.missing) !== records.length ||
    !Number.isFinite(Number(strictStoryAudit.coveragePercent))) {
  throw new Error('Strict synopsis story audit is missing, incomplete, or does not match the current catalog. Rebuild the synopsis catalog before publishing.');
}

// Use the same strict identity, narrative, metadata and spoiler checks that
// produced the synopsis catalog's audit. Do not infer "verified" from a
// legacy verified flag alone: this previously overstated site coverage.
const storyAuditReport = strictStoryAudit;
const verifiedStories = Number(strictStoryAudit.verified);
const reviewStories = Number(strictStoryAudit.review);
const missingStories = Number(strictStoryAudit.missing);
const storyCoveragePercent = Number(strictStoryAudit.coveragePercent);
await writeFile(output('story-audit.json'), JSON.stringify(storyAuditReport));

const invalidVerifiedStories = records.filter(record => {
  const entry = synopsis.records[record.uid];
  return entry?.plot?.verified === true && entry?.plot?.qualityReviewRequired !== true && !isVerifiedStory(record, entry);
});
if (invalidVerifiedStories.length) {
  throw new Error('Story quality/identity validation failed for ' +
    invalidVerifiedStories.length + ' records: ' +
    invalidVerifiedStories.slice(0, 10).map(record => record.uid).join(', '));
}

const grouped = new Map();
for (const [key, entry] of Object.entries(synopsis.records)) {
  const year = Number(entry?.year);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) continue;
  if (!grouped.has(year)) grouped.set(year, {});
  grouped.get(year)[key] = entry;
}

const synopsisDir = output('synopsis');
await mkdir(synopsisDir, { recursive: true });
const files = {};
const synopsisVersions = {};
let synopsisRecordCount = 0;
for (const [year, entries] of [...grouped.entries()].sort((a,b) => a[0]-b[0])) {
  const file = `synopsis/${year}.json`;
  files[String(year)] = file;
  synopsisRecordCount += Object.keys(entries).length;
  const shard = {
    schemaVersion: 1,
    generatedAt: synopsis.generatedAt,
    recordCount: Object.keys(entries).length,
    records: entries
  };
  await writeFile(output(file), JSON.stringify(shard));
  synopsisVersions[String(year)] = createHash('sha256')
    .update(JSON.stringify(entries))
    .digest('hex')
    .slice(0, 16);
}
await writeFile(output('synopsis-index.json'), JSON.stringify({
  schemaVersion: 1,
  generatedAt: synopsis.generatedAt,
  recordCount: synopsisRecordCount,
  files
}));
// Keep catalog and story cache keys independent. A catalog edit must not
// invalidate story shards; each story year changes only its own cache key.
const catalogVersion = createHash('sha256')
  .update(JSON.stringify({ schemaVersion: 1, catalog: records }))
  .digest('hex')
  .slice(0, 20);
const synopsisVersion = createHash('sha256')
  .update(JSON.stringify({ schemaVersion: 1, synopsisVersions }))
  .digest('hex')
  .slice(0, 20);

await writeFile(output('build-info.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  // Keep dataVersion as a compatibility alias for the first-paint snapshot.
  dataVersion: catalogVersion,
  catalogVersion,
  peopleIndexVersion,
  synopsisVersion,
  synopsisVersions,
  catalogRecords: records.length,
  posterRecords: counts.withPoster,
  missingPosters: counts.missingPosters,
  synopsisRecords: synopsisRecordCount,
  synopsisYears: Object.keys(files).length,
  verifiedStories,
  reviewStories,
  missingStories,
  storyCoveragePercent,
  storyStatus: storyAuditReport.status
}));

console.log('CINÉMA catalog export complete');
console.log(JSON.stringify({
  ...counts,
  synopsisRecords: synopsisRecordCount,
  synopsisYears: Object.keys(files).length,
  verifiedStories,
  reviewStories,
  missingStories,
  storyCoveragePercent,
  storyStatus: storyAuditReport.status
}, null, 2));
if (missingPosterRecords.length) {
  console.log('Missing poster review list:');
  for (const record of missingPosterRecords) {
    console.log(`- ${record.title} (${record.year}, ${record.kind}) [${record.uid}]`);
  }
}
