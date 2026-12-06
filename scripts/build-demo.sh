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
# versi demo = hash isi build; app ngecek version.json tiap menit & reload sendiri kalau ganti
VER=$(cd "$OUT" && find . -type f ! -name version.json -print0 | LC_ALL=C sort -z | xargs -0 shasum | shasum | cut -c1-10)
echo "{\"version\":\"$VER\"}" > "$OUT/version.json"
# cache-busting biar reload langsung ambil file baru (GitHub Pages nge-cache ~10 menit)
sed -i '' "s#src=\"demo.js\"#src=\"demo.js?v=$VER\"#; s#src=\"app.js\"#src=\"app.js?v=$VER\"#; s#href=\"style.css\"#href=\"style.css?v=$VER\"#" "$OUT/index.html"
echo "Demo dibuild ke $OUT (versi $VER)"
