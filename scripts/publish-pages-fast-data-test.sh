#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PUBLISH_SCRIPT="$ROOT/scripts/publish-pages.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

grep -Fq 'git fetch --quiet --no-tags --deepen=1 origin +refs/heads/main:refs/remotes/origin/main' "$PUBLISH_SCRIPT" || {
  echo "Fast-data publishing must deepen the shallow checkout before inspecting changed files." >&2
  exit 1
}

git init --bare --initial-branch=main "$TMP/remote.git" >/dev/null
git init -b main "$TMP/source" >/dev/null
git -C "$TMP/source" config user.name "Cinema Archive Test"
git -C "$TMP/source" config user.email "cinema-archive-test@example.invalid"

mkdir -p "$TMP/source/assets/data"
printf '{"version":1}\n' > "$TMP/source/assets/data/synopsis-catalog.json"
printf '{"version":1}\n' > "$TMP/source/assets/data/synopsis-audit.json"
git -C "$TMP/source" add assets/data
git -C "$TMP/source" commit -m "test: seed catalog" >/dev/null
git -C "$TMP/source" remote add origin "file://$TMP/remote.git"
git -C "$TMP/source" push -u origin main >/dev/null 2>&1

printf '{"version":2}\n' > "$TMP/source/assets/data/synopsis-catalog.json"
printf '{"version":2}\n' > "$TMP/source/assets/data/synopsis-audit.json"
git -C "$TMP/source" add assets/data
git -C "$TMP/source" commit -m "chore: refresh synopsis data" >/dev/null
git -C "$TMP/source" push origin main >/dev/null 2>&1

git clone --quiet --depth=1 "file://$TMP/remote.git" "$TMP/shallow"
if [[ "$(git -C "$TMP/shallow" rev-parse --is-shallow-repository)" != "true" ]]; then
  echo "The regression fixture must begin with a shallow checkout." >&2
  exit 1
fi
if git -C "$TMP/shallow" cat-file -e HEAD^ 2>/dev/null; then
  echo "The shallow fixture unexpectedly contains the parent commit." >&2
  exit 1
fi

git -C "$TMP/shallow" fetch --quiet --no-tags --deepen=1 origin +refs/heads/main:refs/remotes/origin/main
git -C "$TMP/shallow" reset --quiet --hard FETCH_HEAD
git -C "$TMP/shallow" cat-file -e HEAD^

mapfile -t changed < <(git -C "$TMP/shallow" diff-tree --no-commit-id --name-only -r HEAD)
expected=$'assets/data/synopsis-audit.json\nassets/data/synopsis-catalog.json'
actual="$(printf '%s\n' "${changed[@]}" | sort)"
if [[ "$actual" != "$expected" ]]; then
  echo "Fast-data changed-file detection returned an unexpected allowlist:" >&2
  printf '%s\n' "$actual" >&2
  exit 1
fi

echo "Fast-data shallow-checkout regression passed: both approved synopsis files are detected."
