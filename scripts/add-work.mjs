#!/usr/bin/env node
import { readFile, writeFile, appendFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';

const DATA_PATH = path.join(process.cwd(), 'assets/js/data.js');
const GENRE_MAP = new Map([
  ['action','أكشن'], ['action & adventure','أكشن'], ['adventure','مغامرة'],
  ['animation','رسوم متحركة'], ['biography','سيرة ذاتية'], ['comedy','كوميديا'],
  ['crime','جريمة'], ['documentary','وثائقي'], ['drama','دراما'], ['family','عائلي'],
  ['fantasy','فانتازيا'], ['history','تاريخي'], ['historical','تاريخي'], ['horror','رعب'],
  ['music','موسيقى'], ['musical','موسيقى'], ['mystery','غموض'], ['romance','رومانسية'],
  ['sci-fi','خيال علمي'], ['science fiction','خيال علمي'], ['sport','رياضة'],
  ['sports','رياضة'], ['thriller','إثارة'], ['suspense','إثارة'], ['war','حرب'],
  ['western','غربي'], ['news','أخبار'], ['talk-show','حواري'], ['talk show','حواري'],
  ['reality','واقعي'], ['reality-tv','واقعي'], ['politics','سياسي'], ['medical','طبي'],
  ['nature','طبيعة'], ['legal','قانوني']
]);
const ARABIC_GENRES = new Set([
  'أكشن','مغامرة','دراما','كوميديا','كوميديا سوداء','جريمة','إثارة','رعب','رعب نفسي',
  'غموض','خيال علمي','فانتازيا','رسوم متحركة','أنمي','مسلسلات قصيرة','وثائقي','تاريخي',
  'سيرة ذاتية','رومانسية','موسيقى','حرب','عائلي','رياضة','غربي','أخبار','حواري','طبي',
  'طبيعة','علمي','قانوني','واقعي','خيال','تجسس','سخرية','سياسي','إثارة نفسية',
  'إثارة سياسية','مراهقون','بقاء','نفسي'
]);

function normalize(value) {
  return String(value ?? '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

function uidFor(record) {
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  const suffix = record.collectionKey === 'popularity' ? '-community' : '';
  return 'ca-' + collection + '-' + record.kind + '-' + record.year + '-' +
    stableSlug(record.slugTitle || record.title) + suffix;
}

function parseData(source) {
  const sandbox = vm.createContext({});
  vm.runInContext(source +
    '\n;globalThis.__CINEMA_DATA={SERIES,MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS};',
    sandbox, { timeout: 15000, filename: 'assets/js/data.js' });
  const data = sandbox.__CINEMA_DATA;
  for (const key of ['SERIES','MOVIES','NETFLIX_SERIES','NETFLIX_MOVIES','POPULARITY_RECORDS']) {
    if (!Array.isArray(data?.[key])) throw new Error('قائمة البيانات غير صالحة: ' + key);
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

function parseYear(value) {
  const match = String(value ?? '').match(/\b((?:19|20)\d{2})\b/);
  return match ? Number(match[1]) : null;
}


function releaseYear(meta) {
  return parseYear(meta?.released) ?? parseYear(meta?.releaseInfo) ?? parseYear(meta?.year);
}

function matchesVerifiedImdbTitle(payload, { imdbId, kind, year, title }) {
  const nested = [payload?.title, payload?.data?.title, payload?.data]
    .find(value => value && typeof value === 'object' && !Array.isArray(value));
  const details = nested || payload;
  if (!details || typeof details !== 'object') return false;

  const sourceId = String(details.id || details.titleId || details.title_id || '').trim();
  const sourceType = String(details.type || '').toUpperCase().replace(/[ -]/g, '_');
  const allowedTypes = kind === 'movie'
    ? new Set(['MOVIE', 'TV_MOVIE'])
    : new Set(['TV_SERIES', 'TV_MINI_SERIES', 'SERIES']);
  const sourceYear = Number(details.startYear ?? details.start_year ?? parseYear(details.year));
  const sourceTitles = [
    details.primaryTitle, details.originalTitle, details.title, details.name,
    ...(Array.isArray(details.akas) ? details.akas.map(value =>
      typeof value === 'string' ? value : value?.title || value?.name
    ) : [])
  ].map(value => String(value || '').trim()).filter(Boolean);

  return sourceId === imdbId &&
    allowedTypes.has(sourceType) &&
    Number.isInteger(sourceYear) && sourceYear === Number(year) &&
    sourceTitles.some(value => normalize(value) === normalize(title));
}

function findTargetDuplicate(records, { imdbId = '', year = null, title = '' } = {}) {
  const byImdb = imdbId
    ? records.find(record => String(record.imdb_id || '') === imdbId)
    : null;
  if (byImdb) return byImdb;
  if (!title || !Number.isInteger(Number(year))) return null;
  return records.find(record =>
    Number(record.year) === Number(year) && normalize(record.title) === normalize(title)
  ) || null;
}

function parseDate(value) {
  const input = String(value ?? '');
  let match = input.match(/\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/);
  if (match) return match[3] + '/' + match[2] + '/' + match[1];
  match = input.match(/\b(\d{2})\/(\d{2})\/((?:19|20)\d{2})\b/);
  return match ? match[1] + '/' + match[2] + '/' + match[3] : '';
}

function mapGenres(values) {
  const source = Array.isArray(values) ? values : String(values ?? '').split(/[،,;|]/);
  const result = [];
  for (const raw of source) {
    const name = String(raw ?? '').trim();
    if (!name) continue;
    if (ARABIC_GENRES.has(name)) result.push(name);
    else {
      const key = name.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
      const translated = GENRE_MAP.get(key);
      if (translated) result.push(translated);
    }
  }
  return [...new Set(result)].join('، ');
}

async function fetchJson(url, timeoutMs = 18000) {
  const response = await fetch(url, {
    redirect: 'follow',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'CINEMA-ARCHIVE-Add-Work/1.0 (+https://github.com/islamadel206/cinema-archive)'
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error('مصدر البيانات أعاد HTTP ' + response.status + '.');
  return response.json();
}

async function writeOutputs(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  const lines = Object.entries(values).map(([key, value]) =>
    key + '=' + String(value ?? '').replace(/[\r\n]/g, ' ')
  );
  await appendFile(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
}

async function checkOnly() {
  const source = await readFile(DATA_PATH, 'utf8');
  const data = parseData(source);
  const total = ['SERIES','MOVIES','NETFLIX_SERIES','NETFLIX_MOVIES','POPULARITY_RECORDS']
    .reduce((sum, key) => sum + data[key].length, 0);
  if (total < 1200) throw new Error('عدد سجلات الأرشيف أقل من المتوقع: ' + total);
  for (const key of ['SERIES','MOVIES']) {
    if (new Set(data[key].map(uidFor)).size !== data[key].length) {
      throw new Error('يوجد تكرار في معرفات قائمة ' + key + '.');
    }
    const closing = findArrayClosingBracket(source, key);
    const beforeClosing = source.slice(0, closing).trimEnd();
    const separator = beforeClosing.endsWith(',') ? '' : ',';
    const probe = {
      year: 2200,
      rank: 999999,
      title: '__CINEMA_ADD_WORK_INSERTION_PROBE__',
      imdb_rating: null,
      imdb_votes: '—',
      kind: key === 'MOVIES' ? 'movie' : 'series',
      genres: ''
    };
    const candidate = source.slice(0, closing).trimEnd() + separator + '\n  ' +
      JSON.stringify(probe) + '\n' + source.slice(closing);
    const parsed = parseData(candidate);
    if (parsed[key].length !== data[key].length + 1 ||
        parsed[key].at(-1)?.title !== probe.title) {
      throw new Error('Safe insertion simulation failed for ' + key + '.');
    }
    for (const other of ['SERIES','MOVIES','NETFLIX_SERIES','NETFLIX_MOVIES','POPULARITY_RECORDS']) {
      const expected = data[other].length + (other === key ? 1 : 0);
      if (parsed[other].length !== expected) {
        throw new Error('Insertion simulation unexpectedly changed ' + other + ' while testing ' + key + '.');
      }
    }
  }
  const justifiedCommunityRecord = data.POPULARITY_RECORDS.find(record =>
    record.kind === 'series' && Number(record.year) === 2010 && normalize(record.title) === 'justified'
  );
  if (justifiedCommunityRecord) {
    if (findTargetDuplicate(data.SERIES, {
      imdbId: 'tt1489428', year: 2010, title: 'Justified'
    })) {
      throw new Error('A popularity-only Justified record must not block adding the same series to the main archive.');
    }
    const promotedJustified = {
      year: 2010, rank: 999999, title: 'Justified', kind: 'series', imdb_id: 'tt1489428'
    };
    const withMainArchiveCopy = [...data.SERIES, promotedJustified];
    if (findTargetDuplicate(withMainArchiveCopy, {
      imdbId: 'tt1489428', year: 2010, title: 'Justified'
    }) !== promotedJustified) {
      throw new Error('An existing Justified record in the main archive must still be detected as a duplicate.');
    }
  }
  if (releaseYear({
    released: '2010-03-16T00:00:00.000Z',
    releaseInfo: '2010–2015',
    year: 2010
  }) !== 2010) {
    throw new Error('The original release date must determine the archive year automatically.');
  }
  const readyOrNotAliasFixture = {
    id: 'tt33978029',
    type: 'MOVIE',
    primaryTitle: 'Ready or Not 2: Here I Come',
    originalTitle: 'Ready or Not: Here I Come',
    startYear: 2026
  };
  if (!matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
    imdbId: 'tt33978029', kind: 'movie', year: 2026, title: 'Ready or Not: Here I Come'
  }) || matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
    imdbId: 'tt00000000', kind: 'movie', year: 2026, title: 'Ready or Not: Here I Come'
  }) || matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
    imdbId: 'tt33978029', kind: 'series', year: 2026, title: 'Ready or Not: Here I Come'
  }) || matchesVerifiedImdbTitle(readyOrNotAliasFixture, {
    imdbId: 'tt33978029', kind: 'movie', year: 2025, title: 'Ready or Not: Here I Come'
  })) {
    throw new Error('IMDb alternate-title matching must verify the exact ID, type, year and original title.');
  }
  console.log('Add-work parser, target-collection duplicate checks and automatic premiere-year checks passed: ' + total + ' source records; movie and series insertion simulation OK.');
}

async function main() {
  if (process.argv.includes('--check')) return checkOnly();

  const title = String(process.env.ADD_WORK_TITLE || '').trim();
  const kind = String(process.env.ADD_WORK_KIND || '').trim();
  const year = Number(process.env.ADD_WORK_YEAR);
  const imdbId = String(process.env.ADD_WORK_IMDB_ID || '').trim();
  const requestId = String(process.env.ADD_WORK_REQUEST_ID || '').trim();

  if (title.length < 2 || title.length > 140) throw new Error('اسم العمل غير صالح.');
  if (!['movie','series'].includes(kind)) throw new Error('نوع العمل يجب أن يكون فيلمًا أو مسلسلًا.');
  if (!Number.isInteger(year) || year < 1900 || year > 2200) throw new Error('سنة العرض غير صالحة.');
  if (!/^tt\d{5,12}$/.test(imdbId)) throw new Error('معرّف IMDb غير صالح.');
  if (!/^[a-z0-9-]{20,80}$/i.test(requestId)) throw new Error('معرّف الطلب غير صالح.');

  // Check the authoritative source before any upstream request. Exact IMDb
  // matches are conclusive, so a duplicate click can finish without a network call.
  const source = await readFile(DATA_PATH, 'utf8');
  const data = parseData(source);
  const listName = kind === 'movie' ? 'MOVIES' : 'SERIES';
  const targetRecords = data[listName];
  const markAlreadyPresent = async duplicate => {
    const existingUid = String(duplicate.uid || uidFor(duplicate));
    await writeOutputs({
      uid: existingUid,
      title: duplicate.title,
      year: duplicate.year,
      kind: duplicate.kind,
      imdb_id: duplicate.imdb_id || imdbId,
      already_present: true
    });
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY,
        '## العمل موجود بالفعل في المكتبة\n\n' +
        '- **العنوان:** ' + String(duplicate.title || title) + '\n' +
        '- **السنة:** ' + Number(duplicate.year || year) + '\n' +
        '- **النتيجة:** لم تتم إضافة نسخة مكررة، ولا يلزم أي إجراء إضافي.\n');
    }
    console.log('[ADD WORK] Already present: ' + existingUid + '. No duplicate was created.');
  };
  const imdbDuplicate = findTargetDuplicate(targetRecords, { imdbId });
  if (imdbDuplicate) return markAlreadyPresent(imdbDuplicate);

  const payload = await fetchJson('https://v3-cinemeta.strem.io/meta/' + kind + '/' + imdbId + '.json');
  const meta = payload?.meta;
  if (!meta || typeof meta !== 'object') throw new Error('تعذر الحصول على البيانات الأساسية من Cinemeta.');
  const metaTitle = String(meta.name || meta.title || '').trim();
  const metaType = String(meta.type || kind).toLowerCase();
  const validType = kind === 'movie'
    ? ['movie','feature'].includes(metaType)
    : ['series','tvseries','tvminiseries'].includes(metaType);
  if (!validType) throw new Error('نوع العمل في المصدر لا يطابق النوع المحدد.');
  if (!metaTitle) throw new Error('مصدر Cinemeta لم يُرجع عنوانًا صالحًا للعمل المحدد.');
  const metaYear = releaseYear(meta);
  if (metaYear !== year) {
    throw new Error('سنة المصدر (' + (metaYear || 'غير محددة') +
      ') لا تطابق السنة المحددة (' + year + ').');
  }

  // Cinemeta may expose IMDb's primary display title while the archive search
  // result carries the original/AKA title. Accept the mismatch only when the
  // exact IMDb ID, media type, release year and submitted title are confirmed
  // independently by the IMDb title-details endpoint.
  const metaAliases = [
    meta.originalTitle, meta.original_title,
    ...(Array.isArray(meta.aliases) ? meta.aliases.map(value =>
      typeof value === 'string' ? value : value?.title || value?.name
    ) : [])
  ].map(value => String(value || '').trim()).filter(Boolean);
  let titleMatches = normalize(metaTitle) === normalize(title) ||
    metaAliases.some(value => normalize(value) === normalize(title));
  if (!titleMatches) {
    let imdbDetails;
    try {
      imdbDetails = await fetchJson('https://api.imdbapi.dev/titles/' + imdbId, 8000);
    } catch {
      throw new Error('اسم العمل يختلف عن اسم Cinemeta، وتعذر تأكيد الاسم الأصلي من IMDb. أعد المحاولة بعد قليل.');
    }
    titleMatches = matchesVerifiedImdbTitle(imdbDetails, { imdbId, kind, year, title });
    if (!titleMatches) {
      throw new Error('اسم العمل لا يطابق العنوان الأساسي أو الأصلي المسجل لنفس معرّف IMDb؛ أوقفنا الإضافة لحماية المكتبة.');
    }
    console.log('[ADD WORK] Verified submitted original/alternate title against the exact IMDb ID.');
  }

  const duplicate = findTargetDuplicate(targetRecords, { year, imdbId, title: metaTitle });
  if (duplicate) return markAlreadyPresent(duplicate);

  const rank = targetRecords
    .filter(record => Number(record.year) === year)
    .reduce((highest, record) => Math.max(highest, Number(record.rank) || 0), 0) + 1;
  const record = {
    year,
    rank,
    title: metaTitle,
    ...(parseDate(meta.released) ? { premiere_date: parseDate(meta.released) } : {}),
    imdb_rating: null,
    imdb_votes: '—',
    kind,
    genres: mapGenres(meta.genres),
    imdb_id: imdbId
  };

  const closing = findArrayClosingBracket(source, listName);
  const beforeClosing = source.slice(0, closing).trimEnd();
  const separator = beforeClosing.endsWith(',') ? '' : ',';
  const updated = beforeClosing + separator + '\n  ' + JSON.stringify(record) + '\n' +
    source.slice(closing);
  parseData(updated);
  await writeFile(DATA_PATH, updated, 'utf8');

  const uid = uidFor(record);
  const summary = [
    '## إضافة عمل جديد للأرشيف', '',
    '| الحقل | القيمة |', '|---|---|',
    '| العنوان | ' + metaTitle.replace(/\|/g, '\\|') + ' |',
    '| النوع | ' + (kind === 'movie' ? 'فيلم' : 'مسلسل') + ' |',
    '| السنة | ' + year + ' |',
    '| IMDb | ' + imdbId + ' |',
    '| القسم | الأرشيف الأساسي |',
    '| التصنيفات | ' + (record.genres || 'لا تتوفر تصنيفات قابلة للمطابقة') + ' |',
    '| البوستر | سيتولى مولّد البوسترات العثور على صورة موثقة والتحقق منها |',
    '', 'سيُستكمل الطاقم والتفاصيل والجوائز والقصة عبر خطوط البيانات الحالية؛ لن تُنشأ قصة تخمينية.'
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  }
  await writeOutputs({ uid, title: metaTitle, year, kind, imdb_id: imdbId, already_present: false });
  console.log('Added ' + uid + ' (' + metaTitle + ', ' + year + ', ' + kind + ').');
}

main().catch(error => {
  console.error('[ADD WORK] ' + String(error?.message || error));
  process.exitCode = 1;
});
