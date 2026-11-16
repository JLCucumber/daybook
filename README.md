# daybook

A small personal assistant that records how long you work and which projects
the time goes to, and reminds you to rest. It lives in the GNOME top bar and
stays out of the way.

Status: **stage 1 in progress** (first alpha of the top-bar tool). See
[docs/roadmap.md](docs/roadmap.md).

## Principles

1. **Gentle, never in the way.** Small reminders at a sensible frequency, easy to ignore.
2. **Projects are the main line.** Time is attributed to git repositories.
3. **Data follows the project, not the device.** Work on any machine counts towards the same project.
4. **Compounding.** Recording starts on day one; every later feature can use the full history.

More in [docs/principles.md](docs/principles.md).

## Layout

| Path | What it holds |
|---|---|
| `extension/` | GNOME Shell extension: top-bar indicator and window recorder |
| `core/` | Project detection, totals and (from stage 2) sync |
| `scripts/` | `install.sh` and `uninstall.sh` |
| `tests/` | Tests |
| `docs/` | Principles, roadmap, data format, decision records |

## Install and uninstall

```
bash scripts/install.sh      # then restart the Shell and enable, as it prints
bash scripts/uninstall.sh    # removes the tool, keeps your recorded data
```

Recorded data lives in `~/.local/share/daybook`. To see what the extension
logs: `journalctl -f -o cat /usr/bin/gnome-shell | grep daybook`.

## Tests

```
npm test
```

This runs the pure logic and a simulation of the extension against stand-ins
for the GNOME APIs. It does not replace checking on a real session.

## Supported systems

- Ubuntu 24.04, GNOME Shell 46, X11 (development machine)
- Ubuntu 26.04, Wayland (target for stage 2)
