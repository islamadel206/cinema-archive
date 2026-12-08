#!/usr/bin/env node
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = process.cwd();
const SEED_PATH = path.join(ROOT, 'data/recommendations-research.json');
const SOURCE_PATH = path.join(ROOT, 'assets/js/data.js');
const OUTPUT_PATH = path.join(ROOT, 'src/lib/recommendations.generated.ts');
const CATEGORIES = ['game-night'];

function normalize(value) {
  return String(value ?? '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

function uidFor(record) {
  if (typeof record?.uid === 'string' && record.uid) return record.uid;
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  const suffix = record.collectionKey === 'popularity' ? '-community' : '';
  return 'ca-' + collection + '-' + record.kind + '-' + record.year + '-' +
    stableSlug(record.slugTitle || record.title) + suffix;
}

const TMDB_GENRE_NAMES = new Map([
  [28, 'أكشن'], [12, 'مغامرة'], [16, 'رسوم متحركة'], [35, 'كوميديا'],
  [80, 'جريمة'], [99, 'وثائقي'], [18, 'دراما'], [10751, 'عائلي'],
  [14, 'فانتازيا'], [36, 'تاريخي'], [27, 'رعب'], [10402, 'موسيقى'],
  [9648, 'غموض'], [10749, 'رومانسية'], [878, 'خيال علمي'],
  [10770, 'تلفزيوني'], [53, 'إثارة'], [10752, 'حرب'], [37, 'غربي']
]);

function mapTmdbGenres(ids) {
  return [...new Set((Array.isArray(ids) ? ids : [])
    .map(id => TMDB_GENRE_NAMES.get(Number(id)))
    .filter(Boolean))];
}

function parseSource(source) {
  const sandbox = vm.createContext({});
  vm.runInContext(source +
    '\n;globalThis.__RECOMMENDATION_DATA={SERIES,MOVIES,OTHER_MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS};',
    sandbox, { timeout: 15000, filename: 'assets/js/data.js' });
  const data = sandbox.__RECOMMENDATION_DATA;
  for (const key of ['SERIES', 'MOVIES', 'OTHER_MOVIES', 'NETFLIX_SERIES', 'NETFLIX_MOVIES', 'POPULARITY_RECORDS']) {
    if (!Array.isArray(data?.[key])) throw new Error('تعذر قراءة المصدر الأساسي: ' + key);
  }
  return data;
}

function findArrayClosingBracket(source, name) {
  const expression = new RegExp('const\\s+' + name + '\\s*=\\s*\\[');
  const match = expression.exec(source);
  if (!match) throw new Error('تعذر العثور على قائمة ' + name + ' في ملف البيانات.');
  const opening = match.index + match[0].lastIndexOf('[');
  let depth = 0;
  let quote = '';
  let escaped = false;
  let lineComment = false;
  let blockComment = false;
  for (let index = opening; index < source.length; index++) {
    const ch = source[index];
    const next = source[index + 1];
    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') { blockComment = false; index++; }
      continue;
    }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (ch === '\\') { escaped = true; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; index++; continue; }
    if (ch === '/' && next === '*') { blockComment = true; index++; continue; }
    if (ch === '"' || ch === "'" || ch.charCodeAt(0) === 96) { quote = ch; continue; }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) return index;
    }
  }
  throw new Error('تعذر تحديد نهاية قائمة ' + name + '.');
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }));
  return results;
}

function allMovieRecords(data) {
  return [
    ...data.MOVIES.map(record => ({ ...record, __section: 'movie' })),
    ...data.OTHER_MOVIES.map(record => ({ ...record, __section: 'other-movies' })),
    ...data.NETFLIX_MOVIES.map(record => ({ ...record, __section: 'netflix-movie' })),
    ...data.POPULARITY_RECORDS.filter(record => record.kind === 'movie')
      .map(record => ({ ...record, __section: 'popularity-movie' }))
  ];
}

function findExisting(records, item) {
  const exact = records.filter(record =>
    record.kind === 'movie' &&
    Number(record.year) === Number(item.year) &&
    [record.title, ...(Array.isArray(record.titleAliases) ? record.titleAliases : [])]
      .some(title => normalize(title) === normalize(item.title))
  );
  const priority = record =>
    record.__section === 'movie' ? 4 :
    record.__section === 'netflix-movie' ? 3 :
    record.__section === 'popularity-movie' ? 2 : 1;
  exact.sort((a, b) => priority(b) - priority(a));
  return exact[0] || null;
}

async function fetchJson(url, timeoutMs = 12000, extraHeaders = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'CINEMA-ARCHIVE-Recommendations/1.0 (+https://github.com/islamadel206/cinema-archive)',
          ...extraHeaders
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) {
        const error = new Error('HTTP ' + response.status + ' from ' + new URL(url).hostname);
        if (response.status !== 408 && response.status !== 429 && response.status < 500) throw error;
        lastError = error;
      } else {
        return await response.json();
      }
    } catch (error) {
      lastError = error;
      const status = Number(String(error?.message || '').match(/HTTP (\d{3})/)?.[1] || 0);
      // Permanent client errors (notably a revoked TMDB key) should not
      // consume three network retries; move directly to the next provider.
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) break;
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 400));
  }
  throw new Error('بعد 3 محاولات: ' + String(lastError?.message || lastError || 'تعذر الاتصال'));
}

function tmdbCredentials() {
  const apiKey = String(process.env.TMDB_API_KEY || '').trim();
  const configuredToken = String(process.env.TMDB_READ_ACCESS_TOKEN || '').trim();
  // Some installations stored TMDB's v4 JWT under the older TMDB_API_KEY name.
  const inferredToken = !configuredToken &&
    /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(apiKey)
    ? apiKey : '';
  return { apiKey, accessToken: configuredToken || inferredToken };
}

async function fetchTmdbV3(apiPath, params = {}) {
  const { apiKey, accessToken } = tmdbCredentials();
  if (!apiKey && !accessToken) throw new Error('TMDB credentials are not configured.');
  const url = new URL('/3' + apiPath, 'https://api.themoviedb.org');
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
  if (accessToken) {
    return fetchJson(url.toString(), 15000, { Authorization: 'Bearer ' + accessToken });
  }
  url.searchParams.set('api_key', apiKey);
  return fetchJson(url.toString(), 15000);
}

function textValue(value) {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  if (!value || typeof value !== 'object') return '';
  return String(value.plainText || value.text || value.value || value.name || '').trim();
}

function candidatesFrom(payload) {
  const arrays = [
    payload?.titles, payload?.results,
    payload?.data?.titles, payload?.data?.results,
    payload?.data?.items, payload?.items
  ];
  const results = arrays.filter(Array.isArray).flat();
  if (payload?.title && typeof payload.title === 'object') results.push(payload.title);
  if (payload?.data?.title && typeof payload.data.title === 'object') results.push(payload.data.title);
  return [...new Set(results.filter(value => value && typeof value === 'object'))];
}

function imdbCandidateIdentity(record) {
  const id = String(record.id || record.titleId || record.title_id || '').trim();
  if (!/^tt\d{5,12}$/.test(id)) return null;
  const typeValue = record.titleType?.id || record.titleType?.text ||
    record.title_type?.id || record.title_type?.text ||
    record.type?.id || record.type?.text || record.type || '';
  const type = String(typeValue).toUpperCase().replace(/[ -]/g, '_');
  if (type && !['MOVIE', 'TV_MOVIE', 'FEATURE'].includes(type)) return null;
  const yearValue = record.startYear ?? record.start_year ??
    record.releaseYear?.year ?? record.releaseYear ??
    record.year ?? record.releaseDate?.year;
  if (Number(yearValue) !== Number(record.__requestedYear)) return null;
  const titleValues = [
    textValue(record.primaryTitle), textValue(record.titleText),
    textValue(record.title), textValue(record.name),
    textValue(record.originalTitle), textValue(record.originalTitleText)
  ].filter(Boolean);
  const names = titleValues.map(normalize);
  if (!names.includes(record.__requestedTitle)) return null;
  return id;
}

async function resolveImdbId(item) {
  const curatedId = String(item.imdb_id || item.imdbId || '').trim();
  if (curatedId) {
    if (!/^tt\d{5,12}$/.test(curatedId) || item.imdb_id_verified !== true ||
        String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + curatedId + '/') {
      throw new Error('معرّف IMDb المثبت في قائمة الترشيحات يفتقد إثباتًا مباشرًا من صفحة IMDb: ' + item.title);
    }
    item.genres = Array.isArray(item.genres) ? item.genres : [];
    return curatedId;
  }

  const reasons = [];
  const { apiKey, accessToken } = tmdbCredentials();

  // Use TMDB's exact title/year lookup first. Its external_ids endpoint returns
  // the canonical IMDb ID, then add-work independently verifies the same
  // title/year/IMDb triple before it modifies the authoritative catalog.
  if (apiKey || accessToken) {
    try {
      const payload = await fetchTmdbV3('/search/movie', {
        query: item.title, year: item.year
      });
      const results = Array.isArray(payload?.results) ? payload.results : [];
      const match = results.find(result =>
        Number(String(result.release_date || '').slice(0, 4)) === Number(item.year) &&
        [result.title, result.original_title].some(title => normalize(title) === normalize(item.title))
      );
      if (match?.id) {
        item.genres = mapTmdbGenres(match.genre_ids);
        const external = await fetchTmdbV3('/movie/' + match.id + '/external_ids');
        const id = String(external?.imdb_id || '').trim();
        if (/^tt\d{5,12}$/.test(id)) return id;
        reasons.push('TMDB returned no IMDb ID for the exact title/year match');
      } else {
        reasons.push('TMDB did not return an exact title/year match');
      }
    } catch (error) {
      reasons.push('TMDB: ' + String(error?.message || error).slice(0, 140));
    }
  }

  // Fallbacks are still bounded and identity-checked. Search ranking alone
  // never chooses a work: type, title, year and permanent IMDb ID must agree.
  const queryList = [item.title + ' ' + item.year, item.title];
  for (const query of queryList) {
    try {
      const url = new URL('https://api.imdbapi.dev/search/titles');
      url.searchParams.set('query', query);
      url.searchParams.set('limit', '15');
      const payload = await fetchJson(url.toString(), 9000);
      const candidates = candidatesFrom(payload).map(candidate => ({
        ...candidate,
        __requestedYear: item.year,
        __requestedTitle: normalize(item.title)
      }));
      const matches = candidates.map(imdbCandidateIdentity).filter(Boolean);
      if (matches.length) return matches[0];
    } catch (error) {
      reasons.push('IMDb: ' + String(error?.message || error).slice(0, 140));
    }
  }

  // The archive's poster pipeline already uses IMDb's public suggestion
  // endpoint. It does not need an API key; require an exact title, year and
  // movie type so a high-ranked but unrelated search row can never be picked.
  for (const query of [item.title + ' ' + item.year, item.title]) {
    try {
      const url = 'https://v3.sg.media-imdb.com/suggestion/x/' +
        encodeURIComponent(query) + '.json';
      const payload = await fetchJson(url, 9000);
      const rows = Array.isArray(payload?.d) ? payload.d : [];
      const match = rows.find(row => {
        const id = String(row?.id || '').trim();
        const title = String(row?.l || '').trim();
        const year = Number(row?.y);
        const qid = String(row?.qid || '').toLowerCase().replace(/[^a-z]/g, '');
        return /^tt\d{5,12}$/.test(id) &&
          normalize(title) === normalize(item.title) &&
          year === Number(item.year) &&
          (!qid || ['movie', 'feature'].includes(qid));
      });
      if (match) return String(match.id);
    } catch (error) {
      reasons.push('IMDb suggestion: ' + String(error?.message || error).slice(0, 140));
    }
  }

  try {
    const url = 'https://v3-cinemeta.strem.io/catalog/movie/top/search=' +
      encodeURIComponent(item.title + ' ' + item.year) + '.json';
    const payload = await fetchJson(url, 9000);
    const matches = (Array.isArray(payload?.metas) ? payload.metas : []).filter(meta => {
      const sourceTitle = normalize(meta.name || meta.title || '');
      const sourceYear = Number(String(meta.releaseInfo || meta.released || meta.year || '')
        .match(/\b(?:19|20)\d{2}\b/)?.[0]);
      return sourceTitle === normalize(item.title) && sourceYear === Number(item.year) &&
        (!meta.type || ['movie', 'feature'].includes(String(meta.type).toLowerCase()));
    });
    const id = String(matches[0]?.imdb_id || matches[0]?.id || '').trim();
    if (/^tt\d{5,12}$/.test(id)) return id;
  } catch (error) {
    reasons.push('Cinemeta: ' + String(error?.message || error).slice(0, 140));
  }

  throw new Error('لم أجد تطابق IMDb مؤكدًا لـ "' + item.title + '" (' + item.year + '). ' + reasons.join(' · '));
}



const GAME_NIGHT_FILM_TMDB_ID = 445571;
const GAME_NIGHT_REFERENCE = Object.freeze({ title: 'Game Night', year: 2018, imdbId: 'tt2704998', tmdbId: GAME_NIGHT_FILM_TMDB_ID });

function gameNightOverviewScore(overview) {
  const text = normalize(String(overview || ''));
  const signals = [
    /\b(?:couples?|husbands?|wives?|married|friends?|groups?|teams?|families|family|partners?|duos?|pairs?|roommates?|neighbors?|neighbours?|colleagues?|coworkers?|classmates?|siblings?|brothers?|sisters?)\b/,
    /\b(?:murder|mystery|detective|investigat\w*|kidnap\w*|robbery|heist|crime|criminal|thieves|thief|stolen|suspects?|missing|disappear\w*|conspiracy|hostage|blackmail|undercover|cops?|police|case|scam|fraud|hitmen|hitman|assassin|smuggl\w*|gangsters?|gang|mob|ransom|extortion|burglary|burglars?|killers?|killer|murderers?|body|corpse|con artist)\b/,
    /\b(?:accident\w*|mistaken|mistake|wrong|unexpected|chaos|plans?|schemes?|secrets?|game|night|caught|involv\w*|entangled|unravel\w*|twists?|trouble|pretend|fake|misadventure\w*|hijinks|hilarious|funny|wacky|go awry|goes wrong|spiral\w*|out of control|party|wedding|reunion|celebration|vacation|weekend|one night)\b/
  ];
  return signals.reduce((score, expression) => score + Number(expression.test(text)), 0);
}

async function translateOverviewToArabic(overview) {
  const text = String(overview || '').trim().slice(0, 1400);
  if (text.length < 45) throw new Error('TMDB overview is too short to support a similarity note.');
  const params = new URLSearchParams({
    client: 'gtx', sl: 'en', tl: 'ar', dt: 't', q: text
  });
  const payload = await fetchJson(
    'https://translate.googleapis.com/translate_a/single?' + params.toString(), 15000
  );
  if (!Array.isArray(payload?.[0])) throw new Error('Arabic translation returned an unexpected payload.');
  const translated = payload[0]
    .map(part => Array.isArray(part) ? String(part[0] || '') : '')
    .join('').replace(/\s+/g, ' ').trim();
  if (!translated || !/[\u0600-\u06FF]/.test(translated)) {
    throw new Error('Arabic translation returned no Arabic plot text.');
  }
  return translated;
}

function buildGameNightSimilarityNote(item, translatedOverview) {
  const premise = normalize(item.overview);
  const reasons = [];
  if (/\b(?:friends?|groups?|teams?|families|family|couples?|partners?|duos?|pairs?|siblings?|brothers?|sisters?|colleagues?|coworkers?|classmates?)\b/.test(premise)) {
    reasons.push('يجمع شخصيات مرتبطة أو فريقًا غير متجانس');
  }
  if (/\b(?:murder|mystery|detective|investigat\w*|kidnap\w*|robbery|heist|crime|criminal|thieves|stolen|suspects?|missing|disappear\w*|conspiracy|hostage|blackmail|undercover|police|case|scam|fraud|hitman|assassin|gang|ransom|burglary|killer|con artist)\b/.test(premise)) {
    reasons.push('ويورطهم في جريمة أو لغز أو تحقيق');
  }
  if (/\b(?:mistaken|mistake|wrong|pretend|fake|identity|disguise|secret|scheme|plan|heist|game|party|wedding|reunion|dinner|vacation|weekend|one night|go awry|goes wrong|out of control|chaos|trouble|unexpected|twists?)\b/.test(premise)) {
    reasons.push('ثم تتعقد الخطة بسبب الخداع وسوء التقدير والمفاجآت');
  }
  if (reasons.length < 2) {
    throw new Error('The discovery premise lacks enough explicit Game Night similarity signals.');
  }
  return 'وجه التشابه هنا هو ' + reasons.join('، ') +
    '. ملخص القصة الذي يوضح الرابط: ' + String(translatedOverview || '').trim();
}

async function discoverNextRecommendations(seed, records, posterManifest, targetCount = 40) {
  // Discovery combines the two lists anchored to Game Night itself with
  // narrowly constrained comedy+crime / comedy+mystery searches. Every result
  // still has to pass the three-part premise score below before IMDb lookup.
  const { apiKey, accessToken } = tmdbCredentials();
  console.log('Game Night discovery TMDB auth mode: ' +
    (accessToken ? 'v4 bearer token' : apiKey ? 'v3 API key' : 'missing'));
  if (!apiKey && !accessToken) {
    throw new Error('أضف TMDB_READ_ACCESS_TOKEN أو مفتاح TMDB API صالحًا إلى GitHub Actions Secrets.');
  }

  const candidatesByTmdbId = new Map();
  let page = Math.max(1, Number(seed.discoveryPage) || 1);

  // Small editorially reviewed set from film-to-film similarity lists for
  // Game Night. Resolve each IMDb ID through TMDB's external-ID endpoint,
  // then send it through the same IMDb rating, vote, dedupe and asset pipeline.
  const handReviewed = [
    { title: "The First Wives Club", year: 1996, fitScore: 4, note: "ثلاث صديقات قديمات يجتمعن بعد أزمة شخصية ويضعن خطة مشتركة للرد على أزواج سابقين؛ التحالف والأدوار المتفق عليها والخدع الاجتماعية تجعل الخطة سلسلة من المفاجآت الكوميدية." },
    { title: "Scary Movie", year: 2000, fitScore: 4, note: "مجموعة أصدقاء تجد نفسها وسط سلسلة جرائم يطاردها قاتل مجهول؛ محاولاتهم فهم ما يحدث وإخفاء أخطائهم تخلق لغزًا جماعيًا وفوضى ساخرة من أفلام المطاردة والتحقيق." },
    { title: "Better Watch Out", year: 2016, fitScore: 4, note: "ليلة واحدة في منزل هادئ تبدأ كحراسة منزل عادية ثم تتبدل فيها صورة الخطر ومن يمكن الوثوق به؛ سوء الفهم والخدع المتبادلة يقلبان الموقف إلى كوميديا سوداء متوترة." },
    { title: "Mousehunt", year: 1997, fitScore: 3, note: "شقيقان يرثان منزلًا ويحاولان التخلص من فأر يفسد خططهما؛ كل حيلة جديدة تفشل بطريقة أكبر من السابقة، فتتحول مهمة بسيطة إلى سلسلة من الخطط المرتجلة والفوضى." },
    { title: "Romy and Michele's High School Reunion", year: 1997, fitScore: 4, note: "صديقتان تستعدان للقاء خريجي المدرسة وتخترعان قصة نجاح لإبهار زملائهما؛ الحفاظ على الرواية المزيفة وسط تجمع مليء بالذكريات والأسئلة يصنع خدعًا ومواقف محرجة متصاعدة." },
    { title: "A Night at the Roxbury", year: 1998, fitScore: 3, note: "شقيقان يقضيان ليلة في محاولة دخول نادٍ مشهور، وتتعطل خطتهما بسبب سوء التقدير والتصرفات الاندفاعية؛ الاعتماد على بعضهما وسط المواقف الاجتماعية يصنع فوضى كوميدية متتابعة." },
    { title: "Waiting...", year: 2005, fitScore: 3, note: "طاقم مطعم يقضي نوبة عمل طويلة في مقالب وألعاب داخلية بين الزملاء والزبائن؛ التنافس والخدع الصغيرة وتداخل الشخصيات يحول المكان إلى سلسلة مواقف جماعية فوضوية." },
    { title: "Spies in Disguise", year: 2019, fitScore: 4, note: "جاسوس محترف يضطر للتعاون مع مخترع غير تقليدي بعد أن تتعقد مهمة سرية؛ التنكر وتبديل الأدوار والخطط التي لا تسير كما رُسمت تمنح القصة روح شراكة كوميدية ومطاردة." },
    { title: "The Frighteners", year: 1996, fitScore: 4, note: "رجل يستغل ادعاء التواصل مع الأشباح في خدع لجيرانه، ثم يجد نفسه أمام وفيات حقيقية وغموض يتطلب كشفه؛ انتقال الخدعة إلى تحقيق فعلي يجمع الكوميديا السوداء والتضليل." },
    { title: "Kingpin", year: 1996, fitScore: 4, note: "لاعب بولينغ سابق يرى في موهبة شاب فرصة للعودة إلى المنافسة والمال؛ يدخله في خطة تدريب واستغلال ومنافسة، فتتداخل اللعبة والمصالح والخدع بين الشريكين." },
    { title: "Mallrats", year: 1995, fitScore: 3, note: "صديقان يهربان إلى مركز تجاري بعد فشل علاقاتهما، ويلتقيان بمجموعة من الشخصيات في يوم مليء بالمواجهات والمقالب؛ تتعقد خططهما الاجتماعية مع كل لقاء وموقف غير متوقع." },
    { title: "The Parent Trap", year: 1998, fitScore: 4, note: "توأمتان تكتشفان أنهما انفصلتا عند الولادة فتتبادلان الهوية وتضعان خطة لجمع والديهما؛ التنكر وتنسيق الأدوار وإخفاء الحقيقة عن الكبار يصنع لعبة اجتماعية مليئة بالمفارقات." },
    { title: "Buffalo '66", year: 1998, fitScore: 4, note: "رجل يختطف شابة ويطلب منها تمثيل دور زوجته خلال زيارة عائلية، فتدخل معه في كذبة تتطلب الحفاظ على تفاصيلها أمام الجميع؛ هوية مزيفة وموقف اجتماعي مربك بنبرة كوميديا سوداء." },
    { title: "The Invention of Lying", year: 2009, fitScore: 4, note: "رجل يكتشف أنه يستطيع اختراع الأكاذيب في عالم لا يعرف الخداع، فيستغل الميزة لبناء روايات تغير علاقاته ومكانته؛ كل كذبة تفرض أخرى وتكشف لعبة اجتماعية متصاعدة." },
    { title: "Paul", year: 2011, fitScore: 4, note: "صديقان يلتقيان بكائن فضائي هارب خلال رحلة، فيتورطان في مطاردة مع جهات سرية؛ إخفاء هويته والتنسيق بين شخصيتين غير متشابهتين يحولان الطريق إلى سلسلة أخطاء ومفاجآت كوميدية." },
    { title: "She's the Man", year: 2006, fitScore: 4, note: "فتاة تتنكر في هيئة شقيقها لتدخل فريق كرة قدم وتثبت نفسها؛ إخفاء الهوية أمام زملائها وبناء علاقات على معلومة مزيفة يحول الحياة اليومية إلى لعبة أدوار ومواقف محرجة." },
    { title: "Intolerable Cruelty", year: 2003, fitScore: 4, note: "محامٍ متخصص في الطلاق يواجه امرأة تستخدم الزواج والمال ضمن خطط متبادلة؛ الطرفان يحاولان توقع خطوة الآخر وإخفاء نواياهما، فتتحول العلاقة إلى لعبة خداع ومناورة كوميدية." },
    { title: "Grown Ups", year: 2010, fitScore: 3, note: "مجموعة أصدقاء قدامى تجتمع في عطلة بعد سنوات من التفرق، وتعود المنافسات والذكريات بينهم؛ الأنشطة الجماعية والألعاب والخلافات الصغيرة تجعل اللقاء سلسلة من المواقف والفوضى العائلية." },
    { title: "The Girl Next Door", year: 2004, fitScore: 3, note: "مراهق يكتشف سرًا غير متوقع عن جارته الجديدة، ثم يحاول مساعدتها بينما تتشابك خططه مع أصدقائه وعالم المدرسة؛ إخفاء الحقيقة والمواقف الاجتماعية يجرّ المجموعة إلى مغامرة كوميدية." },
    { title: "Friday", year: 1995, fitScore: 4, note: "صديقان يقضيان يومًا عاديًا في الحي لكنهما يتورطان في خلافات ومطالبات ومشكلات مع أشخاص من حولهما؛ سلسلة قرارات سريعة وسوء تقدير تحول اليوم إلى فوضى جريمة كوميدية." },
    { title: "To Die For", year: 1995, fitScore: 4, note: "امرأة تطمح للشهرة تستغل مجموعة مراهقين وتدفعهم إلى خطة خطيرة ضد زوجها؛ التلاعب بالروايات وتوجيه الآخرين وإخفاء الدوافع يصنع جريمة ذات طابع ساخر." },
    { title: "The Game Plan", year: 2007, fitScore: 3, note: "لاعب كرة قدم معتاد على السيطرة على حياته يفاجأ بظهور ابنة لم يكن يعرفها؛ محاولاته تنظيم وقته وإخفاء ارتباكه أمام المحيطين به تنهار في سلسلة مواقف عائلية جماعية." },
    { title: "The Wedding Singer", year: 1998, fitScore: 3, note: "مغنٍ يعمل في حفلات الزفاف يدخل في علاقة مع امرأة مخطوبة، وتتشابك المناسبات والتحضيرات مع محاولاته إخفاء مشاعره؛ أجواء الحفلات وسوء التوقيت تصنع مفارقات اجتماعية." },
    { title: "Bottle Rocket", year: 1996, fitScore: 4, note: "ثلاثة أصدقاء يضعون خطة سرقة بسيطة ثم يحاولون تنفيذها والهروب بعدها؛ افتقارهم للخبرة وتضارب الأدوار يجعل العملية تتحول إلى سلسلة أخطاء ومواقف جريمة كوميدية." },
    { title: "Hard Eight", year: 1996, fitScore: 4, note: "مقامر مخضرم يأخذ شابًا تحت جناحه ويعلمه قواعد الكازينو، لكن العلاقات والديون والمصالح الخفية تعقد الأمور؛ الثقة والمراهنات والأسرار تصبح لعبة حسابات بين الشخصيات." },
    { title: "Swingers", year: 1996, fitScore: 4, note: "مجموعة أصدقاء تتنقل بين السهرات واللقاءات لمساعدة أحدهم على تجاوز انفصال؛ الأدوار الاجتماعية ومحاولات الظهور بثقة والمواقف المرتجلة تصنع كوميديا جماعية عن سوء التقدير." },
    { title: "Wolfs", year: 2024, note: "خبيران لإخفاء آثار الجرائم يُستدعيان إلى الواقعة نفسها؛ ليلة عمل واحدة تتحول إلى سلسلة من الأخطاء والخدع، ويضطر المتنافسان للتعاون رغم اختلاف أساليبهما." },
    { title: "The Trip", year: 2021, note: "زوجان يذهبان إلى كوخ منعزل وكل منهما يخفي نية خطيرة تجاه الآخر؛ تتدخل أحداث غير محسوبة فتنهار الخطة في كوميديا سوداء مليئة بالمفاجآت." },
    { title: "The Instigators", year: 2024, note: "لصان غير متجانسين يشاركان في سرقة سياسية ثم تفشل العملية؛ الهرب وتضارب المصالح وسوء التخطيط يحولون المهمة إلى فوضى ومطاردات." },
    { title: "Money Talks", year: 1997, note: "محتال صغير يلتقي مراسلًا تلفزيونيًا فيتورطان في جريمة وأموال مسروقة؛ سوء الفهم والإعلام والشرطة يلاحقون الثنائي ويقلبون كل خطة." },
    { title: "Gringo", year: 2018, note: "موظف عادي يجد نفسه وسط اختطاف ومؤامرة شركات ومجرمين؛ تتقاطع خطط عدة أطراف وتنكشف الأكاذيب فتخرج الأمور عن السيطرة." },
    { title: "Free Fire", year: 2016, note: "لقاء صفقة سلاح بين مجموعات متنافسة يتحول إلى مواجهة مغلقة؛ كل طرف يخفي مصلحته وتفسد الأخطاء خطة الجميع في فوضى جريمة سوداء." },
    { title: "Girls Trip", year: 2017, note: "أربع صديقات يجتمعن في رحلة واحتفال يعيدان علاقتهن؛ الأسرار والمنافسة والمواقف المحرجة تجعل العطلة سلسلة من الفوضى التي لا يمكن توقعها." },
    { title: "The Lovebirds", year: 2020, note: "زوجان على وشك الانفصال يشهدان جريمة بالصدفة ويُتهمان بها؛ يحاولان كشف الحقيقة خلال ليلة مليئة بالمطاردات وسوء الفهم والعمل القسري كفريق." },
    { title: "Mr. Right", year: 2015, note: "امرأة تبدأ علاقة مع رجل غامض ثم تكتشف أنه قاتل محترف؛ ماضيه يجر الاثنين إلى مطاردات وخدع ومواقف كوميدية لا يمكن السيطرة عليها." },
    { title: "The Hitman's Wife's Bodyguard", year: 2021, note: "حارس محترف يُجبر على حماية قاتل وزوجته وسط مؤامرة دولية؛ شراكة متنافرة ومطاردات وأخطاء كوميدية تغيّر مسار المهمة باستمرار." },
    { title: "Small Time Crooks", year: 2000, note: "مجموعة أصدقاء تضع خطة بسيطة لسرقة بنك ثم تتورط في نجاح لم تتوقعه؛ المال والطمع والخدع تقلب هدف العملية إلى سلسلة مواقف عبثية." },
    { title: "One Night at McCool's", year: 2001, note: "ليلة واحدة تربط عدة أشخاص بجريمة وامرأة غامضة؛ تتضارب رواياتهم ومصالحهم، وتكشف القصة كيف تتشابك الأكاذيب مع كوميديا سوداء." },
    { title: "The Perfect Getaway", year: 2009, fitScore: 4, note: "زوجان يقضيان عطلة في جزيرة مع مسافرين آخرين، ثم تظهر أخبار جرائم تجعل كل رفيق محتملًا؛ الشك وتبدل الهوية يقلبان الرحلة إلى لعبة ثقة." },
    { title: "The Invitation", year: 2015, fitScore: 4, note: "رجل يحضر عشاءً مع أصدقاء قدامى في منزل مضيفين يبدوان طبيعيين؛ تفاصيل مقلقة وأسرار قديمة تجعل اللقاء الاجتماعي يتحول إلى لغز متوتر." },
    { title: "The Producers", year: 2005, note: "منتجان يخططان لتمويل مسرحية فاشلة بقصد الاحتيال على المستثمرين؛ لكن الخطة تنقلب عندما ينجح العرض، فتبدأ سلسلة من محاولات إخفاء الحقيقة." },
    { title: "Due Date", year: 2010, note: "رجل مضطر للسفر مع غريب لا يشبهه في شيء للوصول إلى موعد مهم؛ كل قرار مرتجل يفسد الرحلة ويورطهما في مواقف ومطاردات متصاعدة." },
    { title: "Old School", year: 2003, note: "ثلاثة أصدقاء يحاولون استعادة أيام الجامعة بتأسيس أخوية قرب الحرم؛ المنافسة والحفلات والقرارات الطائشة تحول مشروعهم إلى فوضى اجتماعية." },
    { title: "Road Trip", year: 2000, note: "أربعة أصدقاء ينطلقون في رحلة طويلة لاستعادة شريط أُرسل بالخطأ؛ محاولات إصلاح الخطأ تتوالى معها المغامرات وسوء التقدير والمواقف المحرجة." },
    { title: "Sex Drive", year: 2008, note: "شاب ينطلق مع صديقيه في رحلة لمقابلة فتاة تعرف إليها عبر الإنترنت؛ كذبة صغيرة وقرارات مرتجلة تحوّل الطريق إلى سلسلة مغامرات فوضوية." },
    { title: "Accepted", year: 2006, note: "بعد رفضه من الجامعات، ينشئ شاب مؤسسة تعليمية مزيفة ويجمع حولها أصدقاء وطلابًا؛ تتضخم الكذبة ويتحول المشروع المرتجل إلى ورطة جماعية." },
    { title: "Van Wilder", year: 2002, note: "طالب جامعي يحوّل الحفلات والمقالب إلى مشروع اجتماعي دائم؛ عندما تدخل الصحافة والعلاقات الشخصية في الصورة تتعقد خططه وتنكشف الأكاذيب." },
    { title: "Sisters", year: 2015, note: "أختان تقرران إقامة حفلة أخيرة في منزل طفولتهما قبل بيعه؛ يعود الأصدقاء وتختلط الخلافات القديمة بالمفاجآت فتخرج السهرة عن السيطرة." },
    { title: "The Inbetweeners Movie", year: 2011, poster_url: "https://image.tmdb.org/t/p/original/ph4UPNxIricWqiQpfzQBQWsMlu4.jpg", note: "أربعة أصدقاء يسافرون إلى اليونان بعد التخرج بحثًا عن عطلة مثالية؛ اختلاف الطباع والقرارات السيئة يحول الرحلة إلى مواقف جماعية متلاحقة." },
    { title: "EuroTrip", year: 2004, note: "مجموعة أصدقاء تنطلق عبر أوروبا بعد سوء فهم في علاقة عبر الإنترنت؛ اللغة والهوية والقرارات المرتجلة تصنع سلسلة من المواقف غير المتوقعة." },
    { title: "Bad Moms", year: 2016, note: "ثلاث أمهات يقررن التمرد على التوقعات الاجتماعية وتنظيم حياتهن بطريقتهن؛ التحالفات والحفلات والمواقف المحرجة تحوّل الخطة إلى فوضى مرحة." },
    { title: "Just Go with It", year: 2011, note: "رجل يطلب من مساعدته تمثيل دور زوجته لتغطية كذبة قديمة، ثم تمتد الحيلة إلى رحلة عائلية؛ الأدوار المزيفة تزيد الارتباك والمواقف الكوميدية." },
    { title: "Man Up", year: 2015, note: "امرأة تُخطأ بهويتها في موعد أعمى فتقرر مواصلة التمثيل؛ خلال ليلة واحدة تتراكم الأكاذيب وسوء الفهم والمواقف التي يصعب الخروج منها." },
    { title: "Bring It On", year: 2000, note: "قائدة فريق تشجيع تكتشف أن روتين فريقها سُرق من مدرسة منافسة؛ تبدأ منافسة تعتمد على كشف الخدعة وإعداد خطة جديدة قبل البطولة." },
    { title: "School of Rock", year: 2003, note: "موسيقي ينتحل صفة مدرس ويجمع طلابًا لتكوين فرقة سرية؛ الحفاظ على الخدعة والاستعداد للمسابقة يورطان الجميع في خطة جماعية مضحكة." },
    { title: "Pitch Perfect", year: 2012, note: "طالبة تنضم إلى مجموعة غناء جامعية متنافرة تستعد لمسابقة؛ المنافسة والخلافات ومحاولات تغيير القواعد تصنع مواقف جماعية وخططًا مرتجلة." },
    { title: "Pitch Perfect 2", year: 2015, note: "بعد أزمة علنية، تحاول مجموعة الغناء استعادة مكانتها عبر مسابقة دولية؛ ضغط الوقت وتضارب الشخصيات يضعان الفريق في مواقف متتابعة." },
    { title: "The Full Monty", year: 1997, note: "مجموعة رجال عاطلين يبتكرون عرضًا غير مألوف لجمع المال؛ توزيع الأدوار والتدريب وإخفاء الخطة عن المحيطين يصنع فوضى كوميدية جماعية." },
    { title: "The Family Stone", year: 2005, note: "زيارة خطيب إلى عائلة خطيبته خلال عطلة تجمع الجميع تحت سقف واحد؛ أسرار ومواقف محرجة واختلافات قديمة تجعل اللقاء العائلي متوترًا." },
    { title: "Big Daddy", year: 1999, note: "رجل يتبنى طفلًا على نحو مرتجل ليبدو مسؤولًا أمام حبيبته؛ كذبة بسيطة تستدعي تدخل الأصدقاء والعائلة وتكبر آثارها يومًا بعد يوم." },
    { title: "The Best Man Holiday", year: 2013, note: "أصدقاء قدامى يجتمعون في عطلة بعد سنوات من الغياب؛ عودة العلاقات والأسرار والتنافس تجعل اللقاء الجماعي مليئًا بالمفاجآت والتوتر." },
    { title: "Starsky & Hutch", year: 2004, note: "شرطيان مختلفان في الطباع يعملان متخفيين لكشف شبكة مخدرات؛ سوء التفاهم والخطط المرتجلة والشراكة الساخرة تقود إلى مطاردات ومواقف عبثية." },
    { title: "Bad Trip", year: 2021, note: "صديقان ينطلقان في رحلة طريق تتخللها مقالب ومواقف حقيقية مع أشخاص لا يعرفون أنهما يصوران؛ تتصاعد الفوضى مع كل محاولة للهرب." },
    { title: "Vacation Friends", year: 2021, note: "زوجان يتعرفان على زوجين أكثر اندفاعًا خلال عطلة استثنائية؛ عندما تتداخل الصداقة مع الحياة اليومية تنكشف أسرار وتعود الفوضى إلى المجموعة." },
    { title: "The Art of Self-Defense", year: 2019, note: "رجل خجول ينضم إلى نادٍ للفنون القتالية بعد حادث اعتداء؛ قواعد المكان الغريبة وأسرار أعضائه تكشف لعبة نفوذ وسخرية من الجماعات المغلقة." },
    { title: "The Dinner Game", year: 1998, note: "مجموعة أصدقاء تنظم عشاءً أسبوعيًا لاختيار أكثر الضيوف غرابة والسخرية منهم؛ سوء تقدير المضيف يقلب اللعبة الاجتماعية عليه طوال الأمسية." },
    { title: "American Pie", year: 1999, note: "أصدقاء في المدرسة الثانوية يضعون اتفاقًا لإثبات نضجهم قبل التخرج؛ الحفلات والأكاذيب والمقالب تجعل خطتهم الجماعية تتعثر في مواقف محرجة." },
    { title: "American Pie 2", year: 2001, note: "مجموعة الأصدقاء تعود في عطلة صيفية واحدة وتستأجر منزلًا للاجتماع؛ محاولات تنظيم الحفلات والعلاقات الجديدة تنقلب إلى سلسلة من المواقف الفوضوية." },
    { title: "American Wedding", year: 2003, note: "الزفاف يجمع الأصدقاء والعائلة في سلسلة استعدادات ومفاجآت؛ الأكاذيب الصغيرة والتدخلات غير المحسوبة تهدد بإفساد المناسبة قبل اكتمالها." },
    { title: "American Reunion", year: 2012, note: "أصدقاء المدرسة يعودون إلى لمّة تخرج بعد سنوات؛ المقارنات والذكريات والأسرار القديمة تعيد إشعال المنافسة والمواقف المحرجة بينهم." },
    { title: "This Is the End", year: 2013, note: "مجموعة أصدقاء ومشاهير يجتمعون في حفلة منزلية قبل وقوع كارثة مفاجئة؛ الخلافات والتحالفات ومحاولات النجاة تحوّل اللقاء إلى فوضى ساخرة." },
    { title: "Harold & Kumar Go to White Castle", year: 2004, note: "صديقان يخرجان ليلًا في مهمة بسيطة للحصول على الطعام، لكن سلسلة مصادفات ومطاردات وسوء فهم تحوّل المشوار إلى مغامرة طويلة." },
    { title: "Harold & Kumar Escape from Guantanamo Bay", year: 2008, note: "بعد سوء فهم في المطار، يجد الصديقان نفسيهما مطاردين عبر البلاد؛ الهوية والاتهامات الخاطئة والقرارات المرتجلة تصنع كوميديا مطاردة." },
    { title: "Fanboys", year: 2009, note: "مجموعة أصدقاء تنطلق في رحلة لاقتحام مزرعة سينمائية والحصول على نسخة مبكرة من فيلم؛ خطة مجنونة تتعقد مع كل محطة ومواجهة." },
    { title: "Take Me Home Tonight", year: 2011, note: "شاب يعود إلى حفل خريجين ويحاول استغلال ليلة واحدة لتغيير صورته أمام أصدقائه؛ الخطط العاطفية والحفلات تقوده إلى مواقف متشابكة." },
    { title: "Happiest Season", year: 2020, note: "امرأة ترافق حبيبتها إلى تجمع عائلي في العطلة دون أن تكشف حقيقة علاقتهما؛ إخفاء الهوية وتوقعات الأسرة يصنعان توترًا ومفارقات اجتماعية." },
    { title: "Daddy's Home", year: 2015, note: "رجل يحاول أن يكون الأب المثالي لطفلي زوجته، لكن عودة الأب البيولوجي تشعل منافسة؛ التحديات والخطط الصغيرة تتحول إلى صراع كوميدي." },
    { title: "Daddy's Home 2", year: 2017, note: "يحاول أبوان تنظيم عطلة عائلية مشتركة، لكن وصول والديهما يضاعف الاختلافات؛ كل محاولة للسيطرة على المناسبة تزيد الفوضى والمواقف المحرجة." },
    { title: "Office Space", year: 1999, note: "مجموعة موظفين ساخطين تخطط للاحتيال على شركتهم عبر خلل مالي صغير؛ تنفيذ الخطة وإخفاء آثارها يوقعهم في مفارقات كوميدية متصاعدة." },
    { imdbId: 'tt8946378', title: 'Knives Out', year: 2019,
      note: 'جريمة داخل تجمع عائلي مغلق، محقق وأسرار متضاربة وألغاز متتابعة بنبرة كوميدية' },
    { imdbId: 'tt7798634', title: 'Ready or Not', year: 2019,
      note: 'لعبة اجتماعية بين عائلة تتحول إلى مطاردة فوضوية؛ أقرب الأمثلة لفكرة اللعبة التي تنقلب إلى خطر' },
    { imdbId: 'tt7040874', title: 'A Simple Favor', year: 2018,
      note: 'صداقة بين امرأتين تتحول إلى اختفاء وتحقيق وأسرار ومفاجآت سوداء' },
    { imdbId: 'tt11564570', title: 'Glass Onion: A Knives Out Mystery', year: 2022,
      note: 'مجموعة أصدقاء على جزيرة في لعبة غموض وجريمة مليئة بالخدع والانقلابات' },
    { imdbId: 'tt3799694', title: 'The Nice Guys', year: 2016,
      note: 'ثنائي غير متوافق يحقق في قضية معقدة وسط مواقف عبثية وكوميديا جريمة' },
    { imdbId: 'tt2854926', title: 'Tag', year: 2018,
      note: 'مجموعة أصدقاء تحول لعبة مطاردة إلى فوضى ومواقف كوميدية متصاعدة؛ تشابه مباشر في روح اللعب الجماعي' },
    { imdbId: 'tt1670345', title: 'Now You See Me', year: 2013,
      note: 'فريق من المخادعين يدخل لعبة قط وفأر مليئة بالألغاز والخدع والتحقيقات والمفاجآت' },
    { imdbId: 'tt8367814', title: 'The Gentlemen', year: 2019,
      note: 'شبكة جريمة كوميدية متعددة الأطراف؛ خطط ومساومات وانقلابات متتابعة تتحول إلى فوضى ساخرة' },
    { imdbId: 'tt2005151', title: 'War Dogs', year: 2016,
      note: 'صديقان يدخلان صفقة سلاح أكبر من قدرتهما؛ سلسلة أخطاء ومخاطر ومواقف جريمة كوميدية تتصاعد' },
    { imdbId: 'tt12593682', title: 'Bullet Train', year: 2022,
      note: 'مجموعة قتلة بأهداف متقاطعة داخل قطار واحد؛ هويات وأسرار وسوء تفاهم وفوضى جريمة كوميدية سريعة' },
    { imdbId: 'tt2294449', title: '22 Jump Street', year: 2014,
      note: 'ثنائي شرطة متنكر يحقق في شبكة مخدرات وسط أخطاء ومطاردات ومواقف كوميدية متصاعدة' },
    { imdbId: 'tt1618434', title: 'Murder Mystery', year: 2019,
      note: 'زوجان عاديان في رحلة تتحول إلى اتهام بجريمة وتحقيق ومفاجآت ومواقف كوميدية متصاعدة' },
    { imdbId: 'tt1723121', title: "We're the Millers", year: 2013,
      note: 'مجموعة تتظاهر بأنها عائلة لتنفيذ عملية تهريب؛ سلسلة أخطاء وسوء تفاهم ومواقف إجرامية عبثية' },
    { imdbId: 'tt7991608', title: 'Red Notice', year: 2021,
      note: 'محقق وفريق لصوص يدخلون لعبة قط وفأر وخداع متبادل وخطط تتغير باستمرار وسط كوميديا جريمة' },
    { imdbId: 'tt5164214', title: "Ocean's Eight", year: 2018,
      note: 'فريق من النساء يخطط لعملية سرقة وسط مناسبة مزدحمة وخدع وأدوار مزدوجة وتوقيت فوضوي' },
    { imdbId: 'tt8629748', title: 'Spenser Confidential', year: 2020,
      note: 'محقق سابق وشريك غير متوقع يتورطان في تحقيق جريمة وفساد ومطاردات ومواقف كوميدية متصاعدة' },
    { imdbId: 'tt9764362', title: 'The Menu', year: 2022,
      note: 'مجموعة ضيوف في تجربة طعام مغلقة تتحول إلى لغز خطير؛ تجمع اجتماعي ومفاجآت سوداء وتصاعد غير متوقع' },
    { imdbId: 'tt3531824', title: 'Nerve', year: 2016,
      note: 'لعبة تحديات جماعية عبر الإنترنت تتصاعد من جرأة بسيطة إلى مخاطر حقيقية وتلاعب بهوية اللاعبين' },
    { imdbId: 'tt0884732', title: 'The Wedding Ringer', year: 2015,
      note: 'خطة اجتماعية لخداع الجميع بشأن أصدقاء العريس تتحول إلى سلسلة مواقف فوضوية خلال مناسبة واحدة' },
    { imdbId: 'tt0910936', title: 'Pineapple Express', year: 2008,
      note: 'صديقان يشهدان جريمة فيتورطان مع عصابة ومطاردات؛ كوميديا جريمة قائمة على أخطاء تتصاعد وفوضى متلاحقة' },
    { imdbId: 'tt3381008', title: 'The Brothers Grimsby', year: 2016,
      note: 'أخوان غير متوافقين يتورطان في مؤامرة تجسس ومطاردات دولية؛ كوميديا جريمة ومواقف عبثية متصاعدة' },
    { imdbId: 'tt5308322', title: 'Happy Death Day', year: 2017,
      note: 'طالبة تُقتل في يوم عيد ميلادها وتعيد اليوم نفسه؛ تحاول كشف هوية القاتل وسط لغز متكرر وكوميديا سوداء' },
    { imdbId: 'tt0425061', title: 'Get Smart', year: 2008,
      note: 'عميل غير متمرس وشريكة محترفة يحاولان إحباط منظمة تجسس؛ هويات متبدلة وخطط تفشل ومواقف كوميدية متتابعة' },
    { imdbId: 'tt1800241', title: 'American Hustle', year: 2013,
      note: 'محتالان يتورطان مع عميل FBI في عملية خداع واسعة؛ تنقلب الخطط والتحالفات مع سلسلة من الخدع والازدواجية' },
    { imdbId: 'tt1959563', title: "The Hitman's Bodyguard", year: 2017,
      note: 'حارس شخصي مضطر لحماية قاتل محترف؛ ثنائي متنافر وسط مطاردة وجريمة ومواقف كوميدية تتصاعد خلال مهمة واحدة' },
    { imdbId: 'tt1489889', title: 'Central Intelligence', year: 2016,
      note: 'صديقان قديمان يُسحبان إلى عملية استخباراتية بعد عودة أحدهما بهوية جديدة؛ سوء فهم ومطاردات ومؤامرة كوميدية' },
    { imdbId: 'tt0335438', title: 'Starsky & Hutch', year: 2004,
      note: 'شرطيان مختلفان يحققان في شبكة إجرامية؛ تنكر ومخبرون وخطط مرتجلة وكوميديا ثنائية فوضوية' },
    { imdbId: 'tt15489576', title: 'Wolfs', year: 2024,
      note: 'خبيران لإخفاء آثار الجرائم يُستدعيان للمهمة نفسها؛ ليلة واحدة تتحول إلى سلسلة أخطاء ومفاجآت بين شريكين متنافسين' },
    { imdbId: 'tt1660648', title: 'Ricky Stanicky', year: 2024,
      note: 'ثلاثة أصدقاء يخترعون شخصًا وهميًا لتغطية مقلب قديم؛ تستمر الكذبة سنوات ثم تنهار في مناسبة اجتماعية وتتحول إلى فوضى' },
    { imdbId: 'tt1638355', title: 'The Man from U.N.C.L.E.', year: 2015,
      note: 'عميلان من دولتين متنافستين وشريكة ثالثة يدخلون مهمة سرية؛ خطط وخداع وتبديل ولاءات وكوميديا تجسس' },
    { imdbId: 'tt0349903', title: "Ocean's Twelve", year: 2004,
      note: 'فريق لصوص يعود في عملية سرقة جديدة بعد انكشاف هوياتهم؛ تحديات متبادلة وخدع وخطط متشابكة بين عدة أطراف' },
    { imdbId: 'tt0496806', title: "Ocean's Thirteen", year: 2007,
      note: 'فريق أصدقاء ينفذ خطة سرقة معقدة داخل فندق وكازينو؛ تنكر وتوقيت وأدوار مزدوجة ومفاجآت متتابعة' },
    { imdbId: 'tt0429493', title: 'The A-Team', year: 2010,
      note: 'فريق سابق يُتهم بجريمة لم يرتكبها ويخطط لإثبات براءته عبر عمليات خداع وتنكر ومهمات تنقلب إلى فوضى' },
    { imdbId: 'tt9484998', title: 'Palm Springs', year: 2020,
      note: 'وصيفة شرف وضيف زفاف يعلقان في اليوم نفسه؛ سر مشترك ولعبة متكررة ومواقف اجتماعية تتحول إلى فوضى كوميدية' },
    { imdbId: 'tt15489576', title: 'Wolfs', year: 2024,
      note: 'خبيران لإخفاء آثار الجرائم يُستدعيان للمهمة نفسها؛ ليلة واحدة تتحول إلى سلسلة أخطاء ومفاجآت بين شريكين متنافسين' },
    { imdbId: 'tt1488555', title: 'The Change-Up', year: 2011,
      note: 'صديقان يستيقظان بعد ليلة سكر في جسدي بعضهما؛ هويات متبدلة ومحاولات لإصلاح الأخطاء قبل أن تتفاقم الفوضى' },
    { imdbId: 'tt2381941', title: 'Focus', year: 2015,
      note: 'محتال محترف وشريكته يدخلان لعبة خداع وسرقة تقوم على قراءة الناس والتضليل وتبديل الخطط والانقلابات' },
    { imdbId: 'tt32565993', title: 'The Sheep Detectives', year: 2026,
      note: 'مجموعة أغنام تحاول حل جريمة قتل راعيها؛ لغز جماعي كوميدي وتحقيق قائم على clues وتضارب الاستنتاجات' },
    { imdbId: 'tt33978029', title: 'Ready or Not 2: Here I Come', year: 2026,
      note: 'لعبة بقاء عائلية تتحول إلى مطاردة وجريمة؛ تكملة مباشرة لفكرة اللعبة القاتلة والفوضى الكوميدية' },
    { imdbId: 'tt0988045', title: 'Sherlock Holmes', year: 2009,
      note: 'محقق وشريكه يفكان سلسلة جرائم وألغاز بخدع واستنتاجات ومواقف ساخرة وحركة سريعة' },
    { imdbId: 'tt9893250', title: 'I Care a Lot', year: 2020,
      note: 'محتالة تدير خطة استغلال منظمة تصطدم بعائلة خطيرة؛ خداع متبادل وخطط تنقلب ومفاجآت جريمة سوداء' },
    { imdbId: 'tt12300742', title: 'Bugonia', year: 2025,
      note: 'رجلان يختطفان مديرة شركة بسبب مؤامرة يعتقدان أنها حقيقة؛ تحقيقات متبادلة وسوء فهم وفوضى سوداء' },
    { imdbId: 'tt1502397', title: 'Bad Boys for Life', year: 2020,
      note: 'ثنائي شرطة يعود للتحقيق في مؤامرة جريمة؛ أسرار وهوية مخفية ومطاردات وخلافات كوميدية بين شريكين' },
    { title: "Nine Queens", year: 2000, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Bad Boys", year: 1995, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Bad Boys II", year: 2003, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Beverly Hills Cop: Axel F", year: 2024, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Johnny English", year: 2003, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Johnny English Reborn", year: 2011, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Johnny English Strikes Again", year: 2018, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "The Lost City", year: 2022, note: "فريق غير متجانس يدخل مهمة أو لغزًا، وتتعطل خطته في سلسلة مفاجآت ومواقف مرحة." },
    { title: "American Made", year: 2017, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Fall Guy", year: 2024, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "This Is the End", year: 2013, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Coherence", year: 2013, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Bad Times at the El Royale", year: 2018, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Wake Up Dead Man: A Knives Out Mystery", year: 2025, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "The Babysitter", year: 2017, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The Hunt", year: 2020, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Enola Holmes", year: 2020, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Enola Holmes 2", year: 2022, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "A Haunting in Venice", year: 2023, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Murder on the Orient Express", year: 2017, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Jumanji", year: 1995, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Jumanji: Welcome to the Jungle", year: 2017, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Jumanji: The Next Level", year: 2019, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Zathura: A Space Adventure", year: 2005, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Zootopia", year: 2016, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Dungeons & Dragons: Honor Among Thieves", year: 2023, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Deadpool 2", year: 2018, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "The Family Plan", year: 2023, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Get Shorty", year: 1995, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Analyze This", year: 1999, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "The Family", year: 2013, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "The Mexican", year: 2001, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Score", year: 2001, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Going in Style", year: 2017, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Ride Along", year: 2014, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "2 Guns", year: 2013, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "The Rundown", year: 2003, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Shanghai Noon", year: 2000, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Shanghai Knights", year: 2003, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Knight and Day", year: 2010, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Mr. & Mrs. Smith", year: 2005, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "The Interview", year: 2014, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Vacation Friends", year: 2021, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The Night Before", year: 2015, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Project X", year: 2012, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Joy Ride", year: 2023, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The World's End", year: 2013, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Shaun of the Dead", year: 2004, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Freaky", year: 2020, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Totally Killer", year: 2023, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "The Final Girls", year: 2015, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Abigail", year: 2024, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "The Blackening", year: 2022, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Scouts Guide to the Zombie Apocalypse", year: 2015, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Housebound", year: 2014, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "The Voices", year: 2014, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Escape Room", year: 2019, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The Game", year: 1997, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The Invitation", year: 2015, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "A Perfect Getaway", year: 2009, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "The Loft", year: 2014, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Identity", year: 2003, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Gosford Park", year: 2001, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Evolution", year: 2001, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Mystery Men", year: 1999, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Galaxy Quest", year: 1999, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Men in Black", year: 1997, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Men in Black II", year: 2002, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Men in Black 3", year: 2012, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Lethal Weapon 4", year: 1998, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "National Treasure", year: 2004, note: "فريق غير متجانس يدخل مهمة أو لغزًا، وتتعطل خطته في سلسلة مفاجآت ومواقف مرحة." },
    { title: "National Treasure: Book of Secrets", year: 2007, note: "فريق غير متجانس يدخل مهمة أو لغزًا، وتتعطل خطته في سلسلة مفاجآت ومواقف مرحة." },
    { title: "The Thomas Crown Affair", year: 1999, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Long Kiss Goodnight", year: 1996, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Mr. Right", year: 2015, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "The Tourist", year: 2010, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Very Bad Things", year: 1998, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "The Trip", year: 2021, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "The Cabin in the Woods", year: 2012, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "Happy Death Day 2U", year: 2019, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Now You See Me 2", year: 2016, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Grand Budapest Hotel", year: 2014, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Parasite", year: 2019, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "The Death of Stalin", year: 2017, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Sherlock Holmes: A Game of Shadows", year: 2011, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "RED", year: 2010, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "RED 2", year: 2013, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Keanu", year: 2016, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Get Hard", year: 2015, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Machete", year: 2010, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "From Paris with Love", year: 2010, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "The Mask of Zorro", year: 1998, note: "فريق غير متجانس يدخل مهمة أو لغزًا، وتتعطل خطته في سلسلة مفاجآت ومواقف مرحة." },
    { title: "The Bad Guys", year: 2022, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Bad Guys 2", year: 2025, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Free Fire", year: 2016, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Operation Fortune: Ruse de Guerre", year: 2023, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "Deep Cover", year: 2025, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "The Family Plan 2", year: 2025, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "American Animals", year: 2018, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Next Three Days", year: 2010, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Entrapment", year: 1999, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Lookout", year: 2007, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Way of the Gun", year: 2000, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Last Vegas", year: 2013, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The Adventures of Tintin", year: 2011, note: "فريق غير متجانس يدخل مهمة أو لغزًا، وتتعطل خطته في سلسلة مفاجآت ومواقف مرحة." },
    { title: "The Dictator", year: 2012, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Vengeance", year: 2022, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "The Outfit", year: 2022, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "The Losers", year: 2010, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "The Men Who Stare at Goats", year: 2009, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "The Favourite", year: 2018, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Wag the Dog", year: 1997, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Election", year: 1999, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Hail, Caesar!", year: 2016, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "What We Do in the Shadows", year: 2014, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The Other Woman", year: 2014, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The Good Liar", year: 2019, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Hitman's Wife's Bodyguard", year: 2021, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "My Spy", year: 2020, note: "هويات سرية ومؤامرة وشركاء غير متوافقين؛ خداع متبادل ومطاردات وخطط تتبدل." },
    { title: "The Naked Gun", year: 2025, note: "ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة، وتتحول اختلافاتهم إلى أخطاء ومواقف كوميدية." },
    { title: "Inside Man", year: 2006, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "Sahara", year: 2005, note: "فريق غير متجانس يدخل مهمة أو لغزًا، وتتعطل خطته في سلسلة مفاجآت ومواقف مرحة." },
    { title: "The Replacements", year: 2000, note: "تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي، مع أسرار وقواعد غير متوقعة وفوضى تتصاعد." },
    { title: "The International", year: 2009, note: "مجموعة شخصيات تدور بينها جريمة أو اختفاء، ويظهر كل واحد كمشتبه به مع انكشاف الأسرار." },
    { title: "Four Lions", year: 2010, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "The Bank Job", year: 2008, note: "عملية سرقة أو احتيال جماعية تتبدل خططها وتنكشف فيها الخدع؛ التشابه في لعبة العقول والفوضى المتصاعدة." },
    { title: "The Art of Self-Defense", year: 2019, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "I Don't Feel at Home in This World Anymore", year: 2017, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Bad Santa", year: 2003, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "The Ice Harvest", year: 2005, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "The Whole Ten Yards", year: 2004, note: "خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة ومفاجآت، مع كوميديا سوداء." },
    { title: "Wolfs", year: 2024, note: "منفذان محترفان يصلان إلى المهمة نفسها ويضطران للتعاون؛ أسرار وجريمة وخطة تزداد تعقيدًا مع سوء تفاهم ومواقف كوميدية." },
    { title: "Money Talks", year: 1997, note: "محتال صغير ومراسل تلفزيوني يعلقان في مطاردة بسبب جريمة وأموال مسروقة؛ ثنائي غير متوافق وسوء تفاهم متصاعد." },
    { title: "Shaft", year: 2000, note: "محقق خاص يلاحق شبكة جريمة ويواجه مشتبهين وخططًا متقاطعة؛ تحقيق ومطاردات بنبرة ساخرة." },
    { title: "This Means War", year: 2012, note: "عميلان سريان يتنافسان على المرأة نفسها بينما تتقاطع مهمتهما؛ هويات مزدوجة ومطاردات وخطط تتعطل." },
    { title: "The Instigators", year: 2024, note: "عملية سرقة تفشل فيتورط لصان معًا في الهرب؛ مطاردات وسوء تخطيط وشراكة متنافرة." },
    { title: "Gringo", year: 2018, note: "موظف يجد نفسه وسط اختطاف ومؤامرة شركات ومجرمين؛ خداع وهويات متبدلة وخطة تتصاعد خارج السيطرة." },
    { title: "The Matador", year: 2005, note: "قاتل محترف يصادق رجل أعمال عاديًا قبل مهمة؛ ثنائي غريب وأسرار جريمة سوداء ومواقف غير متوقعة." },
    { title: "Blue Streak", year: 1999, note: "لص يتنكر كشرطي لاستعادة ألماسة مخفية؛ هوية زائفة وتحقيقات ومواقف مطاردة كوميدية." },
    { title: "CHiPs", year: 2017, note: "شرطيان مختلفان يتخفيان للتحقيق في شبكة فساد وسرقة؛ مطاردات وشراكة متنافرة ومواقف كوميدية." },
    { title: "Austin Powers: International Man of Mystery", year: 1997, note: "جاسوس يعود لمواجهة مؤامرة شرير عالمي؛ هويات وتنكّر ومواقف تجسس هزلية تتصاعد." },
    { title: "Austin Powers: The Spy Who Shagged Me", year: 1999, note: "جاسوس يلاحق خصمه بعد سرقة جزء من هويته؛ خدع وتجسس وخطة عالمية تتحول إلى فوضى كوميدية." },
    { title: "Austin Powers in Goldmember", year: 2002, note: "مهمة إنقاذ تقود فريقًا من الجواسيس إلى مواجهة مخطط شرير؛ تنكر ومفاجآت وسخرية من أفلام التجسس." },
    { title: "Zoolander", year: 2001, note: "عارض أزياء يُستغل دون علمه في مؤامرة اغتيال؛ هوية مخدوعة وخطة سرية ومواقف عبثية." },
    { title: "Miss Congeniality", year: 2000, note: "عميلة FBI تتخفى في مسابقة جمال لمنع جريمة؛ هوية مزدوجة وتحقيق داخل تجمع مليء بالمشتبه بهم." },
    { title: "The Campaign", year: 2012, note: "مرشحان يتصارعان في حملة انتخابية تتحول إلى معركة خدع وتسريبات ومؤامرات كوميدية." },
    { title: "Thank You for Smoking", year: 2005, note: "متحدث إعلامي يدير حملة إقناع وسط فضائح وضغوط؛ تلاعب اجتماعي ومفارقات ساخرة." },
    { title: "Inherent Vice", year: 2014, note: "محقق خاص يتتبع اختفاء امرأة وسط شبكة من المشتبه بهم والمؤامرات؛ تحقيق فوضوي ونبرة كوميديا سوداء." },
    { title: "Amsterdam", year: 2022, note: "ثلاثة أصدقاء يتورطون في جريمة قتل ويكشفون مؤامرة؛ تحقيق جماعي وخدع سياسية ومفاجآت." },
    { title: "Scoop", year: 2006, note: "صحفية تتسلل للتحقيق في سلسلة جرائم؛ هوية متخفية وخدع ومواقف كوميدية." },
    { title: "Fun with Dick and Jane", year: 2005, note: "زوجان يلجآن إلى السرقة بعد خسارة العمل؛ احتيال مشترك ومواقف جريمة كوميدية." },
    { title: "Wedding Crashers", year: 2005, note: "صديقان يتسللان إلى حفلات زفاف، فتقودهما الخدع إلى شبكة عائلية ومواقف متصاعدة." },
    { title: "I Love You, Man", year: 2009, note: "رجل يبحث عن صديق مقرّب قبل زفافه، فتتداخل صداقته الجديدة مع حياته الاجتماعية ومجموعة الأصدقاء." },
    { title: "Just Go with It", year: 2011, note: "كذبة عن زواج مزيف تتحول إلى رحلة جماعية مع هويات متبدلة ومواقف متراكمة." },
    { title: "What Happens in Vegas", year: 2008, note: "غريبان يتزوجان بعد ليلة فوضوية ثم يتنافسان على جائزة مالية؛ خداع ومواقف زوجية متصاعدة." },
    { title: "Long Shot", year: 2019, note: "صحفي يدخل عالم حملة سياسية عبر علاقة قديمة؛ مفارقات اجتماعية ومواقف غير متوقعة." },
    { title: "No Hard Feelings", year: 2023, note: "مهمة اجتماعية غير عادية تتطور إلى مواقف محرجة وخطط لا تسير كما خُطط لها." },
    { title: "The Proposal", year: 2009, note: "مديرة تتظاهر بالخطوبة من مساعدها لتجنب الترحيل؛ كذبة تجلبهما إلى تجمع عائلي ومفاجآت." },
    { title: "Anger Management", year: 2003, note: "رجل هادئ يدخل برنامج علاج مع معالج غير تقليدي؛ سوء تفاهم وخطط علاج تتحول لفوضى." },
    { title: "Me, Myself & Irene", year: 2000, note: "شرطي تتبدل شخصيته فيتورط مع امرأة هاربة؛ مطاردة وهوية مزدوجة ومواقف كوميدية." },
    { title: "Bridesmaids", year: 2011, note: "تحضيرات زفاف تتحول إلى سلسلة منافسات وأخطاء اجتماعية ومواقف جماعية تتصاعد." },
    { title: "The Five-Year Engagement", year: 2012, note: "خطيبان تؤجل خطط زواجهما مرارًا، فتتراكم القرارات والمواقف العائلية غير المتوقعة." },
    { title: "The 40-Year-Old Virgin", year: 2005, note: "أصدقاء يضعون خطة لمساعدة صديقهم على تغيير حياته؛ نصائح ومواقف جماعية محرجة." },
    { title: "Knocked Up", year: 2007, note: "علاقة عابرة تتحول إلى مسؤولية مشتركة، ويدخل الأصدقاء والعائلة في سلسلة قرارات مرتبكة." },
    { title: "Hot Rod", year: 2007, note: "فريق أصدقاء يحاول تنفيذ قفزة خطرة لجمع المال؛ محاولات فاشلة ومواقف عبثية." },
    { title: "Role Models", year: 2008, note: "رجلان يُجبران على الإرشاد بعد مشكلة قانونية، فتدخل صداقتهما في مواقف جماعية غير متوقعة." },
    { title: "Borat", year: 2006, note: "صحفي يسافر لتصوير تقرير، فتنتج عن تصرفاته مواقف اجتماعية غير متوقعة وفوضى متلاحقة." },
    { title: "Vacation", year: 2015, note: "رحلة عائلية تنحرف عن مسارها مع سلسلة من الأخطاء والمواقف غير المتوقعة." },
    { title: "Free Guy", year: 2021, note: "شخصية داخل لعبة فيديو تكتشف أن العالم ليس كما يبدو؛ لعبة وهوية سرية ومفاجآت متلاحقة." },
    { title: "The Belko Experiment", year: 2016, fitScore: 3, note: "موظفون يُجبرون على المشاركة في لعبة بقاء داخل مبنى مغلق؛ مجموعة ومشتبهون وضغط ومفاجآت." },
    { title: "Smokin' Aces", year: 2006, note: "مجموعة قتلة ومجرمين تتجمع حول هدف واحد في ليلة فوضوية؛ خطط متقاطعة وخدع وعنف ساخر." },
    { title: "Takers", year: 2010, note: "فريق لصوص محترفين يخطط لعملية سرقة كبيرة بينما يلاحقهم محقق؛ خطة جماعية وانقلابات ومطاردة." },
    { title: "Den of Thieves", year: 2018, note: "فريق شرطة يطارد عصابة تخطط لسرقة كبيرة؛ لعبة عقول وخدع متبادلة وخطة تتغير." },
    { title: "Triple Frontier", year: 2019, note: "مجموعة جنود سابقين تخطط لسرقة زعيم مخدرات؛ خطة جماعية تنهار تحت ضغط الأسرار والطمع." },
    { title: "No Sudden Move", year: 2021, note: "مجموعة مجرمين تتورط في مهمة بسيطة تتحول إلى مؤامرة؛ هويات مضللة وخطط متقاطعة ومفاجآت." },
    { title: "Sleuth", year: 2007, note: "مواجهة بين رجلين تتحول إلى لعبة نفسية مليئة بالخداع والأسرار والانقلابات؛ مباراة عقول وجريمة." },
    { title: "The Accountant", year: 2016, note: "محاسب غامض يكشف تلاعبًا ماليًا خطيرًا ويجد نفسه داخل مؤامرة مطاردة؛ أسرار وتحقيق وخطط متداخلة." },
    { title: "The Accountant 2", year: 2025, note: "شقيقان يتعاونان لكشف جريمة معقدة وسط مطاردات ومشتبهين وخطط تتعقد؛ ثنائي عائلي وجرائم متقاطعة." },
    { title: "Running Scared", year: 2006, note: "رجل يجد نفسه مضطرًا لاستعادة سلاح مرتبط بجريمة قبل أن تنكشف شبكة كاملة؛ ليلة مطاردة وأخطاء متتالية." },
    { title: "Tucker and Dale vs Evil", year: 2010, note: "صديقان يُساء فهمهما من مجموعة طلاب خلال عطلة؛ سوء تفاهم يتضخم إلى سلسلة حوادث وفوضى كوميدية." },
    { title: "Scream VI", year: 2023, note: "مجموعة أصدقاء تحاول كشف هوية قاتل يطاردها وسط أسرار وتضليل ومطاردة جماعية." },
    { title: "Bad Genius", year: 2017, fitScore: 4, note: "فريق طلاب يخطط لعملية غش معقدة تتحول إلى مهمة عالية المخاطر؛ لعبة ذكاء وخطط تتبدل." },
    { title: "Duplicity", year: 2009, note: "عميلان سابقان يتحولان إلى شريكين في الاحتيال والتجسس على شركتين؛ خطط مزدوجة وخدع متبادلة." },
    { title: "Exam", year: 2009, note: "مجموعة متقدمين لوظيفة تدخل اختبارًا مغلقًا بقواعد غامضة؛ لغز جماعي وشكوك ومفاجآت متصاعدة." },
    { title: "Circle", year: 2015, note: "مجموعة غرباء تُجبر على لعبة تصويت للبقاء؛ قواعد مفاجئة وتحالفات وقرارات جماعية." },
    { title: "Superbad", year: 2007, note: "صديقان يحاولان إنجاح ليلة واحدة قبل التخرج؛ سلسلة قرارات خاطئة ومواقف محرجة ومطاردات." },
    { title: "Blockers", year: 2018, note: "ثلاثة آباء يكتشفون خطة بناتهم في حفلة التخرج ويحاولون إيقافها؛ مطاردات وسوء فهم وفوضى ليلة واحدة." },
    { title: "Good Boys", year: 2019, note: "ثلاثة أصدقاء يدخلون مغامرة واحدة لاستعادة غرض مفقود؛ أخطاء متتالية ومواقف فوضوية." },
    { title: "Booksmart", year: 2019, note: "صديقتان تحاولان تعويض سنوات الدراسة في ليلة واحدة؛ خطط تتبدل ومواقف غير متوقعة." },
    { title: "Girls Trip", year: 2017, note: "أربع صديقات يجتمعن في رحلة واحتفال واحد؛ أسرار وخلافات ومواقف جماعية تتصاعد." },
    { title: "Nothing to Lose", year: 1997, note: "رجل أعمال يظن أنه فقد كل شيء فيتورط مع لص صغير؛ ثنائي غير متوافق وسلسلة مواقف جريمة كوميدية." },
    { title: "Four Rooms", year: 1995, note: "موظف فندق يمر بأربع حكايات غريبة خلال ليلة رأس السنة؛ ضيوف وأسرار ومواقف فوضوية." },
    { title: "American Ultra", year: 2015, note: "شاب عادي يكتشف أنه عميل نائم فتتحول حياته مع صديقته إلى مطاردة ومؤامرة؛ هوية سرية وفوضى كوميدية." },
    { title: "Friendship", year: 2025, note: "رجل يدخل صداقة جديدة تتحول إلى علاقة مقلقة ومواقف غير متوقعة؛ توتر اجتماعي وكوميديا سوداء." },
    { title: "Heads of State", year: 2025, note: "رئيس دولة ورئيس وزراء متنافسان يضطران للتعاون بعد مؤامرة ومطاردة؛ ثنائي متضاد وخطط مرتجلة." },
    { title: "Splitsville", year: 2025, note: "زوجان وأصدقاء يتورطون في أزمة علاقات واتفاقات تنقلب؛ مواقف جماعية وخدع اجتماعية وكوميديا فوضى." },
    { title: "The Takedown", year: 2022, note: "شرطيان مختلفان يعودان للعمل معًا للتحقيق في جريمة؛ شراكة متنافرة ومطاردات ومواقف كوميدية." },
    { title: "The Man from Toronto", year: 2022, note: "قاتل محترف ورجل عادي يتبادلان الهوية في مهمة؛ سوء فهم ومطاردات ومواقف تجسس كوميدية." },
    { title: "Lift", year: 2024, note: "فريق لصوص دولي يخطط لسرقة عالية المخاطر على متن طائرة؛ أدوار مزدوجة وخدع وخطة جماعية." },
    { title: "Back in Action", year: 2025, note: "زوجان يخرجان من حياة هادئة ليعودا إلى عالم التجسس؛ هويات مخفية ومطاردات وفوضى عائلية." },
    { title: "The Union", year: 2024, note: "عامل بناء يجد نفسه في مهمة استخباراتية مع حبيبته السابقة؛ شراكة مفاجئة ومطاردات وخدع." },
    { title: "The Pickup", year: 2025, note: "سائق شاحنة مدرعة يتورط في عملية سرقة مع عصابة؛ خطة فاشلة وشخصيات متضادة ومواقف كوميدية." },
    { title: "The Man Who Knew Too Little", year: 1997, note: "رجل يظن أنه داخل لعبة تمثيل بينما يطارده جواسيس حقيقيون؛ سوء فهم وهوية خاطئة." },
    { title: "Flypaper", year: 2011, note: "رجل يجد نفسه وسط عمليتي سطو متزامنتين على بنك؛ مجموعة مشتبهين ولعبة كشف الخائن." },
    { title: "The Lovebirds", year: 2020, note: "زوجان يشهدان جريمة فيتورطان في مطاردة وهوية خاطئة؛ ثنائي متنافر ومواقف كوميدية متصاعدة." },
    { title: "Mystery Team", year: 2009, note: "فريق أصدقاء يحاول حل جريمة محلية، لكن تحقيقهم يقود إلى مواقف عبثية؛ لغز جماعي كوميدي." },
    { title: "The Kid Detective", year: 2020, note: "محقق سابق يتولى قضية اختفاء وجريمة جديدة؛ لغز مع بطل ساخر وتحقيق غير تقليدي." },
  
    { title: "Death at a Funeral", year: 2007, note: "اجتماع عائلي في مناسبة واحدة ينفجر بعد انكشاف أسرار ومفاجآت؛ مجموعة شخصيات وسوء تفاهم وفوضى كوميدية متصاعدة." },
    { title: "Hot Tub Time Machine", year: 2010, note: "مجموعة أصدقاء تعود إلى ليلة قديمة وتجد نفسها داخل سلسلة مواقف متشابكة؛ سر مشترك وتغييرات غير متوقعة وفوضى." },
    { title: "Searching", year: 2018, note: "أب يستخدم آثارًا رقمية لكشف اختفاء ابنته؛ تحقيق قائم على clues وتفاصيل صغيرة وانقلابات متتالية." },
    { title: "Missing", year: 2023, note: "اختفاء أم يدفع ابنتها إلى تحقيق رقمي يكشف أسرارًا متضاربة؛ كل معلومة تقلب فهمها لما حدث." },
    { title: "Confess, Fletch", year: 2022, note: "رجل يصبح المشتبه به الرئيسي في جريمة قتل ويحاول كشف الحقيقة؛ تحقيق خفيف وشخصيات تخفي معلومات." },
    { title: "The Ministry of Ungentlemanly Warfare", year: 2024, note: "فريق غير تقليدي ينفذ مهمة سرية ضد شبكة معادية؛ خطة جماعية وأدوار مزيفة ومفاجآت كوميدية." },
    { title: "The Adam Project", year: 2022, note: "طيار يعود للماضي ويتعاون مع نسخة أصغر منه في مهمة سرية؛ هوية مزدوجة ومطاردات ومواقف ساخرة." },
    { title: "The Mitchells vs. the Machines", year: 2021, note: "عائلة غير متوافقة تجد نفسها وسط كارثة تكنولوجية؛ تعاون اضطراري وخطة مرتجلة وفوضى جماعية." },
    { title: "The Lego Batman Movie", year: 2017, note: "بطل يواجه خطة شريرة ويضطر لتكوين فريق؛ أسرار وهوية وشراكات كوميدية ومطاردات." },
    { title: "The Truman Show", year: 1998, note: "رجل يكتشف أن حياته قد تكون لعبة مصممة من آخرين؛ أسرار وتلاعب ومفاجآت تغير فهمه للواقع." },
    { title: "The Illusionist", year: 2006, note: "خدع مسرحية وتحقيق في وفاة غامضة يضعان الجمهور داخل لعبة تضليل؛ كشف الحقيقة يعتمد على قراءة التفاصيل." },
    { title: "The Prestige", year: 2006, note: "منافسان في عالم الخدع يدخلان لعبة أسرار وتضليل؛ كل حركة تكشف حيلة أكبر وانقلابًا جديدًا." },
    { title: "Zombieland", year: 2009, note: "مجموعة غرباء تتحد للبقاء في رحلة مليئة بالقواعد والمفاجآت؛ شراكة غير متوقعة وفوضى كوميدية." },
    { title: "Zombieland: Double Tap", year: 2019, note: "فريق أصدقاء يعود في رحلة بقاء تتخللها تحالفات جديدة ومواقف عبثية وأخطاء متراكمة." },
    { title: "The Big Short", year: 2015, note: "مجموعة مستثمرين يكتشفون خدعة مالية كبرى؛ خطط مضادة وأسرار وتفاصيل تقلب التوقعات بسخرية." },
    { title: "Boiler Room", year: 2000, note: "شاب يدخل شركة وساطة تعتمد على الخداع والصفقات الوهمية؛ شبكة أكاذيب وخطط تتكشف." },
    { title: "21", year: 2008, note: "فريق طلاب يتعلم لعبة عدّ الأوراق لتنفيذ عمليات كازينو؛ فريق وخداع وتوقيت ومخاطر متصاعدة." },
    { title: "Molly's Game", year: 2017, note: "امرأة تدير لعبة بوكر سرية تجمع شخصيات نافذة؛ رهانات وأسرار وعمليات خداع وتحقيق قانوني." },
    { title: "Rounders", year: 1998, note: "لاعب بوكر يعود إلى عالم الرهانات لسداد دين؛ خطط ومخاطر وقراءة نوايا الخصوم." },
    { title: "The Card Counter", year: 2021, note: "لاعب محترف يحمل ماضيًا غامضًا ويواجه خصومًا في عالم المراهنات؛ هوية وأسرار وحسابات متشابكة." },
    { title: "The Negotiator", year: 1998, note: "مفاوض يجد نفسه متهمًا باحتجاز رهائن فيدخل لعبة إثبات البراءة؛ خداع ومواجهة بين أطراف متشككة." },
    { title: "The Taking of Pelham 123", year: 2009, note: "مفاوض يواجه مجموعة تختطف قطارًا؛ سباق ذهني وتضليل وتبدل في السيطرة." },
    { title: "The Mummy", year: 1999, note: "تنقيب أثري يوقظ خطرًا غير متوقع ويجمع فريقًا في مغامرة؛ ألغاز ومطاردات وفوضى مرحة." },
    { title: "The Emperor's New Groove", year: 2000, note: "حاكم متغطرس يتحول إلى لاما ويضطر للتعاون مع فلاح؛ خطط فاشلة وهوية متبدلة ومفارقات." },
    { title: "The Birdcage", year: 1996, note: "عائلة تحاول إخفاء حقيقتها خلال زيارة رسمية؛ أدوار مزيفة وتوتر اجتماعي ومواقف كوميدية متصاعدة." },
    { title: "Bowfinger", year: 1999, note: "منتج سينمائي محتال ينفذ خطة لخداع نجم شهير؛ هويات ملتبسة وخطة جماعية وأخطاء متتابعة." },
    { title: "The Producers", year: 2005, note: "منتجان يخططان للاحتيال على المستثمرين بعرض مسرحي فاشل؛ خدعة تتحول إلى فوضى غير متوقعة." },
    { title: "The Cable Guy", year: 1996, note: "صداقة غير متوازنة تتحول إلى لعبة سيطرة وتلاعب؛ مفاجآت اجتماعية ومواقف كوميدية داكنة." },
    { title: "Liar Liar", year: 1997, note: "محامٍ يفقد القدرة على الكذب فيتورط في سلسلة مواقف وأسرار مهنية وشخصية؛ كوميديا أخطاء متصاعدة." },
    { title: "The Adjustment Bureau", year: 2011, note: "رجل يكتشف جهة سرية تتحكم في مسارات الحياة؛ مطاردة ألغاز وهوية وخطة خفية." },
    { title: "Source Code", year: 2011, note: "جندي يعيد عيش الدقائق نفسها لحل تفجير وكشف الجاني؛ لغز زمني ومحاولات متتابعة لتصحيح الأحداث." },
    { title: "Deja Vu", year: 2006, note: "محقق يستخدم تقنية غير مألوفة لفك جريمة ومنع كارثة؛ تحقيق وسباق مع الزمن وانقلابات." },
    { title: "The Dry", year: 2020, note: "محقق يعود إلى بلدته لحل جريمة قديمة وجديدة؛ أسرار جماعية ومشتبهون وروايات متضاربة." },
    { title: "Cube", year: 1997, fitScore: 3, note: "مجموعة غرباء تستيقظ داخل متاهة من الغرف المفخخة؛ ألغاز جماعية وقرارات تكشف التوتر بين الشخصيات." },
    { title: "The Platform", year: 2019, note: "سجناء داخل نظام طبقي غامض يحاولون فهم قواعده؛ لعبة بقاء جماعية ومفاجآت سوداء." },
    { title: "Battle Royale", year: 2000, note: "مجموعة طلاب تُجبر على لعبة بقاء قاتلة؛ قواعد قاسية وتحالفات وخيانات داخل مجموعة واحدة." },
    { title: "The Maze Runner", year: 2014, note: "مجموعة شباب محاصرة داخل متاهة تحاول اكتشاف القواعد والجهة التي تتحكم بهم؛ ألغاز وأسرار." },
    { title: "Maze Runner: The Scorch Trials", year: 2015, note: "فريق يهرب من منظمة سرية ويكتشف مؤامرة أوسع؛ تحالفات ومطاردات وألغاز." },
    { title: "Maze Runner: The Death Cure", year: 2018, note: "الفريق يعود لمواجهة منظمة تخفي الحقيقة؛ مهمة إنقاذ جماعية وخطط تنقلب ومفاجآت." },
    { title: "The Hateful Eight", year: 2015, note: "مجموعة غرباء تُحاصر في مكان واحد وتخفي أسرارًا متضاربة؛ شك متبادل وتحالفات وانقلابات في لغز مغلق." },
    { title: "The Perfect Getaway", year: 2009, note: "زوجان في رحلة يكتشفان أن من حولهما قد يكونون مجرمين؛ شكوك وهوية مضللة وانقلاب في التوقعات." },
    { title: "The Invisible Guest", year: 2016, note: "رجل متهم بجريمة يحاول إعادة بناء ليلة مليئة بالتفاصيل المتضاربة؛ ألغاز وخدع وانقلاب في الحقيقة." },
    { title: "The Body", year: 2012, note: "اختفاء جثة من مشرحة يفتح تحقيقًا بين مشتبهين وأسرار؛ لغز متدرج ومفاجآت." },
    { title: "The Faculty", year: 1998, note: "مجموعة طلاب تكتشف أن شخصيات المدرسة تخفي سرًا جماعيًا؛ شكوك ومواجهات وفوضى شبابية." },
    { title: "Death on the Nile", year: 2022, note: "جريمة تقع خلال رحلة بحرية بين مجموعة من المشتبهين؛ أسرار ودوافع متعارضة وتحقيق جماعي." },
    { title: "The Manchurian Candidate", year: 2004, note: "جندي يكتشف مؤامرة سياسية وهوية مزروعة؛ لعبة تلاعب بالذاكرة والثقة." },
    { title: "Fracture", year: 2007, note: "محقق يواجه متهمًا يستغل ثغرات القانون في لعبة عقول؛ تضليل وانقلابات في التحقيق." },
    { title: "Vantage Point", year: 2008, note: "محاولة اغتيال تُعرض من زوايا متعددة؛ مجموعة شهود وأسرار وتفاصيل يعاد تفسيرها." },
    { title: "Unknown", year: 2011, note: "رجل يستيقظ ليجد أن هويته سُلبت؛ مطاردة وكشف شبكة أسرار وتبدل التحالفات." },
    { title: "Non-Stop", year: 2014, note: "ركاب طائرة يدخلون لعبة تهديدات ورسائل غامضة مع محقق؛ مشتبهون وتوقيت وضغط متصاعد." },
    { title: "The Commuter", year: 2018, note: "راكب قطار يُعرض عليه البحث عن شخص مجهول مقابل المال؛ لغز داخل رحلة واحدة وأطراف تخفي أهدافها." },
    { title: "A Simple Plan", year: 1998, note: "ثلاثة أصدقاء يعثرون على مال مسروق فتتحول الخطة إلى سلسلة شكوك وقرارات خاطئة." },
    { title: "The Gift", year: 2015, note: "زوجان يستقبلان شخصًا من الماضي ويكتشفان أسرارًا مقلقة؛ هويات ونوايا غير واضحة." },
    { title: "Secret Window", year: 2004, note: "كاتب يواجه غريبًا يتهمه بسرقة قصة؛ شكوك وهوية متضاربة وأحداث تتغير قراءتها." },
    { title: "The Lincoln Lawyer", year: 2011, note: "محامٍ يتولى قضية تبدو سهلة ثم يكتشف أن موكله يلعب لعبة أكبر؛ تحقيق وخداع قانوني." },
    { title: "The Call", year: 2013, note: "موظفة طوارئ تحاول تعقب جريمة اختطاف عبر مكالمة واحدة؛ سباق ذهني ومعلومات تتكشف." },
    { title: "The Bone Collector", year: 1999, note: "محقق يعتمد على فريقه لحل جرائم متسلسلة من أدلة صغيرة؛ لغز وتحقيق وتضليل." },
    { title: "The Others", year: 2001, note: "امرأة تعيش مع أطفالها في منزل معزول وتكتشف أن قواعد المكان ليست كما تبدو؛ أسرار ومفاجآت." },
    { title: "The Village", year: 2004, note: "قرية مغلقة تحكمها قواعد وخوف من عالم مجهول؛ أسرار جماعية وانكشافات تغير فهم الأحداث." },
    { title: "The Mummy Returns", year: 2001, note: "فريق يعود لمواجهة مؤامرة قديمة ومطاردات وألغاز؛ مغامرة جماعية وفوضى مرحة." },
    { title: "Super Troopers 2", year: 2018, note: "فريق شرطة الطريق يعود لمواجهة نزاع حدودي يكشف شبكة تهريب؛ تحقيق جماعي وخدع ومواقف عبثية." },
    { title: "Wild Tales", year: 2014, note: "شخصيات عادية تدخل مواقف انتقام وخداع تفلت من السيطرة؛ قصص مترابطة مليئة بالانقلابات والفوضى السوداء." },
    { title: "Perfect Strangers", year: 2016, note: "مجموعة أصدقاء تجتمع على العشاء وتتفق على كشف رسائل هواتفها؛ لعبة اجتماعية تفضح الأسرار وتقلب العلاقات." },
    { title: "Carnage", year: 2011, note: "اجتماع بين والدين بسبب شجار طفلين يتحول إلى ليلة من الاتهامات وسوء الفهم والانفلات الكوميدي." },
    { title: "The Laundromat", year: 2019, note: "امرأة تكشف شبكة شركات وهمية بعد عملية احتيال؛ شخصيات متعددة وخطط مالية تتكشف بسخرية." },
    { title: "The Wolf of Wall Street", year: 2013, note: "مجموعة وسطاء تبني شبكة احتيال مالي تتضخم خارج السيطرة؛ خطط ومبالغات وفوضى جريمة كوميدية." },
    { title: "My Fellow Americans", year: 1996, note: "رئيسان سابقان يضطران للتعاون بعد مؤامرة سياسية؛ ثنائي متضاد ومطاردات وخدع ساخرة." },
    { title: "The Suicide Squad", year: 2021, note: "فريق من المجرمين يُرسل في مهمة سرية؛ شخصيات متضادة وخطط مرتجلة ومفاجآت وفوضى سوداء." },
    { title: "Birds of Prey", year: 2020, note: "مجموعة نساء تتقاطع مصائرهن مع مجرم خطير؛ تحالف غير متوقع ومطاردات وخطط تتغير." },
    { title: "The Big Year", year: 2011, note: "ثلاثة متنافسين يدخلون سباقًا طويلًا لتحقيق رقم قياسي؛ منافسة وخطط شخصية ومواقف غير متوقعة." },
    { title: "The Internship", year: 2013, note: "فريق من متدربين غير متجانسين يتنافس في تحدٍ جماعي؛ مهام وقواعد وتعاون وسط مواقف كوميدية." },
    { title: "Bad Words", year: 2013, note: "رجل يستغل ثغرة في مسابقة مدرسية ويثير فوضى مع المشاركين والمنظمين؛ خداع اجتماعي وسخرية." },
    { title: "The Disaster Artist", year: 2017, note: "مجموعة أصدقاء تحاول صنع فيلم رغم الفوضى والخلافات؛ خطط جماعية ومواقف عبثية متصاعدة." },
    { title: "Borat Subsequent Moviefilm", year: 2020, note: "مراسل يدخل مواقف اجتماعية مضللة مع أشخاص مختلفين؛ خداع وهوية مستترة ومفاجآت ارتجالية." },
    { title: "Jungle Cruise", year: 2021, note: "فريق صغير يخوض رحلة بحث عن كنز وسط أسرار ومطاردات وأطراف تتنافس على الهدف." },
    { title: "The Lego Movie 2: The Second Part", year: 2019, note: "مجموعة أصدقاء تحاول إنقاذ عالمها من تهديد غريب؛ قواعد جديدة وتحالفات ومفاجآت كوميدية." },
    { title: "The Fall", year: 2006, note: "رجل يروي حكاية مليئة بالأقنعة والخداع لطفلة؛ مغامرة وأسرار وانقلابات في السرد." },
    { title: "The Ghost Writer", year: 2010, note: "كاتب يتولى مهمة سرية حول مذكرات سياسي ويكتشف مؤامرة؛ أدلة متضاربة وهوية مخفية." },
    { title: "The Girl with the Dragon Tattoo", year: 2011, note: "صحفي ومحققة يتعاونان لحل اختفاء قديم؛ ملفات وأسرار عائلية وخداع متراكم." },
    { title: "The Girl on the Train", year: 2016, note: "امرأة تتابع حياة غرباء وتصبح جزءًا من تحقيق اختفاء؛ روايات متضاربة وأسرار تتكشف." },
    { title: "The Longest Yard", year: 2005, note: "مجموعة سجناء تنظم فريقًا لمواجهة الحراس؛ لعبة جماعية وخطط مرتجلة ومواقف كوميدية." },
    { title: "DodgeBall: A True Underdog Story", year: 2004, note: "فريق من الخاسرين يدخل بطولة بقواعد غريبة؛ منافسة جماعية وخدع ومفاجآت كوميدية." },
    { title: "The Watch", year: 2012, note: "مجموعة جيران تشكل دورية ليلية وتكتشف مؤامرة غير متوقعة؛ فريق مرتجل ومطاردات وكوميديا." },
    { title: "The In-Laws", year: 2003, note: "عميل غامض يدخل عائلة عادية في مهمة سرية؛ شراكة غير متوافقة وخدع ومطاردات." },
    { title: "Keeping Up with the Joneses", year: 2016, note: "زوجان يكتشفان أن جيرانهما جواسيس فيدخلان مؤامرة دولية؛ خداع وهوية ومواقف كوميدية." },
    { title: "I Spy", year: 2002, note: "ملاكم يُجبر على التعاون مع عميل سري في مهمة لاستعادة سلاح؛ ثنائي متضاد ومطاردات وخدع." },
    { title: "Small Time Crooks", year: 2000, note: "مجموعة أصدقاء تخطط لسرقة بنك بخطة بسيطة تتحول إلى نجاح غير متوقع؛ أخطاء وخدع ومواقف كوميدية." },
    { title: "One Night at McCool's", year: 2001, note: "ليلة واحدة تجمع عدة شخصيات حول جريمة وعلاقة معقدة؛ روايات متضاربة وسوء فهم وكوميديا سوداء." },
    { title: "The Art of the Steal", year: 2013, note: "لص سابق يجمع فريقًا لسرقة عمل فني؛ أدوار مزدوجة وخطط متشابكة وخداع بين الشركاء." },
    { title: "Heist", year: 2001, fitScore: 4, note: "لص محترف يخطط لعملية أخيرة مع فريق لا يثق ببعضه؛ خداع وانقلابات وتبديل ولاءات." },
    { title: "The Maiden Heist", year: 2009, note: "ثلاثة حراس متحف يخططون لسرقة أعمال فنية مرتبطة بهم؛ فريق مرتجل وخطة كوميدية." },
    { title: "The Vault", year: 2021, note: "فريق يخطط لسرقة خزنة مستحيلة وسط مطاردة وتوقيت معقد؛ لعبة ذكاء وخداع." },
    { title: "The Courier", year: 2020, note: "رجل عادي يُسحب إلى عملية سرية بين أطراف متنافسة؛ هوية خفية وخطة خطرة ومفاجآت." },
    { title: "The Old Man & the Gun", year: 2018, note: "لص بنوك مسن يواصل عملياته بخفة وخداع؛ مطاردة بينه وبين محقق يراقبه." },
    { title: "The Informer", year: 2019, note: "رجل يدخل صفقة مع الشرطة والعصابات في آن واحد؛ هويات مضللة وخطط متقاطعة." },
    { title: "The Perfect Host", year: 2010, note: "رجل هارب يجد نفسه في عشاء غريب مع مضيف يخفي أسرارًا؛ ليلة واحدة تنقلب إلى لعبة نفسية." },
    { title: "The Good Guys", year: 2019, note: "ثنائي غير متوافق يتورط في قضية جريمة وسط مطاردات وخطط مرتجلة؛ أخطاء كوميدية وتحقيق." },
    { title: "The Double", year: 2011, note: "موظف يكتشف شبيهًا له يربك حياته؛ هوية مزدوجة وخدع ومواقف سوداء غير متوقعة." },
    { title: "The Impostors", year: 1998, note: "ممثلان يختبئان على متن سفينة بعد اتهامهما بجريمة؛ هويات مزيفة ومواقف جماعية وخدع متلاحقة." },
    { title: "The Usual Suspects", year: 1995, note: "مجموعة مجرمين تُستدعى للتحقيق في جريمة واحدة، لكن رواياتهم المتضاربة تخفي لعبة خداع وانقلابًا في الحقيقة." },
    { title: "Primal Fear", year: 1996, note: "محامٍ يتولى قضية قتل ويكتشف أن الشهود والهوية الظاهرة لا يروون القصة كاملة؛ لعبة عقول وتحقيق." },
    { title: "The Talented Mr. Ripley", year: 1999, note: "محتال يتقمص هوية شخص آخر ويدخل دائرة اجتماعية مغلقة؛ خداع متبادل وأسرار تتصاعد." },
    { title: "Brick", year: 2005, note: "طالب يدخل شبكة غامضة لكشف اختفاء وجريمة؛ أدلة صغيرة ومشتبهون وخدع متتابعة." },
    { title: "The Cabin in the Woods", year: 2011, note: "مجموعة أصدقاء تقضي عطلة في كوخ وتكتشف أن الأحداث جزء من لعبة أكبر؛ قواعد خفية ومفاجآت وانقلابات." },
    { title: "The Uninvited", year: 2009, note: "شقيقتان تعودان إلى منزل العائلة وتشكّان في رواية من حولهما؛ أسرار وهوية ملتبسة وتحقيق." },
    { title: "The Guest", year: 2014, note: "غريب يدخل حياة عائلة ويثير سلسلة أحداث مقلقة؛ هوية مخفية وشكوك ومفاجآت." },
    { title: "The Visit", year: 2015, note: "طفلان يزوران جديهما فيكتشفان أن سلوكهما يخفي سرًا؛ قواعد غريبة ومفاجآت متصاعدة." },
    { title: "Ted", year: 2012, note: "صديقان يورطان بعضهما في سلسلة مواقف غير متوقعة؛ سوء تفاهم وخطط اجتماعية تنهار." },
    { title: "There's Something About Mary", year: 1998, note: "لقاء قديم يتحول إلى منافسة بين عدة رجال حول سر عاطفي؛ خدع ومواقف محرجة تتصاعد." },
    { title: "Step Brothers", year: 2008, note: "رجلان بالغان يضطران للعيش كأخوين؛ منافسة وتحالفات متبدلة وفوضى منزلية كوميدية." },
    { title: "Anchorman", year: 2004, note: "فريق إعلامي يدخل منافسة على النفوذ والهوية المهنية؛ خطط جماعية ومواجهات عبثية." },
    { title: "Anchorman 2: The Legend Continues", year: 2013, note: "فريق أخبار يعود في منافسة تلفزيونية تكشف خدعًا وتحالفات جديدة؛ فوضى جماعية ساخرة." },
    { title: "Ghostbusters", year: 2016, note: "فريق من الباحثات يحقق في ظواهر غامضة ويواجه مؤامرة خارقة؛ تعاون جماعي وخطط مرتجلة." },
    { title: "Why Him?", year: 2016, note: "عائلة تدخل مواجهة اجتماعية بعد ظهور خطيب غير متوقع؛ أسرار وخدع ومواقف جماعية محرجة." },
    { title: "Meet the Parents", year: 2000, note: "زيارة عائلية تتحول إلى سلسلة اختبارات ومواقف مضللة؛ كل طرف يحاول إخفاء حقيقة عن الآخر." },
    { title: "Meet the Fockers", year: 2004, note: "عائلتان تتقابلان وتتحول الزيارة إلى لعبة أسرار ومنافسة وسوء فهم." },
    { title: "Neighbors", year: 2014, note: "زوجان يواجهان مجموعة طلاب تنتقل للبيت المجاور؛ صراع جماعي وخطط انتقام ومواقف فوضوية." },
    { title: "Crazy, Stupid, Love.", year: 2011, note: "شبكة علاقات وأكاذيب تتقاطع بين عدة أشخاص؛ أسرار وخدع اجتماعية ومفاجآت." },
    { title: "Hitch", year: 2005, note: "خبير علاقات يدخل لعبة خداع اجتماعي عندما تقع خطته في أزمة؛ هويات ومواقف محرجة متصاعدة." },
    { title: "The Founder", year: 2016, note: "رجل أعمال يدخل شراكة تتحول إلى لعبة نفوذ وحقوق وخطط متعارضة؛ خداع ومنافسة." },
    { title: "Dolemite Is My Name", year: 2019, note: "فنان يجمع فريقًا لصناعة فيلم رغم العراقيل؛ خطة جماعية ومواقف عبثية وأخطاء متتابعة." }
  ];
  const seededRecommendationKeys = new Set(seed.films.map(item =>
    normalize(item.title) + '|' + Number(item.year)
  ));
  const seenManualKeys = new Set();
  const genericManualNotes = [
    /تجمع أو لعبة جماعية تنقلب إلى موقف حقيقي/,
    /مجموعة شخصيات تدور بينها جريمة أو اختفاء/,
    /ثنائي أو فريق متضاد يتورط في تحقيق أو مطاردة/,
    /خطة جريمة أو ابتزاز تتحول إلى سلسلة قرارات سيئة/,
    /عملية سرقة أو احتيال جماعية تتبدل خططها/,
    /هويات سرية ومؤامرة وشركاء غير متوافقين/,
    /فريق غير متجانس يدخل مهمة أو لغزًا/
  ];
  const pendingHandReviewed = handReviewed.filter(item => {
    const key = normalize(item.title) + '|' + Number(item.year);
    const note = String(item.note || '').trim();
    if (seededRecommendationKeys.has(key) || seenManualKeys.has(key) ||
        note.length < 90 || genericManualNotes.some(pattern => pattern.test(note))) return false;
    seenManualKeys.add(key);
    return true;
  });
  const manuallyResolved = await mapLimit(pendingHandReviewed, 5, async item => {
    try {
      const existingRecord = records.find(record =>
        record.kind === 'movie' && Number(record.year) === Number(item.year) &&
        normalize(record.title) === normalize(item.title)
      );
      const existingId = existingRecord
        ? String(existingRecord.imdb_id || posterManifest.posters?.[uidFor(existingRecord)]?.id || '').trim()
        : '';
      const suppliedImdbId = String(item.imdbId || '').trim();
      if (existingRecord && /^tt\d{5,12}$/.test(existingId) &&
          (!suppliedImdbId || existingId === suppliedImdbId)) {
        return {
          tmdbId: -Number(existingId.slice(2)), imdbId: existingId,
          title: item.title, year: item.year, genreIds: [],
          overview: item.note, discoverySource: 'editorial-game-night-similarity',
          manuallyReviewed: true, fitScore: Number(item.fitScore) || 3, curationNote: item.note,
          posterUrl: String(item.poster_url || '').trim() || null
        };
      }
      let match = null;
      let imdbId = suppliedImdbId;
      if (/^tt\d{5,12}$/.test(imdbId)) {
        const found = await fetchTmdbV3('/find/' + imdbId, {
          external_source: 'imdb_id', language: 'en-US'
        });
        match = (Array.isArray(found?.movie_results) ? found.movie_results : []).find(row =>
          Number(String(row?.release_date || '').slice(0, 4)) === Number(item.year) &&
          normalize(row?.title || row?.original_title) === normalize(item.title) &&
          row?.adult !== true
        );
      } else {
        const found = await fetchTmdbV3('/search/movie', {
          query: item.title, year: item.year, primary_release_year: item.year,
          include_adult: false, language: 'en-US', page: 1
        });
        match = (Array.isArray(found?.results) ? found.results : []).find(row =>
          Number(String(row?.release_date || '').slice(0, 4)) === Number(item.year) &&
          normalize(row?.title || row?.original_title) === normalize(item.title) &&
          row?.adult !== true
        );
        if (match) {
          const external = await fetchTmdbV3('/movie/' + Number(match.id) + '/external_ids');
          imdbId = String(external?.imdb_id || '').trim();
        }
      }
      if (!match || !/^tt\d{5,12}$/.test(imdbId)) {
        console.warn('Editorial similarity pick could not be resolved to an exact IMDb title/year; skipping: ' + item.title);
        return null;
      }
      const overview = String(match.overview || '').trim();
      if (overview.length < 45) {
        console.warn('Editorial similarity pick has no usable overview; skipping: ' + item.title);
        return null;
      }
      return {
        tmdbId: Number(match.id), imdbId, title: item.title, year: item.year,
        genreIds: [...new Set((Array.isArray(match.genre_ids) ? match.genre_ids : [])
          .map(Number).filter(Number.isInteger))],
        overview, discoverySource: 'editorial-game-night-similarity',
        manuallyReviewed: true, fitScore: Number(item.fitScore) || 3, curationNote: item.note,
        posterUrl: String(item.poster_url || '').trim() || null
      };
    } catch (error) {
      if (/HTTP 404\b/.test(String(error?.message || error))) return null;
      throw error;
    }
  });
  const resolvedEditorialPicks = manuallyResolved.filter(Boolean);
  console.log('Editorial Game Night similarity picks resolved: ' + resolvedEditorialPicks.length + '/' + pendingHandReviewed.length + ' new picks (' + handReviewed.length + ' total curated).');
  for (const item of resolvedEditorialPicks) {
    candidatesByTmdbId.set(item.tmdbId, item);
  }
  const crimeDiscoverParams = {
    language: 'en-US', sort_by: 'vote_count.desc', page,
    'primary_release_date.gte': '1995-01-01', 'vote_count.gte': 5000,
    with_genres: '35,80'
  };
  const mysteryDiscoverParams = {
    language: 'en-US', sort_by: 'vote_count.desc', page,
    'primary_release_date.gte': '1995-01-01', 'vote_count.gte': 5000,
    with_genres: '35,9648'
  };
  const sources = [
    { endpoint: 'recommendations', path: '/movie/' + GAME_NIGHT_FILM_TMDB_ID + '/recommendations',
      params: { language: 'en-US', page } },
    { endpoint: 'similar', path: '/movie/' + GAME_NIGHT_FILM_TMDB_ID + '/similar',
      params: { language: 'en-US', page } },
    { endpoint: 'discover-comedy-crime', path: '/discover/movie', params: crimeDiscoverParams },
    { endpoint: 'discover-comedy-mystery', path: '/discover/movie', params: mysteryDiscoverParams }
  ];
  crimeDiscoverParams.page = page;
  mysteryDiscoverParams.page = page;
  sources[0].params.page = page;
  sources[1].params.page = page;
  let totalPages = 1;
  for (let turn = 0; turn < 2; turn++) {
    const sourcesForPage = sources.map(source => ({
      ...source, params: { ...source.params, page }
    }));
    const payloads = await Promise.all(sourcesForPage.map(async source => ({
      endpoint: source.endpoint,
      payload: await fetchTmdbV3(source.path, source.params)
    })));
    let hasRows = false;
    for (const { endpoint, payload } of payloads) {
      const rows = Array.isArray(payload?.results) ? payload.results : [];
      hasRows = hasRows || rows.length > 0;
      const candidates = rows.flatMap(item => {
        const tmdbId = Number(item?.id);
        const title = String(item?.title || item?.original_title || '').trim();
        const year = Number(String(item?.release_date || '').slice(0, 4));
        const genreIds = [...new Set((Array.isArray(item?.genre_ids) ? item.genre_ids : [])
          .map(Number).filter(Number.isInteger))];
        const overview = String(item?.overview || '').trim();
        if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || !title || item?.adult === true ||
            year < 1995 || year > new Date().getFullYear() ||
            (!item.manuallyReviewed && (!genreIds.includes(35) || !(genreIds.includes(80) || genreIds.includes(9648)))) ||
            overview.length < 45) return [];
        return [{ tmdbId, title, year, genreIds, overview, discoverySource: endpoint }];
      }).slice(0, 20);
      for (const item of candidates) {
        const previous = candidatesByTmdbId.get(item.tmdbId);
        if (!previous || gameNightOverviewScore(item.overview) > gameNightOverviewScore(previous.overview)) {
          candidatesByTmdbId.set(item.tmdbId, item);
        }
      }
    }

    totalPages = Math.min(500, Math.max(1, ...payloads.map(({ payload }) =>
      Number(payload?.total_pages) || 1
    )));
    page = page >= totalPages ? 1 : page + 1;
    if (!hasRows || totalPages === 1) break;
  }

  const candidates = [...candidatesByTmdbId.values()];
  const imdbIds = await mapLimit(candidates, 8, async item => {
    try {
      if (/^tt\d{5,12}$/.test(String(item.imdbId || ''))) return String(item.imdbId);
      const external = await fetchTmdbV3('/movie/' + item.tmdbId + '/external_ids');
      const id = String(external?.imdb_id || '').trim();
      return /^tt\d{5,12}$/.test(id) ? id : null;
    } catch (error) {
      if (/HTTP 404\b/.test(String(error?.message || error))) return null;
      throw error;
    }
  });

  const uniqueImdbIds = [...new Set(imdbIds.filter(Boolean))];
  const ratings = new Map();
  // The ratings endpoint rejects oversized query strings. Request small IMDb
  // batches and merge only validated rows so one large shortlist cannot fail
  // before the rating/vote gates have a chance to run.
  const ratingBatchSize = 20;
  for (let offset = 0; offset < uniqueImdbIds.length; offset += ratingBatchSize) {
    const batch = uniqueImdbIds.slice(offset, offset + ratingBatchSize);
    const url = new URL('https://api.agregarr.org/api/ratings');
    for (const id of batch) url.searchParams.append('id', id);
    const payload = await fetchJson(url.toString(), 15000);
    const rows = Array.isArray(payload) ? payload : payload?.ratings;
    if (!Array.isArray(rows)) throw new Error('IMDb ratings provider returned an invalid response.');
    const requested = new Set(batch);
    for (const row of rows) {
      const id = String(row?.imdbId || row?.id || '').trim();
      const rating = Number(row?.rating);
      const votes = Number(row?.votes);
      if (requested.has(id) && /^tt\d{5,12}$/.test(id) &&
          Number.isFinite(rating) && rating > 0 && rating <= 10 &&
          Number.isSafeInteger(votes) && votes > 0) {
        ratings.set(id, { rating, votes });
      }
    }
    console.log('IMDb ratings batch ' + (Math.floor(offset / ratingBatchSize) + 1) +
      ': ' + ratings.size + '/' + uniqueImdbIds.length + ' validated so far.');
  }
  console.log('IMDb ratings returned: ' + ratings.size + '/' + uniqueImdbIds.length + '.');
  console.log('Editorial IMDb matches: ' + resolvedEditorialPicks
    .map(item => item.title + '=' + (ratings.has(item.imdbId) ? 'rated' : 'no-rating'))
    .join('; '));

  const scored = candidates.flatMap((item, index) => {
    const imdbId = imdbIds[index];
    const score = imdbId ? ratings.get(imdbId) : null;
    if (!imdbId || !score || score.rating < 6.0 || score.votes < 50000) return [];
    return [{
      ...item, imdbId, rating: score.rating, votes: score.votes,
      fitScore: item.manuallyReviewed ? Number(item.fitScore) || 3 : gameNightOverviewScore(item.overview)
    }];
  });

  const seedTitles = new Set(seed.films.map(item => normalize(item.title) + '|' + Number(item.year)));
  const seedImdbIds = new Set(seed.films.map(item => String(item.imdb_id || '').trim()).filter(Boolean));
  const catalogImdbIds = new Set(), catalogTitles = new Set();
  for (const record of records) {
    catalogTitles.add(normalize(record.title) + '|' + Number(record.year));
    const id = String(record.imdb_id || posterManifest.posters?.[uidFor(record)]?.id || '').trim();
    if (/^tt\d{5,12}$/.test(id)) catalogImdbIds.add(id);
  }

  const accepted = scored
    .filter(item => {
      const titleKey = normalize(item.title) + '|' + Number(item.year);
      // Existing archive records may still be recommended. Reuse their stable
      // UID only when title, year and IMDb ID match exactly.
      const exactExistingRecord = records.some(record => {
        if (record.kind !== 'movie' || Number(record.year) !== Number(item.year)) return false;
        const sameTitle = [record.title, ...(Array.isArray(record.titleAliases) ? record.titleAliases : [])]
          .some(value => normalize(value) === normalize(item.title));
        if (!sameTitle) return false;
        const existingId = String(record.imdb_id || posterManifest.posters?.[uidFor(record)]?.id || '').trim();
        return existingId === item.imdbId;
      });
      return item.fitScore >= 3 && item.title &&
        !(normalize(item.title) === normalize(GAME_NIGHT_REFERENCE.title) &&
          Number(item.year) === GAME_NIGHT_REFERENCE.year) &&
        item.imdbId !== GAME_NIGHT_REFERENCE.imdbId &&
        !seedTitles.has(titleKey) &&
        (exactExistingRecord || (!catalogTitles.has(titleKey) && !catalogImdbIds.has(item.imdbId))) &&
        !seedImdbIds.has(item.imdbId);
    })
    .sort((a, b) =>
      b.fitScore - a.fitScore || b.rating - a.rating ||
      b.votes - a.votes || b.year - a.year || a.title.localeCompare(b.title)
    )
    .slice(0, Math.min(40, Math.max(0, Number(targetCount) || 0)));
  console.log('Game Night candidates accepted after exact-existing-record reuse: ' +
    accepted.length + ' / ' + scored.length + '.');

  const generatedNotes = new Set();
  const prepared = await mapLimit(accepted, 4, async item => {
    try {
      const note = item.manuallyReviewed
        ? String(item.curationNote || '').trim()
        : buildGameNightSimilarityNote(item, await translateOverviewToArabic(item.overview));
      if (note.length < 90 || generatedNotes.has(note)) {
        console.warn('Similarity note was too short or duplicated; skipping: ' + item.title);
        return null;
      }
      generatedNotes.add(note);
      return { ...item, curationNote: note };
    } catch (error) {
      console.warn('Could not create a verified Arabic similarity note; skipping ' +
        item.title + ': ' + String(error?.message || error));
      return null;
    }
  });
  const publishable = prepared.filter(Boolean);
  const films = publishable.map((item, index) => ({
    title: item.title, year: item.year, category: 'game-night',
    priority: seed.films.length + index + 1,
    imdb_id: item.imdbId, imdb_id_verified: true,
    imdb_id_source_url: 'https://www.imdb.com/title/' + item.imdbId + '/',
    genres: mapTmdbGenres(item.genreIds),
    imdb_rating: item.rating, imdb_votes: item.votes,
    ...(item.posterUrl ? { poster_url: item.posterUrl } : {}),
    referenceFilm: { ...GAME_NIGHT_REFERENCE },
    curationSource: item.manuallyReviewed ? 'Reviewed Game Night similarity premise' : 'TMDB Game Night-linked crime/mystery discovery',
    curationNote: item.curationNote
  }));
  console.log('Arabic similarity notes passed: ' + films.length + '/' + accepted.length + '.');
  return { films, page, candidatesChecked: candidates.length, accepted: films.length };
}

async function main() {
  const seed = JSON.parse(await readFile(SEED_PATH, 'utf8'));
  if (seed.schemaVersion !== 1 || !Array.isArray(seed.films) ||
      seed.films.length < 50 || Number(seed.total) !== seed.films.length) {
    throw new Error('ملف الترشيحات غير مكتمل أو أن الإجمالي لا يطابق عدد الأفلام.');
  }
  for (const category of CATEGORIES) {
    const group = seed.films.filter(item => item.category === category);
    if (group.length !== seed.films.length) {
      throw new Error(category + ': يجب أن تكون القائمة كلها ضمن فئة موحدة واحدة.');
    }
    const priorities = group.map(item => Number(item.priority)).sort((a, b) => a - b);
    if (priorities.some((value, index) => value !== index + 1)) {
      throw new Error(category + ': ترتيب الأولوية يجب أن يكون متصلًا من 1 إلى ' + seed.films.length + ' دون تكرار.');
    }
  }
  const seenTitles = new Set();
  const seenSimilarityNotes = new Set();
  for (const item of seed.films) {
    if (!CATEGORIES.includes(item.category) || !item.title || !Number.isInteger(Number(item.year)) ||
        Number(item.year) < 1995 || Number(item.year) > new Date().getFullYear()) {
      throw new Error('يوجد اختيار غير صالح في ملف الترشيحات: ' + JSON.stringify(item));
    }
    if (item.imdb_id && (
      item.imdb_id_verified !== true ||
      String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + item.imdb_id + '/'
    )) {
      throw new Error('معرّف IMDb المثبت يفتقد صفحة مصدر مباشرة: ' + item.title);
    }
    if (normalize(item.title) === normalize(GAME_NIGHT_REFERENCE.title) &&
        Number(item.year) === GAME_NIGHT_REFERENCE.year ||
        String(item.imdb_id || '').trim() === GAME_NIGHT_REFERENCE.imdbId) {
      throw new Error('الفيلم المرجعي Game Night نفسه لا يمكن أن يظهر ضمن الترشيحات.');
    }
    if (!/^tt\d{5,12}$/.test(String(item.imdb_id || '')) ||
        item.imdb_id_verified !== true ||
        String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + item.imdb_id + '/' ||
        !Number.isFinite(Number(item.imdb_rating)) || Number(item.imdb_rating) < 6.0 ||
        !Number.isSafeInteger(Number(item.imdb_votes)) || Number(item.imdb_votes) < 50000 ||
        item.referenceFilm?.title !== GAME_NIGHT_REFERENCE.title || Number(item.referenceFilm?.year) !== GAME_NIGHT_REFERENCE.year ||
        String(item.referenceFilm?.imdbId || '') !== GAME_NIGHT_REFERENCE.imdbId || Number(item.referenceFilm?.tmdbId) !== GAME_NIGHT_REFERENCE.tmdbId || !String(item.curationNote || '').trim()) {
      throw new Error('IMDb eligibility requires a verified ID, rating >= 6.0 and votes >= 50000: ' + item.title);
    }
    const note = String(item.curationNote || '').trim();
    if (note.length < 90 || seenSimilarityNotes.has(note)) {
      throw new Error('سبب التشابه يجب أن يكون مستقلًا وواضحًا ولا يقل عن 90 حرفًا: ' + item.title);
    }
    seenSimilarityNotes.add(note);
    const key = normalize(item.title) + '|' + Number(item.year);
    if (seenTitles.has(key)) throw new Error('ترشيح مكرر: ' + item.title + ' (' + item.year + ')');
    seenTitles.add(key);
  }

  let source = await readFile(SOURCE_PATH, 'utf8');
  let data = parseSource(source);
  let records = allMovieRecords(data);
  const posterManifest = JSON.parse(await readFile(path.join(ROOT, 'assets/data/posters.json'), 'utf8'));
  if (posterManifest?.version !== 1 || !posterManifest?.posters) {
    throw new Error('ملف هوية البوسترات غير صالح؛ أوقفنا الاستيراد لمنع التكرار.');
  }

  const generatedSource = await readFile(OUTPUT_PATH, 'utf8');
  const generatedPrefix = 'export const curatedRecommendations: CuratedRecommendation[] = ';
  const generatedStart = generatedSource.indexOf(generatedPrefix);
  const generatedEnd = generatedSource.lastIndexOf(';');
  if (generatedStart < 0 || generatedEnd <= generatedStart) {
    throw new Error('ملف الترشيحات المنشور غير صالح؛ أوقفنا الإضافة لحماية القائمة الحالية.');
  }
  const existingRecommendations = JSON.parse(
    generatedSource.slice(generatedStart + generatedPrefix.length, generatedEnd)
  );
  if (!Array.isArray(existingRecommendations) || existingRecommendations.length > seed.films.length ||
      existingRecommendations.some((item, index) =>
        Number(item?.priority) !== index + 1 || item?.category !== 'game-night' ||
        typeof item?.uid !== 'string') ||
      new Set(existingRecommendations.map(item => item.uid)).size !== existingRecommendations.length) {
    throw new Error('تسلسل الترشيحات المنشور غير متصل أو يحتوي على هويات مكررة.');
  }
  for (const selection of existingRecommendations) {
    const item = seed.films[Number(selection.priority) - 1];
    const record = records.find(candidate => uidFor(candidate) === selection.uid);
    if (!item || !record || Number(record.year) !== Number(item.year) ||
        normalize(record.title) !== normalize(item.title)) {
      throw new Error('تعذر مطابقة الترشيح المنشور مع سجل الأرشيف: ' + selection.uid);
    }
  }

  if (process.argv.includes('--check')) {
    const missingProof = seed.films.filter(item =>
      item.imdb_id && (item.imdb_id_verified !== true ||
        String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + item.imdb_id + '/')
    );
    if (missingProof.length) throw new Error('يوجد معرّف IMDb مثبت دون صفحة مصدر مباشرة: ' +
      missingProof.map(item => item.title).join(', '));
    for (const item of seed.films.filter(value => value.existingUid)) {
      const expected = records.find(record => uidFor(record) === item.existingUid);
      if (!expected || expected.kind !== 'movie' ||
          Number(expected.year) !== Number(item.year) ||
          normalize(expected.title) !== normalize(item.title)) {
        throw new Error('المعرف السابق لا يطابق العمل: ' + item.title + ' (' + item.year + ').');
      }
    }
    // Prove the separate OTHER_MOVIES insertion is safe without writing the file.
    const closing = findArrayClosingBracket(source, 'OTHER_MOVIES');
    const probe = {
      year: 2200, rank: 999999, title: '__CINEMA_RECOMMENDATION_INSERTION_PROBE__',
      imdb_rating: null, imdb_votes: '—', kind: 'movie', genres: '', imdb_id: 'tt99999999'
    };
    const beforeClosing = source.slice(0, closing).trimEnd();
    const separator = beforeClosing.endsWith(',') ? '' : ',';
    const simulated = source.slice(0, closing).trimEnd() + separator + '\n  ' +
      JSON.stringify(probe) + '\n' + source.slice(closing);
    const parsed = parseSource(simulated);
    if (parsed.OTHER_MOVIES.length !== data.OTHER_MOVIES.length + 1 ||
        parsed.OTHER_MOVIES.at(-1)?.title !== probe.title) {
      throw new Error('Safe insertion simulation failed for the researched recommendation records.');
    }
    console.log('Recommendation seed check passed: ' + seed.films.length +
      ' Game Night-style films, ' + existingRecommendations.length +
      ' already published, complete priority order, verified IMDb identity proofs and safe insertion.');
    return;
  }

  const requestId = String(process.env.RECOMMENDATION_REQUEST_ID || '').trim();
  const batchSizeRaw = process.env.RECOMMENDATION_BATCH_SIZE;
  const batchSize = requestId ? Number(batchSizeRaw || 40) : Number(batchSizeRaw || 0);
  if (!Number.isInteger(batchSize) || batchSize < 0 || batchSize > 40) {
    throw new Error('حجم دفعة الترشيحات يجب أن يكون عددًا صحيحًا بين 0 و40.');
  }
  if (requestId && !/^cinema-recs-[a-f0-9]{24,40}$/i.test(requestId)) {
    throw new Error('معرّف طلب الدفعة غير صالح.');
  }
  const startIndex = existingRecommendations.length;
  const backlogTarget = Math.max(seed.films.length, Number(seed.targetPerCategory) || 0);
  const remainingDiscoveryTarget = Math.max(0, backlogTarget - seed.films.length);
  const discoveryLimit = Math.min(batchSize, remainingDiscoveryTarget);
  let discoveryCursorChanged = false;
  let batchFilms = seed.films.slice(startIndex, startIndex + batchSize);
  if (batchFilms.length === 0 && discoveryLimit > 0) {
    console.log('The curated queue is nearly exhausted; requesting new Game Night-linked films up to the remaining target of ' + remainingDiscoveryTarget + '.');
    const discovered = await discoverNextRecommendations(seed, records, posterManifest, discoveryLimit);
    const nextPage = Math.max(1, Number(discovered.page) || Number(seed.discoveryPage) || 1);
    if (discovered.films.length) {
      for (const item of discovered.films) {
        item.priority = seed.films.length + 1;
        seed.films.push(item);
      }
      seed.discoveryPage = nextPage;
      seed.total = seed.films.length;
      seed.targetPerCategory = Math.max(100, Number(seed.targetPerCategory) || 0, seed.films.length);
      seed.generatedAt = new Date().toISOString();
      seed.selectionNote = 'تُكتشف الأعمال الجديدة من توصيات TMDB لفيلم Game Night نفسه (445571)، مع اشتراط الكوميديا والجريمة/الغموض وفحص صلة ملخص القصة، ثم IMDb 6.0+ و50000 صوت على الأقل.';
      await writeFile(SEED_PATH, JSON.stringify(seed, null, 2) + '\n', 'utf8');
      discoveryCursorChanged = true;
      console.log('Queued ' + discovered.films.length + ' premise-matched IMDb recommendations from ' +
        discovered.candidatesChecked + ' Game Night recommendation candidates.');
    } else {
      const cursorChanged = nextPage !== (Number(seed.discoveryPage) || 1);
      if (cursorChanged) {
        seed.discoveryPage = nextPage;
        seed.generatedAt = new Date().toISOString();
        await writeFile(SEED_PATH, JSON.stringify(seed, null, 2) + '\n', 'utf8');
        discoveryCursorChanged = true;
      }
      console.log('No new recommendations passed the Game Night premise score and IMDb thresholds on these TMDB sources. The page cursor advanced for the next click.');
    }
    batchFilms = seed.films.slice(startIndex, startIndex + batchSize);
  }
  if (!batchFilms.length) {
    const outputs = [
      'selected_count=0', 'added_count=0', 'added_uids=',
      'recommendation_count=' + existingRecommendations.length,
      'backlog_total=' + backlogTarget,
      'remaining_count=' + Math.max(0, backlogTarget - existingRecommendations.length),
      'discovery_cursor_changed=' + String(discoveryCursorChanged)
    ];
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, outputs.join('\n') + '\n');
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,
      '## البحث عن دفعة جديدة\n\nلم تظهر أفلام جديدة تستوفي شروط IMDb والأنواع الأربعة في صفحات البحث الحالية. تم حفظ نقطة متابعة البحث إن تغيّرت، ويمكن إعادة المحاولة من الزر.\n');
    console.log('No new recommendations met the current IMDb, year and genre thresholds.');
    return;
  }

  const outputByWork = new Map();
  const newCandidates = [];
  const newlyAddedUids = [];
  console.log('Preparing recommendation batch ' + (startIndex + 1) + '–' +
    (startIndex + batchFilms.length) + ' of ' + seed.films.length + '.');
  for (let index = 0; index < batchFilms.length; index++) {
    const item = batchFilms[index];
    const seedIndex = startIndex + index;
    const existing = findExisting(records, item);
    if (item.existingUid) {
      const expected = records.find(record => uidFor(record) === item.existingUid);
      if (!expected || Number(expected.year) !== Number(item.year) ||
          normalize(expected.title) !== normalize(item.title)) {
        throw new Error('المعرف السابق لا يطابق العمل: ' + item.title + ' (' + item.year + ') / ' + item.existingUid);
      }
    }
    const key = normalize(item.title) + '|' + Number(item.year);
    if (existing) {
      outputByWork.set(key, { uid: uidFor(existing), category: item.category, priority: item.priority, referenceFilm: { ...GAME_NIGHT_REFERENCE }, similarityNote: String(item.curationNote || item.overview || '').trim() });
      console.log('[' + (seedIndex + 1) + '/' + seed.films.length + '] Reused exact existing identity: ' + item.title + ' (' + item.year + ')');
    } else {
      newCandidates.push({ item, index: seedIndex, key });
    }
  }

  // Resolve identities in parallel; each resolver accepts only an exact
  // title/year IMDb mapping, or a directly pinned IMDb title-page proof.
  const resolvedCandidates = await mapLimit(newCandidates, 4, async (candidate, batchIndex) => {
    const imdbId = await resolveImdbId(candidate.item);
    if (!/^tt\d{5,12}$/.test(imdbId)) {
      throw new Error('IMDb identity is invalid for ' + candidate.item.title + ' (' + candidate.item.year + ').');
    }
    return { ...candidate, imdbId };
  });

  const posterIds = posterManifest.posters || {};
  const knownImdbIds = new Map();
  for (const record of records) {
    const id = String(record.imdb_id || posterIds[uidFor(record)]?.id || '').trim();
    if (/^tt\d{5,12}$/.test(id)) knownImdbIds.set(id, record);
  }

  const nextRankByYear = new Map();
  for (const record of [...data.MOVIES, ...data.OTHER_MOVIES]) {
    const year = Number(record.year);
    const current = Math.max(nextRankByYear.get(year) || 0, Number(record.rank) || 0);
    nextRankByYear.set(year, current);
  }

  const newRecords = [];
  for (const candidate of resolvedCandidates) {
    const { item, index, key, imdbId } = candidate;
    const conflicting = knownImdbIds.get(imdbId);
    if (conflicting) {
      const sameWork = Number(conflicting.year) === Number(item.year) &&
        [conflicting.title, ...(Array.isArray(conflicting.titleAliases) ? conflicting.titleAliases : [])]
          .some(value => normalize(value) === normalize(item.title));
      if (!sameWork) {
        throw new Error('IMDb ID collision: ' + item.title + ' (' + item.year + ') shares ' +
          imdbId + ' with ' + conflicting.title + ' (' + conflicting.year + ').');
      }
      outputByWork.set(key, { uid: uidFor(conflicting), category: item.category, priority: item.priority, referenceFilm: { ...GAME_NIGHT_REFERENCE }, similarityNote: String(item.curationNote || item.overview || '').trim() });
      continue;
    }

    const year = Number(item.year);
    const rank = (nextRankByYear.get(year) || 0) + 1;
    nextRankByYear.set(year, rank);
    const genreValues = Array.isArray(item.genres) ? item.genres :
      String(item.genres || '').split(/[،,;|]/).map(value => value.trim()).filter(Boolean);
    const record = {
      year,
      rank,
      title: item.title,
      imdb_rating: null,
      imdb_votes: '—',
      kind: 'movie',
      genres: [...new Set(genreValues)].join('، '),
      imdb_id: imdbId,
      ...(typeof item.poster_url === 'string' &&
          /^https:\/\/(?:m\.media-amazon\.com\/images\/M|image\.tmdb\.org\/t\/p\/(?:original|w\d+))\/.+\.(?:jpg|jpeg|png|webp)$/i.test(item.poster_url)
        ? { poster_url: item.poster_url }
        : {})
    };
    const uid = uidFor(record);
    if (records.some(existing => uidFor(existing) === uid) ||
        newRecords.some(existing => uidFor(existing) === uid)) {
      throw new Error('Duplicate stable archive UID would be created for ' + item.title + ' (' + year + ').');
    }
    newRecords.push(record);
    knownImdbIds.set(imdbId, record);
    outputByWork.set(key, { uid, category: item.category, priority: item.priority, referenceFilm: { ...GAME_NIGHT_REFERENCE }, similarityNote: String(item.curationNote || item.overview || '').trim() });
    newlyAddedUids.push(uid);
    console.log('[' + (index + 1) + '/' + seed.films.length + '] Prepared verified archive record: ' +
      item.title + ' (' + year + ') · ' + uid);
  }

  if (newRecords.length) {
    const closing = findArrayClosingBracket(source, 'OTHER_MOVIES');
    const beforeClosing = source.slice(0, closing).trimEnd();
    const separator = beforeClosing.endsWith(',') ? '' : ',';
    const inserted = newRecords.map(record => '  ' + JSON.stringify(record)).join(',\n');
    const updatedSource = source.slice(0, closing).trimEnd() + separator + '\n' +
      inserted + '\n' + source.slice(closing);
    const parsed = parseSource(updatedSource);
    if (parsed.OTHER_MOVIES.length !== data.OTHER_MOVIES.length + newRecords.length) {
      throw new Error('The researched films could not be inserted into the authoritative MOVIES array safely.');
    }
    for (const record of newRecords) {
      const saved = parsed.OTHER_MOVIES.find(item =>
        Number(item.year) === Number(record.year) &&
        String(item.imdb_id || '') === record.imdb_id &&
        normalize(item.title) === normalize(record.title)
      );
      if (!saved) throw new Error('The inserted source record failed its IMDb/title/year integrity check: ' + record.title);
    }
    source = updatedSource;
    data = parseSource(source);
    records = allMovieRecords(data);
    await writeFile(SOURCE_PATH, source, 'utf8');
    console.log('Inserted ' + newRecords.length + ' new recommendation records into OTHER_MOVIES in one validated write.');
  }

  const batchOutput = batchFilms.map(item => {
    const key = normalize(item.title) + '|' + Number(item.year);
    return outputByWork.get(key);
  }).filter(Boolean);
  if (batchOutput.length !== batchFilms.length || batchOutput.some(item => !item.uid)) {
    throw new Error('لم تكتمل هويات دفعة الترشيحات؛ أوقفنا النشر لتجنب أي نقص.');
  }
  const output = [...existingRecommendations, ...batchOutput];
  if (output.length !== startIndex + batchFilms.length ||
      new Set(output.map(item => item.uid)).size !== output.length ||
      output.some((item, index) => Number(item.priority) !== index + 1)) {
    throw new Error('قائمة الترشيحات الناتجة مكررة أو ترتيبها غير متصل.');
  }
  const generated = [
    "export type RecommendationCategory = 'game-night';",
    '',
    'export interface RecommendationReferenceFilm {',
    '  title: string;',
    '  year: number;',
    '  imdbId: string;',
    '  tmdbId: number;',
    '}',
    '',
    'export interface CuratedRecommendation {',
    '  uid: string;',
    '  category: RecommendationCategory;',
    '  priority: number;',
    '  referenceFilm: RecommendationReferenceFilm;',
    '  similarityNote: string;',
    '}',
    '',
    'export const recommendationBacklogTotal = ' + backlogTarget + ';',
    'export const recommendationBatchSize = 40;',
    '',
    '// Generated incrementally from the reviewed, externally researched shortlist.',
    'export const curatedRecommendations: CuratedRecommendation[] = ' +
      JSON.stringify(output, null, 2) + ';',
    ''
  ].join('\n');
  await writeFile(OUTPUT_PATH, generated, 'utf8');

  const counts = Object.fromEntries(CATEGORIES.map(category => [
    category, output.filter(item => item.category === category).length
  ]));
  const addedUnique = [...new Set(newlyAddedUids)];
  const remainingCount = Math.max(0, backlogTarget - output.length);
  const summary = [
    '## دفعة ترشيحات Game Night اكتملت',
    '',
    '- تم اختيار وإضافة للترشيحات: **' + batchOutput.length + '**',
    '- سجلات جديدة في الأرشيف: **' + addedUnique.length + '**',
    '- الإجمالي المنشور: **' + output.length + ' / ' + seed.films.length + '**',
    '- المتبقي في قائمة الانتظار: **' + remainingCount + '**',
    '',
    'كل الأعمال تبقى في قائمة Game Night موحدة وتستخدم مسارات الكتالوج والصور والقصص والجوائز وPosterCard الأصلية.'
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT,
      'added_uids=' + addedUnique.join(',') + '\n' +
      'added_count=' + addedUnique.length + '\n' +
      'selected_count=' + batchOutput.length + '\n' +
      'recommendation_count=' + output.length + '\n' +
      'backlog_total=' + backlogTarget + '\n' +
      'remaining_count=' + remainingCount + '\n' +
      'discovery_cursor_changed=' + String(discoveryCursorChanged) + '\n');
  }
  console.log(JSON.stringify({
    total: output.length, batch: batchOutput.length, remaining: remainingCount,
    counts, newlyAdded: addedUnique.length
  }));
}

main().catch(error => {
  console.error('[RECOMMENDATION IMPORT] ' + String(error?.message || error));
  process.exitCode = 1;
});
