import { spawn, execFileSync } from "node:child_process";
import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  buildSynopsisReviewUidSet,
  isQualityRejectedForSourceRankRegression
} from "./source-pipeline-integrity.mjs";

const ROOT = process.cwd();
const BRANCH = "story-refresh-checkpoints";
const AUDIT = path.join(ROOT, "assets/data/official-source-audit.json");
const CATALOG = path.join(ROOT, "assets/data/synopsis-catalog.json");
const SUMMARY = process.env.GITHUB_STEP_SUMMARY || "";
const REPORT = path.join(ROOT, "source-pipeline-report.json");
const VERSION = "2026-12-05-v34-source-stage-cooldown-isolation";
const MIN_PRIMARY_SOURCE_COVERAGE_PERCENT = 90;

const git = args => execFileSync("git", args, {
  cwd: ROOT, encoding: "utf8", maxBuffer: 128 * 1024 * 1024,
  stdio: ["ignore", "pipe", "inherit"]
}).trim();

function run(program, args, env, label) {
  return new Promise((resolve, reject) => {
    process.stdout.write("\n========== " + label + " ==========\n");
    const child = spawn(program, args, { cwd: ROOT, env, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", code => code === 0
      ? resolve()
      : reject(new Error(label + " failed with exit code " + code)));
  });
}

async function snapshot() {
  const audit = JSON.parse(await readFile(AUDIT, "utf8"));
  const rows = Array.isArray(audit.records) ? audit.records : [];
  const ranks = {};
  for (const row of rows) {
    const rank = Number(row.sourceRank) || 0;
    ranks[rank] = (ranks[rank] || 0) + 1;
  }
  const total = Number(audit.total) || rows.length;
  const direct = Number(audit.originalOfficial) || 0;
  const editorial = Number(audit.sourceVerifiedEditorial) || 0;
  return {
    total,
    directOriginal: direct,
    institutionalEditorial: editorial,
    directCoverage: Number.isFinite(Number(audit.primaryOriginalSourceCoveragePercent))
      ? Number(audit.primaryOriginalSourceCoveragePercent)
      : Number((direct / Math.max(1, total) * 100).toFixed(2)),
    trustedCoverage: Number(audit.originalSourceCoveragePercent) || 0,
    unresolvedPrimary: Array.isArray(audit.recordsNeedingPrimaryOriginalSource)
      ? audit.recordsNeedingPrimaryOriginalSource.length : null,
    ranks,
    records: rows
  };
}

function gains(before, after) {
  const old = new Map((before.records || []).map(r => [r.uid, Number(r.sourceRank) || 0]));
  let direct = 0, institutional = 0, all = 0;
  for (const row of after.records || []) {
    const a = old.get(row.uid) ?? 0;
    const b = Number(row.sourceRank) || 0;
    if (b > a) all++;
    if (a < 7 && b === 7) direct++;
    if (a < 6 && b === 6) institutional++;
  }
  return { direct, institutional, all };
}

function parseOutput(content) {
  const out = {};
  for (const line of content.split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i)] = line.slice(i + 1);
  }
  return out;
}

async function summary(value) {
  if (SUMMARY) await appendFile(SUMMARY, value + "\n");
}

async function main() {
  const baselineSha = String(process.env.BASE_SHA || git(["rev-parse", "HEAD"]));
  const initialCatalog = JSON.parse(git(["show", baselineSha + ":assets/data/synopsis-catalog.json"]));
  const initialAuditRaw = JSON.parse(git(["show", baselineSha + ":assets/data/official-source-audit.json"]));
  const initial = await snapshot();
  const report = {
    startedAt: new Date().toISOString(),
    baselineSha,
    refreshVersion: VERSION,
    stages: [],
    published: false
  };
  const totalWorks = Object.keys(initialCatalog.records || {}).length;
  const temp = await mkdtemp(path.join(tmpdir(), "cinema-source-pipeline-"));
  const stages = [
    // Quarantine previously saved but invalid rank-7 stories first. Their new
    // audit rank then makes them eligible for a fresh rights-holder search.
    { id: "saved-source-repair", mode: "saved-only", readers: "1" },
    { id: "rightsholder-discovery", mode: "discover-new-tmdb-rightsholder-sources", readers: "1" },
    { id: "untouched-work-discovery", mode: "discover-never-searched-rightsholders", readers: "1" },
    { id: "skipped-reader-recovery", mode: "retry-skipped-official-readers-only", readers: "3" }
  ];

  await summary(
    "## خط استعادة مصادر CINÉMA ARCHIVE\n" +
    "- الأعمال عند البداية: **" + totalWorks + "**\n" +
    "- التغطية الأصلية المباشرة عند البداية: **" + initial.directCoverage + "%**\n" +
    "- كل مرحلة تعالج كامل قائمة الاستحقاق بدفعات 100 مع حفظ كل دفعة على فرع checkpoint."
  );

  let previous = initial;
  try {
    for (const stage of stages) {
      const outputFile = path.join(temp, stage.id + ".txt");
      await writeFile(outputFile, "");
      const env = {
        ...process.env,
        BASE_SHA: baselineSha,
        STORY_REFRESH_SOURCE_MODE: stage.mode,
        STORY_REFRESH_BATCH_SIZE: "100",
        STORY_REFRESH_MAX_WORKS: "0",
        FORCE_STORY_REFRESH: "false",
        OFFICIAL_READER_MAX_PER_WORK: stage.readers,
        GITHUB_OUTPUT: outputFile
      };
      await run(process.execPath, [path.join(ROOT, "scripts/refresh-official-stories.mjs")],
        env, stage.id);
      const out = parseOutput(await readFile(outputFile, "utf8"));
      const after = await snapshot();
      const delta = gains(previous, after);
      const item = {
        id: stage.id,
        mode: stage.mode,
        selectedWorks: Number(out.selected_works || 0),
        deferred: Number(out.deferred_by_run_limit || 0),
        directOriginal: after.directOriginal,
        directCoverage: after.directCoverage,
        trustedCoverage: after.trustedCoverage,
        unresolvedPrimary: after.unresolvedPrimary,
        gains: delta
      };
      report.stages.push(item);
      process.stdout.write("STAGE RESULT " + JSON.stringify(item) + "\n");
      await summary(
        "### " + stage.id + "\n" +
        "- الأعمال المعالجة: **" + item.selectedWorks + "**\n" +
        "- مصادر أصلية مباشرة مكتسبة في المرحلة: **" + delta.direct + "**\n" +
        "- مصادر مؤسسية تحريرية جديدة: **" + delta.institutional + "**\n" +
        "- التغطية الأصلية المباشرة: **" + after.directOriginal + "/" + after.total +
        " (" + after.directCoverage + "%)**\n" +
        "- لا تزال تحتاج مصدرًا أصليًا: **" + after.unresolvedPrimary + "**"
      );
      previous = after;
    }

    await run(process.execPath, [path.join(ROOT, "scripts/sync-story-audit.mjs")],
      process.env, "synchronize-final-story-audit");
    if (git(["status", "--porcelain", "--", "data/story-audit.json"])) {
      git(["add", "--", "data/story-audit.json"]);
      git(["diff", "--cached", "--check"]);
      git(["commit", "-m", "chore: sync story audit after complete source recovery [story-refresh]"]);
      git(["push", "origin", "HEAD:refs/heads/" + BRANCH]);
    }

    await run("npm", ["run", "audit:synopsis:strict"], process.env, "strict synopsis quality audit");
    const finalAudit = await snapshot();
    const finalCatalog = JSON.parse(await readFile(CATALOG, "utf8"));
    const finalSynopsisAudit = JSON.parse(await readFile(path.join(ROOT, "assets/data/synopsis-audit.json"), "utf8"));
    const synopsisReviewUids = buildSynopsisReviewUidSet(finalSynopsisAudit);
    const originalIds = Object.keys(initialCatalog.records || {}).sort();
    const finalIds = Object.keys(finalCatalog.records || {}).sort();
    if (JSON.stringify(originalIds) !== JSON.stringify(finalIds))
      throw new Error("The recovery changed the catalog record set.");

    for (const uid of originalIds) {
      const before = initialCatalog.records[uid];
      const after = finalCatalog.records[uid];
      if (!isDeepStrictEqual(before.details ?? null, after.details ?? null))
        throw new Error("Cast or work details changed during story-only recovery: " + uid);
      if (!isDeepStrictEqual(before.awards ?? null, after.awards ?? null))
        throw new Error("Award data changed during story-only recovery: " + uid);
    }

    const beforeRanks = new Map((initialAuditRaw.records || []).map(r => [r.uid, Number(r.sourceRank) || 0]));
    const afterRanks = new Map((finalAudit.records || []).map(r => [r.uid, Number(r.sourceRank) || 0]));
    for (const [uid, oldRank] of beforeRanks) {
      const newRank = afterRanks.get(uid);
      if (!Number.isFinite(newRank)) throw new Error("A source audit row is missing: " + uid);
      const rejected = isQualityRejectedForSourceRankRegression(
        uid,
        finalCatalog.records?.[uid],
        synopsisReviewUids
      );
      if (newRank < oldRank && !rejected)
        throw new Error("Source rank regressed without a quality rejection: " + uid);
    }

    const allowed = new Set([
      "assets/data/synopsis-catalog.json",
      "assets/data/synopsis-audit.json",
      "assets/data/official-source-audit.json",
      "data/story-audit.json"
    ]);
    const changed = git(["diff", "--name-only", baselineSha, "HEAD"]).split(/\r?\n/).filter(Boolean);
    const untracked = git(["ls-files", "--others", "--exclude-standard"]).split(/\r?\n/).filter(Boolean);
    const unexpected = [...new Set([...changed, ...untracked])].filter(file => !allowed.has(file));
    if (unexpected.length) throw new Error("Unexpected files changed: " + unexpected.join(", "));
    if (git(["status", "--porcelain"])) throw new Error("Uncommitted files remain before publishing.");
    if (finalAudit.directCoverage < initial.directCoverage)
      throw new Error("Direct original-source coverage regressed.");

    report.finishedAt = new Date().toISOString();
    report.completedAllRecoveryStages = true;
    report.final = {
      total: finalAudit.total,
      directOriginal: finalAudit.directOriginal,
      directCoverage: finalAudit.directCoverage,
      institutionalEditorial: finalAudit.institutionalEditorial,
      trustedCoverage: finalAudit.trustedCoverage,
      unresolvedPrimary: finalAudit.unresolvedPrimary,
      rankCounts: finalAudit.ranks,
      gains: gains(initial, finalAudit)
    };
    if (finalAudit.directCoverage < MIN_PRIMARY_SOURCE_COVERAGE_PERCENT) {
      report.published = false;
      report.deferredForCoverage = true;
      report.deploymentThresholdPercent = MIN_PRIMARY_SOURCE_COVERAGE_PERCENT;
      process.stdout.write(
        "PRODUCTION DEPLOYMENT HELD · primary original-source coverage " +
        finalAudit.directCoverage + "% is below the required " +
        MIN_PRIMARY_SOURCE_COVERAGE_PERCENT + "%. All durable checkpoints are preserved; no site build or publish was started.\n"
      );
      await summary(
        "## النشر الإنتاجي مؤجل بأمان\n" +
        "- التغطية الأصلية المباشرة: **" + finalAudit.directCoverage + "%**\n" +
        "- الحد المطلوب قبل النشر: **" + MIN_PRIMARY_SOURCE_COVERAGE_PERCENT + "%**\n" +
        "- تم حفظ دفعات الاستعادة والتقرير؛ لم يبدأ بناء الموقع أو نشر نسخة ناقصة."
      );
      return;
    }

    await summary(
      "## النتيجة النهائية قبل النشر\n" +
      "- مصادر أصلية مباشرة: **" + finalAudit.directOriginal + "/" + finalAudit.total +
      " (" + finalAudit.directCoverage + "%)**\n" +
      "- مصادر مؤسسية تحريرية: **" + finalAudit.institutionalEditorial + "**\n" +
      "- التغطية الموثوقة المجمعة: **" + finalAudit.trustedCoverage + "%**\n" +
      "- أعمال ما زالت تحتاج مصدرًا أصليًا: **" + finalAudit.unresolvedPrimary + "**\n" +
      "- بيانات الممثلين والتفاصيل والجوائز محفوظة دون تغيير."
    );

    await run("bash", [path.join(ROOT, "scripts/publish-pages.sh")], {
      ...process.env,
      GH_TOKEN: process.env.GH_TOKEN || "",
      PUBLISH_FAST_DATA: "true",
      PUBLISH_BASE_REF: BRANCH,
      SKIP_NPM_INSTALL: "true"
    }, "single final production build and GitHub Pages publication");

    report.published = true;
    report.publishedAt = new Date().toISOString();
    try {
      git(["push", "origin", "--delete", BRANCH]);
      report.checkpointBranchDeleted = true;
    } catch {
      report.checkpointBranchDeleted = false;
    }
    await summary(
      "## النشر\n" +
      "- **اكتملت المعالجة والتدقيق ثم بُني الموقع ونُشر مرة واحدة.**\n" +
      "- التغطية الأصلية المباشرة النهائية: **" + finalAudit.directCoverage +
      "%**، دون احتساب المصادر المؤسسية على أنها أصلية."
    );
  } catch (error) {
    report.error = String(error?.stack || error);
    report.finishedAt = new Date().toISOString();
    throw error;
  } finally {
    report.generatedAt = new Date().toISOString();
    await writeFile(REPORT, JSON.stringify(report, null, 2) + "\n");
    await rm(temp, { recursive: true, force: true });
  }
}

main().catch(error => {
  process.stderr.write(String(error?.stack || error) + "\n");
  process.exitCode = 1;
});
