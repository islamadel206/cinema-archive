import { readFile } from "node:fs/promises";

const reportPath = process.argv[2] || "lighthouse-report.json";
const report = JSON.parse(await readFile(reportPath, "utf8"));
const audits = report.audits || {};
const performanceScore = report.categories?.performance?.score;
const metrics = [
  ["First Contentful Paint", "first-contentful-paint", "ms"],
  ["Largest Contentful Paint", "largest-contentful-paint", "ms"],
  ["Total Blocking Time", "total-blocking-time", "ms"],
  ["Cumulative Layout Shift", "cumulative-layout-shift", ""],
  ["Speed Index", "speed-index", "ms"],
  ["Interaction to Next Paint", "interaction-to-next-paint", "ms"]
];

console.log(`Live Lighthouse performance audit — ${reportPath}`);
console.log(`URL: ${report.finalDisplayedUrl || report.finalUrl || "unknown"}`);
for (const category of ["performance", "accessibility", "best-practices", "seo"]) {
  const score = report.categories?.[category]?.score;
  const label = category.replaceAll("-", " ");
  console.log(`${label[0].toUpperCase() + label.slice(1)} score: ${Number.isFinite(score) ? Math.round(score * 100) + "/100" : "unavailable"}`);
}
for (const [label, id, unit] of metrics) {
  const audit = audits[id];
  if (!audit || !Number.isFinite(audit.numericValue)) continue;
  const value = id === "cumulative-layout-shift"
    ? audit.numericValue.toFixed(3)
    : Math.round(audit.numericValue).toLocaleString("en-US");
  console.log(`- ${label}: ${value}${unit ? " " + unit : ""}`);
}
