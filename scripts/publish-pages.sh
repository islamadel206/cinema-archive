#!/usr/bin/env bash
# Builds the site from the newest main and publishes it to the Pages branch source.
# If someone else pushes to main meanwhile, rebuilds from their commit and tries again.
set -euo pipefail

publish() {
  local attempts=5
  local commit_subject=""
  local catalog_uid=""
  local catalog_only=false
  local fast_ui=false
  local fast_sw=false
  local fast_add=false
  local fast_data=false
  local fast_data_synopsis=false
  local fast_data_ratings=false
  local fast_data_changed=0
  local source_fast_data="${PUBLISH_FAST_DATA:-false}"
  local source_catalog_update="${PUBLISH_SOURCE_CHANGES:-false}"
  local source_catalog_uid="${PUBLISH_CATALOG_UID:-}"
  local source_catalog_operation="${PUBLISH_CATALOG_OPERATION:-add}"
  local source_catalog_removed_uids="${PUBLISH_REMOVED_UIDS:-}"
  local changed_path=""
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

  # Atomic add-work publishing uses one commit for both source catalog data and
  # its compiled Pages output. The workflow has already installed dependencies.
  if [[ "$source_catalog_update" == "true" ]]; then
    attempts=1
  fi

  for attempt in $(seq 1 "$attempts"); do
    if [[ "$source_catalog_update" == "true" ]]; then
      # Checkout is intentionally shallow; fetch enough main history to rebase
      # safely when a different deployment or maintenance commit lands meanwhile.
      git fetch --quiet --no-tags --depth=50 origin +refs/heads/main:refs/remotes/origin/main
    elif [[ "$source_fast_data" == "true" ]]; then
      # The fast-data publisher normally builds main. At the 90% story gate it
      # instead builds the durable checkpoint branch, then publishes that exact
      # data plus compiled output to main in one push.
      local fast_data_base_ref="${PUBLISH_BASE_REF:-main}"
      if ! git check-ref-format --branch "$fast_data_base_ref" >/dev/null 2>&1; then
        echo "::error::Invalid fast-data source branch: $fast_data_base_ref"
        return 1
      fi
      if [[ "$fast_data_base_ref" == "main" ]]; then
        git fetch --quiet --no-tags --deepen=2 origin +refs/heads/main:refs/remotes/origin/main
      else
        # A checkpoint can contain many durable commits since the main baseline.
        # Fetch the commit graph (without unrelated blobs) so merge-base and the
        # final fast-forward push are reliable even from a depth-one checkout.
        if [[ "$(git rev-parse --is-shallow-repository)" == "true" ]]; then
          git fetch --quiet --no-tags --filter=blob:none --unshallow origin +refs/heads/main:refs/remotes/origin/main
        else
          git fetch --quiet --no-tags --filter=blob:none origin +refs/heads/main:refs/remotes/origin/main
        fi
        git fetch --quiet --no-tags --filter=blob:none origin "+refs/heads/$fast_data_base_ref:refs/remotes/origin/$fast_data_base_ref"
      fi
    else
      git fetch --quiet origin main
    fi
    if [[ "$source_catalog_update" == "true" ]]; then
      # Keep the one-work source edits while synchronizing against any newer main.
      # If a conflicting concurrent update exists, fail closed without pushing.
      local stashed_changes=false
      if [[ -n "$(git status --porcelain --untracked-files=all)" ]]; then
        git stash push --include-untracked --quiet -m "cinema-archive-atomic-add-work"
        stashed_changes=true
      fi
      if [[ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]]; then
        git rebase origin/main
      fi
      if [[ "$stashed_changes" == "true" ]]; then
        git stash pop --index --quiet
      fi
    elif [[ "$source_fast_data" == "true" ]]; then
      git reset --quiet --hard "refs/remotes/origin/$fast_data_base_ref"
      if [[ "$fast_data_base_ref" != "main" ]]; then
        # Pick up any main-branch changes that landed while the checkpoint was
        # being built. Fail closed on conflicts rather than overwriting them.
        if ! git merge --no-edit origin/main; then
          echo "::error::Could not safely merge the latest main into the story checkpoint."
          git merge --abort || true
          return 1
        fi
      fi
    else
      git reset --quiet --hard FETCH_HEAD
    fi

    # A one-work data commit changes only catalog inputs. Its production build,
    # Svelte checks and data validators still run, but the full multi-minute
    # browser regression suite is reserved for actual application/code changes.
    commit_subject=$(git log -1 --format=%s)
    catalog_uid=""
    catalog_only=false
    if [[ "$source_fast_data" == "true" ]]; then
      if [[ "$source_catalog_update" == "true" ]]; then
        echo "::error::Fast synopsis-data publishing cannot be combined with atomic add-work publishing."
        return 1
      fi
      # Progressive story checkpoints may be merged with a newer main commit
      # after the previous fast-data deployment. In that case HEAD is a merge
      # commit: compare against its second parent (the prior main) to detect the
      # story-data delta, not diff-tree's empty default merge diff.
      local fast_data_base="HEAD^"
      local parent_count
      parent_count=$(git rev-list --parents -n 1 HEAD | wc -w | tr -d ' ')
      if [[ "$parent_count" -gt 2 ]]; then
        fast_data_base="HEAD^2"
      fi
      while IFS= read -r changed_path; do
        [[ -z "$changed_path" ]] && continue
        fast_data_changed=$((fast_data_changed + 1))
        case "$changed_path" in
          assets/data/synopsis-catalog.json|assets/data/synopsis-audit.json|assets/data/official-source-audit.json|data/story-audit.json)
            fast_data_synopsis=true
            ;;
          assets/data/ratings.json)
            fast_data_ratings=true
            ;;
          *)
            echo "::error::Fast data deployment rejected unexpected changed file: $changed_path"
            return 1
            ;;
        esac
      done < <(git diff --name-only "$fast_data_base" HEAD)
      if [[ "$fast_data_changed" -eq 0 ]]; then
        echo "::error::Fast data deployment found no approved catalog-data files to publish."
        return 1
      fi
      fast_data=true
    fi
    # POSIX alnum honors the runner's UTF-8 locale so Arabic/non-Latin slugs
    # remain eligible for the fast data-only path as well.
    if [[ "$commit_subject" =~ \[catalog-only:([[:alnum:]-]+)\] ]]; then
      catalog_uid="${BASH_REMATCH[1]}"
      catalog_only=true
      while IFS= read -r changed_path; do
        case "$changed_path" in
          assets/js/data.js|assets/data/posters.json|assets/data/ratings.json|assets/data/synopsis-catalog.json|assets/data/synopsis-audit.json|assets/data/official-source-audit.json|assets/data/synopsis-curated-overrides.json) ;;
          *) catalog_only=false; break ;;
        esac
      done < <(git diff-tree --no-commit-id --name-only -r HEAD)
    fi
    # Atomic source mode validates that this workflow changed only authoritative
    # one-work catalog inputs before it is allowed to publish a catalog-only commit.
    if [[ "$source_catalog_update" == "true" ]]; then
      catalog_uid="$source_catalog_uid"
      catalog_only=true
      if [[ ! "$catalog_uid" =~ ^[[:alnum:]-]{3,180}$ ]] ||
         [[ "$source_catalog_operation" != "add" && "$source_catalog_operation" != "delete" ]]; then
        echo "::error::PUBLISH_CATALOG_UID or PUBLISH_CATALOG_OPERATION is missing or invalid."
        return 1
      fi
      while IFS= read -r changed_path; do
        case "$changed_path" in
          assets/js/data.js|assets/data/posters.json|assets/data/ratings.json|assets/data/synopsis-catalog.json|assets/data/synopsis-audit.json|assets/data/official-source-audit.json|assets/data/synopsis-curated-overrides.json) ;;
          *) catalog_only=false; break ;;
        esac
      done < <({ git diff --name-only HEAD; git ls-files --others --exclude-standard; } | sort -u)
      if [[ "$catalog_only" != true ]]; then
        echo "::error::Atomic add-work mode detected changes outside the approved catalog source files."
        return 1
      fi
    fi

    # Explicit fast-path labels are used only after reviewing the change type.
    # A visual-only edit still gets Svelte type checks and a production build.
    if [[ "$catalog_only" != true && "$fast_data" != true && "$commit_subject" =~ \[fast-ui\] ]]; then
      fast_ui=true
      while IFS= read -r changed_path; do
        case "$changed_path" in
          src/App.svelte|src/app.css|src/components/*) ;;
          *) fast_ui=false; break ;;
        esac
      done < <(git diff-tree --no-commit-id --name-only -r HEAD)
    fi
    # Pipeline-only maintenance is validated with the add-work, worker-security,
    # shell-syntax and build gates without the unrelated Chromium regression suite.
    if [[ "$catalog_only" != true && "$fast_data" != true && "$fast_ui" != true && "$fast_sw" != true && "$commit_subject" =~ \[fast-add\] ]]; then
      fast_add=true
      while IFS= read -r changed_path; do
        case "$changed_path" in
          .github/workflows/add-work.yml|.github/workflows/deploy-svelte.yml|.github/workflows/ratings.yml|.github/workflows/synopsis-catalog.yml|.github/workflows/performance-ci.yml|scripts/add-work-pipeline-test.mjs|scripts/build-ratings.mjs|scripts/publish-pages.sh) ;;
          *) fast_add=false; break ;;
        esac
      done < <(git diff-tree --no-commit-id --name-only -r HEAD)
    fi
    # Service-worker edits run the focused worker/security suite and a parity
    # check for the two shipped copies; unrelated app changes use the full path.
    if [[ "$catalog_only" != true && "$fast_data" != true && "$fast_ui" != true && "$commit_subject" =~ \[fast-sw\] ]]; then
      fast_sw=true
      while IFS= read -r changed_path; do
        case "$changed_path" in
          sw.js|public/sw.js|scripts/worker-security-test.mjs|scripts/svelte-smoke.mjs|scripts/publish-pages.sh) ;;
          *) fast_sw=false; break ;;
        esac
      done < <(git diff-tree --no-commit-id --name-only -r HEAD)
    fi
    if [[ "$catalog_only" == true ]]; then
      echo "::notice title=Fast catalog deployment::Verified data-only update for $catalog_uid; retaining production build and data checks, skipping the full Chromium UI regression suite."
    elif [[ "$fast_data" == true ]]; then
      echo "::notice title=Fast data deployment::Validated synopsis or ratings data only; running data integrity checks and a production build without the unrelated Chromium UI regression suite."
    elif [[ "$fast_ui" == true ]]; then
      echo "::notice title=Fast visual deployment::Visual-only Svelte changes will run type checks and a production build; the full Chromium suite remains on logic changes and pull requests."
    elif [[ "$fast_sw" == true ]]; then
      echo "::notice title=Fast service-worker deployment::Running worker/security tests, syntax checks, and Service Worker parity checks without the unrelated full UI regression suite."
    elif [[ "$fast_add" == true ]]; then
      echo "::notice title=Fast add-work pipeline maintenance::Running focused add-work and security tests, shell syntax checks, and a production build."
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
      # data-only commit, regenerate the catalog and compile the existing Svelte app.
      node scripts/build-catalog.mjs
      npx vite build
      node scripts/finalize-build.mjs
      node - "$catalog_uid" "$source_catalog_operation" "$source_catalog_removed_uids" <<'NODE'
const fs = require('node:fs');
const uid = process.argv[2];
const operation = process.argv[3];
const removedUids = (process.argv[4] || uid).split(',').filter(Boolean);
const catalog = JSON.parse(fs.readFileSync('dist/data/catalog.json', 'utf8'));
const synopsis = JSON.parse(fs.readFileSync('assets/data/synopsis-catalog.json', 'utf8'));
const posters = JSON.parse(fs.readFileSync('assets/data/posters.json', 'utf8'));
const ratings = JSON.parse(fs.readFileSync('assets/data/ratings.json', 'utf8'));
if (operation === 'add') {
  const record = catalog.records.find(item => item.uid === uid);
  const entry = synopsis.records?.[uid];
  if (!record) throw new Error('New work is missing from the production catalog: ' + uid);
  if (!entry) throw new Error('New work is missing from the synopsis catalog: ' + uid);
  const detailFields = Array.isArray(entry.details?.fields) ? entry.details.fields.length : 0;
  if (!posters.posters?.[uid]?.u) throw new Error('New work is missing its poster: ' + uid);
  console.log(JSON.stringify({
    catalogOnlySmoke: true, operation, uid, title: record.title,
    posterPresent: true, detailFields, verifiedStory: entry.plot?.verified === true
  }));
} else {
  const remaining = removedUids.filter(removedUid =>
    catalog.records.some(item => item.uid === removedUid) ||
    Object.prototype.hasOwnProperty.call(synopsis.records || {}, removedUid) ||
    Object.prototype.hasOwnProperty.call(posters.posters || {}, removedUid) ||
    Object.prototype.hasOwnProperty.call(ratings.ratings || {}, removedUid)
  );
  if (remaining.length) throw new Error('Deleted work data remains in production output: ' + remaining.join(', '));
  console.log(JSON.stringify({
    catalogOnlySmoke: true, operation, uid,
    removedUids, removedCount: removedUids.length, catalogRecords: catalog.records.length
  }));
}
NODE
    elif [[ "$fast_data" == true ]]; then
      # These commits are restricted above to generated synopsis or ratings data.
      # Validate the relevant manifest(s), then rebuild the complete production site.
      if [[ "$fast_data_synopsis" == "true" ]]; then
        node --check scripts/build-synopsis-catalog.mjs
        node scripts/build-synopsis-catalog.mjs --check
      fi
      if [[ "$fast_data_ratings" == "true" ]]; then
        node --check scripts/build-ratings.mjs
        node scripts/build-ratings.mjs --check
        node - <<'NODE'
const fs = require('node:fs');
const manifest = JSON.parse(fs.readFileSync('assets/data/ratings.json', 'utf8'));
if (manifest?.version !== 1 || !manifest.ratings || typeof manifest.ratings !== 'object' || Array.isArray(manifest.ratings)) {
  throw new Error('Ratings manifest is missing its versioned ratings object.');
}
let checked = 0;
for (const [uid, row] of Object.entries(manifest.ratings)) {
  const rating = Number(row?.rating);
  const votes = Number(row?.votes);
  if (!/^tt\\d{5,12}$/.test(String(row?.id || '')) || !Number.isFinite(rating) || rating <= 0 || rating > 10 || !Number.isSafeInteger(votes) || votes <= 0) {
    throw new Error('Invalid verified rating row: ' + uid);
  }
  checked++;
}
console.log('Ratings manifest integrity passed: ' + checked + ' verified rows.');
NODE
      fi
      node scripts/build-catalog.mjs
      npx vite build
      node scripts/finalize-build.mjs
    elif [[ "$fast_ui" == true ]]; then
      # Presentation-only changes retain the Svelte compiler/type gate and a
      # complete production build, but skip data/worker and browser suites.
      npm run check
      node scripts/build-catalog.mjs
      npx vite build
      node scripts/finalize-build.mjs
    elif [[ "$fast_sw" == true ]]; then
      # Service Worker changes get focused runtime/security tests and strict
      # source/public copy parity before they can reach the deployed site.
      npm run check
      npm run test:worker
      node --check sw.js
      node --check public/sw.js
      node --check scripts/worker-security-test.mjs
      node --check scripts/svelte-smoke.mjs
      node - <<'NODE'
const fs = require('node:fs');
const root = fs.readFileSync('sw.js', 'utf8');
const pub = fs.readFileSync('public/sw.js', 'utf8').replace(
  "const IMAGE_WORKER_ORIGIN = '__CINEMA_WORKER_ORIGIN__';",
  'const IMAGE_WORKER_ORIGIN = "https://cinema-archive.islamnew2040.workers.dev";'
);
if (root !== pub) throw new Error('Root and public Service Worker copies are out of sync.');
console.log('Service Worker syntax and source/public parity passed.');
NODE
      node scripts/build-catalog.mjs
      npx vite build
      node scripts/finalize-build.mjs
    elif [[ "$fast_add" == true ]]; then
      npm audit --audit-level=high
      npm run check
      npm run test:worker
      bash -n scripts/publish-pages.sh
      node --check scripts/add-work-pipeline-test.mjs
      node scripts/build-catalog.mjs
      npx vite build
      node scripts/finalize-build.mjs
    else
      # Logic, data-pipeline, dependency and security changes retain the complete
      # audit, test, build and Chromium regression gates.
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
    if [[ "$source_catalog_update" == "true" ]]; then
      if [[ "$source_catalog_operation" == "delete" ]]; then
        git commit --quiet -m "chore: remove work from archive [catalog-only:${catalog_uid}]"
      else
        git commit --quiet -m "feat: add verified work to archive [catalog-only:${catalog_uid}]"
      fi
    elif [[ "$fast_data" == "true" ]]; then
      git commit --quiet -m "chore: publish built CINÉMA ARCHIVE site [prebuilt-pages]"
    else
      git commit --quiet -m "chore: publish built CINÉMA ARCHIVE site"
    fi
    if git push origin HEAD:main; then
      if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
        printf 'publish_commit_sha=%s\n' "$(git rev-parse HEAD)" >> "$GITHUB_OUTPUT"
      fi
      # A single atomic catalog/build push starts exactly one Pages deployment.
      return 0
    fi
    if [[ "$source_catalog_update" == "true" ]]; then
      echo "::error::Atomic catalog publish was rejected because main changed during the build. No partial catalog commit was pushed; retry the add-work request."
      return 1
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
