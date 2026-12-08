import { readFile } from 'node:fs/promises';

const generatedSource = await readFile('src/lib/recommendations.generated.ts', 'utf8');
const generatedMatch = generatedSource.match(/export const curatedRecommendations: CuratedRecommendation\[\] = ([\s\S]+);\s*$/);
if (!generatedMatch) throw new Error('Generated recommendation file is not a valid static array.');
const recommendations = JSON.parse(generatedMatch[1]);
const seed = JSON.parse(await readFile('data/recommendations-research.json', 'utf8'));
const catalog = JSON.parse(await readFile('dist/data/catalog.json', 'utf8'));
const posterManifest = JSON.parse(await readFile('assets/data/posters.json', 'utf8'));
const synopsis = JSON.parse(await readFile('assets/data/synopsis-catalog.json', 'utf8'));
const ratings = JSON.parse(await readFile('assets/data/ratings.json', 'utf8')).ratings || {};
const categories = ['game-night'];
const GAME_NIGHT_REFERENCE = { title: 'Game Night', year: 2018, imdbId: 'tt2704998', tmdbId: 445571 };
const backlogTarget = Math.max(seed.films.length, Number(seed.targetPerCategory) || 0);
const normalizeTitle = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const parseVoteCount = value => {
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : 0;
  const match = String(value || '').trim().replace(/,/g, '').replace(/^~\s*/, '').match(/^([\d.]+)\s*([KMB])?$/i);
  if (!match) return 0;
  const factor = ({ K: 1e3, M: 1e6, B: 1e9 })[String(match[2] || '').toUpperCase()] || 1;
  const count = Number(match[1]) * factor;
  return Number.isSafeInteger(Math.round(count)) ? Math.round(count) : 0;
};
const rejectedOutliers = new Set(['saw', 'se7en', 'zodiac']);
const invalidRecommendations = seed.films.filter(item => rejectedOutliers.has(normalizeTitle(item.title)) || (normalizeTitle(item.title) === normalizeTitle(GAME_NIGHT_REFERENCE.title) && Number(item.year) === GAME_NIGHT_REFERENCE.year) || String(item.imdb_id || '') === GAME_NIGHT_REFERENCE.imdbId || Number(item.year) < 1995 || Number(item.year) > new Date().getFullYear());
const invalidImdbThresholds = seed.films.filter(item =>
  !/^tt\d{5,12}$/.test(String(item.imdb_id || '')) ||
  item.imdb_id_verified !== true ||
  String(item.imdb_id_source_url || '') !== 'https://www.imdb.com/title/' + item.imdb_id + '/' ||
  !Number.isFinite(Number(item.imdb_rating)) || Number(item.imdb_rating) < 6.0 ||
  !Number.isSafeInteger(Number(item.imdb_votes)) || Number(item.imdb_votes) < 50000 ||
  item.referenceFilm?.title !== GAME_NIGHT_REFERENCE.title || Number(item.referenceFilm?.year) !== GAME_NIGHT_REFERENCE.year ||
  String(item.referenceFilm?.imdbId || '') !== GAME_NIGHT_REFERENCE.imdbId || Number(item.referenceFilm?.tmdbId) !== GAME_NIGHT_REFERENCE.tmdbId ||
  !String(item.curationNote || '').trim());
if (invalidImdbThresholds.length) throw new Error('IMDb eligibility requires rating >= 6.0 and votes >= 50000: ' + invalidImdbThresholds.map(item => item.title).join(', '));
if (invalidRecommendations.length) {
  throw new Error('These recommendations violate the 1995+ year cutoff or the Game Night exclusion list: ' +
    invalidRecommendations.map(item => item.title).join(', '));
}

if (!Array.isArray(seed.films) || Number(seed.total) !== seed.films.length ||
    recommendations.length < 50 || recommendations.length > seed.films.length) {
  throw new Error('Recommendation count is outside the published backlog bounds.');
}
const recordsByUid = new Map(catalog.records.map(record => [record.uid, record]));
for (const category of categories) {
  const group = recommendations.filter(item => item.category === category);
  if (group.length !== recommendations.length) throw new Error(category + ' count differs from the published total.');
  const priorities = group.map(item => Number(item.priority)).sort((a, b) => a - b);
  if (priorities.some((value, index) => value !== index + 1)) {
    throw new Error(category + ' priority order is incomplete or duplicated.');
  }
}
const missing = [];
let synopsisStoriesVerified = 0;
const similarityNoteSet = new Set();
for (const item of recommendations) {
  const record = recordsByUid.get(item.uid);
  const seedItem = seed.films[Number(item.priority) - 1];
  const similarityNote = String(item.similarityNote || '').trim();
  const sourceNote = String(seedItem?.curationNote || '').trim();
  if (!seedItem || JSON.stringify(item.referenceFilm) !== JSON.stringify(GAME_NIGHT_REFERENCE) ||
      JSON.stringify(seedItem.referenceFilm) !== JSON.stringify(GAME_NIGHT_REFERENCE) ||
      similarityNote.length < 90 || similarityNote !== sourceNote) {
    missing.push(item.uid + ': similarity reason is missing, too short, or out of sync with the reviewed source note');
  }
  if (similarityNote) similarityNoteSet.add(similarityNote);
  if (!record || record.kind !== 'movie') {
    missing.push(item.uid + ': catalog record missing or not a movie');
    continue;
  }
  const verifiedImdbId = String(record.imdb_id || posterManifest.posters?.[item.uid]?.id || '').trim();
  if (!/^tt\d{5,12}$/.test(verifiedImdbId)) {
    missing.push(item.uid + ': no verified IMDb identity in the catalog or poster manifest');
  }
  if (!posterManifest.posters?.[item.uid]?.u) {
    missing.push(item.uid + ': verified poster missing');
  }
  const synopsisRecord = synopsis.records?.[item.uid];
  if (!synopsisRecord) {
    missing.push(item.uid + ': synopsis/details record missing');
  }
  const selected = seed.films.find(candidate =>
    normalizeTitle(candidate.title) === normalizeTitle(record.title) && Number(candidate.year) === Number(record.year));
  if (synopsisRecord && selected) {
    const plot = synopsisRecord.plot || {};
    const storyAudit = synopsisRecord.storyAudit || {};
    const storyIsVerified =
      typeof plot.text === 'string' && plot.text.trim().length >= 120 &&
      plot.verified === true && plot.spoilerFree === true &&
      plot.qualityReviewRequired !== true &&
      (!Array.isArray(plot.qualityReviewIssues) || plot.qualityReviewIssues.length === 0) &&
      String(plot.workId || '') === String(selected.imdb_id || '') &&
      Number(plot.workYear) === Number(record.year) &&
      plot.workKind === record.kind &&
      normalizeTitle(plot.workTitle) === normalizeTitle(record.title) &&
      typeof plot.source === 'string' && plot.source.trim().length > 0 &&
      /^https:\\/\\//i.test(String(plot.sourceUrl || '')) &&
      storyAudit.status === 'verified';
    if (!storyIsVerified) {
      missing.push(item.uid + ': verified Arabic story, matching IMDb identity, or traceable source is missing');
    } else {
      synopsisStoriesVerified++;
    }
  }
  const rating = ratings[item.uid];
  const ratingIdMatches = !rating || String(rating.id || '') === String(selected?.imdb_id || '');
  const sourceRating = rating ? Number(rating.rating) : Number(record.imdb_rating);
  const sourceVotes = rating ? Number(rating.votes) : parseVoteCount(record.imdb_votes);
  if (!selected || verifiedImdbId !== selected.imdb_id || !ratingIdMatches ||
      !Number.isFinite(sourceRating) || sourceRating < 6.0 ||
      !Number.isSafeInteger(sourceVotes) || sourceVotes < 50000) {
    missing.push(item.uid + ': IMDb rating/vote eligibility is missing or mismatched');
  }
}
if (similarityNoteSet.size !== recommendations.length) {
  throw new Error('Similarity reasons must be individually written for every recommendation; duplicate notes found.');
}
if (missing.length) {
  throw new Error('Recommendation import is incomplete:\n' + missing.slice(0, 30).join('\n'));
}
console.log(JSON.stringify({
  status: 'passed',
  recommendations: recommendations.length,
  backlogTotal: backlogTarget,
  pendingRecommendations: Math.max(0, backlogTarget - recommendations.length),
  perCategory: Object.fromEntries(categories.map(category =>
    [category, recommendations.filter(item => item.category === category).length])),
  catalogRecordsVerified: recommendations.length,
  postersVerified: recommendations.length,
  synopsisRecordsVerified: recommendations.length,
  synopsisStoriesVerified,
  imdbRatingsVerified: recommendations.length,
  referenceFilmsVerified: recommendations.length,
  similarityNotesVerified: recommendations.length,
  imdbRatingSources: { ratingsFileOrCatalogRecord: true },
  imdbThresholds: { rating: '>= 6.0', votes: '>= 50000' }
}, null, 2));
