import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const catalogPath = resolve(root, 'assets/data/synopsis-catalog.json');
const auditPath = resolve(root, 'assets/data/synopsis-audit.json');
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
const audit = JSON.parse(await readFile(auditPath, 'utf8'));

function normalize(value) {
  return String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").toLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

const metadataCues = /(?:إيرادات|عائدات|شباك\s+التذاكر|ميزانية|جوائز|جائزة|ترشيح(?:ات)?|الترشيحات|النقاد|النقّاد|نقد(?:ي|ية)?|مراجعات?|تقييمات?|استقبال\s+نقدي|استقبال\s+جماهيري|ردود\s+الفعل\s+(?:الإيجابية|السلبية)|ردود\s+الفعل\s+من\s+النقاد|نجاح\s+تجاري|نجاحًا\s+تجاريًا|نجاحا\s+تجاريا|التجديد\s+المبكر|تم\s+تجديد|جدد(?:ت)?\s+(?:المسلسل|العمل|الفيلم)|فاز(?:ت)?\s+.{0,70}(?:بجائزة|جوائز)|حصل(?:ت)?\s+على\s+.{0,60}(?:جائزة|جوائز)|نال(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|رُشح(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|ترشح(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|حصد(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|يتشارك\s+استمرارية\s+الأحداث|كان\s+أول\s+مسلسلات|أنتجته\s+تلفزيون|الموسم\s+.{0,25}(?:يتكون|مكون)\s+من\s+\d+\s+حلقات|حقق\s+(?:الفيلم|المسلسل|العمل)\s+.{0,70}(?:\d|مليون|مليار|دولار|يورو|جنيه)|حققت\s+(?:الفيلم|المسلسل|العمل)\s+.{0,70}(?:\d|مليون|مليار|دولار|يورو|جنيه))/iu;
const releaseCues = /(?:عُرض\s+(?:الفيلم|الفلم|المسلسل|العمل|فيلم|مسلسل)?\s*لأول\s+مرة|عرض\s+(?:الفيلم|الفلم|المسلسل|العمل|فيلم|مسلسل)?\s*لأول\s+مرة|تم\s+عرض\s+.{1,70}\s+لأول\s+مرة|بدأ\s+(?:بث|عرض)\s+(?:المسلسل|الفيلم|العمل)|بُث\s+(?:المسلسل|الفيلم|العمل)|تم\s+تجديد|التجديد\s+المبكر|في\s+\d{1,2}\s+\w+\s+\d{4}.{0,60}(?:تجديد|إطلاق|عرض|بث)|تم\s+عرض(?:ه)?(?:\s+(?:الفيلم|المسلسل|العمل|فيلم|مسلسل))?\s+(?:(?:أيضًا|عالميًا)\s+)?في\s+(?:مهرجان|دور\s+العرض|الولايات\s+المتحدة|المملكة\s+المتحدة|نتفليكس|Netflix)|تم\s+عرضه\s+(?:رقميًا|على)\s+(?:نتفليكس|Netflix)|(?:أُصدر|صدر|صدرت)\s+(?:الفيلم|الفلم|المسلسل|العمل|فيلم|مسلسل|الموسم|جميع\s+حلقات)\s+(?:في|على|بال)|تم\s+إصدار\s+.{1,70}\s+(?:في|على)|أصدرت\s+(?:شركة\s+)?(?:نتفليكس|Netflix|Sony|أمازون)\s+(?:الفيلم|المسلسل)|بدأ\s+عرض\s+(?:الفيلم|المسلسل|العمل|فيلم|مسلسل)|العرض\s+الأول\s+(?:للفيلم|للمسلسل|للعمل)|قبل\s+العرض\s+الأول|صدر\s+في\s+دور\s+العرض)/iu;
const encyclopediaLead = /^(?:(?:يُعد|يعتبر|يُعتبر|هو|هي)\s+)?(?:فيلم|مسلسل|عمل\s+(?:سينمائي|تلفزيوني)|فيلم\s+سينمائي|مسلسل\s+تلفزيوني)(?=[\s،,؛:.؟]|$).{0,220}(?:من\s+إخراج|أخرجه|أخرجته|كتبه|كتبته|تأليف|بطولة|أنتجته|إنتاج|ابتكره|ابتكرتها|أنشأه|طورته)/iu;
const wrongTypeLead = (text, kind) => kind === 'series'
  ? /^(?:يتبع|تتبع|تدور\s+أحداث|تدور\s+القصة|يستعرض|يعرض|يتناول)?\s*(?:هذا\s+)?الفيلم(?=[\s،,؛:.؟]|$)/u.test(text)
  : /^(?:يتبع|تتبع|تدور\s+أحداث|تدور\s+القصة|يستعرض|يعرض|يتناول)?\s*(?:هذا\s+)?المسلسل(?=[\s،,؛:.؟]|$)/u.test(text);
const spoilerCues = /(?:في\s+النهاية|في\s+نهاية\s+المطاف|في\s+الحلقة\s+الأخيرة|في\s+الموسم\s+الأخير|يكشف\s+في\s+النهاية|تكشف\s+في\s+النهاية|يتضح\s+في\s+النهاية|يتبين\s+لاحقًا|يتبين\s+لاحقا|يُكشف\s+أن|يتم\s+الكشف\s+عن|يموت|يُقتل|تُقتل|ينتهي\s+الأمر|تنتهي\s+القصة|القاتل\s+هو|الخائن\s+هو)/u;
const sourceReferenceArtifacts = /(?:\[\s*(?:تعديل|عدل|تحرير)(?=\s*(?:\||\]))|\[\s*edit(?=\s*(?:\||\]))|<ref\b|<\/ref>|Cite error|citation error|\{\{\s*(?:efn|reflist|notelist)\b|المراجع لن تظهر بدون قالب|retrieved\s+(?:from\s+)?(?:the\s+)?original|archived\s+from\s+(?:the\s+)?original|تم\s+الاطلاع عليه في|تاريخ الاطلاع)/iu;
const pageLegalArtifacts = /(?:\bcookie (?:settings?|preferences?|notice|policy)\b|\bwe use cookies\b|\byour cookie preferences\b|\bprivacy notice\b|\bprivacy choices\b|\bpersonal information\b|\bdo not sell or share\b|\btargeted advertising\b|\bterms (?:and|&) conditions\b|ملفات\s+تعريف\s+الارتباط|الكوكيز|تفضيلات\s+إلغاء\s+الاشتراك|إلغاء\s+الاشتراك\s+في\s+بعض|سياسة\s+الخصوصية|إعدادات\s+الخصوصية|المعلومات\s+الشخصية|معرفات\s+الأجهزة|الإعلانات\s+المستهدفة|السماح\s+بالبيع|يجب\s+أن\s+يكون\s+عمرك|الولايات\s+المتحدة\s+فقط|معلومات\s+الاتصال\s+المباشرة|إرسال\s+النموذج\s+أدناه|عرض\s+ترويجي\s+صالح|السعر\s+المخفض|التزام\s+سنوي)/iu;
const pagePromoArtifacts = /(?:watch trailers?|watch the trailer|learn more|discover more|see trailers?|شاهد\s+(?:المقطورات|المقطع الدعائي|العروض الترويجية)|تعرف على المزيد|تعرّف على المزيد|اعرف المزيد|اكتشف المزيد)/iu;
const platformMetadataArtifacts = /(?:\bTV-(?:Y7|G|PG|14|MA)\b|\bPG-13\b|more ways to watch|more viewing options|المزيد من طرق المشاهدة|طرق مشاهدة إضافية)/iu;
const unrelatedFranchisePromoArtifacts = /\b(?:fortnite|galactus|nexus\s+war)\b/iu;
const episodeDescriptionArtifacts = /(?:تحتوي هذه الحلقة|هذه الحلقة|في هذه الحلقة|ملخص الحلقة|الحلقة رقم\s*[0-9٠-٩]+|this episode(?: features| synopsis)?|episode synopsis)/iu;
const narrativeSignals = /(يتابع|تتابع|يتتبع|تتتبع|يتبع|تتبع|يركز|تركز|يسعى|تسعى|يواجه|تواجه|يخوض|تخوض|يكافح|تكافح|يحارب|تحارب|يقاتل|تقاتل|يحاول|تحاول|يكتشف|تكتشف|يتورط|تتورط|يُجبر|تُجبر|يجبر|تجبر|يبحث|تبحث|يحمي|تحمي|ينتقل|تنتقل|يسافر|تسافر|ينتقم|تنتقم|يتعاون|تتعاون|يختفي|تختفي|يلاحق|تلاحق|يطارد|تطارد|ينقذ|تنقذ|يضطر|تضطر|يقود|تقود|يقرر|تقرر|يستيقظ|تستيقظ|يجد نفسه|تجد نفسها|يتعين عليه|يتعين عليها|تبدأ|يبدأ|تبدأ رحلة|يبدأ رحلة)/u;
const officialReaderUiArtifacts = /(?:you may also like|may also like|recommended for you|related titles|similar titles|more like this|trending now|now trending|قد يعجبك(?:\s+أيضًا|\s+أيضا)?|قد تعجبك|شاهد أيضًا|الرائج\s+الآن|يتجه\s+الآن|الأكثر\s+مشاهدة)/iu;
const officialEpisodePageArtifacts = /\/s\d{1,2}\/e\d{1,3}\b|\/(?:season|episode)[/_-]\d+/iu;
const officialCreditsArtifacts = /(?:الاعتمادات|المنتجون(?:\s+التنفيذيون)?|الممثلون|الممثلين|الطاقم|starring|executive\s+producers?|producers?|full\s+cast|cast)\s*[:：]/iu;

function sourceClass(plot) {
  const source = String(plot?.source || '').toLowerCase();
  const provider = String(plot?.translationProvider || '').toLowerCase();
  let host = '';
  try { host = new URL(String(plot?.sourceUrl || '')).hostname.toLowerCase(); } catch {}
  if (/official-source editorial|source-verified editorial/.test(provider)) return 'official-editorial';
  if (/bb ki vines/i.test(source) && /youtube\.com/.test(host)) return 'official-or-industry';
  if (plot?.sourceTier === 'official-original' || /official-source original arabic/.test(provider)) return 'official-or-industry';
  if (/(?:^|\\.)(?:netflix\\.com|tudum\\.com|primevideo\\.com|amazonstudios\\.com|hulu\\.com|hbo\\.com|max\\.com|hbomax\\.com|paramountplus\\.com|paramount\\.com|paramountpictures\\.com|peacocktv\\.com|nbc\\.com|disneyplus\\.com|disney\\.com|tv\\.apple\\.com|bbc\\.com|bbc\\.co\\.uk|itv\\.com|channel4\\.com|sky\\.com|sonypictures\\.com|sonyclassics\\.com|20thcenturystudios\\.com|searchlightpictures\\.com|universalpictures\\.com|focusfeatures\\.com|warnerbros\\.com|lionsgate\\.com|a24films\\.com|neonrated\\.com|studiocanal\\.com|hartswoodfilms\\.co\\.uk|world-productions\\.com|redproductioncompany\\.com|badwolf\\.com|leftbankpictures\\.co\\.uk|drama-republic\\.com|portocabo\\.com|filmfactoryentertainment\\.com|movistarplus\\.es|criterion\\.com|afi\\.com|annapurna\\.com|mrcstudios\\.com|legendary\\.com|blumhouse\\.com|newregency\\.com|workingtitlefilms\\.com|ufafiction\\.com)(?:$)/i.test(host)) return 'official-or-industry';
  if (/wikipedia/.test(host) || /wikipedia/i.test(source)) return 'encyclopedia';
  if (/(?:imdb|tmdb|tvmaze|themoviedb)/i.test(host) || /^(?:imdb|tmdb|tvmaze)$/i.test(source)) return 'reference-database';
  if (/cinemeta|strem/i.test(host) || /cinemeta/i.test(source)) return 'aggregator';
  return 'institutional-or-other';
}

function inspect(entry, uid) {
  const plot = entry?.plot || {};
  const text = String(plot.text || '').replace(/\s+/g, ' ').trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  const identityMatches = normalize(entry?.title) === normalize(plot.workTitle) &&
    Number(entry?.year) === Number(plot.workYear) &&
    String(entry?.kind || '').toLowerCase() === String(plot.workKind || '').toLowerCase();
  const issues = [];
  const machineTranslatedOfficialStory = plot?.sourceTier === 'official-original' &&
    !['Official-source original Arabic', 'Official-source editorial', 'Source-verified editorial']
      .includes(String(plot?.translationProvider || ''));
  const minimumChars = machineTranslatedOfficialStory ? 110 : 120;
  const minimumWords = machineTranslatedOfficialStory ? 13 : 18;
  if (!text) issues.push('missing-text');
  if (text.length < minimumChars || words < minimumWords) issues.push('short-premise');
  if (text.length > 950) issues.push('long-premise');
  if (!/[\u0600-\u06ff]/.test(text)) issues.push('not-arabic');
  if (encyclopediaLead.test(text)) issues.push('encyclopedia-introduction');
  if (metadataCues.test(text)) issues.push('box-office-awards-or-critics-metadata');
  if (releaseCues.test(text)) issues.push('release-and-publication-metadata');
  if (sourceReferenceArtifacts.test(text)) issues.push('source-reference-artifact');
  if (pageLegalArtifacts.test(text)) issues.push('official-page-cookie-consent-or-legal-artifact');
  if (pagePromoArtifacts.test(text)) issues.push('official-page-promotional-call-to-action');
  if (platformMetadataArtifacts.test(text)) issues.push('official-page-rating-or-streaming-metadata');
  if (unrelatedFranchisePromoArtifacts.test(text) &&
      !unrelatedFranchisePromoArtifacts.test(String(entry?.title || ''))) {
    issues.push('unrelated-franchise-promotional-content');
  }
  if (episodeDescriptionArtifacts.test(text)) issues.push('episode-specific-description');
  const originalOfficialStory = plot.sourceTier === 'official-original' ||
    plot.quality === 'curated-editorial-verified';
  if (originalOfficialStory && officialReaderUiArtifacts.test(text)) {
    issues.push('official-page-recommendation-or-interface-artifact');
  }
  if (originalOfficialStory && officialEpisodePageArtifacts.test(text)) {
    issues.push('official-episode-page-content-artifact');
  }
  if (originalOfficialStory && officialCreditsArtifacts.test(text)) {
    issues.push('official-cast-or-production-credit-artifact');
  }
  if (/(?:…|\.{3})\s*$/u.test(text)) issues.push('truncated-ending');
  if (spoilerCues.test(text)) issues.push('possible-ending-spoiler');
  if (/(?:([\u0600-\u06ff]{4,})\s+\1(?=[\s،,؛:.؟]|$))/u.test(text)) issues.push('repeated-word-translation-artifact');
  if (wrongTypeLead(text, String(entry?.kind || ''))) issues.push('wrong-work-type-label');
  if (!identityMatches) issues.push('identity-mismatch');
  if (normalize(entry?.title) === 'the haunting of bly manor' &&
      /(?:سبايك\\s+لي|فيتنام|أطباء\\s+بيطريين|رفات\\s+قائد\\s+فرقتهم|الكنز\\s+المدفون)/u.test(text)) {
    issues.push('work-title-content-mismatch');
  }
  if (typeof plot.sourceUrl !== 'string' || !/^https:\/\//i.test(plot.sourceUrl)) issues.push('missing-or-invalid-source');
  if (plot.verified === true && plot.qualityReviewRequired !== true &&
      (!entry?.title || !Number.isInteger(Number(entry?.year)) || !entry?.kind)) {
    issues.push('incomplete-work-identity');
  }

  const arabicChars = (text.match(/[\u0600-\u06ff]/g) || []).length;
  const source = sourceClass(plot);
  let score = 0;
  if (identityMatches) score += 20;
  if (typeof plot.sourceUrl === 'string' && /^https:\/\//i.test(plot.sourceUrl)) score += 15;
  score += source === 'official-editorial' ? 20 :
    source === 'official-or-industry' ? 18 :
    source === 'institutional-or-other' ? 14 :
    source === 'reference-database' ? 11 :
    source === 'encyclopedia' ? 9 : 6;
  if (arabicChars >= Math.min(80, text.length * 0.35)) score += 15;
  if (text.length >= 180 && text.length <= 820) score += 10;
  else if (text.length >= 120 && text.length <= 950) score += 6;
  if (narrativeSignals.test(text)) score += 15;
  if (words >= 22 && words <= 145) score += 5;
  if (!metadataCues.test(text) && !releaseCues.test(text)) score += 10;
  if (!sourceReferenceArtifacts.test(text) && !spoilerCues.test(text) &&
      !/(?:…|\.{3})\s*$/u.test(text)) score += 5;

  return {
    uid,
    title: entry?.title || '',
    year: Number(entry?.year) || null,
    kind: entry?.kind || '',
    verified: plot.verified === true && plot.qualityReviewRequired !== true,
    source: plot.source || '',
    sourceUrl: plot.sourceUrl || '',
    translationProvider: plot.translationProvider || '',
    sourceClass: source,
    chars: text.length,
    words,
    score,
    issues: [...new Set(issues)]
  };
}

if (catalog?.schemaVersion !== 1 || !catalog.records || typeof catalog.records !== 'object') {
  throw new Error('Synopsis catalog is missing or has an unsupported schema.');
}
const entries = Object.entries(catalog.records);
if (entries.length !== Number(catalog.recordCount)) {
  throw new Error('Synopsis record count does not match the catalog payload.');
}
if (!audit || audit.schemaVersion !== 2 || Number(audit.total) !== entries.length) {
  throw new Error('Story audit is missing, outdated, or does not match the catalog.');
}

const inspected = entries.map(([uid, entry]) => inspect(entry, uid));
const textGroups = new Map();
for (const [uid, entry] of entries) {
  const story = String(entry?.plot?.text || '').replace(/\s+/g, ' ').trim();
  if (story.length < 120) continue;
  const key = normalize(story);
  const identity = 'work:' + [
    normalize(entry?.title), Number(entry?.year), entry?.kind
  ].join('|');
  const group = textGroups.get(key) || [];
  group.push({ uid, identity });
  textGroups.set(key, group);
}
const crossWorkDuplicateUids = new Set();
for (const group of textGroups.values()) {
  if (new Set(group.map(item => item.identity)).size < 2) continue;
  for (const item of group) crossWorkDuplicateUids.add(item.uid);
}
for (const item of inspected) {
  if (crossWorkDuplicateUids.has(item.uid)) item.issues.push('cross-work-identical-synopsis');
}

const sourceUrlGroups = new Map();
for (const [uid, entry] of entries) {
  const plot = entry?.plot || {};
  if (plot.verified !== true || plot.sourceTier !== 'official-original') continue;
  let canonical = '';
  try {
    const url = new URL(String(plot.sourceUrl || ''));
    if (url.protocol !== 'https:' || url.username || url.password || url.port) continue;
    url.hash = '';
    url.search = '';
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    url.pathname = url.pathname.replace(/\/+$/, '');
    canonical = url.href;
  } catch {}
  if (!canonical) continue;
  const identity = 'work:' + [
    normalize(entry?.title), Number(entry?.year), entry?.kind
  ].join('|');
  const group = sourceUrlGroups.get(canonical) || [];
  group.push({ uid, identity });
  sourceUrlGroups.set(canonical, group);
}
const crossWorkSharedSourceUrlUids = new Set();
for (const group of sourceUrlGroups.values()) {
  if (new Set(group.map(item => item.identity)).size < 2) continue;
  for (const item of group) crossWorkSharedSourceUrlUids.add(item.uid);
}
for (const item of inspected) {
  if (crossWorkSharedSourceUrlUids.has(item.uid)) {
    item.issues.push('cross-work-shared-official-source-url');
  }
}
const verified = inspected.filter(item => item.verified);
const review = entries.filter(([, entry]) => entry?.plot?.verified === true &&
  entry?.plot?.qualityReviewRequired === true).length;
const missing = entries.length - verified.length - review;
const verifiedDefects = inspected.filter(item => item.verified && item.issues.length);
const issueCounts = {};
for (const item of inspected) {
  for (const issue of item.issues) issueCounts[issue] = (issueCounts[issue] || 0) + 1;
}
const sourceCounts = {};
const bands = { excellent: 0, strong: 0, acceptable: 0, needsAttention: 0 };
for (const item of inspected) {
  sourceCounts[item.sourceClass] = (sourceCounts[item.sourceClass] || 0) + 1;
  if (item.score >= 90) bands.excellent++;
  else if (item.score >= 80) bands.strong++;
  else if (item.score >= 70) bands.acceptable++;
  else bands.needsAttention++;
}
const weakestVerified = verified
  .filter(item => item.score < 80)
  .sort((a, b) => a.score - b.score || a.title.localeCompare(b.title))
  .slice(0, 20)
  .map(({ uid, title, year, source, sourceClass, score, chars }) =>
    ({ uid, title, year, source, sourceClass, score, chars }));

const report = {
  generatedAt: new Date().toISOString(),
  total: entries.length,
  verified: verified.length,
  review,
  missing,
  coveragePercent: Number((verified.length / Math.max(1, entries.length) * 100).toFixed(2)),
  scoreBands: bands,
  sourceClasses: sourceCounts,
  issueCounts,
  verifiedDefectCount: verifiedDefects.length,
  verifiedDefectSamples: verifiedDefects.slice(0, 20).map(item => ({
    uid: item.uid, title: item.title, year: item.year, issues: item.issues
  })),
  weakestVerified
};

console.log('CINÉMA ARCHIVE all-story quality review');
console.log(JSON.stringify(report, null, 2));
if (process.argv.includes('--strict-verified') && verifiedDefects.length) {
  throw new Error('Refusing to accept a verified story with high-confidence editorial or identity defects.');
}
