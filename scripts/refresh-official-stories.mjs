import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const AUDIT_PATH = path.join(ROOT, "assets/data/official-source-audit.json");
const BUILDER_PATH = path.join(ROOT, "scripts/build-synopsis-catalog.mjs");

async function loadTargets() {
  const audit = JSON.parse(await readFile(AUDIT_PATH, "utf8"));
  const records = audit?.recordsNeedingOriginalSource;
  const total = Number(audit?.total);

  if (!Number.isSafeInteger(total) || total < 1 ||
      !Array.isArray(records) || records.length > total) {
    throw new Error("Official-source audit is missing a valid total or recordsNeedingOriginalSource list.");
  }

  const seen = new Set();
  const targets = [];
  for (const row of records) {
    const uid = String(row?.uid || "").trim();
    const sourceRank = Number(row?.sourceRank);
    if (!uid || uid.length > 180 || /[^a-zA-Z0-9-]/.test(uid)) {
      throw new Error("Invalid target UID in official-source audit: " + uid);
    }
    if (!Number.isFinite(sourceRank) || sourceRank >= 5) {
      throw new Error("A source-verified record was unexpectedly included in the refresh queue: " + uid);
    }
    if (seen.has(uid)) throw new Error("Duplicate UID in official-source refresh queue: " + uid);
    seen.add(uid);
    targets.push(uid);
  }

  const argument = targets.length ? "--only-uids=" + targets.join(",") : "";
  if (argument.length > 180_000) {
    throw new Error("The targeted UID argument exceeds the safe process-argument size.");
  }
  return { audit, targets, argument };
}

const { audit, targets, argument } = await loadTargets();
const byKind = targets.reduce((counts, uid) => {
  const row = audit.recordsNeedingOriginalSource.find(item => String(item?.uid || "").trim() === uid);
  const kind = String(row?.kind || "unknown");
  counts[kind] = (counts[kind] || 0) + 1;
  const rank = String(Number(row?.sourceRank));
  counts["rank" + rank] = (counts["rank" + rank] || 0) + 1;
  return counts;
}, {});
console.log(
  "Official story-only refresh: " + targets.length + " of " + Number(audit.total) +
  " works are queued; source-verified stories will be left untouched. " +
  "Target distribution: " + JSON.stringify(byKind)
);

if (process.argv.includes("--check")) {
  console.log("Refresh target manifest is valid; no data was changed.");
  process.exit(0);
}

if (!targets.length) {
  console.log("No records currently need an original or source-verified synopsis.");
  process.exit(0);
}

const args = [
  BUILDER_PATH,
  "--story-only",
  "--refresh-official-stories",
  "--discover-official-sources",
  argument
];

const child = spawn(process.execPath, args, {
  cwd: ROOT,
  env: process.env,
  stdio: "inherit"
});

child.once("error", error => {
  console.error("Could not start the story-only catalog builder:", error);
  process.exitCode = 1;
});

child.once("close", (code, signal) => {
  if (code === 0) {
    console.log("Official story-only refresh completed successfully.");
    process.exitCode = 0;
    return;
  }
  console.error(
    "Official story-only refresh failed" +
    (signal ? " after signal " + signal : " with exit code " + code) + "."
  );
  process.exitCode = Number.isInteger(code) ? code : 1;
});
