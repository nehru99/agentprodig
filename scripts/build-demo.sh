#!/bin/bash
# Bikin versi demo statis (GitHub Pages) ke folder demo/ : UI asli + mock API + file contoh.
set -e
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$APP_DIR/demo}"
rm -rf "$OUT"; mkdir -p "$OUT"
cp -R "$APP_DIR/public/." "$OUT/"
cp "$APP_DIR/demo-src/demo.js" "$OUT/demo.js"
cp -R "$APP_DIR/demo-src/files" "$OUT/demo-files"
rm -f "$OUT/sw.js"   # demo nggak perlu service worker
sed -i '' 's#<script src="app.js"></script>#<script src="demo.js"></script>\n<script src="app.js"></script>#' "$OUT/index.html"
sed -i '' 's#<title>Virtual Office</title>#<title>Virtual Office (demo)</title>#' "$OUT/index.html"
echo "Demo dibuild ke $OUT"
