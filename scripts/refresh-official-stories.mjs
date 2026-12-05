import { readFile, writeFile, appendFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AUDIT_PATH = path.join(ROOT, "assets/data/official-source-audit.json");
const SYNOPSIS_AUDIT_PATH = path.join(ROOT, "assets/data/synopsis-audit.json");
const CATALOG_PATH = path.join(ROOT, "assets/data/synopsis-catalog.json");
const BUILDER_PATH = path.join(ROOT, "scripts/build-synopsis-catalog.mjs");
const ALLOWED_PATHS = [
  "assets/data/synopsis-catalog.json",
  "assets/data/synopsis-audit.json",
  "assets/data/official-source-audit.json"
];
const BATCH_SIZE = Math.max(25, Math.min(100, Number(process.env.STORY_REFRESH_BATCH_SIZE) || 100));
const MAX_WORKS_PER_RUN = (() => {
  const raw = String(process.env.STORY_REFRESH_MAX_WORKS ?? "100").trim().toLowerCase();
  if (raw === "0" || raw === "all") return 0;
  const value = Number(raw || 100);
  if (!Number.isSafeInteger(value) || value < 1 || value > 250) {
    throw new Error("STORY_REFRESH_MAX_WORKS must be 1–250, 0, or 'all'.");
  }
  return value;
})();
const PROGRESSIVE_PUBLISH_THRESHOLD = 0.90;
const CHECKPOINT_BRANCH = "story-refresh-checkpoints";
const RETRY_COOLDOWN_MS = 30 * 864e5;
// v31 quarantines cross-work source reuse and promotional/episode metadata before discovery.
// Recent attempts remain on cooldown across code versions; only newly flagged quality
// defects are reopened, preventing a version bump from rescanning the full catalogue.
const REFRESH_VERSION = "2026-12-05-v34-source-stage-cooldown-isolation";
const SOURCE_MODE = String(process.env.STORY_REFRESH_SOURCE_MODE || "saved-only");
const REUSE_SAVED_OFFICIAL_SOURCES_ONLY = SOURCE_MODE === "saved-only";
const RETRY_SKIPPED_OFFICIAL_READERS_ONLY = SOURCE_MODE === "retry-skipped-official-readers-only";
const NEVER_SEARCHED_RIGHTSHOLDERS_ONLY = SOURCE_MODE === "discover-never-searched-rightsholders";
const DISCOVER_RIGHTSHOLDER_SOURCES_ONLY = SOURCE_MODE === "discover-new-tmdb-rightsholder-sources" || NEVER_SEARCHED_RIGHTSHOLDERS_ONLY;
const FORCE_REFRESH = process.env.FORCE_STORY_REFRESH === "true";
const BASE_SHA = String(process.env.BASE_SHA || "").trim();

function decodeCapturedStdout(chunks) {
  // Decode only after all process bytes are joined; decoding each stream chunk
  // separately can split an Arabic UTF-8 character and inject U+FFFD.
  return Buffer.concat(chunks).toString("utf8");
}

function command(program, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, {
      cwd: ROOT,
      env: process.env,
      stdio: options.capture ? ["ignore", "pipe", "inherit"] : "inherit"
    });
    const stdoutChunks = [];
    if (options.capture) child.stdout.on("data", chunk => { stdoutChunks.push(Buffer.from(chunk)); });
    child.once("error", reject);
    child.once("close", (code, signal) => {
      const stdout = options.capture ? decodeCapturedStdout(stdoutChunks) : "";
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

const stableJson = value => JSON.stringify(value ?? null);
const plotHasQualityRejection = plot => plot?.qualityReviewRequired === true ||
  (Array.isArray(plot?.qualityReviewIssues) && plot.qualityReviewIssues.length > 0);

async function readGitJson(revision, filePath) {
  const result = await command("git", ["show", revision + ":" + filePath], { capture: true });
  return JSON.parse(result.stdout);
}

// Old durable checkpoint batches and a newer full catalog build can both
// update the same JSON files. Reconcile at work/story level: keep current main
// metadata, and adopt a checkpoint story only when its verified source tier is
// strictly better (or it clears a quality rejection on main).
async function reconcileConflictedStoryCheckpoint(checkpointSha, mainSha, baseSha) {
  const [
    baseCatalog, checkpointCatalog, mainCatalog,
    checkpointAudit, mainAudit, mainSynopsisAudit
  ] = await Promise.all([
    readGitJson(baseSha, "assets/data/synopsis-catalog.json"),
    readGitJson(checkpointSha, "assets/data/synopsis-catalog.json"),
    readGitJson(mainSha, "assets/data/synopsis-catalog.json"),
    readGitJson(checkpointSha, "assets/data/official-source-audit.json"),
    readGitJson(mainSha, "assets/data/official-source-audit.json"),
    readGitJson(mainSha, "assets/data/synopsis-audit.json")
  ]);

  const checkpointRows = new Map((checkpointAudit.records || []).map(row => [row.uid, row]));
  const mainRows = new Map((mainAudit.records || []).map(row => [row.uid, row]));
  const mergedCatalog = structuredClone(mainCatalog);
  const adoptedStoryUids = new Set();
  let restoredCooldownMarkers = 0;

  for (const [uid, currentMainEntry] of Object.entries(mergedCatalog.records || {})) {
    const baseEntry = baseCatalog.records?.[uid];
    const checkpointEntry = checkpointCatalog.records?.[uid];
    if (!baseEntry || !checkpointEntry || !currentMainEntry) continue;

    const checkpointChangedStory =
      stableJson(checkpointEntry.plot) !== stableJson(baseEntry.plot) ||
      stableJson(checkpointEntry.storyAudit) !== stableJson(baseEntry.storyAudit);
    if (!checkpointChangedStory) continue;

    const checkpointRank = Number(checkpointRows.get(uid)?.sourceRank) || 0;
    const mainRank = Number(mainRows.get(uid)?.sourceRank) || 0;
    const checkpointRejected = plotHasQualityRejection(checkpointEntry.plot);
    const mainRejected = plotHasQualityRejection(currentMainEntry.plot);
    const adoptCheckpointStory = !checkpointRejected &&
      (mainRejected || checkpointRank > mainRank);

    if (adoptCheckpointStory) {
      currentMainEntry.plot = checkpointEntry.plot ?? null;
      currentMainEntry.storyAudit = checkpointEntry.storyAudit ?? null;
      adoptedStoryUids.add(uid);
    }

    // Keep the successful v21 attempt markers even when the newer main plot
    // wins. This prevents 877 already-searched titles from being downloaded
    // and searched again immediately after recovering their checkpoints.
    const checkpointVersion = String(checkpointEntry.storyAudit?.officialSourceRefreshVersion || "");
    const checkpointAttemptedAt = Number(checkpointEntry.storyAudit?.officialSourceRefreshAttemptedAt || 0);
    const currentAttemptedAt = Number(currentMainEntry.storyAudit?.officialSourceRefreshAttemptedAt || 0);
    if (checkpointVersion === REFRESH_VERSION && checkpointAttemptedAt > 0 &&
        checkpointAttemptedAt >= currentAttemptedAt) {
      currentMainEntry.storyAudit = {
        ...(currentMainEntry.storyAudit && typeof currentMainEntry.storyAudit === "object"
          ? currentMainEntry.storyAudit : {}),
        officialSourceRefreshVersion: checkpointVersion,
        officialSourceRefreshAttemptedAt: checkpointAttemptedAt
      };
      restoredCooldownMarkers++;
    }
  }

  mergedCatalog.generatedAt = new Date().toISOString();
  mergedCatalog.recordCount = Object.keys(mergedCatalog.records || {}).length;

  const mergedRows = [];
  for (const [uid, mainRow] of mainRows) {
    if (!mergedCatalog.records?.[uid]) continue;
    const checkpointRow = checkpointRows.get(uid);
    const checkpointEntry = checkpointCatalog.records?.[uid];
    const attemptedInCheckpoint =
      checkpointEntry?.storyAudit?.officialSourceRefreshVersion === REFRESH_VERSION &&
      Number(checkpointEntry?.storyAudit?.officialSourceRefreshAttemptedAt) > 0;
    let row = { ...mainRow };

    if (adoptedStoryUids.has(uid) && checkpointRow) {
      row = {
        ...row,
        source: checkpointRow.source || row.source,
        sourceUrl: checkpointRow.sourceUrl || row.sourceUrl,
        sourceRank: Number(checkpointRow.sourceRank) || 0,
        officialSource: Number(checkpointRow.sourceRank) >= 5,
        officialPagesDiscovered: Math.max(
          Number(row.officialPagesDiscovered) || 0,
          Number(checkpointRow.officialPagesDiscovered) || 0
        ),
        officialPremisesVerified: Math.max(
          Number(row.officialPremisesVerified) || 0,
          Number(checkpointRow.officialPremisesVerified) || 0
        )
      };
    }
    if (attemptedInCheckpoint && checkpointRow) {
      row.officialSearchAttempted = row.officialSearchAttempted === true ||
        checkpointRow.officialSearchAttempted === true;
      row.institutionalArchiveSearchAttempted =
        row.institutionalArchiveSearchAttempted === true ||
        checkpointRow.institutionalArchiveSearchAttempted === true;
      row.institutionalArchivePagesDiscovered = Math.max(
        Number(row.institutionalArchivePagesDiscovered) || 0,
        Number(checkpointRow.institutionalArchivePagesDiscovered) || 0
      );
      row.institutionalArchivePremisesVerified = Math.max(
        Number(row.institutionalArchivePremisesVerified) || 0,
        Number(checkpointRow.institutionalArchivePremisesVerified) || 0
      );
      row.broadOfficialSearchAttempted = row.broadOfficialSearchAttempted === true ||
        checkpointRow.broadOfficialSearchAttempted === true;
    }
    row.uid = uid;
    row.officialSource = Number(row.sourceRank) >= 5;
    mergedRows.push(row);
  }

  const sortByWork = (a, b) =>
    Number(a.year) - Number(b.year) ||
    String(a.title || "").localeCompare(String(b.title || "")) ||
    String(a.uid || "").localeCompare(String(b.uid || ""));
  mergedRows.sort(sortByWork);

  const rankCounts = { 7: 0, 6: 0, 3: 0, 4: 0, 2: 0, 1: 0, other: 0 };
  for (const row of mergedRows) {
    const rank = Number(row.sourceRank) || 0;
    if (Object.prototype.hasOwnProperty.call(rankCounts, rank)) rankCounts[rank]++;
    else rankCounts.other++;
  }
  const coverageMetrics = (() => {
    const total = Math.max(1, mergedRows.length);
    const primaryOriginalSourceVerified = rankCounts[7];
    const trustedSourceVerified = rankCounts[7] + rankCounts[6];
    return {
      primaryOriginalSourceVerified,
      primaryOriginalSourceCoveragePercent: Number(
        (primaryOriginalSourceVerified / total * 100).toFixed(2)
      ),
      trustedSourceVerified,
      trustedSourceCoveragePercent: Number(
        (trustedSourceVerified / total * 100).toFixed(2)
      )
    };
  })();
  const originalSourceVerified = coverageMetrics.trustedSourceVerified;
  const recordsNeedingOriginalSource = mergedRows.filter(row => Number(row.sourceRank) < 5);
  const recordsNeedingPrimaryOriginalSource = mergedRows.filter(row => Number(row.sourceRank) < 7);
  const recordsUsingWikipedia = mergedRows.filter(row => Number(row.sourceRank) === 1);
  const searchVerifiedPages = Object.values(mergedCatalog.records || {}).reduce((total, entry) => {
    const check = (entry?.storyAudit?.sourceChecks || [])
      .find(item => item?.source === "Official-source web search");
    return total + Math.max(0, Number(check?.verifiedPremises) || 0);
  }, 0);
  const broadSearchVerifiedPages = Object.values(mergedCatalog.records || {}).reduce((total, entry) => {
    const check = (entry?.storyAudit?.sourceChecks || [])
      .find(item => item?.source === "Broad official-source web search");
    return total + Math.max(0, Number(check?.verifiedPremises) || 0);
  }, 0);
  const broadSearchDiscovered = Object.values(mergedCatalog.records || {}).reduce((total, entry) => {
    const check = (entry?.storyAudit?.sourceChecks || [])
      .find(item => item?.source === "Broad official-source web search");
    return total + Math.max(0, Number(check?.discovered) || 0);
  }, 0);
  const mergedAudit = {
    ...mainAudit,
    generatedAt: new Date().toISOString(),
    total: mergedRows.length,
    originalOfficial: rankCounts[7],
    sourceVerifiedEditorial: rankCounts[6],
    officialOrIndustry: rankCounts[3],
    referenceDatabase: rankCounts[4],
    aggregator: rankCounts[2],
    encyclopediaFallback: rankCounts[1],
    otherOrUnknown: rankCounts.other,
    discoveredOfficialPages: mergedRows.reduce((sum, row) =>
      sum + Math.max(0, Number(row.officialPagesDiscovered) || 0), 0),
    verifiedOfficialPages: mergedRows.reduce((sum, row) =>
      sum + Math.max(0, Number(row.officialPremisesVerified) || 0), 0),
    searchAttempts: mergedRows.filter(row => row.officialSearchAttempted === true).length,
    searchVerifiedPages,
    broadSearchAttempts: Object.values(mergedCatalog.records || {}).filter(entry =>
      entry?.storyAudit?.broadOfficialSearchAttempted === true
    ).length,
    broadSearchDiscovered,
    broadSearchVerifiedPages,
    institutionalPagesDiscovered: mergedRows.reduce((sum, row) =>
      sum + Math.max(0, Number(row.institutionalArchivePagesDiscovered) || 0), 0),
    institutionalPremisesVerified: mergedRows.reduce((sum, row) =>
      sum + Math.max(0, Number(row.institutionalArchivePremisesVerified) || 0), 0),
    institutionalSearchAttempts: mergedRows.filter(row =>
      row.institutionalArchiveSearchAttempted === true).length,
    records: mergedRows,
    recordsNeedingOriginalSource,
    recordsNeedingPrimaryOriginalSource,
    recordsUsingWikipedia,
    originalSourceVerified,
    originalSourceCoveragePercent: coverageMetrics.trustedSourceCoveragePercent,
    ...coverageMetrics
  };

  // synopsis-audit.json comes from the later main build; retain that report.
  const mergeDetailsMismatches = Object.keys(mainCatalog.records || {}).filter(uid =>
    !isDeepStrictEqual(
      mergedCatalog.records?.[uid]?.details ?? null,
      mainCatalog.records?.[uid]?.details ?? null
    )
  );
  if (mergeDetailsMismatches.length) {
    throw new Error("Checkpoint reconciliation mutated latest-main details: " +
      mergeDetailsMismatches.slice(0, 10).join(", "));
  }
  const laLaLand = mainCatalog.records?.["ca-archive-movie-2016-la-la-land"];
  console.log("Checkpoint merge refs · checkpoint " + checkpointSha +
    " · latest main " + mainSha + " · common base " + baseSha +
    " · La La Land latest-main details timestamp " +
    String(laLaLand?.details?.savedAt || "unavailable"));
  await writeFile(CATALOG_PATH, JSON.stringify(mergedCatalog));
  const writtenCatalog = await readJson(CATALOG_PATH);
  const writtenDetailsMismatches = Object.keys(mainCatalog.records || {}).filter(uid =>
    !isDeepStrictEqual(
      writtenCatalog.records?.[uid]?.details ?? null,
      mainCatalog.records?.[uid]?.details ?? null
    )
  );
  if (writtenDetailsMismatches.length) {
    throw new Error("Checkpoint reconciliation changed latest-main details on disk: " +
      writtenDetailsMismatches.slice(0, 10).join(", "));
  }
  await writeFile(AUDIT_PATH, JSON.stringify(mergedAudit));
  await writeFile(SYNOPSIS_AUDIT_PATH, JSON.stringify(mainSynopsisAudit));
  console.log(
    "Checkpoint conflict reconciled per work · " + adoptedStoryUids.size +
    " higher-ranked original stories adopted · " + restoredCooldownMarkers +
    " completed retry cooldown markers restored · latest main cast, details and awards retained."
  );
}

async function prepareCheckpointBranch() {
  if (!BASE_SHA) throw new Error("BASE_SHA is required before preparing durable story checkpoints.");
  // Resuming an existing checkpoint branch may require a merge commit when
  // main has advanced since the last run. Configure the bot identity before
  // that merge, not later in the batch-processing setup.
  await command("git", ["config", "user.name", "github-actions[bot]"]);
  await command("git", ["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);
  // Fetch only main's commit graph, without blobs. GitHub checkout may
  // already have supplied a complete history (for example, when a runner or
  // cache reuses a full repository). --unshallow is valid only for shallow
  // repositories; using it unconditionally aborts otherwise-valid runs.
  const shallowRepository = (await command("git", [
    "rev-parse", "--is-shallow-repository"
  ], { capture: true })).stdout.trim() === "true";
  const mainFetchArgs = ["fetch", "--no-tags", "--filter=blob:none"];
  if (shallowRepository) {
    mainFetchArgs.push("--unshallow");
    console.log("Checkpoint setup · shallow repository detected; fetching complete main history.");
  } else {
    console.log("Checkpoint setup · complete repository history detected; fetching latest main without --unshallow.");
  }
  mainFetchArgs.push("origin", "+refs/heads/main:refs/remotes/origin/main");
  await command("git", mainFetchArgs);
  const latestMainSha = (await command("git", [
    "rev-parse", "refs/remotes/origin/main"
  ], { capture: true })).stdout.trim();
  if (!latestMainSha) throw new Error("Could not identify the latest main commit for integrity verification.");
  await writeOutput("integrity_baseline_sha", latestMainSha);
  const remoteBranch = await command("git", [
    "ls-remote", "--heads", "origin", "refs/heads/" + CHECKPOINT_BRANCH
  ], { capture: true });
  if (remoteBranch.stdout.trim()) {
    await command("git", [
      "fetch", "--no-tags", "--filter=blob:none", "origin",
      "+refs/heads/" + CHECKPOINT_BRANCH + ":refs/remotes/origin/" + CHECKPOINT_BRANCH
    ]);
    await command("git", [
      "checkout", "-B", CHECKPOINT_BRANCH, "refs/remotes/origin/" + CHECKPOINT_BRANCH
    ]);
    const checkpointSha = (await command("git", ["rev-parse", "HEAD"], { capture: true })).stdout.trim();
    const merged = await command("git", ["merge", "--no-edit", "origin/main"], { allowFailure: true });
    if (merged.code !== 0) {
      const unresolved = (await command("git", [
        "diff", "--name-only", "--diff-filter=U"
      ], { capture: true })).stdout.split(/\r?\n/).filter(Boolean);
      const allowedConflicts = new Set(ALLOWED_PATHS);
      const unexpectedConflicts = unresolved.filter(filePath => !allowedConflicts.has(filePath));
      if (!unresolved.length || unexpectedConflicts.length) {
        await command("git", ["merge", "--abort"], { allowFailure: true });
        throw new Error("Checkpoint merge has unsupported conflicts: " +
          (unexpectedConflicts.join(", ") || "no resolvable JSON conflicts were reported."));
      }
      const mainSha = (await command("git", ["rev-parse", "MERGE_HEAD"], { capture: true })).stdout.trim();
      const baseSha = (await command("git", ["merge-base", checkpointSha, mainSha], { capture: true })).stdout.trim();
      if (!baseSha || !mainSha) {
        await command("git", ["merge", "--abort"], { allowFailure: true });
        throw new Error("Could not identify the common base for safe checkpoint reconciliation.");
      }
      try {
        await reconcileConflictedStoryCheckpoint(checkpointSha, mainSha, baseSha);
        await command("git", ["add", "--", ...ALLOWED_PATHS]);
        await command("git", ["commit", "--no-edit"]);
      } catch (error) {
        await command("git", ["merge", "--abort"], { allowFailure: true });
        throw error;
      }
    } else {
      // A checkpoint branch may already contain every main commit while its
      // later story-only commits still overwrite stronger stories now on main.
      // A clean/ancestor merge does not raise a Git conflict, so reconcile
      // every work explicitly instead of trusting commit ancestry alone.
      const mainSha = (await command("git", [
        "rev-parse", "refs/remotes/origin/main"
      ], { capture: true })).stdout.trim();
      const baseSha = (await command("git", [
        "merge-base", checkpointSha, mainSha
      ], { capture: true })).stdout.trim();
      if (!baseSha || !mainSha) {
        throw new Error("Could not identify the common base for clean checkpoint reconciliation.");
      }
      try {
        await reconcileConflictedStoryCheckpoint(checkpointSha, mainSha, baseSha);
        await command("git", ["add", "--", ...ALLOWED_PATHS]);
        const staged = await command("git", ["diff", "--cached", "--quiet"], { allowFailure: true });
        if (staged.code === 1) {
          await command("git", [
            "commit", "-m", "chore: reconcile story checkpoints with latest main"
          ]);
        } else if (staged.code !== 0) {
          throw new Error("Could not check whether reconciled story data needs a checkpoint commit.");
        }
      } catch (error) {
        await command("git", ["merge", "--abort"], { allowFailure: true });
        throw error;
      }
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
      savedIssues.includes("cross-work-shared-official-source-url") ||
      savedIssues.includes("unrelated-franchise-promotional-content") ||
      savedIssues.includes("official-page-rating-or-streaming-metadata") ||
      savedIssues.includes("official-page-cookie-consent-or-legal-artifact") ||
      savedIssues.includes("official-page-promotional-call-to-action") ||
      savedIssues.includes("episode-specific-description") ||
      savedIssues.includes("work-title-content-mismatch")) return true;
  if (!text) return false;
  if (/(?:ملفات\s+تعريف\s+الارتباط|الكوكيز|تفضيلات\s+إلغاء\s+الاشتراك|إلغاء\s+الاشتراك\s+في\s+بعض|سياسة\s+الخصوصية|إعدادات\s+الخصوصية|المعلومات\s+الشخصية|معرفات\s+الأجهزة|الإعلانات\s+المستهدفة|السماح\s+بالبيع|يجب\s+أن\s+يكون\s+عمرك|الولايات\s+المتحدة\s+فقط|خطة\s+(?:تناسب|تلائم)\s+احتياجاتك|عرض\s+ترويجي\s+صالح|معلومات\s+الاتصال\s+المباشرة|إرسال\s+النموذج\s+أدناه|\bcookie (?:settings?|preferences?|notice|policy)\b|\bwe use cookies\b|\bprivacy notice\b|\bprivacy choices\b|\bdo not sell or share\b|\btargeted advertising\b|\ba plan to suit your needs\b|\bstandard with ads\b|\bterms (?:and|&) conditions\b|\bpersonal information\b)/iu.test(text)) return true;
  if (/(?:شاهد المقطورات|شاهد المقطع الدعائي|شاهد العروض الترويجية|تعرف على المزيد|تعرّف على المزيد|اعرف المزيد|اكتشف المزيد|انضم إلى|انضم الآن|العب الآن|ابدأ اللعب|حمّل الآن|نزّل الآن|المزيد من طرق المشاهدة|طرق مشاهدة إضافية|watch trailers?|watch the trailer|learn more|discover more|join the fight|play now|play for free|download now|more ways to watch|more viewing options|TV-(?:Y7|G|PG|14|MA)|PG-13|fortnite|galactus|nexus\s+war|Blu[ -]?Ray|\bDVD\b|\bNOW STREAMING\b|\bNOW ON DIGITAL\b|DISNEY\+)/iu.test(text)) return true;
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
  const sourceRows = Array.isArray(audit?.recordsNeedingPrimaryOriginalSource)
    ? audit.recordsNeedingPrimaryOriginalSource
    : (Array.isArray(audit?.records)
      ? audit.records.filter(row => Number(row?.sourceRank) < 7)
      : audit?.recordsNeedingOriginalSource);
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
    if (!Number.isFinite(sourceRank) || sourceRank >= 7) {
      throw new Error("A primary-original-source-verified record was unexpectedly included in the refresh queue: " + uid);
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
    const searchedOfficialDomains = Array.isArray(record?.storyAudit?.searchedOfficialDomains)
      ? record.storyAudit.searchedOfficialDomains : [];
    const searchedInstitutionalDomains = Array.isArray(record?.storyAudit?.searchedInstitutionalDomains)
      ? record.storyAudit.searchedInstitutionalDomains : [];
    const hasAnyRecordedOfficialSearch =
      row.officialSearchAttempted === true ||
      row.institutionalArchiveSearchAttempted === true ||
      record?.storyAudit?.broadOfficialSearchAttempted === true ||
      searchedOfficialDomains.length > 0 ||
      searchedInstitutionalDomains.length > 0;
    const hasSavedStoryHygieneIssue = hasOfficialStoryHygieneIssue(record);
    const hasEmptyInstitutionalArchiveSearch =
      row.institutionalArchiveSearchAttempted === true &&
      Math.max(0, Number(row.institutionalArchivePagesDiscovered) || 0) === 0;
    // v19 repairs unresolved entries whose institutional archive results
    // were previously lost because archive indexes used generic result titles.
    if (RETRY_SKIPPED_OFFICIAL_READERS_ONLY) {
      if (!hasWorkSpecificSkippedReader) {
        skippedOutsideFocus++;
        continue;
      }
    } else if (NEVER_SEARCHED_RIGHTSHOLDERS_ONLY) {
      if (hasAnyRecordedOfficialSearch) {
        skippedOutsideFocus++;
        continue;
      }
    } else if (!DISCOVER_RIGHTSHOLDER_SOURCES_ONLY && !hasOfficialTranslationQualityRejection &&
        !hasWorkSpecificSkippedReader && !hasSavedStoryHygieneIssue &&
        !hasEmptyInstitutionalArchiveSearch) {
      skippedOutsideFocus++;
      continue;
    }
    // These two modes intentionally reopen only records whose missing source
    // work has not yet been attempted in that specific recovery pass.
    // Reopen a recent attempt once when the source-discovery version changes.
    // The builder separately filters previously searched rightsholder domains,
    // already-searched archive domains and inspected URLs, so this probes only
    // newly mapped domains without repeating old page fetches or broad searches.
    const shouldSkipRecentAttempt = attemptedRecently &&
      (REUSE_SAVED_OFFICIAL_SOURCES_ONLY || previousRefreshVersion === REFRESH_VERSION) &&
      !RETRY_SKIPPED_OFFICIAL_READERS_ONLY &&
      !NEVER_SEARCHED_RIGHTSHOLDERS_ONLY &&
      !hasSavedStoryHygieneIssue;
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
    const identity = "work:" + [
      String(record?.title || "").toLowerCase(), Number(record?.year), record?.kind
    ].join("|");
    const owners = storyOwners.get(textKey) || [];
    owners.push({ uid, identity });
    storyOwners.set(textKey, owners);
  }
  const crossWorkDuplicateUids = new Set();
  for (const owners of storyOwners.values()) {
    if (new Set(owners.map(item => item.identity)).size < 2) continue;
    for (const owner of owners) crossWorkDuplicateUids.add(owner.uid);
  }

  const sourceUrlOwners = new Map();
  for (const [uid, record] of Object.entries(catalog.records)) {
    const plot = record?.plot || {};
    if (plot.verified !== true || plot.sourceTier !== "official-original") continue;
    let canonical = "";
    try {
      const url = new URL(String(plot.sourceUrl || ""));
      if (url.protocol !== "https:" || url.username || url.password || url.port) continue;
      url.hash = "";
      url.search = "";
      url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
      url.pathname = url.pathname.replace(/\/+$/, "");
      canonical = url.href;
    } catch {}
    if (!canonical) continue;
    const identity = [
      String(record?.title || "").toLowerCase(), Number(record?.year), record?.kind
    ].join("|");
    const owners = sourceUrlOwners.get(canonical) || [];
    owners.push({ uid, identity });
    sourceUrlOwners.set(canonical, owners);
  }
  const crossWorkSharedSourceUrlUids = new Set();
  for (const owners of sourceUrlOwners.values()) {
    if (new Set(owners.map(item => item.identity)).size < 2) continue;
    for (const owner of owners) crossWorkSharedSourceUrlUids.add(owner.uid);
  }

  for (const [rawUid, record] of Object.entries(catalog.records)) {
    const uid = validateUid(rawUid);
    if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY || seen.has(uid) ||
        (!hasOfficialStoryHygieneIssue(record) &&
         !crossWorkDuplicateUids.has(uid) &&
         !crossWorkSharedSourceUrlUids.has(uid))) continue;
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
  const primaryVerified = Number.isFinite(Number(audit?.primaryOriginalSourceVerified))
    ? Number(audit.primaryOriginalSourceVerified)
    : Math.max(0, Number(audit?.originalOfficial) || 0);
  const total = Number(audit?.total || 0);
  const primaryPercent = Number.isFinite(Number(audit?.primaryOriginalSourceCoveragePercent))
    ? Number(audit.primaryOriginalSourceCoveragePercent)
    : Number((primaryVerified / Math.max(1, total) * 100).toFixed(2));
  const primaryQueue = audit?.recordsNeedingPrimaryOriginalSource ??
    audit?.recordsNeedingOriginalSource;
  return {
    verified: primaryVerified,
    total,
    percent: primaryPercent,
    remaining: Array.isArray(primaryQueue) ? primaryQueue.length : null,
    trustedVerified: Number(audit?.trustedSourceVerified ?? audit?.originalSourceVerified ?? 0),
    trustedPercent: Number(audit?.trustedSourceCoveragePercent ?? audit?.originalSourceCoveragePercent ?? 0),
    broadSearchAttempts: Number(audit?.broadSearchAttempts || 0),
    broadSearchVerifiedPages: Number(audit?.broadSearchVerifiedPages || 0)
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
  const builderArgs = [
    BUILDER_PATH,
    "--story-only",
    "--refresh-official-stories",
    argument
  ];
  if (RETRY_SKIPPED_OFFICIAL_READERS_ONLY) {
    builderArgs.push("--retry-skipped-official-readers-only");
  } else if (REUSE_SAVED_OFFICIAL_SOURCES_ONLY) {
    builderArgs.push("--reuse-saved-official-sources-only");
  } else {
    builderArgs.push("--discover-official-sources");
    if (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY) builderArgs.push("--discover-rightsholder-sites-only");
  }
  await command(process.execPath, builderArgs);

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
    " · primary original-source coverage " + summary.verified + "/" + summary.total +
    " (" + summary.percent + "%)" +
    " · still needing primary original sources " + summary.remaining +
    " · broad searches attempted " + summary.broadSearchAttempts +
    " · broad source pages verified " + summary.broadSearchVerifiedPages +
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
    " saved on " + CHECKPOINT_BRANCH + " · primary original-source coverage " +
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

const loaded = await loadTargets();
const {
  audit, catalog, skippedRecentlyAttempted, skippedOutsideFocus,
  existingStoryHygieneTargets, archiveSearchRepairTargets, priorityTargets
} = loaded;
const eligibleTargets = loaded.targets;
const targets = MAX_WORKS_PER_RUN
  ? eligibleTargets.slice(0, MAX_WORKS_PER_RUN)
  : eligibleTargets;
const deferredByRunLimit = eligibleTargets.length - targets.length;
const current = summarizeAudit(audit);
console.log(
  "Official story-only refresh · primary original-source coverage " + current.verified + "/" +
  current.total + " (" + current.percent + "%) · " +
  targets.length + " selected from " + eligibleTargets.length +
  " eligible unresolved works · " + deferredByRunLimit + " deferred to a later manual run · " +
  skippedRecentlyAttempted + " held for cooldown · " + skippedOutsideFocus +
  " outside this repair pass" +
  (RETRY_SKIPPED_OFFICIAL_READERS_ONLY
    ? " · saved skipped-reader recovery only; no page refetches or new searches"
    : (NEVER_SEARCHED_RIGHTSHOLDERS_ONLY
      ? " · untouched-only rights-holder discovery; previously searched works are excluded"
      : (REUSE_SAVED_OFFICIAL_SOURCES_ONLY
        ? " · saved-source reuse only (no new searches)"
        : (DISCOVER_RIGHTSHOLDER_SOURCES_ONLY
          ? " · new TMDB rights-holder + institutional-source discovery; skip every previously inspected host"
          : " · discovery search enabled")))) + " · " +
  existingStoryHygieneTargets + " existing official-story hygiene repairs · " +
  archiveSearchRepairTargets + " archive-zero-result retries · " + priorityTargets +
  " with previously verified official premises prioritized · internal batch size " + BATCH_SIZE +
  (MAX_WORKS_PER_RUN ? " · per-run cap " + MAX_WORKS_PER_RUN : " · full-queue mode") +
  (FORCE_REFRESH ? " · forced retry enabled." : ".")
);

if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY,
    "\n| Run selection | Works | Primary original-source coverage | Still needing primary original source |\n|---|---:|---:|---:|\n" +
    "| Selected from eligible queue | " + targets.length + " / " + eligibleTargets.length +
    " | " + current.percent + "% | " + current.remaining + " |\n" +
    "| Deferred to next manual run | " + deferredByRunLimit + " | — | — |\n" +
    "\n| Batch | Works processed | Primary original-source coverage | Still needing primary original source |\n|---:|---:|---:|---:|\n"
  );
}

if (CHECK_ONLY) {
  const utf8Fixture = "قصة عربية: La La Land والأفلام والمسلسلات";
  const utf8Bytes = Buffer.from(utf8Fixture, "utf8");
  for (let split = 1; split < utf8Bytes.length; split++) {
    const decoded = decodeCapturedStdout([
      utf8Bytes.subarray(0, split), utf8Bytes.subarray(split)
    ]);
    if (decoded !== utf8Fixture) {
      throw new Error("Git stdout capture corrupted UTF-8 at split byte " + split);
    }
  }
  console.log("Git stdout UTF-8 boundary test passed for Arabic and mixed-script text.");
  console.log("Refresh target manifest is valid; no data was changed.");
  process.exit(0);
}

if (!targets.length) {
  console.log("No eligible records need another network retry. Preserving reconciled checkpoint improvements and continuing to the final integrity/publish gate.");
  await writeOutput("batch_commits", 0);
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
await writeOutput("selected_works", targets.length);
await writeOutput("deferred_by_run_limit", deferredByRunLimit);
await writeOutput("final_commit_sha", headSha);
console.log(
  "ALL STORY BATCHES COMPLETE · " + latestSummary.verified + "/" +
  latestSummary.total + " official/source-verified (" + latestSummary.percent +
  "%) · " + latestSummary.remaining + " still need primary original sources."
);
