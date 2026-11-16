# Context for agent sessions

Read this first. It applies to any coding agent working in this repository.

## What this is

daybook is a personal project-time assistant for one user. It records active
time on the laptop, attributes it to git projects, shows it in the GNOME top
bar and gives gentle rest reminders. Later stages add cross-device sync, simple
day/week/month views and short written summaries.

## Before changing anything, read

- [docs/principles.md](docs/principles.md): the four principles. A change that breaks one needs the user's agreement.
- [docs/roadmap.md](docs/roadmap.md): the stages and what "done" means for each. Work only on the current stage unless asked.
- [docs/data-format.md](docs/data-format.md): the record format. Do not change it without a new decision record.
- [docs/decisions/](docs/decisions/): why things are the way they are.

## Current stage

Stage 1 (v0.1): top-bar tool on one machine. A first alpha exists (today's
total, current project, per-project list). Not yet done: rest reminder,
start-on-login check, and confirmation on the user's machine.

## Hard rules

- **Do not write to the user's Obsidian vault**, and do not read it unless the user asks in that session.
- **Recorded data stays on the machine.** Nothing is sent to any service. Sync (stage 2) goes only to the user's own private git repository, and window titles are never synced.
- **Low information density.** The user does not want statistics to process. Prefer one number or one sentence over a chart, and one simple chart over a detailed one.
- **Uninstall must be clean.** Anything the installer adds, the uninstaller removes. Recorded data is kept.

## Environments

- Development: Ubuntu 24.04.3, GNOME Shell 46.0, X11.
- Other machines: Ubuntu 26.04, Wayland. The Shell extension must work on both.

A GNOME Shell extension cannot be tested headlessly. `npm test` runs the pure
logic in `extension/lib/` and a simulation of `extension.js` against stand-ins
for the GNOME APIs (`tests/sim/`); keep `project.js` and `spans.js` free of
GNOME imports so this stays possible. The simulation says nothing about the
real APIs. After changing `extension/`, say exactly how the user should reload
and check it, and do not claim it works until they confirm.

## Working conventions

- `main` is always the usable version, the one running on the user's machines.
- One short branch per feature, named `stage-N/topic`. Merge when it works on the laptop.
- Tag the end of each stage: `v0.1` to `v0.5`.
- Tasks live in GitHub issues, one milestone per stage.
- Commit messages: short imperative subject, e.g. `Add idle detection to recorder`.
- Record any decision that would be costly to reverse as a new file in `docs/decisions/`.
- Update `CHANGELOG.md` with anything the user would notice.
