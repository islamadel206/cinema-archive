const TYPE_KIND = new Map([
  ['movie', 'movie'],
  ['tvMovie', 'movie'],
  ['tvSeries', 'series'],
  ['tvMiniSeries', 'series']
]);

export function createYearSearchRecord(fields, rating, minimumVoteCount = 1) {
  if (!Array.isArray(fields) || fields.length < 9 || !rating) return null;
  const [
    id, type, primaryTitle, originalTitle, isAdult, rawYear,
    _endYear, _runtimeMinutes, rawGenres
  ] = fields;
  const title = String(primaryTitle || originalTitle || '').trim();
  const kind = TYPE_KIND.get(String(type || ''));
  const year = Number(rawYear);
  const score = Number(rating.rating);
  const votes = Number(rating.votes);
  if (!Number.isSafeInteger(minimumVoteCount) || minimumVoteCount < 1 ||
      !/^tt\d{5,12}$/.test(String(id || '')) ||
      !title || !kind || isAdult === '1' ||
      !Number.isInteger(year) || year < 1900 || year > 2200 ||
      !Number.isFinite(score) || score <= 0 || score > 10 ||
      !Number.isSafeInteger(votes) || votes < minimumVoteCount) return null;
  const genres = rawGenres && rawGenres !== '\\N'
    ? String(rawGenres).split(',').map(value => value.trim()).filter(Boolean).slice(0, 4)
    : [];
  return {
    id,
    title,
    year,
    kind,
    poster: 'https://images.metahub.space/poster/small/' + id + '/img',
    genres,
    rating: score,
    votes
  };
}

export function compareYearSearchRecords(a, b) {
  return (b.rating - a.rating) ||
    (b.votes - a.votes) ||
    a.title.localeCompare(b.title) ||
    a.id.localeCompare(b.id);
}

export function insertTopYearRecord(byYear, record, limit = 100) {
  if (!record || !Number.isInteger(limit) || limit < 1) return;
  const key = String(record.year);
  const rows = byYear.get(key) || [];
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (compareYearSearchRecords(rows[middle], record) <= 0) low = middle + 1;
    else high = middle;
  }
  rows.splice(low, 0, record);
  if (rows.length > limit) rows.pop();
  byYear.set(key, rows);
}

export function toYearSearchPayload(byYear, generatedAt, resultsPerYear = 100, minimumVoteCount = 1) {
  const orderedYears = [...byYear.keys()].sort((a, b) => Number(a) - Number(b));
  const records = Object.fromEntries(orderedYears.map(year => [year, byYear.get(year)]));
  const totalTitles = Object.values(records).reduce((sum, rows) => sum + rows.length, 0);
  return {
    version: 1,
    source: 'IMDb non-commercial datasets',
    generatedAt,
    resultsPerYear,
    minimumVoteCount,
    totalYears: orderedYears.length,
    totalTitles,
    byYear: records
  };
}
