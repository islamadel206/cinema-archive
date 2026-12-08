import type { CatalogRecord } from './types';

export const NARRATIVE_THEME_LABELS: Record<string, string> = {
  group: 'مجموعة أصدقاء أو أشخاص',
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
  group: 1.15, gathering: 1.3, game: 1.35, competition: 1.1,
  deception: 1.4, identity: 1.4, heist: 1.25, investigation: 1.15,
  plan_chaos: 1.45, family: 1.1, couple: 1.05, team: 1.05,
  secret: 0.8, escape: 1.15, survival: 1.15, time_loop: 1.3,
  conspiracy: 1.2, revenge: 1, journey: 0.8, school: 0.9, workplace: 0.9
};

const STORY_BRIDGES = new Set([
  'group', 'gathering', 'game', 'competition', 'deception', 'identity',
  'heist', 'investigation', 'plan_chaos', 'family', 'couple', 'team',
  'escape', 'survival', 'time_loop', 'conspiracy', 'revenge', 'school', 'workplace'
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
  if (shared.length < 2 || !shared.some(theme => STORY_BRIDGES.has(theme))) return null;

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
