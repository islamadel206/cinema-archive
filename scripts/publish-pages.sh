#!/usr/bin/env bash
# Builds the site from the newest main and publishes it to the Pages branch source.
# If someone else pushes to main meanwhile, rebuilds from their commit and tries again.
set -euo pipefail

publish() {
  local attempts=5
  git config user.name "github-actions[bot]"
  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

  for attempt in $(seq 1 "$attempts"); do
    git fetch --quiet origin main
    git reset --quiet --hard FETCH_HEAD
    # Drop files left by a previous attempt; node_modules is untouched.
    git clean --quiet -fd -- index.html favicon.svg sw.js data assets public

    npm install --no-audit --no-fund
    VITE_BUILD_VERSION="$(git rev-parse HEAD)" npm run build

    test -s dist/index.html
    test -s dist/sw.js
    test -s dist/data/catalog.json
    test -s dist/data/synopsis-index.json
    test -d dist/assets
    node -e "const fs=require('node:fs'); const p=JSON.parse(fs.readFileSync('dist/data/build-info.json','utf8')); if(p.catalogRecords < 1200 || p.synopsisRecords < 1) process.exit(1); console.log(p)"

    # GitHub Pages is configured to publish main:/.
    # Keep that setting and atomically replace only the public build files.
    find assets -maxdepth 1 -type f \( \
      -name 'index-*.js' -o \
      -name 'search.worker-*.js' -o \
      -name 'export-*.js' -o \
      -name 'svelte-runtime-*.js' -o \
      -name 'index-*.css' \) -delete
    cp -a dist/. .
    git add -A -- .nojekyll index.html favicon.svg sw.js data assets
    if git diff --cached --quiet; then
      echo "The built GitHub Pages site is already current."
      return 0
    fi
    git commit --quiet -m "chore: publish built CINÉMA ARCHIVE site"
    if git push origin HEAD:main; then
      gh api --method POST "repos/${GITHUB_REPOSITORY}/pages/builds"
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
