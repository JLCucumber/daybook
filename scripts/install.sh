#!/usr/bin/env bash
# Installs (or updates) the daybook GNOME Shell extension for the current user.
# Touches only ~/.local/share/gnome-shell/extensions/daybook@jlcucumber.
set -euo pipefail

UUID="daybook@jlcucumber"
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/extension"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

if [ ! -f "$SRC/metadata.json" ]; then
    echo "Cannot find $SRC/metadata.json" >&2
    exit 1
fi

shell_version="$(gnome-shell --version 2>/dev/null | grep -oE '[0-9]+' | head -n 1 || true)"
if [ -n "$shell_version" ] && ! grep -q "\"$shell_version\"" "$SRC/metadata.json"; then
    echo "Warning: GNOME Shell $shell_version is not listed in metadata.json; the extension may not load." >&2
fi

rm -rf "$DEST"
mkdir -p "$DEST"
cp -r "$SRC"/. "$DEST"/
rm -f "$DEST/.gitkeep"
chmod +x "$DEST/tools/scan-repos.sh"

echo "Installed to $DEST"
echo
echo "GNOME Shell loads new or changed extension code only when it starts:"
if [ "${XDG_SESSION_TYPE:-}" = "x11" ]; then
    echo "  1. Press Alt+F2, type r, press Enter (restarts the Shell; windows stay open)."
else
    echo "  1. Log out and log in again."
fi
echo "  2. Run: gnome-extensions enable $UUID"
echo
echo "Recorded data lives in ${XDG_DATA_HOME:-$HOME/.local/share}/daybook"
