import type { CatalogRecord } from './types';

export const NARRATIVE_THEME_LABELS: Record<string, string> = {
  group: 'مجموعة أشخاص',
  friend_group: 'مجموعة أصدقاء تجمعهم علاقة سابقة',
  game_night: 'سهرة أو ليلة ألعاب',
  gathering: 'سهرة أو مناسبة تجمع الشخصيات',
  game: 'لعبة أو تحدٍ',
  competition: 'منافسة أو سباق',
  deception: 'خدعة أو كذبة أو تنكر',
  identity: 'هوية ملتبسة أو شخصية مزيفة',
  heist: 'سرقة أو عملية احتيال',
  investigation: 'تحقيق أو لغز بين الشخصيات',
  plan_chaos: 'خطة تتعقد وتخرج عن السيطرة',
  family: 'علاقات عائلية',
  couple: 'ثنائي أو علاقة زوجية',
  team: 'فريق أو زملاء يتعاونون',
  secret: 'سر أو حقيقة مخفية',
  kidnapping: 'اختطاف أو خطف شخص',
  missing_person: 'اختفاء شخص أو البحث عن مفقود',
  serial_killer: 'قاتل متسلسل أو جرائم قتل متتابعة',
  murder_mystery: 'لغز جريمة قتل ومحاولة كشف القاتل',
  pursuit: 'مطاردة أو ملاحقة مستمرة',
  mistaken_identity: 'هوية خاطئة أو انتحال شخصية',
  escape: 'هروب أو مطاردة',
  survival: 'محاولة نجاة تحت الضغط',
  time_loop: 'تكرار زمني أو حلقة زمنية',
  conspiracy: 'مؤامرة أو شبكة سرية',
  revenge: 'انتقام أو ثأر',
  journey: 'رحلة تجمع الشخصيات',
  school: 'مدرسة أو جامعة',
  workplace: 'مكان عمل أو شركة'
};

const WEIGHTS: Record<string, number> = {
  group: 0.75, friend_group: 1.35, game_night: 1.5, gathering: 1.25, game: 1.3, competition: 1.1,
  deception: 1.4, identity: 1.4, heist: 1.25, investigation: 0.65,
  plan_chaos: 1.45, family: 0.75, couple: 0.8, team: 0.7,
  secret: 0.6, kidnapping: 1.5, missing_person: 1.35, serial_killer: 1.5,
  murder_mystery: 1.4, pursuit: 1.2, mistaken_identity: 1.4,
  escape: 1.15, survival: 1.15, time_loop: 1.3,
  conspiracy: 1.2, revenge: 1, journey: 0.8, school: 0.9, workplace: 0.9
};

const LOW_SIGNAL_MOTIFS = new Set([
  'group', 'investigation', 'secret', 'journey', 'school', 'workplace',
  'conspiracy', 'revenge'
]);

const SOCIAL_CONTEXTS = new Set([
  'friend_group', 'game_night', 'gathering', 'couple', 'family', 'team'
]);

const PLOT_ANCHORS = new Set([
  'game_night', 'game', 'competition', 'deception', 'identity', 'mistaken_identity',
  'heist', 'plan_chaos', 'kidnapping', 'missing_person', 'serial_killer',
  'murder_mystery', 'pursuit', 'escape', 'survival', 'time_loop'
]);

const INVESTIGATIVE_CONTEXTS = new Set([
  'investigation', 'murder_mystery', 'serial_killer'
]);

export interface NarrativeSimilarity {
  score: number;
  themes: string[];
  note: string;
}

function themeSet(record: CatalogRecord): Set<string> {
  return new Set((Array.isArray(record.storyThemes) ? record.storyThemes : [])
    .map(value => String(value || '').trim())
    .filter(value => !!NARRATIVE_THEME_LABELS[value]));
}

/**
 * A recommendation needs two shared story motifs and at least one narrative bridge.
 * Genre overlap is a small tie-breaker only; it can never create a match by itself.
 */
export function scoreNarrativeSimilarity(
  reference: CatalogRecord,
  candidate: CatalogRecord
): NarrativeSimilarity | null {
  if (reference.uid === candidate.uid || reference.kind !== candidate.kind) return null;
  if (reference.workIdentity && candidate.workIdentity &&
      reference.workIdentity === candidate.workIdentity) return null;

  const left = themeSet(reference);
  const right = themeSet(candidate);
  if (left.size < 2 || right.size < 2) return null;

  const shared = [...left].filter(theme => right.has(theme));
  const sharedSpecific = shared.filter(theme => !LOW_SIGNAL_MOTIFS.has(theme));
  const sharedAnchors = sharedSpecific.filter(theme => PLOT_ANCHORS.has(theme));
  const sharedContexts = shared.filter(theme =>
    SOCIAL_CONTEXTS.has(theme) || INVESTIGATIVE_CONTEXTS.has(theme)
  );

  // Accept a clear plot anchor plus a meaningful story context, or two
  // independently strong plot anchors. A genre label alone cannot qualify.
  if (!(sharedAnchors.length >= 1 && sharedContexts.length >= 1) &&
      sharedAnchors.length < 2) return null;

  const sharedWeight = shared.reduce((sum, theme) => sum + (WEIGHTS[theme] || 1), 0);
  const leftWeight = [...left].reduce((sum, theme) => sum + (WEIGHTS[theme] || 1), 0);
  const rightWeight = [...right].reduce((sum, theme) => sum + (WEIGHTS[theme] || 1), 0);
  const weightedOverlap = sharedWeight / Math.max(1, Math.sqrt(leftWeight * rightWeight));
  if (weightedOverlap < 0.19) return null;

  const labels = shared
    .sort((a, b) => (WEIGHTS[b] || 1) - (WEIGHTS[a] || 1))
    .slice(0, 4)
    .map(theme => NARRATIVE_THEME_LABELS[theme]);

  const leftGenres = new Set((reference.genreTags || []).map(tag => String(tag).trim()).filter(Boolean));
  const sharedGenreCount = (candidate.genreTags || []).filter(tag => leftGenres.has(String(tag).trim())).length;
  const yearGap = Math.abs(Number(reference.year) - Number(candidate.year));
  const sameFormatBoost = Math.min(sharedGenreCount, 2) * 0.08;
  const eraBoost = yearGap <= 3 ? 0.15 : yearGap <= 8 ? 0.08 : 0;
  const ratingBoost = Math.max(0, Math.min(10, Number(candidate.imdb_rating) || 0)) * 0.015;
  const score = sharedWeight + weightedOverlap * 2 + sameFormatBoost + eraBoost + ratingBoost;

  return {
    score,
    themes: shared,
    note: 'سبب الارتباط بـ ' + reference.title + ': ' + labels.join('، ') +
      '. الرابط في مواقف القصة وطريقة تطور الشخصيات، وليس لمجرد اشتراك العملين في النوع.'
  };
}
