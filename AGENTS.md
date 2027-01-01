# Context for agent sessions

Read this first. It applies to any coding agent working in this repository.

## What this is

daybook is a manual work / rest timer for one user, in the GNOME top bar. The
user picks an activity tag to start; nothing watches windows or input. Once a
day it records a mood (Apple State of Mind style). Records and a daily note
are written into the user's Obsidian vault, which is how devices sync.

## Before changing anything, read

- [docs/principles.md](docs/principles.md): the four principles. A change that breaks one needs the user's agreement.
- [docs/roadmap.md](docs/roadmap.md): the stages and what "done" means for each. Work only on the current stage unless asked.
- [docs/data-format.md](docs/data-format.md): the record format. Do not change it without a new decision record.
- [docs/decisions/](docs/decisions/): why things are the way they are.

## Current stage

v0.2 alpha: manual timer, dots in the top bar, mood card, notes in the vault.
The design is on the canvas (page "v2 手动版"). Not yet confirmed on the
user's machine.

## Hard rules

- **No automatic monitoring.** Do not read window titles, focused apps or input activity. The only automatic behaviour allowed is stopping a timer left running across a long sleep.
- **In the Obsidian vault, write only inside `daybook/`.** Never read or change the user's other notes.
- **Nothing is sent to any service.**
- **Low information density.** The user does not want statistics to process. Prefer one number or one sentence over a chart, and one simple chart over a detailed one.
- **Uninstall must be clean.** Anything the installer adds, the uninstaller removes. Recorded data is kept.

## Environments

- Development: Ubuntu 24.04.3, GNOME Shell 46.0, X11.
- Other machines: Ubuntu 26.04, Wayland. The Shell extension must work on both.

A GNOME Shell extension cannot be tested headlessly. `npm test` runs the pure
logic in `extension/lib/` and drives `extension.js` against stand-ins for the
GNOME APIs (`tests/sim/`); keep `session.js`, `records.js`, `dots.js` and
`draw.js` free of GNOME imports so this stays possible. The simulation says nothing about the
real APIs. After changing `extension/`, say exactly how the user should reload
and check it, and do not claim it works until they confirm.

## Working conventions

- `main` is always the usable version, the one running on the user's machines.
- One short branch per feature. Merge when it works on the laptop.
- Tag each usable version: `v0.2`, `v0.3`, ...
- Tasks live in GitHub issues, one milestone per stage.
- Commit messages: short imperative subject, e.g. `Add idle detection to recorder`.
- Record any decision that would be costly to reverse as a new file in `docs/decisions/`.
- Update `CHANGELOG.md` with anything the user would notice.

## Language

User-facing text (menu, mood card, notes) is Chinese. Code, comments and docs are English.
