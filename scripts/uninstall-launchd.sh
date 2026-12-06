#!/bin/bash
launchctl bootout gui/$(id -u)/com.nehruw.virtualoffice 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/com.nehruw.virtualoffice.plist"
echo "Service Virtual Office dicopot."
