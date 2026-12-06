#!/bin/bash
# Pasang skill dari zip ke ~/.claude/skills biar kepake Claude Code headless.
# Pakai: bash scripts/install-skill.sh "/Volumes/Data/!Agent Prodig 50k Sehari/virtual-office-nehruw.zip"
set -e
ZIP="${1:?kasih path zip skill}"
TMP="$(mktemp -d)"
unzip -q "$ZIP" -d "$TMP"
mkdir -p "$HOME/.claude/skills"
cp -R "$TMP/virtual-office-nehruw" "$HOME/.claude/skills/"
rm -rf "$TMP"
echo "Skill terpasang di ~/.claude/skills/virtual-office-nehruw"
