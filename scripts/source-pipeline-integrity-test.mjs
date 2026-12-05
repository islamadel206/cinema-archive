import assert from "node:assert/strict";
import {
  buildSynopsisReviewUidSet,
  isQualityRejectedForSourceRankRegression
} from "./source-pipeline-integrity.mjs";

const guardianUid = "ca-archive-movie-2017-guardians-of-the-galaxy-vol-2";

// Reproduce the production failure: the plot flags were stale, but the strict
// synopsis audit had already placed the same work in reviewRecords.
const reviewUids = buildSynopsisReviewUidSet({
  reviewRecords: [{
    uid: guardianUid,
    issues: ["official-page-rating-or-streaming-metadata"]
  }]
});
assert.equal(
  isQualityRejectedForSourceRankRegression(guardianUid, {
    plot: { qualityReviewRequired: false, qualityReviewIssues: [] }
  }, reviewUids),
  true,
  "a strict-audit review record must authorize a source-rank downgrade"
);

// Plot-level quality flags remain sufficient on their own.
assert.equal(
  isQualityRejectedForSourceRankRegression("flagged", {
    plot: { qualityReviewRequired: true, qualityReviewIssues: [] }
  }, new Set()),
  true
);
assert.equal(
  isQualityRejectedForSourceRankRegression("flagged-issues", {
    plot: { qualityReviewRequired: false, qualityReviewIssues: ["wrong-work-title"] }
  }, new Set()),
  true
);

// A separate review record must not authorize an unrelated rank downgrade.
assert.equal(
  isQualityRejectedForSourceRankRegression("unrelated", {
    plot: { qualityReviewRequired: false, qualityReviewIssues: [] }
  }, reviewUids),
  false
);
assert.equal(buildSynopsisReviewUidSet({ reviewRecords: [] }).size, 0);

console.log("source-pipeline integrity tests passed");
