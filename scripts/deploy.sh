#!/usr/bin/env bash
# Fresh build of apps/web and publish it to the gh-pages branch (GitHub Pages default).
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
remote="$(git -C "$root" remote get-url origin)"
dist="$root/apps/web/dist"

rm -rf "$dist"
# project pages are served from /<repo>/
(cd "$root" && vp build apps/web --base "/$(basename "$root")/")

touch "$dist/.nojekyll"
cd "$dist"
git init -q -b gh-pages
git add -A
git commit -q -m "deploy $(date -u +%Y-%m-%dT%H:%M:%SZ)"
git push -f "$remote" gh-pages
rm -rf "$dist/.git"
