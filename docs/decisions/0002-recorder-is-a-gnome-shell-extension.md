# 0002 · The recorder is a GNOME Shell extension

Date: 2026-11-14 · Status: accepted

## Decision

Window focus and idle time are read by a GNOME Shell extension, which also
provides the top-bar indicator.

## Why

The development machine runs X11 (Ubuntu 24.04, GNOME Shell 46) and the
user's other machines run Wayland (Ubuntu 26.04). On Wayland an ordinary
program cannot see which window is focused; code running inside the Shell can,
on both. One extension therefore covers every machine and is also the natural
place for the indicator.

## Consequences

- The extension must declare and be checked against each GNOME Shell version in use.
- It cannot be tested headlessly; each change needs a manual check on a real session.
- Stage 1 keeps everything inside the extension. A separate `core/` process is added when the terminal command and sync need it.
