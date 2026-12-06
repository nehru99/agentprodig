#!/bin/bash
# Build demo lalu push ke branch gh-pages (GitHub Pages).
set -e
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
bash "$APP_DIR/scripts/build-demo.sh" "$TMP/site" >/dev/null
cd "$TMP/site"
git init -q && git checkout -q -b gh-pages
git add -A
git -c user.name="nehru99" -c user.email="nehru99@users.noreply.github.com" commit -q -m "Deploy demo $(date '+%Y-%m-%d %H:%M')"
git push -q -f "$(git -C "$APP_DIR" remote get-url origin)" gh-pages
rm -rf "$TMP"
echo "Demo ke-deploy: https://nehru99.github.io/agentprodig/"
