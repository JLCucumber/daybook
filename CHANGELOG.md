# Changelog

What changed, in terms the user would notice.

## 0.2.0-alpha.3

- While working, the dot being filled breathes slowly (about every 4 seconds). Off when GNOME animations are turned off.
- Mood card: the shape follows the slider smoothly and settles on the nearest step; it breathes gently; steps slide and fade in; saving fades the card out.

## 0.2.0-alpha.2

- Fixed: tags in the menu and words in the mood card were invisible (the flow layout showed nothing); chips are now laid out in rows.

## 0.2.0-alpha.1

- Rebuilt as a manual timer: click a tag to start, rest, continue, stop. All automatic monitoring (window titles, repository scan, idle detection) is removed.
- Top bar shows two rows of dots: 30 minutes a dot, amber for work, sage for rest, dimmed when stopped.
- Daily mood card in three steps; a small ring in the top bar after 20:00 until it is recorded.
- Records, tags and a daily note are written to `daybook/` in the Obsidian vault.
- Menu in Chinese, in a warm paper style.

## 0.1 (alpha, retired)

- First version of the top-bar tool (0.1.0-alpha.1): shows today's active time and the current git project; opening it lists today's time per project.
- Records spans per project and a local raw log of window titles.
- `scripts/install.sh` and `scripts/uninstall.sh`.
- Fixed: the top-bar item did not open when clicked (0.1.0-alpha.2).
- Rest reminder: a notification after 50 minutes without a 5-minute break, with a snooze button (0.1.0-alpha.3).
- The menu shows the time since the last break, is no longer greyed out, hides projects under a minute and lists unassigned time last.
- Optional settings in `~/.config/daybook/config.json`.
- Project set up: principles, roadmap, data format version 1 and the first three decision records.
