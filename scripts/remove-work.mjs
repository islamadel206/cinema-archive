#!/usr/bin/env node
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_PATH = path.join(ROOT, 'assets/js/data.js');
const POSTERS_PATH = path.join(ROOT, 'assets/data/posters.json');
const RATINGS_PATH = path.join(ROOT, 'assets/data/ratings.json');
const SYNOPSIS_PATH = path.join(ROOT, 'assets/data/synopsis-catalog.json');
const CURATED_PATH = path.join(ROOT, 'assets/data/synopsis-curated-overrides.json');
const ARRAYS = ['SERIES', 'MOVIES', 'OTHER_MOVIES', 'NETFLIX_SERIES', 'NETFLIX_MOVIES', 'POPULARITY_RECORDS'];

function normalize(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function stableSlug(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}

export function recordUid(record) {
  const collection = record.collectionKey || (record.netflix ? 'netflix' : 'archive');
  const suffix = record.collectionKey === 'popularity' ? '-community' : '';
  return 'ca-' + collection + '-' + record.kind + '-' + record.year + '-' +
    stableSlug(record.slugTitle || record.title) + suffix;
}

export function parseSource(source) {
  const sandbox = vm.createContext({});
  vm.runInContext(source +
    '\n;globalThis.__CINEMA_DELETE_DATA={SERIES,MOVIES,OTHER_MOVIES,NETFLIX_SERIES,NETFLIX_MOVIES,POPULARITY_RECORDS};',
    sandbox, { timeout: 15000, filename: 'assets/js/data.js' });
  const data = sandbox.__CINEMA_DELETE_DATA;
  for (const name of ARRAYS) {
    if (!Array.isArray(data?.[name])) throw new Error('قائمة البيانات غير صالحة: ' + name);
  }
  return data;
}

function findArrayBounds(source, name) {
  const expression = new RegExp('const\\s+' + name + '\\s*=\\s*\\[');
  const match = expression.exec(source);
  if (!match) throw new Error('تعذر العثور على قائمة ' + name + '.');
  const opening = match.index + match[0].lastIndexOf('[');
  let depth = 0, quote = '', escaped = false, lineComment = false, blockComment = false;
  for (let index = opening; index < source.length; index++) {
    const ch = source[index], next = source[index + 1];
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
      if (depth === 0) return { opening, closing: index };
    }
  }
  throw new Error('تعذر تحديد نهاية قائمة ' + name + '.');
}

function rewriteArray(source, name, shouldRemove) {
  const { opening, closing } = findArrayBounds(source, name);
  const kept = [];
  let removed = 0;
  for (const line of source.slice(opening + 1, closing).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) { kept.push(line); continue; }
    let record;
    try {
      record = JSON.parse(trimmed.replace(/,\s*$/, ''));
    } catch {
      throw new Error('رفض تعديل قائمة ' + name +
        ' لأن أحد السجلات لا يطابق صيغة JSON ذات السطر الواحد.');
    }
    if (shouldRemove(record)) removed++;
    else kept.push(line);
  }
  return {
    source: source.slice(0, opening + 1) + kept.join('\n') + source.slice(closing),
    removed
  };
}

function withoutKeys(object, keys) {
  const output = { ...(object || {}) };
  for (const key of keys) delete output[key];
  return output;
}

export function removeWorkFromSources({
  sourceText, targetUid, posterManifest, ratingsManifest, synopsisCatalog, curatedOverrides
}) {
  if (typeof targetUid !== 'string' || !/^ca-[\p{L}\p{N}-]{8,180}$/u.test(targetUid)) {
    throw new Error('معرّف العمل المطلوب حذفه غير صالح.');
  }
  const parsed = parseSource(sourceText);
  const allRecords = ARRAYS.flatMap(name =>
    parsed[name].map(record => ({ ...record, __uid: recordUid(record) }))
  );
  const matches = allRecords.filter(record => record.__uid === targetUid);
  if (matches.length !== 1) {
    throw new Error(matches.length === 0
      ? 'لم يتم العثور على العمل المطلوب في المصدر الأساسي؛ لم تُجرَ أي تغييرات.'
      : 'معرّف العمل مكرر داخل المصدر الأساسي؛ أوقفنا الحذف لحماية الكتالوج.');
  }

  const target = matches[0];
  const posterId = posterManifest?.posters?.[targetUid]?.id;
  const imdbCandidate = String(target.imdb_id || posterId || '').trim();
  const imdbId = /^tt\d{5,12}$/.test(imdbCandidate) ? imdbCandidate : '';
  const removedRecords = allRecords.filter(record => {
    if (record.__uid === targetUid) return true;
    const recordId = String(record.imdb_id || posterManifest?.posters?.[record.__uid]?.id || '');
    return !!imdbId &&
      String(record.kind).toLowerCase() === String(target.kind).toLowerCase() &&
      recordId === imdbId;
  });
  const removedUids = [...new Set(removedRecords.map(record => record.__uid))];
  if (!removedUids.includes(targetUid)) {
    throw new Error('فشل تحديد سجل الحذف الأساسي؛ لم تُجرَ أي تغييرات.');
  }

  const removed = new Set(removedUids);
  let nextSource = sourceText;
  const arrayChanges = {};
  for (const name of ARRAYS) {
    const result = rewriteArray(nextSource, name, record => {
      const uid = recordUid(record);
      if (removed.has(uid)) return true;
      const recordId = String(record.imdb_id || posterManifest?.posters?.[uid]?.id || '');
      return !!imdbId &&
        String(record.kind).toLowerCase() === String(target.kind).toLowerCase() &&
        recordId === imdbId;
    });
    nextSource = result.source;
    arrayChanges[name] = result.removed;
  }

  const remaining = parseSource(nextSource);
  const remainingRecords = ARRAYS.flatMap(name => remaining[name]);
  if (remainingRecords.some(record => removed.has(recordUid(record)))) {
    throw new Error('فشل التحقق النهائي من المصدر؛ أوقفنا الحذف قبل كتابة أي ملف.');
  }
  const posterEntries = withoutKeys(posterManifest?.posters, removed);
  const ratingEntries = withoutKeys(ratingsManifest?.ratings, removed);
  const synopsisEntries = withoutKeys(synopsisCatalog?.records, removed);
  const curatedEntries = withoutKeys(curatedOverrides?.records, removed);

  // Keep the manifest counters in sync with the same identity rules used by
  // build-poster-manifest.mjs; this is a metadata-only recomputation.
  const uniqueWorks = new Map();
  for (const record of remainingRecords) {
    if (!record?.title || !record?.year || !['movie', 'series'].includes(record.kind)) continue;
    const key = [record.kind, normalize(record.title), Number(record.year)].join('|');
    if (!uniqueWorks.has(key)) uniqueWorks.set(key, record);
  }
  const allWorks = [...uniqueWorks.values()];
  const resolvedWorks = allWorks.filter(record => !!posterEntries[recordUid(record)]).length;

  return {
    sourceText: nextSource,
    removedUids,
    removedCount: removedUids.length,
    removedSourceRecords: Object.values(arrayChanges).reduce((sum, count) => sum + count, 0),
    title: target.title,
    year: Number(target.year),
    kind: target.kind,
    imdbId,
    posterManifest: {
      ...(posterManifest || {}),
      version: 1,
      generatedAt: new Date().toISOString(),
      catalogRecords: remainingRecords.length,
      uniqueWorks: allWorks.length,
      resolvedWorks,
      unresolvedWorks: Math.max(0, allWorks.length - resolvedWorks),
      posters: posterEntries
    },
    ratingsManifest: {
      ...(ratingsManifest || {}),
      version: 1,
      generatedAt: new Date().toISOString(),
      ratings: ratingEntries
    },
    synopsisCatalog: {
      ...(synopsisCatalog || {}),
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      recordCount: Object.keys(synopsisEntries).length,
      records: synopsisEntries
    },
    curatedOverrides: {
      ...(curatedOverrides || {}),
      schemaVersion: 1,
      records: curatedEntries
    }
  };
}

async function main() {
  const targetUid = String(process.env.DELETE_WORK_UID || '').trim();
  if (!targetUid) throw new Error('DELETE_WORK_UID is required.');
  const [sourceText, postersText, ratingsText, synopsisText, curatedText] = await Promise.all([
    readFile(DATA_PATH, 'utf8'),
    readFile(POSTERS_PATH, 'utf8'),
    readFile(RATINGS_PATH, 'utf8'),
    readFile(SYNOPSIS_PATH, 'utf8'),
    readFile(CURATED_PATH, 'utf8')
  ]);
  const result = removeWorkFromSources({
    sourceText,
    targetUid,
    posterManifest: JSON.parse(postersText),
    ratingsManifest: JSON.parse(ratingsText),
    synopsisCatalog: JSON.parse(synopsisText),
    curatedOverrides: JSON.parse(curatedText)
  });
  if (result.posterManifest.catalogRecords < 100) {
    throw new Error('عدد السجلات بعد الحذف غير منطقي؛ أوقفنا العملية قبل كتابة أي ملف.');
  }

  await writeFile(DATA_PATH, result.sourceText, 'utf8');
  await writeFile(POSTERS_PATH, JSON.stringify(result.posterManifest), 'utf8');
  await writeFile(RATINGS_PATH, JSON.stringify(result.ratingsManifest, null, 1) + '\n', 'utf8');
  await writeFile(SYNOPSIS_PATH, JSON.stringify(result.synopsisCatalog), 'utf8');
  await writeFile(CURATED_PATH, JSON.stringify(result.curatedOverrides, null, 2) + '\n', 'utf8');

  if (process.env.GITHUB_OUTPUT) {
    await appendFile(process.env.GITHUB_OUTPUT, [
      'uid=' + targetUid,
      'title=' + String(result.title).replace(/[\r\n]/g, ' '),
      'year=' + result.year,
      'kind=' + result.kind,
      'imdb_id=' + result.imdbId,
      'removed_uids=' + result.removedUids.join(','),
      'removed_count=' + result.removedCount
    ].join('\n') + '\n');
  }
  console.log(JSON.stringify({
    removed: true,
    title: result.title,
    year: result.year,
    kind: result.kind,
    uid: targetUid,
    imdbId: result.imdbId || null,
    removedUids: result.removedUids,
    removedSourceRecords: result.removedSourceRecords,
    remainingSourceRecords: result.posterManifest.catalogRecords
  }));
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
