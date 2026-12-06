#!/bin/bash
# Build ulang demo ke folder demo/ lalu commit + push (GitHub Pages serve dari main).
set -e
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"
bash scripts/build-demo.sh
git add demo
git diff --cached --quiet && { echo "Demo nggak berubah."; exit 0; }
git -c user.name="nehru99" -c user.email="nehru99@users.noreply.github.com" commit -q -m "Update demo"
git push -q
echo "Demo ke-deploy: https://nehru99.github.io/agentprodig/demo/"
