#!/usr/bin/env bash
# Builds the site from the newest main and publishes it to the Pages branch source.
# If someone else pushes to main meanwhile, rebuilds from their commit and tries again.
set -euo pipefail

publish() {
  local attempts=5
  local commit_subject=""
  local catalog_uid=""
  local catalog_only=false
  local changed_path=""
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

  for attempt in $(seq 1 "$attempts"); do
    git fetch --quiet origin main
    git reset --quiet --hard FETCH_HEAD

    # A one-work data commit changes only catalog inputs. Its production build,
    # Svelte checks and data validators still run, but the full multi-minute
    # browser regression suite is reserved for actual application/code changes.
    commit_subject=$(git log -1 --format=%s)
    catalog_uid=""
    catalog_only=false
    # POSIX alnum honors the runner's UTF-8 locale so Arabic/non-Latin slugs
    # remain eligible for the fast data-only path as well.
    if [[ "$commit_subject" =~ \[catalog-only:([[:alnum:]-]+)\] ]]; then
      catalog_uid="${BASH_REMATCH[1]}"
      catalog_only=true
      while IFS= read -r changed_path; do
        case "$changed_path" in
          assets/js/data.js|assets/data/posters.json|assets/data/ratings.json|assets/data/synopsis-catalog.json|assets/data/synopsis-audit.json|public/data/year-search-index.json) ;;
          *) catalog_only=false; break ;;
        esac
      done < <(git diff-tree --no-commit-id --name-only -r HEAD)
    fi
    if [[ "$catalog_only" == true ]]; then
      echo "::notice title=Fast catalog deployment::Verified data-only update for $catalog_uid; retaining production build and data checks, skipping the full Chromium UI regression suite."
    fi

    # Drop files left by a previous attempt; node_modules is untouched.
    git clean --quiet -fd -- index.html favicon.svg sw.js data assets public

    # Generate the lockfile once on the first rollout; subsequent builds are pinned.
    if [[ ! -f package-lock.json ]]; then
      npm install --package-lock-only --no-audit --no-fund
    fi
    # Add-work invokes this publisher on the same runner after installing pinned
    # dependencies and validating the selected record. Reuse that installation.
    if [[ "${SKIP_NPM_INSTALL:-false}" != "true" ]]; then
      npm ci --no-audit --no-fund
    fi

    if [[ "$catalog_only" == true ]]; then
      # The add-work workflow already ran the focused source/data checks. For this
      # data-only commit, regenerate the catalog, compile the existing Svelte app,
      # and finalize its HTML without repeating archive-wide lint/worker checks or
      # a browser suite that cannot be affected by catalog-only input changes.
      node scripts/build-catalog.mjs
      npx vite build
      node scripts/finalize-build.mjs
      if [[ "$catalog_uid" == "year-index" ]]; then
        node - <<'NODE'
const fs = require('node:fs');
const index = JSON.parse(fs.readFileSync('dist/data/year-search-index.json', 'utf8'));
const years = Object.keys(index.byYear || {});
const records = Object.values(index.byYear || {});
const count = records.reduce((sum, rows) => sum + (Array.isArray(rows) ? rows.length : 0), 0);
if (index.version !== 1 || years.length < 1 || count < 50) {
  throw new Error('The production year-search index is missing or too small: ' +
    JSON.stringify({ version: index.version, years: years.length, count }));
}
for (const [year, rows] of Object.entries(index.byYear)) {
  if (!/^\\d{4}$/.test(year) || !Array.isArray(rows) || rows.length > 100) {
    throw new Error('Invalid year-search bucket: ' + year);
  }
  for (let i = 0; i < rows.length; i++) {
    const item = rows[i];
    if (!/^tt\\d{5,12}$/.test(item.id) ||
        !['movie', 'series'].includes(item.kind) ||
        Number(item.year) !== Number(year) ||
        !Number.isFinite(item.rating) || item.rating <= 0 || item.rating > 10 ||
        !Number.isSafeInteger(item.votes) || item.votes < 1) {
      throw new Error('Invalid year-search record in ' + year + ': ' + JSON.stringify(item));
    }
    if (i > 0) {
      const previous = rows[i - 1];
      if (previous.rating < item.rating ||
          (previous.rating === item.rating && previous.votes < item.votes)) {
        throw new Error('Year-search records are not ranked by rating then votes: ' + year);
      }
    }
  }
}
console.log(JSON.stringify({
  yearSearchIndexSmoke: true,
  generatedAt: index.generatedAt,
  years: years.length,
  records: count,
  resultsPerYear: index.resultsPerYear
}));
NODE
      else
        node - "$catalog_uid" <<'NODE'
  const fs = require('node:fs');
  const uid = process.argv[2];
  const catalog = JSON.parse(fs.readFileSync('dist/data/catalog.json', 'utf8'));
  const synopsis = JSON.parse(fs.readFileSync('assets/data/synopsis-catalog.json', 'utf8'));
  const posters = JSON.parse(fs.readFileSync('assets/data/posters.json', 'utf8'));
  const record = catalog.records.find(item => item.uid === uid);
  const entry = synopsis.records?.[uid];
  if (!record) throw new Error('New work is missing from the production catalog: ' + uid);
  if (!entry) throw new Error('New work is missing from the synopsis catalog: ' + uid);
  const detailFields = Array.isArray(entry.details?.fields) ? entry.details.fields.length : 0;
  console.log(JSON.stringify({
    catalogOnlySmoke: true,
    uid,
    title: record.title,
    posterPresent: !!posters.posters?.[uid]?.u,
    detailFields,
    verifiedStory: entry.plot?.verified === true
  }));
  NODE
      fi
    else
      # Full code/config changes retain the complete security, type, build and
      # browser regression gates before anything is published.
      npm audit --audit-level=high
      npm test
      npx playwright install --with-deps chromium
      npm run test:browser
    fi
    git diff --check

    test -s dist/index.html
    test -s dist/sw.js
    test -s dist/data/catalog.json
    test -s dist/data/synopsis-index.json
    if [[ "$catalog_uid" == "year-index" ]]; then test -s dist/data/year-search-index.json; fi
    test -d dist/assets
    node -e "const fs=require('node:fs'); const p=JSON.parse(fs.readFileSync('dist/data/build-info.json','utf8')); if(p.catalogRecords < 1200 || p.synopsisRecords < 1) process.exit(1); console.log(p)"

    # GitHub Pages is configured to publish main:/.
    # Keep that setting and atomically replace only the public build files.
    # Remove obsolete hashed Vite outputs from previous deployments.
    # Compare against the fresh build so every current chunk remains, including
    # dynamically imported chunks whose names may change between builds.
    # Hand-maintained assets/data and assets/js directories are never touched.
    while IFS= read -r -d '' asset; do
      name=${asset##*/}
      if [[ "$name" =~ -[A-Za-z0-9_-]{8}\.(js|css|svg|woff2?|png|jpe?g|webp|avif)$ ]] &&
         [[ ! -f "dist/assets/$name" ]]; then
        rm -f -- "$asset"
      fi
    done < <(find assets -maxdepth 1 -type f -print0)
    cp -a dist/. .
    git add -A -- .nojekyll index.html favicon.svg sw.js data assets package-lock.json
    if git diff --cached --quiet; then
      echo "The built GitHub Pages site is already current."
      return 0
    fi
    git commit --quiet -m "chore: publish built CINÉMA ARCHIVE site"
    if git push origin HEAD:main; then
      # Pushing the generated root files to the configured Pages branch source
      # already starts the GitHub Pages deployment. Do not enqueue a duplicate build.
      return 0
    fi
    echo "::warning::Publishing attempt ${attempt} was rejected; rebuilding from the newest main."
    sleep $((attempt * ${PUBLISH_RETRY_SECONDS:-5}))
  done

  echo "::error::Could not publish after ${attempts} attempts."
  return 1
}

# The whole function is parsed before it runs, so resetting the checkout cannot change it midway.
publish
exit $?
