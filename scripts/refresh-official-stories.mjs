import { readFile, appendFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AUDIT_PATH = path.join(ROOT, "assets/data/official-source-audit.json");
const CATALOG_PATH = path.join(ROOT, "assets/data/synopsis-catalog.json");
const BUILDER_PATH = path.join(ROOT, "scripts/build-synopsis-catalog.mjs");
const ALLOWED_PATHS = [
  "assets/data/synopsis-catalog.json",
  "assets/data/synopsis-audit.json",
  "assets/data/official-source-audit.json"
];
const BATCH_SIZE = Math.max(25, Math.min(100, Number(process.env.STORY_REFRESH_BATCH_SIZE) || 100));
const PROGRESSIVE_PUBLISH_THRESHOLD = 0.90;
const CHECKPOINT_BRANCH = "story-refresh-checkpoints";
const RETRY_COOLDOWN_MS = 30 * 864e5;
const REFRESH_VERSION = "2026-12-04-batched-official-sources-v21-baseline-quality-downgrade-and-work-identity-repair";
const FORCE_REFRESH = process.env.FORCE_STORY_REFRESH === "true";
const BASE_SHA = String(process.env.BASE_SHA || "").trim();

function command(program, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      cwd: ROOT,
      env: process.env,
      stdio: options.capture ? ["ignore", "pipe", "inherit"] : "inherit"
    });
    let stdout = "";
    if (options.capture) child.stdout.on("data", chunk => { stdout += chunk.toString(); });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (options.allowFailure) return resolve({ code: Number.isInteger(code) ? code : 1, stdout });
      if (code === 0) return resolve({ code: 0, stdout });
      reject(new Error(program + " " + args.join(" ") + " failed" +
        (signal ? " after signal " + signal : " with exit code " + code)));
    });
  });
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function prepareCheckpointBranch() {
  if (!BASE_SHA) throw new Error("BASE_SHA is required before preparing durable story checkpoints.");
  // Resuming an existing checkpoint branch may require a merge commit when
  // main has advanced since the last run. Configure the bot identity before
  // that merge, not later in the batch-processing setup.
  await command("git", ["config", "user.name", "github-actions[bot]"]);
  await command("git", ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  await command("git", ["fetch", "origin", "+refs/heads/main:refs/remotes/origin/main"]);
  const remoteBranch = await command("git", [
    "ls-remote", "--heads", "origin", "refs/heads/" + CHECKPOINT_BRANCH
  ], { capture: true });
  if (remoteBranch.stdout.trim()) {
    await command("git", [
      "fetch", "origin",
      "+refs/heads/" + CHECKPOINT_BRANCH + ":refs/remotes/origin/" + CHECKPOINT_BRANCH
    ]);
    await command("git", [
      "checkout", "-B", CHECKPOINT_BRANCH, "refs/remotes/origin/" + CHECKPOINT_BRANCH
    ]);
    const merged = await command("git", ["merge", "--no-edit", "origin/main"], { allowFailure: true });
    if (merged.code !== 0) {
      throw new Error("Could not safely resume story checkpoints on top of the latest main branch.");
    }
    console.log("Resumed durable story checkpoints from origin/" + CHECKPOINT_BRANCH + ".");
  } else {
    await command("git", ["checkout", "-b", CHECKPOINT_BRANCH, BASE_SHA]);
    console.log("Created durable story checkpoint branch from main baseline " + BASE_SHA + ".");
  }
}

function validateUid(value) {
  const uid = String(value || "").trim();
  if (!uid || uid.length > 180 || /[^a-zA-Z0-9-]/.test(uid)) {
    throw new Error("Invalid target UID in official-source audit: " + uid);
  }
  return uid;
}

function hasOfficialStoryHygieneIssue(entry) {
  const text = String(entry?.plot?.text || "").replace(/\s+/g, " ").trim();
  const savedIssues = Array.isArray(entry?.plot?.qualityReviewIssues)
    ? entry.plot.qualityReviewIssues : [];
  if (savedIssues.includes("cross-work-identical-synopsis") ||
      savedIssues.includes("official-page-cookie-consent-or-legal-artifact") ||
      savedIssues.includes("official-page-promotional-call-to-action") ||
      savedIssues.includes("episode-specific-description") ||
      savedIssues.includes("work-title-content-mismatch")) return true;
  if (!text) return false;
  if (/(?:ملفات\s+تعريف\s+الارتباط|الكوكيز|تفضيلات\s+إلغاء\s+الاشتراك|إلغاء\s+الاشتراك\s+في\s+بعض|سياسة\s+الخصوصية|إعدادات\s+الخصوصية|المعلومات\s+الشخصية|معرفات\s+الأجهزة|الإعلانات\s+المستهدفة|السماح\s+بالبيع|يجب\s+أن\s+يكون\s+عمرك|الولايات\s+المتحدة\s+فقط|خطة\s+(?:تناسب|تلائم)\s+احتياجاتك|عرض\s+ترويجي\s+صالح|معلومات\s+الاتصال\s+المباشرة|إرسال\s+النموذج\s+أدناه|\bcookie (?:settings?|preferences?|notice|policy)\b|\bwe use cookies\b|\bprivacy notice\b|\bprivacy choices\b|\bdo not sell or share\b|\btargeted advertising\b|\ba plan to suit your needs\b|\bstandard with ads\b|\bterms (?:and|&) conditions\b|\bpersonal information\b)/iu.test(text)) return true;
  if (/(?:شاهد المقطورات|شاهد المقطع الدعائي|شاهد العروض الترويجية|تعرف على المزيد|تعرّف على المزيد|اعرف المزيد|اكتشف المزيد|watch trailers?|watch the trailer|learn more|discover more|Blu[ -]?Ray|\bDVD\b|\bNOW STREAMING\b|\bNOW ON DIGITAL\b|DISNEY\+)/iu.test(text)) return true;
  if (/(?:تحتوي هذه الحلقة|هذه الحلقة|في هذه الحلقة|ملخص الحلقة|الحلقة رقم\s*[0-9٠-٩]+|this episode(?: features| synopsis)?|episode synopsis)/iu.test(text)) return true;
  const sentences = text.match(/[^.!?؟]+[.!?؟]+|[^.!?؟]+$/g) || [text];
  const seen = new Set();
  for (const value of sentences) {
    const key = String(value || "").toLowerCase()
      .replace(/[\s،,.;:!?؟…"“”‘’()\-–—]+/g, " ").trim();
    if (!key) continue;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

async function loadTargets() {
  const audit = await readJson(AUDIT_PATH);
  const catalog = await readJson(CATALOG_PATH);
  const sourceRows = audit?.recordsNeedingOriginalSource;
  const total = Number(audit?.total);
  if (!Number.isSafeInteger(total) || total < 1 ||
      !Array.isArray(sourceRows) || sourceRows.length > total ||
      !catalog?.records || typeof catalog.records !== "object") {
    throw new Error("Official-source audit or synopsis catalog is missing a valid target manifest.");
  }

  const seen = new Set();
  const targets = [];
  let skippedRecentlyAttempted = 0;
  let skippedOutsideFocus = 0;
  let existingStoryHygieneTargets = 0;
  const now = Date.now();

  for (const row of sourceRows) {
    const uid = validateUid(row?.uid);
    const sourceRank = Number(row?.sourceRank);
    if (!Number.isFinite(sourceRank) || sourceRank >= 5) {
      throw new Error("A source-verified record was unexpectedly included in the refresh queue: " + uid);
    }
    if (seen.has(uid)) throw new Error("Duplicate UID in official-source refresh queue: " + uid);
    seen.add(uid);

    const record = catalog.records[uid];
    if (!record) throw new Error("Missing catalog record for official-source target: " + uid);
    const previousRefreshVersion = String(record?.storyAudit?.officialSourceRefreshVersion || "");
    const attemptedAt = Number(record?.storyAudit?.officialSourceRefreshAttemptedAt || 0);
    const attemptedRecently = attemptedAt > 0 && now >= attemptedAt &&
      now - attemptedAt < RETRY_COOLDOWN_MS;
    const inspected = Array.isArray(record?.storyAudit?.inspectedSources)
      ? record.storyAudit.inspectedSources : [];
    const hasOfficialTranslationQualityRejection = inspected.some(item =>
      item?.outcome === "official-arabic-translation-rejected-by-quality-gate" ||
      item?.outcome === "editorial-arabic-translation-rejected-by-quality-gate" ||
      item?.outcome === "official-arabic-translation-unavailable"
    );
    const hasWorkSpecificSkippedReader = inspected.some(item => {
      if (item?.outcome !== "official-reader-skipped-by-per-work-budget") return false;
      const match = String(item?.url || "").match(/^https:\/\/[^/]+(\/[^?#]*)?/i);
      return (match?.[1] || "").split("/").filter(Boolean).length >= 2;
    });
    const hasSavedStoryHygieneIssue = hasOfficialStoryHygieneIssue(record);
    const hasEmptyInstitutionalArchiveSearch =
      row.institutionalArchiveSearchAttempted === true &&
      Math.max(0, Number(row.institutionalArchivePagesDiscovered) || 0) === 0;
    // v19 repairs unresolved entries whose institutional archive results
    // were previously lost because archive indexes used generic result titles.
    if (!hasOfficialTranslationQualityRejection && !hasWorkSpecificSkippedReader &&
        !hasSavedStoryHygieneIssue && !hasEmptyInstitutionalArchiveSearch) {
      skippedOutsideFocus++;
      continue;
    }
    const shouldSkipRecentAttempt = attemptedRecently &&
      previousRefreshVersion === REFRESH_VERSION;
    if (!FORCE_REFRESH && shouldSkipRecentAttempt) {
      skippedRecentlyAttempted++;
      continue;
    }
    targets.push({
      uid,
      row,
      originalOrder: targets.length
    });
    if (hasSavedStoryHygieneIssue) existingStoryHygieneTargets++;
  }

  // Also include previously source-verified records that the original-source
  // queue omits but whose saved plot still has contamination or cross-work reuse.
  const auditedRows = new Map((Array.isArray(audit.records) ? audit.records : [])
    .map(item => [String(item?.uid || ""), item]));
  const storyOwners = new Map();
  for (const [uid, record] of Object.entries(catalog.records)) {
    const story = String(record?.plot?.text || "").replace(/\s+/g, " ").trim();
    if (story.length < 120) continue;
    const textKey = story.toLowerCase().replace(/[\s،,.;:!?؟…"“”‘’()\-–—]+/g, " ").trim();
    const imdbId = String(record?.plot?.workId || record?.awards?.imdbId ||
      record?.details?.fields?.find(field => /imdb/i.test(String(field?.label || "")))?.value || "").trim();
    const identity = /^tt\d{5,12}$/.test(imdbId)
      ? "imdb:" + imdbId
      : "work:" + [String(record?.title || "").toLowerCase(), Number(record?.year), record?.kind].join("|");
    const owners = storyOwners.get(textKey) || [];
    owners.push({ uid, identity });
    storyOwners.set(textKey, owners);
  }
  const crossWorkDuplicateUids = new Set();
  for (const owners of storyOwners.values()) {
    if (new Set(owners.map(item => item.identity)).size < 2) continue;
    for (const owner of owners) crossWorkDuplicateUids.add(owner.uid);
  }
  for (const [rawUid, record] of Object.entries(catalog.records)) {
    const uid = validateUid(rawUid);
    if (seen.has(uid) ||
        (!hasOfficialStoryHygieneIssue(record) && !crossWorkDuplicateUids.has(uid))) continue;
    const auditRow = auditedRows.get(uid);
    const sourceRank = Number(auditRow?.sourceRank || 0);
    if (sourceRank < 5) continue;
    const previousRefreshVersion = String(record?.storyAudit?.officialSourceRefreshVersion || "");
    const attemptedAt = Number(record?.storyAudit?.officialSourceRefreshAttemptedAt || 0);
    const attemptedRecently = attemptedAt > 0 && now >= attemptedAt &&
      now - attemptedAt < RETRY_COOLDOWN_MS;
    seen.add(uid);
    if (!FORCE_REFRESH && attemptedRecently && previousRefreshVersion === REFRESH_VERSION) {
      skippedRecentlyAttempted++;
      continue;
    }
    const row = auditRow || {
      uid,
      title: record.title,
      year: Number(record.year),
      kind: record.kind,
      sourceRank
    };
    targets.push({ uid, row, originalOrder: targets.length });
    existingStoryHygieneTargets++;
  }

  // Work most likely to yield an already-discovered official synopsis first.
  // This turns the first checkpoint into a meaningful coverage increase rather
  // than spending the opening batch on low-probability catalogue pages.
  const priority = item => {
    const row = item.row || {};
    const verifiedPremises = Math.max(0, Number(row.officialPremisesVerified) || 0);
    const discoveredPages = Math.max(0, Number(row.officialPagesDiscovered) || 0);
    const sourceRank = Math.max(0, Number(row.sourceRank) || 0);
    const notSearched = row.officialSearchAttempted === true ? 0 : 1;
    const recentWork = Number(row.year) >= 2015 ? 1 : 0;
    return verifiedPremises * 10000 + discoveredPages * 250 +
      notSearched * 20 + (sourceRank === 4 ? 5 : 0) + recentWork;
  };
  targets.sort((a, b) =>
    priority(b) - priority(a) || a.originalOrder - b.originalOrder
  );

  return {
    audit, catalog, targets: targets.map(item => item.uid),
    skippedRecentlyAttempted,
    skippedOutsideFocus,
    existingStoryHygieneTargets,
    archiveSearchRepairTargets: targets.filter(item =>
      item.row?.institutionalArchiveSearchAttempted === true &&
      Math.max(0, Number(item.row?.institutionalArchivePagesDiscovered) || 0) === 0
    ).length,
    priorityTargets: targets.filter(item =>
      Number(item.row?.officialPremisesVerified) > 0
    ).length
  };
}

function summarizeAudit(audit) {
  return {
    verified: Number(audit?.originalSourceVerified || 0),
    total: Number(audit?.total || 0),
    percent: Number(audit?.originalSourceCoveragePercent || 0),
    remaining: Array.isArray(audit?.recordsNeedingOriginalSource)
      ? audit.recordsNeedingOriginalSource.length : null
  };
}

function assertCatalogIntegrity(beforeCatalog, beforeAudit, afterCatalog, afterAudit) {
  const beforeIds = Object.keys(beforeCatalog.records || {}).sort();
  const afterIds = Object.keys(afterCatalog.records || {}).sort();
  if (JSON.stringify(beforeIds) !== JSON.stringify(afterIds)) {
    throw new Error("Story-only batch changed the catalog record set.");
  }

  const stable = value => JSON.stringify(value ?? null);
  let storyChanges = 0;
  for (const uid of beforeIds) {
    const previous = beforeCatalog.records[uid];
    const next = afterCatalog.records[uid];
    if (stable(previous.details) !== stable(next.details)) {
      throw new Error("Story-only batch modified cast or work details: " + uid);
    }
    if (stable(previous.awards) !== stable(next.awards)) {
      throw new Error("Story-only batch modified award data: " + uid);
    }
    if (stable(previous.plot) !== stable(next.plot)) storyChanges++;
  }

  const oldRanks = new Map((beforeAudit.records || []).map(row => [row.uid, Number(row.sourceRank)]));
  const newRanks = new Map((afterAudit.records || []).map(row => [row.uid, Number(row.sourceRank)]));
  for (const [uid, oldRank] of oldRanks) {
    const newRank = newRanks.get(uid);
    if (!Number.isFinite(newRank)) throw new Error("Missing source-audit row after batch: " + uid);
    const previousEntry = beforeCatalog.records?.[uid];
    const nextEntry = afterCatalog.records?.[uid];
    const explicitlyQualityRejected = [previousEntry, nextEntry].some(entry =>
      entry?.plot?.qualityReviewRequired === true ||
      (Array.isArray(entry?.plot?.qualityReviewIssues) && entry.plot.qualityReviewIssues.length > 0));
    if (newRank < oldRank && !explicitlyQualityRejected) {
      throw new Error("Official-source rank regressed without a quality-gate rejection for " +
        uid + ": " + oldRank + " -> " + newRank);
    }
  }
  return { records: beforeIds.length, storyChanges };
}

async function assertOnlyAllowedFilesChanged() {
  const tracked = (await command("git", ["diff", "--name-only", "HEAD"], { capture: true })).stdout
    .split(/\r?\n/).filter(Boolean);
  const untracked = (await command("git", ["ls-files", "--others", "--exclude-standard"], { capture: true })).stdout
    .split(/\r?\n/).filter(Boolean);
  const changed = [...new Set([...tracked, ...untracked])];
  const allowed = new Set(ALLOWED_PATHS);
  const unexpected = changed.filter(filePath => !allowed.has(filePath));
  if (unexpected.length) {
    throw new Error("Story-only batch touched unexpected files: " + unexpected.join(", "));
  }
}

async function persistBatch(batch, batchNumber, batchCount, baselineCatalog, baselineAudit) {
  const argument = "--only-uids=" + batch.join(",");
  await command(process.execPath, [
    BUILDER_PATH,
    "--story-only",
    "--refresh-official-stories",
    "--discover-official-sources",
    argument
  ]);

  const currentCatalog = await readJson(CATALOG_PATH);
  const attemptedAt = Date.now();
  for (const uid of batch) {
    const entry = currentCatalog.records?.[uid];
    if (!entry) throw new Error("Story-only batch did not preserve catalog entry: " + uid);
    entry.storyAudit = {
      ...(entry.storyAudit && typeof entry.storyAudit === "object" ? entry.storyAudit : {}),
      officialSourceRefreshVersion: REFRESH_VERSION,
      officialSourceRefreshAttemptedAt: attemptedAt
    };
  }
  const { writeFile } = await import("node:fs/promises");
  await writeFile(CATALOG_PATH, JSON.stringify(currentCatalog));
  const currentAudit = await readJson(AUDIT_PATH);
  const integrity = assertCatalogIntegrity(
    baselineCatalog, baselineAudit, currentCatalog, currentAudit
  );
  await assertOnlyAllowedFilesChanged();

  await command("git", ["add", "--", ...ALLOWED_PATHS]);
  await command("git", ["diff", "--cached", "--check"]);
  const staged = await command("git", ["diff", "--cached", "--quiet"], { allowFailure: true });
  let commitSha = "";
  if (staged.code === 1) {
    await command("git", [
      "commit", "--quiet", "-m",
      "chore: refresh official synopsis batch " + batchNumber + "/" + batchCount + " [story-refresh]"
    ]);
    await command("git", ["push", "origin", "HEAD:refs/heads/" + CHECKPOINT_BRANCH]);
    commitSha = (await command("git", ["rev-parse", "HEAD"], { capture: true })).stdout.trim();
  } else if (staged.code !== 0) {
    throw new Error("Could not inspect staged story-data changes.");
  }

  const summary = summarizeAudit(currentAudit);
  console.log(
    "PERSISTED CHECKPOINT BATCH " + batchNumber + "/" + batchCount +
    " · processed " + batch.length + " works" +
    " · story fields changed " + integrity.storyChanges +
    " · official-source coverage " + summary.verified + "/" + summary.total +
    " (" + summary.percent + "%)" +
    " · still below original-source tier " + summary.remaining +
    (commitSha ? " · commit " + commitSha : " · no data diff to commit")
  );
  return { summary, commitSha };
}

async function publishProgressiveCheckpoint(
  batchNumber, batchCount, commitSha, verifiedCount, totalRecords
) {
  const currentCoverage = Math.max(0, Number(verifiedCount) || 0) /
    Math.max(1, Number(totalRecords) || 0);
  console.log(
    "DURABLE STORY CHECKPOINT · batch " + batchNumber + "/" + batchCount +
    " saved on " + CHECKPOINT_BRANCH + " · original-source coverage " +
    (currentCoverage * 100).toFixed(2) + "% · production deployment remains held until " +
    (PROGRESSIVE_PUBLISH_THRESHOLD * 100).toFixed(0) + "% of the complete catalog is source-verified."
  );
  // Do not push a partially improved catalog to main or rebuild the live site
  // after reaching 90% of a small retry queue. Final deployment is gated against
  // the full catalog in the workflow after all durable batches have completed.
  return false;
}

async function writeOutput(key, value) {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath) await appendFile(outputPath, key + "=" + String(value) + "\n");
}

const CHECK_ONLY = process.argv.includes("--check");
if (!CHECK_ONLY) await prepareCheckpointBranch();

const { audit, catalog, targets, skippedRecentlyAttempted, skippedOutsideFocus, existingStoryHygieneTargets, archiveSearchRepairTargets, priorityTargets } = await loadTargets();
const current = summarizeAudit(audit);
console.log(
  "Official story-only refresh · current coverage " + current.verified + "/" +
  current.total + " (" + current.percent + "%) · " +
  targets.length + " focused retry targets · " + skippedRecentlyAttempted +
  " held for cooldown · " + skippedOutsideFocus + " outside this repair pass · " +
  existingStoryHygieneTargets + " existing official-story hygiene repairs · " +
  archiveSearchRepairTargets + " archive-zero-result retries · " + priorityTargets +
  " with previously verified official premises prioritized · batch size " + BATCH_SIZE +
  (FORCE_REFRESH ? " · forced retry enabled." : ".")
);

if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, "\n| Batch | Works processed | Original-source coverage | Still below original tier |\n|---:|---:|---:|---:|\n");
}

if (CHECK_ONLY) {
  console.log("Refresh target manifest is valid; no data was changed.");
  process.exit(0);
}

if (!targets.length) {
  console.log("No eligible records need a retry. Recent failed attempts will not be repeated on every workflow run.");
  await writeOutput("batch_commits", 0);
  process.exit(0);
}

await command("git", ["config", "user.name", "github-actions[bot]"]);
await command("git", ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);

const batchCount = Math.ceil(targets.length / BATCH_SIZE);
let committedBatches = 0;
let latestSummary = current;
for (let offset = 0; offset < targets.length; offset += BATCH_SIZE) {
  const batchNumber = Math.floor(offset / BATCH_SIZE) + 1;
  const batch = targets.slice(offset, offset + BATCH_SIZE);
  const result = await persistBatch(
    batch, batchNumber, batchCount, catalog, audit
  );
  latestSummary = result.summary;
  if (result.commitSha) committedBatches++;
  await publishProgressiveCheckpoint(batchNumber, batchCount, result.commitSha, result.summary.verified, result.summary.total);
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    await appendFile(summaryPath,
      "| " + batchNumber + " | " + batch.length + " | " +
      result.summary.verified + "/" + result.summary.total + " (" +
      result.summary.percent + "%) | " + result.summary.remaining + " |\\n"
    );
  }
}

const headSha = (await command("git", ["rev-parse", "HEAD"], { capture: true })).stdout.trim();
const changedSinceBaseline = await command(
  "git", ["diff", "--quiet", BASE_SHA, "HEAD", "--", ...ALLOWED_PATHS],
  { allowFailure: true }
);
if (changedSinceBaseline.code !== 0 && changedSinceBaseline.code !== 1) {
  throw new Error("Could not verify the final story-data commit range.");
}
await writeOutput("batch_commits", committedBatches);
await writeOutput("final_commit_sha", headSha);
console.log(
  "ALL STORY BATCHES COMPLETE · " + latestSummary.verified + "/" +
  latestSummary.total + " official/source-verified (" + latestSummary.percent +
  "%) · " + latestSummary.remaining + " still need stronger original sources."
);
