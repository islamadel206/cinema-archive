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
const BATCH_SIZE = Math.max(50, Math.min(200, Number(process.env.STORY_REFRESH_BATCH_SIZE) || 150));
const CHECKPOINT_BRANCH = "story-refresh-checkpoints";
const RETRY_COOLDOWN_MS = 30 * 864e5;
const REFRESH_VERSION = "2026-12-04-batched-official-sources-v7-arabic-quality-broad-search";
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
    const attemptedAt = Number(record?.storyAudit?.officialSourceRefreshAttemptedAt || 0);
    const attemptedRecently = record?.storyAudit?.officialSourceRefreshVersion === REFRESH_VERSION &&
      attemptedAt > 0 && now >= attemptedAt && now - attemptedAt < RETRY_COOLDOWN_MS;
    if (!FORCE_REFRESH && attemptedRecently) {
      skippedRecentlyAttempted++;
      continue;
    }
    targets.push(uid);
  }

  return { audit, catalog, targets, skippedRecentlyAttempted };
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
    if (newRank < oldRank) {
      throw new Error("Official-source rank regressed for " + uid + ": " + oldRank + " -> " + newRank);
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

async function writeOutput(key, value) {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath) await appendFile(outputPath, key + "=" + String(value) + "\n");
}

const CHECK_ONLY = process.argv.includes("--check");
if (!CHECK_ONLY) await prepareCheckpointBranch();

const { audit, catalog, targets, skippedRecentlyAttempted } = await loadTargets();
const current = summarizeAudit(audit);
console.log(
  "Official story-only refresh · current coverage " + current.verified + "/" +
  current.total + " (" + current.percent + "%) · " +
  targets.length + " eligible targets · " + skippedRecentlyAttempted +
  " recently attempted records held for cooldown · batch size " + BATCH_SIZE +
  (FORCE_REFRESH ? " · forced retry enabled." : ".")
);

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
