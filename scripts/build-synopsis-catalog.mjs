import { readFile, writeFile, appendFile, mkdir, rename, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = path.join(ROOT, "assets/js/data.js");
const POSTER_MANIFEST_PATH = path.join(ROOT, "assets/data/posters.json");
const OUT_PATH = path.join(ROOT, "assets/data/synopsis-catalog.json");
const STORY_AUDIT_PATH = path.join(ROOT, "assets/data/synopsis-audit.json");
const OFFICIAL_SOURCE_AUDIT_PATH = path.join(ROOT, "assets/data/official-source-audit.json");
const CURATED_DETAILS_PATH = path.join(ROOT, "assets/data/synopsis-curated-overrides.json");
const STORY_REPAIR_BASELINE_PATH = path.join(ROOT, "assets/data/synopsis-story-repair-baseline.json");
const CHECKPOINT_PATH = path.join(ROOT, ".github/cache/synopsis-catalog-checkpoint.json");
const CHECKPOINT_SCHEMA_VERSION = 1;
const CHECKPOINT_PIPELINE_VERSION = "2026-12-quality-v13-checkpoint-v34-targeted-resume";
const CHECKPOINT_BATCH_SIZE = Math.max(10, Math.min(100, Number(process.env.SYNOPSIS_BATCH_SIZE) || 50));
const SCHEMA_VERSION = 1;
const WORKERS = Math.max(8, Math.min(16, Number(process.env.SYNOPSIS_WORKERS) || 12));
const REQUEST_TIMEOUT = 9000;
const IMDB_PAGE_INTERVAL_MS = 250;
const OFFICIAL_READER_INTERVAL_MS = Math.max(
  100, Math.min(300, Number(process.env.OFFICIAL_READER_INTERVAL_MS) || 150)
);
const OFFICIAL_READER_TIMEOUT_MS = Math.max(
  5000, Math.min(12000, Number(process.env.OFFICIAL_READER_TIMEOUT_MS) || 9000)
);
const OFFICIAL_READER_MAX_PER_WORK = Math.max(
  1, Math.min(3, Number(process.env.OFFICIAL_READER_MAX_PER_WORK) || 3)
);
const OFFICIAL_PAGE_MAX_BYTES = Math.max(
  256 * 1024, Math.min(1024 * 1024, Number(process.env.OFFICIAL_PAGE_MAX_BYTES) || 512 * 1024)
);
const OFFICIAL_READER_MAX_BYTES = Math.max(
  64 * 1024, Math.min(256 * 1024, Number(process.env.OFFICIAL_READER_MAX_BYTES) || 180 * 1024)
);
const OFFICIAL_ARCHIVE_TIMEOUT_MS = Math.max(
  3500, Math.min(7000, Number(process.env.OFFICIAL_ARCHIVE_TIMEOUT_MS) || 5000)
);
const OFFICIAL_ARCHIVE_INTERVAL_MS = Math.max(
  150, Math.min(600, Number(process.env.OFFICIAL_ARCHIVE_INTERVAL_MS) || 250)
);
const SUCCESS_TTL = 30 * 864e5;
const RETRY_TTL = 3 * 864e5;
const AWARDS_REFRESH_TTL = 90 * 864e5;
const DATA_PIPELINE_VERSION = "2026-12-quality-v13-global-original-source-priority-and-search";
const WIKIDATA_DETAILS_BATCH_SIZE = 24;
const WIKIDATA_DETAILS_VERSION = 7;
const TMDB_BASE = "https://api.themoviedb.org/3";
const AWARDDB_BASE = "https://awarddb.com/api/v1/";
const OSCARBASE_BASE = "https://api.oscarbase.com/api/";
const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";
const WIKIDATA_DETAILS_SPARQL = "https://query-next.wikidata.org/sparql";
const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
const WIKIDATA_BATCH_SIZE = 24;
const WIKIDATA_AWARDS_VERSION = 5;
const AWARDS_DATA_VERSION = 5;
const AWARDS_ONLY_REFRESH = process.argv.includes("--refresh-awards-only");
const STORY_ONLY_MODE = process.argv.includes("--story-only");
const REUSE_SAVED_OFFICIAL_SOURCES_ONLY = process.argv.includes("--reuse-saved-official-sources-only");
const DISCOVER_RIGHTSHOLDER_SOURCES_ONLY = process.argv.includes("--discover-rightsholder-sites-only");
const RETRY_SKIPPED_OFFICIAL_READERS_ONLY = process.argv.includes("--retry-skipped-official-readers-only");
const ONLY_UID = String(process.argv.find(argument => argument.startsWith("--only-uid="))?.slice("--only-uid=".length) || "").trim();
const ONLY_UIDS = new Set([
  ...(ONLY_UID ? [ONLY_UID] : []),
  ...String(process.argv.find(argument => argument.startsWith("--only-uids="))?.slice("--only-uids=".length) || "")
    .split(",").map(value => value.trim()).filter(Boolean)
]);
const HAS_TARGET_UIDS = ONLY_UIDS.size > 0;
const now = Date.now();
let tvmazeNextAt = 0;
let awardDbNextAt = 0;
let oscarBaseNextAt = 0;
let wikidataNextAt = 0;
let translationNextAt = 0;
// Optional Actions secrets: MYMEMORY_EMAIL raises translation budgets; TMDB_API_KEY enables TMDB metadata enrichment.
const MYMEMORY_EMAIL = String(process.env.MYMEMORY_EMAIL || "").trim();
const MYMEMORY_DAILY_CHAR_BUDGET = MYMEMORY_EMAIL ? 45000 : 4500;
const MYMEMORY_RUN_CHAR_BUDGET = MYMEMORY_EMAIL ? 20000 : 4000;
let myMemoryCharsUsed = 0;
let myMemoryRunCharsUsed = 0;
let completed = 0;
const requestMemo = new Map();
const tvmazeMemo = new Map();
const awardDbMemo = new Map();
const oscarBaseMemo = new Map();
const wikidataMemo = new Map();
const wikidataRowsByImdb = new Map();
const wikidataCheckedIds = new Set();
const wikidataDetailsByImdb = new Map();
const wikidataStoryEntityByUid = new Map();
let wikidataDetailsNextAt = 0;
let wikidataApiNextAt = 0;
let imdbPageNextAt = 0;
const imdbPageMemo = new Map();
const officialPageMemo = new Map();
const officialPageNextAtByHost = new Map();
const officialArchiveMemo = new Map();
let officialArchiveNextAt = 0;
const wikidataWikipediaPagesByUid = new Map();
let wikipediaNextAt = 0;
const OFFICIAL_SEARCH_INTERVAL_MS = Math.max(
  160, Math.min(450, Number(process.env.OFFICIAL_SEARCH_INTERVAL_MS) || 200)
);
// Search result pages are metadata, not bulk content. Cap transferred bytes
// while streaming so a malformed search response cannot download megabytes.
const OFFICIAL_SEARCH_MAX_BYTES = Math.max(
  128 * 1024, Math.min(768 * 1024, Number(process.env.OFFICIAL_SEARCH_MAX_BYTES) || 256 * 1024)
);
let officialSearchNextAt = 0;
const officialSearchMemo = new Map();
let officialReaderNextAt = 0;

const NON_PLOT_SENTENCE = /\b(soundtrack|film score|original score|musical score|theme song|track listing|music supervisor|orchestral score|sound design)\b|\b(?:music|score) (?:for|in) the (?:film|movie|series)\b|\b(?:music|score|soundtrack) (?:was|is|has been) (?:composed|written|recorded|produced|released|performed|created|featured)\b|\b(?:composed|written|recorded|performed|produced) by [A-Z]\b|\b(album|soundtrack) (?:was|is|has been) released\b|\b(?:music|score) by [A-Z][\w-]+\b|\b(?:songs?) (?:were|are|was|is) (?:written|performed|recorded|released)\b/i;
const EN_STORY_SIGNAL = /\b(follows?|cent(?:er|re)s? on|focuses? on|tells? the story|story of|story behind|is about|is forced to|must\s+\w+|tries? to|attempts? to|sets? out to|embarks? on|struggles? (?:to|with)|seeks? to|investigates?|investigation(?:s)?|uncovers?|finds? (?:himself|herself|themselves)|becomes? involved|is drawn into|is caught up|transports? (?:us )?to|yearns? to|assumes? (?:the )?identity|takes? (?:on )?(?:the )?identity|takes? place|revolves? around|depicts?|portrays?|chronicles?|explores?|adventures?|fights?|battles?|protects?|defends?|confronts?|confront|pursues?|is hunted by|hunted by|the lives? of|the adventures? of|unfolds?|returns? to|escapes?|survives?|journey|mission|mystery|quest|family|alongside|in order to|set in)\b/i;
const EN_ADDITIONAL_STORY_SIGNAL = /\b(?:spend(?:s|ing)?|solv(?:e|es|ed|ing)|commit(?:s|ted|ting)?|fall(?:s|en|ing)?|awaken(?:s|ed|ing)?|wake(?:s|d|ing)?|gain(?:s|ed|ing)?|grant(?:s|ed|ing)?|dedicat(?:e|es|ed|ing)|struck|is given|receives? (?:the )?(?:power|ability)|uses? (?:his|her|their|newfound) (?:power|powers|ability))\b/i;
const EN_SPOILER_CUES = /\b(eventually|ultimately|in the end|by the end|in the finale|series finale|final battle|final confrontation|it is revealed|is revealed to be|reveals that|turns out to be|it turns out|discovers that|finds out that|learns that|uncovers (?:a|the) secret|the truth about|the killer is|the murderer is|the identity of the|is actually|secretly working|secretly|dies|is killed|gets killed|is murdered|is betrayed|sacrifices himself|sacrifices herself|ends with|ending with|the twist is|plot twist|is responsible for|following the murder of|after killing|his true identity|her true identity|(?:in|during|by|from) the (?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) season|season (?:2|3|4|5|6|7|8|9|10|two|three|four|five|six|seven|eight|nine|ten))\b/i;
const AR_SPOILER_CUES = /(في النهاية|في نهاية المطاف|في الختام|في الحلقة الأخيرة|في الموسم الأخير|في الموسم (?:الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)|خلال الموسم (?:الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)|الموسم (?:الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)|المعركة الأخيرة|المواجهة الأخيرة|النهاية الصادمة|يكشف في النهاية|تكشف في النهاية|يتضح أن|يتبين أن|تكشف الحقيقة|يُكشف أن|يتم الكشف عن|ثم يكتشف|ثم تكتشف|يكتشف(?:ون|ان|ت)?\s+(?:أن|ان|سرًا|سر|حقيقة|مفاجأة|خيانة|هويته|هويتها)|تكتشف(?:ون|ان|ت)?\s+(?:أن|ان|سرًا|سر|حقيقة|مفاجأة|خيانة|هويته|هويتها)|يموت|تَموت|يُقتل|تُقتل|يُغتال|تُغتال|يخون|تخون|ينتهي الأمر|تنتهي القصة|في الحقيقة هو|في الحقيقة هي|يتضح لاحقًا|يتبين لاحقًا|لاحقًا يكتشف|لاحقاً يكتشف)/i;
const AR_STORY_SIGNAL = /(تدور(?:\s+أحداث)?|تتمحور|يركز|تركز|يتابع|يتتبع|يروي|تروي|يرصد|يتناول|يحكي|تحكي|يسعى|تسعى|يواجه|تواجه|يخوض|تخوض|يكافح|تكافح|يحارب|تحارب|يقاتل|تقاتل|يبدأ|تبدأ|ينطلق|تنطلق|يقع|تقع أحداث|تجد|يجد|يحاول|تحاول|يكتشف|تكتشف|يعيش|تعيش|يعمل|تعمل|يتورط|تتورط|يُجبر|تُجبر|يجبر|يبحث|تبحث|يحمي|تحمي|ينتقل|تنتقل|يسافر|تسافر|يعود|تعود|ينتقم|تنتقم|تتبع|تدور حول|تدور في|تروي قصة|يحكي قصة|يتوقف|تتوقف|توقفوا|تم\s+اختطاف|يتم\s+اختطاف|اختطف|يختطف|تختطف|يحبس|تحبس|يتظاهر|تتظاهر|يراهن|راهنت|يتجول|يتنبأ|يغامر|يتسبب|يكشف|تكشف|يتسابق|تتسابق|يريد|تريد|يفضل|تفضل|يأتي|تأتي|يعثر|يعثرون|يجتمع|تجتمع|يتبادل|تتبادل|يظهر|تظهر|يسلط\s+الضوء|يستقل|تستقل|انضم|ينضم|يتم\s+تعيين|تم\s+تعيين|يتم\s+احتجاز|تم\s+احتجاز|يُحكم|يحكم|يُتهم|يُسحب|يتم\s+سحب|يشرع|تشرع|تتغير|يُرسل|ترسل|يُجند|يتولى|تمتد|يمتد|يتبع|تتبع|يُختطف|تُختطف|يجب\s+على|يجب\s+أن|يحضر|تحضر|يتشابك|تتشابك|يصور|تصور|يُكلّف|يكلف|يسلّم|يسلم|يعرض|يقترب|تقترب|يدرك|تدرك|يتحد|تتحد)/i;
const AR_ADDITIONAL_STORY_SIGNAL = /(يلتقي|تلتقي|ينضم|تنضم|يضطر|تضطر|يقرر|تقرر|يستيقظ|تستيقظ|يجد نفسه|تجد نفسها|يُكلف|يكلف|تُكلف|تكلف|يتعين عليه|يتعين عليها|يتوجب عليه|يتوجب عليها|يختفي|تختفي|يلاحق|تلاحق|يطارد|تطارد|يستعين|تستعين|يتلقى|تتلقى|يستقبل|تستقبل|يقود|تقود|ينقذ|تنقذ|يدخل|تدخل|يخرج|تخرج|يتعرض|تتعرض|يحصل على|تحصل على|يصبح|تصبح|يمتلك|تمتلك|يملك|تملك|يُرسل|ترسل|يعود|تعود|يكتسب|تكتسب|يكتشف نفسه|تكتشف نفسها|ينطلق في|تنطلق في|يبدأ في|تبدأ في|يتحول|تتحول|يواجه|تواجه|يتعاون|تتعاون|يتعقب|تتعقب|يختار|تختار|يفقد|تفقد|يخسر|تخسر|يهرب|تهرب|ينجو|تنجو|يواجه ماضيه|تواجه ماضيها|يتحدى|تتحدى|يعمل على|تعمل على|يسعى إلى|تسعى إلى|يسعى وراء|تسعى وراء|يعثر على|تعثر على|يشتبه|تشتبه|يصارع|تصارع|تتشابك|تتقاطع|تتغير حياته|تنقلب حياتها|تجبره|يدفعه|تقوده|تدفعها|يتولى|تتولى|يشارك|تشارك|يرافق|ترافق|يؤسس|تؤسس|يستكشف|تستكشف|يكتشف أن|تكتشف أن|يشرع في|تشرع في)/i;
const EN_STRONG_STORY_SIGNAL = /\b(follows?|focuses? on|tells? the story|story of|is about|is forced to|must\s+\w+|tries? to|attempts? to|sets? out to|embarks? on|struggles? (?:to|with)|seeks? to|investigates?|uncovers?|finds? (?:himself|herself|themselves)|becomes? involved|is drawn into|is caught up|yearns? to|assumes? (?:the )?identity|takes? (?:on )?(?:the )?identity|adventures?|fights?|battles?|protects?|defends?|confronts?|pursues?|is hunted by|hunted by|escapes?|survives?|journey|mission|mystery|quest|returns? to|amasses?|pursues?|transports? (?:us )?to|dreams? of)\b/i;
const AR_STRONG_STORY_SIGNAL = /(يتابع|تتابع|يتتبع|تتتبع|يتبع|تتبع|يركز|تركز|يسعى|تسعى|يواجه|تواجه|يخوض|تخوض|يكافح|تكافح|يحارب|تحارب|يقاتل|تقاتل|يحاول|تحاول|يكتشف|تكتشف|يتورط|تتورط|يُجبر|تُجبر|يجبر|تجبر|يبحث|تبحث|يحمي|تحمي|ينتقل|تنتقل|يسافر|تسافر|ينتقم|تنتقم|يتنازل|تتنازل|يلتقي|تلتقي|ينضم|تنضم|يضطر|تضطر|يقرر|تقرر|يستيقظ|تستيقظ|يجد نفسه|تجد نفسها|يتعين عليه|يتعين عليها|يختفي|تختفي|يلاحق|تلاحق|يطارد|تطارد|يستعين|تستعين|يتلقى|تتلقى|يقود|تقود|ينقذ|تنقذ|يدخل|تدخل|يخرج|تخرج|يتعرض|تتعرض|يحصل على|تحصل على|يصبح|تصبح|يتحول|تتحول|يكتسب|تكتسب|يمتلك|تمتلك|يملك|تملك|يُكلف|تُكلف|يكلف|تكلف|يُرسل|تُرسل|يرسل|ترسل|يكتشف نفسه|تكتشف نفسها|ينطلق في|تنطلق في|يبدأ في|تبدأ في|يتعاون|تتعاون|يتعقب|تتعقب|يختار|تختار|يفقد|تفقد|يخسر|تخسر|يهرب|تهرب|ينجو|تنجو|يتحدى|تتحدى|يعمل على|تعمل على|يسعى إلى|تسعى إلى|يسعى وراء|تسعى وراء|يعثر على|تعثر على|تشتبه|يشتبه|يصارع|تصارع|يتولى|تتولى|يشارك|تشارك|يرافق|ترافق|يؤسس|تؤسس|يستكشف|تستكشف|يشرع في|تشرع في|تتشابك|تتقاطع|تجبره|يدفعه|تقوده|تدفعها|يحل|تحل|يحاولان|تبحث عن|يبحث عن|يتوقف|تتوقف|توقفوا|تم\s+اختطاف|يتم\s+اختطاف|اختطف|يختطف|تختطف|يحبس|تحبس|يتظاهر|تتظاهر|يراهن|راهنت|يتجول|يتنبأ|يغامر|يتسبب|يكشف|تكشف|يتسابق|تتسابق|يريد|تريد|يفضل|تفضل|يأتي|تأتي|يعثر|يعثرون|يجتمع|تجتمع|يتبادل|تتبادل|يظهر|تظهر|انضم|ينضم|يتم\s+تعيين|تم\s+تعيين|يتم\s+احتجاز|تم\s+احتجاز|يُحكم|يحكم|يُتهم|يُسحب|يتم\s+سحب|يشرع|تشرع|يُرسل|ترسل|يُجند|يتولى|تمتد|يمتد|يُختطف|تُختطف|يجب\s+على|يجب\s+أن|يتعين\s+على|يتعين\s+عليه|يتعين\s+عليها|يحضر|تحضر|يتشابك|تتشابك|يصور|تصور|يسلّم|يسلم|يعرض|يقترب|تقترب|يدرك|تدرك|يتحد|تتحد)/i;
// Official-source Arabic synopses often use clear narrative framings
// ("تدور أحداث..." / "يتناول الفيلم..." / "يروي المسلسل...") that are not in
// the narrower action-only signal above. Accept these plot verbs without
// relaxing length, spoiler, metadata or setting-only checks.
const AR_OFFICIAL_STRONG_STORY_SIGNAL = /(تدور\s+(?:أحداث\s+)?(?:الفيلم|المسلسل|العمل|القصة|الأحداث)?\s*حول|تتمحور\s+(?:القصة|الأحداث|الحبكة)?\s*حول|يتناول|تتناول|يروي|تروي|يحكي|تحكي|يستكشف|تستكشف|يرصد|ترصد|يستعرض|تستعرض|يسرد|تسرد|يسلط\s+الضوء|تسلط\s+الضوء|يصور|تصور)/i;
const EN_METADATA_SENTENCE = /\b(?:is an? (?:american |british |canadian |french |german |japanese |south korean )?(?:television series|tv series|drama series|comedy series|miniseries)|is a film|is a movie|was created|created by|developed by|written by|directed by|produced by|starring|premiered|first aired|aired on|was released|was broadcast|debuted on|was renewed|was cancelled|was canceled|received positive reviews|the series stars|cast includes)\b/i;
const AR_METADATA_SENTENCE = /((?:يُعد|يعتبر|يُعتبر|هو|هي)\s+(?:فيلم|مسلسل)|هو مسلسل(?: تلفزيوني)?|هي سلسلة تلفزيونية|فيلم(?: سينمائي)? أمريكي|مسلسل دراما|مسلسل كوميدي|من إنشاء|من تأليف|من إخراج|من بطولة|من إنتاج|أخرجه|أخرجته|كتبه|كتبته|ابتكره|ابتكرتها|أنشأه|أنشأتها|طورته|طورتها|المسلسل من|الفيلم من|عرض لأول مرة|عُرض لأول مرة|تم عرض (?:المسلسل|الفيلم)|أُصدر الفيلم|أعلنت .* تجديد|تم تجديد (?:المسلسل|العمل)|تلقى (?:المسلسل|الفيلم|العمل) مراجعات|حصل (?:المسلسل|الفيلم|العمل) على|الموسم الأول المكون من|الحلقات العشر|الحلقات التسع|قامت شركة .* بإنتاج|تولت شركة .* إنتاج|إيرادات|عائدات|شباك\s+التذاكر|ميزانية|جوائز|جائزة|ترشيح(?:ات)?|النقاد|النقّاد|نقد(?:ي|ية)?|مراجعات?|تقييمات?|استقبال\s+نقدي|نجاح\s+تجاري)/iu;
const AR_STORY_METADATA_CUES = /(?:إيرادات|عائدات|شباك\s+التذاكر|ميزانية|جوائز|جائزة|ترشيح(?:ات)?|الترشيحات|النقاد|النقّاد|نقد(?:ي|ية)?|مراجعات?|تقييمات?|استقبال\s+نقدي|استقبال\s+جماهيري|ردود\s+الفعل\s+(?:الإيجابية|السلبية)|ردود\s+الفعل\s+من\s+النقاد|نجاح\s+تجاري|نجاحًا\s+تجاريًا|نجاحا\s+تجاريا|التجديد\s+المبكر|تم\s+تجديد|جدد(?:ت)?\s+(?:المسلسل|العمل|الفيلم)|فاز(?:ت)?\s+.{0,70}(?:بجائزة|جوائز)|حصل(?:ت)?\s+على\s+.{0,60}(?:جائزة|جوائز)|نال(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|رُشح(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|ترشح(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|حصد(?:ت)?\s+.{0,60}(?:جائزة|جوائز)|يتشارك\s+استمرارية\s+الأحداث|كان\s+أول\s+مسلسلات|أنتجته\s+تلفزيون|الموسم\s+.{0,25}(?:يتكون|مكون)\s+من\s+\d+\s+حلقات|حقق\s+(?:الفيلم|المسلسل|العمل)\s+.{0,70}(?:\d|مليون|مليار|دولار|يورو|جنيه)|حققت\s+(?:الفيلم|المسلسل|العمل)\s+.{0,70}(?:\d|مليون|مليار|دولار|يورو|جنيه))/iu;
const AR_RELEASE_METADATA_CUES = /(?:عُرض\s+(?:الفيلم|الفلم|المسلسل|العمل|فيلم|مسلسل)?\s*لأول\s+مرة|عرض\s+(?:الفيلم|الفلم|المسلسل|العمل|فيلم|مسلسل)?\s*لأول\s+مرة|تم\s+عرض\s+.{1,70}\s+لأول\s+مرة|بدأ\s+(?:بث|عرض)\s+(?:المسلسل|الفيلم|العمل)|بُث\s+(?:المسلسل|الفيلم|العمل)|تم\s+تجديد|التجديد\s+المبكر|في\s+\d{1,2}\s+\w+\s+\d{4}.{0,60}(?:تجديد|إطلاق|عرض|بث)|تم\s+عرض(?:ه)?(?:\s+(?:الفيلم|المسلسل|العمل|فيلم|مسلسل))?\s+(?:(?:أيضًا|عالميًا)\s+)?في\s+(?:مهرجان|دور\s+العرض|الولايات\s+المتحدة|المملكة\s+المتحدة|نتفليكس|Netflix)|تم\s+عرضه\s+(?:رقميًا|على)\s+(?:نتفليكس|Netflix)|(?:أُصدر|صدر|صدرت)\s+(?:الفيلم|الفلم|المسلسل|العمل|فيلم|مسلسل|الموسم|جميع\s+حلقات)\s+(?:في|على|بال)|تم\s+إصدار\s+.{1,70}\s+(?:في|على)|تم\s+إصدار\s+.{1,70}\s+(?:في|على)\s+(?:نتفليكس|Netflix|Amazon|Prime|الولايات\s+المتحدة|المملكة\s+المتحدة|دور\s+العرض)|أصدرت\s+(?:شركة\s+)?(?:نتفليكس|Netflix|Sony|أمازون)\s+(?:الفيلم|المسلسل)|أصدرت\s+(?:الفيلم|المسلسل|العمل)\s+(?:في|على|باسم)|أُصدر\s+(?:الفيلم|المسلسل|العمل)\s+(?:في|على)|تم\s+إصداره\s+(?:لأول\s+مرة|في|على|بال)|صدر\s+(?:على|في)\s+الولايات\s+المتحدة\s+في\s+\d{1,2}|تم\s+طرح(?:ه)?\s+(?:في\s+دور\s+العرض|على\s+نتفليكس|في\s+الولايات\s+المتحدة)|بدأ\s+عرض\s+(?:الفيلم|المسلسل|العمل|فيلم|مسلسل)|العرض\s+الأول\s+(?:للفيلم|للمسلسل|للعمل)|قبل\s+العرض\s+الأول|صدر\s+في\s+دور\s+العرض)/iu;
const AR_BIOGRAPHY_CUES = /(وُلِد|ولد في|ولدت في|من مواليد|توفي في|مسيرته الفنية|حياته المهنية|ممثلة أمريكية|ممثل أمريكي|مخرج أمريكي|مخرجة أمريكية|كاتب أمريكي|مغني أمريكي)/i;

const CURATED_OFFICIAL_STORIES = [
  {
    titles: ["These Final Hours"],
    year: 2013,
    kind: "movie",
    imdbId: "tt2268458",
    source: "Screen Australia",
    sourceUrl: "https://www.screenaustralia.gov.au/screen-guide/these-final-hours-29347/",
    text: "تدور أحداث الفيلم في الساعات الأخيرة قبل كارثة كونية تهدد بإنهاء الحياة على الأرض، حيث يتجه جيمس إلى احتفال صاخب هربًا من مواجهة مصيره. وخلال طريقه يلتقي بالطفلة روز التي تبحث عن والدها، فيجد نفسه أمام مسؤولية لم يكن مستعدًا لها. ومع تصاعد الفوضى من حولهما، يضطر إلى إعادة النظر في اختياراته وما تبقى من إنسانيته، بينما يحاول مساعدتها في الوصول إلى عائلتها."
  },
  {
    titles: ["Bodyguard", "The Bodyguard"],
    year: 2018,
    kind: "series",
    imdbId: "tt7493974",
    source: "World Productions",
    sourceUrl: "https://www.world-productions.com/productions/bodyguard",
    text: "يتابع المسلسل ديفيد باد، جنديًا سابقًا يعمل ضابط حماية متخصصًا في شرطة لندن بعد عودته من الخدمة العسكرية. يُكلَّف بتأمين وزيرة الداخلية جوليا مونتاغ، وهي سياسية تختلف مواقفها جذريًا عن قناعاته. ومع تزايد التهديدات الأمنية والضغوط السياسية، يجد نفسه ممزقًا بين واجبه المهني وموقفه الشخصي، وتصبح مهمته اختبارًا لثقته بنفسه وبمن يفترض أن يحميهم."
  },
  {
    titles: ["Scam 1992", "Scam 1992: The Harshad Mehta Story"],
    year: 2020,
    kind: "series",
    imdbId: "tt12392504",
    source: "SonyLIV",
    sourceUrl: "https://www.sonyliv.com/shows/scam-1992-the-harshad-mehta-story-1500001077",
    text: "يتابع المسلسل صعود هارشاد ميهتا، سمسار الأسهم الذي يسعى إلى بناء نفوذ واسع داخل سوق المال في بومباي خلال الثمانينيات والتسعينيات. ومع اتساع معاملاته ولفت أنظار الصحفية سوشيتا دلال، تبدأ تحقيقات تكشف خيوطًا مقلقة في عالم البورصة والدوائر المالية. تتشابك طموحات هارشاد مع مصالح مؤسسات وأشخاص كثيرين، بينما يواجه السوق الهندي تداعيات تكشف هشاشة منظومته."
  },
  {
    titles: ["Monster: The Jeffrey Dahmer Story"],
    year: 2022,
    kind: "series",
    imdbId: "tt13207736",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81287562",
    text: "يتتبع المسلسل جرائم جيفري دامر وما تركته من آثار على الضحايا وعائلاتهم والمجتمعات التي تضررت من أفعاله. ولا يقتصر السرد على متابعة القضية، بل يسلط الضوء على إخفاقات مؤسساتية وتحيزات في التعامل مع البلاغات، وهي عوامل سمحت باستمرار الخطر فترة طويلة. وبين مسار التحقيقات وأصوات من جرى تهميشهم، يواجه المشاهد الجانب الإنساني والاجتماعي لقضية جنائية هزت المجتمع الأمريكي."
  },
  {
    titles: ["The Blue Caftan"],
    year: 2022,
    kind: "movie",
    imdbId: "tt17679584",
    source: "Festival de Cannes",
    sourceUrl: "https://www.festival-cannes.com/en/f/le-bleu-du-caftan/",
    text: "تدور أحداث الفيلم حول حليم ومينة، زوجين يديران متجرًا تقليديًا لصناعة القفاطين في مدينة سلا المغربية. يحاول حليم الحفاظ على الحرفة الدقيقة التي يتقنها، بينما يجمعه بزوجته تاريخ طويل من المودة والأسرار. وعندما تنضم متدربة شابة إلى المتجر وتتعرض مينة لوعكة صحية، تتغير موازين الحياة اليومية في المكان، ويواجه الثلاثة مشاعر ومخاوف ظلت مؤجلة."
  }

  ,
  {
    titles: ["Mishima: A Life in Four Chapters"],
    year: 1985,
    kind: "movie",
    imdbId: "tt0089603",
    source: "The Criterion Collection",
    sourceUrl: "https://www.criterion.com/films/588",
    text: "يتتبع الفيلم حياة الكاتب الياباني يوكيو ميشيما عبر مسارات تتقاطع بين طفولته وتكوينه الأدبي ويومه الأخير. وبين ذكريات الأسرة والمدرسة ومشاهد مستوحاة من رواياته، يستكشف العمل التوتر بين الفن والهوية والمجتمع، ويرسم صورة لشخصية تحاول التوفيق بين أفكارها ومكانتها العامة وما تتطلع إلى أن تكونه."
  },
  {
    titles: ["Romanzo Criminale"],
    year: 2008,
    kind: "series",
    imdbId: "",
    source: "Cattleya",
    sourceUrl: "https://www.cattleya.it/romanzo-criminale-1/",
    text: "يتابع المسلسل نشأة عصابة إجرامية في روما أواخر السبعينيات، حين يحاول ليبانو تحويل مجموعته الصغيرة إلى قوة تفرض نفوذها على المدينة. ولتحقيق ذلك، يسعى إلى جمع رجال يثق بهم وتوفير المال والسلاح، ثم يلتقي فريدو وعصابته التي تبحث بدورها عن فرصة للصعود. ومع اتساع الطموحات، تتشابك التحالفات والمصالح والصراعات داخل عالم الجريمة."
  },
  {
    titles: ["Micmacs"],
    year: 2009,
    kind: "movie",
    imdbId: "tt1149361",
    source: "Sony Pictures Entertainment",
    sourceUrl: "https://www.sonypictures.com/movies/micmacs",
    text: "تتغير حياة بازيل بعد إصابته برصاصة تستقر في رأسه، فيفقد عمله ومكانه ويجد نفسه بلا مأوى. سرعان ما يستقبله فريق غريب من جامعي الخردة، لكل فرد منهم مهارة مختلفة وخيال واسع. وعندما يتعرف بازيل على علامتي شركتين لصناعة السلاح تسببتا في مآسيه، يقرر الاستعانة بأصدقائه لوضع خطة غير مألوفة لمواجهتهما."
  },
  {
    titles: ["The Missing"],
    year: 2014,
    kind: "series",
    imdbId: "tt3877200",
    source: "New Pictures",
    sourceUrl: "https://www.newpictures.co.uk/shows/the-missing/",
    text: "تدور أحداث المسلسل حول اختفاء الطفل أوليفر خلال عطلة عائلية في فرنسا، بعدما يفقد والده توني أثره وسط حشد من الناس. تمر السنوات من دون أن يظهر الطفل، وتتغير حياة والديه وتنهار علاقتهما الزوجية، لكن توني يرفض التخلي عن البحث. وعندما يعثر على أدلة جديدة، يتعاون مع المحقق الفرنسي جوليان بابتست لإعادة فتح القضية ومحاولة الوصول إلى ما حدث."
  },
  {
    titles: ["Deutschland 83"],
    year: 2015,
    kind: "series",
    imdbId: "tt4445154",
    source: "UFA Fiction",
    sourceUrl: "https://www.ufa.de/en/productions/deutschland83",
    text: "يتابع المسلسل مارتن راوخ، شابًا من ألمانيا الشرقية ترسله أجهزة ستازي متخفيًا إلى ألمانيا الغربية خلال عام 1983. يعيش مارتن بهوية جديدة داخل بيئة عسكرية وسياسية لا يعرفها، ويحاول جمع معلومات عن تحركات حلف الناتو مع الحفاظ على غطائه. وبين الاحتجاجات الشعبية والمناورات العسكرية وسباق القوى الكبرى، يجد نفسه عالقًا بين ولائه وضميره والعلاقات التي تتكون حوله."
  },
  {
    titles: ["Steve Jobs"],
    year: 2015,
    kind: "movie",
    imdbId: "tt2080374",
    source: "Legendary",
    sourceUrl: "https://www.legendary.com/film/steve-jobs/",
    text: "يتتبع الفيلم ستيف جوبز خلف كواليس ثلاث لحظات مفصلية في إطلاق منتجات أبل، وصولًا إلى تقديم جهاز آي ماك عام 1998. وبدلًا من سرد حياته من البداية إلى النهاية، يركز العمل على التحضيرات والحوارات الحادة التي تسبق كل عرض، وعلى علاقته بزملائه وأفراد أسرته. ومن خلال هذه اللقاءات، تظهر طموحاته الكبيرة والتوترات التي صاحبت محاولته تحويل أفكاره إلى واقع."
  },
  {
    titles: ["The Ridiculous 6"],
    year: 2015,
    kind: "movie",
    imdbId: "tt2479478",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/eg-en/title/80039517",
    text: "يخوض تومي ستوكبيرن، المعروف باسم وايت نايف، رحلة عبر الغرب الأمريكي بعدما يُختطف والده الخارج عن القانون. وخلال محاولته إنقاذه، يجتمع بخمسة إخوة لم يكن يعلم بوجودهم، فيجد نفسه وسط مغامرة مليئة بالمواقف الفوضوية والمواجهات مع الخارجين عن القانون. وبين الخلافات والطرائف، يحاول أفراد العائلة التعرف إلى بعضهم والعمل معًا للوصول إلى والدهم."
  },
  {
    titles: ["The Untamed"],
    year: 2016,
    kind: "movie",
    imdbId: "tt5265960",
    source: "Pimienta Films",
    sourceUrl: "https://www.pimientafilms.com/en/the-untamed/",
    text: "تتعقد حياة أليخاندرا وزوجها أنخيل في بلدة مكسيكية صغيرة، بينما يحاول شقيقها فابيان الحفاظ على توازن حياته وعمله. ويقلب ظهور امرأة غامضة تدعى فيرونيكا عالمهم رأسًا على عقب، إذ تقودهم إلى سر مرتبط بمخلوق غريب عُثر عليه بعد سقوط نيزك. ومع اقترابهم من هذا الكيان، تتداخل الرغبة والخوف والعلاقات العائلية في تجربة لا تشبه حياتهم السابقة."
  },
  {
    titles: ["Mirzapur"],
    year: 2018,
    kind: "series",
    imdbId: "tt6473300",
    source: "Prime Video",
    sourceUrl: "https://www.primevideo.com/detail/0TT4RZ9YEI2RTWHW7YVFYJCQMY",
    text: "يتابع المسلسل أكانداناند تريباثي، رجل الأعمال الثري الذي يدير إمبراطورية نفوذ وجريمة في مدينة ميرزابور، بينما يحاول ابنه مونّا أن يرث مكانته بالقوة. وبعد حادث يقع في حفل زفاف، تتقاطع طريق العائلة مع المحامي رامكانت بانديت وابنيه جودو وبابلو. وسرعان ما تتحول المواجهة إلى صراع على السلطة والمال والهيبة، في مدينة تحكمها المصالح وقواعد القوة."
  },
  {
    titles: ["Pen15"],
    year: 2019,
    kind: "series",
    imdbId: "tt8324422",
    source: "Hulu Press",
    sourceUrl: "https://press.hulu.com/shows/pen15/",
    text: "يعود المسلسل إلى عام 2000 ليتابع مايا وآنا، صديقتين في الثالثة عشرة من العمر تخوضان تجربة الصف السابع بكل ما فيها من ارتباك ورغبة في الانتماء. وبين المدرسة والعلاقات العائلية ومحاولات لفت انتباه الآخرين، تواجهان مواقف محرجة ومخاوف يومية تبدو ضخمة في نظرهما. ويقدم العمل مرحلة المراهقة من منظور شخصيتين تحاولان فهم نفسيهما والحفاظ على صداقتهما."
  },
  {
    titles: ["Quicksand"],
    year: 2019,
    kind: "series",
    imdbId: "tt7340738",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/80211703",
    text: "تجد مايا نوربرغ نفسها في قلب قضية جنائية بعد مأساة تهز مدرسة في إحدى ضواحي ستوكهولم الثرية، وتتحول من طالبة تبدو حياتها مستقرة إلى متهمة تقف أمام المحكمة. ومع تقدم التحقيقات، تعود الأحداث إلى علاقاتها بزملائها وبالشاب سيباستيان، وتتكشف صورة أكثر تعقيدًا لما جرى داخل المدرسة وخارجها. ويتابع المسلسل محاولتها فهم الاتهامات والظروف التي أوصلتها إلى هذا الموقف."
  },
  {
    titles: ["Red Notice"],
    year: 2021,
    kind: "movie",
    imdbId: "tt7991608",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81161626",
    text: "يتتبع الفيلم جون هارتلي، خبيرًا في تحليل سلوك المجرمين يعمل مع مكتب التحقيقات الفيدرالي لملاحقة أخطر لصوص الفن. وعندما تتقاطع مهمته مع عملية سرقة دولية، يجد نفسه مضطرًا إلى التعاون مع نولان بوث، أحد أشهر سارقي التحف، للوصول إلى اللصة المعروفة باسم الأسقف. وتنقل المطاردة الثلاثة بين بلدان ومواقع مختلفة، فيما تتبدل التحالفات باستمرار."
  },
  {
    titles: ["The Harder They Fall"],
    year: 2021,
    kind: "movie",
    imdbId: "tt10696784",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81077494",
    text: "عندما يعلم الخارج عن القانون نات لوف أن خصمه روفوس باك سيخرج من السجن، يجمع رفاقه من جديد ويبدأ رحلة للعثور عليه والثأر منه. ويستعين نات بحبيبته السابقة ماري وبعدد من رفاقه المعروفين بمهاراتهم في المواجهات، بينما يحيط بروفس باك فريق لا يقل خطورة. ويتجه الطرفان إلى مواجهة بين عصابتين لكل منهما حساباتها وطريقتها في فرض السيطرة."
  },
  {
    titles: ["Wrath of Man"],
    year: 2021,
    kind: "movie",
    imdbId: "tt11083552",
    source: "Miramax",
    sourceUrl: "https://www.miramax.com/movie/wrath-of-man/",
    text: "يبدأ رجل غامض العمل حارسًا في شاحنة لنقل الأموال، لكنه يفاجئ زملاءه عندما يواجه محاولة سطو بمهارة ودقة لا يتوقعها أحد. وبينما يحاول الفريق فهم خلفيته وسبب قدراته غير العادية، يواصل الرجل أداء مهمته بهدوء ويخفي دوافعه الحقيقية. ومع تكرار المواجهات، تتضح أن وراء وجوده في هذا العمل حسابًا شخصيًا لم ينته بعد."
  },
  {
    titles: ["Blue Eye Samurai"],
    year: 2023,
    kind: "series",
    imdbId: "tt13309742",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/81144203",
    text: "تخوض ميزو، المحاربة صاحبة العينين الزرقاوين، رحلة انتقام في اليابان خلال عصر إيدو، متخفية في هيئة رجل كي تتمكن من التحرك في مجتمع يرفض المختلفين عنها. وتسعى إلى الوصول إلى أربعة رجال أجانب قد يرتبط أحدهم بماضيها، بينما تلتقي في طريقها برينغو صانع النودلز وتايغن والأميرة أكيمي. وبين المبارزات والتحالفات، تحاول ميزو الاقتراب من هدفها دون كشف هويتها."
  },
  {
    titles: ["Mrs. Davis"],
    year: 2023,
    kind: "series",
    imdbId: "tt14759574",
    source: "Peacock",
    sourceUrl: "https://www.peacocktv.com/watch-online/tv/mrs.-davis/5074205589847182112",
    text: "تجد الراهبة سيمون نفسها في مواجهة نظام ذكاء اصطناعي قوي يعرف باسم السيدة ديفيس، بعدما يصبح تأثيره حاضرًا في حياة الناس حول العالم. وتدخل سيمون في رحلة غير مألوفة مع حبيبها السابق وايلي، الذي يحمل بدوره أسبابًا شخصية لمعارضة هذا النظام. وبين مواقف تجمع الخيال بالمغامرة، يحاول الاثنان الوصول إلى طريقة لإيقاف الذكاء الاصطناعي وفهم شبكة المصالح المحيطة به."
  },
  {
    titles: ["Special Ops: Lioness"],
    year: 2023,
    kind: "series",
    imdbId: "",
    source: "Paramount+",
    sourceUrl: "https://www.paramountplus.com/shows/lioness/",
    text: "تدير جو برنامجًا سريًا تابعًا لوكالة الاستخبارات الأمريكية يعتمد على عميلات يعملن متخفيات بالقرب من أهداف شديدة الخطورة. وتختار جندية المارينز كروز لتتسلل إلى دائرة قريبة من شخصية مرتبطة بتنظيم إرهابي، فتبدأ مرحلة تدريب ومهام تتطلب منها بناء ثقة لا يمكن أن تنهار. ومع تصاعد المخاطر، تحاول جو الموازنة بين متطلبات المهمة وحياتها العائلية، بينما تواجه كروز ضغوط هويتها الجديدة."
  },
  {
    titles: ["Talk to Me"],
    year: 2023,
    kind: "movie",
    imdbId: "tt23143392",
    source: "A24",
    sourceUrl: "https://a24films.com/films/talk-to-me",
    text: "يكتشف مجموعة من الأصدقاء يدًا محنطة تمنح من يلمسها فرصة لاستدعاء الأرواح والتواصل معها لفترة قصيرة. وسرعان ما تتحول التجربة إلى تحدٍّ ينتشر بينهم، ويبدأ كل منهم في طلب لحظات أكثر إثارة. لكن عندما يتجاوز أحدهم الحدود الآمنة للتجربة، تنفتح أبواب لقوى خارقة مخيفة، ويجد الأصدقاء أنفسهم أمام عواقب لم يكونوا مستعدين لها."
  },
  {
    titles: ["The Equalizer 3"],
    year: 2023,
    kind: "movie",
    imdbId: "tt17024450",
    source: "Sony Pictures Entertainment",
    sourceUrl: "https://www.sonypictures.com/movies/theequalizer3",
    text: "يحاول روبرت ماكول أن يبدأ حياة هادئة في جنوب إيطاليا بعدما ابتعد عن ماضيه العنيف، ويشعر للمرة الأولى بأنه وجد مكانًا يمكن أن ينتمي إليه. لكن عندما يكتشف أن أصدقاءه الجدد يعيشون تحت سيطرة زعماء جريمة محليين، يقرر التدخل لحمايتهم. ومع تصاعد التهديدات، يعود ماكول إلى مهاراته القديمة لمواجهة العصابة التي تفرض الخوف على البلدة."
  },
  {
    titles: ["The Night Agent"],
    year: 2023,
    kind: "series",
    imdbId: "tt13918776",
    source: "Netflix Tudum",
    sourceUrl: "https://www.netflix.com/tudum/articles/the-night-agent-release-date-cast-news",
    text: "يعمل بيتر ساذرلاند، عميل منخفض الرتبة في مكتب التحقيقات الفيدرالي، ليلًا على هاتف طوارئ في قبو البيت الأبيض مخصص لعملاء سريين نادرًا ما يطلبون المساعدة. وعندما يتلقى اتصالًا من روز لاركن، خبيرة الأمن السيبراني التي أصبحت في خطر، يجد نفسه مسؤولًا عن حمايتها. وسرعان ما يتورط الاثنان في مؤامرة سياسية تتجاوز حدود عملهما وتصل إلى أعلى دوائر السلطة."
  },
  {
    titles: ["Nosferatu"],
    year: 2024,
    kind: "movie",
    imdbId: "tt5040012",
    source: "Universal Pictures At Home",
    sourceUrl: "https://www.universalpicturesathome.com/movies/nosferatu",
    text: "يسافر توماس هوتر، وكيل العقارات، إلى ترانسيلفانيا لإتمام لقاء مع عميل غامض يدعى الكونت أورلوك. وبينما يبتعد عن منزله، تبدأ زوجته إيلين في رؤية كوابيس وصور مرعبة تزداد معها مشاعر القلق، وكأن قوة غير مفهومة تقترب منها. ومع اتساع أثر اللقاء الغريب، يجد الزوجان نفسيهما في مواجهة تهديد يتجاوز العالم الذي يعرفانه."
  },
  {
    titles: ["Uglies"],
    year: 2024,
    kind: "movie",
    imdbId: "tt13186604",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/eg-en/title/81002266",
    text: "تعيش تالي في مجتمع مستقبلي يفرض معايير موحدة للجمال، وينتظر المراهقون فيه إجراء عملية تجميل إلزامية عند بلوغ سن معينة. وبينما تستعد تالي لهذه الخطوة، تختفي صديقتها شاي بعد أن ترفض الخضوع للقواعد وتختار طريقًا مختلفًا. تقرر تالي البحث عنها، فتغادر البيئة التي اعتادت عليها وتبدأ في اكتشاف جوانب من المجتمع لم تكن تراها من قبل."
  },
  {
    titles: ["72 Hours"],
    year: 2026,
    kind: "movie",
    imdbId: "tt36304003",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/81715790",
    text: "يحاول جو، مدير إعلانات في الأربعين من عمره، إنقاذ مسيرته المهنية بعد فترة من التعثر. لكن رسالة جماعية تضيفه بالخطأ إلى مجموعة شباب يستعدون لحفل عزوبية صاخب في ميامي، فيقرر الانضمام إليهم بدل الانسحاب. وخلال عطلة تمتد لثلاثة أيام، يجد نفسه وسط مواقف متسارعة وصدامات بين جيلين مختلفين، بينما يحاول استغلال الفرصة لتغيير مسار حياته."
  }
  ,
  {
    titles: ["Kill Bill: Vol. 2", "Kill Bill Vol 2"],
    year: 2004,
    kind: "movie",
    imdbId: "tt0378194",
    source: "American Film Institute",
    sourceUrl: "https://watch.afi.com/movie/kill-bill-volume-2",
    text: "تواصل العروس رحلتها لتصفية الحساب مع أعضاء فرقة القتلة الذين شاركوا في الاعتداء عليها وتركها للموت. وبعد مواجهات متتالية تقترب خطوةً خطوة من بيل، الرجل الذي يقف في قلب ماضيها، بينما تستعين بمهاراتها القتالية القديمة وتواجه خصومًا يختبرون عزمها في طريقها إلى هدفها."
  },
  {
    titles: ["The Man from Earth"],
    year: 2007,
    kind: "movie",
    imdbId: "tt0756683",
    source: "The Man from Earth — Official Film Site",
    sourceUrl: "https://manfromearth.com/mfe/about/",
    text: "يتابع الفيلم جون أولدمان، أستاذ التاريخ الذي يقرر الاستقالة والرحيل من الجامعة دون تفسير مقنع لزملائه. وعندما يجتمع عدد منهم في منزله لوداعه، يطرح عليهم رواية غير مألوفة عن حياته، فتتحول الجلسة الودية إلى نقاش طويل يحاول فيه أصدقاؤه اختبار ما يقوله ومواجهة الأسئلة التي تثيرها حكايته."
  },
  {
    titles: ["Wilfred"],
    year: 2011,
    kind: "series",
    imdbId: "tt1703925",
    source: "FX Networks",
    sourceUrl: "https://www.fxnetworks.com/shows/wilfred/cast",
    text: "يركز المسلسل على رايان، شاب مضطرب يحاول التعامل مع حياته ومشكلاته اليومية، لكنه يرى كلب جارته جينا في هيئة رجل يرتدي بدلة كلب، بينما يراه الجميع كلبًا عاديًا. وتنشأ بينه وبين ويلفريد علاقة غريبة مليئة بالمواقف الساخرة، تدفعه إلى مواجهة مخاوفه وعلاقاته ونظرته إلى العالم."
  },
  {
    titles: ["The Skin I Live In"],
    year: 2011,
    kind: "movie",
    imdbId: "tt1189073",
    source: "Sony Pictures Entertainment",
    sourceUrl: "https://www.sonypictures.com/movies/theskinilivein",
    text: "يتابع الفيلم جراح التجميل روبرت ليدغارد، الذي يكرّس سنوات طويلة لتطوير جلد صناعي شديد المقاومة بعد مأساة شخصية تركت أثرًا عميقًا في حياته. ويجري تجاربه داخل منزله على شخص غامض يحتجزه بعيدًا عن الأنظار، بينما تتداخل العزلة والبحث العلمي والهوس بالسيطرة في علاقة تزداد توترًا مع اقتراب الحقيقة."
  },
  {
    titles: ["Enemy"],
    year: 2013,
    kind: "movie",
    imdbId: "tt2316411",
    source: "Rhombus Media",
    sourceUrl: "https://rhombusmedia.com/portfolio-item/enemy/",
    text: "يتابع الفيلم آدم، أستاذ التاريخ الذي يعيش حياة رتيبة، إلى أن يلمح ممثلًا في فيلم يشبهه بصورة غير مألوفة. يدفعه الفضول إلى البحث عن الرجل ومقابلته، لكن محاولة فهم هذا الشبه تقوده إلى علاقة مضطربة تتشابك فيها الهوية والغيرة والواقع، وتضع استقراره الشخصي وعلاقاته موضع اختبار."
  },
  {
    titles: ["Coherence"],
    year: 2013,
    kind: "movie",
    imdbId: "tt2866360",
    source: "American Film Institute",
    sourceUrl: "https://watch.afi.com/movie/coherence",
    text: "يجتمع ثمانية أصدقاء على العشاء في ليلة يمر فيها مذنب بالقرب من الأرض، لكن انقطاع الكهرباء ووقوع أحداث غير مألوفة يحولان السهرة إلى تجربة مربكة. ومع تزايد الظواهر التي يصعب تفسيرها، يبدأ الضيوف في التشكيك في الواقع المحيط بهم وفي قرارات بعضهم، بينما يحاولون فهم ما يحدث والعثور على طريق آمن."
  },
  {
    titles: ["One-Punch Man"],
    year: 2015,
    kind: "series",
    imdbId: "tt4508902",
    source: "VIZ Media",
    sourceUrl: "https://www.viz.com/opm",
    text: "يتابع العمل سايتاما، شابًا أصبح بطلًا خارقًا بعد تدريب قاسٍ جعله قادرًا على هزيمة معظم خصومه بلكمة واحدة. ورغم القوة الهائلة التي اكتسبها، يشعر بالملل لأنه لا يجد تحديًا حقيقيًا، إلى أن يلتقي بجينوس وينضم إلى جمعية الأبطال، حيث تتزايد التهديدات التي تواجه المدن وسكانها."
  },
  {
    titles: ["Me Before You"],
    year: 2016,
    kind: "movie",
    imdbId: "tt2674426",
    source: "LOT Entertainment / Warner Bros. Entertainment",
    sourceUrl: "https://entertainment.lot.com/me-before-you",
    text: "تبدأ لو كلارك رحلة جديدة عندما تقبل العمل مقدمةً للرعاية لدى ويل تراينور، الشاب الثري الذي تغيرت حياته بعد حادث تركه مشلولًا. تحاول لو، بطبيعتها المرحة، أن تكسر عزلته وتفتح أمامه تجارب مختلفة، بينما يتعرف كل منهما إلى عالم الآخر وتتغير نظرتهما إلى الحياة والعلاقات."
  },
  {
    titles: ["Castlevania"],
    year: 2017,
    kind: "series",
    imdbId: "tt6517102",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/80095241",
    text: "في والاشيا، يعلن أسقف فاسد غضب دراكولا على البشر بعد مأساة تمس حياته، فتتعرض المدن لهجمات مخلوقات مرعبة. ويجد صائد الوحوش تريفور بلمونت نفسه وسط مدينة مذعورة، حيث يوافق على مواجهة الخطر القديم ومساعدة من يحاولون حماية الناس، لتبدأ رحلة تجمع الرعب والفانتازيا والصراع مع قوى الظلام."
  },
  {
    titles: ["Forgotten"],
    year: 2017,
    kind: "movie",
    imdbId: "tt7057496",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/eg-en/title/80223050",
    text: "ينتقل جين سوك مع أسرته إلى منزل جديد، لكنه يعيش قلقًا متزايدًا بعد اختطاف أخيه الأكبر يو سوك أمام عينيه. وبعد عودة الأخ عقب تسعة عشر يومًا، يبدو مختلفًا ولا يتذكر ما جرى، فيبدأ جين سوك البحث عن تفسير للاختطاف والتغير الغامض، محاولًا التمييز بين ما يتذكره وما يحدث حوله."
  },
  {
    titles: ["The Post"],
    year: 2017,
    kind: "movie",
    imdbId: "tt6294822",
    source: "20th Century Studios",
    sourceUrl: "https://www.20thcenturystudios.com/movies/the-post",
    text: "يركز الفيلم على كاثرين غراهام، ناشرة صحيفة واشنطن بوست، والمحرر بن برادلي، وهما يواجهان قرارًا مهنيًا وسياسيًا بالغ الخطورة بشأن نشر وثائق سرية تكشف معلومات عن حرب فيتنام. وبين ضغوط الحكومة ومخاوف المؤسسة الصحفية، يحاول الاثنان حماية حق الجمهور في المعرفة والحفاظ على استقلال الصحافة، حتى مع احتمال خسارة مسيرتهما وحريتهما."
  },
  {
    titles: ["Twin Peaks"],
    year: 2017,
    kind: "series",
    imdbId: "tt4093826",
    source: "Paramount+ / Showtime",
    sourceUrl: "https://www.paramountplus.com/shows/twin-peaks-the-return/",
    text: "يتابع الموسم عودة عميل مكتب التحقيقات الفيدرالي ديل كوبر إلى عالم توين بيكس بعد مرور خمسة وعشرين عامًا على مقتل لورا بالمر. وبين البلدة الصغيرة وشخصيات جديدة وأماكن بعيدة، تتشابك التحقيقات والذكريات مع أسرار لم تختفِ بمرور الزمن، بينما يحاول كوبر فهم ما يربط الأحداث المتفرقة والعودة إلى المسار الذي بدأه قبل سنوات."
  },
  {
    titles: ["Riverdale"],
    year: 2017,
    kind: "series",
    imdbId: "tt5420376",
    source: "The CW Press",
    sourceUrl: "https://www.cwtvpr.com/the-cw/shows/riverdale/about/",
    text: "يتابع المسلسل مجموعة من المراهقين في بلدة ريفرديل الهادئة ظاهريًا، حيث يحاول آرتشي وأصدقاؤه استكمال حياتهم المدرسية والعائلية بينما تكشف الأحداث عن أسرار ومخاطر تخفيها البلدة. ومع اتساع دائرة الألغاز وتداخل علاقاتهم، يجد جغيد وبيتي وفيرونيكا أنفسهم أمام جانب مظلم لا يشبه الصورة المثالية التي يعرفها السكان."
  },
  {
    titles: ["The Favourite"],
    year: 2018,
    kind: "movie",
    imdbId: "tt5083738",
    source: "Searchlight Pictures",
    sourceUrl: "https://www.searchlightpictures.com/thefavourite",
    text: "تدور أحداث الفيلم في إنجلترا مطلع القرن الثامن عشر، حيث تتولى ليدي سارة التأثير في شؤون الحكم إلى جوار الملكة آن التي تعاني ضعفًا صحيًا وتقلبًا في المزاج. ويتغير توازن البلاط مع وصول الخادمة أبيغيل، التي تقترب من سارة وتبحث عن فرصة لاستعادة مكانتها الاجتماعية، لتبدأ منافسة حادة على قرب الملكة ونفوذها."
  },
  {
    titles: ["The Guilty"],
    year: 2018,
    kind: "movie",
    imdbId: "tt6742252",
    source: "Magnolia Pictures",
    sourceUrl: "https://www.magpictures.com/theguilty/",
    text: "يجد الشرطي أسغر هولم نفسه في مهمة مكتبية داخل مركز اتصالات الطوارئ بعد نقله من عمله الميداني. لكن مكالمة مرتبكة من امرأة تقول إنها اختُطفت تقلب مناوبته، فيحاول تتبع مكانها بمساعدة زملائه واستخدام الهاتف وحده، بينما تتكشف مؤشرات تجعل المهمة أكثر تعقيدًا وخطورة مما توقع."
  },
  {
    titles: ["Marianne"],
    year: 2019,
    kind: "series",
    imdbId: "tt10875696",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/80217779",
    text: "تعود الكاتبة إيما لارسيـمون إلى بلدتها القديمة بعد أن تتداخل قصص الرعب التي تكتبها مع أحداث واقعية مخيفة. وتجد نفسها مضطرة إلى مواجهة شخصية غامضة ارتبطت بكوابيسها منذ الماضي، بينما تستعين بأصدقائها لفهم ما يحدث ومنع الخطر من الانتشار، في مسلسل يمزج الرعب بالغموض."
  },
  {
    titles: ["The Trial of the Chicago 7"],
    year: 2020,
    kind: "movie",
    imdbId: "tt1070874",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81043755",
    text: "يتابع الفيلم منظمي احتجاجات عام 1968 أمام المؤتمر الوطني الديمقراطي في شيكاغو، بعدما تحول تجمعهم إلى مواجهة عنيفة مع الشرطة والحرس الوطني. ويواجه سبعة متهمين محاكمة بتهم التآمر والتحريض على الشغب، بينما يسعى محاموهم إلى كشف ما جرى داخل قاعة المحكمة وخارجها في قضية أصبحت رمزًا للصراع بين السلطة وحرية التعبير."
  },
  {
    titles: ["Free Guy"],
    year: 2021,
    kind: "movie",
    imdbId: "tt6264654",
    source: "20th Century Studios",
    sourceUrl: "https://www.20thcenturystudios.com/movies/free-guy",
    text: "يكتشف جاي، موظف البنك الهادئ، أن حياته اليومية تجري داخل لعبة فيديو مفتوحة العالم، وأنه مجرد شخصية غير قابلة للعب في عالم يسيطر عليه اللاعبون. وعندما يقرر التوقف عن اتباع المسار المرسوم له، يبدأ في صناعة اختياراته الخاصة، ويتعاون مع مطورة ألعاب تسعى لإثبات أن الشركة المالكة سرقت فكرة مشروعها."
  },
  {
    titles: ["My Name"],
    year: 2021,
    kind: "series",
    imdbId: "tt12940504",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/81011211",
    text: "تتابع القصة يون جي وو، شابة تدفعها الرغبة في الانتقام بعد مقتل والدها إلى طلب المساعدة من زعيم عصابة نافذ. وبناءً على توجيهاته، تنضم إلى الشرطة بهوية جديدة وتتسلل إلى وحدة مكافحة المخدرات، محاولةً الوصول إلى الحقيقة من داخل المؤسسة التي تعمل على ملاحقة العصابة نفسها."
  },
  {
    titles: ["Finding Ola"],
    year: 2022,
    kind: "series",
    imdbId: "tt12432642",
    source: "About Netflix",
    sourceUrl: "https://about.netflix.com/en/news/finding-ola-netflix-arabic-series-hend-sabry",
    text: "تعود علا عبد الصبور بعد سنوات من أحداث حياتها السابقة، لتجد نفسها أمام مرحلة جديدة تحاول فيها إعادة اكتشاف ذاتها وبناء مستقبل يناسب طموحاتها. وبين مسؤوليات الأمومة والزواج والعمل ومواجهة واقع مختلف، تخوض علا تجارب وتحديات يومية تدفعها إلى إعادة ترتيب أولوياتها وفتح صفحة جديدة."
  },
  {
    titles: ["Love, Life & Everything in Between"],
    year: 2022,
    kind: "series",
    imdbId: "tt18253682",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81442632",
    text: "يجمع المسلسل المختارات العربية ثماني حكايات قصيرة تدور حول الحب والعلاقات، وتنتقل بين مصر ولبنان وفلسطين والسعودية والمغرب وتونس. وتقدم كل حلقة شخصيات مختلفة تواجه مواقف عاطفية واجتماعية غير متوقعة، في مزيج من الدراما والكوميديا السوداء يعكس تنوع التجارب الإنسانية في المنطقة."
  },
  {
    titles: ["The Banshees of Inisherin"],
    year: 2022,
    kind: "movie",
    imdbId: "tt11813216",
    source: "20th Century Studios",
    sourceUrl: "https://www.20thcenturystudios.com/movies/the-banshees-of-inisherin",
    text: "يتناول الفيلم صداقة قديمة بين بادريك وكولم في جزيرة أيرلندية صغيرة، حين يقرر كولم فجأة إنهاء علاقته بصديقه من دون تفسير يرضيه. يحاول بادريك فهم ما حدث واستعادة الصداقة بمساعدة شقيقته سيوبهان، لكن التوتر يتصاعد ويؤثر في مجتمع الجزيرة الصغير، حيث لكل شخص موقفه ومخاوفه."
  },
  {
    titles: ["Troll"],
    year: 2022,
    kind: "movie",
    imdbId: "tt11116912",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/81245455",
    text: "يؤدي انفجار في جبال النرويج إلى إيقاظ مخلوق أسطوري عملاق ظل ساكنًا لقرون، فتتعرض المناطق المحيطة لخطر متزايد. وتكلف السلطات عالمة الحفريات نورا تيدمان بالمساعدة في فهم الكائن والتعامل معه، لتنطلق مع فريق من المختصين في مهمة تحاول حماية الناس ومنع المخلوق من الوصول إلى المدن."
  },
  {
    titles: ["A House of Dynamite"],
    year: 2025,
    kind: "movie",
    imdbId: "tt32376165",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81744537",
    text: "عندما يُطلق صاروخ مجهول المصدر باتجاه الولايات المتحدة، تبدأ أزمة تمتد عبر المؤسسات السياسية والعسكرية والأمنية، ويجد مسؤولون وخبراء أنفسهم أمام سباق مع الزمن لتحديد الجهة المسؤولة واختيار الرد المناسب. ومع اقتراب لحظة القرار، تتشابك المعلومات الناقصة والضغوط المختلفة، في اختبار لقدرة النظام على التعامل مع تهديد غير واضح."
  }

  ,
  {
    titles: ["Agents of S.H.I.E.L.D."],
    year: 2013,
    kind: "series",
    imdbId: "tt2364582",
    source: "Channel 4 Press",
    sourceUrl: "https://www.channel4.com/press/news/marvels-agents-shield",
    text: "يتابع المسلسل العميل فيل كولسون وهو يجمع فريقًا صغيرًا من عملاء منظمة شيلد للتحقيق في ظواهر وحوادث غريبة تظهر حول العالم. ويضم الفريق خبراء في التجسس والقتال والطيران والهندسة والكيمياء، إلى جانب مجندة جديدة تمتلك مهارات القرصنة، فيتعاونون لحماية الناس العاديين من أخطار تتجاوز المألوف."
  },
  {
    titles: ["The Revenant"],
    year: 2015,
    kind: "movie",
    imdbId: "tt1663202",
    source: "20th Century Studios",
    sourceUrl: "https://www.20thcenturystudios.com/movies/the-revenant",
    text: "بعد أن يتعرض المستكشف هيو غلاس لهجوم دب خلال رحلة صيد في البرية الأمريكية، يتركه رفاقه مصابًا ويُظن أنه لن ينجو. لكن خيانة أحد أفراد المجموعة تدفعه إلى التشبث بالحياة وسط البرد والتضاريس القاسية، وينطلق في رحلة شاقة لملاحقة من تخلى عنه واستعادة كرامته."
  },
  {
    titles: ["Dexter"],
    year: 2006,
    kind: "series",
    imdbId: "tt0773262",
    source: "Paramount Global Content",
    sourceUrl: "https://paramountglobalcontent.com/title/dexter",
    text: "يعمل ديكستر مورغان محللًا لبقع الدم في شرطة ميامي، ويساعد المحققين في كشف الجرائم نهارًا. لكنه يخفي حياة أخرى تحكمها رغبة قاتلة، تعلم منذ طفولته كيف يوجهها نحو المجرمين الذين يفلتون من العدالة. وبين عمله وعائلته وعلاقاته، يحاول الحفاظ على صورته الطبيعية من دون أن ينكشف سره."
  },
  {
    titles: ["The Grand Budapest Hotel"],
    year: 2014,
    kind: "movie",
    imdbId: "tt2278388",
    source: "Searchlight Pictures",
    sourceUrl: "https://www.searchlightpictures.com/thegrandbudapesthotel/",
    text: "في فندق فاخر بإحدى دول أوروبا الوسطى بين الحربين، يقود غوستاف إتش فريق الخدمة بصرامة وأناقة، ويأخذ موظف الاستقبال الشاب زيرو مصطفى تحت جناحه. وبعد وفاة إحدى نزيلاته الثريات وظهور نزاع حول لوحة فنية ثمينة وثروة عائلية، يجد الاثنان نفسيهما وسط مطاردة ومؤامرة تتجاوز حدود الفندق."
  },
  {
    titles: ["Once Upon a Time... in Hollywood"],
    year: 2019,
    kind: "movie",
    imdbId: "tt7131622",
    source: "Sony Pictures Entertainment",
    sourceUrl: "https://www.sonypictures.com/movies/onceuponatimeinhollywood",
    text: "في لوس أنجلوس عام 1969، يحاول نجم التلفزيون ريك دالتون استعادة مكانته في صناعة تتغير بسرعة، بينما يرافقه صديقه وممثل المشاهد الخطرة كليف بوث. وبين مواقع التصوير والحياة اليومية في هوليوود، تتقاطع طرقهما مع شخصيات وأحداث تعكس التحولات التي كانت تشهدها المدينة وعالم السينما."
  },
  {
    titles: ["Arrival"],
    year: 2016,
    kind: "movie",
    imdbId: "tt2543164",
    source: "Paramount Pictures",
    sourceUrl: "https://www.paramountpictures.com/movies/arrival",
    text: "عندما تهبط سفن فضائية غامضة في مواقع متفرقة حول العالم، تُستدعى عالمة اللغويات لويز بانكس ضمن فريق متخصص لمحاولة التواصل مع الزوار وفهم سبب وصولهم. ومع تصاعد التوتر بين الحكومات واقتراب العالم من مواجهة مفتوحة، يصبح فك لغتهم سباقًا مع الزمن قد يحدد مصير البشرية."
  },
  {
    titles: ["Better Call Saul"],
    year: 2015,
    kind: "series",
    imdbId: "tt3032476",
    source: "Sony Pictures Entertainment",
    sourceUrl: "https://www.sonypictures.com/tv/bettercallsaul",
    text: "قبل أن يصبح شاول غودمان المحامي المعروف في عالم الجريمة، كان جيمي ماكغيل محاميًا صغيرًا يحاول إثبات نفسه في ألباكركي. وبين محاولاته لبناء مهنة مستقرة وعلاقته بشقيقه تشاك، تتقاطع حياته مع شخصيات تعمل على جانبي القانون، وتدفعه قراراته تدريجيًا إلى مسار أكثر تعقيدًا."
  },
  {
    titles: ["Knives Out"],
    year: 2019,
    kind: "movie",
    imdbId: "tt8946378",
    source: "Lionsgate",
    sourceUrl: "https://app.powster.com/lionsgateus/knives-out/us/synopsis/",
    text: "بعد العثور على روائي الجريمة هارلان ثرومبي ميتًا في منزله عقب احتفاله بعيد ميلاده، يصل المحقق بنوا بلانك لكشف ملابسات الوفاة. وبين أفراد العائلة المتنازعين والعاملين في المنزل، تتكشف روايات متناقضة وأسرار ومصالح متشابكة، ويصبح كل شخص حاضرًا احتمالًا يستحق التحقيق."
  },
  {
    titles: ["Top Gun: Maverick"],
    year: 2022,
    kind: "movie",
    imdbId: "tt1745960",
    source: "Paramount Global Content",
    sourceUrl: "https://paramountglobalcontent.com/title/top-gun-maverick",
    text: "بعد أكثر من ثلاثين عامًا في الخدمة، يعود الطيار البحري بيت مافريك ميتشل لتدريب مجموعة من خريجي برنامج توب غان على مهمة استثنائية شديدة الخطورة. وخلال التدريب، يواجه المتدرب روستر، ابن صديقه الراحل غوس، ما يعيد إلى مافريك ذكريات وقرارات من ماضيه ويجبره على مواجهة مخاوفه."
  }

  ,
  {
    titles: ["Divergent"],
    year: 2014,
    kind: "movie",
    imdbId: "tt1840309",
    source: "American Film Institute",
    sourceUrl: "https://watch.afi.com/movie/divergent",
    text: "في مجتمع مستقبلي قُسِّم سكانه إلى فصائل تُحدَّد وفق صفات شخصية محددة، تستعد بياتريس برايور لاختيار الفصيل الذي ستقضي بقية حياتها بين أفراده. لكن اختبارها يكشف أنها مختلفة عن التصنيفات المعروفة، وهو ما يجعلها موضع خطر في نظام لا يتسامح مع الاختلاف. ومع اقتراب مؤامرة تستهدف أصحاب هذه الطبيعة، تبحث بياتريس عن طريقة لفهم هويتها وتقرر من يمكنها الوثوق به."
  },
  {
    titles: ["The Honourable Woman"],
    year: 2014,
    kind: "series",
    imdbId: "",
    source: "Drama Republic",
    sourceUrl: "https://drama-republic.squarespace.com/the-honourable-woman",
    text: "تتابع القصة نيسا شتاين، سيدة أعمال ترث شركة عائلتها ثم تحوّل نشاطها من تجارة السلاح إلى مشروعات اتصالات تهدف إلى دعم السلام بين إسرائيل والضفة الغربية. لكن مقتل رجل أعمال فلسطيني مرتبط بشركتها بعد حصوله على عقد مهم يضعها هي وشقيقها إفرا وسط لعبة من التجسس والتضليل. ومع عودة أسرار ماضي العائلة إلى الواجهة، تحاول نيسا حماية مشروعها ومواجهة القوى التي تسعى إلى استغلاله."
  },
  {
    titles: ["Wild Tales"],
    year: 2014,
    kind: "movie",
    imdbId: "tt3011894",
    source: "Film Factory Entertainment",
    sourceUrl: "https://www.filmfactoryentertainment.com/films/wild-tales/",
    text: "تجمع حكايات برية ست قصص مستقلة تتصاعد فيها الضغوط اليومية إلى مواقف غير متوقعة، إذ يجد أشخاص عاديون أنفسهم أمام الإهانة أو الخيانة أو الاستغلال أو الظلم. وبين خلافات تبدأ بتفاصيل صغيرة ومواجهات تتجاوز حدود الاحتمال، يقترب كل بطل من لحظة يفقد فيها السيطرة ويختار كيف يرد. تتباين الشخصيات والظروف، لكن خيط الغضب والرغبة في الانتقام يربط الحكايات."
  },
  {
    titles: ["The Man in the High Castle"],
    year: 2015,
    kind: "series",
    imdbId: "tt1740299",
    source: "Amazon Prime Video",
    sourceUrl: "https://www.primevideo.com/-/ar/detail/0MJFK5BDOS4K13C3WBUIB7NY98?tr=gu",
    text: "في واقع بديل انتهت فيه الحرب العالمية الثانية بانتصار دول المحور، تعيش الولايات المتحدة تحت سيطرة ألمانيا النازية واليابان، بينما تنقسم البلاد إلى مناطق نفوذ تفصل بينها منطقة محايدة. تعثر جوليانا كراين على فيلم غامض يصل إليها بعد مقتل أختها، وتبحث عن الرجل الذي يربط هذه التسجيلات بأمل مقاومة النظام. وفي الوقت نفسه، يجد فرانك وجو نفسيهما داخل شبكة من الأسرار والولاءات المتعارضة."
  },
  {
    titles: ["Frantz"],
    year: 2016,
    kind: "movie",
    imdbId: "tt5029608",
    source: "Académie des César",
    sourceUrl: "https://www.academie-cinema.org/films/frantz/-38931/",
    text: "في بلدة ألمانية صغيرة بعد نهاية الحرب العالمية الأولى، تزور آنا قبر خطيبها فرانتز الذي قُتل على الجبهة الفرنسية. يتغير روتينها عندما يظهر شاب فرنسي يُدعى أدريان عند القبر نفسه، ويكشف حضوره أنه كان يعرف خطيبها. وبين حزن البلدة ومرارة الهزيمة والشك في الزائر الغريب، تنشأ علاقة تكشف كيف يحاول أشخاص من الطرفين التعامل مع خسائر الحرب والبحث عن الحقيقة."
  },
  {
    titles: ["On My Block"],
    year: 2018,
    kind: "series",
    imdbId: "tt7879820",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/eg/title/80117809",
    text: "في أحد أحياء لوس أنجلوس الصعبة، يحاول أربعة أصدقاء أذكياء ومرحون الحفاظ على صداقتهم مع انتقالهم إلى المرحلة الثانوية. لكن ضغوط المدرسة والعائلة والشارع تضع علاقتهم على المحك، ويجد كل واحد منهم نفسه أمام اختبارات تتطلب الشجاعة والوفاء لبعضهم. وبين الأحلام والمواقف الكوميدية والمخاطر التي تحيط بحيهم، يكتشفون أن دخول مرحلة جديدة لن يكون سهلاً كما توقعوا."
  },
  {
    titles: ["The Ballad of Buster Scruggs"],
    year: 2018,
    kind: "movie",
    imdbId: "tt6412452",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/80200267",
    text: "يتكون الفيلم من ست حكايات منفصلة عن الغرب الأمريكي، لكل منها شخصياتها وظروفها ومسارها المستقل. تنتقل القصص بين مواجهات على الطرق المفتوحة ومواقف تختبر الطموح والخوف والطمع والنجاة، وتقدم رؤى مختلفة عن الحياة على تخوم الغرب. يجمع هذه الحكايات أسلوب الأخوين كوين الساخر، مع احتفاظ كل فصل بعالمه ونبرته الخاصة."
  },
  {
    titles: ["Hierro"],
    year: 2019,
    kind: "series",
    imdbId: "tt8337662",
    source: "Movistar Plus",
    sourceUrl: "https://www.movistarplus.es/series/hierro/ficha?id=1528925&tipo=E",
    text: "في جزيرة إل هييرو، أبعد جزر أرخبيل الكناري، تقع جريمة قتل تتولى التحقيق فيها القاضية كانديلا فور وصولها إلى منصب جديد في مجتمع صغير يصعب فيه الاحتفاظ بالأسرار. تبدو الجزيرة مكانًا يعرف فيه الجميع بعضهم، ولذلك يعتقد السكان أن القاتل لا بد أن يكون واحدًا منهم. ويبرز دياز، رجل الأعمال المحلي المثير للريبة، بوصفه المشتبه به المثالي، لكن القضية أعقد مما تبدو. وبينما تسعى كانديلا إلى أداء واجبها وإثبات دياز براءته، يصبح الاثنان مصممين على الوصول إلى القاتل."
  },
  {
    titles: ["Dhindora"],
    year: 2021,
    kind: "series",
    imdbId: "tt14650074",
    source: "BB Ki Vines",
    sourceUrl: "https://www.youtube.com/watch?v=Y_2y4y0kQig",
    text: "تعيش عائلة بابلـو وبوفان حياة يومية عادية، وتبدو الأمور متجهة إلى مسار مألوف حتى يفوز بابلـو بتذكرة يانصيب قبل حدث يقلب حياة الأسرة. تتحول الفرصة المفاجئة إلى بداية سلسلة من المواقف الكوميدية التي تربك أفراد العائلة وتضعهم أمام نتائج لم يتوقعوها. ومن خلال شخصيات يؤديها بوفان بام، يتابع المسلسل أثر المكسب المفاجئ على أسرة من الطبقة المتوسطة وما يجرّه من فوضى ومفارقات."
  },
  {
    titles: ["The Chestnut Man"],
    year: 2021,
    kind: "series",
    imdbId: "tt10834220",
    source: "Netflix",
    sourceUrl: "https://about.netflix.com/en/news/the-chestnut-man-from-the-creator-of-the-killing-is-coming-to-netflix-on",
    text: "في ضاحية هادئة من كوبنهاغن، تعثر الشرطة صباح يوم عاصف على امرأة شابة مقتولة في ملعب أطفال وقد فقدت إحدى يديها، وبجوارها تمثال صغير مصنوع من حبات الكستناء. تتولى المحققة نايا تولين القضية بمساعدة شريكها الجديد مارك هيس، ثم يقودهما الدليل الغريب إلى خيط يرتبط باختفاء ابنة سياسية قبل عام. ومع تتابع الجرائم، يحاول المحققان فهم الصلة بين الضحايا والرسائل التي يتركها القاتل."
  },
  {
    titles: ["The Devil’s Bath", "The Devil's Bath"],
    year: 2024,
    kind: "movie",
    imdbId: "tt29141112",
    source: "Austrian Film Institute",
    sourceUrl: "https://filminstitut.at/en/movies/the-devils-bath",
    text: "في النمسا العليا خلال القرن الثامن عشر، تنتقل أغنيس إلى حياة زوجية في عالم زوجها الريفي، لكنها لا تشعر بالانتماء إليه. ومع ازدياد عزلتها وتراجع قدرتها على التأقلم مع أعمال الحياة اليومية، تتعمق أزمتها النفسية وتصبح محاصرة بين تدينها الصارم والضغوط الاجتماعية المحيطة بها. يتابع الفيلم رحلتها داخل مجتمع لا يتيح لها مساحة للاختيار، مستندًا إلى سجلات تاريخية توثق تجربة نساء في تلك الحقبة."
  },
  {
    titles: ["The Seed of the Sacred Fig"],
    year: 2024,
    kind: "movie",
    imdbId: "tt32178949",
    source: "NEON",
    sourceUrl: "https://www.neonrated.com/film/the-seed-of-the-sacred-fig",
    text: "يُرقّى إيمان، المحقق في المحكمة الثورية بطهران، إلى منصب جديد بالتزامن مع احتجاجات واسعة تعصف بالمدينة عقب وفاة شابة. وبينما تحاول زوجته نجمة الحفاظ على تماسك الأسرة، تتبنى ابنتاهما رضوان وسناء مواقف أكثر جرأة تجاه الأحداث. وعندما يختفي سلاح إيمان من المنزل، تتسلل الشكوك إلى علاقاته الأقرب ويبدأ في النظر إلى أفراد أسرته بعين الريبة، فتتحول الخلافات داخل البيت إلى صراع على الثقة والسلطة."
  },
  {
    titles: ["Forever"],
    year: 2025,
    kind: "series",
    imdbId: "tt15515490",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/eg-en/title/81418639",
    text: "بعد أن يجمع لقاء جديد بين صديقي طفولة، جاستن وكيشا، خلال سنوات المراهقة، يجد الاثنان نفسيهما أمام مشاعر حب أولى تغير نظرتهما إلى الحياة والعلاقات. ومع بدء رحلتهما العاطفية، يختبران فرحة التقارب والقلق من سوء الفهم والضغوط التي ترافق الانتقال إلى مرحلة جديدة. يتابع المسلسل نمو العلاقة بينهما وما تتركه من أثر في اختياراتهما ومستقبلهما."
  },
  {
    titles: ["The Final Problem"],
    year: 2026,
    kind: "series",
    imdbId: "tt36832679",
    source: "Netflix Media Center",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81731510",
    text: "في ربيع عام 1959، تعزل عاصفة ثلاثة عشر شخصًا على جزيرة صغيرة قرب مايوركا، حيث ينزلون في فندق محدود النزلاء والموظفين. سرعان ما تُعثر على السائحة الإنجليزية إليسا ماندر ميتة، وما يبدو في البداية حادثًا غامضًا يتخذ ملامح جريمة قتل. يجد الممثل المتقاعد باسيل، الذي اشتهر سابقًا بتجسيد شخصية محقق شهير، نفسه أمام مهمة كشف ما حدث، بينما يتحول كل من في الفندق إلى مشتبه به محتمل."
  }

  ,
  {
    titles: ["Last Week Tonight with John Oliver"],
    year: 2014,
    kind: "series",
    imdbId: "tt3530232",
    source: "HBO Max",
    sourceUrl: "https://www.hbomax.com/show/f7ebcd02-6641-4ec5-a392-07e58196808f",
    text: "يتابع البرنامج أسبوعيًا أبرز الأخبار والأحداث الجارية في الولايات المتحدة والعالم، ويقدمها من خلال رؤية ساخرة تعتمد البحث الدقيق. ويختار جون أوليفر قضية سياسية أو اجتماعية أو ثقافية، فيشرح خلفياتها والشخصيات والمؤسسات المرتبطة بها، مع إلقاء الضوء على موضوعات أقل حضورًا في التغطية الإعلامية. يمزج البرنامج بين التحقيق الصحفي والكوميديا ليكشف الجوانب التي قد تغيب عن التناول الإخباري المعتاد."
  },
  {
    titles: ["Evil Dead Burn"],
    year: 2026,
    kind: "movie",
    imdbId: "tt31170389",
    source: "Apple TV",
    sourceUrl: "https://tv.apple.com/eg/movie/evil-dead-burn/umc.cmc.5jxgo2xoyac10ub0zhixx3y4k?l=ar",
    text: "بعد وفاة زوجها، تبحث امرأة عن العزاء لدى عائلة زوجها في منزلهم المنعزل. لكن الزيارة تتحول إلى مواجهة مرعبة عندما تبدأ قوى شيطانية في تغيير أفراد العائلة واحدًا تلو الآخر، فتجد نفسها مضطرة إلى حماية من حولها والبحث عن وسيلة للنجاة من الخطر الذي يحيط بهم."
  },
  {
    titles: ["Ready or Not 2: Here I Come", "Ready or Not: Here I Come"],
    year: 2026,
    kind: "movie",
    imdbId: "tt33978029",
    source: "Searchlight Pictures",
    sourceUrl: "https://www.searchlightpictures.com/ready-or-not-2-here-i-come",
    text: "بعد نجاتها من هجوم عنيف شنّته عائلة لو دوماس، تكتشف غريس أنها دخلت مرحلة جديدة من اللعبة المرعبة. هذه المرة تكون أختها المنفصلة فيث إلى جانبها، فيما تطارد العائلات المتنافسة الأختين للفوز بمقعد النفوذ الذي يتحكم في مصير اللعبة. تحاول غريس حماية أختها والبحث عن طريق للنجاة من المنافسة التي تتزايد مخاطرها."
  },
  {
    titles: ["Bates Motel"],
    year: 2013,
    kind: "series",
    imdbId: "tt2188671",
    source: "Universal Pictures",
    sourceUrl: "https://www.universalpicturesathome.com/tv/bates-motel-the-complete-series",
    text: "تدور أحداث المسلسل حول نورما بيتس وابنها نورمان، اللذين ينتقلان إلى بلدة ساحلية هادئة ويبدآن حياة جديدة من خلال إدارة فندق صغير. ومع محاولة نورما حماية ابنها ومساعدته على التأقلم، تتكشف جوانب مضطربة في شخصيتهما وتظهر أسرار تجعل علاقتهما أكثر تعقيدًا، بينما تتحول الإقامة في البلدة إلى تجربة تهدد الاستقرار الذي بحثا عنه."
  },
  {
    titles: ["Bron/Broen", "The Bridge"],
    year: 2011,
    kind: "series",
    imdbId: "tt1733785",
    source: "ZDF Studios",
    sourceUrl: "https://www.zdf-studios.com/en/program-catalog/international/drama/series/crime-suspense/bron-broen",
    text: "عندما تُعثر على جثة في منتصف جسر أوريسوند الذي يربط السويد بالدنمارك، تكتشف الشرطة أن القضية تتجاوز حدود البلدين. تضطر المحققة السويدية ساغا نورين إلى العمل مع المحقق الدنماركي مارتن رود، ويبدأ الاثنان تحقيقًا مشتركًا لكشف ملابسات الجريمة وتعقب سلسلة من الجرائم التي تقود إلى خصم يوجه رسائل إلى المجتمع عبر الإعلام."
  },
  {
    titles: ["The Blacklist"],
    year: 2013,
    kind: "series",
    imdbId: "tt2741602",
    source: "Sony Pictures",
    sourceUrl: "https://www.sonypictures.com/tv/theblacklistseason01",
    text: "بعد عقود من ملاحقته بوصفه أحد أخطر الهاربين المطلوبين لدى مكتب التحقيقات الفيدرالي، يسلّم ريموند ريدينغتون نفسه بصورة مفاجئة ويعرض مساعدة المكتب في القبض على مجرمين يصعب الوصول إليهم. لكنه يشترط أن يتعامل حصريًا مع إليزابيث كين، محللة السلوك حديثة التخرج، فتجد نفسها في قلب شبكة من القضايا والأسرار التي تتجاوز ما توقعت."
  },
  {
    titles: ["Dolemite Is My Name"],
    year: 2019,
    kind: "movie",
    imdbId: "tt8526872",
    source: "Netflix",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/80182014",
    text: "بعد سلسلة من الإخفاقات في عالم الكوميديا، يبتكر رودي راي مور شخصية دولمايت، مستلهمًا حكايات الشوارع في لوس أنجلوس ليصنع لنفسه حضورًا مختلفًا على المسرح. تتحول الشخصية إلى نجاح جماهيري، فيسعى مور إلى نقلها من العروض والتسجيلات إلى فيلم سينمائي، ويجمع حوله كاتبًا وممثلين وفنانين لإنجاز المشروع رغم محدودية الإمكانات والعقبات التي تواجه فريق العمل."
  },
  {
    titles: ["Fate: The Winx Saga"],
    year: 2021,
    kind: "series",
    imdbId: "tt8179402",
    source: "Netflix",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/80220679",
    text: "تتابع القصة رحلة بلوم وخمس جنيات أخريات ينتقلن إلى مدرسة ألفيا السحرية في العالم الآخر، حيث يتعلمن السيطرة على قواهن واكتشاف قدراتهن. وبين الدراسة والعلاقات والتنافسات، تواجه الطالبات وحوشًا وتهديدات غامضة تستهدف عالمهن، فيما تحاول بلوم فهم ماضيها ومصدر قوتها."
  },
  {
    titles: ["Gran Turismo"],
    year: 2023,
    kind: "movie",
    imdbId: "tt4495098",
    source: "Sony Pictures",
    sourceUrl: "https://www.sonypictures.com/movies/granturismo",
    text: "يروي الفيلم قصة لاعب ألعاب سباقات شاب يحوّل مهارته في Gran Turismo إلى فرصة لخوض سباقات السيارات الحقيقية. ينضم إلى برنامج تدريبي تنافسي يجمعه بسائق سباقات سابق ومدير تنفيذي في رياضة المحركات، ويواجه اختبارات قاسية على الحلبة بينما يحاول إثبات أن خبرته الافتراضية قادرة على الصمود في عالم السباقات الاحترافية."
  },
  {
    titles: ["Landman"],
    year: 2024,
    kind: "series",
    imdbId: "tt14186672",
    source: "Paramount+",
    sourceUrl: "https://www.paramountplus.com/shows/landman/",
    text: "تدور أحداث المسلسل في مدن النفط المزدهرة بغرب تكساس، حيث يتقاطع طموح العمال في الحقول مع مصالح أصحاب الثروات والشركات الكبرى. يتابع العمل أشخاصًا يحاولون اقتناص فرصهم في طفرة اقتصادية ضخمة، بينما تؤثر قراراتهم ومصالحهم المتعارضة في العائلات والمجتمعات التي تعيش حول صناعة النفط."
  },
  {
    titles: ["Avengers: Infinity War"],
    year: 2018,
    kind: "movie",
    imdbId: "tt4154756",
    source: "Disney",
    sourceUrl: "https://movies.disney.com/avengers-infinity-war",
    text: "تواجه مجموعة من الأبطال تهديدًا يقترب من الكون مع شروع ثانوس في جمع أحجار اللانهاية الستة واستخدام قوتها لفرض إرادته. يدرك المنتقمون وحلفاؤهم أن الخطر أكبر من قدرة أي بطل على مواجهته منفردًا، فيتحدون للدفاع عن الأرض ومنع ثانوس من إكمال مهمته، بينما تتوزع المواجهة بين أبطال الأرض وحلفائهم في أنحاء الكون."
  },
  {
    titles: ["Elvis"],
    year: 2022,
    kind: "movie",
    imdbId: "tt3704428",
    source: "Apple TV",
    sourceUrl: "https://tv.apple.com/eg/movie/elvis/umc.cmc.4wy1iau6azj038mml796s4nn5",
    text: "يتتبع الفيلم صعود إلفيس بريسلي من بداياته إلى تحوله إلى نجم موسيقي عالمي، من خلال علاقته المعقدة بمديره العقيد توم باركر. وعلى امتداد سنوات طويلة، تتداخل طموحات الرجلين مع التحولات الثقافية في أمريكا، بينما تتسع شهرة إلفيس وتتغير حياته تحت تأثير العلاقة التي تجمعه بمديره وبالأشخاص الأقرب إليه."
  },
  {
    titles: ["For All Mankind"],
    year: 2019,
    kind: "series",
    imdbId: "tt7772588",
    source: "Apple TV",
    sourceUrl: "https://tv.apple.com/eg/show/for-all-mankind/umc.cmc.6wsi780sz5tdbqcf11k76mkp7",
    text: "يتخيل المسلسل عالمًا لم ينتهِ فيه سباق الفضاء بعد وصول السوفييت إلى القمر أولًا. يتابع حياة رواد فضاء وكالة ناسا وعائلاتهم وهم يخوضون منافسة علمية وسياسية ممتدة، حيث تؤثر قراراتهم وتضحياتهم في مستقبل الرحلات الفضائية وفي حياتهم الخاصة، داخل تاريخ بديل يستمر فيه التنافس على استكشاف الفضاء."
  },
  {
    titles: ["Rome"],
    year: 2005,
    kind: "series",
    imdbId: "tt0384766",
    source: "HBO / Max",
    sourceUrl: "https://www.hbomax.com/is/en/show/16ffed0e-6650-4d35-8c35-96c5b42863cc",
    text: "يتابع المسلسل التحولات العنيفة التي شهدتها روما القديمة مع انهيار الجمهورية وصعود الإمبراطورية. وتتقاطع حياة الجنديين لوشيوس فورينوس وتيتوس بولو مع صراعات يوليوس قيصر ومارك أنطوني والعائلات النافذة، فيجد كل منهما نفسه وسط مؤامرات السلطة والحروب والتغيرات التي تعيد تشكيل المدينة. وبين الولاء والطموح والخلافات الشخصية، تتبدل حياة الجنود وأسرهم مع تبدل الحكم."
  },
  {
    titles: ["Oblivion"],
    year: 2013,
    kind: "movie",
    imdbId: "tt1483013",
    source: "Universal Pictures",
    sourceUrl: "https://www.universalpicturesathome.com/movies/oblivion",
    text: "يعمل جاك هاربر فنيًا مكلفًا بإصلاح أنظمة المراقبة في أرض مستقبلية مدمرة بعد حرب تركت الكوكب شبه خالٍ من السكان. وعندما ينقذ امرأة من مركبة فضائية محطمة، يجد نفسه أمام أسئلة تهدد كل ما يعتقد أنه يعرفه عن مهمته وعن تاريخ الأرض. ومع تتابع الأحداث، يحاول جاك كشف الحقيقة ويصبح مصير البشرية مرتبطًا بالقرارات التي يتخذها."
  },
  {
    titles: ["Counterpart"],
    year: 2017,
    kind: "series",
    imdbId: "tt4643084",
    source: "Apple TV",
    sourceUrl: "https://tv.apple.com/us/season/season-1/umc.cmc.4qzffzlm90dp8fco4njh67xmc?showId=umc.cmc.q50u1ludptis2fu3d9j4i90i",
    text: "يعمل هوارد سيلك في وظيفة روتينية داخل وكالة تجسس تابعة للأمم المتحدة في برلين، إلى أن يظهر أمامه دليل على وجود معبر سري إلى عالم موازٍ. ويجد نفسه أمام نسخة أخرى مطابقة منه، قادمة من ذلك العالم، فتتحول حياته إلى شبكة من الأسرار والاختبارات الأمنية. ومع تصاعد الشكوك، يحاول هوارد فهم طبيعة العبور ومعرفة من يمكنه الوثوق به."
  },
  {
    titles: ["The Punisher"],
    year: 2017,
    kind: "series",
    imdbId: "tt5675620",
    source: "Apple TV",
    sourceUrl: "https://tv.apple.com/eg/show/marvels-the-punisher/umc.cmc.js4i73kjg5z4wp6pksqm2eky",
    text: "بعد مقتل زوجته وأطفاله، يختفي فرانك كاسل عن الأنظار بعدما يعتقد أنه انتقم ممن تسببوا في مأساته. لكن اكتشافه مؤشرات على مؤامرة أوسع مرتبطة بماضيه العسكري يعيده إلى المواجهة. ويبدأ فرانك في تتبع خيوط القضية بمساعدة محلل سابق في وكالة الأمن القومي، بينما يطارده خصوم من عالم الجريمة وأشخاص يعرفون ماضيه."
  },
  {
    titles: ["Love, Death & Robots"],
    year: 2019,
    kind: "series",
    imdbId: "tt9561862",
    source: "Netflix",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/80174608",
    text: "تتابع السلسلة مجموعة من الحكايات القصيرة المستقلة التي تنتقل بين عوالم الخيال العلمي والرعب والفانتازيا والكوميديا. وتواجه شخصياتها مواقف غير مألوفة، من صراعات مع تقنيات خارجة عن السيطرة إلى لقاءات مع مخلوقات غريبة وتحولات تقلب حياتها. تختلف الشخصيات والبيئات من حلقة إلى أخرى، بينما تستكشف كل حكاية فكرة جديدة بأسلوب بصري وسردي مستقل."
  },
  {
    titles: ["The Virtues"],
    year: 2019,
    kind: "series",
    imdbId: "tt7186126",
    source: "Channel 4",
    sourceUrl: "https://www.channel4.com/press/press-pack/virtues-press-pack",
    text: "تترك مغادرة ابن جوزيف الصغير مع والدته السابقة إلى أستراليا الرجل في حالة من اليأس، فيبتعد عن حياته المعتادة ويتجه إلى أيرلندا لمواجهة ذكريات طفولته التي حاول طويلًا نسيانها. وهناك يلتقي بأخته آنا بعد سنوات من الانقطاع، وتبدأ المواجهة مع ماضٍ مؤلم وأسرار دفنها لسنوات. وبين محاولته فهم ما حدث ورغبته في استعادة توازنه، يبحث جوزيف عن فرصة للمصالحة."
  },
  {
    titles: ["When They See Us"],
    year: 2019,
    kind: "series",
    imdbId: "tt7137906",
    source: "Netflix",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/80200549",
    text: "تتبع السلسلة رحلة خمسة مراهقين من هارلم يجدون أنفسهم متهمين ظلمًا في قضية اعتداء هزت مدينة نيويورك. وتبدأ معاناتهم منذ التحقيقات الأولى، ثم تمتد إلى المحاكمات والسنوات التي يقضيها كل منهم وهو يحاول التمسك بحياته وأسرته. ومع متابعة أثر القضية على المراهقين وذويهم، يكشف العمل كيف تتشابك التحقيقات والإعلام ونظام العدالة في تشكيل مصائرهم."
  },
  {
    titles: ["tick, tick... BOOM!"],
    year: 2021,
    kind: "movie",
    imdbId: "tt8721424",
    source: "Netflix",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81149184",
    text: "يتابع الفيلم جون، مؤلفًا موسيقيًا شابًا يعمل نادلًا في مطعم بنيويورك بينما يحاول إنهاء عمل مسرحي يأمل أن يفتح له طريقًا في عالم المسرح. ومع اقتراب موعد العرض الحاسم، يجد نفسه تحت ضغط علاقته بحبيبته سوزان وصديقه مايكل واختلاف طموحات كل منهم. وبين الالتزامات اليومية والخوف من ضياع الفرصة، يحاول جون أن يقرر ما الذي يريد أن يفعله بالوقت المتاح له."
  },
  {
    titles: ["Heartstopper"],
    year: 2022,
    kind: "series",
    imdbId: "tt10638036",
    source: "Netflix",
    sourceUrl: "https://media.netflix.com/en/only-on-netflix/81059939",
    text: "يتابع المسلسل تشارلي ونيك، وهما طالبان يلتقيان في المدرسة الثانوية وتنشأ بينهما صداقة غير متوقعة تتحول تدريجيًا إلى مشاعر أعمق. ويحاول كل منهما فهم نفسه والتعامل مع ما يطرأ على علاقتهما، بينما يمر أصدقاؤهما بتجاربهم الخاصة في الصداقة والحب والقبول. ومع المناسبات المدرسية والاختيارات التي تقترب مع نهاية الدراسة، يتعلم الجميع كيف يساندون بعضهم عندما لا تسير الأمور كما خططوا."
  },
  {
    titles: ["The Drama"],
    year: 2026,
    kind: "movie",
    imdbId: "tt33071426",
    source: "A24",
    sourceUrl: "https://a24films.com/films/the-drama",
    text: "يستعد زوجان مخطوبان لحفل زفافهما، لكن اعترافًا صادمًا يقلب أسبوع الزفاف ويضع علاقتهما على المحك. وبينما يحاول كل منهما استيعاب ما كشفه الآخر، يواجهان أسئلة صعبة بشأن الثقة وما إذا كان بوسعهما المضي قدمًا معًا حتى موعد الزفاف."
  },
  {
    titles: ["The Lion King"],
    year: 2019,
    kind: "movie",
    imdbId: "tt6105098",
    source: "Disney",
    sourceUrl: "https://movies.disney.com/the-lion-king-2019",
    text: "تدور أحداث القصة في سهول أفريقيا، حيث يولد سيمبا بوصفه الوريث المنتظر لعرش والده الملك موفاسا. يعتز الشبل بوالده ويتطلع إلى مصيره الملكي، لكن عمه سكار، الذي كان الوريث السابق للعرش، يضع خططًا خاصة به. ومع تصاعد الخطر داخل المملكة، يواجه سيمبا الطريق الصعب نحو تحمّل مسؤوليته بوصفه الملك المقبل."
  },
  {
    titles: ["Deadloch"],
    year: 2023,
    kind: "series",
    imdbId: "tt14671678",
    source: "Prime Video / Amazon Studios",
    sourceUrl: "https://www.primevideo.com/detail/0PSWNKLZU06NCWW1V2J4CVRBI5",
    text: "تدور أحداث المسلسل حول محققتين مختلفتين تمامًا تضطران إلى العمل معًا بعد العثور على رجل مقتول في بلدة ديدلوش الساحلية الهادئة. وتحاولان كشف ملابسات الجريمة رغم اختلاف أساليبهما وشخصيتيهما."
  }
];

function getCuratedOfficialStory(record, imdbId = "") {
  const expectedId = String(imdbId || "").trim();
  const canonicalTitles = new Set([record?.title].map(value => normalize(value)).filter(Boolean));
  const alternateTitles = new Set([
    record?.originalTitle,
    record?.original_title,
    record?.slugTitle,
    ...(Array.isArray(record?.titleAliases) ? record.titleAliases : []),
    ...(Array.isArray(record?.searchAliases) ? record.searchAliases : []),
    ...(Array.isArray(record?.aliases) ? record.aliases : []),
    ...(Array.isArray(record?.alternateTitles) ? record.alternateTitles : [])
  ].map(value => normalize(value)).filter(Boolean));
  const match = CURATED_OFFICIAL_STORIES.find(item => {
    if (item.year !== Number(record?.year) || item.kind !== record?.kind) return false;
    if (item.imdbId && item.imdbId !== expectedId) return false;
    const matchesCanonicalTitle = item.titles.some(value => canonicalTitles.has(normalize(value)));
    if (matchesCanonicalTitle) return true;
    // An alias is usable only when both the work and the curated source record
    // prove the same permanent IMDb identity. Title similarity alone is not proof.
    return !!item.imdbId && item.imdbId === expectedId &&
      item.titles.some(value => alternateTitles.has(normalize(value)));
  });
  if (!match) return null;
  const text = sanitizeArabicPlotText(match.text, 2450, record);
  if (text.length < 120 || !isNarrativeArabicPlot(text)) return null;
  return {
    text,
    source: match.source,
    sourceUrl: match.sourceUrl,
    expectedImdbId: match.imdbId || ""
  };
}

function normalize(value) {
  return String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘]/g, "'").toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/&/g, " and ").replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .replace(/\s+/g, " ").trim();
}
function stableSlug(value) {
  return String(value || "").normalize("NFKD").toLowerCase()
    .replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "") || "untitled";
}
function recordUid(record) {
  const collection = record.collectionKey || (record.netflix ? "netflix" : "archive");
  const suffix = record.collectionKey === "popularity" ? "-community" : "";
  return "ca-" + collection + "-" + record.kind + "-" + record.year + "-" +
    stableSlug(record.slugTitle || record.title) + suffix;
}
function parseRecords(source) {
  const sandbox = {};
  const capture = source + "\nglobalThis.__cinemaRecords = [...SERIES, ...MOVIES, ...OTHER_MOVIES, ...NETFLIX_SERIES, ...NETFLIX_MOVIES, ...POPULARITY_RECORDS];";
  vm.runInNewContext(capture, sandbox, { timeout: 15000 });
  return sandbox.__cinemaRecords || [];
}
function firstYear(value) {
  const match = String(value || "").match(/(?:19|20)\d{2}/);
  return match ? Number(match[0]) : null;
}
function comparableWorkTitle(value) {
  return normalize(String(value || "").replace(/\s*\((?:19|20)\d{2}[^)]*\)\s*$/, ""));
}

function workTitleVariants(record) {
  const values = [
    record?.originalTitle, record?.original_title, record?.title, record?.slugTitle,
    ...(Array.isArray(record?.titleAliases) ? record.titleAliases : []),
    ...(Array.isArray(record?.searchAliases) ? record.searchAliases : []),
    ...(Array.isArray(record?.aliases) ? record.aliases : []),
    ...(Array.isArray(record?.alternateTitles) ? record.alternateTitles : [])
  ];
  const variants = [];
  const seen = new Set();
  for (const raw of values) {
    const title = String(raw || "").replace(/\s+/g, " ").trim();
    const normalized = comparableWorkTitle(title);
    if (normalized.length < 3 || seen.has(normalized)) continue;
    seen.add(normalized);
    variants.push(title);
  }
  return variants;
}

function exactTitle(candidate, record) {
  const normalized = comparableWorkTitle(candidate);
  return !!normalized && workTitleVariants(record)
    .some(title => comparableWorkTitle(title) === normalized);
}
function exactCinemeta(meta, record) {
  if (!meta || !exactTitle(meta.name || meta.title, record)) return false;
  if (firstYear(meta.releaseInfo || meta.released || meta.year) !== Number(record.year)) return false;
  const type = String(meta.type || "").toLowerCase();
  return !type || (record.kind === "movie" ? type === "movie" : ["series", "tvseries", "tvminiseries"].includes(type));
}
function exactTvmaze(show, record) {
  return !!show && exactTitle(show.name, record) && firstYear(show.premiered) === Number(record.year);
}
function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
async function requestJson(url, lane = "general") {
  if (requestMemo.has(url)) return requestMemo.get(url);
  const job = (async () => {
    if (lane === "tvmaze") {
      const wait = Math.max(0, tvmazeNextAt - Date.now());
      tvmazeNextAt = Date.now() + wait + 480;
      if (wait) await sleep(wait);
    } else if (lane === "translation") {
      const wait = Math.max(0, translationNextAt - Date.now());
      translationNextAt = Date.now() + wait + 180;
      if (wait) await sleep(wait);
    } else if (lane === "wikipedia") {
      const wait = Math.max(0, wikipediaNextAt - Date.now());
      wikipediaNextAt = Date.now() + wait + 300;
      if (wait) await sleep(wait);
    } else if (lane === "wikidata") {
      const wait = Math.max(0, wikidataApiNextAt - Date.now());
      wikidataApiNextAt = Date.now() + wait + 350;
      if (wait) await sleep(wait);
    }
    for (let attempt = 0; attempt < (STORY_ONLY_MODE ? 1 : 2); attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        STORY_ONLY_MODE ? Math.min(6000, REQUEST_TIMEOUT) : REQUEST_TIMEOUT
      );
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          redirect: "follow",
          headers: {
            "User-Agent": "CinemaArchiveSynopsisCatalog/1.0 (+https://github.com/islamadel206/cinema-archive)",
            "Accept": "application/json,text/plain,*/*"
          }
        });
        if (response.status === 429 || response.status >= 500) {
          if (attempt === 0) {
            const retry = Number(response.headers.get("retry-after"));
            await sleep(Math.min(5000, Math.max(1200, retry * 1000 || 1200)));
            continue;
          }
          return null;
        }
        if (!response.ok) return null;
        return await response.json();
      } catch {
        if (attempt === 1) return null;
        await sleep(350);
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  })();
  requestMemo.set(url, job);
  const result = await job;
  if (!result) requestMemo.delete(url);
  return result;
}
function typeMatchesSuggestion(item, record) {
  const type = String(item?.qid || "").toLowerCase().replace(/[^a-z]/g, "");
  if (!type) return false;
  return record.kind === "movie"
    ? ["movie", "feature", "tvmovie"].includes(type)
    : ["tvseries", "tvminiseries"].includes(type);
}
async function getCinemetaById(id, record) {
  if (!/^tt\d{5,12}$/.test(String(id || ""))) return null;
  const type = record.kind === "movie" ? "movie" : "series";
  const url = "https://v3-cinemeta.strem.io/meta/" + type + "/" + encodeURIComponent(id) + ".json";
  const result = await requestJson(url);
  const meta = result?.meta;
  if (!exactCinemeta(meta, record)) return null;
  const returnedId = String(meta.id || meta.imdb_id || meta.imdbId || "");
  if (returnedId && /^tt\d{5,12}$/.test(returnedId) && returnedId !== id) return null;
  return { id, meta, url };
}
async function resolveCinemeta(record, previous = null) {
  const known = savedImdbId(record, previous) || null;
  if (known) {
    const exact = await getCinemetaById(known, record);
    if (exact) return exact;
  }
  const type = record.kind === "movie" ? "movie" : "series";
  const catalogUrl = "https://v3-cinemeta.strem.io/catalog/" + type + "/top/search=" +
    encodeURIComponent(record.title + " " + record.year) + ".json";
  const catalog = await requestJson(catalogUrl);
  const metas = Array.isArray(catalog?.metas) ? catalog.metas : [];
  const exactMetas = metas.filter(meta =>
    exactTitle(meta.name || meta.title, record) &&
    firstYear(meta.releaseInfo || meta.released || meta.year) === Number(record.year) &&
    (!meta.type || meta.type === type || (type === "series" && ["tvseries", "tvminiseries"].includes(meta.type))) &&
    /^tt\d{5,12}$/.test(String(meta.id || ""))
  );
  const ids = [...new Set(exactMetas.map(meta => String(meta.id)))];
  if (ids.length === 1) {
    const exact = await getCinemetaById(ids[0], record);
    if (exact) return exact;
  }
  const suggestionUrl = "https://v3.sg.media-imdb.com/suggestion/x/" +
    encodeURIComponent(record.title + " " + record.year) + ".json";
  const suggestions = await requestJson(suggestionUrl);
  const strict = (Array.isArray(suggestions?.d) ? suggestions.d : []).filter(item =>
    /^tt\d{5,12}$/.test(String(item.id || "")) &&
    exactTitle(item.l, record) && Number(item.y) === Number(record.year) &&
    typeMatchesSuggestion(item, record)
  );
  const unique = [...new Set(strict.map(item => String(item.id)))];
  if (unique.length === 1) return await getCinemetaById(unique[0], record);
  return null;
}
async function getTvmazeShow(record, trustedImdbId = "", includeCredits = true) {
  if (record.kind !== "series") return null;
  const key = normalize(record.title) + "|" + record.year + "|" + (includeCredits ? "full" : "story");
  if (tvmazeMemo.has(key)) return tvmazeMemo.get(key);
  const job = (async () => {
    let selected = null;
    const imdbId = String(trustedImdbId || "").trim();
    if (/^tt\d{5,12}$/.test(imdbId)) {
      const byImdb = await requestJson("https://api.tvmaze.com/lookup/shows?imdb=" + encodeURIComponent(imdbId), "tvmaze");
      if (exactTvmaze(byImdb, record)) selected = byImdb;
    }
    if (!selected) {
      const search = await requestJson("https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(record.title), "tvmaze");
      const matches = (Array.isArray(search) ? search : []).map(item => item?.show).filter(show => exactTvmaze(show, record));
      const exact = matches.filter(show => normalize(show.name) === normalize(record.title));
      selected = exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : null;
    }
    if (!selected?.id) return null;
    const detailUrl = includeCredits
      ? "https://api.tvmaze.com/shows/" + selected.id + "?embed[]=cast&embed[]=crew&embed[]=seasons"
      : "https://api.tvmaze.com/shows/" + selected.id;
    const detail = await requestJson(detailUrl, "tvmaze");
    const show = exactTvmaze(detail, record) ? detail : selected;
    return { show, url: show.url || selected.url || ("https://www.tvmaze.com/shows/" + selected.id) };
  })();
  tvmazeMemo.set(key, job);
  const result = await job;
  if (!result) tvmazeMemo.delete(key);
  return result;
}
function decodeHtml(value) {
  return String(value || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, 16))))
    .replace(/\[[0-9]+\]/g, " ").replace(/\s+/g, " ").trim();
}
const OFFICIAL_STORY_HOSTS = new Set([
  "netflix.com", "tudum.com", "primevideo.com", "amazonstudios.com",
  "hulu.com", "hbo.com", "max.com", "hbomax.com",
  "paramountplus.com", "paramount.com", "paramountpictures.com", "paramountglobalcontent.com", "showtime.com", "cbs.com",
  "peacocktv.com", "nbc.com", "abc.com", "fxnetworks.com", "amc.com", "amcplus.com", "starz.com",
  "disneyplus.com", "disney.com", "disney.co.uk", "tv.apple.com",
  "sky.com", "bbc.com", "bbc.co.uk", "itv.com", "channel4.com",
  "sonypictures.com", "sonyclassics.com", "sonyliv.com",
  "20thcenturystudios.com", "searchlightpictures.com", "universalpictures.com", "universalpicturesathome.com", "zdf-studios.com",
  "focusfeatures.com", "warnerbros.com", "wbd.com", "lionsgate.com",
  "a24films.com", "neonrated.com", "studiocanal.com", "workingtitlefilms.com",
  "legendary.com", "blumhouse.com", "newregency.com",
  "hartswoodfilms.co.uk", "world-productions.com", "worldproductions.co.uk",
  "redproductioncompany.com", "badwolf.com", "leftbankpictures.co.uk",
  "drama-republic.com", "portocabo.com", "filmfactoryentertainment.com",
  "movistarplus.es", "ufafiction.com", "criterion.com", "afi.com",
  "bfi.org.uk", "mubi.com", "janusfilms.com", "curzon.com",
  "annapurna.com", "annapurnapics.com", "mrcstudios.com", "bbcstudios.com",
  "bbcamerica.com", "nationalgeographic.com", "fox.com", "marvel.com", "cwtv.com",
  "adultswim.com", "cartoonnetwork.com", "crunchyroll.com", "viz.com", "funimation.com",
  "tv-tokyo.co.jp", "mbs.jp", "tbs.co.jp", "nhk.jp", "wowow.co.jp", "aniplex.co.jp",
  "toei-animation.com", "toei-anim.co.jp", "mgm.com", "amazonmgmstudios.com",
  "gaumont.com", "pathefilms.com", "miramax.com", "magnoliapictures.com",
  "bleeckerstreetmedia.com", "ifcfilms.com", "koreanfilm.or.kr", "kofic.or.kr",
  "screenireland.ie", "screenaustralia.gov.au", "skyshowtime.com",
  "pixar.com", "lucasfilm.com", "illumination.com", "dreamworks.com",
  "disneyanimation.com", "skydance.com", "amblin.com", "amblinentertainment.com",
  "thespastudios.com",
  "sevenbucks.com", "filmnation.com", "templehillent.com", "rideback.com",
  "agbo.com", "escapeartists.com", "film4productions.com",
  "jbfilms.com", "atomicmonster.com", "pwpic.com",
  "ratpacentertainment.com", "northroadcompany.com", "vreg.com", "usanetwork.com",
  "filmivast.com", "filmivast.se", "studiobabelsberg.com", "mk2films.com",
  "sfstudios.se", "cjenm.com", "scottfree.com", "toho.co.jp",
  "tcm.com", "filmportal.de", "cineuropa.org", "festival-cannes.com",
  "kmdb.or.kr", "europeanfilmgateway.eu", "culture.gouv.fr", "dfi.dk", "eyefilm.nl",
  // Additional national film catalogues and institutional collection records,
  // validated against their archive institutions' own public catalogue pages.
  "nfsa.gov.au", "nfa.cz", "filmovyprehled.cz", "nfi.no", "filminstitutet.se",
  "kavi.fi", "cinematheque.fr", "cinemateca.pt", "cinematheque.ch",
  "loc.gov", "cinetecadibologna.it",
  "zdf.de", "arte.tv", "france.tv", "canalplus.com", "tf1.fr", "rai.it",
  "rtve.es", "atresplayer.com", "globo.com", "globoplay.globo.com",
  "cbc.ca", "crave.ca", "nfb.ca", "kbs.co.kr", "sbs.co.kr", "imbc.com",
  "jtbc.co.kr", "studiodragon.net", "toei.co.jp", "shochiku.co.jp",
  "kadokawa.co.jp", "fujitv.co.jp", "ntv.co.jp",
  "yrf.com", "dharmamovies.com", "zeestudios.com", "jiostudios.com",
  "erosnow.com", "balajitelefilms.com", "discoveryplus.com", "viaplay.com",
  "tv4play.se", "svtplay.se", "nrk.no", "dr.dk", "tv2.dk", "tv2.no",
  "abc.net.au", "sbs.com.au", "itvstudios.com"
]);

const EDITORIAL_STORY_HOSTS = new Set([
  "afi.com", "bfi.org.uk", "tcm.com", "filmportal.de", "cineuropa.org",
  "festival-cannes.com", "screenaustralia.gov.au", "screenireland.ie",
  "kofic.or.kr", "koreanfilm.or.kr", "kmdb.or.kr", "europeanfilmgateway.eu",
  "culture.gouv.fr", "dfi.dk", "eyefilm.nl",
  "nfsa.gov.au", "nfa.cz", "filmovyprehled.cz", "nfi.no", "filminstitutet.se",
  "kavi.fi", "cinematheque.fr", "cinemateca.pt", "cinematheque.ch",
  "loc.gov", "cinetecadibologna.it",
  "berlinale.de", "locarnofestival.ch", "labiennale.org", "iffr.com",
  "tiff.net", "sundance.org", "filmarchiv.at", "cinemateca.ro",
  "filmoteca.cat", "cinematek.be", "filmoteca.it", "cinematheque.qc.ca",
  "cinematheque.nl", "telefilm.ca"
]);

function isEditorialStoryHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^www\./, "");
  return [...EDITORIAL_STORY_HOSTS].some(domain =>
    host === domain || host.endsWith("." + domain)
  );
}
function isOfficialStoryHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^www\./, "");
  return [...OFFICIAL_STORY_HOSTS].some(domain => host === domain || host.endsWith("." + domain));
}

function isTrustedOfficialStoryUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "https:" &&
      !url.username && !url.password && !url.port && !url.hash &&
      isOfficialStoryHost(url.hostname);
  } catch {
    return false;
  }
}

// Wikidata P856 is attached to the exact work entity already matched through
// IMDb ID, title, year and media type. It can therefore authorize a secure
// official-site lookup outside the static studio-host allowlist. Upgrade legacy
// HTTP links to HTTPS; never fetch local/IP hosts, custom ports or credentials.
function normalizeWikidataOfficialWebsiteUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (url.protocol === "http:") url.protocol = "https:";
    const host = url.hostname.toLowerCase();
    const referenceOnlyHosts = [
      "wikipedia.org", "wikimedia.org", "wikidata.org", "imdb.com",
      "themoviedb.org", "tvmaze.com", "fandom.com", "wikia.com"
    ];
    const isReferenceOnlyHost = referenceOnlyHosts.some(domain =>
      host === domain || host.endsWith("." + domain)
    );
    if (url.protocol !== "https:" || !host.includes(".") || isReferenceOnlyHost ||
        host === "localhost" || host.endsWith(".localhost") ||
        host.endsWith(".local") || host.endsWith(".internal") ||
        host.startsWith("127.") || /^\d+(?:\.\d+){3}$/.test(host) ||
        host.includes(":") || url.username || url.password || url.port) return "";
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}

function isWikidataOfficialWebsiteUrl(value) {
  return !!normalizeWikidataOfficialWebsiteUrl(value);
}

function workLinkedOfficialWebsiteUrls(record) {
  const linked = wikidataStoryEntityByUid.get(recordUid(record)) || {};
  const values = [];
  if (linked.officialWebsite) values.push(linked.officialWebsite);
  for (const company of [
    ...(Array.isArray(linked.linkedOfficialWebsites) ? linked.linkedOfficialWebsites : []),
    ...(Array.isArray(linked.productionCompanyWebsites) ? linked.productionCompanyWebsites : []),
    ...(Array.isArray(linked.tmdbLinkedOfficialWebsites) ? linked.tmdbLinkedOfficialWebsites : [])
  ]) {
    if (company?.url) values.push(company.url);
  }
  return values;
}

function isWorkLinkedOfficialWebsite(value, record) {
  let supplied;
  try { supplied = new URL(String(value || "").trim()); }
  catch { return false; }
  // Legacy HTTP P856 values are upgraded when saved, but discovered search/page
  // URLs must already be HTTPS and must not introduce credentials or ports.
  if (supplied.protocol !== "https:" || supplied.username || supplied.password || supplied.port) return false;
  const candidate = normalizeWikidataOfficialWebsiteUrl(supplied.href);
  if (!candidate || !record) return false;
  let candidateHost = "";
  try { candidateHost = new URL(candidate).hostname.toLowerCase().replace(/^www\./, ""); }
  catch { return false; }
  return workLinkedOfficialWebsiteUrls(record).some(website => {
    const normalized = normalizeWikidataOfficialWebsiteUrl(website);
    if (!normalized) return false;
    try {
      const linkedHost = new URL(normalized).hostname.toLowerCase().replace(/^www\./, "");
      return candidateHost === linkedHost || candidateHost.endsWith("." + linkedHost);
    } catch {
      return false;
    }
  });
}

function isOfficialStoryUrlForWork(value, record) {
  return isTrustedOfficialStoryUrl(value) || isWorkLinkedOfficialWebsite(value, record);
}

function officialStorySourceName(urlValue) {
  let host = "";
  try { host = new URL(urlValue).hostname.toLowerCase().replace(/^www\./, ""); } catch {}
  const labels = [
    [/netflix\.com$|tudum\.com$/, "Netflix"],
    [/primevideo\.com$|amazonstudios\.com$/, "Prime Video / Amazon Studios"],
    [/hulu\.com$/, "Hulu"],
    [/(?:hbo|hbomax|max)\.com$/, "HBO / Max"],
    [/paramountglobalcontent\.com$/, "Paramount Global Content"],
    [/paramountplus\.com$|paramountpictures\.com$|paramount\.com$|showtime\.com$/, "Paramount"],
    [/cbs\.com$/, "CBS"],
    [/peacocktv\.com$|nbc\.com$/, "NBCUniversal"],
    [/usanetwork\.com$/, "USA Network"],
    [/cwtv\.com$/, "The CW"],
    [/abc\.com$/, "ABC"],
    [/fxnetworks\.com$/, "FX"],
    [/amcplus\.com$|amc\.com$/, "AMC"],
    [/starz\.com$/, "Starz"],
    [/disneyplus\.com$|disney\.com$/, "Disney"],
    [/tv\.apple\.com$/, "Apple TV+"],
    [/(?:bbc\.com|bbc\.co\.uk|bbcstudios\.com)$/, "BBC"],
    [/itv\.com$/, "ITV"],
    [/channel4\.com$/, "Channel 4"],
    [/sky\.com$/, "Sky"],
    [/sonyliv\.com$/, "SonyLIV"],
    [/(?:sonypictures\.com|sonyclassics\.com)$/, "Sony Pictures"],
    [/20thcenturystudios\.com$/, "20th Century Studios"],
    [/searchlightpictures\.com$/, "Searchlight Pictures"],
    [/mgm\.com$/, "MGM Studios"],
    [/universalpictures\.com$|universalpicturesathome\.com$|focusfeatures\.com$/, "Universal Pictures"],
    [/zdf-studios\.com$/, "ZDF Studios"],
    [/warnerbros\.com$|wbd\.com$/, "Warner Bros."],
    [/lionsgate\.com$/, "Lionsgate"],
    [/a24films\.com$/, "A24"],
    [/neonrated\.com$/, "NEON"],
    [/studiocanal\.com$/, "StudioCanal"],
    [/hartswoodfilms\.co\.uk$/, "Hartswood Films"],
    [/world-productions\.com$|worldproductions\.co\.uk$/, "World Productions"],
    [/redproductioncompany\.com$/, "Red Production Company"],
    [/badwolf\.com$/, "Bad Wolf"],
    [/leftbankpictures\.co\.uk$/, "Left Bank Pictures"],
    [/drama-republic\.com$/, "Drama Republic"],
    [/portocabo\.com$/, "Portocabo"],
    [/filmfactoryentertainment\.com$/, "Film Factory"],
    [/movistarplus\.es$/, "Movistar Plus+"],
    [/pixar\.com$/, "Pixar"],
    [/lucasfilm\.com$/, "Lucasfilm"],
    [/illumination\.com$/, "Illumination"],
    [/dreamworks\.com$/, "DreamWorks"],
    [/disneyanimation\.com$/, "Walt Disney Animation Studios"],
    [/skydance\.com$/, "Skydance"],
    [/amblin(?:entertainment)?\.com$/, "Amblin"],
    [/thespastudios\.com$/, "The SPA Studios"],
    [/aficatalog\.afi\.com$|afi\.com$/, "AFI Catalog"],
    [/tcm\.com$/, "Turner Classic Movies"],
    [/filmportal\.de$/, "Filmportal"],
    [/cineuropa\.org$/, "Cineuropa"],
    [/festival-cannes\.com$/, "Festival de Cannes"],
    [/screenaustralia\.gov\.au$/, "Screen Australia"],
    [/screenireland\.ie$/, "Screen Ireland"],
    [/kofic\.or\.kr$|koreanfilm\.or\.kr$/, "Korean Film Council"],
    [/kmdb\.or\.kr$/, "Korean Movie Database"],
    [/europeanfilmgateway\.eu$/, "European Film Gateway"],
    [/bfi\.org\.uk$/, "BFI"],
    [/mubi\.com$/, "MUBI"],
    [/janusfilms\.com$/, "Janus Films"],
    [/curzon\.com$/, "Curzon"],
    [/criterion\.com$/, "The Criterion Collection"],
    [/afi\.com$/, "American Film Institute"],
    [/annapurna(?:pics)?\.com$/, "Annapurna Pictures"],
    [/mrcstudios\.com$/, "MRC"],
    [/legendary\.com$/, "Legendary"],
    [/blumhouse\.com$/, "Blumhouse"],
    [/newregency\.com$/, "New Regency"],
    [/workingtitlefilms\.com$/, "Working Title Films"],
    [/ratpacentertainment\.com$/, "RatPac Entertainment"],
    [/northroadcompany\.com$/, "North Road / Chernin Entertainment"],
    [/vreg\.com$/, "Village Roadshow Pictures"],
    [/ufafiction\.com$/, "UFA Fiction"],
    [/sevenbucks\.com$/, "Seven Bucks Productions"],
    [/filmnation\.com$/, "FilmNation Entertainment"],
    [/templehillent\.com$/, "Temple Hill Entertainment"],
    [/rideback\.com$/, "Rideback"],
    [/filmivast\.(?:com|se)$/, "Film i Väst"],
    [/studiobabelsberg\.com$/, "Studio Babelsberg"],
    [/mk2films\.com$/, "mk2 Films"],
    [/sfstudios\.se$/, "SF Studios"],
    [/cjenm\.com$/, "CJ ENM"],
    [/scottfree\.com$/, "Scott Free Productions"],
    [/toho\.co\.jp$/, "TOHO"],
    [/agbo\.com$/, "AGBO"],
    [/escapeartists\.com$/, "Escape Artists"],
    [/film4productions\.com$/, "Film4 Productions"],
    [/jbfilms\.com$/, "Jerry Bruckheimer Films"],
    [/atomicmonster\.com$/, "Atomic Monster"],
    [/pwpic\.com$/, "Perfect World Pictures"],
    [/miramax\.com$/, "Miramax"],
    [/zdf\.de$|zdf-studios\.com$/, "ZDF"],
    [/arte\.tv$/, "ARTE"],
    [/france\.tv$/, "France Télévisions"],
    [/canalplus\.com$/, "Canal+"],
    [/tf1\.fr$/, "TF1"],
    [/rai\.it$/, "RAI"],
    [/rtve\.es$/, "RTVE"],
    [/atresplayer\.com$/, "Atresmedia"],
    [/globoplay\.globo\.com$|globo\.com$/, "Globo"],
    [/cbc\.ca$/, "CBC"],
    [/crave\.ca$/, "Crave"],
    [/kbs\.co\.kr$/, "KBS"],
    [/sbs\.co\.kr$/, "SBS"],
    [/imbc\.com$/, "MBC"],
    [/jtbc\.co\.kr$/, "JTBC"],
    [/studiodragon\.net$/, "Studio Dragon"],
    [/toei\.co\.jp$/, "Toei"],
    [/shochiku\.co\.jp$/, "Shochiku"],
    [/kadokawa\.co\.jp$/, "Kadokawa"],
    [/fujitv\.co\.jp$/, "Fuji TV"],
    [/ntv\.co\.jp$/, "Nippon TV"],
    [/yrf\.com$/, "Yash Raj Films"],
    [/dharmamovies\.com$/, "Dharma Productions"],
    [/zeestudios\.com$/, "Zee Studios"],
    [/jiostudios\.com$/, "Jio Studios"],
    [/erosnow\.com$/, "Eros International"],
    [/balajitelefilms\.com$/, "Balaji Telefilms"],
    [/discoveryplus\.com$/, "Discovery+"],
    [/viaplay\.com$/, "Viaplay"],
    [/tv4play\.se$/, "TV4"],
    [/svtplay\.se$/, "SVT"],
    [/nrk\.no$/, "NRK"],
    [/dr\.dk$/, "DR"],
    [/tv2\.dk$|tv2\.no$/, "TV 2"],
    [/abc\.net\.au$/, "ABC Australia"],
    [/sbs\.com\.au$/, "SBS Australia"],
    [/itvstudios\.com$/, "ITV Studios"],
    [/berlinale\.de$/, "Berlinale"],
    [/locarnofestival\.ch$/, "Locarno Film Festival"],
    [/labiennale\.org$/, "La Biennale di Venezia"],
    [/iffr\.com$/, "International Film Festival Rotterdam"],
    [/tiff\.net$/, "Toronto International Film Festival"],
    [/sundance\.org$/, "Sundance Institute"],
    [/filmarchiv\.at$/, "Austrian Film Archive"],
    [/cinemateca\.ro$/, "Romanian Film Archive"],
    [/filmoteca\.cat$/, "Filmoteca de Catalunya"],
    [/cinematek\.be$/, "CINEMATEK"],
    [/filmoteca\.it$/, "Cineteca"],
    [/cinematheque\.qc\.ca$/, "Cinémathèque québécoise"],
    [/cinematheque\.nl$/, "Netherlands Film Archive"],
    [/telefilm\.ca$/, "Telefilm Canada"]
  ];
  return labels.find(([pattern]) => pattern.test(host))?.[1] || host || "Official production source";
}

function officialPageMeta(html) {
  const output = {};
  for (const tag of String(html || "").match(/<meta\b[^>]*>/gi) || []) {
    const attributes = {};
    for (const match of tag.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attributes[String(match[1]).toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? "";
    }
    const key = String(attributes.property || attributes.name || attributes.itemprop || "").toLowerCase();
    const value = decodeHtml(attributes.content || "");
    if (key && value && !output[key]) output[key] = value;
  }
  return output;
}

function officialPageJsonLdNodes(html) {
  const nodes = [];
  const visit = value => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value["@graph"])) value["@graph"].forEach(visit);
    nodes.push(value);
  };
  for (const match of String(html || "").matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(match[1])); } catch {}
  }
  return nodes;
}

function officialPageTypesMatch(node, record) {
  const values = Array.isArray(node?.["@type"]) ? node["@type"] : [node?.["@type"]];
  const types = values.map(value => String(value || "").toLowerCase()).filter(Boolean);
  if (!types.length) return true;
  const movieTypes = new Set(["movie", "film", "creativework", "videoobject"]);
  const seriesTypes = new Set(["tvseries", "tvminiseries", "creativework", "videoobject"]);
  const allowed = record.kind === "movie" ? movieTypes : seriesTypes;
  return types.some(type => allowed.has(type));
}

function cleanOfficialPageTitle(value) {
  return String(value || "").replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ").trim()
    .split(/\s*[|•–—]\s*/)[0]
    .replace(/^(?:watch|stream)\s+/i, "")
    .replace(/^(?:prime video|apple tv)\s*:\s*/i, "")
    .replace(/\s*[-–—:]?\s*(?:season|series)\s+\d+(?:\s*[:–—-].*)?$/i, "")
    .replace(/\s*\(\d{4}\)$/i, "")
    .replace(/\s*-\s*(?:official\s+(?:site|website)|watch\s+online|streaming\s+now).*$/i, "")
    .trim();
}

function officialPageHeadingTexts(html) {
  return [...String(html || "").matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
    .map(match => decodeHtml(match[1]))
    .filter(Boolean)
    .slice(0, 8);
}

function officialPageBodyDescriptionCandidates(html) {
  let source = String(html || "");
  const main = source.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (main?.[1] && main[1].length > 120) source = main[1];

  // Remove episode listings before extracting paragraphs to avoid spoilers.
  const episodeMarker = source.search(
    /<(?:h[1-6]|div|section)\b[^>]*>\s*(?:episodes|episode guide|episode list|all episodes|more episodes)\b/i
  );
  if (episodeMarker > 0) source = source.slice(0, episodeMarker);

  source = source
    .replace(/<(?:nav|footer|header|aside|script|style|svg)\b[^>]*>[\s\S]*?<\/(?:nav|footer|header|aside|script|style|svg)>/gi, " ");

  const output = [];
  const seen = new Set();
  const add = value => {
    const text = decodeHtml(String(value || "")).replace(/\s+/g, " ").trim();
    if (text.length < 55 || text.length > 9000 || seen.has(text)) return;
    if (/^(?:episode\s+\d+|season\s+\d+|watch now|sign in|join now)\b/i.test(text)) return;
    seen.add(text);
    output.push(text);
  };

  for (const match of source.matchAll(
    /<(?:div|section|p)\b([^>]*)>([\s\S]*?)<\/(?:div|section|p)>/gi
  )) {
    const attributes = match[1] || "";
    if (/(?:class|id|data-[\w-]+)\s*=\s*["'][^"']*(?:synopsis|overview|description|plot|story)[^"']*["']/i.test(attributes)) {
      add(match[2]);
    }
  }
  const paragraphs = [...source.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map(match => decodeHtml(match[1]).replace(/\s+/g, " ").trim())
    .filter(text => text.length >= 45 && text.length <= 2200);
  if (paragraphs.length) add(paragraphs.slice(0, 4).join(" "));
  for (const paragraph of paragraphs) add(paragraph);
  return output.slice(0, 30);
}

function officialPageHasWorkJsonLd(nodes) {
  const workTypes = new Set([
    "movie", "film", "tvseries", "tvminiseries", "tvepisode",
    "creativework", "videoobject"
  ]);
  return (Array.isArray(nodes) ? nodes : []).some(node => {
    const values = Array.isArray(node?.["@type"]) ? node["@type"] : [node?.["@type"]];
    return values.some(value => workTypes.has(String(value || "").toLowerCase()));
  });
}

function officialPageIdentity(node, pageTitles, record, imdbId) {
  const expectedId = String(imdbId || "").trim();
  const references = [
    node?.url, node?.["@id"], node?.mainEntityOfPage?.["@id"],
    node?.mainEntityOfPage?.url, node?.sameAs, node?.identifier
  ].flat(3).map(value => {
    if (typeof value === "string") return value;
    if (value && typeof value === "object") return String(value.value || value.propertyID || value.name || value["@id"] || "");
    return "";
  }).filter(Boolean);
  const linkedIds = [...new Set(references.flatMap(value =>
    [...String(value).matchAll(/(?:imdb\.com\/title\/)?(tt\d{5,12})/gi)].map(match => match[1])
  ))];
  if (expectedId && linkedIds.length && !linkedIds.includes(expectedId)) return false;

  const names = [
    node?.name, node?.headline, node?.alternativeHeadline,
    ...(Array.isArray(node?.alternateName) ? node.alternateName : [node?.alternateName])
  ].map(cleanOfficialPageTitle).filter(Boolean);
  const titleMatches = names.some(name => exactTitle(name, record));
  const imdbMatches = !!expectedId && linkedIds.includes(expectedId);
  if (!titleMatches && !imdbMatches) return false;

  const dateValues = [
    node?.datePublished, node?.startDate, node?.dateCreated, node?.releaseDate
  ].map(firstYear).filter(Number.isInteger);
  if (dateValues.some(year => year !== Number(record.year))) return false;
  if (!officialPageTypesMatch(node, record)) return false;
  return true;
}

function officialPageHasConflictingWorkIdentity(nodes, record, imdbId, sourceUrl) {
  const expectedId = String(imdbId || "").trim();
  const canonicalPageUrl = String(sourceUrl || "").split("?")[0].replace(/\/$/, "");
  const workTypes = new Set(["movie", "film", "tvseries", "tvminiseries", "tvepisode", "creativework", "videoobject"]);
  return (Array.isArray(nodes) ? nodes : []).some(node => {
    const types = Array.isArray(node?.["@type"]) ? node["@type"] : [node?.["@type"]];
    if (!types.some(type => workTypes.has(String(type || "").toLowerCase()))) return false;
    const references = [
      node?.url, node?.["@id"], node?.mainEntityOfPage?.["@id"],
      node?.mainEntityOfPage?.url, node?.sameAs, node?.identifier
    ].flat(3).map(value => {
      if (typeof value === "string") return value;
      if (value && typeof value === "object") return String(value.value || value.propertyID || value.name || value["@id"] || "");
      return "";
    }).filter(Boolean);
    const linkedIds = [...new Set(references.flatMap(value =>
      [...String(value).matchAll(/(?:imdb\.com\/title\/)?(tt\d{5,12})/gi)].map(match => match[1])
    ))];
    const names = [
      node?.name, node?.headline, node?.alternativeHeadline,
      ...(Array.isArray(node?.alternateName) ? node.alternateName : [node?.alternateName])
    ].map(cleanOfficialPageTitle).filter(Boolean);
    const titleMatches = names.some(value => exactTitle(value, record));
    let pointsToPage = false;
    for (const reference of references) {
      try {
        const referencedUrl = new URL(reference, sourceUrl).href.split("?")[0].replace(/\/$/, "");
        if (referencedUrl === canonicalPageUrl) { pointsToPage = true; break; }
      } catch {}
    }
    // Recommendation/trailer schema elsewhere on a streaming page cannot veto
    // the exact title page. Only identity data attached to this work may do so.
    if (!titleMatches && !pointsToPage) return false;
    if (expectedId && linkedIds.length && !linkedIds.includes(expectedId)) return true;
    const years = [
      node?.datePublished, node?.startDate, node?.dateCreated, node?.releaseDate
    ].map(firstYear).filter(Number.isInteger);
    if (titleMatches && years.some(year => year !== Number(record.year))) return true;
    return titleMatches && !officialPageTypesMatch(node, record);
  });
}

function isSeasonScopedOfficialSeriesPage(record, titleValue = "", urlValue = "") {
  if (record?.kind !== "series") return false;
  const title = String(titleValue || "");
  const url = String(urlValue || "");
  // A Season 1 landing page may still carry the canonical series logline.
  // Reject later-season pages and every episode-scoped page, not season-one overviews.
  const laterSeasonTitle = /\b(?:season|series)\s*(?:[2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten)\b|الموسم\s*[٢-٩2-9]/iu;
  const episodeTitle = /\bs\d{1,2}\s*e\d{1,3}\b|\bepisode\s+\d{1,3}\b|\bepisodes?\s+\d{1,3}\b|الحلقة\s*[0-9٠-٩]+/iu;
  const laterSeasonPath = /\/(?:season|series)[/_-]?(?:[2-9]|\d{2,}|two|three|four|five|six|seven|eight|nine|ten)(?:\/|$)|\/الموسم[/_-]?[٢-٩2-9]/iu;
  const episodePath = /\/s\d{1,2}(?:\/e\d{1,3})?(?:\/|$)|\/episode[/_-]?\d{1,3}(?:\/|$)/iu;
  return laterSeasonTitle.test(title) || episodeTitle.test(title) ||
    laterSeasonPath.test(url) || episodePath.test(url);
}

function parseOfficialSynopsisPage(html, record, imdbId, sourceUrl, discoverySource = "", allowWikidataOfficialWebsite = false) {
  const trustedSource = isTrustedOfficialStoryUrl(sourceUrl) ||
    (allowWikidataOfficialWebsite && isWikidataOfficialWebsiteUrl(sourceUrl));
  if (!trustedSource || typeof html !== "string" || !html.trim()) return null;
  const meta = officialPageMeta(html);
  const htmlTitle = decodeHtml(String(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ""));
  const pageTitles = [
    meta["og:title"], meta["twitter:title"], meta["title"], htmlTitle,
    ...officialPageHeadingTexts(html)
  ].filter(Boolean);
  if (isSeasonScopedOfficialSeriesPage(record, pageTitles.join("\n"), sourceUrl)) return null;
  const nodes = officialPageJsonLdNodes(html);
  const matchedNodes = nodes.filter(node => officialPageIdentity(node, pageTitles, record, imdbId));
  const hasExactMetaTitle = pageTitles.some(value => exactTitle(cleanOfficialPageTitle(value), record));
  const hasConflictingIdentity = officialPageHasConflictingWorkIdentity(nodes, record, imdbId, sourceUrl);
  // Exact official work titles can coexist with unrelated generic JSON-LD.
  // Explicit page-bound identity conflicts still reject the candidate.
  if (!matchedNodes.length && (!hasExactMetaTitle || hasConflictingIdentity)) return null;

  const descriptions = [
    ...matchedNodes.map(node => node.description || node.abstract || node.articleBody || ""),
    meta.description, meta["og:description"], meta["twitter:description"],
    ...officialPageBodyDescriptionCandidates(html)
  ].map(value => decodeHtml(value)).filter(Boolean);
  const site = officialStorySourceName(sourceUrl);
  const editorial = isEditorialStoryHost(new URL(sourceUrl).hostname);
  const orderedDescriptions = [...new Set(descriptions)].sort((a, b) => b.length - a.length);
  for (const description of orderedDescriptions) {
    if (/[\u0600-\u06ff]/.test(description)) {
      const arabic = premiseOnly(removeNonPlotSentences(description, "ar"), 950, AR_SPOILER_CUES);
      if (arabic.length >= 120 && isNarrativeOfficialArabicPlot(arabic)) {
        return { arabic, source: site, url: sourceUrl, official: !editorial, editorial, discoverySource };
      }
      continue;
    }
    const english = premiseOnly(removeNonPlotSentences(description), 1900, EN_SPOILER_CUES);
    if (isNarrativeOfficialPlot(english)) {
      return { english, source: site, url: sourceUrl, official: !editorial, editorial, discoverySource };
    }
  }
  return null;
}

async function requestOfficialStoryPage(urlValue, allowWikidataOfficialWebsite = false) {
  const url = new URL(urlValue);
  const trustedSource = isTrustedOfficialStoryUrl(url.href) ||
    (allowWikidataOfficialWebsite && isWikidataOfficialWebsiteUrl(url.href));
  if (!trustedSource) return null;
  const key = url.href;
  if (officialPageMemo.has(key)) return officialPageMemo.get(key);
  const job = (async () => {
    const host = url.hostname.toLowerCase();
    const wait = Math.max(0, Number(officialPageNextAtByHost.get(host) || 0) - Date.now());
    officialPageNextAtByHost.set(host, Date.now() + wait + 160);
    if (wait) await sleep(wait);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    try {
      const response = await fetch(key, {
        signal: controller.signal,
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; CinemaArchiveOfficialSynopsis/1.0; +https://github.com/islamadel206/cinema-archive)",
          "Accept": "text/html,application/xhtml+xml;q=0.9"
        }
      });
      const finalUrl = response.url || key;
      let finalAllowed = isTrustedOfficialStoryUrl(finalUrl);
      if (!finalAllowed && allowWikidataOfficialWebsite &&
          isWikidataOfficialWebsiteUrl(finalUrl)) {
        const finalHost = new URL(finalUrl).hostname.toLowerCase().replace(/^www\./, "");
        const initialHost = url.hostname.toLowerCase().replace(/^www\./, "");
        finalAllowed = finalHost === initialHost;
      }
      if (!response.ok || !finalAllowed) return null;
      const contentType = String(response.headers.get("content-type") || "").toLowerCase();
      if (contentType && !/(?:text\/html|application\/xhtml\+xml)/.test(contentType)) return null;
      const html = await readResponseTextLimited(response, OFFICIAL_PAGE_MAX_BYTES);
      if (html.length < 300) return null;
      return { html, url: finalUrl };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  officialPageMemo.set(key, job);
  const result = await job;
  if (!result) officialPageMemo.delete(key);
  return result;
}



function officialArchiveCaptureMatchesOriginal(originalUrl, capturedUrl) {
  try {
    const original = new URL(String(originalUrl || ""));
    const captured = new URL(String(capturedUrl || ""));
    if (!["https:", "http:"].includes(original.protocol) ||
        !["https:", "http:"].includes(captured.protocol) ||
        original.username || original.password || original.port ||
        captured.username || captured.password || captured.port) return false;
    const stripWww = value => value.toLowerCase().replace(/^www\./, "");
    const trimSlash = value => value.length > 1 ? value.replace(/\/+$/, "") : value;
    return stripWww(original.hostname) === stripWww(captured.hostname) &&
      trimSlash(original.pathname) === trimSlash(captured.pathname) &&
      original.search === captured.search;
  } catch {
    return false;
  }
}

async function requestWaybackOfficialSynopsis(item, record, imdbId, allowWikidataOfficialWebsite = false) {
  let original;
  try { original = new URL(String(item?.url || "").trim()); } catch { return null; }
  const trusted = isTrustedOfficialStoryUrl(original.href) ||
    (allowWikidataOfficialWebsite && isWikidataOfficialWebsiteUrl(original.href));
  if (!trusted) return null;

  // Do not spend archive lookups on generic roots such as netflix.com or
  // studio homepages. A work-specific route is required before querying CDX.
  const segments = original.pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  const key = original.href;
  if (officialArchiveMemo.has(key)) return officialArchiveMemo.get(key);
  const job = (async () => {
    const wait = Math.max(0, officialArchiveNextAt - Date.now());
    officialArchiveNextAt = Date.now() + wait + OFFICIAL_ARCHIVE_INTERVAL_MS;
    if (wait) await sleep(wait);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OFFICIAL_ARCHIVE_TIMEOUT_MS);
    try {
      const cdx = new URL("https://web.archive.org/cdx/search/cdx");
      cdx.searchParams.set("url", original.href);
      cdx.searchParams.set("output", "json");
      cdx.searchParams.set("fl", "timestamp,original");
      cdx.searchParams.set("collapse", "urlkey");
      cdx.searchParams.set("limit", "1");
      cdx.searchParams.append("filter", "statuscode:200");
      cdx.searchParams.append("filter", "mimetype:text/html");
      const indexResponse = await fetch(cdx.href, {
        signal: controller.signal,
        redirect: "follow",
        headers: { "Accept": "application/json,text/plain;q=0.9" }
      });
      if (!indexResponse.ok) return null;
      const indexText = await indexResponse.text();
      if (indexText.length > 12000) return null;
      let rows;
      try { rows = JSON.parse(indexText); } catch { return null; }
      if (!Array.isArray(rows) || rows.length < 2 || !Array.isArray(rows[1])) return null;
      const [timestamp, capturedUrl] = rows[1].map(value => String(value || ""));
      if (!/^\d{14}$/.test(timestamp)) return null;

      let captured;
      try { captured = new URL(capturedUrl); } catch { return null; }
      if (!officialArchiveCaptureMatchesOriginal(original.href, captured.href)) return null;

      const snapshotUrl = "https://web.archive.org/web/" + timestamp + "id_/" + captured.href;
      const snapshotController = new AbortController();
      const snapshotTimer = setTimeout(() => snapshotController.abort(), OFFICIAL_ARCHIVE_TIMEOUT_MS);
      try {
        const response = await fetch(snapshotUrl, {
          signal: snapshotController.signal,
          redirect: "follow",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; CinemaArchiveArchivedSynopsis/1.0; +https://github.com/islamadel206/cinema-archive)",
            "Accept": "text/html,application/xhtml+xml;q=0.9"
          }
        });
        if (!response.ok) return null;
        const contentType = String(response.headers.get("content-type") || "").toLowerCase();
        if (contentType && !/(?:text\/html|application\/xhtml\+xml)/.test(contentType)) return null;
        const html = await response.text();
        if (html.length < 300 || html.length > 3_000_000) return null;

        // Parse using the original trusted URL, not web.archive.org, so identity,
        // title, year and media-type validation still bind to the source publisher.
        const candidate = parseOfficialSynopsisPage(
          html,
          record,
          imdbId,
          original.href,
          "Wayback archived official page",
          allowWikidataOfficialWebsite
        );
        return candidate
          ? { ...candidate, archiveSnapshotUrl: snapshotUrl, archiveSnapshotAt: timestamp }
          : null;
      } finally {
        clearTimeout(snapshotTimer);
      }
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  officialArchiveMemo.set(key, job);
  const result = await job;
  if (!result) officialArchiveMemo.delete(key);
  return result;
}

function officialReaderSourceMatches(originalUrl, reportedUrl, allowWikidataOfficialWebsite = false) {
  try {
    const original = new URL(String(originalUrl || ""));
    const reported = new URL(String(reportedUrl || ""));
    const originalAllowed = isTrustedOfficialStoryUrl(original.href) ||
      (allowWikidataOfficialWebsite && isWikidataOfficialWebsiteUrl(original.href));
    const reportedAllowed = isTrustedOfficialStoryUrl(reported.href) ||
      (allowWikidataOfficialWebsite && isWikidataOfficialWebsiteUrl(reported.href));
    const host = value => value.hostname.toLowerCase().replace(/^www\./, "");
    return originalAllowed && reportedAllowed &&
      original.protocol === "https:" && reported.protocol === "https:" &&
      host(original) === host(reported) &&
      !reported.username && !reported.password && !reported.port;
  } catch {
    return false;
  }
}

function cleanOfficialReaderMarkdown(value) {
  return String(value || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]{1,180})\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/\]\s*\(\s*https?:\/\/[^\s]+.*$/gim, " ")
    .replace(/https?:\/\/[^\s<>()]+/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/(?:^|\n)\s*(?:credits|full credits|cast|full cast|starring|producers?|executive producers?|الاعتمادات|المنتجون(?:\s+التنفيذيون)?|الممثلون|الممثلين|الطاقم)\s*[:：][\s\S]*$/im, " ")
    .replace(/\s+(?:credits|full credits|cast|full cast|starring|producers?|executive producers?|الاعتمادات|المنتجون(?:\s+التنفيذيون)?|الممثلون|الممثلين|الطاقم)\s*[:：][\s\S]*$/iu, " ")
    .replace(/^\s{0,3}#{1,6}\s*#[\w-]+.*$/gm, " ")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/^\s*(?:[-*+] |\d+\. )/gm, "")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/\*\*|__|[*_]/g, "")
    .replace(/\u0060/g, "")
    .replace(/^\s*(?:title|url source|markdown content|description):.*$/gim, " ")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isOfficialReaderPageBoilerplate(value, heading = "") {
  const raw = String(value || "").trim();
  const section = String(heading || "").trim();
  const combined = section + "\n" + raw;
  const uiNoise = /(?:you may also like|may also like|recommended for you|related titles|similar titles|more like this|trending now|now trending|popular on netflix|continue watching|watch now|join now|join the fight|play now|play for free|download now|start streaming|watch trailers?|watch the trailer|learn more|discover more|see trailers?|more ways to watch|more viewing options|قد يعجبك(?:\s+أيضًا|\s+أيضا)?|قد تعجبك|شاهد أيضًا|شاهد ايضا|شاهد المقطورات|شاهد المقطع الدعائي|شاهد العروض الترويجية|تعرف على المزيد|تعرّف على المزيد|اعرف المزيد|انضم إلى|انضم الآن|انضموا إلى|العب الآن|ابدأ اللعب|حمّل الآن|نزّل الآن|ابدأ المشاهدة|ابدأ البث|المزيد من طرق المشاهدة|طرق مشاهدة إضافية|الرائج\s+الآن|يتجه\s+الآن|الأكثر\s+مشاهدة|مقترح لك|مزيد من الأعمال المشابهة|\bcookie (?:settings?|preferences?|notice|policy)\b|\bprivacy (?:notice|choices?)\b|\bdo not sell or share\b|\btargeted advertising\b|\ba plan to suit your needs\b|\bstandard with ads\b|\bterms (?:and|&) conditions\b|\bavailable to users? aged? 18\+\b|ملفات\s+تعريف\s+الارتباط|الكوكيز|تفضيلات\s+إلغاء\s+الاشتراك|إلغاء\s+الاشتراك\s+في\s+بعض|سياسة\s+الخصوصية|إعدادات\s+الخصوصية|المعلومات\s+الشخصية|معرفات\s+الأجهزة|الإعلانات\s+المستهدفة|السماح\s+بالبيع|يجب\s+أن\s+يكون\s+عمرك|الولايات\s+المتحدة\s+فقط|خطة\s+(?:تناسب|تلائم)\s+احتياجاتك|عرض\s+ترويجي\s+صالح|معلومات\s+الاتصال\s+المباشرة|إرسال\s+النموذج\s+أدناه|شروط\s+العرض|قابل\s+للتغيير\s+ويمكن\s+تعديله)/iu;
  const legalOrCommerceNotice = /(?:\bcookie (?:settings?|preferences?|notice|policy)\b|\bwe use cookies\b|\byour cookie preferences\b|\bprivacy notice\b|\bprivacy choices\b|\bpersonal information\b|\bdo not sell or share\b|\btargeted advertising\b|\bterms (?:and|&) conditions\b|ملفات\s+تعريف\s+الارتباط|الكوكيز|تفضيلات\s+إلغاء\s+الاشتراك|إلغاء\s+الاشتراك\s+في\s+بعض|سياسة\s+الخصوصية|إعدادات\s+الخصوصية|المعلومات\s+الشخصية|معرفات\s+الأجهزة|الإعلانات\s+المستهدفة|السماح\s+بالبيع|يجب\s+أن\s+يكون\s+عمرك|الولايات\s+المتحدة\s+فقط|معلومات\s+الاتصال\s+المباشرة|إرسال\s+النموذج\s+أدناه|عرض\s+ترويجي\s+صالح|السعر\s+المخفض|التزام\s+سنوي)/iu;
  const platformMetadata = /(?:\bTV-(?:Y7|G|PG|14|MA)\b|\bPG-13\b|more ways to watch|more viewing options|المزيد من طرق المشاهدة|طرق مشاهدة إضافية)/iu;
  const unrelatedFranchisePromotion = /\b(?:fortnite|galactus|nexus\s+war)\b/iu;
  const episodeHeading = /^(?:s\d{1,2}\s*e\d{1,3}\b|season(?:\s+\d+)?\b|episode(?:\s+\d+)?\b|episodes\b|الموسم(?:\s*[0-9٠-٩]+)?\b|الحلقة(?:\s*[0-9٠-٩]+)?\b|الحلقات\b)/iu;
  const creditsHeading = /^(?:cast|full cast|top cast|starring|credits|full credits|producers?|executive producers?|الممثلون|الممثلين|طاقم التمثيل|الاعتمادات|المنتجون|الطاقم)\s*[:：]?\s*$/iu;
  const episodePage = /\/s\d{1,2}\/e\d{1,3}\b|\/(?:season|episode)[/_-]\d+/iu;
  return uiNoise.test(combined) ||
    legalOrCommerceNotice.test(combined) ||
    platformMetadata.test(combined) ||
    unrelatedFranchisePromotion.test(combined) ||
    episodeHeading.test(section) ||
    creditsHeading.test(section) ||
    episodePage.test(raw) ||
    /\b(?:season|episode)\s+\d{1,2}\b/i.test(raw) ||
    /(?:الموسم|الحلقة)\s*[0-9٠-٩]+/u.test(raw) ||
    /^(?:this|the)\s+episode\b/i.test(raw) ||
    /(?:تحتوي هذه الحلقة|هذه الحلقة|في هذه الحلقة|ملخص الحلقة|الحلقة رقم\s*[0-9٠-٩]+)/u.test(raw);
}

function parseOfficialReaderSynopsis(content, record, requestedUrl, allowWikidataOfficialWebsite = false, discoverySource = "") {
  const raw = String(content || "").trim();
  if (raw.length < 180 || raw.length > 180000) return null;
  const title = decodeHtml(
    raw.match(/^\s*Title:\s*(.+?)\s*$/im)?.[1] ||
    raw.match(/^\s*title:\s*["']?(.+?)["']?\s*$/im)?.[1] || ""
  );
  const source = decodeHtml(
    raw.match(/^\s*URL Source:\s*(https?:\/\/[^\s]+)\s*$/im)?.[1] ||
    raw.match(/^\s*url:\s*["']?(https?:\/\/[^\s"']+)["']?\s*$/im)?.[1] || ""
  );
  if (!source || !officialReaderSourceMatches(requestedUrl, source, allowWikidataOfficialWebsite)) return null;
  const marker = raw.search(/^\s*Markdown Content:\s*$/im);
  let body = marker >= 0 ? raw.slice(marker).replace(/^\s*Markdown Content:\s*/im, "") : raw;
  let pageTitle = title;
  if (!title) {
    const firstHeading = body.match(/^\s{0,3}#{1,3}\s+(.+?)\s*$/m)?.[1] || "";
    if (!exactTitle(cleanOfficialPageTitle(firstHeading), record)) return null;
    pageTitle = firstHeading;
  } else if (!exactTitle(cleanOfficialPageTitle(title), record)) return null;
  if (isSeasonScopedOfficialSeriesPage(record, pageTitle, source)) return null;

  const metadata = (title + "\n" + body.split("\n").slice(0, 24).join("\n")).slice(0, 4200);
  const releaseYears = [...metadata.matchAll(/^\s*(?:release year|release date|premiere date|first aired|first released|released|premiered)\s*[:：|–-]\s*[^\n]{0,80}?((?:19|20)\d{2})\b/gim)]
    .map(match => Number(match[1]));
  if (releaseYears.length && !releaseYears.includes(Number(record.year))) return null;
  const pageSaysSeries = /\b(?:television series|tv series|miniseries|limited series|web series)\b/i.test(metadata);
  const pageSaysMovie = /\b(?:feature film|motion picture|movie)\b/i.test(metadata);
  if ((record.kind === "movie" && pageSaysSeries && !pageSaysMovie) ||
      (record.kind === "series" && pageSaysMovie && !pageSaysSeries)) return null;

  // Retain heading context so episode cards and cast panels never replace the premise.
  const sections = [];
  let heading = "";
  let buffered = [];
  const flush = () => {
    const text = buffered.join("\n").trim();
    if (text) sections.push({ heading, raw: text });
    buffered = [];
  };
  for (const line of body.split(/\r?\n/)) {
    const headingMatch = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*$/);
    if (headingMatch) {
      flush();
      heading = headingMatch[1].trim();
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    buffered.push(line);
  }
  flush();

  const sourceName = officialStorySourceName(source);
  const editorial = isEditorialStoryHost(new URL(source).hostname);
  for (const section of sections) {
    if (isOfficialReaderPageBoilerplate(section.raw, section.heading)) continue;
    const paragraph = cleanOfficialReaderMarkdown(section.raw).replace(/\s+/g, " ").trim();
    if (paragraph.length < 75 || paragraph.length > 2600 ||
        isOfficialReaderPageBoilerplate(paragraph, section.heading)) continue;
    if (/[\u0600-\u06ff]/.test(paragraph)) {
      const arabic = sanitizeArabicPlotText(paragraph, 950, record);
      if (arabic.length >= 120 && isNarrativeOfficialArabicPlot(arabic)) {
        return { arabic, source: sourceName, url: source, official: !editorial, editorial,
          discoverySource: discoverySource || "Official studio/platform" };
      }
      continue;
    }
    const english = premiseOnly(removeNonPlotSentences(paragraph), 1900, EN_SPOILER_CUES);
    if (isNarrativeOfficialPlot(english)) {
      return { english, source: sourceName, url: source, official: !editorial, editorial,
        discoverySource: discoverySource || "Official studio/platform" };
    }
  }
  return null;
}

async function readResponseTextLimited(response, maxBytes) {
  const limit = Math.max(1, Math.floor(Number(maxBytes) || 0));
  const reader = response?.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    return Buffer.byteLength(text, "utf8") <= limit ? text : "";
  }
  const chunks = [];
  let totalBytes = 0;
  try {
    while (totalBytes < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      const remaining = limit - totalBytes;
      const chunk = value.subarray(0, remaining);
      chunks.push(Buffer.from(chunk));
      totalBytes += chunk.byteLength;
      if (chunk.byteLength < value.byteLength || totalBytes >= limit) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } catch {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks, totalBytes).toString("utf8");
}

async function requestOfficialReaderContent(urlValue, allowWikidataOfficialWebsite = false) {
  let original;
  try { original = new URL(String(urlValue || "").trim()); } catch { return null; }
  if (!isTrustedOfficialStoryUrl(original.href) &&
      !(allowWikidataOfficialWebsite && isWikidataOfficialWebsiteUrl(original.href))) return null;
  const wait = Math.max(0, officialReaderNextAt - Date.now());
  officialReaderNextAt = Date.now() + wait + OFFICIAL_READER_INTERVAL_MS;
  if (wait) await sleep(wait);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OFFICIAL_READER_TIMEOUT_MS);
  try {
    const endpoint = "https://r.jina.ai/" + original.href;
    const response = await fetch(endpoint, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "Accept": "text/plain",
        "X-Engine": "auto",
        "X-Respond-With": "markdown",
        "X-Timeout": "8",
        "X-No-Cache": "true"
      }
    });
    if (!response.ok) return null;
    const content = await readResponseTextLimited(response, OFFICIAL_READER_MAX_BYTES);
    if (content.length < 180) return null;
    return content;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getOfficialReaderSynopsisCandidate(item, record) {
  const allowWikidataOfficialWebsite =
    item.discoverySource === "Wikidata work official website" ||
    item.discoverySource === "Wikidata-linked official rights-holder website" ||
    isWorkLinkedOfficialWebsite(item.url, record);
  const content = await requestOfficialReaderContent(item.url, allowWikidataOfficialWebsite);
  if (!content) return null;
  return parseOfficialReaderSynopsis(content, record, item.url, allowWikidataOfficialWebsite, item.discoverySource);
}

function collectOfficialStorySiteCandidates(record, tmdb, tvmaze, imdb, wikidata = null, previous = null) {
  const workSite = normalizeWikidataOfficialWebsiteUrl(wikidata?.officialWebsite);
  const linkedOrganizations = [
    ...(Array.isArray(wikidata?.linkedOfficialWebsites) ? wikidata.linkedOfficialWebsites : []),
    ...(Array.isArray(wikidata?.productionCompanyWebsites) ? wikidata.productionCompanyWebsites : [])
  ].slice().sort((a, b) => {
    const score = item => /(?:studio|production|producer|distributor|network|broadcaster|streaming|publisher)/i
      .test(String(item?.role || "")) ? 1 : 0;
    return score(b) - score(a);
  });

  // Prefer the exact work page, then title-specific links before generic
  // corporate homepages. This keeps work-level links inside the five-URL cap.
  const discoveries = [
    ...(workSite ? [{
      url: workSite,
      discoverySource: "Wikidata work official website",
      wikidataLinked: true
    }] : []),
    { url: tvmaze?.show?.officialSite, discoverySource: "TVmaze officialSite" },
    ...(Array.isArray(imdb?.officialSites) ? imdb.officialSites.map(url => ({
      url, discoverySource: "IMDb official-sites link"
    })) : []),
    { url: tmdb?.detail?.homepage, discoverySource: "TMDB official homepage" },
    ...(!DISCOVER_RIGHTSHOLDER_SOURCES_ONLY && Array.isArray(wikidata?.tmdbLinkedOfficialWebsites)
      ? wikidata.tmdbLinkedOfficialWebsites.slice(0, 3).map(organization => ({
          url: organization.url,
          discoverySource: "TMDB-linked official rights-holder website",
          wikidataLinked: true,
          companyName: organization.name,
          organizationRole: organization.role
        }))
      : []),
    ...linkedOrganizations.slice(0, 2).map(organization => ({
      url: organization.url,
      discoverySource: "Wikidata-linked official rights-holder website",
      wikidataLinked: true,
      companyQid: organization.qid,
      companyName: organization.name,
      organizationRole: organization.role
    }))
  ];
  const previouslyInspectedUrls = new Set();
  const previouslyInspectedHosts = new Set();
  if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY) {
    const previousSources = Array.isArray(previous?.storyAudit?.inspectedSources)
      ? previous.storyAudit.inspectedSources : [];
    const savedSources = [
      ...previousSources,
      ...(previous?.plot?.sourceUrl ? [{
        source: String(previous.plot.source || "Saved plot source"),
        url: previous.plot.sourceUrl
      }] : [])
    ];
    for (const saved of savedSources) {
      const savedSourceName = String(saved?.source || "");
      if (/wikipedia|cinemeta|stremio|mymemory|google translate/i.test(savedSourceName) ||
          /^(?:imdb|tmdb|tvmaze)(?:\s|$)/i.test(savedSourceName)) continue;
      try {
        const url = new URL(String(saved?.url || "").trim());
        if (url.protocol !== "https:" || url.username || url.password || url.port) continue;
        url.hash = "";
        previouslyInspectedUrls.add(url.href);
        previouslyInspectedHosts.add(url.hostname.toLowerCase().replace(/^www\./, ""));
      } catch {}
    }
  }
  const seen = new Set();
  const output = [];
  for (const item of discoveries) {
    const value = String(item.url || "").trim();
    if (!value) continue;
    let normalized;
    try {
      const url = new URL(value);
      url.hash = "";
      normalized = item.wikidataLinked
        ? normalizeWikidataOfficialWebsiteUrl(url.href)
        : (isTrustedOfficialStoryUrl(url.href) ? url.href : "");
      if (!normalized) continue;
      if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY) {
        const host = new URL(normalized).hostname.toLowerCase().replace(/^www\./, "");
        if (previouslyInspectedUrls.has(normalized) || previouslyInspectedHosts.has(host)) continue;
      }
    } catch { continue; }
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    output.push({ url: normalized, discoverySource: item.discoverySource });
    if (output.length >= 5) break;
  }
  return output;
}
function officialSearchDomainsForMetadata(record, entry) {
  const metadata = normalize([
    detailValue(entry, "الشبكة / منصة العرض"),
    detailValue(entry, "شركة الإنتاج"),
    record?.network,
    record?.productionCompany,
    record?.production_company,
    record?.streaming_service,
    record?.platform,
    record?.netflix ? "Netflix" : ""
  ].filter(Boolean).join(" "));
  const mappings = [
    [/netflix|نتفليكس/, "netflix.com"],
    [/walt disney animation|disney animation/, "disneyanimation.com"],
    [/pixar/, "pixar.com"],
    [/lucasfilm/, "lucasfilm.com"],
    [/dreamworks/, "dreamworks.com"],
    [/illumination/, "illumination.com"],
    [/marvel studios|marvel/, "marvel.com"],
    [/skydance/, "skydance.com"],
    [/amblin/, "amblin.com"],
    [/spa studios|sergio pablos/, "thespastudios.com"],
    [/hbo|home box office|max/, "hbo.com"],
    [/\babc\b(?!\s+australia)|american broadcasting/, "abc.com"],
    [/\bcbs\b|cbs studios|columbia broadcasting/, "cbs.com"],
    [/\bnbc\b|nbcuniversal|national broadcasting company/, "nbc.com"],
    [/\busa network\b/, "usanetwork.com"],
    [/\bthe cw\b|\bcw network\b/, "cwtv.com"],
    [/\bmbs\b|mainichi broadcasting/, "mbs.jp"],
    [/amazon mgm studios/, "amazonmgmstudios.com"],
    [/\bmgm\b|metro goldwyn mayer/, "mgm.com"],
    [/amazon studios/, "amazonstudios.com"],
    [/\bprime video\b/, "primevideo.com"],
    [/\bamazon\b(?!\s+(?:mgm|studios)\b)/, "primevideo.com"],
    [/hulu/, "hulu.com"],
    [/paramount\+|paramount plus/, "paramountplus.com"],
    [/paramount pictures|paramount television|paramount global content|paramount/, "paramountpictures.com"],
    [/showtime/, "showtime.com"],
    [/bbc/, "bbc.co.uk"],
    [/fx networks|fx/, "fxnetworks.com"],
    [/amc/, "amc.com"],
    [/disney/, "disneyplus.com"],
    [/apple tv|apple studios/, "tv.apple.com"],
    [/crunchyroll/, "crunchyroll.com"],
    [/adult swim/, "adultswim.com"],
    [/fox/, "fox.com"],
    [/nhk/, "nhk.jp"],
    [/channel 4/, "channel4.com"],
    [/itv/, "itv.com"],
    [/sky/, "sky.com"],
    [/sonyliv/, "sonyliv.com"],
    [/sony|columbia pictures|tristar/, "sonypictures.com"],
    [/20th century|searchlight/, "20thcenturystudios.com"],
    [/warner|new line/, "warnerbros.com"],
    [/universal|focus features/, "universalpictures.com"],
    [/lionsgate/, "lionsgate.com"],
    [/a24/, "a24films.com"],
    [/studiocanal/, "studiocanal.com"],
    [/neon/, "neonrated.com"],
    [/blumhouse/, "blumhouse.com"],
    [/legendary/, "legendary.com"],
    [/gaumont/, "gaumont.com"],
    [/\bbfi\b/, "bfi.org.uk"],
    [/mubi/, "mubi.com"],
    [/janus/, "janusfilms.com"],
    [/curzon/, "curzon.com"],
    [/seven bucks/, "sevenbucks.com"],
    [/ratpac/, "ratpacentertainment.com"],
    [/village roadshow/, "vreg.com"],
    [/chernin entertainment|north road/, "northroadcompany.com"],
    [/film.?nation/, "filmnation.com"],
    [/temple hill/, "templehillent.com"],
    [/rideback/, "rideback.com"],
    [/film\s*i\s*v(?:ä|a)st/, "filmivast.com"],
    [/studio babelsberg/, "studiobabelsberg.com"],
    [/mk2 films|mk2/, "mk2films.com"],
    [/sf studios/, "sfstudios.se"],
    [/cj enm|cjenm|cj entertainment/, "cjenm.com"],
    [/scott free/, "scottfree.com"],
    [/\btoho\b/, "toho.co.jp"],
    [/\bagbo\b/, "agbo.com"],
    [/escape artists/, "escapeartists.com"],
    [/film\s*4 productions|film4/, "film4productions.com"],
    [/jerry bruckheimer/, "jbfilms.com"],
    [/atomic monster/, "atomicmonster.com"],
    [/perfect world pictures|pwpic/, "pwpic.com"],
    [/annapurna/, "annapurna.com"],
    [/miramax/, "miramax.com"],
    [/\bmrc\b/, "mrcstudios.com"],
    [/\bzdf\b/, "zdf.de"],
    [/\barte\b/, "arte.tv"],
    [/france televisions?|france tv/, "france.tv"],
    [/canal\s*\+|canal plus/, "canalplus.com"],
    [/\btf1\b/, "tf1.fr"],
    [/\brai\b/, "rai.it"],
    [/rtve/, "rtve.es"],
    [/atresmedia|atresplayer/, "atresplayer.com"],
    [/\bglobo\b|globoplay/, "globo.com"],
    [/\bcbc\b/, "cbc.ca"],
    [/\bcrave\b/, "crave.ca"],
    [/\bkbs\b/, "kbs.co.kr"],
    [/\bsbs\b/, "sbs.co.kr"],
    [/\bmbc\b/, "imbc.com"],
    [/\bjtbc\b/, "jtbc.co.kr"],
    [/studio dragon/, "studiodragon.net"],
    [/\btoei\b/, "toei.co.jp"],
    [/shochiku/, "shochiku.co.jp"],
    [/kadokawa/, "kadokawa.co.jp"],
    [/fuji tv/, "fujitv.co.jp"],
    [/nippon tv|\bntv\b/, "ntv.co.jp"],
    [/yash raj/, "yrf.com"],
    [/dharma productions?/, "dharmamovies.com"],
    [/zee studios/, "zeestudios.com"],
    [/jio studios/, "jiostudios.com"],
    [/eros international/, "erosnow.com"],
    [/balaji/, "balajitelefilms.com"],
    [/discovery\+|discovery plus/, "discoveryplus.com"],
    [/viaplay/, "viaplay.com"],
    [/tv4/, "tv4play.se"],
    [/svt/, "svtplay.se"],
    [/nrk/, "nrk.no"],
    [/\bdr\b|danish broadcasting/, "dr.dk"],
    [/tv2 denmark|tv 2 denmark/, "tv2.dk"],
    [/tv2 norway|tv 2 norway/, "tv2.no"],
    [/abc australia|australian broadcasting/, "abc.net.au"],
    [/sbs australia/, "sbs.com.au"],
    [/itv studios/, "itvstudios.com"]
  ];
  return [...new Set(
    mappings.filter(([pattern]) => pattern.test(metadata)).map(([, host]) => host)
  )];
}
function officialSearchDomainsForWork(record, entry) {
  const linked = wikidataStoryEntityByUid.get(recordUid(record)) || {};
  const getHost = value => {
    try {
      const normalized = normalizeWikidataOfficialWebsiteUrl(value);
      return normalized
        ? new URL(normalized).hostname.toLowerCase().replace(/^www\./, "")
        : "";
    } catch { return ""; }
  };

  // Search the exact work site, every mapped network/production-company domain,
  // then independently Wikidata-linked rights holders. The final eight-host cap
  // keeps each combined search query bounded even when a work has many producers.
  const workHost = getHost(linked.officialWebsite);
  const metadataDomains = officialSearchDomainsForMetadata(record, entry);
  const organizations = [
    ...(Array.isArray(linked.linkedOfficialWebsites) ? linked.linkedOfficialWebsites : []),
    ...(Array.isArray(linked.productionCompanyWebsites) ? linked.productionCompanyWebsites : []),
    ...(Array.isArray(linked.tmdbLinkedOfficialWebsites) ? linked.tmdbLinkedOfficialWebsites : [])
  ].slice().sort((a, b) => {
    const score = item => /(?:studio|production|producer|distributor|network|broadcaster|streaming|publisher)/i
      .test(String(item?.role || "")) ? 1 : 0;
    return score(b) - score(a);
  });
  const organizationHosts = organizations.map(item => getHost(item?.url)).filter(Boolean);
  const candidateHosts = [...new Set([workHost, ...metadataDomains, ...organizationHosts].filter(Boolean))];
  if (!DISCOVER_RIGHTSHOLDER_SOURCES_ONLY) return candidateHosts.slice(0, 3);

  // A previously inspected homepage must not blacklist its entire studio:
  // search engines may still expose the title-specific page on that host.
  // Suppress only domains whose scoped title search was already recorded.
  const previouslySearchedHosts = new Set(
    (Array.isArray(entry?.storyAudit?.searchedOfficialDomains)
      ? entry.storyAudit.searchedOfficialDomains : [])
      .map(value => String(value || "").trim().toLowerCase().replace(/^www\./, ""))
      .filter(Boolean)
  );
  return candidateHosts.filter(host => !previouslySearchedHosts.has(host)).slice(0, 8);
}
function officialSearchResultUrl(value) {
  const raw = decodeHtml(String(value || "").trim());
  if (!raw) return "";
  try {
    const link = new URL(raw, "https://html.duckduckgo.com");
    if (/(^|\.)duckduckgo\.com$/i.test(link.hostname) && link.pathname.startsWith("/l/")) {
      const destination = link.searchParams.get("uddg");
      return destination ? new URL(destination).href : "";
    }
    return link.href;
  } catch {
    return "";
  }
}

function officialSearchResultMatchesWork(titleValue, hrefValue, record) {
  const resultTitle = normalize(cleanOfficialPageTitle(decodeHtml(String(titleValue || ""))));
  const expectedTitles = workTitleVariants(record).map(normalize).filter(value => value.length >= 4);
  if (expectedTitles.some(expected => resultTitle === expected || resultTitle.includes(expected))) {
    return true;
  }

  // Archive indexes often display a generic result title such as "AFI | Catalog"
  // even when the canonical path is work-specific (e.g. /Film/70240-WHIPLASH).
  // Official studios and institutional archives sometimes expose generic search
  // result titles ("Studio | Films"). Permit an exact work-title URL slug only
  // when the destination is already on a trusted official/editorial host. The
  // fetched page/reader must still pass title, year, media-type and plot checks.
  let url;
  try { url = new URL(String(hrefValue || "")); } catch { return false; }
  if (!isOfficialStoryUrlForWork(url.href, record)) return false;
  let path = "";
  try { path = decodeURIComponent(url.pathname); } catch { path = url.pathname; }
  const slug = normalize(path.split("/").filter(Boolean).pop()
    .replace(/^\d+[-_\s]+/, "").replace(/[-_]+/g, " "));
  return expectedTitles.some(expected => slug === expected || slug.includes(expected));
}

function parseOfficialSearchResults(html, record, discoverySource = "Official-source web search") {
  const output = [];
  const seen = new Set();
  const expectedTitles = workTitleVariants(record)
    .map(normalize).filter(value => value.length >= 4);
  const addResult = (titleValue, hrefValue, snippetValue = "") => {
    const title = decodeHtml(String(titleValue || "")
      .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim());
    const href = decodeHtml(String(hrefValue || "")
      .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim());
    const snippet = decodeHtml(String(snippetValue || "")
      .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim());
    const url = officialSearchResultUrl(href);
    if (!title || !url || !isOfficialStoryUrlForWork(url, record)) return;
    if (!expectedTitles.length ||
        !officialSearchResultMatchesWork(title, url, record)) return;
    if (seen.has(url)) return;
    seen.add(url);
    output.push({
      url, discoverySource,
      searchTitle: title, ...(snippet ? { snippet } : {})
    });
  };

  // Bing RSS exposes the source-page title, canonical URL and search excerpt.
  // Keep the excerpt attached to its official URL for validated fallback use.
  for (const match of String(html || "").matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const item = match[1];
    const title = item.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
    const link = item.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i)?.[1] || "";
    const description = item.match(/<description\b[^>]*>([\s\S]*?)<\/description>/i)?.[1] || "";
    addResult(title, link, description);
    if (output.length >= 5) return output;
  }

  // DuckDuckGo remains a fallback; capture its result snippet as well.
  const source = String(html || "");
  for (const match of source.matchAll(/<a\b[^>]*class=["'][^"']*result__a[^"']*["'][^>]*>[\s\S]*?<\/a>/gi)) {
    const anchor = match[0];
    const href = anchor.match(/\bhref=["']([^"']+)["']/i)?.[1] || "";
    const title = anchor.replace(/^<a\b[^>]*>/i, "").replace(/<\/a>$/i, "");
    const nextResult = source.indexOf('class="result__a"', match.index + anchor.length);
    const blockEnd = nextResult >= 0 ? nextResult : Math.min(source.length, match.index + 2200);
    const resultTail = source.slice(match.index + anchor.length, blockEnd);
    const snippet = resultTail.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span)>/i)?.[1] || "";
    addResult(title, href, snippet);
    if (output.length >= 5) break;
  }
  return output;
}

function officialSearchSnippetCandidate(item, record) {
  if (!item || !isOfficialStoryUrlForWork(item.url, record) ||
      !officialSearchResultMatchesWork(item.searchTitle, item.url, record)) return null;
  const raw = String(item.snippet || "")
    .replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1");
  if (!raw.trim()) return null;
  const cleaned = removeNonPlotSentences(decodeHtml(raw));
  const english = premiseOnly(cleaned, 1000, EN_SPOILER_CUES);
  const editorial = isEditorialStoryHost(new URL(item.url).hostname);
  if (!isNarrativeOfficialPlot(english)) return null;
  return {
    english,
    source: officialStorySourceName(item.url),
    url: item.url,
    official: !editorial,
    editorial,
    discoverySource: item.discoverySource || "Official-source web search"
  };
}

function officialPageExplicitlyConflicts(html, record, imdbId, sourceUrl) {
  const meta = officialPageMeta(html);
  const htmlTitle = decodeHtml(String(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ""));
  const pageTitles = [meta["og:title"], meta["twitter:title"], meta.title, htmlTitle].filter(Boolean);
  const nodes = officialPageJsonLdNodes(html);
  return officialPageHasConflictingWorkIdentity(nodes, record, imdbId, sourceUrl) ||
    (pageTitles.some(value => exactTitle(cleanOfficialPageTitle(value), record)) &&
      nodes.some(node => {
        const types = Array.isArray(node?.["@type"]) ? node["@type"] : [node?.["@type"]];
        return types.some(type => {
          const name = String(type || "").toLowerCase();
          return (record.kind === "movie" && ["tvseries", "tvminiseries", "tvepisode"].includes(name)) ||
            (record.kind === "series" && ["movie", "film"].includes(name));
        });
      }));
}

async function requestOfficialSearchHtml(query, engine = "bing-rss") {
  const searchText = String(query || "").trim();
  if (!searchText) return null;
  const key = engine + "\n" + searchText;
  if (officialSearchMemo.has(key)) return officialSearchMemo.get(key);
  const job = (async () => {
    const wait = Math.max(0, officialSearchNextAt - Date.now());
    officialSearchNextAt = Date.now() + wait + OFFICIAL_SEARCH_INTERVAL_MS;
    if (wait) await sleep(wait);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const endpoint = engine === "duckduckgo-html"
        ? "https://html.duckduckgo.com/html/?" + new URLSearchParams({
            q: searchText, kl: "us-en", kp: "1"
          }).toString()
        : "https://www.bing.com/search?format=rss&" +
          new URLSearchParams({ q: searchText }).toString();
      const response = await fetch(endpoint, {
        signal: controller.signal,
        redirect: "follow",
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; CinemaArchiveOfficialSourceDiscovery/2.0; +https://github.com/islamadel206/cinema-archive)",
          "Accept": engine === "duckduckgo-html"
            ? "text/html,application/xhtml+xml;q=0.9"
            : "application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8"
        }
      });
      if (!response.ok) return null;
      const reader = response.body?.getReader();
      if (!reader) return null;
      const chunks = [];
      let totalBytes = 0;
      while (totalBytes < OFFICIAL_SEARCH_MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value?.byteLength) continue;
        const remaining = OFFICIAL_SEARCH_MAX_BYTES - totalBytes;
        const chunk = value.subarray(0, remaining);
        chunks.push(Buffer.from(chunk));
        totalBytes += chunk.byteLength;
        if (chunk.byteLength < value.byteLength || totalBytes >= OFFICIAL_SEARCH_MAX_BYTES) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
      const html = Buffer.concat(chunks, totalBytes).toString("utf8");
      return html.length >= 250 ? html : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();
  officialSearchMemo.set(key, job);
  const result = await job;
  if (!result) officialSearchMemo.delete(key);
  return result;
}

async function requestOfficialSearchResults(query, record, discoverySource = "Official-source web search") {
  // Bing RSS is the low-payload primary index. Only contact DuckDuckGo when
  // Bing produces no exact-title, trusted-host candidates for this work.
  const primaryHtml = await requestOfficialSearchHtml(query, "bing-rss").catch(() => null);
  const primary = primaryHtml
    ? parseOfficialSearchResults(primaryHtml, record, discoverySource)
    : [];
  if (primary.length) return primary.slice(0, 5);

  const fallbackHtml = await requestOfficialSearchHtml(query, "duckduckgo-html").catch(() => null);
  if (!fallbackHtml) return [];
  return parseOfficialSearchResults(fallbackHtml, record, discoverySource).slice(0, 5);
}

async function discoverOfficialStoryPagesBySearch(record, previous = null, options = {}) {
  const titles = workTitleVariants(record)
    .filter(title => comparableWorkTitle(title).length >= 4)
    .slice(0, 4);
  const year = Number(record?.year);
  if (!titles.length || !Number.isInteger(year)) return [];
  const kindLabel = record.kind === "series" ? "TV series" : "film";
  const domains = officialSearchDomainsForWork(record, previous);

  // One combined query covers every exact-title variant and every official
  // rights-holder domain linked to this work. This replaces serial per-domain
  // and per-alias searches while retaining strict result-level host/title checks.
  const titleClause = "(" + titles.map(title =>
    '"' + String(title).replace(/"/g, "").trim() + '"'
  ).join(" OR ") + ")";
  const domainClause = domains.length
    ? "(" + domains.map(domain => "site:" + domain).join(" OR ") + ")"
    : "";

  // The broad retry deliberately removes site: restrictions. Search indexes can
  // reveal a distributor, broadcaster or production-company domain not present
  // in Wikidata; parseOfficialSearchResults still enforces the trusted-host,
  // exact-title and URL checks before any page can be fetched.
  if (options.archives === true) {
    const archives = Array.isArray(options.domains) && options.domains.length
      ? options.domains
      : (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
        ? ["culture.gouv.fr", "dfi.dk", "eyefilm.nl"]
        : [
            "catalog.afi.com", "bfi.org.uk", "tcm.com", "filmportal.de",
            "cineuropa.org", "festival-cannes.com", "screenaustralia.gov.au",
            "screenireland.ie", "kofic.or.kr", "koreanfilm.or.kr",
            "kmdb.or.kr", "europeanfilmgateway.eu", "culture.gouv.fr",
            "dfi.dk", "eyefilm.nl"
          ]);
    const archiveQuery = [
      titleClause, String(year), kindLabel,
      "(synopsis OR plot OR story OR film database OR archive catalogue OR catalog OR collection OR title record OR film entry OR work record OR filmography)",
      "(" + archives.map(domain => "site:" + domain).join(" OR ") + ")"
    ].join(" ");
    return (await requestOfficialSearchResults(archiveQuery, record, "Institutional archive search")).slice(0, 5);
  }

  if (options.broad === true) {
    const broadQuery = [
      titleClause,
      String(year),
      kindLabel,
      "(official synopsis OR original synopsis OR plot OR story OR premise OR press kit OR production notes OR film synopsis OR series synopsis)"
    ].join(" ");
    return (await requestOfficialSearchResults(
      broadQuery, record, "Broad official-source web search"
    )).slice(0, 5);
  }

  if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY && !domains.length) return [];

  const primaryQuery = [
    titleClause,
    String(year),
    kindLabel,
    "(official synopsis OR plot OR story OR premise OR project)",
    domainClause
  ].filter(Boolean).join(" ");

  const primarySource = "Official-source web search";
  let candidates = await requestOfficialSearchResults(primaryQuery, record, primarySource);
  if (candidates.length) return candidates.slice(0, 5);

  // When the first query has no trusted exact-title result, retry once with
  // broader wording while keeping the same linked rights-holder domains. This
  // also applies to the targeted new-rightsholder pass; it does not reopen a
  // domain that the work's audit has already recorded as searched.
  const backupQuery = [
    titleClause,
    String(year),
    domainClause,
    "(film OR series OR project OR story OR description OR press kit)"
  ].filter(Boolean).join(" ");
  candidates = await requestOfficialSearchResults(backupQuery, record);
  return candidates.slice(0, 5);
}

async function inspectOfficialStoryPages(record, imdbId, discovered) {
  const inspected = [];
  const candidates = [];

  // Stage 1: fetch all candidate official pages directly in parallel. Do not
  // send every blocked/metadata-only page through the slow reader fallback.
  const pageResults = await Promise.all(discovered.map(async item => {
    const allowWikidataOfficialWebsite =
      item.discoverySource === "Wikidata work official website" ||
      item.discoverySource === "Wikidata-linked official rights-holder website" ||
      isWorkLinkedOfficialWebsite(item.url, record);
    const page = await requestOfficialStoryPage(item.url, allowWikidataOfficialWebsite).catch(() => null);
    if (!page) return { item, allowWikidataOfficialWebsite, page: null, outcome: "official-page-unavailable" };

    const candidate = parseOfficialSynopsisPage(
      page.html, record, imdbId, page.url, item.discoverySource, allowWikidataOfficialWebsite
    );
    if (candidate) return { item, candidate, outcome: candidate.editorial
      ? "verified-institutional-archive-premise" : "verified-official-premise" };
    if (officialPageExplicitlyConflicts(page.html, record, imdbId, page.url)) {
      return { item, page, outcome: "official-page-identity-conflict-rejected" };
    }
    return { item, allowWikidataOfficialWebsite, page, outcome: "official-page-premise-rejected" };
  }));

  const readerFallbacks = [];
  for (const result of pageResults) {
    if (result.candidate) {
      inspected.push({
        source: result.candidate.source,
        outcome: result.outcome,
        discoverySource: result.item.discoverySource,
        url: result.candidate.url
      });
      candidates.push(result.candidate);
      continue;
    }

    // Search excerpts are attached to validated official URLs and exact work
    // titles. Use a narrative excerpt before spending time on a remote reader.
    const snippetCandidate = /search/i.test(String(result.item.discoverySource || "")) &&
      result.item.discoverySource !== "Broad official-source web search"
      ? officialSearchSnippetCandidate(result.item, record) : null;
    if (snippetCandidate) {
      inspected.push({
        source: snippetCandidate.source,
        outcome: snippetCandidate.editorial
          ? "verified-institutional-archive-search-snippet"
          : "verified-official-search-snippet",
        discoverySource: result.item.discoverySource,
        url: snippetCandidate.url
      });
      candidates.push(snippetCandidate);
      continue;
    }

    // A direct page may expose a generic anti-bot or region page whose title
    // looks conflicting. Still allow the independent reader to inspect it:
    // the reader parser rechecks the exact work title, source host and premise
    // before it can be accepted.
    readerFallbacks.push(result);
  }

  // Stage 2: at most one reader fallback per work by default. Prefer exact
  // programme/title paths over generic studio homepages, regardless of which
  // metadata provider supplied the URL.
  const readerPriority = item => {
    const source = String(item?.discoverySource || "");
    const base = /search/i.test(source) ? 120
      : source === "TVmaze officialSite" ? 112
      : source === "Wikidata work official website" ? 108
      : source === "IMDb official-sites link" ? 104
      : source === "TMDB official homepage" ? 100
      : source === "TMDB-linked official rights-holder website" ? 98
      : source === "Wikidata-linked official rights-holder website" ? 96 : 80;
    let pathScore = 0;
    try {
      const url = new URL(String(item?.url || ""));
      const segments = url.pathname.split("/").filter(Boolean);
      pathScore = Math.min(segments.length, 4) * 12;
      if (!segments.length) pathScore -= 35;
      if (segments.length === 1 &&
          /^(?:home|shows?|series|tv|browse|catalog|content|programmes?|movies?|films?)$/i.test(segments[0])) {
        pathScore -= 25;
      }
      if (/(?:title|programmes?|series|movies?|films?|shows?)\/[^/]+/i.test(url.pathname)) {
        pathScore += 12;
      }
    } catch {}
    return base + pathScore;
  };
  readerFallbacks.sort((a, b) =>
    readerPriority(b.item) - readerPriority(a.item)
  );
  const selectedReaders = readerFallbacks.slice(0, OFFICIAL_READER_MAX_PER_WORK);
  const selectedUrls = new Set(selectedReaders.map(item => item.item.url));

  for (const result of readerFallbacks) {
    if (!selectedUrls.has(result.item.url)) {
      inspected.push({
        source: officialStorySourceName(result.item.url),
        outcome: "official-reader-skipped-by-per-work-budget",
        discoverySource: result.item.discoverySource,
        url: result.item.url
      });
    }
  }

  const readerResults = await Promise.all(selectedReaders.map(async result => {
    const allowWikidataOfficialWebsite =
      result.item.discoverySource === "Wikidata work official website" ||
      result.item.discoverySource === "Wikidata-linked official rights-holder website" ||
      isWorkLinkedOfficialWebsite(result.item.url, record);
    const archivedCandidate = await requestWaybackOfficialSynopsis(
      result.item, record, imdbId, allowWikidataOfficialWebsite
    ).catch(() => null);
    const readerCandidate = archivedCandidate
      ? null
      : await getOfficialReaderSynopsisCandidate(result.item, record).catch(() => null);
    return { result, archivedCandidate, readerCandidate };
  }));
  for (const { result, archivedCandidate, readerCandidate } of readerResults) {
    const candidate = archivedCandidate || readerCandidate;
    const outcome = archivedCandidate
      ? (archivedCandidate.editorial
        ? "verified-institutional-archive-archived-premise"
        : "verified-official-archived-premise")
      : (readerCandidate?.editorial
        ? "verified-institutional-archive-reader-premise"
        : (readerCandidate
          ? "verified-official-reader-premise"
        : (result.outcome === "official-page-unavailable"
          ? "official-page-and-reader-unavailable"
          : (result.outcome === "official-page-identity-conflict-rejected"
            ? "official-page-identity-conflict-and-reader-rejected"
            : "official-page-or-reader-premise-rejected"))));
    inspected.push({
      source: candidate?.source || officialStorySourceName(result.item.url),
      outcome,
      discoverySource: archivedCandidate
        ? "Wayback archived official page"
        : result.item.discoverySource,
      url: candidate?.url || result.item.url,
      ...(archivedCandidate?.archiveSnapshotUrl ? {
        archiveSnapshotUrl: archivedCandidate.archiveSnapshotUrl,
        archiveSnapshotAt: archivedCandidate.archiveSnapshotAt
      } : {})
    });
    if (candidate) candidates.push(candidate);
  }

  return { inspected, candidates };
}

function collectSavedOfficialStorySiteCandidates(record, previous = null) {
  const inspected = Array.isArray(previous?.storyAudit?.inspectedSources)
    ? previous.storyAudit.inspectedSources : [];
  const output = [];
  const seen = new Set();
  const metadataOnly = /^(?:wikipedia(?: \(.*\))?|imdb|tmdb|themoviedb|tvmaze|cinemeta|stremio|mymemory|google translate)$/i;

  for (const item of inspected) {
    const source = String(item?.source || "").trim();
    if (!source || metadataOnly.test(source)) continue;
    let url;
    try { url = new URL(String(item?.url || "").trim()); } catch { continue; }
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) continue;
    const savedDiscoverySource = String(item?.discoverySource || "").trim();
    const wikidataLinked = savedDiscoverySource === "Wikidata work official website" ||
      savedDiscoverySource === "Wikidata-linked official rights-holder website" ||
      isWorkLinkedOfficialWebsite(url.href, record);
    const trusted = isTrustedOfficialStoryUrl(url.href) ||
      (wikidataLinked && isWikidataOfficialWebsiteUrl(url.href));
    if (!trusted || seen.has(url.href)) continue;
    seen.add(url.href);
    output.push({
      url: url.href,
      discoverySource: wikidataLinked
        ? (savedDiscoverySource === "Wikidata-linked official rights-holder website"
          ? savedDiscoverySource : "Wikidata work official website")
        : (savedDiscoverySource || "Saved official-source audit")
    });
  }
  return output;
}

function collectSkippedOfficialReaderRetryCandidates(record, previous = null) {
  const inspected = Array.isArray(previous?.storyAudit?.inspectedSources)
    ? previous.storyAudit.inspectedSources : [];
  const output = [];
  const seen = new Set();
  for (const item of inspected) {
    if (item?.outcome !== "official-reader-skipped-by-per-work-budget") continue;
    let url;
    try {
      url = new URL(String(item?.url || "").trim());
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.username || url.password || url.port) continue;
    url.hash = "";
    const normalized = url.href;
    if (!isOfficialStoryUrlForWork(normalized, record) || seen.has(normalized)) continue;
    seen.add(normalized);
    output.push({
      url: normalized,
      discoverySource: String(item?.discoverySource || "Saved official-source audit")
    });
  }
  return output;
}

async function getOfficialSynopsisCandidates(record, imdbId, tmdb, tvmaze, imdb, wikidata = null, previous = null) {
  if (RETRY_SKIPPED_OFFICIAL_READERS_ONLY) {
    // Retry only trusted URLs whose reader fallback was skipped by the previous
    // per-work budget. Do not refetch the page, reopen Wayback, or repeat search.
    const discovered = collectSkippedOfficialReaderRetryCandidates(record, previous);
    const selectedReaders = discovered.slice(0, OFFICIAL_READER_MAX_PER_WORK);
    const deferredReaders = discovered.slice(OFFICIAL_READER_MAX_PER_WORK);
    const results = await Promise.all(selectedReaders.map(async item => ({
      item,
      candidate: await getOfficialReaderSynopsisCandidate(item, record).catch(() => null)
    })));
    const inspected = results.map(({ item, candidate }) => ({
      source: candidate?.source || officialStorySourceName(item.url),
      outcome: candidate
        ? (candidate.editorial
          ? "verified-institutional-archive-reader-premise"
          : "verified-official-reader-premise")
        : "official-reader-retry-no-verified-premise",
      discoverySource: item.discoverySource,
      url: candidate?.url || item.url
    }));
    // Preserve over-budget candidates for a later bounded retry, while ensuring
    // failed reader attempts are not silently queued again.
    inspected.push(...deferredReaders.map(item => ({
      source: officialStorySourceName(item.url),
      outcome: "official-reader-skipped-by-per-work-budget",
      discoverySource: item.discoverySource,
      url: item.url
    })));
    return {
      discovered: selectedReaders,
      candidates: results.filter(item => item.candidate).map(item => ({
        ...item.candidate,
        discoverySource: item.item.discoverySource
      })),
      inspected,
      searchAttempted: false,
      archiveSearchAttempted: false,
      broadOfficialSearchAttempted: false,
      broadSearchDiscovered: 0,
      broadSearchVerifiedPremises: 0,
      searchedOfficialDomains: [],
      searchedInstitutionalDomains: []
    };
  }
  const reuseSavedOnly = REUSE_SAVED_OFFICIAL_SOURCES_ONLY;
  const discovered = reuseSavedOnly
    ? collectSavedOfficialStorySiteCandidates(record, previous)
    : collectOfficialStorySiteCandidates(record, tmdb, tvmaze, imdb, wikidata, previous);
  const primary = await inspectOfficialStoryPages(record, imdbId, discovered);
  const allDiscovered = discovered.slice();
  const allInspected = primary.inspected.slice();
  const allCandidates = primary.candidates.slice();
  let searchAttempted = false;
  let archiveSearchAttempted = false;
  let broadOfficialSearchAttempted = false;
  let broadSearchDiscovered = 0;
  let broadSearchVerifiedPremises = 0;
  let searchedOfficialDomains = [];
  let searchedInstitutionalDomains = [];

  const normalizeAuditedUrl = value => {
    try {
      const url = new URL(String(value || "").trim());
      if (url.protocol !== "https:") return "";
      url.hash = "";
      return url.href;
    } catch { return ""; }
  };
  const previouslyInspectedUrls = new Set([
    ...(Array.isArray(previous?.storyAudit?.inspectedSources)
      ? previous.storyAudit.inspectedSources.map(item => item?.url) : []),
    previous?.plot?.sourceUrl
  ].map(normalizeAuditedUrl).filter(Boolean));

  const inspectSearchResults = async searched => {
    const known = new Set(allDiscovered.map(item => normalizeAuditedUrl(item.url)).filter(Boolean));
    const additional = [];
    for (const item of searched) {
      const url = normalizeAuditedUrl(item?.url);
      if (!url || known.has(url) || previouslyInspectedUrls.has(url)) continue;
      known.add(url);
      additional.push(item);
    }
    if (!additional.length) return 0;
    const inspectedSearch = await inspectOfficialStoryPages(record, imdbId, additional);
    allDiscovered.push(...additional);
    allInspected.push(...inspectedSearch.inspected);
    allCandidates.push(...inspectedSearch.candidates);
    return additional.length;
  };

  // Search only unresolved ranks. Search linked rights-holder domains once per
  // work, and never fetch an exact URL that this work already had inspected.
  if (!reuseSavedOnly && process.argv.includes("--discover-official-sources") &&
      storySourceRank(previous?.plot) < 7) {
    const officialDomains = DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
      ? officialSearchDomainsForWork(record, previous)
      : [];
    let discoveredCount = 0;
    let archiveCount = 0;
    let broadCount = 0;

    if (!DISCOVER_RIGHTSHOLDER_SOURCES_ONLY || officialDomains.length) {
      searchAttempted = true;
      searchedOfficialDomains = officialDomains;
      const searched = await discoverOfficialStoryPagesBySearch(record, previous).catch(() => []);
      discoveredCount = await inspectSearchResults(searched);
      if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY) {
        allInspected.push({
          source: "Official-source web search",
          outcome: discoveredCount
            ? "work-linked-official-domains-searched-with-results"
            : "work-linked-official-domains-searched-no-results",
          discoverySource: "Official-source web search",
          searchedDomains: officialDomains
        });
      }
    } else {
      allInspected.push({
        source: "Official-source web search",
        outcome: "no-unsearched-work-linked-official-domains",
        discoverySource: "Official-source web search",
        searchedDomains: []
      });
    }

    const hasSubstantialOfficialPremise = () => allCandidates.some(item =>
      item.editorial !== true &&
      (String(item.english || "").trim().length >= 240 ||
       String(item.arabic || "").trim().length >= 180)
    );
    const hasSubstantialInstitutionalPremise = () => allCandidates.some(item =>
      item.editorial === true &&
      (String(item.english || "").trim().length >= 240 ||
       String(item.arabic || "").trim().length >= 180)
    );

    // Expand beyond the three archives used by v25. These domains are all
    // independently allowlisted as editorial sources and already have strict
    // title/year/media-type/narrative identity checks before acceptance.
    // Also exclude hosts already searched as work-linked rights holders.
    const previouslySearchedArchiveDomains = new Set([
      ...(Array.isArray(previous?.storyAudit?.searchedInstitutionalDomains)
        ? previous.storyAudit.searchedInstitutionalDomains : []),
      ...(Array.isArray(previous?.storyAudit?.searchedOfficialDomains)
        ? previous.storyAudit.searchedOfficialDomains : [])
    ].map(value => String(value || "").trim().toLowerCase().replace(/^www\./, ""))
      .filter(Boolean));
    const archiveDomains = DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
      ? [...EDITORIAL_STORY_HOSTS].filter(host => !previouslySearchedArchiveDomains.has(host))
      : [];

    if (!hasSubstantialOfficialPremise() &&
        (!DISCOVER_RIGHTSHOLDER_SOURCES_ONLY || archiveDomains.length)) {
      archiveSearchAttempted = true;
      searchedInstitutionalDomains = archiveDomains;
      const archiveResults = await discoverOfficialStoryPagesBySearch(
        record,
        previous,
        DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
          ? { archives: true, domains: archiveDomains }
          : { archives: true }
      ).catch(() => []);
      archiveCount = await inspectSearchResults(archiveResults);
      if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY) {
        allInspected.push({
          source: "Institutional archive search",
          outcome: archiveCount
            ? "new-institutional-domains-searched-with-results"
            : "new-institutional-domains-searched-no-results",
          discoverySource: "Institutional archive search",
          searchedDomains: archiveDomains
        });
      }
    }

    const broadAlreadySearched = previous?.storyAudit?.broadOfficialSearchAttempted === true;
    if (!broadAlreadySearched &&
        !hasSubstantialOfficialPremise() && !hasSubstantialInstitutionalPremise()) {
      broadOfficialSearchAttempted = true;
      const searchPremisesBeforeBroad = allCandidates.filter(item =>
        item.discoverySource === "Broad official-source web search"
      ).length;
      const broad = await discoverOfficialStoryPagesBySearch(
        record, previous, { broad: true }
      ).catch(() => []);
      broadCount = await inspectSearchResults(broad);
      broadSearchDiscovered = broadCount;
      const searchPremisesAfterBroad = allCandidates.filter(item =>
        item.discoverySource === "Broad official-source web search"
      ).length;
      broadSearchVerifiedPremises = Math.max(
        0, searchPremisesAfterBroad - searchPremisesBeforeBroad
      );
      allInspected.push({
        source: "Official-source web search",
        outcome: broadCount
          ? "broad-official-search-returned-trusted-pages"
          : "broad-official-search-no-trusted-results",
        discoverySource: "Official-source web search"
      });
    }

    if ((searchAttempted || archiveSearchAttempted) &&
        !discoveredCount && !archiveCount && !broadCount) {
      allInspected.push({
        source: "Official-source web search",
        outcome: "no-trusted-official-or-archive-search-results",
        discoverySource: "Official-source web search"
      });
    }
  }
  if (!allDiscovered.length) {
    allInspected.push({ source: "Official studio/platform", outcome: "no-verified-official-site-url" });
  }
  return {
    discovered: allDiscovered, candidates: allCandidates,
    inspected: allInspected, searchAttempted, archiveSearchAttempted,
    broadOfficialSearchAttempted, broadSearchDiscovered, broadSearchVerifiedPremises,
    searchedOfficialDomains, searchedInstitutionalDomains
  };
}


function parseImdbTitlePage(html, record, imdbId, sourceUrl) {
  const validId = String(imdbId || "").trim();
  if (!/^tt\d{5,12}$/.test(validId)) return null;
  let pathname = "";
  try { pathname = new URL(sourceUrl).pathname; } catch { return null; }
  if (!pathname.includes("/title/" + validId)) return null;

  const nodes = [];
  for (const match of String(html || "").matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsed = JSON.parse(match[1]);
      const collect = value => {
        if (Array.isArray(value)) value.forEach(collect);
        else if (value && typeof value === "object") {
          if (Array.isArray(value["@graph"])) collect(value["@graph"]);
          else nodes.push(value);
        }
      };
      collect(parsed);
    } catch {
      // Ignore malformed JSON-LD blocks and continue with other structured data.
    }
  }

  const expectedType = record.kind === "movie"
    ? new Set(["Movie"])
    : new Set(["TVSeries", "TVMiniSeries", "TVEpisode"]);
  const matches = nodes.filter(node => {
    const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
    return types.some(type => expectedType.has(String(type || ""))) &&
      exactTitle(node.name, record) &&
      firstYear(node.datePublished || node.startDate || node.dateCreated) === Number(record.year);
  });
  if (matches.length !== 1) return null;

  const meta = matches[0];
  const identityUrl = String(meta.url || meta.mainEntityOfPage?.["@id"] || meta.mainEntityOfPage?.url || "");
  const identityMatch = identityUrl.match(/\/title\/(tt\d{5,12})/i);
  if (identityMatch && identityMatch[1] !== validId) return null;
  const names = value => {
    const list = Array.isArray(value) ? value : (value ? [value] : []);
    return [...new Set(list.map(item => typeof item === "string" ? item : String(item?.name || "").trim())
      .filter(Boolean))].slice(0, 12);
  };
  const detailBlock = testId => {
    const marker = 'data-testid="' + testId + '"';
    const at = String(html || "").indexOf(marker);
    if (at < 0) return [];
    const start = String(html).lastIndexOf("<li", at);
    const end = String(html).indexOf("</li>", at);
    if (start < 0 || end < 0) return [];
    const block = String(html).slice(start, end);
    return [...block.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)]
      .map(item => decodeHtml(item[1])).filter(Boolean);
  };
  const detailLinks = testId => {
    const marker = 'data-testid="' + testId + '"';
    const at = String(html || "").indexOf(marker);
    if (at < 0) return [];
    const start = String(html).lastIndexOf("<li", at);
    const end = String(html).indexOf("</li>", at);
    if (start < 0 || end < 0) return [];
    const block = String(html).slice(start, end);
    return [...block.matchAll(/<a\b[^>]*>/gi)]
      .map(match => match[0].match(/\bhref=["']([^"']+)["']/i)?.[1] || "")
      .map(href => {
        try { return new URL(href, sourceUrl).href; } catch { return ""; }
      })
      .filter(Boolean);
  };
  const directors = names(meta.director);
  const cast = names(meta.actor || meta.actors);
  const officialSites = [...new Set([
    ...detailLinks("title-details-officialsites"),
    ...(Array.isArray(meta.sameAs) ? meta.sameAs : [meta.sameAs])
  ].map(value => String(value || "").trim())
    .filter(value => isTrustedOfficialStoryUrl(value)))].slice(0, 8);
  const countries = [...new Set([...names(meta.countryOfOrigin), ...detailBlock("title-details-origin")])].slice(0, 5);
  const languages = [...new Set([...names(meta.inLanguage), ...detailBlock("title-details-languages")])].slice(0, 5);
  const productionCompanies = names(meta.productionCompany);
  const metaTags = String(html || "").match(/<meta[^>]*>/gi) || [];
  const descriptionTag = metaTags.find(tag =>
    /(?:name|property)=["'](?:description|og:description)["']/i.test(tag) && /content=/i.test(tag)
  );
  const htmlDescription = descriptionTag?.match(/content=["']([^"']+)["']/i)?.[1] || "";
  return {
    id: validId,
    source: "IMDb",
    url: sourceUrl,
    meta,
    description: decodeHtml(meta.description || htmlDescription),
    directors,
    cast,
    runtime: String(meta.duration || ""),
    countries,
    languages,
    productionCompanies,
    officialSites
  };
}

async function getImdbTitleDetails(record, imdbId) {
  const id = String(imdbId || "").trim();
  if (!/^tt\d{5,12}$/.test(id)) return null;
  const url = "https://www.imdb.com/title/" + encodeURIComponent(id) + "/";
  if (imdbPageMemo.has(url)) return imdbPageMemo.get(url);
  const job = (async () => {
    const wait = Math.max(0, imdbPageNextAt - Date.now());
    imdbPageNextAt = Date.now() + wait + IMDB_PAGE_INTERVAL_MS;
    if (wait) await sleep(wait);
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          redirect: "follow",
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; CinemaArchiveMetadata/1.0; +https://github.com/islamadel206/cinema-archive)",
            "Accept": "text/html,application/xhtml+xml"
          }
        });
        if (response.status === 429 || response.status >= 500) {
          if (attempt === 0) {
            const retry = Number(response.headers.get("retry-after"));
            await sleep(Math.min(12000, Math.max(1800, retry * 1000 || 1800)));
            continue;
          }
          return null;
        }
        if (!response.ok) return null;
        const finalUrl = response.url || url;
        const html = await response.text();
        return parseImdbTitlePage(html, record, id, finalUrl);
      } catch {
        if (attempt === 1) return null;
        await sleep(500);
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  })();
  imdbPageMemo.set(url, job);
  const result = await job;
  if (!result) imdbPageMemo.delete(url);
  return result;
}

function cleanWikipediaSourceText(text, language = "en") {
  let value = String(text || "").replace(/\[[0-9]+\]/g, " ");
  if (language === "ar") {
    value = value
      .replace(/\[\s*(?:تعديل|تحرير|عدل)(?:\s*\|\s*(?:مصدر\s+(?:التعديل|التحرير)|(?:تعديل|تحرير|عدل)\s+المصدر|تحرير\s+المصدر|تعديل))?\s*\]/giu, " ")
      .replace(/\[\s*(?:تعديل|تحرير|عدل)\s*\|\s*/giu, " ")
      .replace(/^\s*(?:ملخص\s+(?:المؤامرة|القصة|الحبكة|الأحداث)|الفرضية|ملخص|الحبكة|القصة|مؤامرة|المؤامرة|الملخص)\s*(?::|：|[-–—])?\s*/u, " ");
  } else {
    value = value
      .replace(/\[\s*edit(?:\s*\|\s*edit source)?\s*\]/gi, " ")
      .replace(/^\s*(?:plot summary|plot synopsis|plot|synopsis|premise|story|summary|overview)\s*(?::|：|[-–—])?\s*/i, " ");
  }
  return value.replace(/\s+/g, " ").trim();
}

function isArabicEncyclopediaLeadSentence(sentence) {
  const value = String(sentence || "").replace(/\s+/g, " ").trim();
  if (!value) return false;
  const matches = pattern => pattern.test(value);
  return matches(/^(?:(?:هذا|هذه)\s+)?(?:(?:هو|هي|إنه|إنها|أنت|يعد|يُعد|تعد|تُعد|يعتبر|يُعتبر)\s+)?(?:الفيلم|الفلم|مسلسل|المسلسل|فيلم|عمل|العمل|سلسلة|السلسلة|الجزء|التكملة|تتمة|الفصل|الدفعة|عرض\s+عرضي|عرض\s+فرعي)(?=[\s،,؛:.؟]|$)/iu) ||
    // Wikipedia also places the title before "is a film/series": "Title هو فلم غموض".
    matches(/^.{1,105}(?:هو|هي|إنه|إنها)\s+(?:الفيلم|الفلم|فلم|فيلم|مسلسل|المسلسل|سلسلة|عمل\s+تلفزيوني)(?=[\s،,؛:.؟]|$)/iu) ||
    matches(/^(?:يعد|يُعد|تعد|تُعد|يعتبر|يُعتبر)\s+.{0,135}(?:فيلم|فلم|مسلسل|دراما|كوميديا|مقدمة|تكملة|تتمة|الجزء|الفصل|سلسلة|السلسلة|عرض\s+عرضي|عرض\s+فرعي)(?=[\s،,؛:.؟]|$)/iu) ||
    matches(/^.{1,90}(?:عبارة\s+عن|بمثابة)\s+(?:دراما|كوميديا|مسلسل|فيلم|سلسلة|حكاية)(?=[\s،,؛:.؟]|$)/iu) ||
    matches(/^(?:يشارك|شاركت|شارك|يضم|تضم|يتضمن|تتضمن|يؤدي|تؤدي|قام|قامت|أدى|أدت|أخرج|أخرجت|كتب|كتبت|من\s+إخراج|من\s+تأليف|من\s+إنتاج|تم\s+تطوير|تم\s+إنتاج|تم\s+تصوير|بدأ\s+التطوير|بدأ\s+العمل|في\s+عام\s+\d{4})(?=[\s،,؛:.؟]|$)/iu) ||
    matches(/(?:^|[،,:؛]\s*)(?:(?:هو|هي|إنه|إنها)\s+)?(?:فيلم|فلم|مسلسل|عمل\s+تلفزيوني)(?=[\s،,؛:.؟]|$)/iu);
}

const AR_OPENING_STORY_CUE = /(تدور(?:\s+أحداث)?|يتابع|تتابع|يتتبع|تتتبع|يتبع|تتبع|يركز|تركز|يروي|تروي|يحكي|تحكي|يسعى|تسعى|يواجه|تواجه|يخوض|تخوض|يكافح|تكافح|يبحث|تبحث|يحمي|تحمي|ينتقل|تنتقل|يسافر|تسافر|يعود|تعود|ينتقم|تنتقم|يلتقي|تلتقي|ينضم|تنضم|يضطر|تضطر|يقرر|تقرر|يستيقظ|تستيقظ|يجد|تجد|يُجبر|تُجبر|يجبر|تجبر|يختفي|تختفي|يلاحق|تلاحق|يطارد|تطارد|يتلقى|تتلقى|يقود|تقود|ينقذ|تنقذ|يدخل|تدخل|يخرج|تخرج|يتعرض|تتعرض|يصبح|تصبح|يمتلك|تمتلك|يتحول|تتحول|يكتسب|تكتسب|يهرب|تهرب|ينجو|تنجو|يعثر|تعثر|يظهر|تظهر|يشرع|تشرع|يبدأ|تبدأ|يرث|ترث|يستكشف|تستكشف|يتعاون|تتعاون|يتعقب|تتعقب|يختار|تختار|يفقد|تفقد|يخسر|تخسر|يعمل|تعمل|يعيش|تعيش|يريد|تريد|يفضل|تفضل|يأتي|تأتي|يستعين|تستعين|يُرسل|ترسل|يجب\s+على|يتعين\s+على|يتعين\s+عليه|يتعين\s+عليها|يتوجب\s+على|يحاول|تحاول|تتشابك|تتقاطع|يتم\s+اختطاف|تم\s+اختطاف|يتم\s+احتجاز|تم\s+احتجاز|يتم\s+سحب|يُسحب|يتنبأ|يغامر|يراهن|يتجول|يتبادل|تتبادل|يجتمع|تجتمع|يقترب|تقترب|يتحدى|تتحدى|يُكلّف|يكلف|يُجند|يتولى|تتولى|تُكلف|تكلف|يدرك|تدرك|يحل|تحل|يصور|تصور|يسلم|يُجبر|يُختطف|تُختطف)/iu;

function stripArabicEncyclopediaLead(text, kind = "") {
  let value = String(text || "").replace(/\s+/g, " ").trim();
  if (!value) return "";
  value = value
    .replace(/^\s*[^.!؟]{1,90}\(\s*(?:بالإنجليزية|الإنجليزية|بالإسبانية|بالسويدية|بالفرنسية|بالألمانية|باليابانية|بالكورية|بالهندية|بالصينية)\s*:[^)]*\)\s*[،,:؛–—-]?\s*/iu, "")
    .replace(/\s*\((?:بالإنجليزية|الإنجليزية|بالإسبانية|بالسويدية|بالفرنسية|بالألمانية|باليابانية|بالكورية|بالهندية|بالصينية)\s*:[^)]*\)/giu, " ")
    .replace(/(?:مضاءة|حرفيًا|حرفيا)\s*\.?/giu, " ")
    .replace(/\s+/g, " ").trim();
  const sentences = value.match(/[^.!?؟]+[.!?؟]+|[^.!?؟]+$/g) || [value];
  const output = [];
  let opening = true;
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (opening && isArabicEncyclopediaLeadSentence(sentence)) {
      const cue = AR_OPENING_STORY_CUE.exec(sentence);
      if (cue && cue.index > 0 && cue.index < 240) {
        let remaining = sentence.slice(cue.index)
          .replace(/^[\s،,:؛–—-]+/u, "")
          .replace(/^و(?=(?:تدور|يتابع|يتتبع|يتبع|يركز|يروي|يحكي|يسعى|يواجه|يخوض|يكافح|يبحث|يحمي|ينتقل|يسافر|يعود|يلتقي|ينضم|يضطر|يقرر|يستيقظ|يجد|يختفي|يلاحق|يطارد|يقود|ينقذ|يدخل|يخرج|يتعرض|يصبح|يتحول|يبدأ|يرث|يستكشف|يتعاون|يختار|يفقد|يخسر|يعمل|يعيش|يريد|يأتي|يعثر|يظهر|يشرع|يتحدى|يحاول))/u, "");
        if (kind === "series") {
          remaining = remaining.replace(/^(تدور\s+أحداث|تدور\s+القصة|يتبع|تتبع|يستعرض|يعرض|يتناول)\s+الفيلم\b/u, "$1 المسلسل");
        } else if (kind === "movie") {
          remaining = remaining.replace(/^(تدور\s+أحداث|تدور\s+القصة|يتبع|تتبع|يستعرض|يعرض|يتناول)\s+المسلسل\b/u, "$1 الفيلم");
        }
        if (remaining) output.push(remaining);
      }
      continue;
    }
    output.push(sentence);
    opening = false;
  }
  return output.join(" ").replace(/\s+/g, " ").trim();
}


function stripOfficialPageMarketingPreamble(text, language = "en") {
  let value = String(text || "").replace(/\s+/g, " ").trim();
  if (!value) return "";
  if (language === "en") {
    // Disney catalogue pages sometimes prepend format availability and a genre
    // list to the actual logline. Keep the work-specific synopsis, not the sale copy.
    value = value.replace(
      /^\s*on\s+blu[ -]?ray\b[\s\S]{0,650}?(?=disney[’']s\s+(?:film|movie)\s+(?:journeys|takes|follows)\b)/iu,
      ""
    );
    // Strip standalone physical/digital-release notices before a plot sentence.
    value = value.replace(
      /^\s*(?:now\s+on|available\s+now\s+on|available\s+on)\s+(?:digital|4k|blu[ -]?ray|dvd)[^.!?؟]{0,260}[.!?؟]\s*/iu,
      ""
    );
  } else {
    const hasDistributionPreamble = /(?:blu[ -]?ray|\bdvd\b|\bdigital\b|disney\+|يتم\s+الآن\s+بث|متوفر\s+الآن|متاح\s+الآن)/iu.test(value.slice(0, 650));
    if (hasDistributionPreamble) {
      const anchors = [
        /disney\s+تقدم/iu,
        /(?:تدور|يتابع|تتبع|ينطلق|تجد|يجد|يواجه|يولد|تولد|يستعد|يحاول|تحاول|عندما|بعد)\b/iu,
        /في\s+(?:قصة|مغامرة)\b/iu
      ];
      const positions = anchors.map(pattern => {
        const match = pattern.exec(value);
        return match ? match.index : -1;
      }).filter(index => index > 0 && index < 650);
      if (positions.length) value = value.slice(Math.min(...positions));
    }
  }
  return value.trim();
}

function isOfficialPromotionalSentence(sentence, language = "en") {
  const value = String(sentence || "").replace(/\s+/g, " ").trim();
  if (!value) return false;
  if (language === "ar") {
    return /^(?:شاهد(?:وا)?\s+(?:المقطورات|المقطع\s+الدعائي|الإعلان|الإعلانات)|تعرف\s+على\s+المزيد|تعرّف\s+على\s+المزيد|اعرف\s+المزيد|اكتشف\s+المزيد|شاهد\s+الآن|متوفر\s+الآن|متاح\s+الآن|يتم\s+الآن\s+بث|يعرض\s+الآن)/iu.test(value);
  }
  return /^(?:watch\s+(?:the\s+)?trailers?|see\s+(?:the\s+)?trailers?|watch\s+now|learn\s+more|discover\s+more|explore\s+more|stream\s+now|now\s+streaming|available\s+now|on\s+(?:blu[ -]?ray|dvd|digital)\b)/iu.test(value);
}

function removeNonPlotSentences(text, language = "en") {
  const base = cleanWikipediaSourceText(text, language);
  const cleaned = stripOfficialPageMarketingPreamble(base, language);
  const sentences = cleaned.match(/[^.!?؟]+[.!?؟]+|[^.!?؟]+$/g) || [cleaned];
  const seen = new Set();
  const kept = [];
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence || isOfficialPromotionalSentence(sentence, language)) continue;
    if (NON_PLOT_SENTENCE.test(sentence)) continue;
    if (/(?:خطأ استشهاد|توجد علامات\s*<ref\b|<ref\b|<\/ref>|Cite error|citation error|\{\{\s*(?:efn|reflist|notelist)\b|المراجع لن تظهر بدون قالب)/iu.test(sentence)) continue;
    if (language === "ar") {
      if (AR_STORY_METADATA_CUES.test(sentence)) continue;
      if (AR_RELEASE_METADATA_CUES.test(sentence) && !AR_STRONG_STORY_SIGNAL.test(sentence)) continue;
      if (isArabicEncyclopediaLeadSentence(sentence) &&
          !AR_OPENING_STORY_CUE.test(sentence)) continue;
      if (AR_METADATA_SENTENCE.test(sentence) && !AR_STRONG_STORY_SIGNAL.test(sentence)) continue;
    } else if (EN_METADATA_SENTENCE.test(sentence) && !EN_STRONG_STORY_SIGNAL.test(sentence)) {
      continue;
    }
    const key = normalize(sentence);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(sentence);
  }
  return kept.join(" ").replace(/\s+/g, " ").trim();
}
function premiseOnly(text, max = 1900, cue = EN_SPOILER_CUES) {
  const value = String(text || "").replace(/\s+/g, " ").replace(/\[[0-9]+\]/g, "").trim();
  if (!value) return "";
  const sentences = value.match(/[^.!?؟]+[.!?؟]+|[^.!?؟]+$/g) || [value];
  const safe = [];
  let used = 0;
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    const hit = cue.exec(sentence);
    cue.lastIndex = 0;
    if (hit) {
      const lead = sentence.slice(0, hit.index).replace(/[,:;–—-]+$/, "").trim();
      if (!safe.length && lead.length >= 75) safe.push(lead);
      break;
    }
    if (safe.length >= 7 || used >= max) break;
    // A trailing ellipsis marks an unfinished source sentence. Keep preceding
    // complete premise sentences, but never publish that dangling fragment.
    if (/(?:…|\.{3})\s*$/.test(sentence)) {
      if (safe.length) break;
      break;
    }
    const remaining = max - used;
    if (sentence.length > remaining) {
      // Stop at the last complete sentence whenever one is already available.
      // Only a single overlong sentence remains truncated (and is still caught
      // by the strict quality gate) rather than cutting a new fragment after a valid premise.
      if (safe.length) break;
      const part = sentence.slice(0, Math.max(0, remaining - 1));
      const cut = part.lastIndexOf(" ");
      if (cut > Math.min(100, remaining * .58)) safe.push(part.slice(0, cut).replace(/[,:;–—-]+$/, "") + "…");
      break;
    }
    safe.push(sentence);
    used += sentence.length + 1;
    if (safe.length >= 7) break;
  }
  return safe.join(" ").replace(/\s+/g, " ").trim();
}
function sanitizeArabicPlotText(text, max = 2450, record = null) {
  const cleaned = removeNonPlotSentences(
    cleanWikipediaSourceText(String(text || ""), "ar"),
    "ar"
  );
  const leadCleaned = stripArabicEncyclopediaLead(cleaned, record?.kind || "");
  return premiseOnly(leadCleaned, max, AR_SPOILER_CUES);
}

function looksLikeCastOrBiography(text) {
  const t = String(text || "").slice(0, 900).toLowerCase();
  const metadataOrBiography = /\b(created by|developed by|written by|directed by|starring|featuring|cast includes|the cast includes|is an american actor|is a british actor|is an american filmmaker|based on the life of|biographical film about|is a television series created by|was composed by|soundtrack was)\b/.test(t);
  // Reject metadata-only text, not genuine narrative text following a brief credit phrase.
  return metadataOrBiography && !EN_STORY_SIGNAL.test(t);
}
function isNarrativePlot(text) {
  const t = String(text || "").trim();
  const words = t.split(/\s+/).filter(Boolean).length;
  if (t.length < 130 || words < 20 || looksLikeCastOrBiography(t)) return false;
  if (NON_PLOT_SENTENCE.test(t) && !EN_STORY_SIGNAL.test(t)) return false;
  return (EN_STORY_SIGNAL.test(t) || EN_ADDITIONAL_STORY_SIGNAL.test(t)) &&
    (EN_STRONG_STORY_SIGNAL.test(t) || EN_ADDITIONAL_STORY_SIGNAL.test(t));
}
function isNarrativeOfficialPlot(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (isOfficialReaderPageBoilerplate(t)) return false;
  const words = t.split(/\s+/).filter(Boolean).length;
  const signal = /\b(?:led by|is led by|set on|story about|shares? (?:these |their )?adventures|is threatened by|determined to|aims? to|is tasked with|joins? forces|teams? up|decides? to|works? to|strives? to|looks? to|pursues?|escapes?|survives?|investigates?|uncovers?|seeks? to|tries? to|embarks? on|must\s+\w+)\b/i;
  if (t.length < 85 || words < 12 || looksLikeCastOrBiography(t)) return false;
  if (NON_PLOT_SENTENCE.test(t) && !EN_STORY_SIGNAL.test(t) && !signal.test(t)) return false;
  return (EN_STORY_SIGNAL.test(t) || EN_ADDITIONAL_STORY_SIGNAL.test(t) || signal.test(t)) &&
    (EN_STRONG_STORY_SIGNAL.test(t) || EN_ADDITIONAL_STORY_SIGNAL.test(t) || signal.test(t));
}

function isNarrativeOfficialArabicPlot(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  if (isOfficialReaderPageBoilerplate(t)) return false;
  const words = t.split(" ").filter(Boolean).length;
  if (t.length < 120 || words < 15 || !/[\u0600-\u06FF]/.test(t)) return false;
  if (AR_BIOGRAPHY_CUES.test(t) &&
      !(AR_STRONG_STORY_SIGNAL.test(t) || AR_OFFICIAL_STRONG_STORY_SIGNAL.test(t))) return false;
  return (AR_STORY_SIGNAL.test(t) || AR_ADDITIONAL_STORY_SIGNAL.test(t)) &&
    (AR_STRONG_STORY_SIGNAL.test(t) || AR_OFFICIAL_STRONG_STORY_SIGNAL.test(t));
}

// Translation of an English premise already validated on an identity-matched
// official studio/platform/producer page needs a different Arabic gate from
// original Arabic page text. Machine translation can preserve the verified
// narrative while choosing natural verbs that a fixed verb list does not know.
// This gate remains stricter than a language/length check: it rejects boilerplate,
// biography, release metadata, awards/reception, spoilers and setting-only text.
const AR_OFFICIAL_TRANSLATION_ACTION_SIGNAL = /(يتداخل|تتداخل|يتقاطع|تتقاطع|يتشابك|تتشابك|ينشأ|تنشأ|يتغير|تتغير|يتحول|تتحول|ينقلب|تنقلب|يستعد|تستعد|يعاني|تعاني|يتمكن|تتمكن|يرتبط|ترتبط|يتعلق|تتعلق|يُدفع|تُدفع|يدفع|تدفع|يختار|تختار|يقرر|تقرر|يصل|تصل|يتجه|تتجه|يجد|تجد|يواجه|تواجه|يكتشف|تكتشف|يحاول|تحاول|يسعى|تسعى|يضطر|تضطر|يتعين|يعمل|تعمل|ينتقل|تنتقل|يعود|تعود|يتورط|تتورط|يبدأ|تبدأ|ينضم|تنضم|يلاحق|تلاحق|يهرب|تهرب|ينجو|تنجو|يحمي|تحمي|يقدم|تقدم|يعرض|تعرض|يركز|تركز|يروي|تروي|يتناول|تتناول|يحكي|تحكي|تدور|تتمحور|يستكشف|تستكشف|يرصد|ترصد|يستعرض|تستعرض|يسلط|تسلط|يصور|تصور|يُجبر|تُجبر|يُكلف|تُكلف|يظهر|تظهر|يتعرض|تتعرض|يكافح|تكافح|يحارب|تحارب|يصارع|تصارع|يتشاجر|تتشاجر|يتنافس|تتنافس|يتعامل|تتعامل|يتعاون|تتعاون|يوازن|توازن|يخوض|تخوض|يطارد|تطارد|يبحث|تبحث|يسافر|تسافر|يختفي|تختفي|يدخل|تدخل|يرحل|ترحل|ينقذ|تنقذ|يخطط|تخطط|ينجح|تنجح|يفشل|تفشل|يرفض|ترفض|يقبل|تقبل|يعثر|تعثر|ينطلق|تنطلق|يتحدى|تتحدى|يقاتل|تقاتل|يستعين|تستعين|يقود|تقود|يتعقب|تتعقب|يرتكب|ترتكب|يتعلم|تتعلم|يكشف|تكشف|يفقد|تفقد|يخاطر|تخاطر|يستمر|تستمر|يواجه|تواجه)/i;
const AR_OFFICIAL_TRANSLATION_CONTEXT_SIGNAL = /(قصة|حكاية|رحلة|عالم|أحداث|مصير|صراع|مغامرة|أسرار|عائلة|أسرة|مجموعة|فريق|شخصية|شخصيات|شخص|رجل|امرأة|شاب|شابة|طفل|طفلة|مدينة|قرية|بلدة|جزيرة|مجتمع|مملكة|منظمة|علاقة|ماضي|مستقبل|قضية|تحقيق|مهمة|حياة|منزل|كوكب|سكان|مدرسة|طلاب|محقق|شرطة|جريمة|سرقة|عصابة|مستشفى|طبيب|طبيبة|صديق|أصدقاء|زوج|زوجة|أب|أم|مراهق|عالم|مخلوق|سفينة|طاقم|مطار|موظف|موظفون|مخرج|مخرجون|ممثل|ممثلون|فنان|فريق|شركة|شركات|استوديو|استوديوهات|صناعة|أفلام|فيلم|الفيلم|مسلسل|المسلسل|مهنة|منافسة|هوليوود|المدينة|البلدة|الأسرة|الأصدقاء|عائل|أسرت|أفراد|أبناء|الأخ|الأخت|أخوة|إخوة|بطل|بطلة|أبطال|جيل|أجيال|مهاجر|مهاجرون|لاجئ|لاجئون|طائفة|قائد|قادة|موسيقي|موسيقية|مغني|مغنية|مطرب|مطربة|نجمة|نجوم|قبيلة|إمبراطورية|مجرة|مستعمرة|مستعمرات|حضارة|حكومة|سياسي|سياسية|صحفي|صحفية|مراسل|محام|قاض|محكمة|جيش|جندي|عسكري|جاسوس|مخابرات|باحث|عالِم|عالم|مخترع|مستكشف|مستكشفون)/i;

function officialArabicTranslationQualityIssues(text) {
  const t = sanitizeArabicPlotText(text, 2450).replace(/\s+/g, " ").trim();
  const words = t.split(" ").filter(Boolean).length;
  const arabicChars = (t.match(/[\u0600-\u06FF]/g) || []).length;
  const issues = [];
  if (t.length < 110) issues.push("too-short-for-official-premise");
  if (words < 13) issues.push("too-few-words");
  if (arabicChars / Math.max(1, t.length) < 0.22) issues.push("insufficient-arabic-content");
  if (isOfficialReaderPageBoilerplate(t)) issues.push("reader-boilerplate");
  if (AR_BIOGRAPHY_CUES.test(t)) issues.push("biographical-text");
  if (AR_STORY_METADATA_CUES.test(t)) issues.push("awards-or-reception-metadata");
  if (AR_RELEASE_METADATA_CUES.test(t)) issues.push("release-or-airing-metadata");
  if (AR_SPOILER_CUES.test(t)) issues.push("spoiler-cue");
  const hasAction = AR_OFFICIAL_TRANSLATION_ACTION_SIGNAL.test(t);
  if (AR_METADATA_SENTENCE.test(t) && !hasAction) issues.push("metadata-opening");
  const recognizedNarrative =
    (AR_STORY_SIGNAL.test(t) || AR_ADDITIONAL_STORY_SIGNAL.test(t)) &&
    (AR_STRONG_STORY_SIGNAL.test(t) || AR_OFFICIAL_STRONG_STORY_SIGNAL.test(t));
  const verifiedTranslationStructure =
    AR_OFFICIAL_TRANSLATION_CONTEXT_SIGNAL.test(t) && hasAction;
  if (!recognizedNarrative && !verifiedTranslationStructure) {
    // Keep the action requirement that rejects setting-only descriptions, but
    // record the two independent gaps so future audits show what blocked a
    // translation rather than collapsing both into one ambiguous reason.
    if (!hasAction) issues.push("missing-narrative-action");
    if (!AR_OFFICIAL_TRANSLATION_CONTEXT_SIGNAL.test(t)) issues.push("missing-narrative-context");
  }
  return issues;
}

function isNarrativeOfficialArabicTranslation(text) {
  return officialArabicTranslationQualityIssues(text).length === 0;
}

function isNarrativeArabicPlot(text) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  const words = t.split(" ").filter(Boolean).length;
  if (t.length < 120 || words < 18 || !/[\u0600-\u06FF]/.test(t)) return false;
  if (AR_BIOGRAPHY_CUES.test(t) && !AR_STRONG_STORY_SIGNAL.test(t)) return false;
  return (AR_STORY_SIGNAL.test(t) || AR_ADDITIONAL_STORY_SIGNAL.test(t)) &&
    AR_STRONG_STORY_SIGNAL.test(t);
}

function splitTranslationText(text, maxChars = 1200) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const chunks = [];
  let current = "";
  for (const word of words) {
    const next = current ? current + " " + word : word;
    if (next.length > maxChars && current) { chunks.push(current); current = word; }
    else current = next;
  }
  if (current) chunks.push(current);
  return chunks;
}
function parseMyMemoryTranslation(payload) {
  if (Number(payload?.responseStatus) !== 200) return null;
  const value = decodeHtml(payload?.responseData?.translatedText || "").replace(/\s+/g, " ").trim();
  return value && /[\u0600-\u06FF]/.test(value) ? value : null;
}
function splitTranslationChunksByBytes(text, maxBytes = 450) {
  const words = String(text || "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const chunks = [];
  let current = "";
  for (const word of words) {
    const next = current ? current + " " + word : word;
    if (Buffer.byteLength(next, "utf8") > maxBytes && current) {
      chunks.push(current);
      current = word;
    } else current = next;
  }
  if (current) chunks.push(current);
  return chunks;
}
async function translateWithMyMemory(text) {
  // Stay below MyMemory's documented daily limits (5,000 anonymous / 50,000 with email).
  // Independent per-run and per-day caps leave room for retries and other site builds.
  const runBudget = MYMEMORY_RUN_CHAR_BUDGET;
  const chunks = splitTranslationChunksByBytes(text, 450).slice(0, 8);
  if (!chunks.length) return null;
  const translated = [];
  let charsUsed = 0;
  const failure = () => charsUsed
    ? { text: null, provider: "MyMemory", charsUsed }
    : null;
  for (const chunk of chunks) {
    const bytes = Buffer.byteLength(chunk, "utf8");
    if (myMemoryCharsUsed + bytes > MYMEMORY_DAILY_CHAR_BUDGET ||
        myMemoryRunCharsUsed + bytes > runBudget) return failure();
    myMemoryCharsUsed += bytes;
    myMemoryRunCharsUsed += bytes;
    charsUsed += bytes;
    const params = new URLSearchParams({ q: chunk, langpair: "en|ar", mt: "1" });
    if (MYMEMORY_EMAIL) params.set("de", MYMEMORY_EMAIL);
    const result = await requestJson("https://api.mymemory.translated.net/get?" + params.toString(), "translation");
    const value = parseMyMemoryTranslation(result);
    if (!value) return failure();
    translated.push(value);
  }
  const joined = translated.join(" ").replace(/\s+/g, " ").trim();
  return /[\u0600-\u06FF]/.test(joined)
    ? { text: joined, provider: "MyMemory", charsUsed }
    : failure();
}
async function translatePlot(text) {
  const chunks = splitTranslationText(text, 1200).slice(0, 2);
  if (!chunks.length) return null;
  const translated = await Promise.all(chunks.map(async chunk => {
    const params = new URLSearchParams({ client: "gtx", sl: "auto", tl: "ar", dt: "t", q: chunk });
    const result = await requestJson("https://translate.googleapis.com/translate_a/single?" + params.toString(), "translation");
    if (!Array.isArray(result?.[0])) return null;
    const value = result[0].map(part => Array.isArray(part) ? String(part[0] || "") : "").join("").trim();
    return value && /[\u0600-\u06FF]/.test(value) ? value : null;
  }));
  if (translated.every(Boolean)) {
    const joined = translated.join(" ").replace(/\s+/g, " ").trim();
    if (/[\u0600-\u06FF]/.test(joined)) return { text: joined, provider: "Google Translate", charsUsed: 0 };
  }
  return await translateWithMyMemory(text);
}

async function translateOfficialEnglishPlot(text) {
  // Retry verified English studio copy with explicit source language and shorter
  // chunks. This avoids auto-detection errors on titles, names and mixed-language
  // premises without weakening the Arabic narrative-quality gate.
  const chunks = splitTranslationText(text, 700).slice(0, 3);
  if (!chunks.length) return null;
  const translated = await Promise.all(chunks.map(async chunk => {
    const params = new URLSearchParams({ client: "gtx", sl: "en", tl: "ar", dt: "t", q: chunk });
    const result = await requestJson("https://translate.googleapis.com/translate_a/single?" + params.toString(), "translation");
    if (!Array.isArray(result?.[0])) return null;
    const value = result[0].map(part => Array.isArray(part) ? String(part[0] || "") : "").join("").trim();
    return value && /[\u0600-\u06FF]/.test(value) ? value : null;
  }));
  if (!translated.every(Boolean)) return null;
  const joined = translated.join(" ").replace(/\s+/g, " ").trim();
  return /[\u0600-\u06FF]/.test(joined)
    ? { text: joined, provider: "Google Translate (explicit English)", charsUsed: 0 }
    : null;
}

async function translatePlotWithQualityFallback(
  text,
  primaryTranslator = translatePlot,
  fallbackTranslator = translateWithMyMemory,
  options = {}
) {
  const validNarrative = options.officialSource === true
    ? isNarrativeOfficialArabicTranslation : isNarrativeArabicPlot;
  const validatedArabic = result => {
    const candidate = sanitizeArabicPlotText(result?.text || "", 2450);
    const minimumLength = options.officialSource === true ? 110 : 120;
    return candidate.length >= minimumLength && validNarrative(candidate) ? candidate : "";
  };

  const primary = await primaryTranslator(text).catch(() => null);
  const primaryArabic = validatedArabic(primary);
  if (primaryArabic) {
    return {
      ...primary,
      acceptedText: primaryArabic,
      charsUsed: primary?.provider === "MyMemory"
        ? Math.max(0, Number(primary?.charsUsed) || 0) : 0,
      qualityFallbackAttempted: false
    };
  }

  // For a verified official English premise, explicitly force English as the
  // source language whenever the first translation is absent or fails the
  // narrative gate. A null/failed autodetect result must not suppress this retry.
  if (options.officialSource === true ||
      (primary?.provider === "Google Translate" && primary?.text)) {
    let explicitEnglish = null;
    let explicitEnglishArabic = "";
    if (options.officialSource === true) {
      const translator = options.explicitEnglishTranslator || translateOfficialEnglishPlot;
      explicitEnglish = await translator(text).catch(() => null);
      explicitEnglishArabic = validatedArabic(explicitEnglish);
    }
    if (explicitEnglishArabic) {
      return {
        ...explicitEnglish,
        acceptedText: explicitEnglishArabic,
        charsUsed: 0,
        qualityFallbackAttempted: true,
        qualityFallbackAccepted: true,
        explicitEnglishFallbackAttempted: true,
        explicitEnglishFallbackAccepted: true
      };
    }

    // Only retry MyMemory after a failed Google autodetect result. If MyMemory
    // itself was the failed primary result, do not spend the same quota twice.
    if (primary?.provider === "Google Translate" && primary?.text) {
      const fallback = await fallbackTranslator(text).catch(() => null);
      const fallbackArabic = validatedArabic(fallback);
      return {
        ...(fallbackArabic ? fallback : primary),
        acceptedText: fallbackArabic,
        charsUsed: Math.max(
          primary?.provider === "MyMemory" ? Math.max(0, Number(primary?.charsUsed) || 0) : 0,
          Math.max(0, Number(fallback?.charsUsed) || 0)
        ),
        qualityFallbackAttempted: true,
        qualityFallbackAccepted: !!fallbackArabic,
        ...(options.officialSource === true ? {
          explicitEnglishFallbackAttempted: true,
          explicitEnglishFallbackAccepted: false,
          explicitEnglishFallbackChars: String(explicitEnglish?.text || "").length,
          explicitEnglishFallbackIssues: explicitEnglish
            ? officialArabicTranslationQualityIssues(explicitEnglish.text)
            : ["explicit-english-translation-unavailable"]
        } : {})
      };
    }
    return {
      ...(primary || {}),
      acceptedText: "",
      charsUsed: primary?.provider === "MyMemory"
        ? Math.max(0, Number(primary?.charsUsed) || 0) : 0,
      qualityFallbackAttempted: true,
      explicitEnglishFallbackAttempted: true,
      explicitEnglishFallbackAccepted: false,
      explicitEnglishFallbackChars: String(explicitEnglish?.text || "").length,
      explicitEnglishFallbackIssues: explicitEnglish
        ? officialArabicTranslationQualityIssues(explicitEnglish.text)
        : ["explicit-english-translation-unavailable"]
    };
  }

  return {
    ...(primary || {}),
    acceptedText: "",
    charsUsed: primary?.provider === "MyMemory"
      ? Math.max(0, Number(primary?.charsUsed) || 0) : 0,
    qualityFallbackAttempted: false
  };
}

function tmdbCandidateMatches(item, record) {
  if (!item || !Number.isInteger(Number(record.year))) return false;
  const title = record.kind === "movie" ? item.title : item.name;
  const originalTitle = record.kind === "movie" ? item.original_title : item.original_name;
  const year = firstYear(record.kind === "movie" ? item.release_date : item.first_air_date);
  return year === Number(record.year) &&
    (exactTitle(title, record) || exactTitle(originalTitle, record));
}

async function getTmdbWork(record, imdbId, includeCredits = true) {
  const apiKey = String(process.env.TMDB_API_KEY || "").trim();
  if (!apiKey) return null;
  const id = String(imdbId || "").trim();
  const validId = /^tt\d{5,12}$/.test(id) ? id : "";

  let candidate = null;
  if (validId) {
    const params = new URLSearchParams({
      api_key: apiKey,
      external_source: "imdb_id",
      language: "en-US"
    });
    const found = await requestJson(TMDB_BASE + "/find/" + encodeURIComponent(validId) + "?" + params.toString());
    const matches = record.kind === "movie"
      ? (Array.isArray(found?.movie_results) ? found.movie_results : [])
      : (Array.isArray(found?.tv_results) ? found.tv_results : []);
    const exact = matches.filter(item => tmdbCandidateMatches(item, record));
    if (exact.length === 1) candidate = exact[0];
  }
  if (!candidate) {
    // Posterless/legacy records, and an IMDb ID that TMDB has not indexed yet,
    // can still be enriched through one exact title + year + media-type match.
    // When an IMDb ID is known, the detail response must still return that same ID.
    const type = record.kind === "movie" ? "movie" : "tv";
    const params = new URLSearchParams({
      api_key: apiKey,
      query: String(record.title || ""),
      language: "en-US",
      include_adult: "false",
      [record.kind === "movie" ? "year" : "first_air_date_year"]: String(record.year)
    });
    const search = await requestJson(TMDB_BASE + "/search/" + type + "?" + params.toString());
    const results = Array.isArray(search?.results) ? search.results : [];
    const exact = [...new Map(results.filter(item => tmdbCandidateMatches(item, record))
      .map(item => [String(item.id), item])).values()];
    if (exact.length === 1) candidate = exact[0];
  }
  if (!candidate?.id) return null;

  const detailParams = new URLSearchParams({
    api_key: apiKey,
    language: "en-US",
    append_to_response: includeCredits ? "credits,external_ids" : "external_ids"
  });
  const endpoint = record.kind === "movie" ? "/movie/" : "/tv/";
  const detail = await requestJson(TMDB_BASE + endpoint + candidate.id + "?" + detailParams.toString());
  if (!detail || !tmdbCandidateMatches(detail, record)) return null;

  const returnedImdbId = String(record.kind === "movie"
    ? detail.imdb_id || ""
    : detail.external_ids?.imdb_id || "").trim();
  if (validId && returnedImdbId !== validId) return null;
  if (returnedImdbId && !/^tt\d{5,12}$/.test(returnedImdbId)) return null;

  return {
    id: candidate.id,
    imdbId: returnedImdbId || validId,
    kind: record.kind,
    detail,
    url: "https://www.themoviedb.org/" + (record.kind === "movie" ? "movie/" : "tv/") + candidate.id
  };
}

const tmdbRightsHolderMemo = new Map();

async function getTmdbLinkedOfficialWebsites(tmdb, record) {
  const apiKey = String(process.env.TMDB_API_KEY || "").trim();
  const detail = tmdb?.detail;
  if (!apiKey || !detail || !record) return [];

  const organizations = [];
  if (record.kind === "series" && Array.isArray(detail.networks)) {
    for (const item of detail.networks) {
      organizations.push({ type: "network", id: item?.id, name: item?.name, role: "broadcast network" });
    }
  }
  for (const item of Array.isArray(detail.production_companies) ? detail.production_companies : []) {
    organizations.push({ type: "company", id: item?.id, name: item?.name, role: "production company" });
  }

  const unique = [...new Map(organizations
    .filter(item => Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0)
    .map(item => [item.type + ":" + item.id, item])).values()]
    .slice(0, record.kind === "series" ? 3 : 2);

  const blockedHosts = [
    "facebook.com", "instagram.com", "twitter.com", "x.com", "youtube.com",
    "youtu.be", "tiktok.com", "linkedin.com", "pinterest.com", "reddit.com",
    "wikipedia.org", "wikidata.org", "imdb.com", "themoviedb.org",
    "fandom.com", "wikia.com"
  ];
  const results = await Promise.all(unique.map(async item => {
    const key = item.type + ":" + item.id;
    if (tmdbRightsHolderMemo.has(key)) return tmdbRightsHolderMemo.get(key);
    const job = (async () => {
      const params = new URLSearchParams({ api_key: apiKey, language: "en-US" });
      const path = item.type === "network" ? "/network/" : "/company/";
      const entity = await requestJson(TMDB_BASE + path + encodeURIComponent(String(item.id)) +
        "?" + params.toString()).catch(() => null);
      const homepage = normalizeWikidataOfficialWebsiteUrl(entity?.homepage || "");
      if (!homepage) return null;
      let host = "";
      try { host = new URL(homepage).hostname.toLowerCase().replace(/^www\./, ""); }
      catch { return null; }
      if (blockedHosts.some(domain => host === domain || host.endsWith("." + domain))) return null;
      return {
        url: homepage,
        name: String(entity?.name || item.name || "").trim(),
        role: "TMDB-linked " + item.role,
        tmdbId: Number(item.id),
        tmdbType: item.type
      };
    })();
    tmdbRightsHolderMemo.set(key, job);
    const result = await job;
    if (!result) tmdbRightsHolderMemo.delete(key);
    return result;
  }));
  return results.filter(Boolean);
}

function officialSynopsisCandidateScore(candidate) {
  const text = String(candidate?.english || candidate?.arabic || "").trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  // Prefer fuller narrative descriptions while giving a modest advantage to
  // text extracted from the official page itself over a search-result excerpt.
  const pageBonus = /search/i.test(String(candidate?.discoverySource || "")) ? 0 : 140;
  const provenanceBonus = candidate?.official === true ? 2200
    : candidate?.editorial === true ? 900 : 0;
  return provenanceBonus + Math.min(text.length, 1900) +
    Math.min(words, 160) * 1.5 + pageBonus;
}

function choosePlot(record, officialDiscovery, identity, tvmaze, tmdb, imdb) {
  // Original studio/platform/producer descriptions are deliberately first.
  // IMDb and metadata services remain verified fallbacks, not substitutes.
  const rankedOfficialCandidates = (officialDiscovery?.candidates || [])
    .slice()
    .sort((a, b) => officialSynopsisCandidateScore(b) - officialSynopsisCandidateScore(a));
  const candidates = rankedOfficialCandidates
    .filter(item => item?.english)
    .map(item => ({
      text: item.english, source: item.source, url: item.url,
      official: item.official === true,
      editorial: item.editorial === true,
      ...(item.archiveSnapshotUrl ? {
        archiveSnapshotUrl: item.archiveSnapshotUrl,
        archiveSnapshotAt: item.archiveSnapshotAt
      } : {}),
      discoverySource: item.discoverySource
    }));
  const imdbText = decodeHtml(imdb?.description || imdb?.meta?.description || "");
  if (imdbText) candidates.push({ text: imdbText, source: "IMDb", url: imdb.url });
  const tmdbText = decodeHtml(tmdb?.detail?.overview || "");
  if (tmdbText) candidates.push({ text: tmdbText, source: "TMDB", url: tmdb.url });
  if (tvmaze?.show?.summary) candidates.push({
    text: decodeHtml(tvmaze.show.summary), source: "TVmaze", url: tvmaze.url
  });
  const cinemetaText = decodeHtml(identity?.meta?.description || "");
  if (cinemetaText) candidates.push({
    text: cinemetaText, source: "Cinemeta", url: identity.url
  });
  const inspected = [...(officialDiscovery?.inspected || [])];
  const accepted = [];
  const acceptedArabic = [];
  for (const candidate of candidates) {
    const cleaned = removeNonPlotSentences(candidate.text);
    const english = premiseOnly(cleaned, 1900, EN_SPOILER_CUES);
    if ((candidate.official || candidate.editorial)
      ? isNarrativeOfficialPlot(english) : isNarrativePlot(english)) {
      inspected.push({
        source: candidate.source,
        outcome: candidate.editorial
          ? "verified-institutional-archive-narrative-candidate"
          : (candidate.official ? "verified-official-narrative-candidate" : "narrative-candidate"),
        ...(candidate.discoverySource ? { discoverySource: candidate.discoverySource } : {})
      });
      accepted.push({ ...candidate, english });
      continue;
    }
    inspected.push({
      source: candidate.source,
      outcome: cleaned ? "rejected-by-narrative-quality" : "empty-after-cleaning",
      inputLength: candidate.text.length,
      cleanedLength: english.length
    });
  }
  for (const candidate of rankedOfficialCandidates.filter(item => item?.arabic)) {
    const arabic = sanitizeArabicPlotText(candidate.arabic, 950, record);
    const narrativeValid = (candidate.official || candidate.editorial)
      ? isNarrativeOfficialArabicPlot(arabic) : isNarrativeArabicPlot(arabic);
    if (arabic.length >= 100 && narrativeValid) {
      acceptedArabic.push({ ...candidate, arabic });
    } else {
      inspected.push({
        source: candidate.source,
        outcome: "official-arabic-premise-rejected-by-narrative-quality"
      });
    }
  }
  return {
    candidate: accepted[0] || acceptedArabic[0] || null,
    candidates: accepted,
    arabicCandidates: acceptedArabic,
    inspected
  };
}

async function fetchWikidataWikipediaCandidate(record, qid, articleTitle) {
  if (!/^Q\d+$/.test(String(qid || "")) || !String(articleTitle || "").trim()) return null;
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "extracts|pageprops",
    ppprop: "wikibase_item",
    exintro: "1",
    explaintext: "1",
    redirects: "1",
    titles: String(articleTitle)
  });
  const url = "https://en.wikipedia.org/w/api.php?" + params.toString();
  const payload = await requestJson(url, "wikipedia");
  const pages = Array.isArray(payload?.query?.pages) ? payload.query.pages : [];
  if (pages.length !== 1) return null;
  const page = pages[0];
  if (String(page?.pageprops?.wikibase_item || "") !== qid || page?.missing) return null;
  const rawExtract = String(page.extract || "");
  const lead = rawExtract.split(/\n\s*\n/)[0].trim();
  const english = premiseOnly(removeNonPlotSentences(decodeHtml(lead)), 1900, EN_SPOILER_CUES);
  const canonicalTitle = String(page.title || articleTitle).trim();
  if (isNarrativePlot(english)) {
    return {
      english,
      source: "Wikipedia",
      url: wikipediaArticleUrl(canonicalTitle, "en"),
      wikidataId: qid,
      wikipediaTitle: canonicalTitle
    };
  }
  return await fetchWikidataWikipediaPlotSection(record, qid, canonicalTitle, "en");
}

async function getWikidataWikipediaCandidate(record) {
  const article = wikidataWikipediaPagesByUid.get(recordUid(record));
  if (!article?.title) return null;
  return fetchWikidataWikipediaCandidate(record, article.qid, article.title);
}

function shouldTryWikipediaPlotSectionFallback(candidate, article) {
  return !!candidate && !!article?.title && !candidate.section;
}

async function getWikidataWikipediaPlotSectionCandidate(record) {
  const article = wikidataWikipediaPagesByUid.get(recordUid(record));
  if (!article?.title) return null;
  return fetchWikidataWikipediaPlotSection(record, article.qid, article.title, "en");
}

function wikipediaArticleUrl(title, language = "en") {
  const host = language === "ar" ? "https://ar.wikipedia.org/wiki/" : "https://en.wikipedia.org/wiki/";
  return host + encodeURIComponent(String(title || "").trim().replace(/ /g, "_"));
}

function extractWikipediaSectionText(html) {
  const cleaned = String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, " ")
    .replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, " ")
    .replace(/<figure\b[^>]*>[\s\S]*?<\/figure>/gi, " ")
    .replace(/<br\b[^>]*>/gi, " ")
    .replace(/<\/(?:p|li|div|h[1-6]|ul|ol)>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeHtml(cleaned).replace(/\s+/g, " ").trim();
}

function selectWikipediaPlotSections(sections, language = "en") {
  // Keep this list deliberately focused on narrative sections. The candidate
  // itself is still passed through spoiler and narrative-quality validation.
  const headings = language === "ar"
    ? [
        "القصة", "ملخص القصة", "ملخص الحبكة", "الحبكة", "ملخص الأحداث",
        "الأحداث الرئيسية", "أحداث الفيلم", "قصة الفيلم", "قصة المسلسل",
        "قصة العمل", "الملخص", "ملخص", "الأحداث", "نظرة عامة"
      ]
    : [
        "plot", "plot summary", "plot synopsis", "synopsis", "storyline",
        "premise", "story", "summary", "overview", "plot outline",
        "story summary", "narrative", "plot details"
      ];
  const rank = new Map(headings.map((heading, index) => [normalize(heading), index]));
  return (Array.isArray(sections) ? sections : [])
    .filter(section => section && rank.has(normalize(section.line)) &&
      (section.number != null || section.index != null))
    .sort((a, b) => {
      const aRank = rank.get(normalize(a.line));
      const bRank = rank.get(normalize(b.line));
      return aRank - bRank || Number(a.toclevel || 99) - Number(b.toclevel || 99);
    })
    .slice(0, 5);
}

function parseWikipediaPlotSectionCandidate(payload, expectedTitle, record, qid, section, language = "en") {
  const page = payload?.parse;
  const canonicalTitle = String(page?.title || "").trim();
  if (!canonicalTitle || normalize(canonicalTitle) !== normalize(expectedTitle)) return null;
  const html = typeof page.text === "string" ? page.text : String(page.text?.["*"] || "");
  const rawText = extractWikipediaSectionText(html);
  if (!rawText) return null;
  const sectionTitle = String(section?.line || "").trim();
  const url = wikipediaArticleUrl(canonicalTitle, language);
  if (language === "ar") {
    const arabic = premiseOnly(removeNonPlotSentences(rawText, "ar"), 2450, AR_SPOILER_CUES);
    if (!isNarrativeArabicPlot(arabic)) return null;
    return {
      arabic,
      source: "Wikipedia (Arabic)",
      url,
      wikidataId: String(qid),
      wikipediaTitle: canonicalTitle,
      section: sectionTitle
    };
  }
  const english = premiseOnly(removeNonPlotSentences(rawText), 1900, EN_SPOILER_CUES);
  if (!isNarrativePlot(english)) return null;
  return {
    english,
    source: "Wikipedia",
    url,
    wikidataId: String(qid),
    wikipediaTitle: canonicalTitle,
    section: sectionTitle
  };
}

async function fetchWikidataWikipediaPlotSection(record, qid, articleTitle, language = "en") {
  if (!/^Q\d+$/.test(String(qid || "")) || !String(articleTitle || "").trim()) return null;
  const host = language === "ar" ? "https://ar.wikipedia.org/w/api.php?" : "https://en.wikipedia.org/w/api.php?";
  const sectionParams = new URLSearchParams({
    action: "parse",
    format: "json",
    formatversion: "2",
    page: String(articleTitle),
    prop: "sections"
  });
  const sectionPayload = await requestJson(host + sectionParams.toString(), "wikipedia");
  const canonicalTitle = String(sectionPayload?.parse?.title || "").trim();
  if (!canonicalTitle || normalize(canonicalTitle) !== normalize(articleTitle)) return null;
  const sections = selectWikipediaPlotSections(sectionPayload.parse.sections, language);
  for (const section of sections) {
    const sectionId = String(section.number ?? section.index ?? "");
    if (!sectionId) continue;
    const params = new URLSearchParams({
      action: "parse",
      format: "json",
      formatversion: "2",
      page: canonicalTitle,
      section: sectionId,
      prop: "text"
    });
    const parsed = await requestJson(host + params.toString(), "wikipedia");
    const candidate = parseWikipediaPlotSectionCandidate(parsed, canonicalTitle, record, qid, section, language);
    if (candidate) return candidate;
  }
  return null;
}

function parseVerifiedArabicWikipediaPage(page, qid, articleTitle) {
  if (!page || page.missing || String(page?.pageprops?.wikibase_item || "") !== String(qid || "")) return null;
  const lead = String(page.extract || "").split(/\n\s*\n/)[0].trim();
  const arabic = premiseOnly(removeNonPlotSentences(decodeHtml(lead), "ar"), 2450, AR_SPOILER_CUES);
  if (!isNarrativeArabicPlot(arabic)) return null;
  const canonicalTitle = String(page.title || articleTitle || "").trim();
  if (!canonicalTitle) return null;
  return {
    arabic,
    source: "Wikipedia (Arabic)",
    url: wikipediaArticleUrl(canonicalTitle, "ar"),
    wikidataId: String(qid),
    wikipediaTitle: canonicalTitle
  };
}
async function fetchWikidataArabicWikipediaCandidate(record, qid, articleTitle) {
  if (!/^Q\d+$/.test(String(qid || "")) || !String(articleTitle || "").trim()) return null;
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "extracts|pageprops",
    ppprop: "wikibase_item",
    exintro: "1",
    explaintext: "1",
    redirects: "1",
    titles: String(articleTitle)
  });
  const url = "https://ar.wikipedia.org/w/api.php?" + params.toString();
  const payload = await requestJson(url, "wikipedia");
  const pages = Array.isArray(payload?.query?.pages) ? payload.query.pages : [];
  if (pages.length !== 1) return null;
  const page = pages[0];
  if (String(page?.pageprops?.wikibase_item || "") !== String(qid || "") || page?.missing) return null;
  const leadCandidate = parseVerifiedArabicWikipediaPage(page, qid, articleTitle);
  if (leadCandidate) return leadCandidate;
  return await fetchWikidataWikipediaPlotSection(record, qid, String(page.title || articleTitle), "ar");
}

async function getWikidataArabicWikipediaCandidate(record) {
  const article = wikidataWikipediaPagesByUid.get(recordUid(record));
  if (!article?.arabicTitle) return null;
  return fetchWikidataArabicWikipediaCandidate(record, article.qid, article.arabicTitle);
}

function toPeople(value) {
  const pick = item => typeof item === "string" ? item : (item?.name || item?.person?.name || item?.title || "");
  if (Array.isArray(value)) return [...new Set(value.map(pick).map(item => String(item || "").trim()).filter(Boolean))].slice(0, 8).join("، ");
  if (value && typeof value === "object") return pick(value);
  if (typeof value === "string") return [...new Set(value.split(/[,;|،]+/).map(item => item.trim()).filter(Boolean))].slice(0, 8).join("، ");
  return "";
}

// Combine identity-matched credits instead of stopping at the first non-empty provider.
function mergePeople(...values) {
  const people = new Map();
  const add = value => {
    if (value === null || value === undefined) return;
    if (Array.isArray(value)) {
      for (const item of value) add(item);
      return;
    }
    if (typeof value === "object") {
      add(value.name || value.person?.name || value.title || "");
      return;
    }
    for (const part of String(value).split(/[,;|،]+/)) {
      const name = part.trim().replace(/\s+/g, " ");
      if (!name || !isUsefulDetailValue(name)) continue;
      const key = normalize(name);
      if (key && !people.has(key)) people.set(key, name);
    }
  };
  for (const value of values) add(value);
  return [...people.values()].slice(0, 12).join("، ");
}

function splitCreditNames(value) {
  const text = String(value || "").trim();
  if (!text || !isUsefulDetailValue(text)) return [];
  return text.split(/[,;|،]+/).map(name => name.trim()).filter(Boolean);
}
function firstValue(...values) {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) { const picked = toPeople(value); if (picked) return picked; continue; }
    const text = String(value).trim();
    if (text && text !== "—" && text !== "-") return text;
  }
  return "";
}
function formatRuntime(value) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value) + " دقيقة";
  const raw = String(value).trim();
  const iso = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i);
  if (iso) { const minutes = Number(iso[1] || 0) * 60 + Number(iso[2] || 0); return minutes ? minutes + " دقيقة" : ""; }
  const min = raw.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minutes|دقيقة|دقائق)/i);
  if (min) return Math.round(Number(min[1])) + " دقيقة";
  const hours = raw.match(/(\d+(?:\.\d+)?)\s*(?:hours|hrs|hr|h|ساعة|ساعات)/i);
  if (hours) return Math.round(Number(hours[1]) * 60) + " دقيقة";
  const numeric = raw.match(/^\d+(?:\.\d+)?$/);
  return numeric ? Math.round(Number(raw)) + " دقيقة" : raw;
}
function displayLanguage(value) {
  const raw = firstValue(value);
  if (!raw) return "";
  return [...new Set(raw.split(/[،,;|]/).map(item => item.trim()).filter(Boolean).map(item => {
    if (!/^[a-z]{2,3}$/i.test(item)) return item;
    try {
      return new Intl.DisplayNames(["en"], { type: "language" }).of(item.toLowerCase()) || item;
    } catch {
      return item;
    }
  }))].join("، ");
}
function displayCountry(value) {
  const raw = firstValue(value);
  if (!raw) return "";
  return [...new Set(raw.split(/[،,;|]/).map(item => item.trim()).filter(Boolean).map(item => {
    if (!/^[a-z]{2}$/i.test(item)) return item;
    try {
      return new Intl.DisplayNames(["en"], { type: "region" }).of(item.toUpperCase()) || item;
    } catch {
      return item;
    }
  }))].join("، ");
}

function normalizeReleaseDate(value, fallbackYear) {
  const raw = String(value || "").trim();
  if (!raw) return fallbackYear ? String(fallbackYear) : "";
  let match;
  if ((match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/))) return match[3] + "/" + match[2] + "/" + match[1];
  if ((match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return raw;
  const year = raw.match(/(?:19|20)\d{2}/);
  return year ? year[0] : raw;
}
function categoryLabel(record) {
  return ({ all: "كل الاختيارات", talked: "نقاشات جماهيرية", rec: "ترشيحات متكررة", cult: "جمهور وفيّ" })[record.popCategory] || "اختيار جماهيري";
}

function awardOrgId(unit) {
  return String(unit?.org_id || unit?.organization?.id || unit?.org?.id || "").toLowerCase();
}
function awardStatus(unit) {
  return String(unit?.status || "").toLowerCase();
}
function awardYear(unit) {
  const value = firstValue(unit?.event?.event_year, unit?.event_year, unit?.year);
  const year = Number(value);
  return Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : null;
}
function awardCategory(unit) {
  return firstValue(
    unit?.category?.display_name, unit?.category?.name_exact, unit?.category?.name,
    unit?.section?.display_name, unit?.section?.name_exact, unit?.section?.name,
    unit?.award?.display_name, unit?.award?.name
  ) || "جائزة غير مصنفة";
}
function awardOrganization(unit) {
  const id = awardOrgId(unit);
  const known = { cannes: "مهرجان كان السينمائي" };
  return firstValue(unit?.organization?.display_name, unit?.organization?.name, unit?.org?.name,
    unit?.org_name, known[id], id ? id.toUpperCase() : "") || "جهة مانحة غير محددة";
}
function awardRecipients(unit) {
  const output = new Map();
  const collect = (value, typeHint = "person") => {
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (!item) continue;
      const name = typeof item === "string"
        ? item
        : firstValue(item.name, item.display_name, item.full_name, item.credited_name, item.title);
      if (!name) continue;
      const id = typeof item === "object" ? String(item.id || item.public_id || "") : "";
      const type = typeof item === "object" && /work|film|movie|title/i.test(String(item.type || item.kind || ""))
        ? "work" : typeHint;
      const key = id || (type + "|" + name.toLowerCase());
      const status = typeof item === "object" && item.status
        ? String(item.status)
        : (typeof item === "object" && (item.winner === true || item.is_winner === true) ? "win" : awardStatus(unit));
      output.set(key, { ...(id ? { id } : {}), name: String(name).trim(), type, status });
    }
  };
  collect(unit?.recipient);
  collect(unit?.nominee);
  collect(unit?.person);
  collect(unit?.individual);
  collect(unit?.subject);
  collect(unit?.credited_person);
  collect(unit?.recipients);
  collect(unit?.nominees);
  collect(unit?.credited_people);
  collect(unit?.nominee_name);
  collect(unit?.recipient_name);
  return [...output.values()].slice(0, 12);
}
function makeAwardsSummary(detail, record, publicId) {
  const work = detail?.work;
  const recognition = detail?.recognition;
  if (!work || !recognition || !Array.isArray(recognition.units)) return null;
  const units = recognition.units.filter(unit => ["win", "award", "nomination"].includes(awardStatus(unit)));
  const oscars = units.filter(unit => awardOrgId(unit) === "oscars");
  const other = units.filter(unit => awardOrgId(unit) && awardOrgId(unit) !== "oscars");
  const wins = unit => ["win", "award"].includes(awardStatus(unit));
  const nominations = unit => awardStatus(unit) === "nomination";
  const mapItem = unit => {
    const recipients = awardRecipients(unit);
    return {
      id: String(unit?.id || ""),
      organization: awardOrganization(unit),
      category: awardCategory(unit),
      year: awardYear(unit),
      status: awardStatus(unit),
      ...(recipients.length ? { recipients } : {})
    };
  };
  const items = other.slice().sort((a, b) => (awardYear(b) || 0) - (awardYear(a) || 0))
    .slice(0, 12).map(mapItem);
  const oscarItems = oscars.slice().sort((a, b) => (awardYear(b) || 0) - (awardYear(a) || 0)).map(mapItem);
  return {
    status: "available",
    schemaVersion: AWARDS_DATA_VERSION,
    source: "AwardDB",
    sourceUrl: "https://www.awarddb.com/works/" + encodeURIComponent(publicId),
    imdbId: String(record.imdb_id || ""),
    checkedAt: now,
    oscars: {
      wins: oscars.filter(unit => awardStatus(unit) === "win").length,
      specialAwards: oscars.filter(unit => awardStatus(unit) === "award").length,
      nominations: oscars.filter(unit => ["win", "nomination"].includes(awardStatus(unit))).length,
      items: oscarItems
    },
    other: {
      status: "available", source: "AwardDB", checkedAt: now,
      wins: other.filter(wins).length,
      nominations: other.filter(nominations).length,
      items
    }
  };
}
function makeOscarBaseSummary(movie, record) {
  const expectedId = String(record.imdb_id || "");
  const actualId = String(movie?.imdb_id || movie?.imdb || "");
  if (!expectedId || !actualId || actualId !== expectedId) return null;
  if (movie?.title && !exactTitle(movie.title, record)) return null;
  const releaseYear = firstYear(movie.release_date || movie.release_year);
  if (releaseYear && releaseYear !== Number(record.year)) return null;
  const nominations = Array.isArray(movie.nominations) ? movie.nominations :
    Array.isArray(movie?.data?.nominations) ? movie.data.nominations : [];
  const official = nominations.filter(item => item && item.category_id != null &&
    (item.ceremony_id != null || item.ceremony_year != null || item.ceremony?.id != null));
  const groups = new Map();
  for (const item of official) {
    const ceremony = item.ceremony_id ?? item.ceremony?.id ?? item.ceremony_year;
    const category = item.category_id ?? item.category?.id ?? item.category;
    const key = String(ceremony) + "|" + String(category);
    const current = groups.get(key) || {
      winner: false,
      categoryName: firstValue(item.category?.display_name, item.category?.name, item.category_name,
        typeof item.category === "string" ? item.category : ""),
      year: firstYear(item.ceremony_year || item.ceremony?.year || item.year) || null,
      recipients: new Map()
    };
    current.winner ||= item.winner === true || item.is_winner === true || item.winner === 1 || item.is_winner === 1;
    for (const candidate of [item.nominee, item.nominee_name, item.person, item.person_name,
      item.recipient, item.recipient_name, item.credited_person, item.credited_name, item.nominees]) {
      const values = Array.isArray(candidate) ? candidate : [candidate];
      for (const person of values) {
        if (!person) continue;
        const name = typeof person === "string" ? person :
          firstValue(person?.name, person?.display_name, person?.full_name, person?.title);
        if (!name) continue;
        const id = typeof person === "object" ? String(person.id || "") : "";
        current.recipients.set(id || name.toLowerCase(), {
          ...(id ? { id } : {}),
          name: String(name).trim(),
          type: typeof person === "object" && /film|movie|work/i.test(String(person.type || person.kind || "")) ? "work" : "person",
          status: (typeof person === "object" && (person.winner === true || person.is_winner === true || person.status === "win"))
            ? "win" : "nomination"
        });
      }
    }
    groups.set(key, current);
  }
  const units = [...groups.entries()];
  const items = units.map(([id, item]) => ({
    id: "oscarbase-" + id,
    organization: "Academy Awards",
    category: item.categoryName || "Oscar category #" + id.split("|").at(-1),
    year: item.year,
    status: item.winner ? "win" : "nomination",
    ...(item.recipients.size ? { recipients: [...item.recipients.values()] } : {})
  }));
  return {
    wins: units.filter(([, item]) => item.winner).length,
    nominations: units.length,
    items
  };
}
async function requestOscarBaseJson(url) {
  if (oscarBaseMemo.has(url)) return oscarBaseMemo.get(url);
  const job = (async () => {
    const wait = Math.max(0, oscarBaseNextAt - Date.now());
    oscarBaseNextAt = Date.now() + wait + 750;
    if (wait) await sleep(wait);
    return await requestJson(url);
  })();
  oscarBaseMemo.set(url, job);
  const result = await job;
  if (!result) oscarBaseMemo.delete(url);
  return result;
}
async function lookupOscarBase(record) {
  const imdbId = String(record.imdb_id || "").trim();
  if (!/^tt\d{5,12}$/.test(imdbId)) return null;
  const params = new URLSearchParams({ imdb_id: imdbId, limit: "100" });
  const search = await requestOscarBaseJson(OSCARBASE_BASE + "movies?" + params.toString());
  if (!search || !Array.isArray(search.data)) return null;

  const matches = search.data.filter(movie => String(movie?.imdb_id || "") === imdbId &&
    typeof movie?.id !== "undefined" && exactTitle(movie.title, record));
  if (matches.length !== 1) {
    return search.data.length === 0
      ? { status: "not_found", source: "OscarBase", checkedAt: now, imdbId }
      : null;
  }

  const detail = await requestOscarBaseJson(OSCARBASE_BASE + "movies/" + encodeURIComponent(matches[0].id));
  if (!detail) return null;
  const movie = detail.movie || detail.data?.movie || detail.data || detail;
  const summary = makeOscarBaseSummary(movie, record);
  if (!summary) return null;

  return {
    status: "available",
    source: "OscarBase",
    sourceUrl: "https://api.oscarbase.com/api/movies/" + encodeURIComponent(matches[0].id),
    imdbId,
    checkedAt: now,
    oscars: summary
  };
}

function wikidataValue(row, key) {
  return String(row?.[key]?.value || "");
}
function wikidataYear(row) {
  const fromDate = Number(wikidataValue(row, "year"));
  if (Number.isInteger(fromDate) && fromDate >= 1900 && fromDate <= 2200) return fromDate;
  return firstYear(wikidataValue(row, "ceremonyLabel")) || null;
}
function wikidataOrganization(row) {
  const text = [
    wikidataValue(row, "awardLabel"),
    wikidataValue(row, "parentLabel")
  ].join(" ").toLowerCase();
  const known = [
    [/academy award|academy awards|oscar/, "Academy Awards", "oscars"],
    [/bafta|british academy/, "BAFTA", "other"],
    [/golden globe/, "Golden Globes", "other"],
    [/emmy|television academy/, "Emmy Awards", "other"],
    [/cannes|palme d'or|festival de cannes/, "Cannes Film Festival", "other"],
    [/venice film festival|golden lion|mostra internazionale/, "Venice Film Festival", "other"],
    [/berlinale|berlin international film festival|golden bear/, "Berlin International Film Festival", "other"],
    [/screen actors guild|sag award|actor awards/, "Screen Actors Guild Awards", "other"],
    [/critics.? choice/, "Critics' Choice Awards", "other"],
    [/independent spirit/, "Independent Spirit Awards", "other"],
    [/goya award/, "Goya Awards", "other"],
    [/grammy/, "Grammy Awards", "other"],
    [/tony award/, "Tony Awards", "other"],
    [/annie award/, "Annie Awards", "other"],
    [/european film award/, "European Film Awards", "other"],
    [/cesar award|césar/, "César Awards", "other"],
    [/national board of review/, "National Board of Review", "other"],
    [/gotham award/, "Gotham Awards", "other"],
    [/peabody/, "Peabody Awards", "other"],
    [/aacta/, "AACTA Awards", "other"],
    [/saturn award/, "Saturn Awards", "other"],
    [/empire award/, "Empire Awards", "other"],
    [/teen choice/, "Teen Choice Awards", "other"],
    [/mtv movie|mtv television|mtv video music/, "MTV Movie & TV Awards", "other"],
    [/the game award/, "The Game Awards", "other"],
    [/hugo award/, "Hugo Awards", "other"],
    [/black reel/, "Black Reel Awards", "other"],
    [/satellite award/, "Satellite Awards", "other"],
    [/people.?s choice/, "People Choice Awards", "other"],
    [/television critics association|tca award/, "Television Critics Association Awards", "other"],
    [/ficomic/, "FICOMIC Awards", "other"],
    [/golden raspberry|razzie/, "Golden Raspberry Awards", "other"],
    [/david di donatello/, "David di Donatello Awards", "other"],
    [/australian film institute|australian film awards/, "Australian Film Institute Awards", "other"],
    [/dorian award/, "Dorian Awards", "other"],
    [/sundance/, "Sundance Film Festival Awards", "other"],
    [/japan academy/, "Japan Academy Film Prize", "other"],
    [/filmfare/, "Filmfare Awards", "other"],
    [/hong kong film award/, "Hong Kong Film Awards", "other"]
  ];
  const match = known.find(([pattern]) => pattern.test(text));
  if (match) return { name: match[1], group: match[2] };
  const parent = wikidataValue(row, "parentLabel");
  const ceremony = wikidataValue(row, "ceremonyLabel");
  return { name: parent || ceremony || "جوائز أخرى", group: "other" };
}
function makeWikidataAwardsSummary(rows, record, imdbId) {
  if (!Array.isArray(rows) || !/^tt\d{5,12}$/.test(String(imdbId || ""))) return null;
  // Never aggregate a neighbouring result or a row outside this exact IMDb identity.
  rows = rows.filter(row => wikidataValue(row, "imdb") === imdbId);
  if (!rows.length) return null;
  const workIds = [...new Set(rows.map(row => wikidataValue(row, "work")).filter(Boolean))];
  if (workIds.length !== 1) return null;
  const grouped = new Map();
  const ceremonyYears = new Map();
  for (const row of rows) {
    const ceremony = wikidataValue(row, "ceremony");
    const year = wikidataYear(row);
    if (ceremony && year && !ceremonyYears.has(ceremony)) ceremonyYears.set(ceremony, year);
  }
  let workUrl = "";
  for (const row of rows) {
    const awardUri = wikidataValue(row, "award");
    const awardLabel = wikidataValue(row, "awardLabel");
    const workUri = wikidataValue(row, "work");
    const ceremonyUri = wikidataValue(row, "ceremony");
    if (!awardUri || !awardLabel) continue;
    if (/submission to (?:the )?academy awards|international submission/i.test(awardLabel)) continue;
    if (workUri && !workUrl) workUrl = workUri;
    const organization = wikidataOrganization(row);
    const year = wikidataYear(row) || ceremonyYears.get(ceremonyUri) || null;
    const status = wikidataValue(row, "status") === "win" ? "win" : "nomination";
    const eventKey = String(year || "undated");
    const key = awardUri + "|" + eventKey;
    const current = grouped.get(key) || {
      id: awardUri + "|" + eventKey, organization: organization.name, group: organization.group,
      category: awardLabel, year, status, recipients: new Map()
    };
    if (current.status !== "win" && status === "win") current.status = "win";
    const recipientUri = wikidataValue(row, "recipient");
    let recipientName = wikidataValue(row, "recipientLabel");
    const recipientType = wikidataValue(row, "recipientType") === "work" ? "work" : "person";
    if (!recipientName && recipientType === "work" && recipientUri === workUri) recipientName = record.title;
    if (recipientName) {
      const recipientKey = recipientUri || (recipientType + "|" + recipientName.toLowerCase());
      current.recipients.set(recipientKey, {
        ...(recipientUri ? { id: recipientUri } : {}),
        name: recipientName,
        type: recipientType,
        status
      });
    }
    grouped.set(key, current);
  }
  const all = [...grouped.values()];
  if (!all.length) return {
    status: "not_found", source: "Wikidata", imdbId, checkedAt: now,
    wikidataCheckedAt: now, wikidataSchemaVersion: WIKIDATA_AWARDS_VERSION
  };
  const toItem = item => ({
    id: item.id, organization: item.organization, category: item.category,
    year: item.year, status: item.status,
    ...(item.recipients.size ? { recipients: [...item.recipients.values()] } : {})
  });
  const oscars = all.filter(item => item.group === "oscars");
  const other = all.filter(item => item.group !== "oscars");
  const otherItems = other.slice().sort((a, b) => (b.year || 0) - (a.year || 0)).slice(0, 12).map(toItem);
  return {
    status: "available", source: "Wikidata",
    wikidataSchemaVersion: WIKIDATA_AWARDS_VERSION,
    sourceUrl: workUrl.startsWith("http://www.wikidata.org/entity/")
      ? "https://www.wikidata.org/wiki/" + workUrl.split("/").pop() : "",
    imdbId, checkedAt: now, wikidataCheckedAt: now,
    ...(oscars.length ? { oscars: {
      wins: oscars.filter(item => item.status === "win").length,
      nominations: oscars.length,
      items: oscars.slice().sort((a, b) => (b.year || 0) - (a.year || 0)).map(toItem)
    } } : {}),
    other: other.length ? {
      status: "available", source: "Wikidata", checkedAt: now,
      wins: other.filter(item => item.status === "win").length,
      nominations: other.filter(item => item.status === "nomination").length,
      items: otherItems
    } : { status: "not_found", source: "Wikidata", checkedAt: now }
  };
}
function wikidataQueryForIds(imdbIds) {
  const values = imdbIds.map(id => '"' + id + '"').join(" ");
  return `PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX p: <http://www.wikidata.org/prop/>
PREFIX ps: <http://www.wikidata.org/prop/statement/>
PREFIX pq: <http://www.wikidata.org/prop/qualifier/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT DISTINCT ?imdb ?work ?award ?awardLabel ?parentLabel ?ceremony ?ceremonyLabel ?year ?status ?recipient ?recipientLabel ?recipientType WHERE {
  VALUES ?imdb { ${values} }
  {
    { ?work wdt:P345 ?imdb . ?work p:P166 ?statement . ?statement ps:P166 ?award . BIND("win" AS ?status) BIND(?work AS ?recipient) BIND("work" AS ?recipientType) }
    UNION
    { ?work wdt:P345 ?imdb . ?work p:P1411 ?statement . ?statement ps:P1411 ?award . BIND("nomination" AS ?status) BIND(?work AS ?recipient) BIND("work" AS ?recipientType) }
    UNION
    { ?person p:P166 ?statement . ?statement ps:P166 ?award ; pq:P1686 ?work . ?work wdt:P345 ?imdb . BIND("win" AS ?status) BIND(?person AS ?recipient) BIND("person" AS ?recipientType) }
    UNION
    { ?person p:P1411 ?statement . ?statement ps:P1411 ?award ; (pq:P1686|pq:P2553) ?work . ?work wdt:P345 ?imdb . BIND("nomination" AS ?status) BIND(?person AS ?recipient) BIND("person" AS ?recipientType) }
  }
  OPTIONAL { ?statement pq:P585 ?date . BIND(YEAR(?date) AS ?year) }
  OPTIONAL {
    ?statement pq:P805 ?ceremony .
    OPTIONAL { ?ceremony rdfs:label ?ceremonyLabel . FILTER(LANG(?ceremonyLabel) = "en") }
  }
  OPTIONAL {
    ?award wdt:P361 ?parent .
    OPTIONAL { ?parent rdfs:label ?parentLabel . FILTER(LANG(?parentLabel) = "en") }
  }
  OPTIONAL { ?award rdfs:label ?awardLabel . FILTER(LANG(?awardLabel) = "en") }
  OPTIONAL { ?recipient rdfs:label ?recipientLabel . FILTER(LANG(?recipientLabel) = "en") }
}`;
}
async function queryWikidataAwards(imdbIds) {
  const validIds = [...new Set(imdbIds.filter(id => /^tt\d{5,12}$/.test(String(id))))].sort();
  if (!validIds.length) return null;
  const key = validIds.join("|");
  if (wikidataMemo.has(key)) return wikidataMemo.get(key);
  const job = (async () => {
    const wait = Math.max(0, wikidataNextAt - Date.now());
    wikidataNextAt = Date.now() + wait + 1350;
    if (wait) await sleep(wait);
    const query = wikidataQueryForIds(validIds);
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const response = await fetch(WIKIDATA_SPARQL, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "User-Agent": "CinemaArchiveAwards/1.0 (https://github.com/islamadel206/cinema-archive; contact: project maintainer)",
            "Accept": "application/sparql-results+json",
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
          },
          body: "query=" + encodeURIComponent(query)
        });
        if (response.status === 429 || response.status >= 500) {
          if (attempt === 0) {
            const retry = Number(response.headers.get("retry-after"));
            await sleep(Math.min(12000, Math.max(1800, retry * 1000 || 1800)));
            continue;
          }
          return null;
        }
        if (!response.ok) return null;
        const result = await response.json();
        return Array.isArray(result?.results?.bindings) ? result.results.bindings : null;
      } catch {
        if (attempt === 1) return null;
        await sleep(900);
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  })();
  wikidataMemo.set(key, job);
  const result = await job;
  if (!result) wikidataMemo.delete(key);
  return result;
}
function savedImdbId(record, previous) {
  const declaredId = String(record?.imdb_id || "").trim();
  const posterId = String(record?.poster?.id || "").trim();
  const validDeclared = /^tt\d{5,12}$/.test(declaredId) ? declaredId : "";
  const validPoster = /^tt\d{5,12}$/.test(posterId) ? posterId : "";
  // A conflicting catalog ID, poster ID, or same-work cached ID is an identity
  // error. Never use a newer provider ID to silently replace an existing identity.
  if (validDeclared && validPoster && validDeclared !== validPoster) return "";

  const sameWork = previous?.title === normalize(record?.title) &&
    Number(previous?.year) === Number(record?.year) && previous?.kind === record?.kind;
  const detailsId = sameWork
    ? previous?.details?.fields?.find(field => field?.label === "معرّف IMDb")?.value
    : "";
  const candidates = sameWork
    ? [previous?.awards?.imdbId, previous?.plot?.workId, detailsId]
      .map(value => String(value || "").trim()).filter(value => /^tt\d{5,12}$/.test(value))
    : [];
  const ids = [...new Set(candidates)];
  if (ids.length > 1) return "";
  const declaredOrPoster = validDeclared || validPoster;
  if (declaredOrPoster && ids.length === 1 && ids[0] !== declaredOrPoster) return "";
  return declaredOrPoster || (ids.length === 1 ? ids[0] : "");
}
function awardsBelongToRecord(record, previous, awards) {
  const expectedId = savedImdbId(record, previous);
  return !!expectedId && String(awards?.imdbId || "").trim() === expectedId;
}
function verifiedCinemetaIdentity(identity, expectedImdbId) {
  const expected = String(expectedImdbId || "").trim();
  const actual = String(identity?.id || "").trim();
  if (expected && actual !== expected) return null;
  return identity || null;
}
function awardEntryPatch(record, previous, refreshedAwards) {
  if (refreshedAwards && /^tt\d{5,12}$/.test(String(refreshedAwards.imdbId || ""))) {
    return { awards: refreshedAwards };
  }
  return awardsBelongToRecord(record, previous, previous?.awards)
    ? { awards: previous.awards }
    : { awards: undefined };
}
async function preloadWikidataAwards(records, previousRecords) {
  const ids = new Set();
  for (const record of records) {
    const old = previousRecords[recordUid(record)];
    const imdbId = savedImdbId(record, old);
    if (!imdbId) continue;
    const checkedAt = Number(old?.awards?.wikidataCheckedAt || 0);
    if (old?.awards?.wikidataSchemaVersion === WIKIDATA_AWARDS_VERSION &&
        checkedAt > 0 && now - checkedAt >= 0 && now - checkedAt < AWARDS_REFRESH_TTL) {
      wikidataCheckedIds.add(imdbId);
      continue;
    }
    ids.add(imdbId);
  }
  const uniqueIds = [...ids];
  console.log("Wikidata awards lookup: " + uniqueIds.length + " IMDb IDs in " +
    Math.ceil(uniqueIds.length / WIKIDATA_BATCH_SIZE) + " batches.");
  let successfulBatches = 0, failedBatches = 0, returnedRows = 0;
  for (let offset = 0; offset < uniqueIds.length; offset += WIKIDATA_BATCH_SIZE) {
    const batch = uniqueIds.slice(offset, offset + WIKIDATA_BATCH_SIZE);
    const rows = await queryWikidataAwards(batch);
    if (!rows) {
      failedBatches++;
      console.warn("Wikidata batch failed: " + (offset / WIKIDATA_BATCH_SIZE + 1));
      continue;
    }
    successfulBatches++;
    returnedRows += rows.length;
    for (const id of batch) {
      wikidataCheckedIds.add(id);
      wikidataRowsByImdb.set(id, []);
    }
    for (const row of rows) {
      const id = wikidataValue(row, "imdb");
      if (wikidataRowsByImdb.has(id)) wikidataRowsByImdb.get(id).push(row);
    }
    if (successfulBatches % 5 === 0 || offset + batch.length >= uniqueIds.length) {
      console.log("Wikidata batches: " + successfulBatches + " succeeded · " +
        failedBatches + " failed · " + returnedRows + " award rows.");
    }
  }
  console.log("Wikidata lookup complete: " + successfulBatches + "/" +
    Math.ceil(uniqueIds.length / WIKIDATA_BATCH_SIZE) + " batches · " + returnedRows +
    " raw award rows · " + failedBatches + " failed.");
}
async function lookupWikidataAwards(imdbId) {
  if (wikidataCheckedIds.has(imdbId)) return wikidataRowsByImdb.get(imdbId) || [];
  const rows = await queryWikidataAwards([imdbId]);
  if (!rows) return null;
  wikidataCheckedIds.add(imdbId);
  wikidataRowsByImdb.set(imdbId, rows.filter(row => wikidataValue(row, "imdb") === imdbId));
  return wikidataRowsByImdb.get(imdbId);
}

function wikidataDetailsQueryForIds(imdbIds) {
  const values = imdbIds.map(id => '"' + id + '"').join(" ");
  return `PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX bd: <http://www.bigdata.com/rdf#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?imdb ?work ?workLabel
  (SAMPLE(?releaseDateValue) AS ?releaseDate)
  (SAMPLE(?runtimeValue) AS ?runtime)
  (SAMPLE(?officialWebsiteValue) AS ?officialWebsite)
  (GROUP_CONCAT(DISTINCT ?countryLabel; separator="|") AS ?countries)
  (GROUP_CONCAT(DISTINCT ?languageLabel; separator="|") AS ?languages)
  (GROUP_CONCAT(DISTINCT ?crewEntry; separator="|") AS ?crew)
WHERE {
  VALUES ?imdb { ${values} }
  ?work wdt:P345 ?imdb .
  OPTIONAL { ?work wdt:P577 ?releaseDateValue . }
  OPTIONAL { ?work wdt:P2047 ?runtimeValue . }
  OPTIONAL { ?work wdt:P856 ?officialWebsiteValue . }
  OPTIONAL { ?work wdt:P495 ?country . }
  OPTIONAL { ?work wdt:P364 ?language . }
  OPTIONAL {
    {
      ?work wdt:P57 ?crewPerson . BIND("directors" AS ?crewRole)
    } UNION {
      ?work wdt:P58 ?crewPerson . BIND("screenwriters" AS ?crewRole)
    } UNION {
      ?work wdt:P161 ?crewPerson . BIND("cast" AS ?crewRole)
    } UNION {
      ?work wdt:P162 ?crewPerson . BIND("producers" AS ?crewRole)
    } UNION {
      ?work wdt:P344 ?crewPerson . BIND("cinematographers" AS ?crewRole)
    } UNION {
      ?work wdt:P1040 ?crewPerson . BIND("editors" AS ?crewRole)
    } UNION {
      ?work wdt:P86 ?crewPerson . BIND("composers" AS ?crewRole)
    } UNION {
      ?work wdt:P2554 ?crewPerson . BIND("productionDesigners" AS ?crewRole)
    } UNION {
      ?work wdt:P2515 ?crewPerson . BIND("costumeDesigners" AS ?crewRole)
    } UNION {
      ?work wdt:P4805 ?crewPerson . BIND("makeupArtists" AS ?crewRole)
    } UNION {
      ?work wdt:P5028 ?crewPerson . BIND("soundDesigners" AS ?crewRole)
    }
    ?crewPerson rdfs:label ?crewPersonLabel .
    FILTER(LANG(?crewPersonLabel) = "en")
    BIND(CONCAT(?crewRole, "=", STR(?crewPersonLabel)) AS ?crewEntry)
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
GROUP BY ?imdb ?work ?workLabel`;
}

function wikidataDetailsValue(row, key) {
  return String(row?.[key]?.value || "");
}

function makeWikidataDetails(rows, imdbId, record) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const matches = rows.filter(row => wikidataDetailsValue(row, "imdb") === imdbId);
  if (!matches.length) return null;
  const entities = [...new Set(matches.map(row => wikidataDetailsValue(row, "work")).filter(Boolean))];
  if (entities.length !== 1) return null;
  const rowsForWork = matches.filter(row => wikidataDetailsValue(row, "work") === entities[0]);
  const row = rowsForWork[0];
  const split = key => [...new Set(rowsForWork.flatMap(item =>
    wikidataDetailsValue(item, key).split("|").map(value => value.trim()).filter(Boolean)
  ))].slice(0, key === "cast" ? 12 : 8);
  const crewRoles = new Set([
    "directors", "screenwriters", "cast", "producers", "cinematographers", "editors",
    "composers", "productionDesigners", "costumeDesigners", "makeupArtists", "soundDesigners"
  ]);
  const crew = Object.fromEntries([...crewRoles].map(role => [role, []]));
  for (const token of wikidataDetailsValue(row, "crew").split("|")) {
    const separator = token.indexOf("=");
    if (separator < 0) continue;
    const role = token.slice(0, separator);
    const name = token.slice(separator + 1).trim();
    if (crewRoles.has(role) && name && !crew[role].includes(name)) crew[role].push(name);
  }
  for (const role of crewRoles) crew[role] = crew[role].slice(0, 12);
  const entityId = entities[0].split("/").pop();
  const releaseDate = wikidataDetailsValue(row, "releaseDate");
  const runtime = wikidataDetailsValue(row, "runtime");
  const title = wikidataDetailsValue(row, "workLabel");
  const year = firstYear(releaseDate);
  if (record && year && year !== Number(record.year)) return null;
  return {
    schemaVersion: WIKIDATA_DETAILS_VERSION,
    source: "Wikidata",
    sourceUrl: entityId ? "https://www.wikidata.org/wiki/" + entityId : "",
    entityId,
    title,
    releaseDate,
    runtime,
    officialWebsite: wikidataDetailsValue(row, "officialWebsite"),
    countries: split("countries"),
    languages: split("languages"),
    directors: crew.directors,
    screenwriters: crew.screenwriters,
    producers: crew.producers,
    cinematographers: crew.cinematographers,
    editors: crew.editors,
    composers: crew.composers,
    productionDesigners: crew.productionDesigners,
    costumeDesigners: crew.costumeDesigners,
    makeupArtists: crew.makeupArtists,
    soundDesigners: crew.soundDesigners,
    cast: crew.cast.slice(0, 12),
    checkedAt: now
  };
}

async function queryWikidataDetails(imdbIds) {
  const validIds = [...new Set(imdbIds.filter(id => /^tt\d{5,12}$/.test(String(id))))].sort();
  if (!validIds.length) return null;
  const query = wikidataDetailsQueryForIds(validIds);
  const wait = Math.max(0, wikidataDetailsNextAt - Date.now());
  wikidataDetailsNextAt = Date.now() + wait + 1350;
  if (wait) await sleep(wait);
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch(WIKIDATA_DETAILS_SPARQL, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "User-Agent": "CinemaArchiveMetadata/1.0 (https://github.com/islamadel206/cinema-archive)",
          "Accept": "application/sparql-results+json",
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
        },
        body: "query=" + encodeURIComponent(query)
      });
      if (response.status === 429 || response.status >= 500) {
        if (attempt === 0) {
          const retry = Number(response.headers.get("retry-after"));
          await sleep(Math.min(12000, Math.max(1800, retry * 1000 || 1800)));
          continue;
        }
        console.warn("Wikidata details request failed with HTTP " + response.status +
          " after retry for " + validIds.length + " IMDb IDs.");
        return null;
      }
      if (!response.ok) {
        console.warn("Wikidata details request rejected with HTTP " + response.status +
          " for " + validIds.length + " IMDb IDs.");
        return null;
      }
      const result = await response.json();
      if (!Array.isArray(result?.results?.bindings)) {
        console.warn("Wikidata details endpoint returned an unexpected response for " +
          validIds.length + " IMDb IDs.");
        return null;
      }
      return result.results.bindings;
    } catch (error) {
      if (attempt === 1) {
        console.warn("Wikidata details request failed after retry (" +
          String(error?.name || "Error") + "): " +
          String(error?.message || error).slice(0, 180));
        return null;
      }
      await sleep(900);
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}


function sparqlString(value) {
  return '"' + String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/"/g, "\\\"")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n") + '"';
}

function wikidataStoryTitleQuery(requests) {
  const values = requests.map(request =>
    "(" + [
      sparqlString(request.title),
      Number(request.year),
      sparqlString(request.kind),
      sparqlString(request.imdbId || "")
    ].join(" ") + ")"
  ).join("\n");
  return `PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT DISTINCT ?requestedTitle ?requestedYear ?requestedKind ?requestedImdb ?work ?workLabel ?foundImdb
WHERE {
  VALUES (?requestedTitle ?requestedYear ?requestedKind ?requestedImdb) {
${values}
  }
  ?work rdfs:label ?workLabel .
  FILTER(LANG(?workLabel) = "en")
  FILTER(LCASE(STR(?workLabel)) = LCASE(?requestedTitle))
  {
    ?work wdt:P577 ?workDate .
  } UNION {
    ?work wdt:P580 ?workDate .
  } UNION {
    ?work wdt:P571 ?workDate .
  }
  FILTER(YEAR(?workDate) = ?requestedYear)
  {
    FILTER(?requestedKind = "movie")
    ?work wdt:P31/wdt:P279* wd:Q11424 .
  } UNION {
    FILTER(?requestedKind = "series")
    ?work wdt:P31/wdt:P279* wd:Q5398426 .
  }
  OPTIONAL { ?work wdt:P345 ?foundImdb . }
  FILTER(?requestedImdb = "" || ?foundImdb = ?requestedImdb)
}`;
}

function wikidataStoryEntityQuery(requests) {
  const values = requests.map(request =>
    "(" + [
      sparqlString(request.title),
      Number(request.year),
      sparqlString(request.kind),
      sparqlString(request.imdbId || ""),
      "<http://www.wikidata.org/entity/" + String(request.entityId) + ">"
    ].join(" ") + ")"
  ).join("\n");
  return `PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
SELECT DISTINCT ?requestedTitle ?requestedYear ?requestedKind ?requestedImdb ?work
WHERE {
  VALUES (?requestedTitle ?requestedYear ?requestedKind ?requestedImdb ?work) {
${values}
  }
  ?work wdt:P577|wdt:P580|wdt:P571 ?workDate .
  FILTER(YEAR(?workDate) = ?requestedYear)
  ?work wdt:P31/wdt:P279* ?workClass .
  FILTER(
    (?requestedKind = "movie" && ?workClass = wd:Q11424) ||
    (?requestedKind = "series" && (?workClass = wd:Q5398426 || ?workClass = wd:Q15416))
  )
  OPTIONAL { ?work wdt:P345 ?foundImdb . }
  FILTER(?requestedImdb = "" || !BOUND(?foundImdb) || ?foundImdb = ?requestedImdb)
}
`;
}

function wikidataExactTitleSearchIds(results, title) {
  const expected = normalize(title);
  if (!expected) return [];
  return [...new Set((Array.isArray(results) ? results : [])
    .filter(item => {
      const candidates = [
        item?.label,
        item?.match?.text,
        ...(Array.isArray(item?.aliases) ? item.aliases.map(alias =>
          typeof alias === "string" ? alias : alias?.value || "") : [])
      ];
      return candidates.some(candidate => normalize(candidate) === expected);
    })
    .map(item => String(item?.id || "").trim())
    .filter(id => /^Q\d+$/.test(id)))];
}

async function searchWikidataStoryEntityCandidates(request) {
  // Search exact labels/aliases in the title's likely source languages. Each
  // candidate is only a lead: the following SPARQL check must still prove
  // release year, work class and any IMDb identifier before it can be linked.
  const candidates = new Set();
  for (const language of ["en", "fr", "ar"]) {
    const params = new URLSearchParams({
      action: "wbsearchentities",
      format: "json",
      language,
      uselang: language,
      type: "item",
      limit: "50",
      search: String(request.title || "")
    });
    const payload = await requestJson(WIKIDATA_API + "?" + params.toString(), "wikidata");
    for (const id of wikidataExactTitleSearchIds(payload?.search, request.title)) candidates.add(id);
  }
  return [...candidates];
}

function wikidataStoryRequestKey(request) {
  return [
    String(request.title || "").trim(),
    Number(request.year),
    String(request.kind || ""),
    String(request.imdbId || "")
  ].join("|");
}

function mapWikidataStoryTitleMatches(requests, rows) {
  const matches = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const key = [
      String(row?.requestedTitle?.value || ""),
      Number(row?.requestedYear?.value || 0),
      String(row?.requestedKind?.value || ""),
      String(row?.requestedImdb?.value || "")
    ].join("|");
    const qid = String(row?.work?.value || "").split("/").pop();
    if (!/^Q\d+$/.test(qid)) continue;
    if (!matches.has(key)) matches.set(key, new Set());
    matches.get(key).add(qid);
  }
  const resolved = new Map();
  let ambiguous = 0;
  for (const request of requests) {
    const key = [
      request.title,
      Number(request.year),
      request.kind,
      String(request.imdbId || "")
    ].join("|");
    const qids = matches.get(key);
    if (qids?.size === 1) resolved.set(request.uid, { entityId: [...qids][0] });
    else if (qids?.size > 1) ambiguous++;
  }
  return { resolved, ambiguous };
}

async function queryWikidataStoryTitleMatches(requests, queryBuilder = wikidataStoryTitleQuery, phase = "exact-title") {
  if (!requests.length) return [];
  const batchSize = 8;
  const batches = Math.ceil(requests.length / batchSize);
  const allRows = [];
  let succeeded = 0;
  let failed = 0;
  console.log("Wikidata " + phase + " story lookup: " + requests.length +
    " identities in " + batches + " small batches.");

  for (let offset = 0; offset < requests.length; offset += batchSize) {
    const batch = requests.slice(offset, offset + batchSize);
    const query = queryBuilder(batch);
    const wait = Math.max(0, wikidataDetailsNextAt - Date.now());
    wikidataDetailsNextAt = Date.now() + wait + 1500;
    if (wait) await sleep(wait);
    let batchRows = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      try {
        const response = await fetch(WIKIDATA_DETAILS_SPARQL, {
          method: "POST",
          signal: controller.signal,
          headers: {
            "User-Agent": "CinemaArchiveMetadata/1.0 (https://github.com/islamadel206/cinema-archive)",
            "Accept": "application/sparql-results+json",
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
          },
          body: "query=" + encodeURIComponent(query)
        });
        if (response.status === 429 || response.status >= 500) {
          if (attempt === 0) {
            const retry = Number(response.headers.get("retry-after"));
            await sleep(Math.min(10000, Math.max(1800, retry * 1000 || 1800)));
            continue;
          }
          console.warn("Wikidata " + phase + " batch " + (Math.floor(offset / batchSize) + 1) +
            "/" + batches + " failed with HTTP " + response.status + ".");
          break;
        }
        if (!response.ok) {
          const detail = (await response.text().catch(() => "")).replace(/\\s+/g, " ").slice(0, 220);
          console.warn("Wikidata " + phase + " batch " + (Math.floor(offset / batchSize) + 1) +
            "/" + batches + " rejected with HTTP " + response.status +
            (detail ? ": " + detail : "") + ".");
          break;
        }
        const result = await response.json();
        if (!Array.isArray(result?.results?.bindings)) {
          console.warn("Wikidata " + phase + " batch " + (Math.floor(offset / batchSize) + 1) +
            "/" + batches + " returned an unexpected response.");
          break;
        }
        batchRows = result.results.bindings;
        break;
      } catch (error) {
        if (attempt === 1) {
          console.warn("Wikidata " + phase + " batch " + (Math.floor(offset / batchSize) + 1) +
            "/" + batches + " failed (" + String(error?.name || "Error") + "): " +
            String(error?.message || error).slice(0, 180));
        } else {
          await sleep(900);
        }
      } finally {
        clearTimeout(timer);
      }
    }

    if (batchRows) {
      succeeded++;
      allRows.push(...batchRows);
    } else {
      failed++;
    }
    console.log("Wikidata " + phase + " batches: " + succeeded + " succeeded · " +
      failed + " failed · " + allRows.length + " candidate rows.");
  }
  console.log("Wikidata " + phase + " lookup complete: " + succeeded +
    "/" + batches + " batches · " + allRows.length + " candidate rows.");
  return succeeded ? allRows : null;
}


async function requestWikidataEntities(ids, props = "claims|labels") {
  const validIds = [...new Set((ids || []).filter(id => /^Q\d+$/.test(String(id || ""))))];
  if (!validIds.length) return {};
  const output = {};
  for (let offset = 0; offset < validIds.length; offset += 50) {
    const batch = validIds.slice(offset, offset + 50);
    const wait = Math.max(0, wikidataApiNextAt - Date.now());
    wikidataApiNextAt = Date.now() + wait + 250;
    if (wait) await sleep(wait);
    const params = new URLSearchParams({
      action: "wbgetentities",
      format: "json",
      ids: batch.join("|"),
      props,
      languages: "en|mul",
      languagefallback: "1"
    });
    let result = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const response = await fetch(WIKIDATA_API + "?" + params.toString(), {
          signal: controller.signal,
          headers: {
            "User-Agent": "CinemaArchiveMetadata/1.0 (https://github.com/islamadel206/cinema-archive)",
            "Accept": "application/json"
          }
        });
        if (response.status === 429 || response.status >= 500) {
          if (attempt === 0) {
            const retry = Number(response.headers.get("retry-after"));
            await sleep(Math.min(10000, Math.max(1200, retry * 1000 || 1200)));
            continue;
          }
          console.warn("Wikidata entity API failed with HTTP " + response.status +
            " for " + batch.length + " entities.");
          break;
        }
        if (!response.ok) {
          console.warn("Wikidata entity API rejected request with HTTP " + response.status +
            " for " + batch.length + " entities.");
          break;
        }
        const payload = await response.json();
        if (!payload?.entities || payload?.error) {
          console.warn("Wikidata entity API returned an unexpected response for " +
            batch.length + " entities.");
          break;
        }
        result = payload.entities;
        break;
      } catch (error) {
        if (attempt === 1) {
          console.warn("Wikidata entity API request failed (" +
            String(error?.name || "Error") + "): " +
            String(error?.message || error).slice(0, 160));
        } else {
          await sleep(500);
        }
      } finally {
        clearTimeout(timer);
      }
    }
    if (result) Object.assign(output, result);
  }
  return output;
}

function wikidataClaimEntityIds(entity, property) {
  const statements = Array.isArray(entity?.claims?.[property]) ? entity.claims[property] : [];
  return [...new Set(statements
    .filter(statement => statement?.rank !== "deprecated")
    .map(statement => statement?.mainsnak?.datavalue?.value?.id)
    .filter(id => /^Q\d+$/.test(String(id || ""))))];
}

async function queryWikidataKeyCrew(rows) {
  const workCandidates = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const imdbId = wikidataDetailsValue(row, "imdb");
    const workUri = wikidataDetailsValue(row, "work");
    const workId = workUri.match(/\/(Q\d+)$/)?.[1] || "";
    if (!/^tt\d{5,12}$/.test(imdbId) || !workId) continue;
    const candidates = workCandidates.get(imdbId) || new Set();
    candidates.add(workId);
    workCandidates.set(imdbId, candidates);
  }
  // Never attach crew from an ambiguous or conflicting Wikidata work identity.
  const workByImdb = new Map([...workCandidates]
    .filter(([, candidates]) => candidates.size === 1)
    .map(([imdbId, candidates]) => [imdbId, [...candidates][0]]));
  const ambiguous = [...workCandidates.values()].filter(candidates => candidates.size > 1).length;
  if (ambiguous) console.warn("Wikidata crew identity check skipped " + ambiguous +
    " IMDb IDs linked to multiple work entities.");
  const workIds = [...new Set(workByImdb.values())];
  const works = await requestWikidataEntities(workIds, "claims");
  const personByImdb = new Map();
  const personIds = new Set();
  for (const [imdbId, workId] of workByImdb) {
    const entity = works[workId];
    const directors = wikidataClaimEntityIds(entity, "P57");
    const screenwriters = wikidataClaimEntityIds(entity, "P58");
    personByImdb.set(imdbId, { directors, screenwriters });
    for (const id of [...directors, ...screenwriters]) personIds.add(id);
  }
  const people = await requestWikidataEntities([...personIds], "labels");
  const labelFor = id => {
    const labels = people[id]?.labels || {};
    return String(labels.en?.value || labels.mul?.value ||
      Object.values(labels).find(label => label?.value)?.value || "").trim();
  };
  const output = new Map();
  for (const [imdbId, refs] of personByImdb) {
    output.set(imdbId, {
      directors: [...new Set(refs.directors.map(labelFor).filter(Boolean))].slice(0, 8),
      screenwriters: [...new Set(refs.screenwriters.map(labelFor).filter(Boolean))].slice(0, 8)
    });
  }
  const mapped = [...output.values()].filter(item => item.directors.length || item.screenwriters.length).length;
  console.log("Wikidata entity API crew fallback: " + workIds.length + " works · " +
    personIds.size + " people · " + mapped + " works with director/writer data.");
  return output;
}

async function preloadWikidataDetails(records, previousRecords) {
  const ids = new Set();
  for (const record of records) {
    const old = previousRecords[recordUid(record)];
    const imdbId = savedImdbId(record, old);
    if (!imdbId) continue;
    const cached = old?.details?.wikidata;
    const age = now - Number(cached?.checkedAt || 0);
    if (cached?.schemaVersion === WIKIDATA_DETAILS_VERSION && age >= 0 &&
        age < AWARDS_REFRESH_TTL) {
      wikidataDetailsByImdb.set(imdbId, cached);
      continue;
    }
    // Story recovery also needs a Wikidata QID, even when all visible metadata
    // is already filled. Previously those records were skipped here, so the
    // Wikipedia fallback never got a chance to discover their exact article.
    if (!shouldLookupWikidataDetails(record, old, cached)) continue;
    ids.add(imdbId);
  }
  const uniqueIds = [...ids];
  console.log("Wikidata details lookup: " + uniqueIds.length + " IMDb IDs in " +
    Math.ceil(uniqueIds.length / WIKIDATA_DETAILS_BATCH_SIZE) + " batches.");
  let succeeded = 0, failed = 0, rowsCount = 0;
  for (let offset = 0; offset < uniqueIds.length; offset += WIKIDATA_DETAILS_BATCH_SIZE) {
    const batch = uniqueIds.slice(offset, offset + WIKIDATA_DETAILS_BATCH_SIZE);
    const rows = await queryWikidataDetails(batch);
    if (!rows) { failed++; continue; }
    succeeded++;
    rowsCount += rows.length;
    const keyCrew = await queryWikidataKeyCrew(rows);
    for (const id of batch) {
      const record = records.find(item => savedImdbId(item, previousRecords[recordUid(item)]) === id);
      const details = makeWikidataDetails(rows, id, record);
      if (details) {
        const crew = keyCrew.get(id);
        if (crew?.directors?.length) details.directors = crew.directors;
        if (crew?.screenwriters?.length) details.screenwriters = crew.screenwriters;
        wikidataDetailsByImdb.set(id, details);
      }
    }
    if (succeeded % 5 === 0 || offset + batch.length >= uniqueIds.length) {
      console.log("Wikidata details batches: " + succeeded + " succeeded · " + failed + " failed · " + rowsCount + " rows.");
    }
  }
  console.log("Wikidata details lookup complete: " + succeeded + "/" +
    Math.ceil(uniqueIds.length / WIKIDATA_DETAILS_BATCH_SIZE) + " batches · " + rowsCount + " rows · " + failed + " failed.");
}

async function preloadWikidataStoryEntitiesByTitle(records, previousRecords) {
  const unique = new Map();
  for (const record of records) {
    const key = recordUid(record);
    const old = previousRecords[key];
    const imdbId = savedImdbId(record, old);
    const cached = (imdbId ? wikidataDetailsByImdb.get(imdbId) : null) ||
      old?.details?.wikidata || null;
    if (/^Q\d+$/.test(String(cached?.entityId || ""))) continue;
    const request = {
      uid: key,
      title: String(record.title || "").trim(),
      year: Number(record.year),
      kind: record.kind,
      imdbId: /^tt\d{5,12}$/.test(String(imdbId || "")) ? String(imdbId) : ""
    };
    const requestKey = wikidataStoryRequestKey(request);
    if (!unique.has(requestKey)) unique.set(requestKey, request);
  }
  const requests = [...unique.values()];
  if (!requests.length) {
    console.log("Wikidata story identity discovery: no unresolved story identities need lookup.");
    return;
  }

  const exactRows = await queryWikidataStoryTitleMatches(requests);
  const exactResult = mapWikidataStoryTitleMatches(requests, exactRows || []);
  const resolved = new Map(exactResult.resolved);

  // A label-only SPARQL lookup can miss items whose English label differs from
  // the exact title or whose IMDb property is absent. Search labels and aliases,
  // then independently verify year, media type and any IMDb ID before accepting.
  const unresolved = requests.filter(request => !resolved.has(request.uid));
  let searchedCandidateCount = 0;
  let searchedResult = { resolved: new Map(), ambiguous: 0 };
  const skipSearchFallback = process.env.WIKIDATA_SKIP_STORY_SEARCH_FALLBACK === "true";
  if (unresolved.length && !skipSearchFallback) {
    const searchedRequests = [];
    for (const request of unresolved) {
      const entityIds = await searchWikidataStoryEntityCandidates(request);
      if (!entityIds.length) continue;
      searchedCandidateCount += entityIds.length;
      for (const entityId of entityIds) searchedRequests.push({ ...request, entityId });
    }
    console.log("Wikidata exact-title API search: " + unresolved.length +
      " unresolved identities · " + searchedCandidateCount + " exact label/alias candidates.");
    if (searchedRequests.length) {
      const searchedRows = await queryWikidataStoryTitleMatches(
        searchedRequests, wikidataStoryEntityQuery, "searched-entity-verification"
      );
      searchedResult = mapWikidataStoryTitleMatches(unresolved, searchedRows || []);
      for (const [uid, entity] of searchedResult.resolved) resolved.set(uid, entity);
    }
  } else if (unresolved.length && skipSearchFallback) {
    console.log("Wikidata broad title/alias search skipped for this targeted import; exact-title checks and verified IMDb identity remain active.");
  }

  for (const [uid, entity] of resolved) wikidataStoryEntityByUid.set(uid, entity);

  // Propagate one verified work identity to duplicate collection records using
  // the same raw-title/year/type/IMDb tuple, without touching their own details.
  const resolvedByTuple = new Map();
  for (const request of requests) {
    const entity = resolved.get(request.uid);
    if (entity) resolvedByTuple.set(wikidataStoryRequestKey(request), entity);
  }
  for (const record of records) {
    const key = recordUid(record);
    const imdbId = savedImdbId(record, previousRecords[key]);
    const tuple = wikidataStoryRequestKey({
      title: String(record.title || "").trim(),
      year: Number(record.year),
      kind: record.kind,
      imdbId: /^tt\d{5,12}$/.test(String(imdbId || "")) ? String(imdbId) : ""
    });
    const entity = resolvedByTuple.get(tuple);
    if (entity) wikidataStoryEntityByUid.set(key, entity);
  }

  console.log("Wikidata story identity discovery: " + requests.length +
    " identities checked · " + exactResult.resolved.size + " direct matches · " +
    searchedResult.resolved.size + " search-verified matches · " +
    (exactResult.ambiguous + searchedResult.ambiguous) + " ambiguous matches rejected.");
  if (exactRows === null && !searchedCandidateCount) {
    console.warn("Wikidata story identity discovery returned no usable response; existing verified sources remain unchanged.");
  }
}

async function preloadWikidataOfficialWebsites(records, previousRecords) {
  const qidByUid = new Map();
  const cachedWebsiteByUid = new Map();
  const workQids = new Set();
  for (const record of records) {
    const uid = recordUid(record);
    const old = previousRecords[uid];
    const cached = old?.details?.wikidata || null;
    const storyEntity = wikidataStoryEntityByUid.get(uid) || {};
    const qid = String(cached?.entityId || storyEntity?.entityId || "").trim();
    const cachedWebsite = normalizeWikidataOfficialWebsiteUrl(
      cached?.officialWebsite || storyEntity?.officialWebsite
    );
    if (cachedWebsite) cachedWebsiteByUid.set(uid, cachedWebsite);
    if (!/^Q\d+$/.test(qid)) {
      if (cachedWebsite || Object.keys(storyEntity).length) {
        wikidataStoryEntityByUid.set(uid, {
          ...storyEntity,
          ...(cachedWebsite ? { officialWebsite: cachedWebsite } : {})
        });
      }
      continue;
    }
    qidByUid.set(uid, qid);
    workQids.add(qid);
  }

  if (!workQids.size) {
    console.log("Wikidata linked-source lookup: no exact work QIDs are available.");
    return;
  }

  // Resolve official sites only through relationships carried by the exact
  // work entity: production company (P272), distributor (P750), and original
  // broadcaster (P449). Each related entity must expose its own P856 website.
  const workEntities = await requestWikidataEntities([...workQids], "claims|labels");
  const relationships = [
    { property: "P272", role: "production company" },
    { property: "P750", role: "distributor" },
    { property: "P449", role: "original broadcaster" }
  ];
  const relatedIdsByUid = new Map();
  const uniqueRelatedIds = new Set();
  let workWebsitesFound = 0;
  for (const [uid, qid] of qidByUid) {
    const work = workEntities[qid] || {};
    const workWebsiteValues = (work?.claims?.P856 || [])
      .filter(item => item?.rank !== "deprecated")
      .map(item => item?.mainsnak?.datavalue?.value)
      .filter(value => typeof value === "string");
    const workWebsite = cachedWebsiteByUid.get(uid) ||
      workWebsiteValues.map(normalizeWikidataOfficialWebsiteUrl).find(Boolean) || "";
    if (workWebsite) {
      const current = wikidataStoryEntityByUid.get(uid) || {};
      wikidataStoryEntityByUid.set(uid, {
        ...current, entityId: qid, officialWebsite: workWebsite
      });
      workWebsitesFound++;
    }

    const related = [];
    for (const relationship of relationships) {
      const ids = wikidataClaimEntityIds(work, relationship.property).slice(0, 8);
      for (const relatedQid of ids) {
        related.push({ qid: relatedQid, role: relationship.role });
        uniqueRelatedIds.add(relatedQid);
      }
    }
    relatedIdsByUid.set(uid, related);
  }

  if (!uniqueRelatedIds.size) {
    console.log("Wikidata linked-source lookup: " + workQids.size +
      " exact work entities checked · no P272/P750/P449 relationships found · " +
      workWebsitesFound + " work-specific P856 websites retained.");
    return;
  }

  const relatedEntities = await requestWikidataEntities([...uniqueRelatedIds], "claims|labels");
  const websiteByQid = new Map();
  for (const relatedQid of uniqueRelatedIds) {
    const entity = relatedEntities[relatedQid] || {};
    const websites = (entity?.claims?.P856 || [])
      .filter(item => item?.rank !== "deprecated")
      .map(item => item?.mainsnak?.datavalue?.value)
      .filter(value => typeof value === "string")
      .map(normalizeWikidataOfficialWebsiteUrl)
      .filter(Boolean);
    const labels = entity?.labels || {};
    const name = String(
      labels.en?.value || labels.mul?.value || Object.values(labels)[0]?.value || ""
    ).trim();
    const website = [...new Set(websites)][0] || "";
    if (website) websiteByQid.set(relatedQid, { qid: relatedQid, name, url: website });
  }

  let linkedOrganizations = 0;
  let worksWithLinkedSites = 0;
  const roleCounts = { "production company": 0, distributor: 0, "original broadcaster": 0 };
  for (const [uid, qid] of qidByUid) {
    const linkedSites = (relatedIdsByUid.get(uid) || [])
      .map(link => {
        const site = websiteByQid.get(link.qid);
        return site ? { ...site, role: link.role } : null;
      })
      .filter(Boolean);
    const uniqueSites = [...new Map(linkedSites.map(item => [
      item.url, item
    ])).values()].slice(0, 8);
    linkedOrganizations += uniqueSites.length;
    if (uniqueSites.length) worksWithLinkedSites++;
    for (const item of uniqueSites) roleCounts[item.role] = (roleCounts[item.role] || 0) + 1;
    const current = wikidataStoryEntityByUid.get(uid) || {};
    const workWebsite = current.officialWebsite || cachedWebsiteByUid.get(uid) || "";
    wikidataStoryEntityByUid.set(uid, {
      ...current,
      entityId: qid,
      ...(workWebsite ? { officialWebsite: workWebsite } : {}),
      linkedOfficialWebsites: uniqueSites
    });
  }

  console.log("Wikidata work official websites: " + workQids.size +
    " exact works checked · " + workWebsitesFound + " work P856 sites found or cached.");
  console.log("Wikidata linked rights-holder discovery: " + uniqueRelatedIds.size +
    " related entities checked · " + linkedOrganizations +
    " official P856 websites attached to " + worksWithLinkedSites + " works" +
    " · production companies " + roleCounts["production company"] +
    " · distributors " + roleCounts.distributor +
    " · original broadcasters " + roleCounts["original broadcaster"] + ".");
}

async function preloadWikidataWikipediaTitles(records, previousRecords) {
  const qidByUid = new Map();
  const qids = new Set();
  for (const record of records) {
    const key = recordUid(record);
    const old = previousRecords[key];
    if (!shouldLoadWikidataStorySitelinks(old, record)) continue;
    const imdbId = savedImdbId(record, old);
    const cached = (imdbId ? wikidataDetailsByImdb.get(imdbId) : null) ||
      old?.details?.wikidata || null;
    const qid = String(cached?.entityId || wikidataStoryEntityByUid.get(key)?.entityId || "").trim();
    if (!/^Q\d+$/.test(qid)) continue;
    qidByUid.set(key, qid);
    qids.add(qid);
  }
  if (!qids.size) {
    console.log("Wikidata-linked Wikipedia fallback: no verified Wikidata work entities available.");
    return;
  }
  const entities = await requestWikidataEntities([...qids], "sitelinks");
  let linkedEnglish = 0, linkedArabic = 0;
  for (const [uid, qid] of qidByUid) {
    const title = String(entities[qid]?.sitelinks?.enwiki?.title || "").trim();
    const arabicTitle = String(entities[qid]?.sitelinks?.arwiki?.title || "").trim();
    if (!title && !arabicTitle) continue;
    wikidataWikipediaPagesByUid.set(uid, { qid, title, arabicTitle });
    if (title) linkedEnglish++;
    if (arabicTitle) linkedArabic++;
  }
  console.log("Wikidata-linked Wikipedia fallback: " + qids.size +
    " verified work entities · " + linkedEnglish + " English · " + linkedArabic + " Arabic sitelinks.");
}


function awardWorkMatches(detail, hit, record) {
  const work = detail?.work;
  if (!work || !detail?.recognition || !Array.isArray(detail.recognition.units)) return false;
  const titleCandidates = [work.display_title, work.title, hit?.display_title, hit?.title]
    .filter(value => typeof value === "string" && value.trim());
  if (!titleCandidates.some(title => exactTitle(title, record))) return false;

  const serializedWork = JSON.stringify(work);
  const imdbIds = [...new Set(serializedWork.match(/tt\d{5,12}/g) || [])];
  const expectedId = String(record.imdb_id || "");
  if (expectedId && imdbIds.length && !imdbIds.includes(expectedId)) return false;

  const yearText = firstValue(
    work.release_year, work.year, work.start_year, work.release_date,
    work.original_release_date, work.primary_release_date, work.first_release_year
  );
  const year = firstYear(yearText);
  if (year && year !== Number(record.year)) return false;
  // When no IMDb identifier is present, require an exact title AND release year.
  if ((!expectedId || !imdbIds.length) && year !== Number(record.year)) return false;
  return true;
}
async function requestAwardDBJson(url, apiKey) {
  if (awardDbMemo.has(url)) return awardDbMemo.get(url);
  const job = (async () => {
    const wait = Math.max(0, awardDbNextAt - Date.now());
    awardDbNextAt = Date.now() + wait + 1050;
    if (wait) await sleep(wait);

    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          redirect: "follow",
          headers: {
            "Authorization": "Bearer " + apiKey,
            "User-Agent": "CinemaArchiveAwards/1.0 (+https://github.com/islamadel206/cinema-archive)",
            "Accept": "application/json"
          }
        });
        if (response.status === 429 || response.status >= 500) {
          if (attempt === 0) {
            const retry = Number(response.headers.get("retry-after"));
            await sleep(Math.min(15000, Math.max(1200, retry * 1000 || 1200)));
            continue;
          }
          return null;
        }
        if (!response.ok) return null;
        return await response.json();
      } catch {
        if (attempt === 1) return null;
        await sleep(350);
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  })();
  awardDbMemo.set(url, job);
  const result = await job;
  if (!result) awardDbMemo.delete(url);
  return result;
}
async function lookupAwardDB(record, apiKey) {
  const params = new URLSearchParams({
    q: record.title,
    scope: "work",
    per_page: "100"
  });
  const searchUrl = AWARDDB_BASE + "search?" + params.toString();
  const search = await requestAwardDBJson(searchUrl, apiKey);
  if (!search || !Array.isArray(search.data)) return null;

  const hits = search.data.filter(hit =>
    hit?.scope_type === "work" &&
    [hit.display_title, hit.title].some(title => typeof title === "string" && exactTitle(title, record)) &&
    typeof hit.api_path === "string" && hit.api_path.startsWith("/api/v1/works/")
  );
  let detailRequestFailed = false;
  for (const hit of hits.slice(0, 5)) {
    const detailUrl = new URL(hit.api_path, "https://awarddb.com").toString();
    if (!detailUrl.startsWith("https://awarddb.com/api/v1/works/")) continue;
    const detail = await requestAwardDBJson(detailUrl, apiKey);
    if (!detail) {
      detailRequestFailed = true;
      continue;
    }
    if (!awardWorkMatches(detail, hit, record)) continue;
    const publicId = String(hit.public_id || hit.api_path.split("/").filter(Boolean).at(-1) || "");
    const summary = makeAwardsSummary(detail, record, publicId);
    if (summary) return summary;
  }

  // A successful search without a verified title/year/IMDb match is not the same as zero awards.
  // A failed detail request remains retryable and must not be cached as "not found".
  if (detailRequestFailed) return null;
  return {
    status: "not_found",
    source: "AwardDB",
    checkedAt: now,
    imdbId: String(record.imdb_id || "")
  };
}
async function refreshAwards(record, previous, resolvedImdbId = "") {
  const apiKey = String(process.env.AWARDDB_API_KEY || "").trim();

  // Establish this work's identity before touching any cached award data.
  let imdbId = String(resolvedImdbId || savedImdbId(record, previous) || "").trim();
  if (!/^tt\d{5,12}$/.test(imdbId)) {
    const identity = await resolveCinemeta(record).catch(() => null);
    imdbId = String(identity?.id || "").trim();
  }
  if (!/^tt\d{5,12}$/.test(imdbId)) {
    return awardsBelongToRecord(record, previous, previous?.awards) ? previous.awards : null;
  }

  // Discard old data completely when its stored IMDb key is not this work's key.
  const previousAwards = String(previous?.awards?.imdbId || "").trim() === imdbId
    ? previous.awards : null;
  const age = now - Number(previousAwards?.checkedAt || 0);
  const fresh = !!previousAwards && age >= 0 && age < AWARDS_REFRESH_TTL;
  const priorSources = String(previousAwards?.source || "").split("+");
  const wikidataAge = now - Number(previousAwards?.wikidataCheckedAt || 0);
  const wikidataFresh = previousAwards?.wikidataSchemaVersion === WIKIDATA_AWARDS_VERSION &&
    !!previousAwards?.wikidataCheckedAt && wikidataAge >= 0 && wikidataAge < AWARDS_REFRESH_TTL;
  const currentSchema = previousAwards?.schemaVersion === AWARDS_DATA_VERSION;
  if (currentSchema && wikidataFresh && (!apiKey || priorSources.includes("AwardDB"))) return previousAwards;
  if (currentSchema && fresh && apiKey && priorSources.includes("AwardDB") &&
      previousAwards?.other?.status === "available") return previousAwards;

  const target = { ...record, imdb_id: imdbId };

  let publicOscars = null;
  if (record.kind === "movie") {
    const cachedOscarBase = fresh && priorSources.includes("OscarBase");
    const cachedWikidata = fresh && priorSources.includes("Wikidata");
    if (cachedOscarBase) {
      publicOscars = previousAwards.status === "available"
        ? { status: "available", source: "OscarBase", oscars: previousAwards.oscars, sourceUrl: previousAwards.sourceUrl }
        : { status: "not_found", source: "OscarBase" };
    } else if (!cachedWikidata && !AWARDS_ONLY_REFRESH) {
      try { publicOscars = await lookupOscarBase(target); } catch {}
    }
  }

  let awardDb = null;
  if (apiKey && record.kind === "movie" && !AWARDS_ONLY_REFRESH) {
    awardDb = fresh && priorSources.includes("AwardDB")
      ? previousAwards
      : await lookupAwardDB(target, apiKey).catch(() => null);
  }

  const wikidataRows = await lookupWikidataAwards(imdbId);
  const wikidata = wikidataRows ? makeWikidataAwardsSummary(wikidataRows, record, imdbId) : null;
  if (!wikidata && !publicOscars && !awardDb && previousAwards) return previousAwards;

  const categoryKey = item => String(item?.year || "undated") + "|" +
    String(item?.category || "").toLowerCase()
      .replace(/^(academy award for|academy award|oscar for)\s*/i, "")
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();
  const mergedOscarItems = new Map();
  for (const item of [
    ...(awardDb?.oscars?.items || []),
    ...(publicOscars?.oscars?.items || []),
    ...(wikidata?.oscars?.items || []),
    ...(previousAwards?.oscars?.items || [])
  ]) {
    if (!item?.category) continue;
    const key = categoryKey(item);
    const current = mergedOscarItems.get(key);
    if (!current) {
      mergedOscarItems.set(key, { ...item, recipients: [...(item.recipients || [])] });
      continue;
    }
    if (current.status !== "win" && item.status === "win") current.status = "win";
    const recipients = new Map((current.recipients || []).map(person => [
      person.id || (String(person.type || "") + "|" + String(person.name || "").toLowerCase()), person
    ]));
    for (const person of item.recipients || []) {
      const recipientKey = person.id || (String(person.type || "") + "|" + String(person.name || "").toLowerCase());
      const prior = recipients.get(recipientKey);
      if (!prior || (prior.status !== "win" && person.status === "win")) recipients.set(recipientKey, person);
    }
    if (recipients.size) current.recipients = [...recipients.values()];
  }
  const oscarItems = [...mergedOscarItems.values()].sort((a, b) => (b.year || 0) - (a.year || 0));
  const oscarSources = [awardDb?.oscars, publicOscars?.status === "available" ? publicOscars.oscars : null,
    wikidata?.oscars, previousAwards?.oscars].filter(Boolean);
  const oscars = oscarSources.length ? {
    wins: Math.max(0, ...oscarSources.map(item => Number(item.wins) || 0), oscarItems.filter(item => item.status === "win").length),
    nominations: Math.max(0, ...oscarSources.map(item => Number(item.nominations) || 0),
      oscarItems.filter(item => ["win", "nomination"].includes(item.status)).length),
    ...(oscarSources.some(item => item.specialAwards != null)
      ? { specialAwards: Math.max(0, ...oscarSources.map(item => Number(item.specialAwards) || 0)) } : {}),
    ...(oscarItems.length ? { items: oscarItems } : {})
  } : null;

  const otherSources = [awardDb?.other, wikidata?.other, previousAwards?.other]
    .filter(item => item?.status === "available");
  const otherItemsByKey = new Map();
  for (const item of otherSources.flatMap(source => source.items || [])) {
    const key = categoryKey(item) + "|" + String(item.organization || "").toLowerCase();
    const current = otherItemsByKey.get(key);
    if (!current) otherItemsByKey.set(key, { ...item, recipients: [...(item.recipients || [])] });
    else {
      if (current.status !== "win" && item.status === "win") current.status = "win";
      const recipients = new Map((current.recipients || []).map(person => [person.id || person.name, person]));
      for (const person of item.recipients || []) if (person.name) recipients.set(person.id || person.name, person);
      if (recipients.size) current.recipients = [...recipients.values()];
    }
  }
  const otherItems = [...otherItemsByKey.values()].sort((a, b) => (b.year || 0) - (a.year || 0)).slice(0, 20);
  const other = otherSources.length ? {
    status: "available",
    source: otherSources.some(item => item.source === "AwardDB") ? "AwardDB" : "Wikidata",
    checkedAt: now,
    wins: Math.max(0, ...otherSources.map(item => Number(item.wins) || 0)),
    nominations: Math.max(0, ...otherSources.map(item => Number(item.nominations) || 0)),
    items: otherItems
  } : (wikidata?.other?.status === "not_found"
    ? { status: "not_found", source: "Wikidata", checkedAt: now }
    : previousAwards?.other);

  const sources = [];
  if (publicOscars) sources.push("OscarBase");
  if (wikidata) sources.push("Wikidata");
  if (awardDb) sources.push("AwardDB");
  if (AWARDS_ONLY_REFRESH && previousAwards) {
    for (const sourceName of priorSources) {
      if (["OscarBase", "Wikidata", "AwardDB"].includes(sourceName) && !sources.includes(sourceName)) {
        sources.push(sourceName);
      }
    }
  }
  const source = [...new Set(sources)].join("+") || previousAwards?.source || "Wikidata";
  if (oscars || other?.status === "available") {
    return {
      status: "available", schemaVersion: AWARDS_DATA_VERSION, source,
      ...((awardDb?.sourceUrl || publicOscars?.sourceUrl || (AWARDS_ONLY_REFRESH ? previousAwards?.sourceUrl : ""))
        ? { sourceUrl: awardDb?.sourceUrl || publicOscars?.sourceUrl || previousAwards?.sourceUrl } : {}),
      ...((wikidata?.sourceUrl || (AWARDS_ONLY_REFRESH ? previousAwards?.wikidataUrl : ""))
        ? { wikidataUrl: wikidata?.sourceUrl || previousAwards?.wikidataUrl } : {}),
      imdbId, checkedAt: now,
      ...(wikidata?.wikidataCheckedAt ? { wikidataCheckedAt: wikidata.wikidataCheckedAt } : {}),
      ...(wikidata ? { wikidataSchemaVersion: WIKIDATA_AWARDS_VERSION } : {}),
      ...(oscars ? { oscars } : {}), ...(other ? { other } : {})
    };
  }
  if (wikidata?.status === "not_found" || publicOscars?.status === "not_found" || awardDb?.status === "not_found") {
    return {
      status: "not_found", schemaVersion: AWARDS_DATA_VERSION, source, imdbId, checkedAt: now,
      ...(wikidata?.wikidataCheckedAt ? { wikidataCheckedAt: wikidata.wikidataCheckedAt } : {}),
      ...(wikidata ? { wikidataSchemaVersion: WIKIDATA_AWARDS_VERSION } : {})
    };
  }
  return previousAwards || null;
}
function isDirectorCredit(value) {
  const role = String(value || "").trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ").toLowerCase();
  return /^(?:director|series director|episode director|co director|second unit director|additional director)$/.test(role);
}
function makeDetails(record, identity, tvmaze, wikidata, tmdb, resolvedImdbId = "", imdb = null) {
  const meta = identity?.meta || {};
  const show = tvmaze?.show || {};
  const tmdbDetail = tmdb?.detail || {};
  const tmdbCredits = tmdbDetail.credits || {};
  const imdbMeta = imdb?.meta || {};
  const tmdbCast = Array.isArray(tmdbCredits.cast) ? tmdbCredits.cast.map(item => item?.name).filter(Boolean) : [];
  const tmdbDirectors = Array.isArray(tmdbCredits.crew)
    ? tmdbCredits.crew.filter(item => isDirectorCredit(item?.job)).map(item => item?.name).filter(Boolean)
    : [];
  const tmdbCrewByJob = pattern => Array.isArray(tmdbCredits.crew)
    ? [...new Set(tmdbCredits.crew.filter(item => pattern.test(String(item?.job || "")))
      .map(item => String(item?.name || "").trim()).filter(Boolean))]
    : [];
  const tmdbCountries = record.kind === "movie"
    ? (Array.isArray(tmdbDetail.production_countries) ? tmdbDetail.production_countries.map(item => item?.name).filter(Boolean) : [])
    : (Array.isArray(tmdbDetail.origin_country) ? tmdbDetail.origin_country : []);
  const tmdbProduction = Array.isArray(tmdbDetail.production_companies)
    ? tmdbDetail.production_companies.map(item => item?.name).filter(Boolean) : [];
  const embedded = show._embedded || {};
  const seasons = Array.isArray(embedded.seasons) ? embedded.seasons : null;
  const cast = Array.isArray(embedded.cast) ? embedded.cast.map(item => item?.person?.name).filter(Boolean) : [];
  const crew = Array.isArray(embedded.crew) ? embedded.crew : [];
  const directors = crew.filter(item => isDirectorCredit(item?.type)).map(item => item?.person?.name).filter(Boolean);
  const statusMap = {
    Ended: "منتهٍ", Running: "مستمر", "In Development": "قيد التطوير",
    "To Be Determined": "لم يُحدد بعد", Canceled: "ملغي",
    "Returning Series": "مستمر", "In Production": "قيد الإنتاج",
    Planned: "مخطط له", "Pilot": "حلقة تجريبية"
  };
  const tmdbRelease = record.kind === "movie" ? tmdbDetail.release_date : tmdbDetail.first_air_date;
  const release = normalizeReleaseDate(firstValue(record.premiere_date, meta.released, meta.releaseInfo, show.premiered, tmdbRelease, wikidata?.releaseDate), record.year);
  const tmdbRuntime = record.kind === "movie"
    ? tmdbDetail.runtime
    : (Array.isArray(tmdbDetail.episode_run_time) ? tmdbDetail.episode_run_time[0] : null);
  const runtime = record.kind === "movie"
    ? formatRuntime(firstValue(meta.runtime, meta.duration, meta.runtimeMinutes, imdb?.runtime, tmdbRuntime, wikidata?.runtime))
    : formatRuntime(firstValue(show.averageRuntime, show.runtime, meta.averageRuntime, meta.runtime, meta.episodeRuntime, imdb?.runtime, tmdbRuntime));
  const tmdbSeasonCount = record.kind === "series" ? tmdbDetail.number_of_seasons : null;
  const seasonCount = record.kind === "movie" ? "لا ينطبق على الأفلام" :
    firstValue(seasons ? String(seasons.length) : "", meta.numberOfSeasons, meta.seasonsCount, meta.seasonCount, tmdbSeasonCount);
  const status = record.kind === "movie" ? "لا ينطبق على الأفلام" :
    firstValue(statusMap[show.status], statusMap[tmdbDetail.status], show.status, tmdbDetail.status, meta.status, meta.statusText);
  const director = mergePeople(
    directors, meta.director, meta.directors,
    imdb?.directors || imdbMeta.director || [],
    tmdbDirectors, wikidata?.directors || []
  );
  const actors = mergePeople(
    cast, meta.cast, meta.starring, meta.actors,
    imdb?.cast || imdbMeta.actor || [],
    tmdbCast, wikidata?.cast || []
  );
  const country = displayCountry(firstValue(toPeople(meta.country), show.network?.country?.name, show.webChannel?.country?.name,
    toPeople(tmdbCountries), toPeople(imdb?.countries || imdbMeta.countryOfOrigin || []), toPeople(wikidata?.countries || []),
    record.collectionKey === "popularity" ? record.popOrigin : null));
  const language = displayLanguage(firstValue(meta.language || meta.languages, show.language,
    toPeople(imdb?.languages || imdbMeta.inLanguage || []), toPeople(wikidata?.languages || []), tmdbDetail.original_language));
  const network = firstValue(toPeople(meta.network || meta.networks), show.network?.name, show.webChannel?.name,
    toPeople(tmdbDetail.networks || []), record.netflix ? "Netflix" : null);
  const productionCompany = firstValue(toPeople(tmdbProduction), toPeople(imdb?.productionCompanies || imdbMeta.productionCompany || []));
  const id = resolvedImdbId || identity?.id || tmdb?.imdbId || "";
  const unavailable = "غير متاح في المصدر حاليًا";
  const sources = [
    identity ? "Cinemeta / IMDb ID" : "",
    imdb ? "IMDb page / JSON-LD" : "",
    tvmaze ? "TVmaze" : "",
    tmdb ? (tmdb.imdbId ? "TMDB / IMDb ID" : "TMDB / verified title + year") : "",
    wikidata ? "Wikidata" : ""
  ].filter(Boolean);
  const fields = [
    { label: "تاريخ العرض الأول", value: release || unavailable },
    { label: "نوع العمل", value: record.kind === "movie" ? "فيلم" : (record.limitedSeries ? "مسلسل قصير / محدود" : "مسلسل") },
    { label: "المدة / متوسط مدة الحلقة", value: runtime || unavailable },
    { label: "عدد المواسم", value: record.kind === "movie" ? "لا ينطبق على الأفلام" : (seasonCount || unavailable) },
    { label: "حالة العرض", value: status || unavailable },
    { label: "المخرجون", value: director || unavailable },
    { label: "أبرز الممثلين", value: actors || unavailable },
    { label: "بلد الإنتاج / المنشأ", value: country || unavailable },
    { label: "اللغة الأصلية", value: language || unavailable },
    { label: "الشبكة / منصة العرض", value: network || unavailable },
    { label: "شركة الإنتاج", value: productionCompany || unavailable },
    { label: "وضع Netflix", value: record.netflix ? "مدرج ضمن مكتبة Netflix؛ نوع حقوق الإنتاج/التوزيع يختلف حسب العمل" : "ليس ضمن قسم Netflix في هذا الأرشيف" },
    { label: "معرّف IMDb", value: id || unavailable },
    { label: "مصدر التقييم والأصوات", value: record.rating_source || "IMDb — لقطة محفوظة في الأرشيف" },
    { label: "تاريخ تدقيق التقييم", value: record.data_checked_on || "غير محدد في السجل الأصلي" },
    { label: "تنبيه جودة البيانات", value: record.vote_status === "unusual_activity" ? "نشاط تصويت غير معتاد؛ يُفضّل قراءة التقييم بحذر" : "لا يوجد تنبيه مسجل" },
    { label: "مصادر التفاصيل", value: sources.join(" · ") || "لا يوجد مصدر تفاصيل خارجي مطابق حتى الآن" }
  ];
  const crewFields = [
    ["كتاب السيناريو", firstValue(toPeople(tmdbCrewByJob(/screenplay|writer|story/i)), toPeople(wikidata?.screenwriters || []))],
    ["مدير التصوير", firstValue(toPeople(tmdbCrewByJob(/director of photography|cinematograph/i)), toPeople(wikidata?.cinematographers || []))],
    ["المونتير", firstValue(toPeople(tmdbCrewByJob(/\beditor\b|film editing/i)), toPeople(wikidata?.editors || []))],
    ["مصممو الإنتاج", firstValue(toPeople(tmdbCrewByJob(/production design|art direction/i)), toPeople(wikidata?.productionDesigners || []))],
    ["مصممو الأزياء", firstValue(toPeople(tmdbCrewByJob(/costume design/i)), toPeople(wikidata?.costumeDesigners || []))],
    ["فريق المكياج وتصفيف الشعر", firstValue(toPeople(tmdbCrewByJob(/makeup|hair department/i)), toPeople(wikidata?.makeupArtists || []))],
    ["المؤلف الموسيقي", firstValue(toPeople(tmdbCrewByJob(/original music composer|composer/i)), toPeople(wikidata?.composers || []))],
    ["مصممو الصوت", firstValue(toPeople(tmdbCrewByJob(/sound design|supervising sound editor|re recording mixer/i)), toPeople(wikidata?.soundDesigners || []))],
    ["المنتجون", firstValue(toPeople(tmdbCrewByJob(/producer/i)), toPeople(wikidata?.producers || []))],
    ["مشرفو المؤثرات البصرية", toPeople(tmdbCrewByJob(/visual effects supervisor|vfx supervisor/i))]
  ].filter(([, value]) => value && value !== unavailable)
    .map(([label, value]) => ({ label, value }));
  fields.push(...crewFields);
  if (record.collectionKey === "popularity") {
    fields.push(
      { label: "نوع الحضور الجماهيري", value: categoryLabel(record) },
      { label: "سياق النقاش والترشيح", value: firstValue(record.popMetricContext, record.popMetricValue, unavailable) },
      { label: "ملاحظة الترشيح", value: record.popNote || unavailable },
      { label: "المجتمع المرجعي", value: record.popSourceName || unavailable }
    );
  }
  return fields;
}async function mapLimit(items, limit, fn) {
  let cursor = 0;
  const results = new Array(items.length);
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }));
  return results;
}
const CORE_DETAIL_LABELS = new Set([
  "المدة / متوسط مدة الحلقة", "المخرجون", "أبرز الممثلين",
  "بلد الإنتاج / المنشأ", "اللغة الأصلية", "عدد المواسم", "حالة العرض"
]);
function isUsefulDetailValue(value) {
  const text = String(value ?? "").trim();
  if (!text || /^(?:غير متاح|غير محدد|لم يُحدد|لا توجد بيانات|لا يوجد مصدر)/i.test(text)) return false;
  if (text === "لا ينطبق على الأفلام") return false;
  return true;
}
function usefulCoreDetailsCount(entry) {
  const fields = entry?.details?.fields;
  if (!Array.isArray(fields)) return 0;
  return fields.filter(field => CORE_DETAIL_LABELS.has(field?.label) && isUsefulDetailValue(field?.value)).length;
}
function detailValue(entry, label) {
  return String(entry?.details?.fields?.find(field => field?.label === label)?.value || "");
}
function hasMissingRequiredDetails(record, entry) {
  const labels = [
    "المدة / متوسط مدة الحلقة", "المخرجون", "أبرز الممثلين",
    "بلد الإنتاج / المنشأ", "اللغة الأصلية"
  ];
  if (record?.kind === "series") labels.push("عدد المواسم", "حالة العرض");
  return labels.some(label => !isUsefulDetailValue(detailValue(entry, label)));
}

function hasWeakCreditDetails(record, entry) {
  const castValue = detailValue(entry, "أبرز الممثلين");
  const directorValue = detailValue(entry, "المخرجون");
  const photographerValue = detailValue(entry, "مدير التصوير");
  const intentionalNoCast = /لا يوجد طاقم تمثيل|بلا حوار|لا ينطبق على الأفلام/i.test(castValue);
  const castIsThin = !intentionalNoCast && splitCreditNames(castValue).length < 4;
  const seasonCount = Number(detailValue(entry, "عدد المواسم").match(/\d+/)?.[0] || 0);
  const directorNames = splitCreditNames(directorValue);
  const photographerNames = new Set(splitCreditNames(photographerValue));
  const cinematographerListedAsDirector = directorNames.some(name => photographerNames.has(name));
  const longRunningSeriesHasOneDirector = record?.kind === "series" &&
    seasonCount >= 2 && directorNames.length < 2;
  return castIsThin || longRunningSeriesHasOneDirector || cinematographerListedAsDirector;
}
function hasMissingWikidataDetails(entry) {
  return [
    "المدة / متوسط مدة الحلقة", "المخرجون", "أبرز الممثلين",
    "بلد الإنتاج / المنشأ", "اللغة الأصلية"
  ].some(label => !isUsefulDetailValue(detailValue(entry, label)));
}

function shouldLookupWikidataDetails(record, entry, cached = entry?.details?.wikidata) {
  // Story completeness is not source completeness. Refresh stale work entities
  // and check official-website links even when an existing story is verified.
  if (!cached || cached.schemaVersion !== WIKIDATA_DETAILS_VERSION ||
      !/^Q\d+$/.test(String(cached.entityId || ""))) return true;
  if (hasMissingWikidataDetails(entry) || hasWeakCreditDetails(record, entry) ||
      isWikipediaStorySource(entry)) return true;
  return false;
}

function shouldLoadWikidataStorySitelinks(entry, record) {
  // First-time additions have no synopsis entry yet, but may already have a
  // Wikidata QID from IMDb matching. They need the same linked-source fallback
  // discovery as existing catalog records.
  return !entry || (
    entry.title === normalize(record.title) &&
    Number(entry.year) === Number(record.year) &&
    entry.kind === record.kind
  );
}

function mergeDetailsFields(freshFields, previousFields) {
  const previous = Array.isArray(previousFields) ? previousFields : [];
  const old = new Map(previous
    .filter(field => typeof field?.label === "string")
    .map(field => [field.label, String(field.value || "")]));
  const freshDirectorValue = freshFields.find(field => field?.label === "المخرجون")?.value || "";
  const photographerValue = freshFields.find(field => field?.label === "مدير التصوير")?.value ||
    old.get("مدير التصوير") || "";
  const freshDirectorNames = new Set(splitCreditNames(freshDirectorValue));
  const photographerNames = new Set(splitCreditNames(photographerValue));
  const seen = new Set();
  const merged = freshFields.map(field => {
    const current = String(field?.value || "");
    const previousValue = old.get(field.label) || "";
    seen.add(field.label);

    if (field.label === "مصادر التفاصيل") {
      const parts = [...String(previousValue || "").split("·"), ...String(current || "").split("·")]
        .map(value => value.trim())
        .filter(value => value && !/غير متاح|لا يوجد مصدر/i.test(value));
      return { ...field, value: [...new Set(parts)].join(" · ") || current || previousValue };
    }
    if (field.label === "المخرجون") {
      const combined = splitCreditNames(mergePeople(current, previousValue))
        .filter(name => !photographerNames.has(name) || freshDirectorNames.has(name))
        .join("، ");
      return { ...field, value: combined || current || "" };
    }
    if (field.label === "أبرز الممثلين") {
      const combined = mergePeople(current, previousValue);
      return { ...field, value: combined || current || previousValue };
    }
    return isUsefulDetailValue(previousValue)
      ? { ...field, value: previousValue }
      : field;
  });

  for (const field of previous) {
    if (typeof field?.label !== "string" || seen.has(field.label) ||
        !isUsefulDetailValue(field.value)) continue;
    if (field.label === "المخرجون") {
      const safeNames = splitCreditNames(field.value)
        .filter(name => !photographerNames.has(name) || freshDirectorNames.has(name));
      if (!safeNames.length) continue;
      merged.push({ label: field.label, value: safeNames.join("، ") });
      continue;
    }
    merged.push({ label: field.label, value: String(field.value) });
  }
  return merged;
}

function signature(record) {
  const titleAliases = [...new Set((Array.isArray(record.titleAliases) ? record.titleAliases : [])
    .map(normalize).filter(Boolean))].sort().join(",");
  return [DATA_PIPELINE_VERSION, record.title, titleAliases, record.year, record.kind, record.premiere_date, record.imdb_id,
    record.netflix ? "netflix" : "", record.collectionKey, record.popCategory, record.popMetricContext,
    record.popNote, record.popOrigin].map(value => String(value ?? "")).join("|");
}
function validReusable(entry, record) {
  return entry && entry.signature === signature(record) &&
    entry.details?.fields?.length && Array.isArray(entry.details.fields) &&
    entry.details.fields.every(field => typeof field?.label === "string" && typeof field?.value === "string");
}

function isWikipediaStorySource(entry) {
  const source = String(entry?.plot?.source || "").toLowerCase();
  let host = "";
  try { host = new URL(String(entry?.plot?.sourceUrl || "")).hostname.toLowerCase(); } catch {}
  return /wikipedia/.test(source) || /(?:^|\.)wikipedia\.org$/.test(host);
}

function storySourceRank(plot) {
  const source = String(plot?.source || "").toLowerCase();
  const provider = String(plot?.translationProvider || "").toLowerCase();
  let host = "";
  try { host = new URL(String(plot?.sourceUrl || "")).hostname.toLowerCase(); } catch {}
  // Rights-holder/platform/producer copy outranks institutional archive
  // descriptions; editorial sources remain the verified secondary tier.
  if (plot?.qualityReviewRequired === true ||
      (Array.isArray(plot?.qualityReviewIssues) && plot.qualityReviewIssues.length > 0)) return 3;
  if ((plot?.sourceTier === "official-original" && !isEditorialStoryHost(host)) ||
      (isOfficialStoryHost(host) && !isEditorialStoryHost(host))) return 7;
  if (/source-verified editorial|official-source editorial/.test(provider) ||
      isEditorialStoryHost(host)) return 6;
  if (/wikipedia/.test(source) || /(?:^|\.)wikipedia\.org$/.test(host)) return 1;
  if (/imdb|tmdb|tvmaze|themoviedb/.test(source + " " + host)) return 4;
  if (/cinemeta|strem/.test(source + " " + host)) return 2;
  return 3;
}

function checkpointEntryIsCurrent(checkpoint, record) {
  const key = recordUid(record);
  const entry = checkpoint?.records?.[key];
  return !!entry &&
    checkpoint.completed?.[key] === signature(record) &&
    entry.signature === signature(record) &&
    entry.title === normalize(record.title) &&
    Number(entry.year) === Number(record.year) &&
    entry.kind === record.kind;
}
function isIdentityBoundStory(entry, record) {
  const plot = entry?.plot;
  if (!(plot?.verified === true &&
      plot?.spoilerFree === true &&
      typeof plot.text === "string" &&
      plot.text.trim().length >= (plot.qualityReviewRequired === true ? 1 : 90) &&
      plot.workTitle === normalize(record.title) &&
      Number(plot.workYear) === Number(record.year) &&
      plot.workKind === record.kind &&
      String(plot.sourceUrl || "").startsWith("https://"))) return false;
  const expectedImdbId = savedImdbId(record, entry);
  const storyImdbId = String(plot.workId || "").trim();
  return !/^tt\d{5,12}$/.test(expectedImdbId) ||
    !/^tt\d{5,12}$/.test(storyImdbId) ||
    storyImdbId === expectedImdbId;
}

function isMachineTranslatedOfficialStory(plot) {
  return plot?.sourceTier === "official-original" &&
    !["Official-source original Arabic", "Official-source editorial", "Source-verified editorial"]
      .includes(String(plot?.translationProvider || ""));
}

function storyQualityReviewIssues(plot, record = null) {
  const text = String(plot?.text || "").replace(/\s+/g, " ").trim();
  const issues = [];
  if (/([\u0600-\u06ff]{4,})\s+\1(?=[\s،,؛:.؟]|$)/u.test(text)) {
    issues.push("repeated-word-translation-artifact");
  }
  if (text.length < (isMachineTranslatedOfficialStory(plot) ? 110 : 120)) {
    issues.push("short-premise");
  }
  if (text.length > 950) issues.push("long-premise");
  if (/\[\s*(?:تعديل|عدل|تحرير)(?=\s*(?:\||\]))|\[\s*edit(?=\s*(?:\||\]))/iu.test(text)) issues.push("wiki-edit-markup");
  if (/(?:خطأ استشهاد|توجد علامات\s*<ref\b|<ref\b|<\/ref>|Cite error|citation error|\{\{\s*(?:efn|reflist|notelist)\b|المراجع لن تظهر بدون قالب|retrieved\s+(?:from\s+)?(?:the\s+)?original|archived\s+from\s+(?:the\s+)?original|retrieved\s+\d{4}|archived\s+\d{4}|تم الاطلاع عليه في|تاريخ الاطلاع)/iu.test(text)) {
    issues.push("source-reference-artifact");
  }
  if (/(?:\bcookie (?:settings?|preferences?|notice|policy)\b|\bwe use cookies\b|\byour cookie preferences\b|\bprivacy notice\b|\bprivacy choices\b|\bpersonal information\b|\bdo not sell or share\b|\btargeted advertising\b|\bterms (?:and|&) conditions\b|ملفات\s+تعريف\s+الارتباط|الكوكيز|تفضيلات\s+إلغاء\s+الاشتراك|إلغاء\s+الاشتراك\s+في\s+بعض|سياسة\s+الخصوصية|إعدادات\s+الخصوصية|المعلومات\s+الشخصية|معرفات\s+الأجهزة|الإعلانات\s+المستهدفة|السماح\s+بالبيع|يجب\s+أن\s+يكون\s+عمرك|الولايات\s+المتحدة\s+فقط|معلومات\s+الاتصال\s+المباشرة|إرسال\s+النموذج\s+أدناه|عرض\s+ترويجي\s+صالح|السعر\s+المخفض|التزام\s+سنوي)/iu.test(text)) {
    issues.push("official-page-cookie-consent-or-legal-artifact");
  }
  if (/(?:watch trailers?|watch the trailer|learn more|discover more|see trailers?|شاهد\s+(?:المقطورات|المقطع الدعائي|العروض الترويجية)|تعرف على المزيد|تعرّف على المزيد|اعرف المزيد|اكتشف المزيد)/iu.test(text)) {
    issues.push("official-page-promotional-call-to-action");
  }
  if (/(?:تحتوي هذه الحلقة|هذه الحلقة|في هذه الحلقة|ملخص الحلقة|الحلقة رقم\s*[0-9٠-٩]+|this episode(?: features| synopsis)?|episode synopsis)/iu.test(text)) {
    issues.push("episode-specific-description");
  }
  if (/(?:\bTV-(?:Y7|G|PG|14|MA)\b|\bPG-13\b|more ways to watch|more viewing options|المزيد من طرق المشاهدة|طرق مشاهدة إضافية)/iu.test(text)) {
    issues.push("official-page-rating-or-streaming-metadata");
  }
  if (/(?:\bfortnite\b|\bgalactus\b|\bnexus\s+war\b)/iu.test(text) &&
      !/(?:\bfortnite\b|\bgalactus\b|\bnexus\s+war\b)/iu.test(String(record?.title || ""))) {
    issues.push("unrelated-franchise-promotional-content");
  }
  if (/^\s*(?:ملخص\s+(?:المؤامرة|القصة|الحبكة|الأحداث)|مؤامرة|المؤامرة|الفرضية|ملخص|الحبكة|القصة|الملخص|plot(?: summary| synopsis)?|synopsis|premise|story|summary|overview)\s*(?:[:：]|\[|$)/iu.test(text)) {
    issues.push("section-heading-or-encyclopedia-lead");
  }
  if (isArabicEncyclopediaLeadSentence(text) ||
      /^(?:(?:يُعد|يعتبر|يُعتبر|هو|هي|إنه|إنها|أنت)\s+)?(?:فيلم|فلم|مسلسل|عمل\s+(?:سينمائي|تلفزيوني)|سلسلة\s+تلفزيونية)(?=[\s،,؛:.؟]|$)/iu.test(text) ||
      /^[^.!؟]{0,140}(?:هو\s+فيلم|هي\s+فيلم|هو\s+مسلسل|هي\s+مسلسل)(?=[\s،,؛:.؟]|$)/iu.test(text)) {
    issues.push("encyclopedia-introduction");
  }
  if (AR_STORY_METADATA_CUES.test(text)) {
    issues.push("box-office-awards-or-critics-metadata");
  }
  if (AR_RELEASE_METADATA_CUES.test(text)) {
    issues.push("release-and-publication-metadata");
  }
  if (/(?:مكة\s+المترامية\s+الأطراف|المكة\s+المترامية\s+الأطراف)/u.test(text)) {
    issues.push("translation-place-name-error");
  }
  if (/(?:…|\.{3})\s*$/u.test(text)) issues.push("truncated-ending");
  if (normalize(record?.title) === "the haunting of bly manor" &&
      /(?:سبايك\s+لي|فيتنام|أطباء\s+بيطريين|رفات\s+قائد\s+فرقتهم|الكنز\s+المدفون)/u.test(text)) {
    issues.push("work-title-content-mismatch");
  }
  if (record?.kind === "series" && /^(?:يتبع|تتبع|تدور\s+أحداث|تدور\s+القصة|يستعرض|يعرض|يتناول)?\s*(?:هذا\s+)?الفيلم(?=[\s،,؛:.؟]|$)/u.test(text)) {
    issues.push("wrong-work-type-label");
  }
  if (record?.kind === "movie" && /^(?:يتبع|تتبع|تدور\s+أحداث|تدور\s+القصة|يستعرض|يعرض|يتناول)?\s*(?:هذا\s+)?المسلسل(?=[\s،,؛:.؟]|$)/u.test(text)) {
    issues.push("wrong-work-type-label");
  }
  if (text && !/[\u0600-\u06ff]/.test(text)) issues.push("not-arabic");
  if (/(?:في النهاية|في نهاية المطاف|في الحلقة الأخيرة|في الموسم الأخير|يكشف في النهاية|تكشف في النهاية|يتضح في النهاية|يتبين لاحقًا|يتبين لاحقا|يُكشف أن|يتم الكشف عن|يموت|يُقتل|تُقتل|ينتهي الأمر|تنتهي القصة|القاتل هو|الخائن هو)/u.test(text)) {
    issues.push("possible-ending-spoiler");
  }
  return [...new Set(issues)];
}

function isVerifiedStory(entry, record) {
  const plot = entry?.plot;
  return isIdentityBoundStory(entry, record) &&
    plot?.qualityReviewRequired !== true &&
    storyQualityReviewIssues(plot, record).length === 0;
}

function isQualityReviewStory(entry, record) {
  return isIdentityBoundStory(entry, record) && entry?.plot?.qualityReviewRequired === true;
}

function crossWorkDuplicateStoryUids(records, entriesByKey) {
  const groups = new Map();
  for (const record of records) {
    const uid = recordUid(record);
    const entry = entriesByKey[uid];
    const plot = entry?.plot;
    const text = String(plot?.text || "").replace(/\s+/g, " ").trim();
    if (plot?.verified !== true || text.length < 120) continue;
    const textKey = normalize(text);
    if (!textKey) continue;
    const imdbId = savedImdbId(record, entry);
    const identity = "work:" + [
      normalize(record.title), Number(record.year), record.kind
    ].join("|");
    const group = groups.get(textKey) || [];
    group.push({ uid, identity });
    groups.set(textKey, group);
  }
  const duplicates = new Set();
  for (const group of groups.values()) {
    if (new Set(group.map(item => item.identity)).size < 2) continue;
    for (const item of group) duplicates.add(item.uid);
  }
  return duplicates;
}

function crossWorkSharedOfficialSourceUrlUids(records, entriesByKey) {
  const groups = new Map();
  for (const record of records) {
    const uid = recordUid(record);
    const plot = entriesByKey[uid]?.plot;
    if (plot?.verified !== true || plot?.sourceTier !== "official-original") continue;
    let key = "";
    try {
      const url = new URL(String(plot.sourceUrl || ""));
      if (url.protocol !== "https:" || url.username || url.password || url.port) continue;
      url.hash = "";
      url.search = "";
      url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
      url.pathname = url.pathname.replace(/\/+$/, "");
      key = url.href;
    } catch {}
    if (!key) continue;
    const identity = [normalize(record.title), Number(record.year), record.kind].join("|");
    const group = groups.get(key) || [];
    group.push({ uid, identity });
    groups.set(key, group);
  }
  const duplicates = new Set();
  for (const group of groups.values()) {
    if (new Set(group.map(item => item.identity)).size < 2) continue;
    for (const item of group) duplicates.add(item.uid);
  }
  return duplicates;
}

function markSavedStoryQualityDefects(records, entriesByKey) {
  const crossWorkDuplicates = crossWorkDuplicateStoryUids(records, entriesByKey);
  const crossWorkSharedUrls = crossWorkSharedOfficialSourceUrlUids(records, entriesByKey);
  let marked = 0;
  for (const record of records) {
    const uid = recordUid(record);
    const entry = entriesByKey[uid];
    if (!entry?.plot?.text) continue;
    const issues = storyQualityReviewIssues(entry.plot, record);
    if (crossWorkDuplicates.has(uid)) issues.push("cross-work-identical-synopsis");
    if (crossWorkSharedUrls.has(uid)) issues.push("cross-work-shared-official-source-url");
    const uniqueIssues = [...new Set(issues)];
    if (!uniqueIssues.length) continue;
    entry.plot = {
      ...entry.plot,
      qualityReviewRequired: true,
      qualityReviewIssues: uniqueIssues,
      qualityReviewCheckedAt: now
    };
    entry.storyAudit = {
      ...(entry.storyAudit || {}),
      schemaVersion: 3,
      status: "review",
      reason: crossWorkDuplicates.has(uid)
        ? "cross-work-identical-synopsis"
        : (crossWorkSharedUrls.has(uid)
          ? "cross-work-shared-official-source-url"
          : "saved-story-failed-expanded-quality-gate"),
      attemptedAt: now
    };
    marked++;
  }
  return {
    marked,
    crossWorkDuplicates: crossWorkDuplicates.size,
    crossWorkSharedSourceUrls: crossWorkSharedUrls.size
  };
}

function repairLegacyStory(plot, record = null) {
  // Rebuild a concise premise from the stored Arabic story, removing encyclopedic
  // credits, renewal/reception notes, franchise trivia, English-title duplication,
  // and machine-translation word echoes before the same strict narrative checks.
  let sourceText = cleanWikipediaSourceText(String(plot?.text || ""), "ar");
  sourceText = sourceText.replace(/\((?:بالإنجليزية|الإنجليزية|باللغة\s+الإنجليزية)\s*:[^)]*\)/giu, " ");
  const englishTitle = String(record?.title || "").trim();
  if (englishTitle.length >= 5 && /[a-z]/i.test(englishTitle) &&
      englishTitle.split(/\s+/).filter(Boolean).every(part => part.length >= 2)) {
    const escapedTitle = englishTitle.replace(/[.*+?^$|(){}[\]\\]/g, "\\$&");
    sourceText = sourceText.replace(
      new RegExp("(?<![\\p{L}])" + escapedTitle + "(?![\\p{L}])", "giu"),
      record?.kind === "series" ? "المسلسل" : "الفيلم"
    );
  }
  sourceText = sourceText.replace(/([\u0600-\u06ff]{4,})\s+\1(?=[\s،,؛:.؟]|$)/gu, "$1");
  let cleanedText = sanitizeArabicPlotText(sourceText, 950, record);
  const wordEnd = "(?=[\\s،,؛:.؟]|$)";
  if (record?.kind === "series") {
    cleanedText = cleanedText
      .replace(new RegExp("^يتبع\\s+الفيلم" + wordEnd, "u"), "يتناول المسلسل")
      .replace(new RegExp("^تتبع\\s+الفيلم" + wordEnd, "u"), "يتناول المسلسل")
      .replace(new RegExp("^(تدور\\s+أحداث|تدور\\s+القصة|يستعرض|يعرض|يتناول)\\s+الفيلم" + wordEnd, "u"), "$1 المسلسل")
      .replace(new RegExp("^هذا\\s+الفيلم" + wordEnd, "u"), "هذا المسلسل")
      .replace(new RegExp("^الفيلم" + wordEnd, "u"), "المسلسل");
  }
  if (record?.kind === "movie") {
    cleanedText = cleanedText
      .replace(new RegExp("^(تدور\\s+أحداث|تدور\\s+القصة|يستعرض|يعرض|يتناول)\\s+المسلسل" + wordEnd, "u"), "$1 الفيلم")
      .replace(new RegExp("^المسلسل" + wordEnd, "u"), "الفيلم");
  }
  const repaired = { ...plot, text: cleanedText, qualityReviewCheckedAt: now };
  const issues = storyQualityReviewIssues(repaired, record);
  if (cleanedText.length >= 120 && issues.length === 0 && isNarrativeArabicPlot(cleanedText)) {
    return {
      ...repaired,
      quality: "legacy-premise-cleaned",
      qualityReviewRequired: false,
      qualityReviewIssues: []
    };
  }
  const minimalReviewText = stripArabicEncyclopediaLead(removeNonPlotSentences(
    cleanWikipediaSourceText(String(plot?.text || ""), "ar"),
    "ar"
  ), record?.kind || "");
  return {
    ...repaired,
    text: minimalReviewText.trim() || String(plot?.text || "").trim(),
    qualityReviewRequired: true,
    qualityReviewIssues: issues.length ? issues : ["narrative-validation-failed"],
    qualityReviewCheckedAt: now
  };
}

function shareVerifiedStoriesAcrossDuplicateCatalogRecords(records, entriesByKey) {
  const groups = new Map();
  for (const record of records) {
    const key = recordUid(record);
    const entry = entriesByKey[key];
    if (!entry) continue;
    const imdbId = savedImdbId(record, entry);
    if (!/^tt\d{5,12}$/.test(imdbId)) continue;
    const identityKey = [imdbId, normalize(record.title), Number(record.year), record.kind].join("|");
    if (!groups.has(identityKey)) groups.set(identityKey, []);
    groups.get(identityKey).push({ record, key, entry, imdbId });
  }

  const updated = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sources = group.filter(({ record, entry, imdbId }) =>
      isVerifiedStory(entry, record) &&
      (!entry.plot?.workId || String(entry.plot.workId).trim() === imdbId)
    ).sort((a, b) => Number(b.entry.plot?.t || 0) - Number(a.entry.plot?.t || 0));
    if (!sources.length) continue;

    const source = sources[0];
    for (const target of group) {
      if (target.key === source.key) continue;
      const current = entriesByKey[target.key];
      // Never replace an existing verified plot, even if its other metadata needs review.
      if (!current || current.plot?.verified === true || isVerifiedStory(current, target.record)) continue;

      entriesByKey[target.key] = {
        ...current,
        signature: signature(target.record),
        title: normalize(target.record.title),
        year: Number(target.record.year),
        kind: target.record.kind,
        lastAttemptAt: now,
        plot: { ...source.entry.plot },
        storyAudit: {
          ...(source.entry.storyAudit || {}),
          schemaVersion: 1,
          status: "verified",
          reason: "verified-story-shared-from-exact-imdb-identity",
          attemptedAt: now,
          sharedFromUid: source.key,
          sharedImdbId: source.imdbId
        }
      };
      updated.push(target.record);
    }
  }
  return updated;
}

function checkpointEntryNeedsRefresh(
  checkpoint, record, refreshMissing, refreshStoryQuality = false, refreshOfficialStories = false
) {
  if (!checkpointEntryIsCurrent(checkpoint, record)) return true;
  // A full story-quality pass revisits every plot; the narrower official-source
  // pass revisits only stories below the official/source-verified tier.
  if (refreshStoryQuality) return true;
  const entry = checkpoint.records[recordUid(record)];
  if (refreshOfficialStories && (storySourceRank(entry?.plot) < 7 || !isVerifiedStory(entry, record))) return true;
  if (!refreshMissing) return false;
  // A checkpoint confirms that a record was processed, not that its story exists.
  // New curated official plots must also replace previously verified but weaker translations or aggregator synopses.
  const preferredOfficialStory = getCuratedOfficialStory(record, savedImdbId(record, entry));
  const hasPreferredOfficialStory = !!preferredOfficialStory &&
    entry?.plot?.quality === "curated-editorial-verified" &&
    entry?.plot?.sourceUrl === preferredOfficialStory.sourceUrl &&
    normalize(entry?.plot?.text) === normalize(preferredOfficialStory.text);
  return hasMissingRequiredDetails(record, entry) ||
    !isVerifiedStory(entry, record) ||
    (!!preferredOfficialStory && !hasPreferredOfficialStory);
}

function buildStoryAuditSummary(records, baselineRecords, currentRecords, baselineGeneratedAt = null) {
  const summary = {
    schemaVersion: 2,
    generatedAt: new Date(now).toISOString(),
    baselineGeneratedAt,
    status: "partial",
    total: records.length,
    verified: 0,
    review: 0,
    missing: 0,
    coveragePercent: 0,
    delta: { newStories: 0, updatedStories: 0, preservedStories: 0, regressions: 0, attempted: 0, reviewRequired: 0 },
    translationProviders: { "Google Translate": 0, "MyMemory": 0, "Wikipedia (Arabic)": 0, "Other / legacy": 0 },
    byCollection: {},
    byYear: {},
    reviewByReason: {},
    missingByReason: {},
    reviewRecords: [],
    missingRecords: []
  };
  const bump = (map, key, status) => {
    const bucket = map[key] || (map[key] = {
      total: 0, verified: 0, review: 0, missing: 0,
      newStories: 0, updatedStories: 0, regressions: 0
    });
    bucket.total++;
    bucket[status]++;
    return bucket;
  };
  for (const record of records) {
    const key = recordUid(record);
    const current = currentRecords[key];
    const before = baselineRecords[key];
    const verified = isVerifiedStory(current, record);
    const review = !verified && isQualityReviewStory(current, record);
    const previouslyVerified = isVerifiedStory(before, record);
    const collection = record.collectionKey || (record.netflix ? "netflix" : "archive");
    const year = String(record.year);
    const state = verified ? "verified" : (review ? "review" : "missing");
    const collectionBucket = bump(summary.byCollection, collection, state);
    const yearBucket = bump(summary.byYear, year, state);
    if (verified) {
      summary.verified++;
      const provider = String(current?.plot?.translationProvider ||
        (current?.plot?.source === "Wikipedia (Arabic)" ? "Wikipedia (Arabic)" : "Other / legacy"));
      summary.translationProviders[provider] = (summary.translationProviders[provider] || 0) + 1;
      if (!previouslyVerified) {
        summary.delta.newStories++;
        collectionBucket.newStories++;
        yearBucket.newStories++;
      } else if (String(before.plot.text || "") !== String(current.plot.text || "")) {
        summary.delta.updatedStories++;
        collectionBucket.updatedStories++;
        yearBucket.updatedStories++;
      } else {
        summary.delta.preservedStories++;
      }
    } else if (review) {
      summary.review++;
      const reasons = Array.isArray(current?.plot?.qualityReviewIssues)
        ? current.plot.qualityReviewIssues
        : ["quality-review-required"];
      for (const reason of reasons) {
        summary.reviewByReason[reason] = (summary.reviewByReason[reason] || 0) + 1;
      }
      if (Number(current?.storyAudit?.attemptedAt || 0) >= now - 60_000) summary.delta.reviewRequired++;
      summary.reviewRecords.push({
        uid: key, title: record.title, year: Number(record.year),
        kind: record.kind, collection, issues: reasons,
        source: current?.plot?.source || null,
        sourceUrl: current?.plot?.sourceUrl || null
      });
    } else {
      summary.missing++;
      const reason = String(current?.storyAudit?.reason || "legacy-unclassified");
      summary.missingByReason[reason] = (summary.missingByReason[reason] || 0) + 1;
      if (previouslyVerified) {
        summary.delta.regressions++;
        collectionBucket.regressions++;
        yearBucket.regressions++;
      }
      if (Number(current?.storyAudit?.attemptedAt || 0) >= now - 60_000) summary.delta.attempted++;
      summary.missingRecords.push({
        uid: key, title: record.title, year: Number(record.year),
        kind: record.kind, collection, reason,
        sourceChecks: Array.isArray(current?.storyAudit?.sourceChecks) ? current.storyAudit.sourceChecks : []
      });
    }
  }
  summary.coveragePercent = Number((summary.verified / Math.max(1, summary.total) * 100).toFixed(2));
  summary.status = summary.missing > 0 ? "partial" : (summary.review > 0 ? "review-required" : "complete");
  summary.reviewRecords.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
  summary.missingRecords.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
  return summary;
}

function checkpointIsCompatible(checkpoint, buildInputDigest) {
  return checkpoint?.schemaVersion === CHECKPOINT_SCHEMA_VERSION &&
    checkpoint?.pipelineVersion === CHECKPOINT_PIPELINE_VERSION &&
    checkpoint?.buildInputDigest === buildInputDigest &&
    checkpoint.completed && typeof checkpoint.completed === "object" &&
    checkpoint.records && typeof checkpoint.records === "object";
}
function catalogCoverage(records, entriesByKey) {
  const present = { director: 0, cast: 0, runtime: 0, country: 0, language: 0, story: 0 };
  const reviewRequired = { story: 0 };
  let processed = 0;
  for (const record of records) {
    const entry = entriesByKey[recordUid(record)];
    if (!entry) continue;
    processed++;
    if (isUsefulDetailValue(detailValue(entry, "المخرجون"))) present.director++;
    if (isUsefulDetailValue(detailValue(entry, "أبرز الممثلين"))) present.cast++;
    if (isUsefulDetailValue(detailValue(entry, "المدة / متوسط مدة الحلقة"))) present.runtime++;
    if (isUsefulDetailValue(detailValue(entry, "بلد الإنتاج / المنشأ"))) present.country++;
    if (isUsefulDetailValue(detailValue(entry, "اللغة الأصلية"))) present.language++;
    if (isVerifiedStory(entry, record)) present.story++;
    else if (isQualityReviewStory(entry, record)) reviewRequired.story++;
  }
  const missing = Object.fromEntries(Object.entries(present).map(([key, value]) =>
    [key, records.length - value - (reviewRequired[key] || 0)]
  ));
  return { processed, total: records.length, present, reviewRequired, missing };
}

async function persistCatalogCheckpoint(checkpoint) {
  // Batch checkpoints stay local to this Actions run. Git receives one final
  // commit only after every record and integrity check has completed.
  await mkdir(path.dirname(CHECKPOINT_PATH), { recursive: true });
  const temporaryPath = CHECKPOINT_PATH + ".tmp";
  await writeFile(temporaryPath, JSON.stringify(checkpoint));
  await rename(temporaryPath, CHECKPOINT_PATH);
}

function storyOnlyEntryPatch(previous, record, plot, storyAudit) {
  if (!previous || typeof previous !== "object") {
    throw new Error("Story-only mode requires an existing catalog record: " + recordUid(record));
  }
  const previousPlot = previous.plot || null;
  const previousRank = storySourceRank(previousPlot);
  const nextRank = storySourceRank(plot);
  const previousHasQualityRejection = previousPlot?.qualityReviewRequired === true ||
    (Array.isArray(previousPlot?.qualityReviewIssues) && previousPlot.qualityReviewIssues.length > 0);
  const preserveHigherRankPlot = previousPlot?.verified === true &&
    previousRank >= 5 && nextRank < previousRank && !previousHasQualityRejection;
  const selectedPlot = preserveHigherRankPlot
    ? previousPlot
    : (plot || previousPlot || null);
  const selectedStoryAudit = preserveHigherRankPlot
    ? {
        ...(storyAudit && typeof storyAudit === "object" ? storyAudit : {}),
        status: "verified",
        reason: "higher-ranked-original-story-preserved-after-refresh",
        preservedHigherRankPlot: true
      }
    : storyAudit;
  const next = {
    ...previous,
    signature: signature(record),
    title: normalize(record.title),
    year: Number(record.year),
    kind: record.kind,
    lastAttemptAt: now,
    plot: selectedPlot,
    storyAudit: selectedStoryAudit
  };
  if (Object.prototype.hasOwnProperty.call(previous, "details")) next.details = previous.details;
  else delete next.details;
  if (Object.prototype.hasOwnProperty.call(previous, "awards")) next.awards = previous.awards;
  else delete next.awards;
  return next;
}

async function buildRecord(record, previous) {
  const mark = signature(record);
  const age = now - Number(previous?.lastAttemptAt || 0);
  const sameWork = previous?.title === normalize(record.title) &&
    Number(previous?.year) === Number(record.year) && previous?.kind === record.kind;
  const missingCoreDetails = hasMissingRequiredDetails(record, previous);
  const weakCreditDetails = hasWeakCreditDetails(record, previous);
  const creditReviewAge = now - Number(previous?.details?.quality?.creditsReviewedAt || 0);
  const directorDopOverlap = splitCreditNames(detailValue(previous, "المخرجون"))
    .some(name => splitCreditNames(detailValue(previous, "مدير التصوير")).includes(name));
  const creditReviewDue = directorDopOverlap ||
    (weakCreditDetails && (creditReviewAge < 0 || creditReviewAge >= 30 * 864e5));
  const previousIdentityBoundStory = sameWork && isIdentityBoundStory(previous, record);
  const missingPlot = !isVerifiedStory(previous, record);
  const preferredOfficialStory = getCuratedOfficialStory(record, savedImdbId(record, previous));
  const previousHasCurrentOfficialStory = !!preferredOfficialStory &&
    previous?.plot?.quality === "curated-editorial-verified" &&
    previous?.plot?.sourceUrl === preferredOfficialStory.sourceUrl &&
    normalize(previous?.plot?.text) === normalize(preferredOfficialStory.text);
  const forceStoryQualityRefresh = process.argv.includes("--refresh-story-quality");
  const forceOfficialStoryRefresh = process.argv.includes("--refresh-official-stories") &&
    storySourceRank(previous?.plot) < 7;
  const forceMissingRefresh = forceStoryQualityRefresh || forceOfficialStoryRefresh ||
    (process.argv.includes("--refresh-missing-details") &&
      (missingCoreDetails || missingPlot || creditReviewDue));
  const hasSavedImdbId = !!savedImdbId(record, previous);
  const metadataNeedsRefresh = missingCoreDetails && hasSavedImdbId &&
    previous?.details?.wikidata?.schemaVersion !== WIKIDATA_DETAILS_VERSION;
  if (!STORY_ONLY_MODE && !forceMissingRefresh && !missingCoreDetails && !metadataNeedsRefresh && validReusable(previous, record) &&
      isVerifiedStory(previous, record) &&
      usefulCoreDetailsCount(previous) >= 4 && age >= 0 && age < SUCCESS_TTL) {
    const awards = await refreshAwards(record, previous).catch(() => null);
    return { ...previous, ...awardEntryPatch(record, previous, awards), details: { ...previous.details, savedAt: now }, lastAttemptAt: previous.lastAttemptAt || now };
  }
  if (!STORY_ONLY_MODE && !metadataNeedsRefresh && !forceMissingRefresh && validReusable(previous, record) &&
      age >= 0 && age < RETRY_TTL) {
    const awards = await refreshAwards(record, previous).catch(() => null);
    return { ...previous, ...awardEntryPatch(record, previous, awards), details: { ...previous.details, savedAt: now } };
  }

  const trustedImdbId = savedImdbId(record, previous);
  const identity = REUSE_SAVED_OFFICIAL_SOURCES_ONLY || DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
    ? (trustedImdbId ? { id: trustedImdbId } : null)
    : verifiedCinemetaIdentity(
        await resolveCinemeta(record, previous).catch(() => null),
        trustedImdbId
      );
  const tvmaze = REUSE_SAVED_OFFICIAL_SOURCES_ONLY || DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
    ? null
    : await getTvmazeShow(record, trustedImdbId, !STORY_ONLY_MODE).catch(() => null);
  const resolvedImdbId = String(trustedImdbId || identity?.id || "");
  const validResolvedImdbId = /^tt\d{5,12}$/.test(resolvedImdbId);
  // In story-only mode IMDb is read only to discover its official-sites links
  // and original synopsis description. storyOnlyEntryPatch preserves every
  // previously saved detail and award field unchanged.
  const needsImdbPageDetails = !REUSE_SAVED_OFFICIAL_SOURCES_ONLY &&
    !DISCOVER_RIGHTSHOLDER_SOURCES_ONLY && validResolvedImdbId && (
    (STORY_ONLY_MODE && forceOfficialStoryRefresh) ||
    (!STORY_ONLY_MODE && (forceStoryQualityRefresh ||
      hasMissingRequiredDetails(record, previous) ||
      hasWeakCreditDetails(record, previous) || missingPlot))
  );
  const [preloadedWikidata, tmdb, imdb] = await Promise.all([
    Promise.resolve(resolvedImdbId ? wikidataDetailsByImdb.get(resolvedImdbId) || null : null),
    REUSE_SAVED_OFFICIAL_SOURCES_ONLY
      ? Promise.resolve(null)
      : getTmdbWork(record, resolvedImdbId, !STORY_ONLY_MODE).catch(() => null),
    needsImdbPageDetails && !DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
      ? getImdbTitleDetails(record, resolvedImdbId).catch(() => null)
      : Promise.resolve(null)
  ]);
  const finalImdbId = String(resolvedImdbId || tmdb?.imdbId || "");
  const wikidataBase = preloadedWikidata ||
    (finalImdbId ? wikidataDetailsByImdb.get(finalImdbId) || null : null) ||
    previous?.details?.wikidata || {};
  const wikidata = {
    ...wikidataBase,
    ...(wikidataStoryEntityByUid.get(recordUid(record)) || {})
  };
  if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY && tmdb) {
    const discoveredRightsHolders = await getTmdbLinkedOfficialWebsites(tmdb, record).catch(() => []);
    if (discoveredRightsHolders.length) {
      const existingLinks = wikidataStoryEntityByUid.get(recordUid(record)) || {};
      wikidataStoryEntityByUid.set(recordUid(record), {
        ...existingLinks,
        tmdbLinkedOfficialWebsites: discoveredRightsHolders
      });
      wikidata.tmdbLinkedOfficialWebsites = discoveredRightsHolders;
    }
  }
  const curatedOfficialStory = preferredOfficialStory;
  const officialDiscovery = curatedOfficialStory
    ? { discovered: [], candidates: [], inspected: [] }
    : await getOfficialSynopsisCandidates(record, finalImdbId, tmdb, tvmaze, imdb, wikidata, previous);
  let plot = curatedOfficialStory ? {
    text: curatedOfficialStory.text,
    sourceUrl: curatedOfficialStory.sourceUrl,
    source: curatedOfficialStory.source,
    translationProvider: "Official-source editorial",
    sourceTier: "official-original",
    translationChars: 0,
    t: now,
    spoilerFree: true,
    quality: "curated-editorial-verified",
    verified: true,
    workTitle: normalize(record.title),
    workYear: Number(record.year),
    workKind: record.kind,
    workId: finalImdbId || identity?.id || ""
  } : null;
  const selection = choosePlot(record, officialDiscovery, identity, tvmaze, tmdb, imdb);
  const inspectedSources = [...selection.inspected];
  let candidate = curatedOfficialStory
    ? { source: curatedOfficialStory.source, url: curatedOfficialStory.sourceUrl, english: "" }
    : selection.candidate;
  if (curatedOfficialStory) inspectedSources.push({
    source: curatedOfficialStory.source,
    outcome: "preferred-identity-matched-official-source"
  });
  const englishCandidates = Array.isArray(selection.candidates)
    ? selection.candidates.slice()
    : (selection.candidate?.english ? [selection.candidate] : []);
  const officialArabicCandidates = Array.isArray(selection.arabicCandidates)
    ? selection.arabicCandidates.slice()
    : (selection.candidate?.arabic ? [selection.candidate] : []);
  if (!plot) {
    for (const sourceCandidate of officialArabicCandidates) {
      const safeArabic = sanitizeArabicPlotText(sourceCandidate.arabic, 950, record);
      if (safeArabic.length < 120 || !isNarrativeOfficialArabicPlot(safeArabic)) continue;
      plot = {
        text: safeArabic,
        sourceUrl: sourceCandidate.url,
        source: sourceCandidate.source,
        ...(sourceCandidate.official ? { sourceTier: "official-original" } : {}),
        translationProvider: sourceCandidate.editorial
          ? "Source-verified editorial" : "Official-source original Arabic",
        ...(sourceCandidate.editorial ? { translationEngine: "Original Arabic archive text" } : {}),
        ...(sourceCandidate.archiveSnapshotUrl ? {
          archiveSnapshotUrl: sourceCandidate.archiveSnapshotUrl,
          archiveSnapshotAt: sourceCandidate.archiveSnapshotAt
        } : {}),
        translationChars: 0,
        t: now,
        spoilerFree: true,
        quality: sourceCandidate.editorial
          ? "source-verified-editorial-original-premise"
          : "official-source-original-premise",
        verified: true,
        workTitle: normalize(record.title),
        workYear: Number(record.year),
        workKind: record.kind,
        workId: finalImdbId || identity?.id || ""
      };
      candidate = sourceCandidate;
      break;
    }
  }
  const wikipediaLink = wikidataWikipediaPagesByUid.get(recordUid(record)) || null;
  let wikipediaLeadChecked = false;
  if (!REUSE_SAVED_OFFICIAL_SOURCES_ONLY && !RETRY_SKIPPED_OFFICIAL_READERS_ONLY && !plot && !englishCandidates.length && !officialArabicCandidates.length) {
    const wikipediaCandidate = await getWikidataWikipediaCandidate(record);
    wikipediaLeadChecked = true;
    inspectedSources.push({
      source: "Wikipedia",
      outcome: wikipediaCandidate ? "narrative-candidate" : (wikipediaLink?.title ? "no-usable-verified-lead-or-plot-section" : "no-verified-enwiki-link")
    });
    if (wikipediaCandidate) englishCandidates.push(wikipediaCandidate);
    candidate = wikipediaCandidate;
  }
  let storyFailureReason = inspectedSources.some(item =>
    item.outcome === "rejected-by-narrative-quality" || item.outcome === "empty-after-cleaning"
  ) ? "source-text-rejected" : "no-source-candidate";
  let translationFailure = false;
  let translationQualityFailure = false;
  let translationProvider = plot?.quality === "official-source-original-premise"
    ? "Official-source original Arabic" : "";
  let translationChars = 0;
  let arabicCandidate = null;
  let successfulEnglishCandidate = null;
  const translateEnglishCandidate = async sourceCandidate => {
    const translated = await translatePlotWithQualityFallback(
      sourceCandidate.english,
      translatePlot,
      translateWithMyMemory,
      { officialSource: sourceCandidate.official === true || sourceCandidate.editorial === true }
    ).catch(() => null);
    translationProvider = translated?.provider || "";
    // Count every bounded MyMemory attempt, including rejected alternatives,
    // so daily budget restoration remains accurate across resumable runs.
    const candidateTranslationChars = Math.max(0, Number(translated?.charsUsed) || 0);
    translationChars += candidateTranslationChars;
    if (!translated?.text) {
      translationFailure = true;
      if (sourceCandidate.official || sourceCandidate.editorial) inspectedSources.push({
        source: sourceCandidate.source,
        outcome: "official-arabic-translation-unavailable",
        provider: translated?.provider || null,
        qualityFallbackAttempted: translated?.qualityFallbackAttempted === true
      });
      return false;
    }
    const safeArabic = sanitizeArabicPlotText(translated?.acceptedText || "", 2450, record);
    const minimumArabicLength = sourceCandidate.official ? 110 : 120;
    if (safeArabic.length < minimumArabicLength ||
        !((sourceCandidate.official || sourceCandidate.editorial)
          ? isNarrativeOfficialArabicTranslation(safeArabic)
          : isNarrativeArabicPlot(safeArabic))) {
      translationQualityFailure = true;
      if (sourceCandidate.official || sourceCandidate.editorial) inspectedSources.push({
        source: sourceCandidate.source,
        outcome: sourceCandidate.editorial
          ? "editorial-arabic-translation-rejected-by-quality-gate"
          : "official-arabic-translation-rejected-by-quality-gate",
        provider: translated?.provider || null,
        translatedChars: String(translated?.text || "").length,
        acceptedChars: safeArabic.length,
        qualityFallbackAttempted: translated?.qualityFallbackAttempted === true,
        qualityFallbackAccepted: translated?.qualityFallbackAccepted === true,
        explicitEnglishFallbackAttempted: translated?.explicitEnglishFallbackAttempted === true,
        explicitEnglishFallbackAccepted: translated?.explicitEnglishFallbackAccepted === true,
        explicitEnglishFallbackChars: Math.max(0, Number(translated?.explicitEnglishFallbackChars) || 0),
        explicitEnglishFallbackIssues: Array.isArray(translated?.explicitEnglishFallbackIssues)
          ? translated.explicitEnglishFallbackIssues : []
      });
      return false;
    }
    plot = {
      text: safeArabic,
      sourceUrl: sourceCandidate.url,
      source: sourceCandidate.source,
      ...(sourceCandidate.official ? { sourceTier: "official-original" } : {}),
      translationProvider: sourceCandidate.editorial
        ? "Source-verified editorial" : (translated.provider || "unknown"),
      ...(sourceCandidate.editorial ? { translationEngine: translated.provider || "unknown" } : {}),
      ...(sourceCandidate.archiveSnapshotUrl ? {
        archiveSnapshotUrl: sourceCandidate.archiveSnapshotUrl,
        archiveSnapshotAt: sourceCandidate.archiveSnapshotAt
      } : {}),
      translationChars: candidateTranslationChars,
      t: now,
      spoilerFree: true,
      quality: "identity-verified-editorial",
      verified: true,
      workTitle: normalize(record.title),
      workYear: Number(record.year),
      workKind: record.kind,
      workId: finalImdbId || identity?.id || ""
    };
    successfulEnglishCandidate = sourceCandidate;
    return true;
  };

  // Try every identity-matched narrative candidate, not only the first provider
  // that passes the English gate. One short or awkward translation must not hide
  // a stronger alternate synopsis from another verified provider.
  for (const sourceCandidate of englishCandidates) {
    if (plot) break;
    if (await translateEnglishCandidate(sourceCandidate)) {
      candidate = sourceCandidate;
      break;
    }
  }

  // If all API candidates failed Arabic translation or narrative checks, try the
  // exact-QID English Wikipedia lead as another independent narrative source.
  if (!REUSE_SAVED_OFFICIAL_SOURCES_ONLY && !plot && !wikipediaLeadChecked) {
    const wikipediaCandidate = await getWikidataWikipediaCandidate(record).catch(() => null);
    wikipediaLeadChecked = true;
    inspectedSources.push({
      source: "Wikipedia",
      outcome: wikipediaCandidate ? "narrative-candidate-after-alternate-source-failure"
        : (wikipediaLink?.title ? "no-usable-verified-lead-or-plot-section" : "no-verified-enwiki-link")
    });
    if (wikipediaCandidate &&
        !englishCandidates.some(item => normalize(item.english) === normalize(wikipediaCandidate.english))) {
      if (await translateEnglishCandidate(wikipediaCandidate)) candidate = wikipediaCandidate;
    }
  }

  // A valid English premise can still fail Arabic translation or narrative checks.
  // In that case, try the identity-matched Wikipedia Plot section before giving up.
  if (!REUSE_SAVED_OFFICIAL_SOURCES_ONLY && !plot && shouldTryWikipediaPlotSectionFallback(candidate, wikipediaLink)) {
    const plotSectionCandidate = await getWikidataWikipediaPlotSectionCandidate(record).catch(() => null);
    inspectedSources.push({
      source: "Wikipedia (Plot section)",
      outcome: plotSectionCandidate
        ? "narrative-candidate-after-primary-translation-failure"
        : "no-usable-verified-plot-section",
      ...(plotSectionCandidate?.section ? { section: plotSectionCandidate.section } : {})
    });
    if (plotSectionCandidate &&
        normalize(plotSectionCandidate.english) !== normalize(candidate.english)) {
      await translateEnglishCandidate(plotSectionCandidate);
    }
  }
  if (successfulEnglishCandidate) candidate = successfulEnglishCandidate;

  // Prefer an identity-matched Arabic Wikipedia lead over a failed machine translation.
  if (!REUSE_SAVED_OFFICIAL_SOURCES_ONLY && !plot) {
    arabicCandidate = await getWikidataArabicWikipediaCandidate(record);
    inspectedSources.push({
      source: "Wikipedia (Arabic)",
      outcome: arabicCandidate ? "verified-arabic-narrative-candidate"
        : (wikipediaLink?.arabicTitle ? "arabic-lead-and-plot-section-rejected-or-unavailable" : "no-verified-arwiki-link")
    });
    if (arabicCandidate) {
      const safeArabic = sanitizeArabicPlotText(arabicCandidate.arabic, 2450, record);
      if (safeArabic.length >= 90 && isNarrativeArabicPlot(safeArabic)) {
        plot = {
          text: safeArabic,
          sourceUrl: arabicCandidate.url,
          source: arabicCandidate.source,
          translationProvider: "Wikipedia (Arabic)",
          translationChars: 0,
          t: now,
          spoilerFree: true,
          quality: "identity-verified-editorial",
          verified: true,
          workTitle: normalize(record.title),
          workYear: Number(record.year),
          workKind: record.kind,
          workId: finalImdbId || identity?.id || ""
        };
        translationProvider = "Wikipedia (Arabic)";
        translationChars = 0;
      }
    }
  }

  if (curatedOfficialStory) translationProvider = "Official-source editorial";

  const refreshedStoryIsWeaker = plot?.verified === true &&
    storySourceRank(plot) < storySourceRank(previous?.plot);
  const preservingVerifiedPreviousStory = sameWork && isVerifiedStory(previous, record) &&
    (!(forceStoryQualityRefresh || forceOfficialStoryRefresh) || refreshedStoryIsWeaker) &&
    (!curatedOfficialStory || previousHasCurrentOfficialStory || refreshedStoryIsWeaker);
  if (plot?.verified === true && !preservingVerifiedPreviousStory) {
    // Newly acquired and translated text receives the same length, language,
    // heading and spoiler-cue checks as a legacy story before it is published.
    const finalStoryText = sanitizeArabicPlotText(plot.text, 950, record);
    const reviewIssues = storyQualityReviewIssues({ text: finalStoryText }, record);
    const editorialStory = /source-verified editorial|official-source editorial/i
      .test(String(plot?.translationProvider || ""));
    const finalNarrativeValid = plot?.sourceTier === "official-original"
      ? (["Official-source original Arabic", "Official-source editorial"].includes(plot?.translationProvider)
        ? isNarrativeOfficialArabicPlot(finalStoryText)
        : isNarrativeOfficialArabicTranslation(finalStoryText))
      : (editorialStory
        ? isNarrativeOfficialArabicPlot(finalStoryText)
        : isNarrativeArabicPlot(finalStoryText));
    const finalMinimumLength = isMachineTranslatedOfficialStory(plot) ? 110 : 120;
    if (finalStoryText.length >= finalMinimumLength && !reviewIssues.length && finalNarrativeValid) {
      plot = {
        ...plot,
        text: finalStoryText,
        qualityReviewRequired: false,
        qualityReviewIssues: []
      };
    } else {
      plot = null;
      storyFailureReason = "source-text-rejected";
    }
  }
  if (preservingVerifiedPreviousStory) {
    plot = previous.plot;
  } else if (!plot && previousIdentityBoundStory) {
    // Preserve the original text; clean it when possible or keep it in the
    // archive while marking it for editorial review.
    plot = repairLegacyStory(previous.plot, record);
  }
  const tmdbConfigured = !!String(process.env.TMDB_API_KEY || "").trim();
  const storyAudit = {
    schemaVersion: 2,
    status: plot?.qualityReviewRequired === true ? "review" : (plot?.verified === true ? "verified" : "missing"),
    reason: plot?.qualityReviewRequired === true
      ? "legacy-story-preserved-needs-quality-review"
      : (plot?.quality === "legacy-premise-cleaned" ? "legacy-story-cleaned-after-quality-review"
        : (sameWork && isVerifiedStory(previous, record)
          ? "existing-verified-story-preserved"
          : (plot?.verified === true ? "new-story-verified"
        : (translationFailure ? "translation-failed"
          : (translationQualityFailure ? "translation-quality-rejected" : storyFailureReason))))),
    attemptedAt: now,
    candidateSource: candidate?.source || arabicCandidate?.source || null,
    translationProvider: translationProvider || null,
    translationChars,
    searchedOfficialDomains: [...new Set([
      ...(Array.isArray(previous?.storyAudit?.searchedOfficialDomains)
        ? previous.storyAudit.searchedOfficialDomains : []),
      ...(Array.isArray(officialDiscovery.searchedOfficialDomains)
        ? officialDiscovery.searchedOfficialDomains : [])
    ])],
    searchedInstitutionalDomains: [...new Set([
      ...(Array.isArray(previous?.storyAudit?.searchedInstitutionalDomains)
        ? previous.storyAudit.searchedInstitutionalDomains : []),
      ...(Array.isArray(officialDiscovery.searchedInstitutionalDomains)
        ? officialDiscovery.searchedInstitutionalDomains : [])
    ])],
    broadOfficialSearchAttempted: previous?.storyAudit?.broadOfficialSearchAttempted === true ||
      officialDiscovery.broadOfficialSearchAttempted === true,
    sourceChecks: [
      { source: "IMDb", available: !!(imdb?.description || imdb?.meta?.description), attempted: needsImdbPageDetails },
      { source: "Cinemeta", available: !!identity?.meta?.description, identityVerified: !!identity?.id },
      { source: "TVmaze", available: !!tvmaze?.show?.summary, attempted: record.kind === "series" },
      { source: "TMDB", available: !!tmdb?.detail?.overview, configured: tmdbConfigured },
      {
        source: "Official studio/platform/producer",
        available: officialDiscovery.candidates.length > 0,
        attempted: officialDiscovery.discovered.length > 0,
        discovered: officialDiscovery.discovered.length,
        verifiedPremises: officialDiscovery.candidates.length
      },
      {
        source: "Wikidata work official website",
        available: !!String(wikidata?.officialWebsite || "").trim(),
        discovered: officialDiscovery.discovered.some(item => item.discoverySource === "Wikidata work official website"),
        verifiedPremises: officialDiscovery.candidates.filter(item => item.discoverySource === "Wikidata work official website").length
      },
      {
        source: "Wikidata-linked official rights-holder website",
        available: Array.isArray(wikidata?.linkedOfficialWebsites) && wikidata.linkedOfficialWebsites.length > 0,
        discovered: officialDiscovery.discovered.some(item => item.discoverySource === "Wikidata-linked official rights-holder website"),
        verifiedPremises: officialDiscovery.candidates.filter(item => item.discoverySource === "Wikidata-linked official rights-holder website").length
      },
      {
        source: "TMDB-linked official rights-holder website",
        available: Array.isArray(wikidata?.tmdbLinkedOfficialWebsites) && wikidata.tmdbLinkedOfficialWebsites.length > 0,
        discovered: officialDiscovery.discovered.some(item => item.discoverySource === "TMDB-linked official rights-holder website"),
        verifiedPremises: officialDiscovery.candidates.filter(item => item.discoverySource === "TMDB-linked official rights-holder website").length
      },
      {
        source: "Official-source web search",
        attempted: officialDiscovery.searchAttempted === true,
        searchedDomains: Array.isArray(officialDiscovery.searchedOfficialDomains)
          ? officialDiscovery.searchedOfficialDomains : [],
        discovered: officialDiscovery.discovered.filter(item => item.discoverySource === "Official-source web search").length,
        verifiedPremises: officialDiscovery.candidates.filter(item => item.discoverySource === "Official-source web search").length
      },
      {
        source: "Institutional archive search",
        attempted: officialDiscovery.archiveSearchAttempted === true,
        discovered: officialDiscovery.discovered.filter(item => item.discoverySource === "Institutional archive search").length,
        verifiedPremises: officialDiscovery.candidates.filter(item => item.discoverySource === "Institutional archive search").length
      },
      {
        source: "Broad official-source web search",
        attempted: officialDiscovery.broadOfficialSearchAttempted === true,
        discovered: Number(officialDiscovery.broadSearchDiscovered) || 0,
        verifiedPremises: Number(officialDiscovery.broadSearchVerifiedPremises) || 0
      },
      { source: "Wikipedia", available: !!(wikipediaLink?.title && candidate?.source === "Wikipedia"), linked: !!wikipediaLink?.title },
      { source: "Wikipedia (Arabic)", available: !!arabicCandidate, linked: !!wikipediaLink?.arabicTitle },
      { source: "MyMemory", available: translationProvider === "MyMemory", attempted: translationChars > 0, emailConfigured: !!MYMEMORY_EMAIL },
      { source: "Official-source editorial", available: !!curatedOfficialStory, attempted: true, identityVerified: !!curatedOfficialStory }
    ],
    inspectedSources
  };
  if (STORY_ONLY_MODE) {
    return storyOnlyEntryPatch(previous, record, plot, storyAudit);
  }
  const freshFields = makeDetails(record, identity, tvmaze, wikidata, tmdb, finalImdbId, imdb);
  const fields = mergeDetailsFields(freshFields, sameWork ? previous?.details?.fields : []);
  const details = {
    title: normalize(record.title),
    year: Number(record.year),
    kind: record.kind,
    savedAt: now,
    fields,
    quality: {
      filledCoreFields: fields.filter(field => CORE_DETAIL_LABELS.has(field.label) && isUsefulDetailValue(field.value)).length,
      totalCoreFields: record.kind === "movie" ? 5 : CORE_DETAIL_LABELS.size,
      refreshedAt: now,
      creditsReviewedAt: now,
      pipeline: DATA_PIPELINE_VERSION
    },
    ...(wikidata ? { wikidata } : (sameWork && previous?.details?.wikidata ? { wikidata: previous.details.wikidata } : {}))
  };
  const awards = await refreshAwards(record, previous, finalImdbId).catch(() => previous?.awards);
  return {
    signature: mark,
    title: normalize(record.title),
    year: Number(record.year),
    kind: record.kind,
    lastAttemptAt: now,
    details,
    plot,
    storyAudit,
    ...(awards ? { awards } : {})
  };
}

const source = await readFile(DATA_PATH, "utf8");
const posterManifest = JSON.parse(await readFile(POSTER_MANIFEST_PATH, "utf8"));
if (posterManifest?.version !== 1 || !posterManifest.posters || typeof posterManifest.posters !== "object") {
  throw new Error("Poster manifest is missing or invalid; refusing to build unverified work identities.");
}
const records = parseRecords(source);
const uniqueRecords = [...new Map(records.map(record => [recordUid(record), record])).values()]
  .map(record => {
    const poster = posterManifest.posters[recordUid(record)];
    return poster ? { ...record, poster } : record;
  });
const targetRecords = HAS_TARGET_UIDS
  ? uniqueRecords.filter(record => ONLY_UIDS.has(recordUid(record)))
  : uniqueRecords;
if (HAS_TARGET_UIDS && targetRecords.length !== ONLY_UIDS.size) {
  const resolved = new Set(targetRecords.map(recordUid));
  const missing = [...ONLY_UIDS].filter(uid => !resolved.has(uid));
  throw new Error("Targeted synopsis UIDs must all resolve to current catalog records: " + missing.join(", "));
}
if (HAS_TARGET_UIDS) {
  console.log("Targeted synopsis mode: processing " + targetRecords.length +
    " selected records; the other " + (uniqueRecords.length - targetRecords.length) +
    " synopsis entries will be preserved unchanged.");
}
if (process.argv.includes("--check-wikidata-details")) {
  const catalogIds = uniqueRecords.map(record => savedImdbId(record, null))
    .filter(id => /^tt\d{5,12}$/.test(String(id || "")));
  const probeIds = [...new Set([
    "tt15398776", "tt1798709", "tt0167260", "tt6751668", ...catalogIds
  ])].slice(0, WIKIDATA_DETAILS_BATCH_SIZE);
  if (probeIds.length < 4) throw new Error("Wikidata details smoke test could not assemble a useful IMDb batch.");
  const rows = await queryWikidataDetails(probeIds);
  if (!rows) throw new Error("Wikidata v2 details endpoint did not return a valid response.");
  const keyCrew = await queryWikidataKeyCrew(rows);
  const fixture = makeWikidataDetails(rows, "tt15398776", { year: 2023 });
  const apiCrew = keyCrew.get("tt15398776");
  if (fixture && apiCrew?.directors?.length) fixture.directors = apiCrew.directors;
  if (fixture && apiCrew?.screenwriters?.length) fixture.screenwriters = apiCrew.screenwriters;
  console.log("Wikidata v2/API detail smoke test: " + JSON.stringify({
    probedIds: probeIds.length,
    returnedRows: rows.length,
    oppenheimer: {
      work: rows.find(row => wikidataDetailsValue(row, "imdb") === "tt15398776")
        ? wikidataDetailsValue(rows.find(row => wikidataDetailsValue(row, "imdb") === "tt15398776"), "work") : "",
      directors: fixture?.directors || [],
      screenwriters: fixture?.screenwriters || []
    }
  }));
  if (!fixture || !fixture.directors.includes("Christopher Nolan") ||
      !fixture.screenwriters.includes("Christopher Nolan")) {
    throw new Error("Wikidata entity API crew validation failed: " +
      JSON.stringify({ directors: fixture?.directors, screenwriters: fixture?.screenwriters,
        probeIds: probeIds.length, returnedRows: rows.length }));
  }
  console.log("Wikidata v2 + entity API smoke test OK: " +
    JSON.stringify({ probedIds: probeIds.length, returnedRows: rows.length,
      director: fixture.directors, screenwriters: fixture.screenwriters }));
  process.exit(0);
}
if (process.argv.includes("--check-wikidata")) {
  const sampleIds = [...new Set([
    "tt0167260", "tt6751668",
    ...uniqueRecords.map(record => String(record.imdb_id || "")).filter(id => /^tt\d{5,12}$/.test(id))
  ])].slice(0, 24);
  const rows = await queryWikidataAwards(sampleIds);
  if (!rows) throw new Error("Wikidata SPARQL endpoint did not return a valid response.");
  if (!rows.some(row => ["tt0167260", "tt6751668"].includes(wikidataValue(row, "imdb")))) {
    throw new Error("Wikidata SPARQL endpoint returned no awards for known award-winning test titles.");
  }
  const byId = new Map(sampleIds.map(id => [id, rows.filter(row => wikidataValue(row, "imdb") === id)]));
  const summaries = [...byId].map(([id, items]) => ({ id, rows: items.length,
    summary: makeWikidataAwardsSummary(items, { title: id, year: 2020 }, id) }));
  const expectedOscars = {
    tt0167260: { wins: 11, nominations: 11 },
    tt6751668: { wins: 4, nominations: 6 }
  };
  for (const item of summaries) {
    const expected = expectedOscars[item.id];
    if (!expected) continue;
    if (item.summary?.oscars?.wins !== expected.wins ||
        item.summary?.oscars?.nominations !== expected.nominations) {
      const detailRows = (byId.get(item.id) || []).filter(row =>
        /academy award|oscar/i.test(wikidataValue(row, "awardLabel") + " " + wikidataValue(row, "parentLabel"))
      ).map(row => ({
        award: wikidataValue(row, "award"),
        label: wikidataValue(row, "awardLabel"),
        parent: wikidataValue(row, "parentLabel"),
        ceremony: wikidataValue(row, "ceremonyLabel"),
        ceremonyId: wikidataValue(row, "ceremony"),
        status: wikidataValue(row, "status"),
        year: wikidataValue(row, "year")
      }));
      throw new Error("Wikidata Oscar validation failed for " + item.id + ": " +
        JSON.stringify(item.summary?.oscars) + " expected " + JSON.stringify(expected) +
        " categories=" + JSON.stringify(detailRows));
    }
  }
  console.log("Wikidata live smoke test OK: " + JSON.stringify(summaries.map(item => ({
    imdbId: item.id,
    awardRows: item.rows,
    OscarNominations: item.summary?.oscars?.nominations || 0,
    OscarCategories: (item.summary?.oscars ? [...new Set((byId.get(item.id) || []).filter(row =>
      /academy award|oscar/i.test(wikidataValue(row, "awardLabel") + " " + wikidataValue(row, "parentLabel")) &&
      !/submission to (?:the )?academy awards|international submission/i.test(wikidataValue(row, "awardLabel"))
    ).map(row => wikidataValue(row, "awardLabel"))) ] : []),
    otherAwards: item.summary?.other?.items?.length || 0
  }))));
  const crewRows = await queryWikidataDetails(["tt15398776"]);
  const crewFixture = makeWikidataDetails(crewRows, "tt15398776", { year: 2023 });
  if (!crewFixture || !crewFixture.directors.includes("Christopher Nolan") ||
      !crewFixture.screenwriters.includes("Christopher Nolan")) {
    throw new Error("Wikidata film crew live validation failed: " +
      JSON.stringify({ directors: crewFixture?.directors, screenwriters: crewFixture?.screenwriters }));
  }
  console.log("Wikidata film crew live smoke test OK: " +
    JSON.stringify({ directors: crewFixture.directors, screenwriters: crewFixture.screenwriters }));
  process.exit(0);
}
if (process.argv.includes("--check-wikidata-wikipedia-story")) {
  const fixtures = [
    { imdbId: "tt2306299", qid: "Q2579463" },
    { imdbId: "tt2560140", qid: "Q22126305" },
    { imdbId: "tt2395695", qid: "Q5174583" },
    { imdbId: "tt2372162", qid: "Q7099650" },
    { imdbId: "tt2294189", qid: "Q7733188" },
    { imdbId: "tt5311514", qid: "Q21697406" },
    { imdbId: "tt2442560", qid: "Q14944179" }
  ].map(fixture => ({
    ...fixture,
    record: uniqueRecords.find(record => savedImdbId(record, null) === fixture.imdbId)
  })).filter(fixture => fixture.record);
  if (fixtures.length < 4) {
    throw new Error("Wikidata/Wikipedia smoke test could not find enough exact IMDb fixtures in the archive.");
  }
  const qids = [...new Set(fixtures.map(fixture => fixture.qid))];
  const entities = await requestWikidataEntities(qids, "sitelinks");
  const results = await mapLimit(fixtures, 3, async fixture => {
    const title = String(entities[fixture.qid]?.sitelinks?.enwiki?.title || "");
    const arabicTitle = String(entities[fixture.qid]?.sitelinks?.arwiki?.title || "");
    const [candidate, arabicCandidate] = await Promise.all([
      title ? fetchWikidataWikipediaCandidate(fixture.record, fixture.qid, title) : Promise.resolve(null),
      arabicTitle ? fetchWikidataArabicWikipediaCandidate(fixture.record, fixture.qid, arabicTitle) : Promise.resolve(null)
    ]);
    return {
      title: fixture.record.title, qid: fixture.qid,
      wikipediaTitle: title || null,
      arabicWikipediaTitle: arabicTitle || null,
      pageVerified: !!candidate,
      narrativeCandidate: !!candidate,
      arabicPageVerified: !!arabicCandidate,
      arabicNarrativeCandidate: !!arabicCandidate,
      source: candidate?.source || "",
      arabicSource: arabicCandidate?.source || ""
    };
  });
  const usable = results.filter(item => item.narrativeCandidate);
  console.log("Wikidata-verified Wikipedia story smoke test: " +
    JSON.stringify({ tested: results.length, narrativeCandidates: usable.length, results }));
  if (!usable.length) {
    throw new Error("No exact Wikidata-linked English Wikipedia lead passed the spoiler-safe narrative validator.");
  }
  // Wikipedia pages and their summaries can change independently. Require a
  // real exact-QID Arabic narrative from the live sample, but do not bind the
  // smoke test to one article whose lead may be edited or temporarily unavailable.
  const arabicFixture = results.find(item => item.arabicNarrativeCandidate);
  if (!arabicFixture) {
    throw new Error("No exact-QID Arabic Wikipedia story candidate passed its live narrative smoke test: " +
      JSON.stringify(results));
  }
  console.log("Arabic Wikipedia exact-QID story smoke test OK: " +
    JSON.stringify({ title: arabicFixture.title, qid: arabicFixture.qid, arabicTitle: arabicFixture.arabicWikipediaTitle }));
  process.exit(0);
}
if (process.argv.includes("--check")) {
  if (uniqueRecords.length < 500) throw new Error("Synopsis catalog parser returned too few records: " + uniqueRecords.length);

  const expandedEditorialHosts = [
    "nfsa.gov.au", "nfa.cz", "filmovyprehled.cz", "nfi.no", "filminstitutet.se",
    "kavi.fi", "cinematheque.fr", "cinemateca.pt", "cinematheque.ch",
    "loc.gov", "cinetecadibologna.it"
  ];
  for (const host of expandedEditorialHosts) {
    if (!isTrustedOfficialStoryUrl("https://" + host + "/catalogue/film")) {
      throw new Error("New institutional catalogue host is not trusted: " + host);
    }
    if (!isEditorialStoryHost(host)) {
      throw new Error("New institutional catalogue host is not assigned to the editorial source tier: " + host);
    }
  }

  const multiRightsholderFixture = {
    title: "Multi-Rightsholder Domain Fixture",
    year: 2026,
    kind: "movie",
    network: "Netflix, ABC, CBS, NBC, USA Network, The CW, MBS",
    productionCompany: "Warner Bros. Pictures, AGBO, Escape Artists, Film4 Productions, Jerry Bruckheimer Films, Atomic Monster, Perfect World Pictures, RatPac-Dune Entertainment, Village Roadshow Pictures, Chernin Entertainment"
  };
  const mappedRightsholderDomains = officialSearchDomainsForMetadata(multiRightsholderFixture, null);
  const expectedRightsholderDomains = [
    "netflix.com", "abc.com", "cbs.com", "nbc.com", "usanetwork.com", "cwtv.com", "mbs.jp",
    "warnerbros.com", "agbo.com", "escapeartists.com", "film4productions.com",
    "jbfilms.com", "atomicmonster.com", "pwpic.com", "ratpacentertainment.com",
    "vreg.com", "northroadcompany.com"
  ];
  if (expectedRightsholderDomains.some(host => !mappedRightsholderDomains.includes(host))) {
    throw new Error("Metadata search must retain every matching network and production-company domain: " +
      JSON.stringify({ expectedRightsholderDomains, mappedRightsholderDomains }));
  }
  const untrustedMappedDomains = mappedRightsholderDomains.filter(host =>
    !isTrustedOfficialStoryUrl("https://" + host + "/productions/example")
  );
  if (untrustedMappedDomains.length) {
    throw new Error("Metadata-to-domain mappings must resolve only to trusted official hosts: " +
      untrustedMappedDomains.join(", "));
  }
  for (const host of expectedRightsholderDomains) {
    const sampleUrl = "https://" + host + "/productions/example";
    if (!isTrustedOfficialStoryUrl(sampleUrl) || storySourceRank({ sourceUrl: sampleUrl }) !== 7) {
      throw new Error("Verified rights-holder domain must be trusted and rank-7: " + host);
    }
  }
  const standaloneMgmDomains = officialSearchDomainsForMetadata({
    title: "MGM Mapping Fixture", year: 2026, kind: "movie", productionCompany: "MGM"
  }, null);
  if (!standaloneMgmDomains.includes("mgm.com") || standaloneMgmDomains.includes("primevideo.com")) {
    throw new Error("MGM metadata must map to MGM, never to Prime Video: " +
      JSON.stringify(standaloneMgmDomains));
  }
  const spelledOutMgmDomains = officialSearchDomainsForMetadata({
    title: "Metro-Goldwyn-Mayer Mapping Fixture", year: 2026, kind: "movie",
    productionCompany: "Metro-Goldwyn-Mayer"
  }, null);
  if (!spelledOutMgmDomains.includes("mgm.com") || spelledOutMgmDomains.includes("primevideo.com")) {
    throw new Error("Metro-Goldwyn-Mayer spelling must map to mgm.com after normalization: " +
      JSON.stringify(spelledOutMgmDomains));
  }

  const secretInvasionFixture = [
    "Title: Secret Invasion | Marvel",
    "URL Source: https://www.marvel.com/tv-shows/secret-invasion/1",
    "Markdown Content:",
    "## Secret Invasion",
    "كيف يمكنك إعادة تجميع المنتقمون؟ الحرب لإنقاذ الواقع تبدأ الآن. لقد وصلت المعرفة والأساطير والأبطال من Marvel إلى Fortnite. انضم إلى القتال وواجه Galactus لإنقاذ الواقع بأكمله. انضم إلى Fortnite Nexus War الآن!"
  ].join("\n");
  const rejectedCrossFranchisePromo = parseOfficialReaderSynopsis(
    secretInvasionFixture,
    { title: "Secret Invasion", year: 2023, kind: "series" },
    "https://www.marvel.com/tv-shows/secret-invasion/1"
  );
  const grandTourFixture = [
    "Title: The Grand Tour | Prime Video",
    "URL Source: https://www.amazon.com/dp/B086VXCTGW/",
    "Markdown Content:",
    "## The Grand Tour",
    "يقود جيريمي كلاركسون وريتشارد هاموند وجيمس ماي مغامرة سيارات حول العالم، ويخوضون تحديات ومنافسات متنوعة في رحلاتهم.",
    "TV-14 ساعتان ودقيقتان 22 ديسمبر 2016 المزيد من طرق المشاهدة"
  ].join("\n");
  const rejectedStreamingMetadata = parseOfficialReaderSynopsis(
    grandTourFixture,
    { title: "The Grand Tour", year: 2016, kind: "series" },
    "https://www.amazon.com/dp/B086VXCTGW/"
  );
  if (rejectedCrossFranchisePromo || rejectedStreamingMetadata) {
    throw new Error("Official-source parsing must reject cross-franchise promotions and streaming metadata in place of a work synopsis.");
  }

  const sharedSourceWorkA = { title: "Carrie", year: 2013, kind: "movie" };
  const sharedSourceWorkB = { title: "Carrie", year: 2026, kind: "series" };
  const sharedSourceUidA = recordUid(sharedSourceWorkA);
  const sharedSourceUidB = recordUid(sharedSourceWorkB);
  const sharedSourceEntries = {
    [sharedSourceUidA]: { plot: { verified: true, sourceTier: "official-original", sourceUrl: "https://www.primevideo.com/detail/0QHLPZ8O1W9VTEDNG03QCGAPI2" } },
    [sharedSourceUidB]: { plot: { verified: true, sourceTier: "official-original", sourceUrl: "https://primevideo.com/detail/0QHLPZ8O1W9VTEDNG03QCGAPI2/?ref_=shared" } }
  };
  const sharedSourceQuarantine = crossWorkSharedOfficialSourceUrlUids(
    [sharedSourceWorkA, sharedSourceWorkB], sharedSourceEntries
  );
  const quarantinedSharedSourcePlot = {
    ...sharedSourceEntries[sharedSourceUidA].plot,
    qualityReviewRequired: true,
    qualityReviewIssues: ["cross-work-shared-official-source-url"]
  };
  if (sharedSourceQuarantine.size !== 2 ||
      storySourceRank(quarantinedSharedSourcePlot) >= 7) {
    throw new Error("A single rights-holder URL must never verify different work identities.");
  }

  const rankGuardRecord = { title: "Source Rank Guard Fixture", year: 2007, kind: "movie" };
  const originalRankGuardPlot = {
    text: "Original rights-holder premise.",
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/80000001",
    sourceTier: "official-original",
    verified: true,
    spoilerFree: true,
    workTitle: rankGuardRecord.title,
    workYear: rankGuardRecord.year,
    workKind: rankGuardRecord.kind
  };
  const lowerRankGuardPlot = {
    text: "Lower-tier fallback premise.",
    source: "Wikipedia",
    sourceUrl: "https://en.wikipedia.org/wiki/Source_Rank_Guard_Fixture",
    translationProvider: "Google Translate",
    verified: true,
    spoilerFree: true,
    workTitle: rankGuardRecord.title,
    workYear: rankGuardRecord.year,
    workKind: rankGuardRecord.kind
  };
  const rankGuardDetails = { fields: [{ label: "cast", value: "unchanged" }] };
  const rankGuardAwards = { source: "fixture", items: [] };
  const preservedRankGuard = storyOnlyEntryPatch(
    { plot: originalRankGuardPlot, details: rankGuardDetails, awards: rankGuardAwards },
    rankGuardRecord,
    lowerRankGuardPlot,
    { status: "verified", reason: "new-fallback" }
  );
  if (preservedRankGuard.plot !== originalRankGuardPlot ||
      preservedRankGuard.storyAudit.reason !== "higher-ranked-original-story-preserved-after-refresh" ||
      preservedRankGuard.details !== rankGuardDetails ||
      preservedRankGuard.awards !== rankGuardAwards) {
    throw new Error("Story-only refresh must preserve a valid higher-ranked original-source story and all non-story fields.");
  }
  const rejectedRankGuardPlot = {
    ...originalRankGuardPlot,
    qualityReviewRequired: true,
    qualityReviewIssues: ["work-title-content-mismatch"]
  };
  const acceptedQualityReplacement = storyOnlyEntryPatch(
    { plot: rejectedRankGuardPlot, details: rankGuardDetails, awards: rankGuardAwards },
    rankGuardRecord,
    lowerRankGuardPlot,
    { status: "verified", reason: "quality-replacement" }
  );
  if (acceptedQualityReplacement.plot !== lowerRankGuardPlot) {
    throw new Error("A source-quality-rejected original story must remain eligible for replacement.");
  }

  const herIdentity = uniqueRecords.find(record =>
    record.kind === "movie" && Number(record.year) === 2013 && normalize(record.title) === "her"
  );
  if (!herIdentity || savedImdbId(herIdentity, null) !== "tt1798709") {
    throw new Error("Poster-manifest IMDb identity lookup failed for Her (2013).");
  }
  const p272FixtureRecord = { title: "Linked Production Site Fixture", year: 2026, kind: "movie" };
  const p272FixtureUid = recordUid(p272FixtureRecord);
  const previousP272Fixture = wikidataStoryEntityByUid.get(p272FixtureUid);
  wikidataStoryEntityByUid.set(p272FixtureUid, {
    entityId: "Q999999999",
    linkedOfficialWebsites: [{ qid: "Q999999998", name: "Fixture Studio", url: "https://studio.example", role: "production company" }],
    tmdbLinkedOfficialWebsites: [{ name: "TMDB Fixture Network", url: "https://tmdb-linked.example/", role: "TMDB-linked broadcast network" }]
  });
  const p272TrustPassed =
    isWorkLinkedOfficialWebsite("https://studio.example/catalog/fixture", p272FixtureRecord) &&
    isOfficialStoryUrlForWork("https://press.studio.example/fixture", p272FixtureRecord) &&
    isWorkLinkedOfficialWebsite("https://tmdb-linked.example/catalog/fixture", p272FixtureRecord) &&
    isOfficialStoryUrlForWork("https://press.tmdb-linked.example/fixture", p272FixtureRecord) &&
    !isOfficialStoryUrlForWork("https://unrelated.example/fixture", p272FixtureRecord) &&
    !isWorkLinkedOfficialWebsite("http://studio.example/fixture", p272FixtureRecord) &&
    !isWorkLinkedOfficialWebsite("https://studio.example:8443/fixture", p272FixtureRecord);
  const tmdbLinkedCandidateFixture = DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
    ? officialSearchDomainsForWork(p272FixtureRecord, null).includes("tmdb-linked.example")
    : collectOfficialStorySiteCandidates(
        p272FixtureRecord, null, null, null,
        { tmdbLinkedOfficialWebsites: [{ name: "TMDB Fixture Network", url: "https://tmdb-linked.example/", role: "broadcast network" }] }
      ).some(item => item.url === "https://tmdb-linked.example/" &&
        item.discoverySource === "TMDB-linked official rights-holder website");
  const wikidataLinkedCandidateFixture = DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
    ? officialSearchDomainsForWork(p272FixtureRecord, null).includes("studio.example")
    : true;

  // A previously inspected homepage must not block a new title-specific search
  // on that studio. Only a recorded scoped-domain search suppresses repetition.
  const genericHomepageInspectionFixture = officialSearchDomainsForWork(
    p272FixtureRecord,
    { storyAudit: { inspectedSources: [{
      source: "Fixture Studio",
      outcome: "official-page-premise-rejected",
      url: "https://studio.example/"
    }] } }
  );
  const previouslySearchedTmdbDomainsFixture = officialSearchDomainsForWork(
    p272FixtureRecord,
    { storyAudit: { searchedOfficialDomains: ["tmdb-linked.example"] } }
  );
  const manyLinkedFixtureRecord = {
    title: "Many Linked Official Sites Fixture", year: 2026, kind: "movie"
  };
  const manyLinkedFixtureUid = recordUid(manyLinkedFixtureRecord);
  const previousManyLinkedFixture = wikidataStoryEntityByUid.get(manyLinkedFixtureUid);
  wikidataStoryEntityByUid.set(manyLinkedFixtureUid, {
    linkedOfficialWebsites: Array.from({ length: 10 }, (_, index) => ({
      qid: "Q" + (999990000 + index),
      name: "Fixture Studio " + index,
      url: "https://fixture-studio-" + index + ".example/",
      role: "production company"
    }))
  });
  const eightLinkedDomainsFixture = officialSearchDomainsForWork(
    manyLinkedFixtureRecord,
    null
  );
  if (previousManyLinkedFixture) {
    wikidataStoryEntityByUid.set(manyLinkedFixtureUid, previousManyLinkedFixture);
  } else {
    wikidataStoryEntityByUid.delete(manyLinkedFixtureUid);
  }
  if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY && eightLinkedDomainsFixture.length !== 8) {
    throw new Error("New-source discovery must search up to eight distinct work-linked rights-holder domains.");
  }
  if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY &&
      (!genericHomepageInspectionFixture.includes("studio.example") ||
       previouslySearchedTmdbDomainsFixture.includes("tmdb-linked.example"))) {
    throw new Error("Rightsholder search must reuse linked studios after homepage inspection but suppress already searched domains.");
  }
  if (previousP272Fixture) wikidataStoryEntityByUid.set(p272FixtureUid, previousP272Fixture);
  else wikidataStoryEntityByUid.delete(p272FixtureUid);
  if (!p272TrustPassed || !tmdbLinkedCandidateFixture || !wikidataLinkedCandidateFixture) {
    throw new Error("Wikidata/TMDB-linked rights-holder URLs must be identity-bound, scoped and discoverable.");
  }
  const waybackCaptureMatchingFixture =
    officialArchiveCaptureMatchesOriginal(
      "https://catalog.afi.com/Film/12345-archive-house?edition=1",
      "https://catalog.afi.com/Film/12345-archive-house/?edition=1"
    ) &&
    !officialArchiveCaptureMatchesOriginal(
      "https://catalog.afi.com/Film/12345-archive-house",
      "https://evil.example/Film/12345-archive-house"
    ) &&
    !officialArchiveCaptureMatchesOriginal(
      "https://catalog.afi.com/Film/12345-archive-house",
      "https://catalog.afi.com/Film/99999-wrong-film"
    ) &&
    !officialArchiveCaptureMatchesOriginal(
      "https://catalog.afi.com/Film/12345-archive-house?edition=1",
      "https://catalog.afi.com/Film/12345-archive-house?edition=2"
    );
  if (!waybackCaptureMatchingFixture) {
    throw new Error("Wayback snapshots must match the original host, work-specific path and query.");
  }
  const editorialRetryFixture = storySourceRank({
    source: "AFI Catalog",
    sourceUrl: "https://catalog.afi.com/Film/12345-example"
  });
  if (editorialRetryFixture !== 6 || !(editorialRetryFixture < 7)) {
    throw new Error("Editorial-source stories must remain eligible for primary rights-holder upgrades.");
  }
  const separatedSourceCoverageFixture = calculateOfficialSourceCoverage(1, 1, 2);
  if (separatedSourceCoverageFixture.primaryOriginalSourceVerified !== 1 ||
      separatedSourceCoverageFixture.primaryOriginalSourceCoveragePercent !== 50 ||
      separatedSourceCoverageFixture.trustedSourceVerified !== 2 ||
      separatedSourceCoverageFixture.trustedSourceCoveragePercent !== 100) {
    throw new Error("Editorial archive sources must not inflate primary original-source coverage: " +
      JSON.stringify(separatedSourceCoverageFixture));
  }
  const editorialSourceTierFixture = storySourceRank({
    source: "AFI Catalog",
    sourceUrl: "https://catalog.afi.com/Film/12345-example",
    translationProvider: "Google Translate"
  });
  const originalSourceTierFixture = storySourceRank({
    source: "Netflix",
    sourceUrl: "https://www.netflix.com/title/80100172",
    sourceTier: "official-original",
    translationProvider: "Google Translate"
  });
  const editorialHostFixturesPassed =
    isEditorialStoryHost("catalog.afi.com") &&
    isEditorialStoryHost("www.bfi.org.uk") &&
    isEditorialStoryHost("www.tcm.com") &&
    !isEditorialStoryHost("www.netflix.com");
  if (!editorialHostFixturesPassed) {
    throw new Error("Institutional editorial host matching failed.");
  }
  if (editorialSourceTierFixture !== 6 || originalSourceTierFixture !== 7) {
    throw new Error("Institutional archives must remain separate from rights-holder originals: " +
      JSON.stringify({ editorialSourceTierFixture, originalSourceTierFixture }));
  }
  const checkpointFixtureKey = recordUid(herIdentity);
  const checkpointFixture = {
    schemaVersion: CHECKPOINT_SCHEMA_VERSION,
    pipelineVersion: CHECKPOINT_PIPELINE_VERSION,
    buildInputDigest: "fixture-digest",
    completed: { [checkpointFixtureKey]: signature(herIdentity) },
    records: { [checkpointFixtureKey]: {
      signature: signature(herIdentity),
      title: normalize(herIdentity.title),
      year: Number(herIdentity.year),
      kind: herIdentity.kind
    } }
  };
  if (!checkpointIsCompatible(checkpointFixture, "fixture-digest") ||
      !checkpointEntryIsCurrent(checkpointFixture, herIdentity) ||
      !checkpointEntryNeedsRefresh(checkpointFixture, herIdentity, true) ||
      checkpointEntryNeedsRefresh(checkpointFixture, herIdentity, false) ||
      !checkpointEntryNeedsRefresh(checkpointFixture, herIdentity, false, true) ||
      checkpointEntryIsCurrent(checkpointFixture, { ...herIdentity, imdb_id: "tt0000001" }) ||
      checkpointIsCompatible(checkpointFixture, "different-catalog-digest")) {
    throw new Error("Synopsis checkpoint resume, missing-story retry and source-change protection checks failed.");
  }
  const pollutedArabicStory = [
    "ديرديفل (الإنجليزية: Marvel's Daredevil) مسلسل تلفزيوني أمريكي ابتكره درو جودارد لمنصة نتفليكس.",
    "تدور أحداث المسلسل حول محامٍ في نيويورك يدافع عن سكان حيه نهارًا، ويستخدم مهاراته القتالية ليلًا لمواجهة شبكة إجرامية تهدد المدينة، ويواجه محاولات مستمرة لحماية جيرانه وكشف المسؤولين عن تهديدهم.",
    "ويتشارك استمرارية الأحداث مع أفلام عالم مارفل السينمائي.",
    "في عام 2016 فاز المسلسل بجائزة كبرى عن إخراجه.",
    "تم إصدار المسلسل على منصة نتفليكس في عام 2015.",
  ].join(" ");
  const cleanedFixtureStory = repairLegacyStory({
    text: pollutedArabicStory,
    verified: true, spoilerFree: true,
    workTitle: "daredevil", workYear: 2015, workKind: "series",
    sourceUrl: "https://example.com/daredevil"
  }, { title: "Daredevil", year: 2015, kind: "series" });
  if (cleanedFixtureStory.qualityReviewRequired ||
      !cleanedFixtureStory.text.includes("تدور أحداث المسلسل") ||
      /ابتكره|استمرارية الأحداث|بجائزة|Marvel's Daredevil|تم إصدار/i.test(cleanedFixtureStory.text)) {
    throw new Error("Arabic story cleanup must remove encyclopedia introductions, franchise trivia and awards while preserving the actual premise: " +
      JSON.stringify(cleanedFixtureStory));
  }
  const encyclopediaOpeningFixtures = [
    {
      title: "Fixture Drama 2026",
      kind: "movie",
      raw: "فيلم دراما لعام 2026، تدور أحداثه حول امرأة تعود إلى مدينتها الساحلية، وتواجه سرًا يهدد عائلتها، وتحاول حماية شقيقها من شبكة نفوذ محلية.",
      startsWith: "تدور أحداثه"
    },
    {
      title: "Fixture Thriller",
      kind: "movie",
      raw: "فيلم تشويق وإثارة تدور أحداثه في المستقبل، ويتتبع محققًا يحاول كشف مؤامرة تهدد المدينة، ويجد نفسه أمام قرارات صعبة.",
      startsWith: "تدور أحداثه"
    },
    {
      title: "Fixture Comedy Series",
      kind: "series",
      raw: "مسلسل كوميدي مدته نصف ساعة يتتبع أربعة أصدقاء يواجهون تحديات الحياة في بلدة صغيرة، ويحاولون الحفاظ على صداقتهم رغم الخلافات.",
      startsWith: "يتتبع"
    },
    {
      title: "Fixture Franchise Film",
      kind: "movie",
      raw: "يعد هذا الفيلم الجزء السادس في سلسلة طويلة، وتدور أحداثه حول طالبة ترث رؤى غامضة تساعدها على النجاة من خطر يلاحق عائلتها.",
      startsWith: "تدور أحداثه"
    },
    {
      title: "Fixture Wikipedia Cast Lead",
      kind: "movie",
      raw: "يضم الفيلم طاقمًا من الممثلين المعروفين. تدور أحداث الفيلم حول محقق يواجه شبكة من الجرائم ويحاول حماية الشهود.",
      startsWith: "تدور أحداث الفيلم"
    },
    {
      title: "Fixture Television Lead",
      kind: "series",
      raw: "أنت مسلسل تلفزيوني أمريكي من الإثارة النفسية يعتمد على روايات منشورة. تدور أحداث المسلسل حول مدير مكتبة يطور هوسًا بامرأة يلتقي بها.",
      startsWith: "تدور أحداث المسلسل"
    },
    {
      title: "Fixture Continuation Lead",
      kind: "movie",
      raw: "إنه التكملة المباشرة لفيلم سابق والجزء الرابع من السلسلة. يتتبع الفيلم عائلة تحاول النجاة من خطر جديد يهدد منزلها.",
      startsWith: "يتتبع الفيلم"
    },
    {
      title: "Enola Holmes 3",
      kind: "movie",
      raw: "إينولا هولمز 3 هو فلم غموض صدر عام 2026، وتدور أحداثه حول شابة تحقق في قضية غامضة وتواجه شبكة من الأسرار، وتحاول الوصول إلى الحقيقة قبل أن تتعرض عائلتها للخطر.",
      startsWith: "تدور أحداثه"
    },
    {
      title: "Fixture Social Drama Series",
      kind: "series",
      raw: "اللوتس الأبيض عبارة عن دراما اجتماعية تدور أحداثها في منتجع استوائي حصري، ويتتبع المسلسل مآثر الضيوف والموظفين على مدار أسبوع.",
      startsWith: "تدور أحداثها"
    },
    {
      title: "Fixture Spin-off Series",
      kind: "series",
      raw: "إنه عرض عرضي لمسلسل سابق وأول عمل تلفزيوني موسع للامتياز. تدور أحداث المسلسل حول عائلة تعود إلى مدينتها لمواجهة أسرار قديمة.",
      startsWith: "تدور أحداث المسلسل"
    },
    {
      title: "Fixture Encyclopedia Introduction",
      kind: "series",
      raw: "يعد Bates Motel بمثابة مقدمة معاصرة للعمل الأصلي ويمنح المشاهدين صورة عن خلفية الشخصية. بعد وفاة زوجها، تشتري نورما فندقًا في بلدة ساحلية بحثًا عن بداية جديدة.",
      startsWith: "بعد وفاة"
    }
  ];
  const normalizedOpenings = encyclopediaOpeningFixtures.map(fixture => ({
    ...fixture,
    cleaned: sanitizeArabicPlotText(fixture.raw, 950, fixture)
  }));
  const badOpenings = normalizedOpenings.filter(fixture =>
    !fixture.cleaned.startsWith(fixture.startsWith) ||
    /^(?:فيلم|الفيلم|مسلسل|المسلسل|هو فيلم|هي فيلم|يعد|يُعد|أنت مسلسل|إنه التكملة)/iu.test(fixture.cleaned)
  );
  if (badOpenings.length) {
    throw new Error("Global Arabic story-opening normalization failed: " + JSON.stringify(badOpenings));
  }
  const repeatedArabicFixture = repairLegacyStory({
    text: "يتابع المسلسل السياسي السياسي الذي يواجه صراعًا طويلًا مع خصومه، ويحاول حماية عائلته ومكانته وسط تحولات سياسية خطيرة. ويتعاون مع حلفائه لبناء تحالفات جديدة، ويبحث عن طريقة لوقف شبكة النفوذ التي تهدد استقرار البلاد وتدفع المدينة إلى مواجهة مفتوحة.",
    verified: true, spoilerFree: true,
    workTitle: "fixture", workYear: 2015, workKind: "series",
    sourceUrl: "https://example.com/fixture"
  }, { title: "Fixture", year: 2015, kind: "series" });
  if (repeatedArabicFixture.text.includes("السياسي السياسي")) {
    throw new Error("Arabic translation cleanup must collapse repeated-word artifacts.");
  }
  const verifiedStoryFixture = {
    plot: {
      verified: true, spoilerFree: true,
      text: "قصة تجريبية موثقة وطويلة بما يكفي لاجتياز التحقق، وتشرح بوضوح بداية الحكاية والشخصيات والصراع الأساسي الذي يواجهونه دون كشف أحداث النهاية أو حرق المفاجآت المهمة للمشاهد.",
      workTitle: "fixture story", workYear: 2020, workKind: "movie",
      sourceUrl: "https://example.com/story"
    }
  };
  const wikidataLookupRecord = {
    title: "Fixture Story", year: 2020, kind: "movie", collectionKey: "archive"
  };
  const completeDetailsFixture = {
    details: {
      fields: [
        { label: "المدة / متوسط مدة الحلقة", value: "120 دقيقة" },
        { label: "المخرجون", value: "Fixture Director" },
        { label: "أبرز الممثلين", value: "Fixture Actor One، Fixture Actor Two، Fixture Actor Three، Fixture Actor Four" },
        { label: "بلد الإنتاج / المنشأ", value: "United States" },
        { label: "اللغة الأصلية", value: "English" }
      ]
    }
  };
  const cachedQidFixture = {
    ...completeDetailsFixture,
    details: {
      ...completeDetailsFixture.details,
      wikidata: { entityId: "Q123456", schemaVersion: WIKIDATA_DETAILS_VERSION }
    }
  };
  const verifiedCompleteFixture = {
    ...completeDetailsFixture,
    plot: {
      ...verifiedStoryFixture.plot,
      workTitle: normalize(wikidataLookupRecord.title),
      workYear: wikidataLookupRecord.year,
      workKind: wikidataLookupRecord.kind
    }
  };
  const incompleteVerifiedFixture = {
    ...verifiedCompleteFixture,
    details: { fields: [{ label: "المدة / متوسط مدة الحلقة", value: "120 دقيقة" }] }
  };
  const officialWebsiteSecurityChecks = {
    upgradesLegacyHttp: normalizeWikidataOfficialWebsiteUrl("http://www.cinemax.com/banshee") === "https://www.cinemax.com/banshee",
    acceptsLinkedOfficialDomainOutsideAllowlist: !!normalizeWikidataOfficialWebsiteUrl("https://www.cinemax.com/banshee"),
    rejectsLocalHost: !normalizeWikidataOfficialWebsiteUrl("https://localhost/private"),
    rejectsIpAddress: !normalizeWikidataOfficialWebsiteUrl("https://127.0.0.1/private"),
    rejectsCustomPort: !normalizeWikidataOfficialWebsiteUrl("https://cinemax.com:8443/banshee")
  };
  const sitelinkLookupChecks = {
    firstTimeAdditionCanLoadSitelinks: shouldLoadWikidataStorySitelinks(null, wikidataLookupRecord),
    sameExistingWorkCanLoadSitelinks: shouldLoadWikidataStorySitelinks({ title: normalize(wikidataLookupRecord.title), year: wikidataLookupRecord.year, kind: wikidataLookupRecord.kind }, wikidataLookupRecord),
    mismatchedPreviousWorkCannotLoadSitelinks: !shouldLoadWikidataStorySitelinks({ title: "another work", year: wikidataLookupRecord.year, kind: wikidataLookupRecord.kind }, wikidataLookupRecord)
  };
  const sourcePriorityChecks = {
    wikipediaIsLastResort: storySourceRank({ source: "Wikipedia", sourceUrl: "https://en.wikipedia.org/wiki/Fixture" }) === 1,
    referenceDatabaseBeatsWikipedia: storySourceRank({ source: "TMDB", sourceUrl: "https://www.themoviedb.org/movie/123" }) > 1,
    officialStudioBeatsReferenceDatabase: storySourceRank({ source: "A24", sourceUrl: "https://a24films.com/films/the-drama" }) > storySourceRank({ source: "TMDB", sourceUrl: "https://www.themoviedb.org/movie/123" }),
    verifiedEditorialIsHighest: storySourceRank({ source: "Editorial", translationProvider: "Source-verified editorial" }) === 6
  };
  const wikidataOfficialWebsiteFixture = collectOfficialStorySiteCandidates(
    { title: "The Drama", year: 2026, kind: "movie" }, null, null, null,
    { officialWebsite: "https://a24films.com/films/the-drama" }
  );
  const legacyHttpOfficialWebsiteFixture = collectOfficialStorySiteCandidates(
    { title: "Banshee", year: 2013, kind: "series" }, null, null, null,
    { officialWebsite: "http://www.cinemax.com/banshee" }
  );
  const blockedWikipediaWebsiteFixture = collectOfficialStorySiteCandidates(
    { title: "The Drama", year: 2026, kind: "movie" }, null, null, null,
    { officialWebsite: "https://en.wikipedia.org/wiki/The_Drama_(film)" }
  );
  if (Object.values(officialWebsiteSecurityChecks).some(value => !value) ||
      Object.values(sitelinkLookupChecks).some(value => !value) ||
      Object.values(sourcePriorityChecks).some(value => !value) ||
      wikidataOfficialWebsiteFixture.length !== 1 ||
      wikidataOfficialWebsiteFixture[0].discoverySource !== "Wikidata work official website" ||
      legacyHttpOfficialWebsiteFixture.length !== 1 ||
      legacyHttpOfficialWebsiteFixture[0].url !== "https://www.cinemax.com/banshee" ||
      blockedWikipediaWebsiteFixture.length !== 0) {
    throw new Error("Synopsis source priority or official-site allowlist fixture failed: " +
      JSON.stringify({ sourcePriorityChecks, wikidataOfficialWebsiteFixture, blockedWikipediaWebsiteFixture }));
  }
  const officialSearchFixture = parseOfficialSearchResults(
    '<a class="result__a" href="https://www.netflix.com/title/70178217">House of Cards | Netflix</a>' +
    '<a class="result__a" href="https://en.wikipedia.org/wiki/House_of_Cards">House of Cards - Wikipedia</a>' +
    '<a class="result__a" href="https://www.imdb.com/title/tt1856010/">House of Cards - IMDb</a>',
    { title: "House of Cards", originalTitle: "House of Cards", year: 2013, kind: "series" }
  );
  if (officialSearchFixture.length !== 1 ||
      officialSearchFixture[0].url !== "https://www.netflix.com/title/70178217") {
    throw new Error("Official-source search must keep the platform page and reject encyclopedia/reference links.");
  }
  const genericSchemaOfficialPage = parseOfficialSynopsisPage(
    '<html><head><title>House of Cards | Netflix</title>' +
      '<meta property="og:title" content="House of Cards | Netflix">' +
      '<meta property="og:description" content="The series follows a congressman and his equally scheming wife as they work to exact revenge on the people who betrayed him, while their ambitions shape the future of national politics.">' +
      '</head><body><script type="application/ld+json">{"@type":"VideoObject","name":"Recommended trailer"}</script></body></html>',
    { title: "House of Cards", year: 2013, kind: "series" },
    "tt1856010", "https://www.netflix.com/title/70178217", "TVmaze officialSite"
  );
  if (!genericSchemaOfficialPage?.english) {
    throw new Error("Exact official work pages must not fail due to unrelated generic JSON-LD.");
  }
  const arabicScriptDetectionChecks = {
    englishRemainsEnglish: !/[\u0600-\u06ff]/.test("The series follows a congressman and his wife."),
    arabicIsDetected: /[\u0600-\u06ff]/.test("تدور أحداث المسلسل حول عائلة تواجه أسرارًا قديمة.")
  };
  if (Object.values(arabicScriptDetectionChecks).some(value => !value)) {
    throw new Error("Arabic/Latin source-language detection regression: " + JSON.stringify(arabicScriptDetectionChecks));
  }
  const legacyWikipediaStoryFixture = {
    ...verifiedCompleteFixture,
    plot: { ...verifiedCompleteFixture.plot, source: "Wikipedia", sourceUrl: "https://en.wikipedia.org/wiki/Fixture" },
    details: {
      ...verifiedCompleteFixture.details,
      wikidata: { entityId: "Q123456", schemaVersion: WIKIDATA_DETAILS_VERSION - 1 }
    }
  };
  const verifiedCompleteFreshQidFixture = {
    ...verifiedCompleteFixture,
    details: { ...completeDetailsFixture.details,
      wikidata: { entityId: "Q123456", schemaVersion: WIKIDATA_DETAILS_VERSION }
    }
  };
  const verifiedCompleteStaleQidFixture = {
    ...verifiedCompleteFixture,
    details: { ...completeDetailsFixture.details,
      wikidata: { entityId: "Q123456", schemaVersion: WIKIDATA_DETAILS_VERSION - 1 }
    }
  };
  const wikidataLookupChecks = {
    wikipediaStoryRefreshesOfficialSite: shouldLookupWikidataDetails(wikidataLookupRecord, legacyWikipediaStoryFixture),
    missingStoryWithoutQid: shouldLookupWikidataDetails(wikidataLookupRecord, completeDetailsFixture),
    missingStoryWithQid: shouldLookupWikidataDetails(wikidataLookupRecord, cachedQidFixture),
    verifiedStory: isVerifiedStory(verifiedCompleteFixture, wikidataLookupRecord),
    verifiedCompleteNeedsLookup: shouldLookupWikidataDetails(wikidataLookupRecord, verifiedCompleteFixture),
    freshVerifiedQidSkipsLookup: !shouldLookupWikidataDetails(wikidataLookupRecord, verifiedCompleteFreshQidFixture),
    staleVerifiedQidNeedsLookup: shouldLookupWikidataDetails(wikidataLookupRecord, verifiedCompleteStaleQidFixture),
    incompleteVerifiedNeedsLookup: shouldLookupWikidataDetails(wikidataLookupRecord, incompleteVerifiedFixture),
    weakVerifiedCreditsNeedLookup: shouldLookupWikidataDetails(wikidataLookupRecord, {
      ...verifiedCompleteFixture,
      details: { fields: [
        { label: "أبرز الممثلين", value: "Lead One، Lead Two" },
        { label: "المخرجون", value: "Director One" },
        { label: "عدد المواسم", value: "6" }
      ] }
    })
  };
  if (!wikidataLookupChecks.wikipediaStoryRefreshesOfficialSite ||
      !wikidataLookupChecks.missingStoryWithoutQid ||
      wikidataLookupChecks.missingStoryWithQid ||
      !wikidataLookupChecks.verifiedStory ||
      !wikidataLookupChecks.verifiedCompleteNeedsLookup ||
      !wikidataLookupChecks.freshVerifiedQidSkipsLookup ||
      !wikidataLookupChecks.staleVerifiedQidNeedsLookup ||
      !wikidataLookupChecks.incompleteVerifiedNeedsLookup ||
      !wikidataLookupChecks.weakVerifiedCreditsNeedLookup) {
    throw new Error("Wikidata story-identity discovery fixture failed: " + JSON.stringify(wikidataLookupChecks));
  }

  const narrativeSignalChecks = {
    dexterPremise: isNarrativePlot("He's smart, he's good looking, and he's got a great sense of humor. He's Dexter Morgan, everyone's favorite serial killer. As a Miami forensics expert, he spends his days solving crimes, and nights committing them. But Dexter lives by a strict code of honor that is both his saving grace and lifelong burden. Torn from his deadly compulsion and his desire for true happiness, Dexter is a man in profound conflict with the world and himself."),
    flashPremise: isNarrativePlot("After a particle accelerator causes a freak storm, CSI Investigator Barry Allen is struck by lightning and falls into a coma. Months later he awakens with the power of super speed, granting him the ability to move through Central City like an unseen guardian angel. Though initially excited by his newfound powers, Barry discovers he is not the only meta-human created in the explosion, and he dedicates his life to protect the innocent."),
    castBiographyRejected: !isNarrativePlot("He is an American actor who spends his time working on films and television projects, and he is best known for several popular performances. His career includes many roles across drama, comedy, and action productions."),
    productionMetadataRejected: !isNarrativePlot("The series was created by a television producer and developed by a writing team. It features a large ensemble cast, executive producers, original music, and production credits across several studios.")
  };
  if (!narrativeSignalChecks.dexterPremise ||
      !narrativeSignalChecks.flashPremise ||
      !narrativeSignalChecks.castBiographyRejected ||
      !narrativeSignalChecks.productionMetadataRejected) {
    throw new Error("Narrative premise recovery or metadata rejection fixtures failed: " +
      JSON.stringify(narrativeSignalChecks));
  }

  const knownStoryDefects = {
    encyclopediaLeadRejected: storyQualityReviewIssues({
      text: "هو فيلم درامي من إخراج مخرج معروف وكتبه كاتب سيناريو ويضم مجموعة من الممثلين."
    }).includes("encyclopedia-introduction"),
    boxOfficeMetadataRejected: storyQualityReviewIssues({
      text: "تدور الأحداث حول عائلة تواجه خطرًا كبيرًا وتبحث عن مخرج من الأزمة. حقق الفيلم 122 مليون دولار مقابل ميزانية بلغت 46 مليون دولار، وحصل على ترشيحات لجوائز عديدة."
    }).includes("box-office-awards-or-critics-metadata"),
    retrievedCitationRejected: storyQualityReviewIssues({
      text: "تدور الأحداث حول رجل يحاول العثور على أسرته بعد اختفائها في ظروف غامضة. archived from the original on 2020-11-17, retrieved 2020-11-17"
    }).includes("source-reference-artifact"),
    truncatedEllipsisRejected: storyQualityReviewIssues({
      text: "تدور الأحداث حول رجل يعود إلى مدينته بعد غياب طويل ويكتشف سلسلة من الأسرار التي تغير حياته…"
    }).includes("truncated-ending"),
    seriesMustNotBeCalledFilm: storyQualityReviewIssues({
      text: "يتبع الفيلم سنوات وينزداي أدامز كطالبة تحاول كشف لغز غامض في مدرستها.",
    }, { kind: "series" }).includes("wrong-work-type-label"),
    translationPlaceNameRejected: storyQualityReviewIssues({
      text: "تدور الأحداث في مكة المترامية الأطراف حول محقق يحاول كشف لغز اختفاء أشخاص في ظروف غامضة."
    }).includes("translation-place-name-error")
  };
  if (Object.values(knownStoryDefects).some(value => value !== true)) {
    throw new Error("Known story-quality defect fixtures failed: " + JSON.stringify(knownStoryDefects));
  }

  const safeTruncatedPremise = sanitizeArabicPlotText(
    "تدور الأحداث حول محقق يسعى إلى كشف سلسلة من الجرائم الغامضة، بينما يحاول حماية عائلته من الخطر الذي يقترب منها. وخلال التحقيق يتعاون مع طبيبة محلية، وتقوده الأدلة إلى شبكة من الأسرار المتشابكة داخل المدينة. وفي الوقت نفسه يكتشف أن جميع القضايا ترتبط بشخص غامض...",
    950
  );
  if (safeTruncatedPremise.length < 120 ||
      /(?:…|\.{3})\s*$/.test(safeTruncatedPremise) ||
      !isNarrativeArabicPlot(safeTruncatedPremise) ||
      storyQualityReviewIssues({ text: safeTruncatedPremise }, { kind: "movie" }).length) {
    throw new Error("A trailing incomplete source fragment must be dropped only when complete, valid premise sentences remain.");
  }

  const metadataCleanPremise = sanitizeArabicPlotText(
    "تدور الأحداث حول محقق يسعى إلى كشف سلسلة من الجرائم الغامضة، بينما يحاول حماية عائلته من الخطر الذي يقترب منها. وخلال التحقيق يتعاون مع طبيبة محلية، وتقوده الأدلة إلى شبكة من الأسرار المتشابكة داخل المدينة. حقق الفيلم إيرادات كبيرة في شباك التذاكر ونال جوائز عديدة وأشاد به النقاد.",
    950
  );
  if (metadataCleanPremise.length < 120 ||
      AR_STORY_METADATA_CUES.test(metadataCleanPremise) ||
      !isNarrativeArabicPlot(metadataCleanPremise) ||
      storyQualityReviewIssues({ text: metadataCleanPremise }, { kind: "movie" }).length) {
    throw new Error("Box-office, award and critic sentences must be removed while preserving a complete narrative premise.");
  }

  const arabicNarrativeSignalChecks = {
    newActionPatternAccepted: isNarrativeArabicPlot("بعد حادث غامض، يستيقظ شاب ليجد نفسه في مدينة لا يعرفها، ويضطر إلى البحث عن أسرته قبل أن يلاحقه أشخاص يريدون منعه من كشف الحقيقة. وخلال رحلته يلتقي بأشخاص يساعدونه على فهم ما حدث."),
    classicStoryPatternAccepted: isNarrativeArabicPlot("تدور الأحداث حول محقق يسعى إلى كشف سلسلة من الجرائم الغامضة، بينما يحاول حماية عائلته من الخطر الذي يقترب منهم. وتقوده الأدلة إلى شبكة من الأسرار المترابطة داخل المدينة، ويضطر إلى مواجهة أشخاص يسعون لإخفاء الحقيقة."),
    biographyRejected: !isNarrativeArabicPlot("وُلد الممثل في القاهرة وبدأ مسيرته الفنية في سن مبكرة، ثم شارك في العديد من الأعمال السينمائية والتلفزيونية وحصل على جوائز عن أدائه."),
    productionMetadataRejected: !isNarrativeArabicPlot("المسلسل من تأليف مجموعة من الكتاب وإخراج عدد من المخرجين، ويضم نخبة من الممثلين وتولت عدة شركات إنتاجه وتوزيعه.")
  };
  if (!arabicNarrativeSignalChecks.newActionPatternAccepted ||
      !arabicNarrativeSignalChecks.classicStoryPatternAccepted ||
      !arabicNarrativeSignalChecks.biographyRejected ||
      !arabicNarrativeSignalChecks.productionMetadataRejected) {
    throw new Error("Arabic narrative signal recovery or metadata rejection fixtures failed: " +
      JSON.stringify(arabicNarrativeSignalChecks));
  }

  const titleQueryFixture = wikidataStoryTitleQuery([
    { title: 'Fixture "Quoted" Work', year: 2020, kind: "movie", imdbId: "tt1234567" }
  ]);
  if (!titleQueryFixture.includes('"Fixture \\"Quoted\\" Work"') ||
      !titleQueryFixture.includes('"tt1234567"') ||
      !titleQueryFixture.includes('YEAR(?workDate) = ?requestedYear') ||
      !titleQueryFixture.includes('wd:Q11424') ||
      !titleQueryFixture.includes('wd:Q5398426')) {
    throw new Error("Exact-title Wikidata query escaping, year, IMDb or work-type constraints failed.");
  }

  const finalIntegrityGateFixture = (() => {
    const raw = "مؤامرة [عدل | مصدر التعديل] المسلسل من إنشاء فريق من الكتاب. بعد حادث خطير، تضطر محققة شابة إلى مغادرة مدينتها، وتتعاون مع صديق قديم لكشف شبكة أسرار تهدد أسرتها، وتحاول المحققة كشف الحقيقة قبل أن يختفي الشاهد. في الموسم الثاني، تنتقل إلى مدينة أخرى وتواجه قضية جديدة.";
    const sanitized = sanitizeArabicPlotText(raw, 2450);
    return {
      accepted: sanitized.length >= 120 && isNarrativeArabicPlot(sanitized),
      noWikiMarkers: !/عدل|تحرير/.test(sanitized),
      noProductionMetadata: !/من إنشاء|فريق من الكتاب/.test(sanitized),
      noLaterSeason: !/الموسم الثاني|مدينة أخرى/.test(sanitized),
      text: sanitized
    };
  })();
  if (!finalIntegrityGateFixture.accepted ||
      !finalIntegrityGateFixture.noWikiMarkers ||
      !finalIntegrityGateFixture.noProductionMetadata ||
      !finalIntegrityGateFixture.noLaterSeason) {
    throw new Error("Final new-story integrity gate fixture failed: " + JSON.stringify(finalIntegrityGateFixture));
  }

  const finalArabicSanitizerFixture = sanitizeArabicPlotText(
    "الفرضية [عدل | مصدر التعديل] المسلسل من إنشاء فريق من الكتاب وعُرض لأول مرة على إحدى القنوات. بعد حادث غامض، يضطر محقق شاب إلى مغادرة مدينته، ويتعاون مع صديقة قديمة لكشف سر يهدد أسرته وحماية أشخاص أبرياء من الخطر. وتقودهما الأدلة إلى شبكة من الأسرار، بينما يحاولان حماية شاهد يملك معلومات حاسمة. في الموسم الثاني، ينتقل إلى مدينة أخرى ويواجه قضية جديدة.",
    2450
  );
  if (!isNarrativeArabicPlot(finalArabicSanitizerFixture) ||
      /عدل|تحرير|من إنشاء|عُرض لأول مرة|الموسم الثاني|مدينة أخرى/.test(finalArabicSanitizerFixture)) {
    throw new Error("Final Arabic plot sanitizer retained wiki markers, production metadata or later-season content: " +
      finalArabicSanitizerFixture);
  }

  const netflixOfficialPageFixture = [
    "<html><head><title>Watch Peaky Blinders | Netflix Official Site</title></head>",
    "<main><h1>Peaky Blinders</h1>",
    "<p>A notorious gang in 1919 Birmingham, England, is led by the fierce Tommy Shelby, a crime boss set on moving up in the world no matter the cost.</p>",
    "<h2>Episodes</h2><p>Episode 1: Thomas recognizes a missing crate of guns and begins a brutal season-long war.</p>",
    "</main></html>"
  ].join("");
  const netflixBodyCandidate = parseOfficialSynopsisPage(
    netflixOfficialPageFixture,
    { title: "Peaky Blinders", year: 2013, kind: "series" },
    "", "https://www.netflix.com/title/80002479",
    "Wikidata work official website"
  );
  const afiArchivePageFixture = [
    "<html><head><title>Archive House</title>",
    '<meta property="og:title" content="Archive House">',
    '<meta name="description" content="A young architect returns to a coastal town to restore the old family theatre, only to discover that the building&#39;s future is tied to a dispute between neighbours. As she works to save the theatre, she becomes involved in the lives of the people who have kept the town alive for generations.">',
    "</head><body><h1>Archive House</h1></body></html>"
  ].join("");
  const afiArchiveCandidate = parseOfficialSynopsisPage(
    afiArchivePageFixture,
    { title: "Archive House", year: 1948, kind: "movie" },
    "", "https://catalog.afi.com/Film/12345-archive-house",
    "Institutional archive search"
  );
  const afiArchiveTierValid = afiArchiveCandidate?.editorial === true &&
    afiArchiveCandidate?.official === false &&
    afiArchiveCandidate?.source === "AFI Catalog" &&
    storySourceRank({
      source: afiArchiveCandidate.source,
      sourceUrl: afiArchiveCandidate.url,
      translationProvider: "Source-verified editorial"
    }) === 6;
  const primeVideoOfficialPageFixture = [
    "<html><head><title>Prime Video: Hannibal Season 1</title></head>",
    "<main><h1>Hannibal</h1>",
    "<p>Criminal profiler Will Graham has a unique way of thinking that allows him to empathize with anyone, including psychopaths. While helping the FBI pursue a serial killer, he decides to enlist the brilliant psychiatrist Hannibal Lecter.</p>",
    "<h2>Episodes</h2><p>Episode 1: A string of brutal murders brings Will back to the FBI.</p>",
    "</main></html>"
  ].join("");
  const primeVideoBodyCandidate = parseOfficialSynopsisPage(
    primeVideoOfficialPageFixture,
    { title: "Hannibal", year: 2013, kind: "series" },
    "", "https://www.primevideo.com/detail/0RM989AU3E4HTBJQGARZOGJ5KE",
    "Wikidata work official website"
  );
  const workSpecificSourceOrderFixture = collectOfficialStorySiteCandidates(
    { title: "Hannibal", year: 2013, kind: "series" },
    { detail: { homepage: "https://www.primevideo.com/detail/hannibal" } },
    { show: { officialSite: "https://www.hbo.com/hannibal" } },
    { officialSites: ["https://www.netflix.com/title/80100172"] },
    {
      officialWebsite: "https://hannibal.example.com/",
      linkedOfficialWebsites: [
        { url: "https://www.warnerbros.com/", role: "production company" },
        { url: "https://www.intercom.hu/", role: "local distributor" }
      ]
    }
  );
  const workSpecificSourceOrderAccepted =
    workSpecificSourceOrderFixture.length === 5 &&
    workSpecificSourceOrderFixture[0].discoverySource === "Wikidata work official website" &&
    workSpecificSourceOrderFixture[1].discoverySource === "TVmaze officialSite" &&
    workSpecificSourceOrderFixture[2].discoverySource === "IMDb official-sites link" &&
    workSpecificSourceOrderFixture[3].discoverySource === "TMDB official homepage" &&
    workSpecificSourceOrderFixture[4].discoverySource === "Wikidata-linked official rights-holder website";
  const metadataOnlyOfficialRejected = !isNarrativeOfficialPlot(
    "An acclaimed series starring a celebrated cast, created by a renowned filmmaker and released worldwide."
  );
  const genericOfficialArabicRejected = !isNarrativeOfficialArabicPlot(
    "هذا عمل درامي مشهور يضم مجموعة من الممثلين المعروفين، وقد حقق نجاحًا واسعًا عند عرضه للجمهور."
  );
  const officialArabicNarrativeAccepted = [
    "تدور أحداث الفيلم حول حياة عائلة من خمسة أفراد في مدينة ساحلية، ويتناول العمل أثر الذاكرة والقرارات القديمة على حاضرهم، كما تتباين نظرتهم إلى المستقبل بعد عودة قريب غائب إلى المنزل عقب سنوات طويلة.",
    "يروي الفيلم قصة شقيقتين تعودان إلى بلدتهما بعد غياب طويل، وتتداخل ذكرياتهما مع تحولات المجتمع المحيط، ويتناول العمل أثر الاختيارات الشخصية على علاقتهما وعلى نظرة كل منهما إلى المستقبل."
  ].every(text =>
    !AR_STRONG_STORY_SIGNAL.test(text) && isNarrativeOfficialArabicPlot(text)
  );
  const officialArabicSettingOnlyRejected = !isNarrativeOfficialArabicPlot(
    "تقع أحداث المسلسل في تاريخ بديل حيث انتصرت قوى متنافسة في حرب عالمية، وتنقسم البلاد إلى مناطق تسيطر عليها حكومات مختلفة، ويعيش السكان تحت قيود سياسية واجتماعية صارمة تؤثر في حياتهم اليومية."
  );
  const validatedOfficialArabicTranslationAccepted = isNarrativeOfficialArabicTranslation(
    "في مدينة ساحلية، تنشأ خلافات بين أسرة كبيرة بعد انتقالها إلى منزل قديم. ويرتبط مستقبل أفرادها بأسرار ظلت مخفية لسنوات، وتظل تلك الأسرار محور العلاقات اليومية داخل المجتمع الصغير."
  ) && !isNarrativeOfficialArabicPlot(
    "في مدينة ساحلية، تنشأ خلافات بين أسرة كبيرة بعد انتقالها إلى منزل قديم. ويرتبط مستقبل أفرادها بأسرار ظلت مخفية لسنوات، وتظل تلك الأسرار محور العلاقات اليومية داخل المجتمع الصغير."
  );
  const expandedOfficialTranslationContextAccepted = isNarrativeOfficialArabicTranslation(
    "يتورط قائد طائفة معاصرة في علاقة معقدة مع مغنية صاعدة، بينما تتغير حياة الفنانة بعد دخولها عالم الشهرة، وتتشابك مصالح الأصدقاء وأفراد عائلتها وسط صراع على النفوذ."
  );

  const shortVerifiedOfficialArabicTranslation =
    "تدور أحداث الفيلم حول شاب يعود إلى بلدته بعد سنوات، ويجد نفسه أمام سر قديم يغير علاقته بعائلته ويدفعه إلى مواجهة ماضيه.";
  const shortOfficialTranslationAccepted =
    shortVerifiedOfficialArabicTranslation.length >= 110 &&
    shortVerifiedOfficialArabicTranslation.length < 140 &&
    isNarrativeOfficialArabicTranslation(shortVerifiedOfficialArabicTranslation) &&
    !isNarrativeOfficialArabicPlot(shortVerifiedOfficialArabicTranslation) &&
    storyQualityReviewIssues({
      text: shortVerifiedOfficialArabicTranslation,
      sourceTier: "official-original",
      translationProvider: "Google Translate"
    }).every(issue => issue !== "short-premise");
  const shortOriginalArabicStillRejected =
    storyQualityReviewIssues({
      text: shortVerifiedOfficialArabicTranslation,
      sourceTier: "official-original",
      translationProvider: "Official-source original Arabic"
    }).includes("short-premise");
  const officialArabicTranslationMetadataRejected = !isNarrativeOfficialArabicTranslation(
    "هذا مسلسل تلفزيوني حقق نجاحًا تجاريًا واسعًا، وحصل على جوائز وترشيحات عديدة، وشارك فيه ممثلون معروفون، كما نال إشادة من النقاد عند عرضه."
  );
  const officialArabicTranslationSettingOnlyRejected = !isNarrativeOfficialArabicTranslation(
    "تقع أحداث المسلسل في مدينة ساحلية تحيط بها الجبال والبحار، وتنتشر فيها المباني القديمة والشوارع الضيقة، ويعيش السكان في مجتمع تحكمه عادات وتقاليد راسخة."
  );
  if (!afiArchiveTierValid ||
      !netflixBodyCandidate?.official ||
      !netflixBodyCandidate.english.includes("Tommy Shelby") ||
      /Episode 1|missing crate of guns/.test(netflixBodyCandidate.english) ||
      !primeVideoBodyCandidate?.official ||
      !primeVideoBodyCandidate.english.includes("Will Graham") ||
      /Episode 1|season-long war/.test(primeVideoBodyCandidate.english) ||
      !workSpecificSourceOrderAccepted ||
      !metadataOnlyOfficialRejected ||
      !genericOfficialArabicRejected ||
      !officialArabicNarrativeAccepted ||
      !officialArabicSettingOnlyRejected ||
      !validatedOfficialArabicTranslationAccepted ||
      !expandedOfficialTranslationContextAccepted ||
      !shortOfficialTranslationAccepted ||
      !shortOriginalArabicStillRejected ||
      !officialArabicTranslationMetadataRejected ||
      !officialArabicTranslationSettingOnlyRejected) {
    throw new Error("Official-page body synopsis fixtures failed: " + JSON.stringify({
      afiArchiveCandidate,
      afiArchiveTierValid,
      netflix: netflixBodyCandidate,
      primeVideo: primeVideoBodyCandidate,
      workSpecificSourceOrder: workSpecificSourceOrderFixture,
      workSpecificSourceOrderAccepted,
      metadataOnlyOfficialRejected,
      genericOfficialArabicRejected,
      officialArabicNarrativeAccepted,
      officialArabicSettingOnlyRejected,
      validatedOfficialArabicTranslationAccepted,
      expandedOfficialTranslationContextAccepted,
      shortOfficialTranslationAccepted,
      shortOriginalArabicStillRejected,
      officialArabicTranslationMetadataRejected,
      officialArabicTranslationSettingOnlyRejected
    }));
  }

  const wikiMarkerCleanFixture = cleanWikipediaSourceText(
    "مؤامرة [عدل | مصدر التعديل] في الموسم الأول، يتابع محقق شاب قضية معقدة.",
    "ar"
  );
  const metadataOnlyArabicRejected = !isNarrativeArabicPlot(
    "المسلسل هو مسلسل تلفزيوني أمريكي من إنشاء كاتب معروف، وعُرض لأول مرة عام 2014، وشارك في بطولته عدد من الممثلين."
  );
  const settingOnlyArabicRejected = !isNarrativeArabicPlot(
    "تقع أحداث المسلسل في تاريخ بديل حيث انتصرت دول المحور في الحرب العالمية الثانية، وتنقسم البلاد إلى مناطق تسيطر عليها قوى مختلفة."
  );
  const laterSeasonCutFixture = premiseOnly(
    "A young detective investigates a murder in a small town and searches for the truth while trying to protect his family from a growing danger. In the second season, the story moves to another city and follows a new case.",
    1900,
    EN_SPOILER_CUES
  );
  if (/عدل|تعديل|تحرير|مؤامرة/.test(wikiMarkerCleanFixture) ||
      !metadataOnlyArabicRejected ||
      !settingOnlyArabicRejected ||
      /second season|another city/.test(laterSeasonCutFixture) ||
      laterSeasonCutFixture.length < 80) {
    throw new Error("Plot quality gate regression fixtures failed: " + JSON.stringify({
      clean: wikiMarkerCleanFixture,
      metadataOnlyArabicRejected,
      settingOnlyArabicRejected,
      laterSeasonCut: laterSeasonCutFixture
    }));
  }

  const englishPlotSectionsFixture = selectWikipediaPlotSections([
    { line: "Cast", number: "1", toclevel: 1 },
    { line: "Production", number: "2", toclevel: 1 },
    { line: "Summary", number: "3", toclevel: 1 },
    { line: "Plot", number: "4", toclevel: 1 },
    { line: "Awards", number: "5", toclevel: 1 }
  ], "en");
  const arabicPlotSectionsFixture = selectWikipediaPlotSections([
    { line: "طاقم العمل", number: "1", toclevel: 1 },
    { line: "الإنتاج", number: "2", toclevel: 1 },
    { line: "ملخص القصة", number: "3", toclevel: 1 },
    { line: "قصة الفيلم", number: "4", toclevel: 1 }
  ], "ar");
  const expandedArabicSignalFixture = isNarrativeArabicPlot(
    "تتغير حياة شاب بعد حادث غامض، ويضطر إلى الهرب من المدينة بينما يتعاون مع صديق قديم لكشف سر يهدد أسرته. لكن أشخاصًا يراقبون خطواتهما ويحاولون منعهما من الوصول إلى الحقيقة، فيخوضان رحلة محفوفة بالمخاطر لحماية من يحبّان."
  );
  if (englishPlotSectionsFixture.map(item => item.line).join("|") !== "Plot|Summary" ||
      arabicPlotSectionsFixture.map(item => item.line).join("|") !== "ملخص القصة|قصة الفيلم" ||
      !expandedArabicSignalFixture) {
    throw new Error("Expanded Wikipedia plot-heading or Arabic narrative fixtures failed: " +
      JSON.stringify({ english: englishPlotSectionsFixture, arabic: arabicPlotSectionsFixture,
        arabicSignal: expandedArabicSignalFixture }));
  }

  const searchedTitleFixtures = wikidataExactTitleSearchIds([
    { id: "Q10", label: "Unrelated entry", match: { type: "alias", text: "Fixture Work" } },
    { id: "Q11", label: "Fixture Work", match: { type: "label", text: "Fixture Work" } },
    { id: "Q12", label: "Fixture Workplace", match: { type: "label", text: "Fixture Workplace" } },
    { id: "not-a-qid", label: "Fixture Work", match: { type: "label", text: "Fixture Work" } }
  ], "Fixture Work");
  const searchedIdentityQueryFixture = wikidataStoryEntityQuery([
    { title: "Fixture Work", year: 2020, kind: "movie", imdbId: "tt1234567", entityId: "Q123" }
  ]);
  const searchedIdentityChecks = {
    exactLabelsAndAliases: searchedTitleFixtures.join(",") === "Q10,Q11",
    selectedEntity: searchedIdentityQueryFixture.includes("<http://www.wikidata.org/entity/Q123>"),
    yearVerified: searchedIdentityQueryFixture.includes("YEAR(?workDate) = ?requestedYear"),
    movieTypeVerified: searchedIdentityQueryFixture.includes("wd:Q11424"),
    seriesTypeVerified: searchedIdentityQueryFixture.includes("wd:Q5398426"),
    optionalImdbIdentity: searchedIdentityQueryFixture.includes("!BOUND(?foundImdb)")
  };
  if (Object.values(searchedIdentityChecks).some(value => !value)) {
    throw new Error("Wikidata search fallback fixture failed: " +
      JSON.stringify({ checks: searchedIdentityChecks, exactIds: searchedTitleFixtures,
        query: searchedIdentityQueryFixture }));
  }

  const titleDiscoveryFixtures = mapWikidataStoryTitleMatches([
    { uid: "film", title: "Birdman", year: 2014, kind: "movie", imdbId: "" },
    { uid: "series", title: "Reply 1988", year: 2015, kind: "series", imdbId: "tt5182866" },
    { uid: "ambiguous", title: "Fixture Work", year: 2020, kind: "movie", imdbId: "" }
  ], [
    { requestedTitle: { value: "Birdman" }, requestedYear: { value: "2014" }, requestedKind: { value: "movie" }, requestedImdb: { value: "" }, work: { value: "http://www.wikidata.org/entity/Q1" } },
    { requestedTitle: { value: "Reply 1988" }, requestedYear: { value: "2015" }, requestedKind: { value: "series" }, requestedImdb: { value: "tt5182866" }, work: { value: "http://www.wikidata.org/entity/Q2" } },
    { requestedTitle: { value: "Fixture Work" }, requestedYear: { value: "2020" }, requestedKind: { value: "movie" }, requestedImdb: { value: "" }, work: { value: "http://www.wikidata.org/entity/Q3" } },
    { requestedTitle: { value: "Fixture Work" }, requestedYear: { value: "2020" }, requestedKind: { value: "movie" }, requestedImdb: { value: "" }, work: { value: "http://www.wikidata.org/entity/Q4" } }
  ]);
  if (titleDiscoveryFixtures.resolved.get("film")?.entityId !== "Q1" ||
      titleDiscoveryFixtures.resolved.get("series")?.entityId !== "Q2" ||
      titleDiscoveryFixtures.resolved.has("ambiguous") ||
      titleDiscoveryFixtures.ambiguous !== 1) {
    throw new Error("Exact-title Wikidata identity resolver accepted an ambiguous or mismatched work: " +
      JSON.stringify({ resolved: [...titleDiscoveryFixtures.resolved], ambiguous: titleDiscoveryFixtures.ambiguous }));
  }

  const auditFixtureRecords = [
    { title: "Fixture Story", year: 2020, kind: "movie", collectionKey: "archive" },
    { title: "Missing Story", year: 2020, kind: "movie", collectionKey: "archive" }
  ];
  const auditFixtureCurrent = {
    [recordUid(auditFixtureRecords[0])]: verifiedStoryFixture,
    [recordUid(auditFixtureRecords[1])]: { storyAudit: { reason: "translation-failed" } }
  };
  const auditFixture = buildStoryAuditSummary(auditFixtureRecords, {}, auditFixtureCurrent, null);
  if (auditFixture.verified !== 1 || auditFixture.missing !== 1 ||
      auditFixture.delta.newStories !== 1 ||
      auditFixture.missingByReason["translation-failed"] !== 1 ||
      auditFixture.status !== "partial") {
    throw new Error("Verified story coverage and run-delta audit checks failed: " + JSON.stringify(auditFixture));
  }
  const sharedSourceRecord = {
    title: "Shared Fixture", year: 2020, kind: "series",
    collectionKey: "archive", imdb_id: "tt1234567"
  };
  const sharedTargetRecord = {
    title: "Shared Fixture", year: 2020, kind: "series",
    collectionKey: "netflix", imdb_id: "tt1234567"
  };
  const mismatchedTargetRecord = {
    title: "Shared Fixture", year: 2020, kind: "series",
    collectionKey: "popularity", imdb_id: "tt7654321"
  };
  const sharedFixturePlot = {
    ...verifiedStoryFixture.plot,
    workTitle: normalize(sharedSourceRecord.title),
    workYear: sharedSourceRecord.year,
    workKind: sharedSourceRecord.kind,
    workId: "tt1234567"
  };
  const sharedFixtureEntries = {
    [recordUid(sharedSourceRecord)]: {
      signature: signature(sharedSourceRecord),
      title: normalize(sharedSourceRecord.title),
      year: sharedSourceRecord.year,
      kind: sharedSourceRecord.kind,
      details: { fields: [{ label: "المخرجون", value: "مخرج موثق" }] },
      plot: sharedFixturePlot,
      storyAudit: { schemaVersion: 1, status: "verified", reason: "existing-verified-story-preserved", sourceChecks: [] }
    },
    [recordUid(sharedTargetRecord)]: {
      signature: signature(sharedTargetRecord),
      title: normalize(sharedTargetRecord.title),
      year: sharedTargetRecord.year,
      kind: sharedTargetRecord.kind,
      details: { fields: [{ label: "المخرجون", value: "بيانات أصلية محفوظة" }] },
      plot: null,
      storyAudit: { schemaVersion: 1, status: "missing", reason: "translation-quality-rejected", sourceChecks: [] }
    },
    [recordUid(mismatchedTargetRecord)]: {
      signature: signature(mismatchedTargetRecord),
      title: normalize(mismatchedTargetRecord.title),
      year: mismatchedTargetRecord.year,
      kind: mismatchedTargetRecord.kind,
      details: { fields: [{ label: "المخرجون", value: "هوية مختلفة" }] },
      plot: null,
      storyAudit: { schemaVersion: 1, status: "missing", reason: "no-source-candidate", sourceChecks: [] }
    }
  };
  const sharedFixtureUpdates = shareVerifiedStoriesAcrossDuplicateCatalogRecords(
    [sharedSourceRecord, sharedTargetRecord, mismatchedTargetRecord],
    sharedFixtureEntries
  );
  if (sharedFixtureUpdates.length !== 1 ||
      !isVerifiedStory(sharedFixtureEntries[recordUid(sharedTargetRecord)], sharedTargetRecord) ||
      detailValue(sharedFixtureEntries[recordUid(sharedTargetRecord)], "المخرجون") !== "بيانات أصلية محفوظة" ||
      sharedFixtureEntries[recordUid(mismatchedTargetRecord)].plot) {
    throw new Error("Exact-IMDb cross-collection story sharing or original-detail preservation check failed.");
  }

  const feminineNarrativeFixture = isNarrativeArabicPlot(
    "تدور القصة حول معلمة شابة تنتقل إلى مدينة ساحلية لتبدأ حياة جديدة، وتواجه صعوبات في التأقلم مع سكان البلدة، بينما تحاول بناء علاقة جديدة مع تلاميذها وإعادة الثقة إلى مجتمعها."
  );
  if (!feminineNarrativeFixture) {
    throw new Error("Arabic feminine-led narrative should pass the strong plot gate.");
  }

  const qualityFallbackArabic =
    "تدور القصة حول معلمة شابة تنتقل إلى مدينة ساحلية لتبدأ حياة جديدة، وتواجه صعوبات في التأقلم مع سكان البلدة، بينما تحاول بناء علاقة جديدة مع تلاميذها وإعادة الثقة إلى مجتمعها.";
  let qualityFallbackCalls = 0;
  const qualityFallbackFixture = await translatePlotWithQualityFallback(
    "A young teacher moves to a coastal town and discovers a mystery.",
    async () => ({
      text: "هذه ترجمة عربية ركيكة لا تشرح حكاية العمل أو الشخصيات أو الصراع الذي يحرك الأحداث.",
      provider: "Google Translate",
      charsUsed: 0
    }),
    async () => {
      qualityFallbackCalls++;
      return { text: qualityFallbackArabic, provider: "MyMemory", charsUsed: 234 };
    }
  );
  if (qualityFallbackCalls !== 1 ||
      qualityFallbackFixture.provider !== "MyMemory" ||
      qualityFallbackFixture.acceptedText.length < 90 ||
      !isNarrativeArabicPlot(qualityFallbackFixture.acceptedText) ||
      qualityFallbackFixture.charsUsed !== 234) {
    throw new Error("MyMemory quality fallback failed to replace an invalid Google Arabic translation.");
  }

  let explicitEnglishCalls = 0;
  let explicitEnglishMemoryCalls = 0;
  const explicitEnglishFallbackFixture = await translatePlotWithQualityFallback(
    "A young teacher moves to a coastal town and discovers a mystery.",
    async () => ({
      text: "هذه ترجمة عربية ركيكة لا تشرح حكاية العمل أو الشخصيات أو الصراع الذي يحرك الأحداث.",
      provider: "Google Translate",
      charsUsed: 0
    }),
    async () => {
      explicitEnglishMemoryCalls++;
      return { text: "نص عربي لا يجتاز شروط السرد.", provider: "MyMemory", charsUsed: 180 };
    },
    {
      officialSource: true,
      explicitEnglishTranslator: async () => {
        explicitEnglishCalls++;
        return {
          text: qualityFallbackArabic,
          provider: "Google Translate (explicit English)",
          charsUsed: 0
        };
      }
    }
  );
  if (explicitEnglishCalls !== 1 ||
      explicitEnglishMemoryCalls !== 0 ||
      explicitEnglishFallbackFixture.provider !== "Google Translate (explicit English)" ||
      !isNarrativeOfficialArabicTranslation(explicitEnglishFallbackFixture.acceptedText) ||
      explicitEnglishFallbackFixture.explicitEnglishFallbackAccepted !== true ||
      explicitEnglishFallbackFixture.charsUsed !== 0) {
    throw new Error("The explicit-English official translation fallback failed its strict Arabic narrative gate.");
  }
  let nullAutoTranslationExplicitCalls = 0;
  const nullAutoTranslationRecoveryFixture = await translatePlotWithQualityFallback(
    "A verified English premise.",
    async () => null,
    async () => null,
    {
      officialSource: true,
      explicitEnglishTranslator: async () => {
        nullAutoTranslationExplicitCalls++;
        return {
          text: qualityFallbackArabic,
          provider: "Google Translate (explicit English)",
          charsUsed: 0
        };
      }
    }
  );
  if (nullAutoTranslationExplicitCalls !== 1 ||
      nullAutoTranslationRecoveryFixture.provider !== "Google Translate (explicit English)" ||
      nullAutoTranslationRecoveryFixture.acceptedText !== qualityFallbackArabic ||
      nullAutoTranslationRecoveryFixture.explicitEnglishFallbackAccepted !== true) {
    throw new Error("A failed/null autodetect translation must still trigger the explicit-English official-source retry.");
  }




  const savedOfficialSourceReuseFixture = collectSavedOfficialStorySiteCandidates(
    { title: "Fixture Work", year: 2020, kind: "movie" },
    { storyAudit: { inspectedSources: [
      {
        source: "Netflix", outcome: "verified-official-premise",
        discoverySource: "Official-source web search",
        url: "https://www.netflix.com/title/1025140"
      },
      {
        source: "spaced-out.org.uk", outcome: "official-page-and-reader-unavailable",
        discoverySource: "Wikidata work official website",
        url: "https://www.spaced-out.org.uk/"
      },
      {
        source: "Wikipedia (Arabic)", outcome: "verified-arabic-narrative-candidate",
        url: "https://ar.wikipedia.org/wiki/Fixture"
      },
      {
        source: "TMDB", outcome: "narrative-candidate",
        url: "https://www.themoviedb.org/movie/12345"
      }
    ] } }
  );
  if (savedOfficialSourceReuseFixture.length !== 2 ||
      !savedOfficialSourceReuseFixture.some(item => item.url === "https://www.netflix.com/title/1025140") ||
      !savedOfficialSourceReuseFixture.some(item => item.url === "https://www.spaced-out.org.uk/")) {
    throw new Error("Saved official-source reuse must retain trusted studio URLs and previously identity-linked official URLs while excluding aggregators.");
  }

  const skippedOfficialReaderRetryFixture = collectSkippedOfficialReaderRetryCandidates(
    { title: "Fixture Work", year: 2020, kind: "movie" },
    { storyAudit: { inspectedSources: [
      {
        source: "Netflix",
        outcome: "official-reader-skipped-by-per-work-budget",
        discoverySource: "Official-source web search",
        url: "https://www.netflix.com/title/1025140"
      },
      {
        source: "Wikipedia",
        outcome: "official-reader-skipped-by-per-work-budget",
        discoverySource: "Official-source web search",
        url: "https://en.wikipedia.org/wiki/Fixture"
      },
      {
        source: "Untrusted",
        outcome: "official-reader-skipped-by-per-work-budget",
        url: "https://untrusted.example/fixture"
      }
    ] } }
  );
  if (skippedOfficialReaderRetryFixture.length !== 1 ||
      skippedOfficialReaderRetryFixture[0].url !== "https://www.netflix.com/title/1025140") {
    throw new Error("Reader recovery must retry only unique, HTTPS, trusted official URLs previously skipped by the reader budget.");
  }

  const studioStyleOfficialTranslationFixture =
    "بينما تكافح شركات الإنتاج لإنتاج أفلام تجذب الجمهور، يحاول رئيس استوديو جديد وفريقه الحفاظ على مكانتهم وسط منافسة شرسة، ويتعاملون مع مخرجين وممثلين وضغوط تجارية في هوليوود.";
  if (!isNarrativeOfficialArabicTranslation(studioStyleOfficialTranslationFixture)) {
    throw new Error("Official Arabic premise with natural struggle/workplace verbs should pass the verified-translation gate.");
  }
  const officialMetadataFixture =
    "المسلسل من إنتاج شركة أمريكية، وعُرض لأول مرة عام 2023، وحصل على جوائز وترشيحات عديدة من النقاد.";
  if (isNarrativeOfficialArabicTranslation(officialMetadataFixture)) {
    throw new Error("Official translation gate must still reject release and awards metadata.");
  }



  let skippedFallbackCalls = 0;
  const acceptedGoogleFixture = await translatePlotWithQualityFallback(
    "A verified English premise.",
    async () => ({ text: qualityFallbackArabic, provider: "Google Translate", charsUsed: 0 }),
    async () => {
      skippedFallbackCalls++;
      return { text: qualityFallbackArabic, provider: "MyMemory", charsUsed: 234 };
    }
  );
  if (skippedFallbackCalls !== 0 ||
      acceptedGoogleFixture.provider !== "Google Translate" ||
      acceptedGoogleFixture.acceptedText !== qualityFallbackArabic ||
      acceptedGoogleFixture.charsUsed !== 0) {
    throw new Error("A passing Google Arabic translation should not consume the MyMemory fallback budget.");
  }

  let failedFallbackCalls = 0;
  const rejectedFallbackFixture = await translatePlotWithQualityFallback(
    "A verified English premise.",
    async () => ({
      text: "هذه ترجمة عربية ركيكة لا تشرح حكاية العمل أو الشخصيات أو الصراع الذي يحرك الأحداث.",
      provider: "Google Translate",
      charsUsed: 0
    }),
    async () => {
      failedFallbackCalls++;
      return { text: "نص عربي لا يجتاز شروط السرد.", provider: "MyMemory", charsUsed: 180 };
    }
  );
  if (failedFallbackCalls !== 1 ||
      rejectedFallbackFixture.provider !== "Google Translate" ||
      rejectedFallbackFixture.acceptedText ||
      rejectedFallbackFixture.charsUsed !== 180) {
    throw new Error("Rejected MyMemory retries must preserve quality rejection and record consumed characters.");
  }

  const imdbFixtureHtml = '<script type="application/ld+json">' + JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Movie",
    "url": "https://www.imdb.com/title/tt1798709/",
    "name": "Her",
    "datePublished": "2013-10-12",
    "duration": "PT2H6M",
    "director": [{ "@type": "Person", "name": "Spike Jonze" }],
    "actor": [
      { "@type": "Person", "name": "Joaquin Phoenix" },
      { "@type": "Person", "name": "Amy Adams" },
      { "@type": "Person", "name": "Scarlett Johansson" }
    ],
    "countryOfOrigin": { "@type": "Country", "name": "United States" },
    "inLanguage": "English",
    "productionCompany": [{ "@type": "Organization", "name": "Annapurna Pictures" }],
    "description": "A lonely man develops an unexpected relationship with an advanced operating system."
  }) + '</script>';
  const imdbFixture = parseImdbTitlePage(
    imdbFixtureHtml, herIdentity, "tt1798709", "https://www.imdb.com/title/tt1798709/"
  );
  if (!imdbFixture || imdbFixture.directors[0] !== "Spike Jonze" ||
      imdbFixture.cast.length !== 3 || imdbFixture.runtime !== "PT2H6M" ||
      imdbFixture.countries[0] !== "United States" ||
      imdbFixture.languages[0] !== "English" ||
      imdbFixture.productionCompanies[0] !== "Annapurna Pictures" ||
      !imdbFixture.description.includes("unexpected relationship") ||
      parseImdbTitlePage(imdbFixtureHtml, herIdentity, "tt0000000", "https://www.imdb.com/title/tt0000000/") ||
      parseImdbTitlePage(imdbFixtureHtml, { ...herIdentity, year: 2014 }, "tt1798709", "https://www.imdb.com/title/tt1798709/")) {
    throw new Error("IMDb JSON-LD metadata parser or exact work-identity checks failed.");
  }
  const officialPageFixtureHtml = '<title>Her | Official Site</title>' +
    '<meta property="og:title" content="Her | Official Site">' +
    '<meta property="og:description" content="The story follows a lonely man who develops an unexpected relationship with an advanced operating system while searching for a new connection in a changing city.">' +
    '<script type="application/ld+json">' + JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Movie",
      "url": "https://www.netflix.com/title/999999",
      "sameAs": ["https://www.imdb.com/title/tt1798709/"],
      "name": "Her",
      "datePublished": "2013-10-12",
      "description": "The story follows a lonely man who develops an unexpected relationship with an advanced operating system while searching for a new connection in a changing city."
    }) + '</script>';
  const officialPageFixture = parseOfficialSynopsisPage(
    officialPageFixtureHtml, herIdentity, "tt1798709",
    "https://www.netflix.com/title/999999", "TMDB official homepage"
  );
  const rejectedOfficialHost = parseOfficialSynopsisPage(
    officialPageFixtureHtml, herIdentity, "tt1798709",
    "https://untrusted.example/her", "TMDB official homepage"
  );
  const rejectedOfficialTitle = parseOfficialSynopsisPage(
    officialPageFixtureHtml.replace('"name":"Her"', '"name":"Different Work"')
      .replace('"sameAs":["https://www.imdb.com/title/tt1798709/"],', '')
      .replace('<title>Her | Official Site</title>', '<title>Different Work | Official Site</title>')
      .replace('content="Her | Official Site"', 'content="Different Work | Official Site"'),
    herIdentity, "tt1798709", "https://www.netflix.com/title/999999"
  );
  const rejectedOfficialYear = parseOfficialSynopsisPage(
    officialPageFixtureHtml.replace("2013-10-12", "2014-01-10"),
    herIdentity, "tt1798709", "https://www.netflix.com/title/999999"
  );
  const rejectedOfficialImdbIdentity = parseOfficialSynopsisPage(
    officialPageFixtureHtml.replaceAll("tt1798709", "tt0000002"),
    herIdentity, "tt1798709", "https://www.netflix.com/title/999999"
  );
  const rejectedOfficialType = parseOfficialSynopsisPage(
    officialPageFixtureHtml.replace('"@type":"Movie"', '"@type":"TVSeries"'),
    herIdentity, "tt1798709", "https://www.netflix.com/title/999999"
  );
  if (!officialPageFixture || officialPageFixture.source !== "Netflix" ||
      !officialPageFixture.english?.includes("lonely man") ||
      !isNarrativePlot(officialPageFixture.english) ||
      rejectedOfficialHost || rejectedOfficialTitle || rejectedOfficialYear ||
      rejectedOfficialImdbIdentity || rejectedOfficialType ||
      !isTrustedOfficialStoryUrl("https://press.hulu.com/shows/example/") ||
      isTrustedOfficialStoryUrl("https://example.com/her")) {
    throw new Error("Official-source story parsing must verify the publisher domain, work title, IMDb identity, year, type and safe narrative premise.");
  }
  const officialSiteDiscoveryFixture = collectOfficialStorySiteCandidates(
    herIdentity,
    { detail: { homepage: "https://www.netflix.com/title/999999" } },
    { show: { officialSite: "https://untrusted.example/series" } },
    { officialSites: ["https://www.sonypictures.com/movies/her", "https://untrusted.example/alias"] }
  );
  if (officialSiteDiscoveryFixture.length !== 2 ||
      officialSiteDiscoveryFixture[0].discoverySource !== "IMDb official-sites link" ||
      officialSiteDiscoveryFixture[1].discoverySource !== "TMDB official homepage") {
    throw new Error("Official-source discovery must prioritize title-specific IMDb official-sites links before generic TMDB homepages.");
  }
  const officialAboveEditorialSelectionFixture = choosePlot(
    herIdentity,
    { candidates: [
      {
        english: "A young woman returns to her hometown and is forced to confront a family mystery while trying to save the place where she grew up. Her search draws her into the lives of neighbours who know more than they are willing to admit.",
        source: "Netflix",
        url: "https://www.netflix.com/title/80100172",
        official: true,
        editorial: false,
        discoverySource: "Wikidata work official website"
      },
      {
        english: "An extensive institutional catalogue describes a young woman who returns to her hometown after many years away. As she tries to preserve the old family home, she meets former neighbours and begins to investigate a long-running mystery that connects several generations of the community. The story explores the personal consequences of displacement, secrecy, loyalty and the changing character of a small town, bringing together different perspectives on family, memory and belonging.",
        source: "BFI",
        url: "https://www.bfi.org.uk/films/example",
        official: false,
        editorial: true,
        discoverySource: "Institutional archive search"
      }
    ] },
    null, null, null, null
  );
  const officialAboveEditorialSelectionAccepted =
    officialAboveEditorialSelectionFixture.candidate?.source === "Netflix" &&
    officialAboveEditorialSelectionFixture.candidates[0]?.official === true &&
    officialAboveEditorialSelectionFixture.candidates[1]?.editorial === true;
  const officialFirstSelectionFixture = choosePlot(
    herIdentity,
    { candidates: [officialPageFixture], inspected: [{ source: "Netflix", outcome: "verified-official-premise" }] },
    { meta: { description: "A generic synopsis from a reference catalog." }, url: "https://example.com/reference" },
    null,
    null,
    { description: "A reference-database synopsis.", url: "https://www.imdb.com/title/tt1798709/" }
  );
  if (!officialAboveEditorialSelectionAccepted) {
    throw new Error("Rights-holder synopsis must outrank a longer institutional archive synopsis: " +
      JSON.stringify(officialAboveEditorialSelectionFixture));
  }
  if (officialFirstSelectionFixture.candidate?.source !== "Netflix" ||
      officialFirstSelectionFixture.candidates[0]?.official !== true) {
    throw new Error("An identity-verified original studio/platform premise must rank before IMDb and reference aggregators.");
  }
  const conflictingIdentity = { ...herIdentity, imdb_id: "tt0000002" };
  if (savedImdbId(conflictingIdentity, null) !== "") {
    throw new Error("Conflicting source and poster IMDb IDs must fail closed.");
  }
  if (verifiedCinemetaIdentity({ id: "tt0000002" }, "tt1798709") !== null ||
      verifiedCinemetaIdentity({ id: "tt1798709" }, "tt1798709")?.id !== "tt1798709") {
    throw new Error("Cinemeta metadata must not override a trusted poster-manifest IMDb identity.");
  }
  const conflictingCache = {
    title: "her", year: 2013, kind: "movie",
    awards: { imdbId: "tt0000003" }
  };
  if (savedImdbId(herIdentity, conflictingCache) !== "") {
    throw new Error("A same-work cached IMDb ID that conflicts with the poster manifest must fail closed.");
  }

  const mergeFixture = mergeDetailsFields([
    { label: "المخرجون", value: "New Director" },
    { label: "أبرز الممثلين", value: "New Cast" },
    { label: "المدة / متوسط مدة الحلقة", value: "126 دقيقة" },
    { label: "بلد الإنتاج / المنشأ", value: "United States" },
    { label: "اللغة الأصلية", value: "English" },
    { label: "مصادر التفاصيل", value: "TMDB / IMDb ID · Wikidata" }
  ], [
    { label: "المخرجون", value: "Original Director" },
    { label: "أبرز الممثلين", value: "غير متاح في المصدر حاليًا" },
    { label: "المدة / متوسط مدة الحلقة", value: "119 دقيقة" },
    { label: "بلد الإنتاج / المنشأ", value: "Original Country" },
    { label: "ملاحظة تحريرية أصلية", value: "Preserve this note" },
    { label: "مصادر التفاصيل", value: "Original source" }
  ]);
  const mergedValue = label => mergeFixture.find(field => field.label === label)?.value || "";
  if (mergedValue("المخرجون") !== "New Director، Original Director" ||
      mergedValue("أبرز الممثلين") !== "New Cast" ||
      mergedValue("المدة / متوسط مدة الحلقة") !== "119 دقيقة" ||
      mergedValue("بلد الإنتاج / المنشأ") !== "Original Country" ||
      mergedValue("ملاحظة تحريرية أصلية") !== "Preserve this note" ||
      !mergedValue("مصادر التفاصيل").includes("Original source") ||
      !mergedValue("مصادر التفاصيل").includes("TMDB / IMDb ID")) {
    throw new Error("Missing-only detail merge overwrote a populated value or failed to fill a gap: " +
      JSON.stringify(mergeFixture));
  }
  if (!tmdbCandidateMatches({ title: "Her", original_title: "Her", release_date: "2013-12-18" }, herIdentity) ||
      tmdbCandidateMatches({ title: "Her", original_title: "Her", release_date: "2014-01-10" }, herIdentity) ||
      tmdbCandidateMatches({ title: "Her 2", original_title: "Her 2", release_date: "2013-12-18" }, herIdentity)) {
    throw new Error("TMDB exact title/year matching must reject mismatched work identities.");
  }
  if (displayLanguage("en") !== "English" ||
      !/United States/i.test(displayCountry("US")) ||
      !/Korea/i.test(displayCountry("KR"))) {
    throw new Error("ISO language/country codes must be normalized to readable names.");
  }

  const oscarGuideSource = await readFile(path.join(ROOT, "src/components/OscarCategoryGuide.svelte"), "utf8");
  if (oscarGuideSource.includes("category.latestWinner") ||
      oscarGuideSource.includes("OSCAR_LATEST_CEREMONY") ||
      oscarGuideSource.includes("oscar-guide-latest")) {
    throw new Error("Work-specific Oscar guide must not mix global ceremony winners into the open title.");
  }
  const synopsisDialogSource = await readFile(path.join(ROOT, "src/components/SynopsisDialog.svelte"), "utf8");
  if (!synopsisDialogSource.includes("awardsIdentityVerified") ||
      !synopsisDialogSource.includes("awardsIdentityMismatch")) {
    throw new Error("Synopsis dialog is missing the award-to-work identity guard.");
  }

  const identityRecordFixture = { title: "Fixture Awards Film", year: 2020, kind: "movie" };
  const sameWorkCacheFixture = {
    title: "fixture awards film", year: 2020, kind: "movie",
    awards: { imdbId: "tt1234567" },
    plot: { workId: "tt1234567" },
    details: { fields: [{ label: "معرّف IMDb", value: "tt1234567" }] }
  };
  const wrongWorkCacheFixture = {
    title: "Different Film", year: 2020, kind: "movie",
    awards: { imdbId: "tt7654321" },
    plot: { workId: "tt7654321" },
    details: { fields: [{ label: "معرّف IMDb", value: "tt7654321" }] }
  };
  const conflictingCacheFixture = {
    title: "fixture awards film", year: 2020, kind: "movie",
    awards: { imdbId: "tt1234567" },
    plot: { workId: "tt7654321" },
    details: { fields: [{ label: "معرّف IMDb", value: "tt1234567" }] }
  };
  if (savedImdbId(identityRecordFixture, sameWorkCacheFixture) !== "tt1234567" ||
      savedImdbId(identityRecordFixture, wrongWorkCacheFixture) !== "" ||
      savedImdbId(identityRecordFixture, conflictingCacheFixture) !== "" ||
      awardsBelongToRecord(identityRecordFixture, wrongWorkCacheFixture, wrongWorkCacheFixture.awards) ||
      awardEntryPatch(identityRecordFixture, wrongWorkCacheFixture, null).awards !== undefined) {
    throw new Error("Cached award work-identity guard failed.");
  }
  const fixture = makeAwardsSummary({
    work: { title: "Fixture Awards Film", release_year: 2020 },
    recognition: { units: [
      { id: "g-1", status: "win", org_id: "oscars", event: { event_year: 2021 }, category: { name_exact: "BEST PICTURE" } },
      { id: "g-2", status: "nomination", org_id: "oscars", event: { event_year: 2021 }, category: { name_exact: "BEST DIRECTOR" } },
      { id: "g-3", status: "nomination", org_id: "oscars", event: { event_year: 2021 }, category: { name_exact: "BEST EDITING" } },
      { id: "g-7", status: "award", org_id: "oscars", event: { event_year: 2021 }, category: { name_exact: "SCIENTIFIC AND TECHNICAL AWARD" } },
      { id: "g-4", status: "award", org_id: "cannes", event: { event_year: 2020 }, category: { name_exact: "PALME D'OR" } },
      { id: "g-5", status: "nomination", org_id: "cannes", event: { event_year: 2020 }, category: { name_exact: "CAMERA D'OR" } },
      { id: "g-6", status: "selection", org_id: "cannes", event: { event_year: 2020 }, section: { name: "Official Selection" } }
    ] }
  }, { title: "Fixture Awards Film", year: 2020, imdb_id: "tt1234567" }, "fixture-film");
  if (!fixture || fixture.oscars.wins !== 1 || fixture.oscars.specialAwards !== 1 ||
      fixture.oscars.nominations !== 3 || fixture.other.wins !== 1 ||
      fixture.other.status !== "available" || fixture.other.nominations !== 1 || fixture.other.items.length !== 2) {
    throw new Error("Award summary check failed: " + JSON.stringify(fixture));
  }
  const oscarBaseFixture = makeOscarBaseSummary({
    id: 77,
    title: "Fixture Awards Film",
    imdb_id: "tt1234567",
    release_date: "2020-10-01",
    nominations: [
      { id: 1, ceremony_id: 93, ceremony_year: 2021, category_id: 1, category: "Best Picture", winner: true, nominee_id: 10 },
      { id: 2, ceremony_id: 93, ceremony_year: 2021, category_id: 1, category: "Best Picture", winner: true, nominee_id: 11 },
      { id: 3, ceremony_id: 93, ceremony_year: 2021, category_id: 2, category: "Best Director", winner: false, nominee_id: 12 }
    ]
  }, { title: "Fixture Awards Film", year: 2020, imdb_id: "tt1234567" });
  if (!oscarBaseFixture || oscarBaseFixture.wins !== 1 || oscarBaseFixture.nominations !== 2 ||
      oscarBaseFixture.items?.length !== 2 || !oscarBaseFixture.items.some(item => /Best Picture/i.test(item.category))) {
    throw new Error("OscarBase official nomination de-duplication check failed: " + JSON.stringify(oscarBaseFixture));
  }
  const narrativeFixtures = [
    "Vikings transports us to a world of brutal warfare and fierce rivalries, where a young farmer dreams of exploring and raiding distant shores.",
    "After a violent attack, a former boxer assumes the identity of a sheriff and tries to build a new life in a small town, as he faces threats from people who know his criminal past.",
    "The series follows a group of friends whose adventures unfold as they confront danger and protect their families, while their choices test the friendships that hold them together."
  ];
  if (narrativeFixtures.some(value => !isNarrativePlot(value))) {
    throw new Error("Expanded narrative signals rejected a valid story premise.");
  }
  const alternatePlotCandidatesFixture = choosePlot(
    { title: "Fixture Story", year: 2020, kind: "movie" },
    { candidates: [], inspected: [] },
    { meta: { description: narrativeFixtures[0] }, url: "https://example.com/cinemeta" },
    { show: { summary: narrativeFixtures[1] }, url: "https://example.com/tvmaze" },
    { detail: { overview: narrativeFixtures[2] }, url: "https://example.com/tmdb" },
    null
  );
  if (alternatePlotCandidatesFixture.candidates?.length !== 3 ||
      alternatePlotCandidatesFixture.candidate?.source !== "TMDB" ||
      alternatePlotCandidatesFixture.candidates.map(item => item.source).join("|") !== "TMDB|TVmaze|Cinemeta") {
    throw new Error("All validated fallback narrative providers must be retained after original official-source priority.");
  }
  const curatedStoryFixtures = CURATED_OFFICIAL_STORIES.map(item =>
    getCuratedOfficialStory({ title: item.titles[0], year: item.year, kind: item.kind }, item.imdbId)
  );
  const arabicNarrativeFixtures = [
    "ريكس وساسكيا زوجان شابان يقضيان إجازة عندما يتوقفان عند محطة خدمة مزدحمة ويتم اختطاف ساسكيا. وبعد مرور ثلاث سنوات دون العثور عليها، يبدأ ريكس في تلقي رسائل من الخاطف تقوده إلى محاولة كشف ما حدث.",
    "تدور أحداث المسلسل حول زوجين من جواسيس الاتحاد السوفيتي يعيشان متخفيين في إحدى ضواحي واشنطن خلال الحرب الباردة. وبينما يتظاهران بأنهما أسرة أمريكية عادية، يحاولان تنفيذ مهامهما السرية وإخفاء هويتهما عن الجيران وأطفالهما.",
    "عندما تُعثر الشرطة على جثة فوق جسر يربط بلدين، تتعقد القضية وتتجاوز الحدود المحلية. تضطر محققة من أحد البلدين إلى التعاون مع شريك من البلد الآخر، ويبدأ الاثنان تحقيقًا مشتركًا لكشف الجريمة وتعقب المسؤول عنها.",
    "يسيطر أب على حياة أبنائه الثلاثة البالغين، فيحبسهم داخل مجمع العائلة ويمنعهم من مغادرته أو معرفة العالم الخارجي. ومع فرضه قواعد غريبة على حياتهم، يحاول الأبناء فهم حدود الواقع الذي نشأوا فيه ومواجهة القيود التي تحاصرهم."
  ];
  if (arabicNarrativeFixtures.some(value => !isNarrativeArabicPlot(value))) {
    throw new Error("Expanded Arabic narrative signals rejected a valid, spoiler-free premise.");
  }
  const disneyMarketingEnglishFixture = removeNonPlotSentences(
    "ON BLU-RAY, DVD & DIGITAL NOW STREAMING ON DISNEY+ Action, Adventure, Coming of Age, Drama, Family, Live Action, Musical Disney’s film journeys to the African savanna where a future king is born. Watch trailers and learn more."
  );
  if (/blu[ -]?ray|\bdvd\b|disney\+|action, adventure|watch trailers|learn more/i.test(disneyMarketingEnglishFixture) ||
      !/^Disney’s film journeys/i.test(disneyMarketingEnglishFixture)) {
    throw new Error("Disney format/genre preamble and trailer CTA were not removed cleanly: " + disneyMarketingEnglishFixture);
  }
  const disneyMarketingArabicFixture = removeNonPlotSentences(
    "يتم الآن بث أقراص Blu-RAY وDVD وDigital على DISNEY+ Disney تقدم Pixar بكل فخر القصة المضحكة لكيفية لقاء وحشين غير متطابقين وأصبحا صديقين مدى الحياة. شاهد المقطورات وتعرف على المزيد.",
    "ar"
  );
  if (/blu[ -]?ray|\bdvd\b|\bdigital\b|disney\+|شاهد المقطورات|تعرف على المزيد/i.test(disneyMarketingArabicFixture) ||
      !/Disney\s+تقدم/i.test(disneyMarketingArabicFixture)) {
    throw new Error("Arabic Disney format preamble and CTA were not removed cleanly: " + disneyMarketingArabicFixture);
  }
  const repeatedPremiseSentence = "تدور أحداث الفيلم حول شقيقين يواجهان خطرًا غير متوقع. تدور أحداث الفيلم حول شقيقين يواجهان خطرًا غير متوقع. ويحاولان العثور على طريق للنجاة.";
  const deduplicatedPremise = removeNonPlotSentences(repeatedPremiseSentence, "ar");
  if ((deduplicatedPremise.match(/تدور أحداث الفيلم حول شقيقين/g) || []).length !== 1) {
    throw new Error("Exact repeated official synopsis sentence was not deduplicated.");
  }
  if (!isSeasonScopedOfficialSeriesPage(
        { kind: "series" }, "Watch Deadloch Season 2 | Prime Video",
        "https://www.primevideo.com/detail/0T05WJG92911EXADKNJJM69PG0/"
      ) ||
      isSeasonScopedOfficialSeriesPage(
        { kind: "series" }, "Deadloch | Prime Video",
        "https://www.primevideo.com/detail/0PSWNKLZU06NCWW1V2J4CVRBI5"
      ) ||
      isSeasonScopedOfficialSeriesPage({ kind: "movie" }, "Some Movie Season 2", "https://example.com/season-2")) {
    throw new Error("Season-specific series-page identity guard failed.");
  }
  const lionKingCuratedFixture = getCuratedOfficialStory(
    { title: "The Lion King", year: 2019, kind: "movie" }, "tt6105098"
  );
  const deadlochCuratedFixture = getCuratedOfficialStory(
    { title: "Deadloch", year: 2023, kind: "series" }, "tt14671678"
  );
  if (lionKingCuratedFixture?.sourceUrl !== "https://movies.disney.com/the-lion-king-2019" ||
      deadlochCuratedFixture?.sourceUrl !== "https://www.primevideo.com/detail/0PSWNKLZU06NCWW1V2J4CVRBI5" ||
      !lionKingCuratedFixture || !deadlochCuratedFixture ||
      !isNarrativeArabicPlot(lionKingCuratedFixture.text) ||
      !isNarrativeArabicPlot(deadlochCuratedFixture.text)) {
    throw new Error("Corrected Disney/Deadloch identity-bound official synopsis fixtures failed.");
  }
  const evilDeadBurnOfficialFixture = getCuratedOfficialStory(
    { title: "Evil Dead Burn", year: 2026, kind: "movie" }, "tt31170389"
  );
  const readyOrNotOfficialFixture = getCuratedOfficialStory(
    { title: "Ready or Not 2: Here I Come", year: 2026, kind: "movie" }, "tt33978029"
  );
  const evilDeadBurnAliasOfficialFixture = getCuratedOfficialStory({
    title: "Ashes Under the Sun",
    titleAliases: ["Evil Dead Burn"],
    year: 2026,
    kind: "movie"
  }, "tt31170389");
  const evilDeadBurnAliasWithoutIdFixture = getCuratedOfficialStory({
    title: "Ashes Under the Sun",
    titleAliases: ["Evil Dead Burn"],
    year: 2026,
    kind: "movie"
  }, "");
  const evilDeadBurnAliasWrongIdFixture = getCuratedOfficialStory({
    title: "Ashes Under the Sun",
    titleAliases: ["Evil Dead Burn"],
    year: 2026,
    kind: "movie"
  }, "tt9999999");
  const bodyguardAliasOfficialFixture = getCuratedOfficialStory({
    title: "Body Guard",
    titleAliases: ["Bodyguard"],
    year: 2018,
    kind: "series"
  }, "tt7493974");
  const bodyguardAliasWithoutIdFixture = getCuratedOfficialStory({
    title: "Body Guard",
    titleAliases: ["Bodyguard"],
    year: 2018,
    kind: "series"
  }, "");
  const bodyguardAliasWrongIdFixture = getCuratedOfficialStory({
    title: "Body Guard",
    titleAliases: ["Bodyguard"],
    year: 2018,
    kind: "series"
  }, "tt9999999");
  const signatureWithoutAliases = signature({
    title: "Ready or Not 2: Here I Come", year: 2026, kind: "movie", imdb_id: "tt33978029"
  });
  const signatureWithAliases = signature({
    title: "Ready or Not 2: Here I Come", titleAliases: ["Ready or Not: Here I Come"],
    year: 2026, kind: "movie", imdb_id: "tt33978029"
  });
  const signatureWithReorderedAliases = signature({
    title: "Ready or Not 2: Here I Come", titleAliases: ["Ready or Not: Here I Come", "Another Alias"],
    year: 2026, kind: "movie", imdb_id: "tt33978029"
  });
  const signatureWithSortedAliases = signature({
    title: "Ready or Not 2: Here I Come", titleAliases: ["Another Alias", "Ready or Not: Here I Come"],
    year: 2026, kind: "movie", imdb_id: "tt33978029"
  });
  if (evilDeadBurnOfficialFixture?.source !== "Apple TV" ||
      evilDeadBurnOfficialFixture?.sourceUrl !== "https://tv.apple.com/eg/movie/evil-dead-burn/umc.cmc.5jxgo2xoyac10ub0zhixx3y4k?l=ar" ||
      readyOrNotOfficialFixture?.source !== "Searchlight Pictures" ||
      readyOrNotOfficialFixture?.sourceUrl !== "https://www.searchlightpictures.com/ready-or-not-2-here-i-come" ||
      evilDeadBurnAliasOfficialFixture?.source !== "Apple TV" ||
      evilDeadBurnAliasOfficialFixture?.expectedImdbId !== "tt31170389" ||
      evilDeadBurnAliasWithoutIdFixture || evilDeadBurnAliasWrongIdFixture ||
      bodyguardAliasOfficialFixture?.source !== "World Productions" ||
      bodyguardAliasOfficialFixture?.expectedImdbId !== "tt7493974" ||
      bodyguardAliasWithoutIdFixture || bodyguardAliasWrongIdFixture ||
      signatureWithoutAliases === signatureWithAliases ||
      signatureWithReorderedAliases !== signatureWithSortedAliases) {
    throw new Error("Recent additions must use their identity-matched original Apple TV and Searchlight Pictures story sources.");
  }
  const curatedStoryFailures = CURATED_OFFICIAL_STORIES.flatMap((item, index) => {
    const result = curatedStoryFixtures[index];
    const issues = [];
    if (!result) issues.push("rejected-by-narrative-or-identity-gate");
    if (result && result.text.length < 120) issues.push("text-too-short:" + result.text.length);
    if (result && !isNarrativeArabicPlot(result.text)) issues.push("narrative-gate-failed");
    if (result && !String(result.sourceUrl || "").startsWith("https://")) issues.push("source-url-invalid");
    return issues.length ? [{ title: item.titles[0], year: item.year, kind: item.kind, issues }] : [];
  });
  const mismatchChecks = {
    wrongYearAccepted: !!getCuratedOfficialStory({ title: "The Blue Caftan", year: 2023, kind: "movie" }, "tt17679584"),
    wrongTypeAccepted: !!getCuratedOfficialStory({ title: "The Blue Caftan", year: 2022, kind: "series" }, "tt17679584"),
    wrongImdbAccepted: !!getCuratedOfficialStory({ title: "Monster: The Jeffrey Dahmer Story", year: 2022, kind: "series" }, "tt9999999"),
    wrongMicmacsImdbAccepted: !!getCuratedOfficialStory({ title: "Micmacs", year: 2009, kind: "movie" }, "tt0000001")
  };
  const minimumCuratedStoryFixtures = 76;
  if (curatedStoryFixtures.length < minimumCuratedStoryFixtures || curatedStoryFailures.length ||
      Object.values(mismatchChecks).some(Boolean)) {
    throw new Error("Curated official synopsis fallbacks failed: " +
      JSON.stringify({ expectedAtLeast: minimumCuratedStoryFixtures, actual: curatedStoryFixtures.length, curatedStoryFailures, mismatchChecks }));
  }
  const peopleMergeFixture = mergePeople(
    ["Joaquin Phoenix", "Scarlett Johansson"],
    [{ name: "Amy Adams" }, "Joaquin Phoenix"],
    "Rooney Mara, Chris Pratt"
  );
  if (peopleMergeFixture !== "Joaquin Phoenix، Scarlett Johansson، Amy Adams، Rooney Mara، Chris Pratt") {
    throw new Error("Cross-provider credit merge did not deduplicate and preserve provider order: " + peopleMergeFixture);
  }
  const weakCreditsFixture = {
    details: { fields: [
      { label: "أبرز الممثلين", value: "Lead One، Lead Two" },
      { label: "المخرجون", value: "Director One" },
      { label: "عدد المواسم", value: "6" }
    ] }
  };
  const intentionalSilentFixture = {
    details: { fields: [
      { label: "أبرز الممثلين", value: "لا يوجد طاقم تمثيل صوتي تقليدي؛ الفيلم بلا حوار" },
      { label: "المخرجون", value: "Gints Zilbalodis" },
      { label: "عدد المواسم", value: "لا ينطبق على الأفلام" }
    ] }
  };
  if (!hasWeakCreditDetails({ kind: "series" }, weakCreditsFixture) ||
      hasWeakCreditDetails({ kind: "movie" }, intentionalSilentFixture)) {
    throw new Error("Thin-credit refresh incorrectly classified a weak series or a silent film.");
  }
  const arabicStoryFixture = "تدور الأحداث حول عائلة تواجه سلسلة من التحديات في مدينة صغيرة، حيث يحاول أفرادها حماية بعضهم البعض وكشف الأسرار التي تهدد حياتهم ومستقبلهم، بينما تتشابك علاقاتهم وتزداد الصراعات بينهم مع مرور الوقت.";
  if (!isNarrativeArabicPlot(arabicStoryFixture) ||
      isNarrativeArabicPlot("ولد الممثل في مدينة صغيرة وبدأ مسيرته الفنية في سن مبكرة.")) {
    throw new Error("Arabic narrative validation accepted biography text or rejected a valid synopsis.");
  }
  const reviewFixtureRecord = { title: "Fixture Story", year: 2020, kind: "movie" };
  const wikiMarkedFixture = { plot: { ...verifiedStoryFixture.plot, text: "مؤامرة [عدل | تحرير المصدر] " + arabicStoryFixture } };
  const wikiEditVariants = [
    "القصة [ تعديل | تعديل المصدر ] " + arabicStoryFixture,
    "الفرضية [ تحرير | مصدر التحرير ] " + arabicStoryFixture,
    "ملخص المؤامرة [عدل | مصدر التحرير] " + arabicStoryFixture,
    "مؤامرة [عدل | " + arabicStoryFixture
  ];
  const cleanedWikiEditVariants = wikiEditVariants.map(text => sanitizeArabicPlotText(text, 950));
  const wikiEditVariantsClean = cleanedWikiEditVariants.every(text =>
    text.length >= 120 &&
    isNarrativeArabicPlot(text) &&
    !/\[\s*(?:تعديل|عدل|تحرير)|^(?:القصة|الفرضية|ملخص المؤامرة|مؤامرة)/iu.test(text)
  );
  const wikiEditVariantsDetected = wikiEditVariants.every(text =>
    storyQualityReviewIssues({ text }).includes("wiki-edit-markup")
  );
  const summaryHeadingDetected = storyQualityReviewIssues({
    text: "ملخص المؤامرة [عدل | مصدر التحرير] " + arabicStoryFixture
  }).includes("section-heading-or-encyclopedia-lead");
  const shortWikiReviewFixture = repairLegacyStory({
    ...wikiMarkedFixture.plot,
    text: "القصة [ تعديل | تعديل المصدر ] بعد حادث خطير يواجه شاب مشكلة كبيرة."
  });
  const shortWikiReviewRetainedClean = shortWikiReviewFixture.qualityReviewRequired === true &&
    shortWikiReviewFixture.text.trim().length > 0 &&
    isQualityReviewStory({ plot: shortWikiReviewFixture }, reviewFixtureRecord) &&
    !/\[\s*(?:تعديل|عدل|تحرير)|^(?:القصة|الفرضية|مؤامرة)/iu.test(shortWikiReviewFixture.text);
  const citationArtifactText = arabicStoryFixture +
    " خطأ استشهاد: توجد علامات <ref group=lower-alpha> أو قوالب {{efn}} في هذه الصفحة، لكن المراجع لن تظهر بدون قالب {{reflist|group=lower-alpha}}.";
  const citationArtifactCleaned = sanitizeArabicPlotText(citationArtifactText, 950);
  const citationArtifactDetected = storyQualityReviewIssues({ text: citationArtifactText })
    .includes("source-reference-artifact");
  const citationArtifactRemoved = !/(?:خطأ استشهاد|<ref\b|\{\{\s*(?:efn|reflist|notelist)\b)/iu.test(citationArtifactCleaned);
  const shortFixture = { plot: { ...verifiedStoryFixture.plot, text: "يعود شاب إلى مدينته ليواجه تحديًا يغير حياته ويعيد علاقته بعائلته." } };
  const longFixture = { plot: { ...verifiedStoryFixture.plot, text: arabicStoryFixture.repeat(8) } };
  if (!storyQualityReviewIssues(wikiMarkedFixture.plot).includes("wiki-edit-markup") ||
      !wikiEditVariantsClean ||
      !wikiEditVariantsDetected ||
      !summaryHeadingDetected ||
      !shortWikiReviewRetainedClean ||
      !citationArtifactDetected ||
      !citationArtifactRemoved ||
      !storyQualityReviewIssues(shortFixture.plot).includes("short-premise") ||
      !storyQualityReviewIssues(longFixture.plot).includes("long-premise") ||
      isVerifiedStory(wikiMarkedFixture, reviewFixtureRecord) ||
      !isQualityReviewStory({ plot: { ...verifiedStoryFixture.plot, qualityReviewRequired: true } }, reviewFixtureRecord)) {
    throw new Error("Synopsis quality-review detection or non-destructive review status failed.");
  }
  const cleanedLegacyFixture = repairLegacyStory(wikiMarkedFixture.plot);
  if (cleanedLegacyFixture.qualityReviewRequired === true ||
      !isNarrativeArabicPlot(cleanedLegacyFixture.text) ||
      !isVerifiedStory({ plot: cleanedLegacyFixture }, reviewFixtureRecord)) {
    throw new Error("Legacy synopsis cleanup failed to preserve a safe, identity-bound premise.");
  }
  const arabicWikiFixture = parseVerifiedArabicWikipediaPage({
    title: "بيكي بلايندرز",
    pageprops: { wikibase_item: "Q14944179" },
    extract: arabicStoryFixture
  }, "Q14944179", "بيكي بلايندرز");
  if (!arabicWikiFixture || arabicWikiFixture.wikidataId !== "Q14944179" ||
      parseVerifiedArabicWikipediaPage({
        title: "بيكي بلايندرز",
        pageprops: { wikibase_item: "Q999999" },
        extract: arabicStoryFixture
      }, "Q14944179", "بيكي بلايندرز")) {
    throw new Error("Arabic Wikipedia story must pass exact Wikidata QID matching.");
  }
  const englishPlotFixture = "The story follows a young musician who returns to her coastal hometown after many years away to rebuild her relationship with family and friends. She works with local residents to protect their homes and preserve the neighborhood from a redevelopment project. Together they bring families and community groups into a campaign to protect the town they love.";
  if (!shouldTryWikipediaPlotSectionFallback(
        { english: englishPlotFixture, source: "Cinemeta" }, { title: "Fixture Film", qid: "Q12345" }) ||
      !shouldTryWikipediaPlotSectionFallback(
        { english: englishPlotFixture, source: "Wikipedia" }, { title: "Fixture Film", qid: "Q12345" }) ||
      shouldTryWikipediaPlotSectionFallback(
        { english: englishPlotFixture, source: "Wikipedia", section: "Plot" },
        { title: "Fixture Film", qid: "Q12345" }) ||
      shouldTryWikipediaPlotSectionFallback(
        { english: englishPlotFixture, source: "Cinemeta" }, null)) {
    throw new Error("Wikipedia plot-section retry must run only for a non-section candidate with a verified linked article.");
  }
  const rankedSections = selectWikipediaPlotSections([
    { line: "Production", number: "2", toclevel: 1 },
    { line: "Synopsis", number: "4", toclevel: 1 },
    { line: "Plot", number: "3", toclevel: 1 }
  ], "en");
  if (rankedSections[0]?.line !== "Plot" || rankedSections.length !== 2 ||
      selectWikipediaPlotSections([{ line: "Production", number: "1" }], "en").length !== 0) {
    throw new Error("Wikipedia plot-section discovery selected unrelated or lower-priority sections.");
  }
  const englishSectionCandidate = parseWikipediaPlotSectionCandidate({
    parse: { title: "Fixture Film", text: "<div><table><tr><td>Cast list</td></tr></table><p>" +
      englishPlotFixture + "</p><sup class='reference'>[1]</sup></div>" }
  }, "Fixture Film", { title: "Fixture Film", year: 2020, kind: "movie" },
  "Q12345", { line: "Plot", number: "3" }, "en");
  const arabicSectionCandidate = parseWikipediaPlotSectionCandidate({
    parse: { title: "فيلم تجريبي", text: "<p>" + arabicStoryFixture + "</p>" }
  }, "فيلم تجريبي", { title: "فيلم تجريبي", year: 2020, kind: "movie" },
  "Q12345", { line: "القصة", number: "2" }, "ar");
  if (!englishSectionCandidate || englishSectionCandidate.section !== "Plot" ||
      !isNarrativePlot(englishSectionCandidate.english) ||
      !arabicSectionCandidate || arabicSectionCandidate.section !== "القصة" ||
      !isNarrativeArabicPlot(arabicSectionCandidate.arabic) ||
      parseWikipediaPlotSectionCandidate({
        parse: { title: "Different Work", text: "<p>" + englishPlotFixture + "</p>" }
      }, "Fixture Film", { title: "Fixture Film", year: 2020, kind: "movie" },
      "Q12345", { line: "Plot", number: "3" }, "en")) {
    throw new Error("English/Arabic Wikipedia plot-section extraction or canonical page identity validation failed.");
  }
  const myMemoryFixture = parseMyMemoryTranslation({
    responseStatus: 200,
    responseData: { translatedText: arabicStoryFixture }
  });
  if (!myMemoryFixture || !isNarrativeArabicPlot(myMemoryFixture) ||
      parseMyMemoryTranslation({ responseStatus: 403, responseData: { translatedText: "رفض" } })) {
    throw new Error("MyMemory response parsing or Arabic story validation failed.");
  }
  const introAndPlotFixture = "هي فيلم درامي أمريكي من إخراج مخرج تجريبي. تدور أحداث الفيلم حول امرأة تحاول الوصول إلى منزلها.";
  const cleanedIntroFixture = removeNonPlotSentences(introAndPlotFixture, "ar");
  if (/^هي فيلم/.test(cleanedIntroFixture) || !cleanedIntroFixture.startsWith("تدور أحداث الفيلم")) {
    throw new Error("Encyclopedia-style opening sentence should be removed while preserving the actual plot.");
  }
  const storyMetadataFixtures = [
    "نال الفيلم عدة جوائز وترشيحات، وأشاد به النقاد.",
    "حقق الفيلم إيرادات كبيرة في شباك التذاكر، وتجاوزت إيراداته ميزانية الإنتاج.",
    "تلقى العمل مراجعات نقدية إيجابية من النقاد."
  ];
  if (storyMetadataFixtures.some(text =>
      !storyQualityReviewIssues({ text }).includes("box-office-awards-or-critics-metadata")) ||
      AR_STORY_METADATA_CUES.test("يتابع المسلسل شابًا يعود إلى مدينته ويحاول إصلاح علاقته بأسرته.") ||
      /مراجعات نقدية/.test(removeNonPlotSentences(
        "يتابع الفيلم عائلة تحاول النجاة من خطر يهدد منزلها. وقد تلقى الفيلم مراجعات نقدية إيجابية.", "ar"))) {
    throw new Error("Story quality checks must flag award/box-office/critics metadata without rejecting clean narrative text.");
  }
  const releaseMetadataFixture = "تدور أحداث الفيلم حول محقق يحاول الوصول إلى الحقيقة. عُرض الفيلم لأول مرة في مهرجان سينمائي، ثم صدر في دور العرض.";
  const cleanedReleaseMetadataFixture = removeNonPlotSentences(releaseMetadataFixture, "ar");
  if (!storyQualityReviewIssues({ text: "حقق الفيلم 23 مليون دولار في شباك التذاكر." })
        .includes("box-office-awards-or-critics-metadata") ||
      !storyQualityReviewIssues({ text: "تم عرض الفيلم لأول مرة في مهرجان دولي." })
        .includes("release-and-publication-metadata") ||
      !cleanedReleaseMetadataFixture.includes("يحاول الوصول إلى الحقيقة") ||
      /عُرض الفيلم لأول مرة|صدر في دور العرض/.test(cleanedReleaseMetadataFixture) ||
      !AR_RELEASE_METADATA_CUES.test("صدر في دور العرض.") ||
      AR_RELEASE_METADATA_CUES.test("بدأ تطوير الفيلم في عام 2009 بعد إصدار فيلم X-Men Origins.") ||
      AR_RELEASE_METADATA_CUES.test("رواية صدرت في عام 2014 للكاتبة كارولين كيبنيس.")) {
    throw new Error("Story review must detect earnings and release metadata while retaining complete narrative sentences.");
  }
  const officialStoryFixtures = CURATED_OFFICIAL_STORIES.slice(-15).map(item => {
    const record = uniqueRecords.find(candidate =>
      Number(candidate.year) === item.year && candidate.kind === item.kind &&
      item.titles.some(title => normalize(title) === normalize(candidate.title)));
    const curated = record ? getCuratedOfficialStory(record, item.imdbId) : null;
    return { item, record, curated };
  });
  if (officialStoryFixtures.length !== 15 ||
      officialStoryFixtures.some(({ item, record, curated }) =>
        !record || !curated || curated.text.length < 120 || curated.text.length > 950 ||
        !String(curated.sourceUrl).startsWith("https://") || !isNarrativeArabicPlot(curated.text))) {
    throw new Error("New official-source editorial stories must match a catalog work and pass the Arabic narrative gate: " +
      JSON.stringify(officialStoryFixtures.filter(item => !item.curated).map(item => item.item.titles[0])));
  }
  const lastWeekTonightItem = CURATED_OFFICIAL_STORIES.find(item =>
    item.titles.includes("Last Week Tonight with John Oliver"));
  const lastWeekTonightRecord = lastWeekTonightItem && uniqueRecords.find(record =>
    Number(record.year) === lastWeekTonightItem.year &&
    record.kind === lastWeekTonightItem.kind &&
    lastWeekTonightItem.titles.some(title => normalize(title) === normalize(record.title)));
  const lastWeekTonightFixture = {
    item: lastWeekTonightItem,
    record: lastWeekTonightRecord,
    curated: lastWeekTonightRecord && lastWeekTonightItem
      ? getCuratedOfficialStory(lastWeekTonightRecord, lastWeekTonightItem.imdbId)
      : null
  };
  if (!lastWeekTonightFixture.record ||
      lastWeekTonightFixture.item?.imdbId !== "tt3530232" ||
      lastWeekTonightFixture.curated?.source !== "HBO Max" ||
      lastWeekTonightFixture.curated?.sourceUrl !== "https://www.hbomax.com/show/f7ebcd02-6641-4ec5-a392-07e58196808f") {
    throw new Error("Last Week Tonight must resolve to the official HBO Max synopsis using its exact IMDb identity.");
  }
  const byteFixture = splitTranslationChunksByBytes("Vikings explores family conflict and power struggles across distant lands.", 40);
  if (!byteFixture.length || byteFixture.some(chunk => Buffer.byteLength(chunk, "utf8") > 40)) {
    throw new Error("MyMemory translation chunks exceeded the documented request byte limit.");
  }
  const curatedFixture = JSON.parse(await readFile(CURATED_DETAILS_PATH, "utf8"));
  if (curatedFixture.schemaVersion !== 1 || !curatedFixture.records ||
      typeof curatedFixture.records !== "object" || Array.isArray(curatedFixture.records)) {
    throw new Error("Curated detail overrides are missing or invalid.");
  }
  const knownOverrideIds = new Set(uniqueRecords.map(recordUid));
  for (const [key, patch] of Object.entries(curatedFixture.records)) {
    if (!knownOverrideIds.has(key) || !patch || typeof patch !== "object" ||
        !patch.fields || typeof patch.fields !== "object" || Array.isArray(patch.fields) ||
        !Array.isArray(patch.sources) || !patch.sources.length) {
      throw new Error("Invalid curated detail override: " + key);
    }
    for (const [label, value] of Object.entries(patch.fields)) {
      if (!label.trim() || typeof value !== "string" || !value.trim() || !isUsefulDetailValue(value)) {
        throw new Error("Invalid curated detail field in " + key + ": " + label);
      }
    }
    for (const field of patch.extraFields || []) {
      if (!field || typeof field.label !== "string" || !field.label.trim() ||
          typeof field.value !== "string" || !field.value.trim() || !isUsefulDetailValue(field.value)) {
        throw new Error("Invalid curated extra detail field in " + key);
      }
    }
    if (patch.plot && (
        typeof patch.plot.text !== "string" || patch.plot.text.trim().length < 120 ||
        typeof patch.plot.source !== "string" || !patch.plot.source.trim() ||
        typeof patch.plot.sourceUrl !== "string" || !patch.plot.sourceUrl.startsWith("https://")
    )) {
      throw new Error("Invalid source-linked curated story override: " + key);
    }
    if (patch.plot) {
      const targetRecord = uniqueRecords.find(record => recordUid(record) === key);
      const curatedText = sanitizeArabicPlotText(patch.plot.text, 950, targetRecord);
      const issues = storyQualityReviewIssues({ text: curatedText }, targetRecord);
      if (curatedText.length < 120 || issues.length || !isNarrativeArabicPlot(curatedText)) {
        throw new Error("Curated story failed narrative/quality validation for " + key +
          ": " + JSON.stringify(issues));
      }
    }
  }
  const officialSourceFixture = getCuratedOfficialStory({
    title: "The Bodyguard", year: 2018, kind: "series"
  }, "tt7493974");
  if (!officialSourceFixture || officialSourceFixture.source !== "World Productions" ||
      !officialSourceFixture.sourceUrl.startsWith("https://") ||
      getCuratedOfficialStory({ title: "The Bodyguard", year: 2017, kind: "series" }) ||
      getCuratedOfficialStory({ title: "The Bodyguard", year: 2018, kind: "movie" })) {
    throw new Error("Official-source story matching must enforce exact title, year, and work type.");
  }
  const sherlockOfficialPatch = curatedFixture.records["ca-archive-series-2010-sherlock"];
  if (!sherlockOfficialPatch?.plot ||
      sherlockOfficialPatch.plot.source !== "Hartswood Films" ||
      !sherlockOfficialPatch.plot.sourceUrl.includes("hartswoodfilms.co.uk/productions/sherlock-series-1")) {
    throw new Error("Sherlock must retain its Hartswood Films source-verified story override.");
  }
  const officialStoryBatchFixtures = [
    ["The Revenant", 2015, "movie", "tt1663202", "20th Century Studios"],
    ["Dexter", 2006, "series", "tt0773262", "Paramount Global Content"],
    ["The Grand Budapest Hotel", 2014, "movie", "tt2278388", "Searchlight Pictures"],
    ["Once Upon a Time... in Hollywood", 2019, "movie", "tt7131622", "Sony Pictures Entertainment"],
    ["Arrival", 2016, "movie", "tt2543164", "Paramount Pictures"],
    ["Better Call Saul", 2015, "series", "tt3032476", "Sony Pictures Entertainment"],
    ["Knives Out", 2019, "movie", "tt8946378", "Lionsgate"],
    ["Top Gun: Maverick", 2022, "movie", "tt1745960", "Paramount Global Content"]
  ];
  for (const [title, year, kind, imdbId, source] of officialStoryBatchFixtures) {
    const officialStory = getCuratedOfficialStory({ title, year, kind }, imdbId);
    if (!officialStory || officialStory.source !== source ||
        !officialStory.sourceUrl.startsWith("https://")) {
      throw new Error("Official synopsis mapping failed for " + title + ".");
    }
  }
  const peakyArchivePatch = curatedFixture.records["ca-archive-series-2013-peaky-blinders"];
  const peakyNetflixPatch = curatedFixture.records["ca-netflix-series-2013-peaky-blinders"];
  const peakyArchiveFields = peakyArchivePatch?.fields || {};
  const peakyNetflixFields = peakyNetflixPatch?.fields || {};
  if (peakyArchiveFields["عدد المواسم"] !== "6" ||
      peakyNetflixFields["عدد المواسم"] !== "6" ||
      peakyArchiveFields["حالة العرض"] !== "منتهٍ" ||
      peakyNetflixFields["حالة العرض"] !== "منتهٍ" ||
      peakyArchiveFields["المخرجون"] !== peakyNetflixFields["المخرجون"] ||
      peakyArchiveFields["أبرز الممثلين"] !== peakyNetflixFields["أبرز الممثلين"] ||
      !peakyArchiveFields["المخرجون"]?.includes("Anthony Byrne")) {
    throw new Error("Peaky Blinders archive/Netflix detail parity regression detected.");
  }
  const directorRoleChecks = {
    director: isDirectorCredit("Director"),
    seriesDirector: isDirectorCredit("Series Director"),
    episodeDirector: isDirectorCredit("Episode Director"),
    cinematographerRejected: !isDirectorCredit("Director of Photography"),
    assistantDirectorRejected: !isDirectorCredit("First Assistant Director")
  };
  if (Object.values(directorRoleChecks).some(value => value !== true)) {
    throw new Error("Director role extraction fixture failed: " + JSON.stringify(directorRoleChecks));
  }
  const directorCreditFixtures = [
    ["ca-archive-series-2013-agents-of-s-h-i-e-l-d", "Kevin Tancharoen", "Jeph Loeb"],
    ["ca-archive-series-2013-the-originals", "Matthew Hastings", "Joseph Morgan"],
    ["ca-archive-series-2014-silicon-valley", "Mike Judge", "Tim Suhrstedt"],
    ["ca-archive-series-2014-how-to-get-away-with-murder", "Bill D'Elia", "Michael A. Price"],
    ["ca-archive-series-2017-money-heist", "Jesús Colmenar", "Álex Pina"],
    ["ca-netflix-series-2017-money-heist", "Jesús Colmenar", "Álex Pina"],
    ["ca-archive-series-2015-ash-vs-evil-dead", "Rick Jacobson", "Bruce Campbell"],
    ["ca-archive-series-2017-castlevania", "Sam Deats", "Meredith Layne"],
    ["ca-netflix-series-2017-castlevania", "Sam Deats", "Meredith Layne"],
    ["ca-popularity-series-2013-utopia-community", "Alex Garcia Lopez", "Dennis Kelly"],
    ["ca-popularity-series-2011-the-hour-community", "Jamie Payne", "Abi Morgan"],
    ["ca-popularity-series-2021-the-newsreader-community", "Emma Freeman", "Earle Dresner"],
    ["ca-netflix-series-2020-sweet-home", "Jang Young-woo", "Kate Marley"],
    ["ca-archive-series-2019-chernobyl", "Johan Renck", "Jakob Ihre"],
    ["ca-archive-series-2017-dark", "Baran bo Odar", "Nikolaus Summerer"],
    ["ca-netflix-series-2017-dark", "Baran bo Odar", "Nikolaus Summerer"],
    ["ca-archive-movie-2013-prisoners", "Denis Villeneuve", "Roger Deakins"]
  ];
  for (const [key, expectedDirector, incorrectDirector] of directorCreditFixtures) {
    const directors = String(curatedFixture.records[key]?.fields?.["المخرجون"] || "");
    if (!directors.includes(expectedDirector) || directors.includes(incorrectDirector)) {
      throw new Error("Curated director-credit regression detected for " + key + ": " + directors);
    }
  }
  const duplicatedCreditPairs = [
    ["ca-archive-series-2013-peaky-blinders", "ca-netflix-series-2013-peaky-blinders"],
    ["ca-archive-series-2017-money-heist", "ca-netflix-series-2017-money-heist"],
    ["ca-archive-series-2017-castlevania", "ca-netflix-series-2017-castlevania"]
  ];
  for (const [left, right] of duplicatedCreditPairs) {
    const a = curatedFixture.records[left]?.fields || {};
    const b = curatedFixture.records[right]?.fields || {};
    if (!a["المخرجون"] || a["المخرجون"] !== b["المخرجون"] ||
        (a["أبرز الممثلين"] && b["أبرز الممثلين"] && a["أبرز الممثلين"] !== b["أبرز الممثلين"])) {
      throw new Error("Duplicate archive/Netflix credits diverged: " + left + " / " + right);
    }
  }
  const officialSearchFixtureRecord = { title: "The Revenant", year: 2015, kind: "movie" };
  const officialSearchRssFixture = [
    "<rss><channel>",
    "<item><title>The Revenant | 20th Century Studios</title><link>https://www.20thcenturystudios.com/movies/the-revenant</link></item>",
    "<item><title>The Revenant fan page</title><link>https://untrusted-example.invalid/the-revenant</link></item>",
    "</channel></rss>"
  ].join("");
  const officialSearchFixtureResults = parseOfficialSearchResults(
    officialSearchRssFixture, officialSearchFixtureRecord
  );
  if (officialSearchFixtureResults.length !== 1 ||
      officialSearchFixtureResults[0].url !== "https://www.20thcenturystudios.com/movies/the-revenant") {
    throw new Error("Official-source RSS discovery must accept exact-title studio results and reject unapproved domains.");
  }
  const ddgSearchFixture = '<a class="result__a" href="https://www.paramountglobalcontent.com/title/dexter">Dexter | Paramount Global Content</a>';
  const ddgFixtureResults = parseOfficialSearchResults(
    ddgSearchFixture, { title: "Dexter", year: 2006, kind: "series" }
  );
  if (ddgFixtureResults.length !== 1 ||
      ddgFixtureResults[0].url !== "https://www.paramountglobalcontent.com/title/dexter") {
    throw new Error("Official-source HTML discovery must retain approved Paramount Global Content pages.");
  }
  const officialAliasRecord = {
    title: "Ashes Under the Sun", titleAliases: ["Evil Dead Burn"],
    year: 2026, kind: "movie"
  };
  const officialAliasFixture = [
    "<rss><channel><item>",
    "<title>Evil Dead Burn | Apple TV</title>",
    "<link>https://tv.apple.com/eg/movie/evil-dead-burn/umc.cmc.5jxgo2xoyac10ub0zhixx3y4k</link>",
    "</item></channel></rss>"
  ].join("");
  const officialAliasResults = parseOfficialSearchResults(officialAliasFixture, officialAliasRecord);
  if (!exactTitle("Evil Dead Burn", officialAliasRecord) ||
      !workTitleVariants(officialAliasRecord).some(title => title === "Evil Dead Burn") ||
      officialAliasResults.length !== 1 ||
      officialAliasResults[0].url !== "https://tv.apple.com/eg/movie/evil-dead-burn/umc.cmc.5jxgo2xoyac10ub0zhixx3y4k") {
    throw new Error("Official-source discovery must match a verified alternate title, including alias-only work names.");
  }
  const wrongAliasResults = parseOfficialSearchResults(officialAliasFixture, {
    title: "Ashes Under the Sun", titleAliases: ["An unrelated title"],
    year: 2026, kind: "movie"
  });
  if (wrongAliasResults.length !== 0) {
    throw new Error("Official-source title matching must reject unrelated title aliases.");
  }
  const afiArchiveSearchFixture = [
    "<rss><channel><item>",
    "<title>AFI | Catalog</title>",
    "<link>https://catalog.afi.com/Film/70240-WHIPLASH</link>",
    "<description><![CDATA[Whiplash follows Andrew Neiman, a young jazz drummer who strives to rise above his peers at a prestigious conservatory. Terence Fletcher, a demanding instructor, recruits Andrew to join the school's elite ensemble, where he works to prove his talent. As he pursues perfection, Fletcher's methods push Andrew to confront the limits of his ambition.]]></description>",
    "</item></channel></rss>"
  ].join("");
  const afiArchiveSearchRecord = { title: "Whiplash", originalTitle: "Whiplash", year: 2014, kind: "movie" };
  const afiArchiveSearchResults = parseOfficialSearchResults(
    afiArchiveSearchFixture, afiArchiveSearchRecord, "Institutional archive search"
  );
  const acceptedAfiArchiveSnippet = afiArchiveSearchResults.length
    ? officialSearchSnippetCandidate(afiArchiveSearchResults[0], afiArchiveSearchRecord) : null;
  const wrongAfiArchiveSearchResults = parseOfficialSearchResults([
    "<rss><channel><item>",
    "<title>AFI | Catalog</title>",
    "<link>https://catalog.afi.com/Film/70240-ANOTHER-MOVIE</link>",
    "<description><![CDATA[At New York City's Shaffer Conservatory, Andrew Neiman trains as a drummer.]]></description>",
    "</item></channel></rss>"
  ].join(""), afiArchiveSearchRecord, "Institutional archive search");
  const officialSlugSearchResults = parseOfficialSearchResults([
    "<rss><channel><item>",
    "<title>Sony Pictures | Films</title>",
    "<link>https://www.sonypictures.com/movies/the-revenant</link>",
    "<description><![CDATA[The Revenant follows frontiersman Hugh Glass as he fights for survival after a brutal bear attack, while seeking to return to his family and confront the man who betrayed him.]]></description>",
    "</item></channel></rss>"
  ].join(""), officialSearchFixtureRecord);

  const officialSearchSnippetFixture = [
    "<rss><channel><item>",
    "<title>The Revenant | 20th Century Studios</title>",
    "<link>https://www.20thcenturystudios.com/movies/the-revenant</link>",
    "<description><![CDATA[The Revenant follows frontiersman Hugh Glass as he fights for survival after a brutal bear attack and is left for dead by members of his hunting party. As he struggles across the unforgiving wilderness, Glass seeks to return to his family and confront the man who betrayed him.]]></description>",
    "</item></channel></rss>"
  ].join("");
  const officialSearchSnippetResults = parseOfficialSearchResults(
    officialSearchSnippetFixture, officialSearchFixtureRecord
  );
  const acceptedOfficialSnippet = officialSearchSnippetCandidate(
    officialSearchSnippetResults[0], officialSearchFixtureRecord
  );
  if (afiArchiveSearchResults.length !== 1 ||
      !acceptedAfiArchiveSnippet?.editorial ||
      acceptedAfiArchiveSnippet.source !== "AFI Catalog" ||
      !acceptedAfiArchiveSnippet.english.includes("Andrew Neiman") ||
      wrongAfiArchiveSearchResults.length !== 0) {
    throw new Error("Editorial archive result slugs must identify the exact work, while unrelated archive slugs remain rejected.");
  }
  if (officialSearchSnippetResults.length !== 1 ||
      !officialSearchSnippetResults[0].snippet ||
      !acceptedOfficialSnippet?.official ||
      acceptedOfficialSnippet.source !== "20th Century Studios" ||
      !acceptedOfficialSnippet.english.includes("Hugh Glass") ||
      officialSlugSearchResults.length !== 1 ||
      !officialSlugSearchResults[0].url.endsWith("/the-revenant")) {
    throw new Error("A long, narrative Bing RSS excerpt from an exact-title official studio page must pass the validated snippet fallback.");
  }
  const rejectedShortSnippet = officialSearchSnippetCandidate({
    url: "https://www.20thcenturystudios.com/movies/the-revenant",
    searchTitle: "The Revenant | 20th Century Studios",
    snippet: "An official film page."
  }, officialSearchFixtureRecord);
  const rejectedUntrustedSnippet = officialSearchSnippetCandidate({
    url: "https://untrusted-example.invalid/the-revenant",
    searchTitle: "The Revenant",
    snippet: officialSearchSnippetResults[0].snippet
  }, officialSearchFixtureRecord);
  if (rejectedShortSnippet || rejectedUntrustedSnippet) {
    throw new Error("Search excerpts must be rejected when they are short or not attached to a trusted official URL.");
  }
  const officialCandidateRankingRecord = {
    title: "The Sample Film", originalTitle: "The Sample Film", year: 2020, kind: "movie"
  };
  const officialCandidateRanking = choosePlot(
    officialCandidateRankingRecord,
    {
      candidates: [
        {
          source: "Short official synopsis",
          url: "https://studio.example/short",
          discoverySource: "Official studio/platform",
          english: "The Sample Film follows a young pilot who returns to her coastal hometown after many years away."
        },
        {
          source: "Full official synopsis",
          url: "https://studio.example/full",
          discoverySource: "Official studio/platform",
          english: "The Sample Film follows a young pilot who returns to her coastal hometown after many years away. When a new rescue mission threatens the island, she must reunite with former teammates, confront a difficult choice from her past, and lead an ambitious effort to protect the people who raised her. As the mission grows more dangerous, the group discovers that their town's future depends on the trust they can rebuild together."
        }
      ]
    },
    null, null, null, null
  );
  if (officialCandidateRanking.candidate?.source !== "Full official synopsis") {
    throw new Error("The synopsis selector must prefer the richest identity-verified official narrative candidate.");
  }
  const readerFixtureRecord = { title: "The Revenant", year: 2015, kind: "movie" };
  const readerFixtureText = [
    "Title: The Revenant | 20th Century Studios",
    "URL Source: https://www.20thcenturystudios.com/movies/the-revenant",
    "Markdown Content:",
    "## The Revenant",
    "",
    "The Revenant follows frontiersman Hugh Glass as he fights for survival after a brutal bear attack. Left for dead by members of his hunting party, Glass struggles across the unforgiving wilderness and seeks to return to his family."
  ].join("\n");
  const readerFixtureCandidate = parseOfficialReaderSynopsis(
    readerFixtureText, readerFixtureRecord, "https://www.20thcenturystudios.com/movies/the-revenant"
  );
  const readerWrongTitle = parseOfficialReaderSynopsis(
    readerFixtureText.replace("Title: The Revenant", "Title: The Martian"),
    readerFixtureRecord, "https://www.20thcenturystudios.com/movies/the-revenant"
  );
  const readerWrongDomain = parseOfficialReaderSynopsis(
    readerFixtureText.replace("URL Source: https://www.20thcenturystudios.com", "URL Source: https://untrusted.invalid"),
    readerFixtureRecord, "https://www.20thcenturystudios.com/movies/the-revenant"
  );
  if (!readerFixtureCandidate?.official || readerFixtureCandidate.source !== "20th Century Studios" ||
      !readerFixtureCandidate.english?.includes("Glass") || readerWrongTitle || readerWrongDomain) {
    throw new Error("Official Reader must accept exact-title official pages and reject title/domain mismatches.");
  }
  const readerSeriesFixture = { title: "Barry", year: 2018, kind: "series" };
  const readerSeriesPage = [
    "Title: Barry | HBO",
    "URL Source: https://www.hbo.com/barry",
    "Markdown Content:",
    "## Barry",
    "Barry follows a depressed hitman from the Midwest who travels to Los Angeles for a job and unexpectedly finds a community in an acting class.",
    "",
    "## Season 1",
    "### S1 E6 Chapter Six",
    "Barry tries to distance himself from Taylor while Moss attempts to end her relationship with Gene.](https://www.hbomax.com/show/barry/s1/e6-chapter-six)"
  ].join("\n");
  const readerSeriesCandidate = parseOfficialReaderSynopsis(
    readerSeriesPage, readerSeriesFixture, "https://www.hbo.com/barry"
  );
  const readerNetflixFixture = [
    "Title: Outer Banks | Netflix",
    "URL Source: https://www.netflix.com/title/80236318",
    "Markdown Content:",
    "## Outer Banks",
    "Chase Stokes, Madelyn Cline, Madison Bailey, Jonathan Daviss. You may also like The Diving Club Blood & Water."
  ].join("\n");
  const readerNetflixCandidate = parseOfficialReaderSynopsis(
    readerNetflixFixture, { title: "Outer Banks", year: 2020, kind: "series" },
    "https://www.netflix.com/title/80236318"
  );
  const cleanedEpisodeLink = cleanOfficialReaderMarkdown(
    "A real synopsis sentence.](https://www.hbomax.com/show/barry/s1/e6-chapter-six)"
  );
  if (!readerSeriesCandidate?.english?.includes("depressed hitman") ||
      readerSeriesCandidate.english.includes("Taylor") ||
      readerNetflixCandidate ||
      /https?:|\]\s*\(/i.test(cleanedEpisodeLink)) {
    throw new Error("Official Reader must keep the title premise and reject episode cards, recommendation UI and dangling page links.");
  }
  const cookieConsentFixture =
    "يرجى ملاحظة أنه عند استخدام أداة ملفات تعريف الارتباط هذه لإلغاء الاشتراك في بعض ملفات تعريف الارتباط، يتم تسجيل تفضيلات إلغاء الاشتراك الخاصة بك على جهازك.";
  const cookieConsentRejected =
    isOfficialReaderPageBoilerplate(cookieConsentFixture) &&
    storyQualityReviewIssues({ text: cookieConsentFixture }, readerSeriesFixture)
      .includes("official-page-cookie-consent-or-legal-artifact");
  const episodeSynopsisRejected = storyQualityReviewIssues({
    text: "تحتوي هذه الحلقة على موضع المنتج، ثم يتابع أبطال العمل مغامرتهم في مدينة بعيدة ويواجهون تحديات جديدة تغير مسار رحلتهم."
  }, readerSeriesFixture).includes("episode-specific-description");
  const promotionalTailRejected = storyQualityReviewIssues({
    text: "تدور أحداث المسلسل حول محققة تواجه قضية معقدة وتبحث عن الحقيقة وسط تهديدات متصاعدة. شاهد المقطورات وتعرف على المزيد."
  }, readerSeriesFixture).includes("official-page-promotional-call-to-action");
  if (!cookieConsentRejected || !episodeSynopsisRejected || !promotionalTailRejected) {
    throw new Error("Story quality gate failed to reject cookie/legal notices, episode-card text or promotional CTA copy.");
  }
  const verifiedDistributorHosts = [
    "https://www.bfi.org.uk/film/example",
    "https://mubi.com/en/us/films/example",
    "https://www.janusfilms.com/films/example",
    "https://homecinema.curzon.com/film/example/",
    "https://www.pixar.com/feature-films/",
    "https://www.lucasfilm.com/",
    "https://www.illumination.com/",
    "https://www.dreamworks.com/movies",
    "https://www.disneyanimation.com/films/",
    "https://www.skydance.com/",
    "https://www.amblin.com/movie/",
    "https://www.thespastudios.com/"
  ];
  if (!verifiedDistributorHosts.every(url => isTrustedOfficialStoryUrl(url))) {
    throw new Error("Verified film-distributor and cinema-platform domains must be accepted as official story sources.");
  }
  const storyOnlyPreviousFixture = {
    signature: "old-signature", title: "fixture work", year: 2020, kind: "movie",
    details: { fields: [{ label: "أبرز الممثلين", value: "Original Cast" }], savedAt: 123 },
    awards: { imdbId: "tt1234567", oscars: { wins: 1 }, other: { items: [] } },
    plot: { text: "القصة القديمة", source: "Wikipedia" }
  };
  const storyOnlyUpdatedFixture = storyOnlyEntryPatch(
    storyOnlyPreviousFixture, { title: "Fixture Work", year: 2020, kind: "movie" },
    { text: "قصة جديدة", source: "Studio", sourceUrl: "https://studio.example/fixture" },
    { status: "verified", reason: "story-only-test" }
  );
  if (storyOnlyUpdatedFixture.details !== storyOnlyPreviousFixture.details ||
      storyOnlyUpdatedFixture.awards !== storyOnlyPreviousFixture.awards ||
      storyOnlyUpdatedFixture.details.fields[0].value !== "Original Cast" ||
      storyOnlyUpdatedFixture.awards.oscars.wins !== 1 ||
      storyOnlyUpdatedFixture.plot.source !== "Studio") {
    throw new Error("Story-only mode must preserve details and awards unchanged.");
  }
  console.log("Synopsis catalog parser OK: " + uniqueRecords.length + " unique records.");
  console.log("Award summary check OK: AwardDB and OscarBase count official work-level award units.");
  const wikidataFixture = makeWikidataAwardsSummary([
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q10" }, awardLabel: { value: "Academy Award for Best Picture" },
      ceremony: { value: "http://www.wikidata.org/entity/Q100" }, ceremonyLabel: { value: "95th Academy Awards" },
      year: { value: "2023" }, status: { value: "win" },
      recipient: { value: "http://www.wikidata.org/entity/Q1" },
      recipientLabel: { value: "Fixture Awards Film" }, recipientType: { value: "work" } },
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q10" }, awardLabel: { value: "Academy Award for Best Picture" },
      ceremony: { value: "http://www.wikidata.org/entity/Q109" }, ceremonyLabel: { value: "95th Academy Awards recipient row" },
      year: { value: "2023" }, status: { value: "nomination" } },
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q14" }, awardLabel: { value: "Academy Award for Best Actor" },
      ceremony: { value: "http://www.wikidata.org/entity/Q100" }, ceremonyLabel: { value: "95th Academy Awards" },
      year: { value: "2023" }, status: { value: "nomination" },
      recipient: { value: "http://www.wikidata.org/entity/Q20" },
      recipientLabel: { value: "Example Actor" }, recipientType: { value: "person" } },
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q15" }, awardLabel: { value: "Academy Award for Best Director" },
      ceremony: { value: "http://www.wikidata.org/entity/Q100" }, ceremonyLabel: { value: "95th Academy Awards" },
      year: { value: "2023" }, status: { value: "win" },
      recipient: { value: "http://www.wikidata.org/entity/Q21" },
      recipientLabel: { value: "Example Director" }, recipientType: { value: "person" } },
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q11" }, awardLabel: { value: "BAFTA Award for Best Film" },
      parentLabel: { value: "BAFTA Awards" }, ceremony: { value: "http://www.wikidata.org/entity/Q101" },
      year: { value: "2023" }, status: { value: "win" } },
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q12" }, awardLabel: { value: "Golden Globe Award for Best Motion Picture" },
      ceremony: { value: "http://www.wikidata.org/entity/Q102" }, year: { value: "2023" },
      status: { value: "nomination" } },
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q13" }, awardLabel: { value: "International Submission to the Academy Awards" },
      ceremony: { value: "http://www.wikidata.org/entity/Q103" }, year: { value: "2023" },
      status: { value: "nomination" } },
    // This row belongs to another result returned in the same batched Wikidata response.
    { imdb: { value: "tt7654321" }, work: { value: "http://www.wikidata.org/entity/Q9" },
      award: { value: "http://www.wikidata.org/entity/Q99" }, awardLabel: { value: "Academy Award for Best Picture" },
      ceremony: { value: "http://www.wikidata.org/entity/Q999" }, year: { value: "2023" },
      status: { value: "win" }, recipient: { value: "http://www.wikidata.org/entity/Q9" },
      recipientLabel: { value: "Wrong Film" }, recipientType: { value: "work" } }
  ], { title: "Fixture Awards Film", year: 2020 }, "tt1234567");
  const pictureFixture = wikidataFixture?.oscars?.items?.find(item => /Best Picture/i.test(item.category));
  const actorFixture = wikidataFixture?.oscars?.items?.find(item => /Best Actor/i.test(item.category));
  const directorFixture = wikidataFixture?.oscars?.items?.find(item => /Best Director/i.test(item.category));
  if (!wikidataFixture || wikidataFixture.oscars?.wins !== 2 ||
      wikidataFixture.oscars?.nominations !== 3 || wikidataFixture.oscars?.items?.length !== 3 ||
      pictureFixture?.recipients?.[0]?.name !== "Fixture Awards Film" ||
      actorFixture?.recipients?.[0]?.name !== "Example Actor" ||
      actorFixture?.recipients?.[0]?.status !== "nomination" ||
      directorFixture?.recipients?.[0]?.name !== "Example Director" ||
      directorFixture?.recipients?.[0]?.status !== "win" ||
      wikidataFixture.other?.wins !== 1 || wikidataFixture.other?.nominations !== 1 ||
      wikidataFixture.other?.items?.length !== 2 ||
      JSON.stringify(wikidataFixture).includes("Wrong Film") ||
      JSON.stringify(wikidataFixture).includes("tt7654321")) {
    throw new Error("Wikidata award aggregation check failed: " + JSON.stringify(wikidataFixture));
  }
  console.log("Award coverage check OK: OscarBase and Wikidata counts are de-duplicated by award and year.");
  const mixedWorkFixture = makeWikidataAwardsSummary([
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q1" },
      award: { value: "http://www.wikidata.org/entity/Q10" }, awardLabel: { value: "Academy Award for Best Picture" },
      year: { value: "2023" }, status: { value: "win" } },
    { imdb: { value: "tt1234567" }, work: { value: "http://www.wikidata.org/entity/Q2" },
      award: { value: "http://www.wikidata.org/entity/Q20" }, awardLabel: { value: "Academy Award for Best Actor" },
      year: { value: "2023" }, status: { value: "win" } }
  ], { title: "Fixture Awards Film", year: 2020 }, "tt1234567");
  if (mixedWorkFixture !== null) {
    throw new Error("Wikidata rows resolving to multiple work entities must be rejected.");
  }
  console.log("Award identity isolation checks OK: mismatched IMDb IDs and mixed work entities are rejected.");
  const wikidataDetailsFixture = makeWikidataDetails([{
    imdb: { value: "tt1234567" },
    work: { value: "http://www.wikidata.org/entity/Q1" },
    workLabel: { value: "Fixture Awards Film" },
    releaseDate: { value: "2020-11-01T00:00:00Z" },
    crew: { value: [
      "directors=Fixture Director",
      "screenwriters=Fixture Writer",
      "cinematographers=Fixture Cinematographer",
      "editors=Fixture Editor",
      "composers=Fixture Composer",
      "producers=Fixture Producer"
    ].join("|") }
  }], "tt1234567", { year: 2020 });
  if (!wikidataDetailsFixture ||
      !wikidataDetailsFixture.directors.includes("Fixture Director") ||
      !wikidataDetailsFixture.screenwriters.includes("Fixture Writer") ||
      !wikidataDetailsFixture.cinematographers.includes("Fixture Cinematographer") ||
      !wikidataDetailsFixture.editors.includes("Fixture Editor") ||
      !wikidataDetailsFixture.composers.includes("Fixture Composer") ||
      !wikidataDetailsFixture.producers.includes("Fixture Producer")) {
    throw new Error("Wikidata film crew extraction check failed: " + JSON.stringify(wikidataDetailsFixture));
  }
  console.log("Wikidata film crew check OK: director, writer and technical roles are extracted.");

  process.exit(0);
}
let previous = { records: {} };
let previousCatalogText = "";
try {
  previousCatalogText = await readFile(OUT_PATH, "utf8");
  previous = JSON.parse(previousCatalogText);
  if (!previous || typeof previous.records !== "object") previous = { records: {} };
} catch {}
const previousRecords = { ...(previous.records || {}) };
if (STORY_ONLY_MODE && process.argv.includes("--apply-story-repair-baseline")) {
  const repair = JSON.parse(await readFile(STORY_REPAIR_BASELINE_PATH, "utf8"));
  const repairEntries = Object.entries(repair.records || {})
    .filter(([uid]) => ONLY_UIDS.has(uid));
  let restored = 0;
  for (const [uid, snapshot] of repairEntries) {
    const current = previousRecords[uid];
    if (!current || !snapshot?.plot || !snapshot?.storyAudit) continue;
    previousRecords[uid] = { ...current, plot: snapshot.plot, storyAudit: snapshot.storyAudit };
    restored++;
  }
  if (restored !== repairEntries.length || !repairEntries.length) {
    throw new Error("Story repair baseline did not match every requested UID; refusing a partial restoration.");
  }
  console.log("Restored " + restored + " verified pre-reader story snapshots for a guarded story-only retry; cast, details and awards remain unchanged.");
}
const baselineRecords = { ...previousRecords };

if (process.argv.includes("--prune-stale")) {
  const currentUids = new Set(uniqueRecords.map(recordUid));
  const missingUids = [...currentUids].filter(uid =>
    !Object.prototype.hasOwnProperty.call(previousRecords, uid)
  );
  if (missingUids.length) {
    throw new Error(
      "Refusing to prune synopsis details because current catalog records are missing: " +
      missingUids.slice(0, 12).join(", ")
    );
  }
  const staleUids = Object.keys(previousRecords).filter(uid => !currentUids.has(uid));
  const retainedRecords = Object.fromEntries(
    Object.entries(previousRecords).filter(([uid]) => currentUids.has(uid))
  );
  const storyReport = buildStoryAuditSummary(
    uniqueRecords, baselineRecords, retainedRecords, previous.generatedAt || null
  );
  const entries = uniqueRecords
    .filter(record => Object.prototype.hasOwnProperty.call(retainedRecords, recordUid(record)))
    .map(record => [recordUid(record), retainedRecords[recordUid(record)]]);
  const storyCount = uniqueRecords.filter(record =>
    isVerifiedStory(retainedRecords[recordUid(record)], record)
  ).length;
  const detailsCount = entries.filter(([, entry]) =>
    Array.isArray(entry?.details?.fields) && entry.details.fields.length > 0
  ).length;

  const output = {
    ...previous,
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date(now).toISOString(),
    recordCount: entries.length,
    storyCount,
    detailsCount,
    storyAudit: storyReport,
    records: retainedRecords
  };
  await mkdir(path.dirname(OUT_PATH), { recursive: true });
  await writeFile(OUT_PATH, JSON.stringify(output));
  await writeFile(STORY_AUDIT_PATH, JSON.stringify(storyReport));
  await rm(CHECKPOINT_PATH, { force: true });
  console.log(JSON.stringify({
    pruned: staleUids.length,
    retained: entries.length,
    verifiedStories: storyCount,
    detailRows: detailsCount,
    staleUids
  }));
  console.log("Synopsis stale-record prune complete; all existing stories and details for retained UIDs were preserved.");
  process.exit(0);
}

// Story checkpoints are keyed to the catalog source and the saved synopsis catalog.
// Poster manifests are regenerated during retries and carry a generation timestamp; including
// the whole manifest would invalidate otherwise-safe per-title story checkpoints on every retry.
const buildInputDigest = createHash("sha256")
  .update(previousCatalogText).update("\0")
  .update(source).digest("hex");

let checkpoint = null;
if (!AWARDS_ONLY_REFRESH) {
  let storedCheckpoint = null;
  try {
    storedCheckpoint = JSON.parse(await readFile(CHECKPOINT_PATH, "utf8"));
  } catch {}

  if (HAS_TARGET_UIDS && checkpointIsCompatible(storedCheckpoint, buildInputDigest)) {
    checkpoint = storedCheckpoint;
    checkpoint.total = targetRecords.length;
    for (const record of targetRecords) {
      if (checkpointEntryIsCurrent(checkpoint, record)) {
        previousRecords[recordUid(record)] = checkpoint.records[recordUid(record)];
      }
    }
    const resumedCount = targetRecords.filter(record => checkpointEntryIsCurrent(checkpoint, record)).length;
    console.log("Resuming targeted synopsis checkpoint: " +
      resumedCount + "/" + targetRecords.length + " selected records already saved; " +
      (targetRecords.length - resumedCount) + " remain.");
  } else if (HAS_TARGET_UIDS) {
    if (storedCheckpoint) {
      console.log("Ignoring incompatible targeted checkpoint; catalog source or selected work identities changed.");
    }
    checkpoint = {
      schemaVersion: CHECKPOINT_SCHEMA_VERSION,
      pipelineVersion: CHECKPOINT_PIPELINE_VERSION,
      buildInputDigest,
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      total: targetRecords.length,
      completed: {},
      records: {}
    };
  } else if (checkpointIsCompatible(storedCheckpoint, buildInputDigest)) {
    checkpoint = storedCheckpoint;
    checkpoint.total = uniqueRecords.length;
    for (const record of uniqueRecords) {
      if (checkpointEntryIsCurrent(checkpoint, record)) {
        previousRecords[recordUid(record)] = checkpoint.records[recordUid(record)];
      }
    }
    const resumedCount = uniqueRecords.filter(record => checkpointEntryIsCurrent(checkpoint, record)).length;
    console.log("Resuming synopsis catalog from durable checkpoint: " +
      resumedCount + "/" + uniqueRecords.length + " records already saved; " +
      (uniqueRecords.length - resumedCount) + " remain.");
  } else {
    if (storedCheckpoint) {
      console.log("Ignoring stale or incompatible checkpoint; the source catalog changed or the checkpoint version is obsolete.");
    }
    checkpoint = {
      schemaVersion: CHECKPOINT_SCHEMA_VERSION,
      pipelineVersion: CHECKPOINT_PIPELINE_VERSION,
      buildInputDigest,
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
      total: uniqueRecords.length,
      completed: {},
      records: {}
    };
  }
}
if (!STORY_ONLY_MODE) await preloadWikidataAwards(targetRecords, previousRecords);

if (process.argv.includes("--refresh-awards-only")) {
  let checked = 0, refreshed = 0, preserved = 0, cleared = 0, withoutIdentity = 0;
  const updates = await mapLimit(targetRecords, WORKERS, async record => {
    const key = recordUid(record);
    const old = previousRecords[key];
    if (!old) return null;

    const imdbId = savedImdbId(record, old);
    if (!imdbId) {
      if (old.awards) cleared++;
      withoutIdentity++;
      return [key, { ...old, ...awardEntryPatch(record, old, null) }];
    }

    checked++;
    let awards = null;
    try {
      awards = await refreshAwards(record, old, imdbId);
    } catch {
      awards = null;
    }
    const next = { ...old, ...awardEntryPatch(record, old, awards) };
    if (next.awards?.imdbId === imdbId && next.awards?.schemaVersion === AWARDS_DATA_VERSION) refreshed++;
    else if (next.awards?.imdbId === imdbId) preserved++;
    else if (old.awards) cleared++;
    return [key, next];
  });

  const nextRecords = { ...previousRecords };
  for (const item of updates) {
    if (item) nextRecords[item[0]] = item[1];
  }
  const output = {
    ...previous,
    schemaVersion: SCHEMA_VERSION,
    generatedAt: new Date(now).toISOString(),
    recordCount: Object.keys(nextRecords).length,
    records: nextRecords
  };
  await mkdir(path.dirname(OUT_PATH), { recursive: true });
  await writeFile(OUT_PATH, JSON.stringify(output));
  console.log("Award-only refresh complete: " +
    checked + " identities checked · " + refreshed + " award records refreshed · " +
    preserved + " verified records preserved after source failures · " +
    cleared + " mismatched records cleared · " + withoutIdentity + " without a trusted identity.");
  console.log("Preserved all existing story, detail and synopsis fields; no unrelated catalog records were rewritten.");
  process.exit(0);
}

if (!STORY_ONLY_MODE) await preloadWikidataDetails(targetRecords, previousRecords);
await preloadWikidataStoryEntitiesByTitle(targetRecords, previousRecords);
if (STORY_ONLY_MODE) await preloadWikidataOfficialWebsites(targetRecords, previousRecords);
await preloadWikidataWikipediaTitles(targetRecords, previousRecords);
const utcDay = new Date(now).toISOString().slice(0, 10);
myMemoryCharsUsed = Object.values(previousRecords).reduce((sum, entry) => {
  const attemptedAt = Number(entry?.storyAudit?.attemptedAt || 0);
  if (!attemptedAt || new Date(attemptedAt).toISOString().slice(0, 10) !== utcDay) return sum;
  return sum + Math.max(0, Number(entry?.storyAudit?.translationChars) || 0);
}, 0);
console.log("MyMemory daily budget: " + myMemoryCharsUsed + "/" +
  (MYMEMORY_EMAIL ? 45000 : 4500) + " characters already used (UTC " + utcDay + ").");
let reusedCount = 0;
const refreshMissingStories = process.argv.includes("--refresh-missing-details");
const refreshStoryQuality = process.argv.includes("--refresh-story-quality");
const refreshOfficialStories = process.argv.includes("--refresh-official-stories");
if (refreshStoryQuality) {
  console.log("Full story-quality refresh enabled: every saved story will be re-sourced, cleaned and quality-checked; verified old stories remain as safe fallbacks if providers fail.");
}
const sharedBeforeRun = shareVerifiedStoriesAcrossDuplicateCatalogRecords(targetRecords, previousRecords);
for (const record of sharedBeforeRun) {
  const key = recordUid(record);
  checkpoint.records[key] = previousRecords[key];
  checkpoint.completed[key] = signature(record);
}
if (sharedBeforeRun.length) {
  console.log("Reused " + sharedBeforeRun.length +
    " verified stories across duplicate archive/Netflix/popularity records with the exact same IMDb identity.");
}
const remainingRecords = targetRecords.filter(record =>
  checkpointEntryNeedsRefresh(
    checkpoint, record, refreshMissingStories, refreshStoryQuality, refreshOfficialStories
  )
);
const batchCount = Math.ceil(remainingRecords.length / CHECKPOINT_BATCH_SIZE);
const initiallyCompleted = targetRecords.length - remainingRecords.length;
console.log((HAS_TARGET_UIDS ? "Starting targeted catalog build: " : "Starting resumable catalog build: ") +
  targetRecords.length + " selected records · " +
  initiallyCompleted + " restored from checkpoint · " + remainingRecords.length +
  " remaining · batches of " + CHECKPOINT_BATCH_SIZE + ".");

for (let offset = 0; offset < remainingRecords.length; offset += CHECKPOINT_BATCH_SIZE) {
  const batchRecords = remainingRecords.slice(offset, offset + CHECKPOINT_BATCH_SIZE);
  const batchNumber = Math.floor(offset / CHECKPOINT_BATCH_SIZE) + 1;
  const results = await mapLimit(batchRecords, WORKERS, async record => {
    const key = recordUid(record);
    const old = previousRecords[key];
    let entry;
    try { entry = await buildRecord(record, old); }
    catch (error) {
      const sameWork = old?.title === normalize(record.title) &&
        Number(old?.year) === Number(record.year) && old?.kind === record.kind;
      console.warn("Metadata fallback for " + record.title + " (" + record.year + "): " +
        String(error?.message || error || "unknown error").slice(0, 240));
      if (STORY_ONLY_MODE && sameWork) {
        entry = storyOnlyEntryPatch(old, record, old.plot, {
          ...(old.storyAudit || {}),
          schemaVersion: 3,
          status: isVerifiedStory(old, record) ? "verified" : "missing",
          reason: "story-only-refresh-failed-original-story-preserved",
          attemptedAt: now,
          errorType: String(error?.name || "Error"),
          errorMessage: String(error?.message || error || "unknown error").slice(0, 240)
        });
      } else if (sameWork) {
        // Provider failures never erase populated details, verified stories, awards or work IDs.
        const fallbackFields = mergeDetailsFields(
          makeDetails(record, null, null, null, null, savedImdbId(record, old)),
          old?.details?.fields
        );
        entry = {
          ...old,
          signature: signature(record),
          title: normalize(record.title),
          year: Number(record.year),
          kind: record.kind,
          lastAttemptAt: now,
          details: {
            ...(old.details || {}),
            title: normalize(record.title),
            year: Number(record.year),
            kind: record.kind,
            savedAt: now,
            fields: fallbackFields
          },
          plot: isVerifiedStory(old, record) ? old.plot : null,
          ...(old?.awards ? { awards: old.awards } : {})
        };
      } else {
        entry = {
          signature: signature(record), title: normalize(record.title), year: Number(record.year), kind: record.kind,
          lastAttemptAt: now,
          details: { title: normalize(record.title), year: Number(record.year), kind: record.kind,
            savedAt: now, fields: makeDetails(record, null, null) },
          plot: null
        };
      }
    }
    if (!isVerifiedStory(entry, record) && !entry.storyAudit) {
      entry.storyAudit = {
        schemaVersion: 1, status: "missing", reason: "processing-error",
        attemptedAt: now, errorType: "record-processing-failed", sourceChecks: []
      };
    }
    if (isVerifiedStory(entry, record) && !entry.storyAudit) {
      entry.storyAudit = {
        schemaVersion: 1, status: "verified", reason: "legacy-verified-story",
        attemptedAt: Number(entry.plot?.t || entry.lastAttemptAt || now),
        candidateSource: entry.plot?.source || null, sourceChecks: []
      };
    }
    if (old && entry.lastAttemptAt === old.lastAttemptAt) reusedCount++;
    return [key, entry];
  });

  for (let index = 0; index < results.length; index++) {
    const [key, entry] = results[index];
    const record = batchRecords[index];
    checkpoint.records[key] = entry;
    checkpoint.completed[key] = signature(record);
    previousRecords[key] = entry;
  }
  const sharedAfterBatch = shareVerifiedStoriesAcrossDuplicateCatalogRecords(targetRecords, previousRecords);
  for (const record of sharedAfterBatch) {
    const key = recordUid(record);
    checkpoint.records[key] = previousRecords[key];
    checkpoint.completed[key] = signature(record);
  }
  if (sharedAfterBatch.length) {
    console.log("Shared " + sharedAfterBatch.length +
      " newly verified stories with exact-IMDb duplicate records; original per-record details were preserved.");
  }
  checkpoint.updatedAt = new Date().toISOString();
  await persistCatalogCheckpoint(checkpoint);

  const savedCount = targetRecords.filter(record => checkpointEntryIsCurrent(checkpoint, record)).length;
  const coverage = catalogCoverage(targetRecords, previousRecords);
  console.log("Batch " + batchNumber + "/" + batchCount + " saved · " +
    savedCount + "/" + targetRecords.length + " selected records checkpointed · " +
    "verified stories " + coverage.present.story + "/" + targetRecords.length +
    " · review-needed stories " + coverage.reviewRequired.story +
    " · missing stories " + coverage.missing.story +
    " · missing director " + coverage.missing.director +
    ", cast " + coverage.missing.cast +
    ", runtime " + coverage.missing.runtime +
    ", country " + coverage.missing.country +
    ", language " + coverage.missing.language +
    ", story " + coverage.missing.story + ".");
}

const targetUidSet = new Set(targetRecords.map(recordUid));
const entries = uniqueRecords.map(record => {
  const key = recordUid(record);
  const entry = previousRecords[key];
  if (!entry || (targetUidSet.has(key) && !checkpointEntryIsCurrent(checkpoint, record))) {
    throw new Error("Missing or outdated synopsis record after batch processing: " + key);
  }
  return [key, entry];
});

if (!STORY_ONLY_MODE) {
// Apply small, auditable editorial corrections after automated enrichment.
// These overrides only touch named detail fields; stories, identity, awards and posters stay intact.
const curatedOverrides = JSON.parse(await readFile(CURATED_DETAILS_PATH, "utf8"));
if (curatedOverrides.schemaVersion !== 1 || !curatedOverrides.records ||
    typeof curatedOverrides.records !== "object" || Array.isArray(curatedOverrides.records)) {
  throw new Error("Curated detail overrides are missing or invalid.");
}
const sourceRecordsByUid = new Map(uniqueRecords.map(record => [recordUid(record), record]));
const catalogEntriesByUid = new Map(entries);
let curatedOverrideCount = 0;
for (const [key, patch] of Object.entries(curatedOverrides.records)) {
  if (HAS_TARGET_UIDS && !ONLY_UIDS.has(key)) continue;
  const record = sourceRecordsByUid.get(key);
  const entry = catalogEntriesByUid.get(key);
  if (!record || !entry || !entry.details) {
    throw new Error("Curated detail override points to a missing catalog record: " + key);
  }
  if (!patch || typeof patch !== "object" || !patch.fields ||
      typeof patch.fields !== "object" || Array.isArray(patch.fields) ||
      !Array.isArray(patch.sources) || !patch.sources.length) {
    throw new Error("Malformed curated detail override: " + key);
  }
  const fields = Array.isArray(entry.details.fields) ? entry.details.fields : [];
  entry.details.fields = fields;
  const applyField = (label, value) => {
    if (typeof label !== "string" || !label.trim() ||
        typeof value !== "string" || !value.trim() || !isUsefulDetailValue(value)) {
      throw new Error("Unsafe curated detail value in " + key + ": " + String(label));
    }
    const current = fields.find(field => field?.label === label);
    if (current) current.value = value;
    else fields.push({ label, value });
  };
  for (const [label, value] of Object.entries(patch.fields)) applyField(label, value);
  for (const field of patch.extraFields || []) applyField(field?.label, field?.value);
  if (patch.plot) {
    const curatedText = sanitizeArabicPlotText(patch.plot.text, 950, record);
    const qualityIssues = storyQualityReviewIssues({ text: curatedText }, record);
    if (curatedText.length < 120 || qualityIssues.length || !isNarrativeArabicPlot(curatedText)) {
      throw new Error("Curated story failed narrative/quality validation for " + key +
        ": " + JSON.stringify(qualityIssues));
    }
    entry.plot = {
      ...(entry.plot || {}),
      text: curatedText,
      source: patch.plot.source,
      sourceUrl: patch.plot.sourceUrl,
      translationProvider: "Source-verified editorial",
      spoilerFree: true,
      verified: true,
      quality: "curated-editorial-verified",
      qualityReviewRequired: false,
      qualityReviewIssues: [],
      qualityReviewCheckedAt: now,
      workTitle: normalize(record.title),
      workYear: Number(record.year),
      workKind: record.kind,
      workId: savedImdbId(record, entry) || ""
    };
    entry.storyAudit = {
      ...(entry.storyAudit || {}),
      schemaVersion: 3,
      status: "verified",
      reason: "source-verified-editorial-story-correction",
      attemptedAt: now,
      candidateSource: patch.plot.source,
      translationProvider: "Source-verified editorial",
      translationChars: 0
    };
  }

  const sourceNames = [...new Set(patch.sources.map(value => String(value || "").trim()).filter(Boolean))];
  if (!sourceNames.length) throw new Error("Curated detail override has no source labels: " + key);
  let sourceField = fields.find(field => field?.label === "مصادر التفاصيل");
  if (!sourceField) {
    sourceField = { label: "مصادر التفاصيل", value: "" };
    fields.push(sourceField);
  }
  const existingSources = String(sourceField.value || "").split("·")
    .map(value => value.trim()).filter(isUsefulDetailValue);
  sourceField.value = [...new Set([...existingSources, ...sourceNames])].join(" · ");

  const requiredCoreLabels = [
    "المدة / متوسط مدة الحلقة", "المخرجون", "أبرز الممثلين",
    "بلد الإنتاج / المنشأ", "اللغة الأصلية"
  ];
  if (record.kind === "series") requiredCoreLabels.push("عدد المواسم", "حالة العرض");
  entry.details.quality = {
    ...(entry.details.quality || {}),
    filledCoreFields: requiredCoreLabels.filter(label =>
      isUsefulDetailValue(fields.find(field => field?.label === label)?.value)
    ).length,
    totalCoreFields: requiredCoreLabels.length,
    curatedOverrideSources: sourceNames,
    refreshedAt: now
  };
  entry.details.curatedOverride = {
    schemaVersion: 1,
    appliedAt: new Date(now).toISOString(),
    sources: sourceNames
  };
  entry.details.savedAt = now;
  curatedOverrideCount++;
}
console.log("Applied " + curatedOverrideCount + " source-verified curated detail overrides.");


}

if (STORY_ONLY_MODE) {
  // Apply only reviewed plot corrections; keep cast, detail fields and awards untouched.
  const curatedOverrides = JSON.parse(await readFile(CURATED_DETAILS_PATH, "utf8"));
  const sourceRecordsByUid = new Map(uniqueRecords.map(record => [recordUid(record), record]));
  let appliedStoryOverrides = 0;
  for (const [key, patch] of Object.entries(curatedOverrides.records || {})) {
    if (!ONLY_UIDS.has(key) || !patch?.plot) continue;
    const record = sourceRecordsByUid.get(key);
    const entry = previousRecords[key];
    if (!record || !entry) throw new Error("Curated story override points to a missing selected work: " + key);
    const curatedText = sanitizeArabicPlotText(patch.plot.text, 950, record);
    const issues = storyQualityReviewIssues({ text: curatedText }, record);
    if (curatedText.length < 120 || issues.length || !isNarrativeArabicPlot(curatedText) ||
        typeof patch.plot.source !== "string" || !patch.plot.source.trim() ||
        typeof patch.plot.sourceUrl !== "string" || !/^https:\/\//i.test(patch.plot.sourceUrl)) {
      throw new Error("Curated story-only correction failed source or narrative validation for " + key +
        ": " + JSON.stringify(issues));
    }
    entry.plot = {
      ...(entry.plot || {}),
      text: curatedText,
      source: patch.plot.source,
      sourceUrl: patch.plot.sourceUrl,
      ...(patch.plot.sourceTier === "official-original" ? { sourceTier: "official-original" } : {}),
      translationProvider: "Source-verified editorial",
      translationChars: 0,
      t: now,
      spoilerFree: true,
      verified: true,
      quality: "curated-editorial-verified",
      qualityReviewRequired: false,
      qualityReviewIssues: [],
      qualityReviewCheckedAt: now,
      workTitle: normalize(record.title),
      workYear: Number(record.year),
      workKind: record.kind,
      workId: savedImdbId(record, entry) || ""
    };
    entry.storyAudit = {
      ...(entry.storyAudit || {}),
      schemaVersion: 3,
      status: "verified",
      reason: "source-verified-editorial-story-correction",
      attemptedAt: now,
      candidateSource: patch.plot.source,
      translationProvider: "Official-source editorial",
      translationChars: 0
    };
    checkpoint.records[key] = entry;
    checkpoint.completed[key] = signature(record);
    appliedStoryOverrides++;
  }
  console.log("Applied " + appliedStoryOverrides +
    " source-verified curated story-only corrections; details/credits/awards were untouched.");
}

if (!STORY_ONLY_MODE) {
// Older checkpoints stored a Wikidata award-category QID as the recognition ID.
// The same award category can recur in multiple years, so persist a distinct event ID.
let normalizedWikidataAwardEventIds = 0;
for (const record of targetRecords) {
  const entry = previousRecords[recordUid(record)];
  for (const group of [entry?.awards?.oscars, entry?.awards?.other]) {
    for (const item of group?.items || []) {
      const id = String(item?.id || "").trim();
      if (!id.startsWith("http://www.wikidata.org/entity/") &&
          !id.startsWith("https://www.wikidata.org/entity/")) continue;
      const qid = id.slice(id.lastIndexOf("/") + 1);
      if (qid[0] !== "Q" || !/^[0-9]+$/.test(qid.slice(1))) continue;
      item.id = id + "|" + String(item.year || "undated");
      normalizedWikidataAwardEventIds++;
    }
  }
}
console.log("Normalized " + normalizedWikidataAwardEventIds +
  " Wikidata award event IDs with year-aware unique identifiers.");


}

function calculateOfficialSourceCoverage(originalOfficial, sourceVerifiedEditorial, total) {
  const denominator = Math.max(1, Number(total) || 0);
  const primaryOriginalSourceVerified = Math.max(0, Number(originalOfficial) || 0);
  const trustedSourceVerified = primaryOriginalSourceVerified +
    Math.max(0, Number(sourceVerifiedEditorial) || 0);
  return {
    primaryOriginalSourceVerified,
    primaryOriginalSourceCoveragePercent: Number(
      (primaryOriginalSourceVerified / denominator * 100).toFixed(2)
    ),
    trustedSourceVerified,
    trustedSourceCoveragePercent: Number(
      (trustedSourceVerified / denominator * 100).toFixed(2)
    )
  };
}

function buildOfficialSourceAudit(records, entriesByKey) {
  const report = {
    schemaVersion: 1, generatedAt: new Date(now).toISOString(), total: records.length,
    originalOfficial: 0, sourceVerifiedEditorial: 0, officialOrIndustry: 0,
    referenceDatabase: 0, aggregator: 0, encyclopediaFallback: 0, otherOrUnknown: 0,
    discoveredOfficialPages: 0, verifiedOfficialPages: 0, searchAttempts: 0, searchVerifiedPages: 0,
    broadSearchAttempts: 0, broadSearchDiscovered: 0, broadSearchVerifiedPages: 0,
    institutionalPagesDiscovered: 0, institutionalPremisesVerified: 0, institutionalSearchAttempts: 0,
    records: [], recordsNeedingOriginalSource: [], recordsNeedingPrimaryOriginalSource: [], recordsUsingWikipedia: []
  };
  for (const record of records) {
    const uid = recordUid(record), entry = entriesByKey[uid], plot = entry?.plot || {};
    const rank = isVerifiedStory(entry, record) ? storySourceRank(plot) : 0;
    const checks = Array.isArray(entry?.storyAudit?.sourceChecks) ? entry.storyAudit.sourceChecks : [];
    const direct = checks.find(item => item.source === "Official studio/platform/producer");
    const linked = checks.find(item => item.source === "Wikidata work official website");
    const companyLinked = checks.find(item => item.source === "Wikidata-linked official rights-holder website");
    const tmdbCompanyLinked = checks.find(item => item.source === "TMDB-linked official rights-holder website");
    const search = checks.find(item => item.source === "Official-source web search");
    const broadSearch = checks.find(item => item.source === "Broad official-source web search");
    const archiveSearch = checks.find(item => item.source === "Institutional archive search");
    report.institutionalPagesDiscovered += Math.max(0, Number(archiveSearch?.discovered) || 0);
    report.institutionalPremisesVerified += Math.max(0, Number(archiveSearch?.verifiedPremises) || 0);
    if (archiveSearch?.attempted === true) report.institutionalSearchAttempts++;
    report.discoveredOfficialPages += Math.max(0, Number(direct?.discovered) || 0) +
      Math.max(0, Number(linked?.discovered) || 0) +
      Math.max(0, Number(companyLinked?.discovered) || 0) +
      Math.max(0, Number(tmdbCompanyLinked?.discovered) || 0) +
      Math.max(0, Number(search?.discovered) || 0) +
      Math.max(0, Number(archiveSearch?.discovered) || 0) +
      Math.max(0, Number(broadSearch?.discovered) || 0);
    report.verifiedOfficialPages += Math.max(0, Number(direct?.verifiedPremises) || 0) +
      Math.max(0, Number(linked?.verifiedPremises) || 0) +
      Math.max(0, Number(companyLinked?.verifiedPremises) || 0) +
      Math.max(0, Number(tmdbCompanyLinked?.verifiedPremises) || 0) +
      Math.max(0, Number(search?.verifiedPremises) || 0) +
      Math.max(0, Number(archiveSearch?.verifiedPremises) || 0) +
      Math.max(0, Number(broadSearch?.verifiedPremises) || 0);
    if (search?.attempted === true) report.searchAttempts++;
    report.searchVerifiedPages += Math.max(0, Number(search?.verifiedPremises) || 0);
    if (broadSearch?.attempted === true) report.broadSearchAttempts++;
    report.broadSearchDiscovered += Math.max(0, Number(broadSearch?.discovered) || 0);
    report.broadSearchVerifiedPages += Math.max(0, Number(broadSearch?.verifiedPremises) || 0);
    if (rank === 7) report.originalOfficial++;
    else if (rank === 6) report.sourceVerifiedEditorial++;
    else if (rank === 4) report.referenceDatabase++;
    else if (rank === 3) report.officialOrIndustry++;
    else if (rank === 2) report.aggregator++;
    else if (rank === 1) report.encyclopediaFallback++;
    else report.otherOrUnknown++;
    const row = {
      uid, title: record.title, year: Number(record.year), kind: record.kind,
      source: plot.source || "", sourceUrl: plot.sourceUrl || "", sourceRank: rank,
      officialSource: rank >= 5,
      officialPagesDiscovered: Math.max(0, Number(direct?.discovered) || 0) +
        Math.max(0, Number(linked?.discovered) || 0) +
        Math.max(0, Number(companyLinked?.discovered) || 0) +
        Math.max(0, Number(tmdbCompanyLinked?.discovered) || 0) +
        Math.max(0, Number(search?.discovered) || 0) +
        Math.max(0, Number(archiveSearch?.discovered) || 0) +
        Math.max(0, Number(broadSearch?.discovered) || 0),
      officialSearchAttempted: search?.attempted === true || broadSearch?.attempted === true,
      broadOfficialSearchAttempted: broadSearch?.attempted === true,
      institutionalArchiveSearchAttempted: archiveSearch?.attempted === true,
      institutionalArchivePagesDiscovered: Math.max(0, Number(archiveSearch?.discovered) || 0),
      institutionalArchivePremisesVerified: Math.max(0, Number(archiveSearch?.verifiedPremises) || 0),
      officialPremisesVerified: Math.max(0, Number(direct?.verifiedPremises) || 0) +
        Math.max(0, Number(linked?.verifiedPremises) || 0) +
        Math.max(0, Number(companyLinked?.verifiedPremises) || 0) +
        Math.max(0, Number(tmdbCompanyLinked?.verifiedPremises) || 0) +
        Math.max(0, Number(search?.verifiedPremises) || 0) +
        Math.max(0, Number(archiveSearch?.verifiedPremises) || 0) +
        Math.max(0, Number(broadSearch?.verifiedPremises) || 0)
    };
    report.records.push(row);
    if (rank < 5) report.recordsNeedingOriginalSource.push(row);
    if (rank < 7) report.recordsNeedingPrimaryOriginalSource.push(row);
    if (rank === 1) report.recordsUsingWikipedia.push(row);
  }
  const coverageMetrics = calculateOfficialSourceCoverage(
    report.originalOfficial, report.sourceVerifiedEditorial, report.total
  );
  // Keep the legacy combined metric for compatibility; the deployment gate
  // must use primaryOriginalSourceCoveragePercent (rank 7 only).
  report.originalSourceVerified = coverageMetrics.trustedSourceVerified;
  report.originalSourceCoveragePercent = coverageMetrics.trustedSourceCoveragePercent;
  Object.assign(report, coverageMetrics);
  const sortByWork = (a, b) => a.year - b.year || a.title.localeCompare(b.title) || a.uid.localeCompare(b.uid);
  report.records.sort(sortByWork);
  report.recordsNeedingOriginalSource.sort(sortByWork);
  report.recordsNeedingPrimaryOriginalSource.sort(sortByWork);
  report.recordsUsingWikipedia.sort(sortByWork);
  return report;
}

const savedStoryQualityResult = markSavedStoryQualityDefects(uniqueRecords, Object.fromEntries(entries));
console.log("Saved-story quality quarantine: " + savedStoryQualityResult.marked +
  " records held for review · " + savedStoryQualityResult.crossWorkDuplicates +
  " share identical synopses · " + savedStoryQualityResult.crossWorkSharedSourceUrls +
  " reuse one official source URL across different works.");

let plotCount = 0, detailsCount = 0, completeDetailsCount = 0, oscarCount = 0;
let awardDbCount = 0, wikidataCount = 0, otherAwardCount = 0;
for (const record of uniqueRecords) {
  const entry = previousRecords[recordUid(record)];
  if (isVerifiedStory(entry, record)) plotCount++;
  if (entry.details?.fields?.length) detailsCount++;
  if (usefulCoreDetailsCount(entry) >= 4) completeDetailsCount++;
  if (entry.awards?.oscars) oscarCount++;
  if (entry.awards?.source === "AwardDB" && entry.awards?.other?.status === "available") awardDbCount++;
  if (String(entry.awards?.source || "").includes("Wikidata")) wikidataCount++;
  if (entry.awards?.other?.status === "available") otherAwardCount++;
}
const storyReport = buildStoryAuditSummary(uniqueRecords, baselineRecords, previousRecords, previous.generatedAt || null);
const officialSourceReport = buildOfficialSourceAudit(uniqueRecords, previousRecords);
const output = {
  schemaVersion: SCHEMA_VERSION,
  generatedAt: new Date(now).toISOString(),
  recordCount: entries.length,
  storyCount: plotCount,
  detailsCount,
  storyAudit: storyReport,
  records: Object.fromEntries(entries)
};
await mkdir(path.dirname(OUT_PATH), { recursive: true });
await writeFile(OUT_PATH, JSON.stringify(output));
await writeFile(STORY_AUDIT_PATH, JSON.stringify(storyReport));
await writeFile(OFFICIAL_SOURCE_AUDIT_PATH, JSON.stringify(officialSourceReport));
console.log("Wrote " + OUT_PATH);
console.log("OFFICIAL SOURCE AUDIT: " + JSON.stringify({
  originalSourceVerified: officialSourceReport.originalSourceVerified,
  total: officialSourceReport.total,
  originalSourceCoveragePercent: officialSourceReport.originalSourceCoveragePercent,
  primaryOriginalSourceCoveragePercent: officialSourceReport.primaryOriginalSourceCoveragePercent,
  primaryOriginalSourceVerified: officialSourceReport.primaryOriginalSourceVerified,
  trustedSourceCoveragePercent: officialSourceReport.trustedSourceCoveragePercent,
  trustedSourceVerified: officialSourceReport.trustedSourceVerified,
  originalOfficial: officialSourceReport.originalOfficial,
  sourceVerifiedEditorial: officialSourceReport.sourceVerifiedEditorial,
  stillNeedsPrimaryOriginalSource: officialSourceReport.recordsNeedingPrimaryOriginalSource.length,
  wikipediaFallbacks: officialSourceReport.encyclopediaFallback,
  referenceDatabase: officialSourceReport.referenceDatabase,
  verifiedOfficialPages: officialSourceReport.verifiedOfficialPages,
  searchAttempts: officialSourceReport.searchAttempts,
  searchVerifiedPages: officialSourceReport.searchVerifiedPages,
  institutionalPagesDiscovered: officialSourceReport.institutionalPagesDiscovered,
  institutionalPremisesVerified: officialSourceReport.institutionalPremisesVerified,
  institutionalSearchAttempts: officialSourceReport.institutionalSearchAttempts,
  stillNeedsOriginalSource: officialSourceReport.recordsNeedingOriginalSource.length
}));
const coverageAfterBuild = catalogCoverage(uniqueRecords, Object.fromEntries(entries));
console.log("Records: " + entries.length + " · verified stories: " + plotCount + " · detail rows: " + detailsCount + " · quality-passed details: " + completeDetailsCount + " · Oscar records: " + oscarCount + " · Wikidata records: " + wikidataCount + " · works with other awards: " + otherAwardCount + " · AwardDB full records: " + awardDbCount + " · reused in this run: " + reusedCount);
console.log("STORY AUDIT: " + JSON.stringify({
  status: storyReport.status,
  coveragePercent: storyReport.coveragePercent,
  verified: storyReport.verified,
  review: storyReport.review,
  missing: storyReport.missing,
  newStories: storyReport.delta.newStories,
  updatedStories: storyReport.delta.updatedStories,
  preservedStories: storyReport.delta.preservedStories,
  regressions: storyReport.delta.regressions,
  translationProviders: storyReport.translationProviders,
  missingReasons: storyReport.missingByReason
}));
if (process.env.GITHUB_STEP_SUMMARY) {
  const summaryLines = [
    "## Synopsis story audit", "",
    "| Metric | Result |", "|---|---:|",
    "| Status | " + storyReport.status + " |",
    "| Verified Arabic stories | " + storyReport.verified + " / " + storyReport.total + " |",
    "| Coverage | " + storyReport.coveragePercent + "% |",
    "| Stories needing review (original text preserved) | " + storyReport.review + " |",
    "| Missing stories | " + storyReport.missing + " |",
    "| Newly verified this run | " + storyReport.delta.newStories + " |",
    "| Updated existing stories | " + storyReport.delta.updatedStories + " |",
    "| Preserved existing stories | " + storyReport.delta.preservedStories + " |",
    "| Regressions | " + storyReport.delta.regressions + " |",
    "", "### Original-source coverage", "",
    "| Metric | Result |", "|---|---:|",
    "| Official / source-verified stories | " + officialSourceReport.originalSourceVerified + " / " + officialSourceReport.total + " |",
    "| Coverage | " + officialSourceReport.originalSourceCoveragePercent + "% |",
    "| Wikipedia fallbacks | " + officialSourceReport.encyclopediaFallback + " |",
    "| Official pages verified | " + officialSourceReport.verifiedOfficialPages + " |",
    "| Official-source search attempts | " + officialSourceReport.searchAttempts + " |",
    "| Verified via official-source search | " + officialSourceReport.searchVerifiedPages + " |",
    "| Institutional archive pages discovered | " + officialSourceReport.institutionalPagesDiscovered + " |",
    "| Institutional archive premises verified | " + officialSourceReport.institutionalPremisesVerified + " |",
    "| Institutional archive searches | " + officialSourceReport.institutionalSearchAttempts + " |",
    "| Works still needing an original source | " + officialSourceReport.recordsNeedingOriginalSource.length + " |",
    "", "### Verified story providers", "",
    ...Object.entries(storyReport.translationProviders).map(([provider, count]) => "- " + provider + ": " + count),
    "", "### Quality-review reasons", "",
    ...Object.entries(storyReport.reviewByReason).map(([reason, count]) => "- " + reason + ": " + count),
    "", "### Missing-story reasons", "",
    ...Object.entries(storyReport.missingByReason).map(([reason, count]) => "- " + reason + ": " + count)
  ];
  await appendFile(process.env.GITHUB_STEP_SUMMARY, summaryLines.join("\n") + "\n");
}
console.log("Missing-data audit after backfill: " + JSON.stringify({
  missing: coverageAfterBuild.missing,
  reviewRequired: coverageAfterBuild.reviewRequired
}));
if (!HAS_TARGET_UIDS) await rm(CHECKPOINT_PATH, { force: true });
console.log(HAS_TARGET_UIDS
  ? "Targeted synopsis update complete; all unrelated catalog entries were preserved. Its checkpoint is retained until the enclosing import commits, so downstream audit failures can resume without rebuilding completed records."
  : "Catalog and story audit written; checkpoint removed after final integrity checks.");
