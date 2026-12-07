import type { CatalogRecord } from './types';
import { curatedRecommendations } from './recommendations.generated';

const recommendationByUid = new Map(
  curatedRecommendations.map(selection => [selection.uid, selection] as const)
);

/**
 * Reattach the curated explanation whenever a recommended work is opened.
 * The catalog intentionally remains free of recommendation-only metadata,
 * so this resolver also covers related-poster clicks and direct URL reloads.
 */
export function withRecommendationContext(record: CatalogRecord): CatalogRecord {
  const selection = recommendationByUid.get(record.uid);
  if (!selection) return record;

  return {
    ...record,
    recommendationReference: selection.referenceFilm,
    recommendationSimilarityNote: selection.similarityNote
  };
}
