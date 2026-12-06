#!/bin/bash
# Restart service dengan aman: tunggu dulu kalau ada riset/ACC yang lagi jalan.
APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
while grep -q '"status": "running"\|"status": "queued"' "$APP_DIR/data/state.json" 2>/dev/null || grep -q '"busy": true' "$APP_DIR"/data/chats/*.json 2>/dev/null; do
  echo "Ada job/chat yang lagi jalan, nunggu 30 detik..."; sleep 30
done
launchctl kickstart -k gui/$(id -u)/com.nehruw.virtualoffice && echo "Service di-restart."
