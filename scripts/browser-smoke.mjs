import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg"
};

const server = createServer(async (request, response) => {
  try {
    const pathname = decodeURIComponent(new URL(request.url || "/", "http://127.0.0.1").pathname);
    const relative = pathname === "/" ? "index.html" : pathname.replace(/^\\/+/, "");
    const file = resolve(root, relative);
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end("Forbidden");
      return;
    }
    let body = await readFile(file);
    if (relative === "index.html") {
      // GitHub Pages is HTTPS. The local smoke server adds self to connect-src
      // so same-origin JSON/cache requests can be exercised over localhost.
      body = Buffer.from(body.toString("utf8").replace(
        "connect-src https:",
        "connect-src 'self' https:"
      ));
    }
    response.writeHead(200, {
      "Content-Type": mime[extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
});

let browser;
try {
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block"
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    window.__cinemaSmoke = { firstResultsPaint: null, synopsisStart: null };
    const markResultsPaint = () => {
      if (window.__cinemaSmoke.firstResultsPaint !== null ||
          !document.querySelector("#view .yhead")) return;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (window.__cinemaSmoke.firstResultsPaint === null) {
          window.__cinemaSmoke.firstResultsPaint = performance.now();
        }
      }));
    };
    const observer = new MutationObserver(markResultsPaint);
    observer.observe(document, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", markResultsPaint, { once: true });

    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input?.url || "";
      if (url.includes("/assets/data/synopsis-catalog.json") &&
          window.__cinemaSmoke.synopsisStart === null) {
        window.__cinemaSmoke.synopsisStart = performance.now();
      }
      return nativeFetch(input, init);
    };
  });

  // Keep the smoke test deterministic and independent from third-party uptime.
  await page.route(/^https?:\\/\\/(?!127\\.0\\.0\\.1(?::|\\/))/, route => route.abort());
  await page.goto(origin, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.locator("#view .yhead").waitFor({ state: "visible", timeout: 15000 });
  await page.locator("#view .card").first().waitFor({ state: "attached", timeout: 15000 });

  const initialCards = await page.locator("#view .card").count();
  assert.ok(initialCards > 0, "Initial archive results should render before background hydration.");

  // The story catalog is deliberately deferred until after the results have had
  // two animation frames to paint; it must still eventually warm in the background.
  await page.waitForFunction(
    () => window.__cinemaSmoke?.firstResultsPaint !== null &&
          window.__cinemaSmoke?.synopsisStart !== null,
    null,
    { timeout: 15000 }
  );
  const timing = await page.evaluate(() => ({ ...window.__cinemaSmoke }));
  assert.ok(
    timing.synopsisStart > timing.firstResultsPaint,
    `Synopsis catalog started before the first results paint: ${JSON.stringify(timing)}`
  );

  const yearButtons = page.locator("#rail .yr:not(.yr-all)");
  assert.ok(await yearButtons.count() >= 2, "Year rail should expose multiple years.");
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await yearButtons.first().click();
  const waitForYearHeading = async expected => page.waitForFunction(value => {
    const heading = document.querySelector("#view .yhead");
    const selected = document.querySelector("#rail .yr.on");
    const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")) || 0;
    return !!heading && !!selected && selected.innerText.trim() === value &&
      Math.abs(heading.getBoundingClientRect().top - offset - 12) < 34;
  }, expected, { timeout: 7000 });
  let selectedYear = (await page.locator("#rail .yr.on").innerText()).trim();
  await waitForYearHeading(selectedYear);

  // Change years again from a mid-page position, then rapidly change twice.
  await page.evaluate(() => window.scrollTo({
    top: Math.max(0, (document.documentElement.scrollHeight - innerHeight) / 2),
    behavior: "instant"
  }));
  const firstText = (await yearButtons.first().innerText()).trim();
  const secondText = (await yearButtons.nth(1).innerText()).trim();
  const targetIndex = firstText !== selectedYear ? 0 : 1;
  await yearButtons.nth(targetIndex).click();
  selectedYear = (await page.locator("#rail .yr.on").innerText()).trim();
  await waitForYearHeading(selectedYear);

  await yearButtons.nth(1 - targetIndex).click();
  await yearButtons.nth(targetIndex).click();
  selectedYear = (await page.locator("#rail .yr.on").innerText()).trim();
  await waitForYearHeading(selectedYear);

  // Core collection navigation should remain usable.
  await page.locator("#mM").click();
  assert.equal(await page.locator("#mM").getAttribute("aria-pressed"), "true");
  await page.locator("#mN").click();
  assert.equal(await page.locator("#mN").getAttribute("aria-pressed"), "true");
  await page.locator("#mP").click();
  assert.equal(await page.locator("#mP").getAttribute("aria-pressed"), "true");
  await page.locator("#mS").click();

  // Search is global and can find an item independently of the selected year.
  await page.locator("#q").fill("Peaky Blinders");
  await page.waitForFunction(() =>
    [...document.querySelectorAll("#view .card h4")].some(node =>
      node.textContent.toLowerCase().includes("peaky blinders")
    ),
    null,
    { timeout: 10000 }
  );
  await page.locator("#q").fill("");
  await page.locator("#rail .yr-all").click();
  await page.locator("#view .card").first().waitFor({ state: "attached" });

  // Favorites and watched marks retain their existing localStorage formats across reloads.
  const firstCard = page.locator("#view .card").first();
  const key = await firstCard.getAttribute("data-k");
  assert.ok(key, "Rendered card should carry a stable record key.");
  await firstCard.locator("[data-fav]").click();
  await firstCard.locator("[data-watch]").click();
  const savedBeforeReload = await page.evaluate(() => ({
    favorites: JSON.parse(localStorage.getItem("cinema-archive-favorites-v1") || "[]"),
    watched: JSON.parse(localStorage.getItem("cinema-archive-watched-v1") || "[]")
  }));
  assert.ok(savedBeforeReload.favorites.includes(key), "Favorite key should be persisted.");
  assert.ok(savedBeforeReload.watched.includes(key), "Watched key should be persisted.");

  await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
  const restoredCard = page.locator(`.card[data-k="${key}"]`).first();
  await restoredCard.waitFor({ state: "attached", timeout: 15000 });
  assert.match(await restoredCard.getAttribute("class"), /is-watched/, "Watched state should restore.");
  assert.match(await restoredCard.locator("[data-fav]").getAttribute("class"), /saved/, "Favorite state should restore.");

  assert.deepEqual(pageErrors, [], `Browser runtime errors: ${pageErrors.join(" | ")}`);
  console.log("Browser smoke tests passed:");
  console.log(`- Initial render: ${initialCards} cards mounted`);
  console.log(`- Results paint precedes synopsis catalog fetch (${Math.round(timing.synopsisStart - timing.firstResultsPaint)} ms)`);
  console.log("- Year navigation from bottom/mid-page and rapid repeated changes");
  console.log("- Series, Movies, Netflix and Popularity tab navigation");
  console.log("- Global search");
  console.log("- Favorites and watched marks survive a page reload");
} finally {
  if (browser) await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
