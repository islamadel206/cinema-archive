import type { CatalogRecord } from './types';
import { curatedRecommendations } from './recommendations.generated';

type CuratedSelection = (typeof curatedRecommendations)[number];

const recommendationByUid = new Map(
  curatedRecommendations.map(selection => [selection.uid, selection] as const)
);

let indexedRecords: readonly CatalogRecord[] | null = null;
let recommendationByIdentity = new Map<string, CuratedSelection>();

function normalizedTitle(value: unknown): string {
  return String(value || '').normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .toLocaleLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function identityKey(record: CatalogRecord): string {
  const declared = String(record.workIdentity || '').trim().toLocaleLowerCase();
  return declared || `${record.kind}|${normalizedTitle(record.title)}|${record.year}`;
}

function indexRecommendationIdentities(records: readonly CatalogRecord[]): void {
  if (indexedRecords === records) return;

  const recordByUid = new Map(records.map(record => [record.uid, record] as const));
  const next = new Map<string, CuratedSelection>();

  for (const selection of curatedRecommendations) {
    const canonicalRecord = recordByUid.get(selection.uid);
    if (!canonicalRecord) continue;
    const key = identityKey(canonicalRecord);
    if (!next.has(key)) next.set(key, selection);
  }

  recommendationByIdentity = next;
  indexedRecords = records;
}

/**
 * Reattach a curated reason using either the archive UID or the shared work
 * identity. The latter covers duplicate appearances such as popularity cards,
 * related-work cards, browser history and direct URL reloads.
 */
export function withRecommendationContext(
  record: CatalogRecord,
  records: readonly CatalogRecord[] = []
): CatalogRecord {
  let selection = recommendationByUid.get(record.uid);

  if (!selection && records.length) {
    indexRecommendationIdentities(records);
    selection = recommendationByIdentity.get(identityKey(record));
  }

  if (!selection) return record;

  return {
    ...record,
    recommendationReference: selection.referenceFilm,
    recommendationSimilarityNote: selection.similarityNote
  };
}
