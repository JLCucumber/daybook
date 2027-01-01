#!/usr/bin/env bash
# Removes the daybook GNOME Shell extension. Recorded data is kept.
set -euo pipefail

UUID="daybook@jlcucumber"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}/daybook"

gnome-extensions disable "$UUID" 2>/dev/null || true
rm -rf "$DEST"

echo "Removed $DEST"
echo "Your records were kept: the daybook/ folder in your Obsidian vault, and $DATA"
echo "To delete them as well, remove those folders yourself."
