// Shared quality-gate interpretation for source-pipeline integrity checks.
export function buildSynopsisReviewUidSet(synopsisAudit) {
  const records = Array.isArray(synopsisAudit?.reviewRecords)
    ? synopsisAudit.reviewRecords
    : [];
  return new Set(records
    .map(record => String(record?.uid || "").trim())
    .filter(Boolean));
}

export function isQualityRejectedForSourceRankRegression(uid, catalogRecord, reviewUids) {
  const plot = catalogRecord?.plot;
  return plot?.qualityReviewRequired === true ||
    (Array.isArray(plot?.qualityReviewIssues) && plot.qualityReviewIssues.length > 0) ||
    reviewUids?.has(String(uid || "")) === true;
}
