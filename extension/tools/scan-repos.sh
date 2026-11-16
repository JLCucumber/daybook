#!/usr/bin/env bash
# Lists git repositories under the home folder, one per line:
#   <absolute path><TAB><remote address, or empty>
# Read-only. Skips hidden folders and common large folders that never hold
# the user's own projects. Run by the extension in a separate process.

root="${1:-$HOME}"
depth="${DAYBOOK_SCAN_DEPTH:-6}"

nice -n 19 find "$root" -maxdepth "$depth" \
    \( -name '.*' ! -name '.git' ! -path "$root" \) -prune -o \
    \( -name node_modules -o -name miniconda3 -o -name anaconda3 -o -name snap \
       -o -name venvs -o -name envs -o -name __pycache__ -o -name build \
       -o -name install -o -name log -o -name Library -o -name dataset \) -prune -o \
    -name .git -prune -print 2>/dev/null |
while IFS= read -r gitdir; do
    repo="${gitdir%/.git}"
    remote="$(git -C "$repo" remote get-url origin 2>/dev/null)"
    if [ -z "$remote" ]; then
        first="$(git -C "$repo" remote 2>/dev/null | head -n 1)"
        [ -n "$first" ] && remote="$(git -C "$repo" remote get-url "$first" 2>/dev/null)"
    fi
    printf '%s\t%s\n' "$repo" "$remote"
done
