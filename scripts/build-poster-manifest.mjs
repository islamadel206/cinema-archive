import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = path.join(ROOT, "assets/js/data.js");
const OUT_PATH = path.join(ROOT, "assets/data/posters.json");
const IMAGE_HOSTS = new Set([
  "images.metahub.space",
  "m.media-amazon.com",
  "images-na.ssl-images-amazon.com",
  "image.tmdb.org",
  "static.tvmaze.com",
  "upload.wikimedia.org",
  "images.contentstack.io",
  "d32qys9a6wm9no.cloudfront.net"
]);
const CONCURRENCY = 6;
const REQUEST_TIMEOUT = 9000;
let tvmazeNextAt = 0;

function normalize(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function stableSlug(value) {
  return String(value || "").normalize("NFKD").toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "") || "untitled";
}

function recordUid(record) {
  const collection = record.collectionKey || (record.netflix ? "netflix" : "archive");
  const suffix = record.collectionKey === "popularity" ? "-community" : "";
  return "ca-" + collection + "-" + record.kind + "-" + record.year + "-" +
    stableSlug(record.slugTitle || record.title) + suffix;
}

function parseRecords(source) {
  const sandbox = {};
  const capture = source + "\nglobalThis.__cinemaRecords = [...SERIES, ...MOVIES, ...OTHER_MOVIES, ...NETFLIX_SERIES, ...NETFLIX_MOVIES, ...POPULARITY_RECORDS];";
  vm.runInNewContext(capture, sandbox, { timeout: 15000 });
  return sandbox.__cinemaRecords || [];
}

function trustedImage(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.hash &&
      (IMAGE_HOSTS.has(host) || host.endsWith(".mzstatic.com"));
  } catch {
    return false;
  }
}

function imageSizeUrl(value, width) {
  if (!value) return value;
  if (value.includes("image.tmdb.org/t/p/")) {
    return value.replace(/\/t\/p\/(?:w\d+|original)\//, "/t/p/w" + width + "/");
  }
  if (/m\.media-amazon\.com|images-na\.ssl-images-amazon\.com/.test(value)) {
    return value.replace(/\._V1_.*?\.(jpg|jpeg|png|webp)$/i, "._V1_UX" + width + "_.$1");
  }
  if (value.includes(".mzstatic.com/")) {
    return value.replace(/\/\d+x\d+bb/, "/" + width + "x" + Math.round(width * 1.5) + "bb");
  }
  return value;
}

function yearFrom(value) {
  const match = String(value || "").match(/(?:19|20)\d{2}/);
  return match ? Number(match[0]) : null;
}

function exactWork(candidateTitle, candidateYear, record) {
  return normalize(candidateTitle) === normalize(record.title) &&
    Number(candidateYear) === Number(record.year);
}

async function request(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    return await fetch(url, {
      redirect: "follow",
      headers: {
        "User-Agent": "CinemaArchivePosterManifest/1.0 (+https://github.com/islamadel206/cinema-archive)",
        "Accept": "application/json,image/avif,image/webp,image/*,*/*;q=0.8",
        ...(options.headers || {})
      },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function jsonRequest(url) {
  try {
    const response = await request(url);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function verifiedImage(url) {
  if (!trustedImage(url)) return false;
  try {
    const response = await request(url, { headers: { Range: "bytes=0-0" } });
    const finalUrl = response.url || url;
    const type = response.headers.get("content-type") || "";
    const ok = (response.ok || response.status === 206) && /^image\//i.test(type) && trustedImage(finalUrl);
    try { await response.body?.cancel(); } catch {}
    return ok;
  } catch {
    return false;
  }
}

function makeEntry(record, url, fullUrl, source, id = null) {
  if (!trustedImage(url)) return null;
  const full = trustedImage(fullUrl) ? fullUrl : url;
  return { u: url, f: full, src: source, id: /^tt\d{5,12}$/.test(String(id || "")) ? id : null };
}

// This source-specific fallback is attempted last and is accepted only after verifiedImage confirms a real image response.
function curatedPosterLookup(record) {
  const url = String(record.poster_url || "").trim();
  if (!url || !trustedImage(url)) return null;
  return makeEntry(record, url, url, "Curated verified fallback", record.imdb_id || null);
}

async function cinemetaLookup(record) {
  const type = record.kind === "movie" ? "movie" : "series";
  const knownId = /^tt\d{5,12}$/.test(String(record.imdb_id || "")) ? record.imdb_id : null;
  if (knownId) {
    const exact = await jsonRequest("https://v3-cinemeta.strem.io/meta/" + type + "/" + knownId + ".json");
    const meta = exact?.meta;
    if (meta && exactWork(meta.name || meta.title, yearFrom(meta.releaseInfo || meta.released || meta.year), record) &&
        (!meta.type || meta.type === type || (type === "series" && ["tvseries", "tvminiseries"].includes(meta.type)))) {
      const entry = makeEntry(record, meta.poster, meta.poster, "Cinemeta", knownId);
      if (entry) return entry;
    }
  }

  const query = record.title + " " + record.year;
  const url = "https://v3-cinemeta.strem.io/catalog/" + type + "/top/search=" + encodeURIComponent(query) + ".json";
  const data = await jsonRequest(url);
  const metas = Array.isArray(data?.metas) ? data.metas : [];
  const match = metas.find(meta =>
    exactWork(meta.name || meta.title, yearFrom(meta.releaseInfo || meta.released || meta.year), record) &&
    (!meta.type || meta.type === type || (type === "series" && ["tvseries", "tvminiseries"].includes(meta.type)))
  );
  if (!match) return null;
  return makeEntry(record, match.poster, match.poster, "Cinemeta", match.id);
}

async function imdbLookup(record) {
  const query = record.title + " " + record.year;
  const url = "https://v3.sg.media-imdb.com/suggestion/x/" + encodeURIComponent(query) + ".json";
  const data = await jsonRequest(url);
  const items = Array.isArray(data?.d) ? data.d : [];
  const match = items.find(item => {
    if (!/^tt\d{5,12}$/.test(String(item.id || ""))) return false;
    if (!exactWork(item.l, item.y, record)) return false;
    const type = String(item.qid || "").toLowerCase().replace(/[^a-z]/g, "");
    if (!type) return true;
    return record.kind === "movie"
      ? ["movie", "feature"].includes(type)
      : ["tvseries", "tvminiseries"].includes(type);
  });
  const image = typeof match?.i === "string" ? match.i : match?.i?.imageUrl;
  if (!match || !trustedImage(image)) return null;
  return makeEntry(record, imageSizeUrl(image, 342), imageSizeUrl(image, 780), "IMDb", match.id);
}

async function tvmazeJson(url) {
  const now = Date.now();
  const wait = Math.max(0, tvmazeNextAt - now);
  tvmazeNextAt = now + wait + 480;
  if (wait) await new Promise(resolve => setTimeout(resolve, wait));
  return jsonRequest(url);
}

async function tvmazeLookup(record) {
  if (record.kind !== "series") return null;
  const data = await tvmazeJson("https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(record.title));
  if (!Array.isArray(data)) return null;
  const matches = data.map(item => item?.show).filter(show =>
    show && exactWork(show.name, yearFrom(show.premiered), record)
  );
  if (matches.length !== 1) return null;
  const show = matches[0];
  const seasons = await tvmazeJson("https://api.tvmaze.com/shows/" + show.id + "/seasons");
  const seasonOne = Array.isArray(seasons) ? seasons.find(season => Number(season?.number) === 1) : null;
  const seasonImage = seasonOne?.image?.medium || seasonOne?.image?.original;
  const showImage = show.image?.medium || show.image?.original;
  const image = seasonImage || showImage;
  if (!trustedImage(image)) return null;
  return makeEntry(record, image, seasonOne?.image?.original || show.image?.original || image,
    seasonImage ? "TVmaze · Season 1" : "TVmaze · series", null);
}

async function tmdbLookup(record) {
  if (record.kind !== "movie") return null;
  const apiKey = String(process.env.TMDB_API_KEY || "").trim();
  if (!apiKey) return null;
  const url = new URL("https://api.themoviedb.org/3/search/movie");
  url.searchParams.set("api_key", apiKey);
  url.searchParams.set("query", record.title);
  url.searchParams.set("year", String(record.year));
  const data = await jsonRequest(url.toString());
  const results = Array.isArray(data?.results) ? data.results : [];
  const match = results.find(item =>
    yearFrom(item.release_date) === Number(record.year) &&
    [item.title, item.original_title].some(title =>
      normalize(title) === normalize(record.title)
    ) &&
    typeof item.poster_path === "string" &&
    /^\/[^?#]{1,240}$/.test(item.poster_path)
  );
  if (!match) return null;
  const medium = "https://image.tmdb.org/t/p/w342" + match.poster_path;
  const large = "https://image.tmdb.org/t/p/original" + match.poster_path;
  return makeEntry(record, medium, large, "TMDB · exact title/year", record.imdb_id || null);
}

async function itunesLookup(record) {
  if (record.kind !== "movie") return null;
  const url = "https://itunes.apple.com/search?media=movie&entity=movie&limit=50&term=" +
    encodeURIComponent(record.title + " " + record.year);
  const data = await jsonRequest(url);
  const results = Array.isArray(data?.results) ? data.results : [];
  const match = results.find(item =>
    normalize(item.trackName) === normalize(record.title) &&
    yearFrom(item.releaseDate) === Number(record.year)
  );
  const artwork = match?.artworkUrl100;
  if (!artwork || !String(artwork).includes(".mzstatic.com/")) return null;
  const medium = String(artwork).replace("100x100bb", "400x600bb");
  const large = String(artwork).replace("100x100bb", "800x1200bb");
  return makeEntry(record, medium, large, "iTunes", null);
}

async function resolveRecord(record) {
  const candidates = [
    () => cinemetaLookup(record),
    () => imdbLookup(record),
    () => tmdbLookup(record),
    () => tvmazeLookup(record),
    () => itunesLookup(record),
    () => curatedPosterLookup(record)
  ];
  for (const resolve of candidates) {
    let entry = null;
    try { entry = await resolve(); } catch {}
    if (!entry || !await verifiedImage(entry.u)) continue;
    if (entry.f !== entry.u && !await verifiedImage(entry.f)) entry.f = entry.u;
    return entry;
  }
  return null;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

const source = await readFile(DATA_PATH, "utf8");
const records = parseRecords(source);
if (process.argv.includes("--check")) {
  const unique = new Set(records.map(record => recordUid(record)));
  if (!records.length || unique.size < 500) {
    throw new Error("Poster manifest parser returned an incomplete record set: " + records.length);
  }
  console.log("Manifest parser OK: " + records.length + " records, " + unique.size + " stable IDs.");
  process.exit(0);
}
const uniqueWorks = new Map();
for (const record of records) {
  if (!record?.title || !record?.year || !["movie", "series"].includes(record.kind)) continue;
  const key = [record.kind, normalize(record.title), Number(record.year)].join("|");
  if (!uniqueWorks.has(key)) uniqueWorks.set(key, record);
}
const allWorks = [...uniqueWorks.values()];
const onlyUids = new Set([
  String(process.env.POSTER_ONLY_UID || "").trim(),
  ...String(process.env.POSTER_ONLY_UIDS || "").split(",").map(value => value.trim())
].filter(Boolean));
const works = onlyUids.size
  ? allWorks.filter(record => onlyUids.has(recordUid(record)))
  : allWorks;
if (onlyUids.size && works.length !== onlyUids.size) {
  const found = new Set(works.map(record => recordUid(record)));
  const missing = [...onlyUids].filter(uid => !found.has(uid));
  throw new Error("Requested poster UIDs do not resolve to current catalog works: " + missing.join(", "));
}
let previousManifest = {};
if (onlyUids.size) {
  try {
    const previous = JSON.parse(await readFile(OUT_PATH, "utf8"));
    if (previous?.version !== 1 || !previous?.posters || typeof previous.posters !== "object") {
      throw new Error("Existing poster manifest is invalid; refusing incremental overwrite.");
    }
    previousManifest = previous.posters;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const entries = onlyUids.size ? { ...previousManifest } : {};
let resolved = 0;
let missing = 0;
console.log("Resolving poster URLs for " + works.length + " unique works (" + records.length + " catalog records).");

await mapLimit(works, CONCURRENCY, async record => {
  const entry = await resolveRecord(record);
  if (entry) {
    entries[recordUid(record)] = entry;
    for (const duplicate of records) {
      if (duplicate.kind === record.kind && Number(duplicate.year) === Number(record.year) &&
          normalize(duplicate.title) === normalize(record.title)) {
        entries[recordUid(duplicate)] = entry;
      }
    }
    resolved++;
  } else {
    missing++;
  }
  if ((resolved + missing) % 25 === 0) {
    console.log("Progress: " + (resolved + missing) + "/" + works.length +
      " · resolved " + resolved + " · fallback required " + missing);
  }
});

const output = {
  version: 1,
  generatedAt: new Date().toISOString(),
  catalogRecords: records.length,
  uniqueWorks: allWorks.length,
  resolvedWorks: allWorks.filter(record => !!entries[recordUid(record)]).length,
  unresolvedWorks: allWorks.filter(record => !entries[recordUid(record)]).length,
  posters: entries
};
await mkdir(path.dirname(OUT_PATH), { recursive: true });
await writeFile(OUT_PATH, JSON.stringify(output), "utf8");
console.log("Wrote " + Object.keys(entries).length + " manifest entries to " + OUT_PATH);
