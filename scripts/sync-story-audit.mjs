#!/usr/bin/env node
// Keeps data/story-audit.json in step with the latest story batch and makes
// original-source coverage (official-source-audit.json) the one headline metric.
// Report-only: nothing here is read by the site, so it cannot affect the UI.
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const readJson = file => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));

export function buildStoryAudit(catalog, sourceAudit) {
  const storyAudit = catalog?.storyAudit;
  if (!storyAudit || storyAudit.schemaVersion !== 2) {
    throw new Error("synopsis-catalog.json has no schemaVersion 2 storyAudit.");
  }
  const total = Number(sourceAudit?.total) || 0;
  const verified = Number(sourceAudit?.originalSourceVerified) || 0;
  if (!total || Number(storyAudit.total) !== total) {
    throw new Error("storyAudit.total and official-source-audit.total do not match.");
  }
  return {
    ...storyAudit,
    originalSourceCoverage: {
      verified,
      total,
      percent: Number(sourceAudit.originalSourceCoveragePercent) || 0,
      generatedAt: sourceAudit.generatedAt || null,
      note: "Headline metric. translationProviders counts translation engines, not source quality."
    }
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const catalog = readJson("assets/data/synopsis-catalog.json");
  const sourceAudit = readJson("assets/data/official-source-audit.json");
  const report = buildStoryAudit(catalog, sourceAudit);
  if (process.argv.includes("--check")) {
    buildStoryAudit({ storyAudit: { schemaVersion: 2, total: 2 } }, { total: 2, originalSourceVerified: 1, originalSourceCoveragePercent: 50 });
    let threw = false;
    try { buildStoryAudit({ storyAudit: { schemaVersion: 2, total: 3 } }, { total: 2 }); } catch { threw = true; }
    if (!threw) throw new Error("Mismatched totals must be rejected.");
    console.log("sync-story-audit check passed: " + report.originalSourceCoverage.percent + "%");
  } else {
    fs.writeFileSync(path.join(root, "data/story-audit.json"), JSON.stringify(report));
    console.log("story-audit.json synced: original sources " + report.originalSourceCoverage.verified + "/" +
      report.originalSourceCoverage.total + " (" + report.originalSourceCoverage.percent + "%)");
  }
}
