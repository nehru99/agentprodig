#!/bin/bash
# Bikin Virtual Office bisa dibuka dari HP di jaringan mana aja (tanpa install apa pun di HP).
# Pakai Tailscale Funnel: Mac dapat link https tetap, misal https://virtual-office.<tailnet>.ts.net
# Jalanin sekali di Terminal Mac:  bash ~/virtual-office-app/scripts/setup-remote.sh
set -e
PORT=$(node -e "console.log(require('$HOME/virtual-office-app/data/config.json').port||8787)" 2>/dev/null || echo 8787)
DIR="$HOME/Library/Application Support/tailscale-vo"
SOCK="$DIR/tailscaled.sock"
PLIST="$HOME/Library/LaunchAgents/com.nehruw.tailscaled.plist"
TS() { /opt/homebrew/bin/tailscale --socket="$SOCK" "$@"; }

command -v tailscaled >/dev/null || brew install tailscale
mkdir -p "$DIR"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.nehruw.tailscaled</string>
  <key>ProgramArguments</key><array>
    <string>/opt/homebrew/bin/tailscaled</string>
    <string>--tun=userspace-networking</string>
    <string>--statedir=$DIR</string>
    <string>--socket=$SOCK</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DIR/tailscaled.log</string>
  <key>StandardErrorPath</key><string>$DIR/tailscaled.log</string>
</dict></plist>
PL
launchctl bootout gui/$(id -u)/com.nehruw.tailscaled 2>/dev/null || true
launchctl bootstrap gui/$(id -u) "$PLIST"
sleep 3

echo ""
echo "1) Login Tailscale: buka link yang muncul di bawah, login pakai akun Google kamu."
TS up --hostname=virtual-office
echo ""
echo "2) Nyalain link publik. Kalau muncul link 'enable Funnel', buka link itu, tap Enable, lalu jalanin script ini lagi."
TS funnel --bg "$PORT"
echo ""
URL=$(TS status --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('https://'+j.Self.DNSName.replace(/\.$/,''))})")
echo "✅ Beres. Buka di HP (jaringan apa aja):  $URL"
echo "   Masukin PIN, lalu Add to Home Screen buat install PWA-nya."
