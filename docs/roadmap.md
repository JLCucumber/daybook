# Roadmap

Each stage ends with something usable and a tag. A stage is done only when
every item in its list is true on the user's machine.

## Stage 1 · v0.1 · Top-bar tool on one machine

- [ ] The top bar shows today's total active time and the current project.
- [ ] Opening the indicator lists today's time per git project, plus "unassigned".
- [ ] A rest reminder appears after a continuous stretch and can be ignored or snoozed.
- [ ] It starts on login and loses no data across a restart.
- [ ] `scripts/install.sh` and `scripts/uninstall.sh` have each run cleanly once on Ubuntu 24.04.
- [ ] Records are written in the format in [data-format.md](data-format.md).

Open questions to settle during this stage:

- How the focused window is mapped to a repository: terminals by working directory, editors by the folder in the window title, VS Code remote windows by their host and folder.
- Where repositories are discovered. They are spread over several folders in the home directory, so discovery cannot assume one parent folder.
- Default rest rule. Starting point: remind after 50 minutes continuous; a 5-minute pause resets it.
- Idle rule. Starting point: no input for 3 minutes counts as away.

## Stage 2 · v0.2 · Across devices

- [ ] Installed on a second machine (Ubuntu 26.04, Wayland).
- [ ] Each device pushes its own records to a private data repository.
- [ ] The top bar shows the merged totals from all devices.
- [ ] The same project on two machines is counted as one project.

## Stage 3 · v0.3 · Day, week and month views

- [ ] A simple view per range, organised by project.
- [ ] At most one or two plain charts per view.
- [ ] A terminal command for quick numbers.

## Stage 4 · v0.4 · Notes and project pages

- [ ] A short written note per day and per week.
- [ ] A page per project: time over the period and what was done, drawing on git commits.
- [ ] The user has decided what, if anything, may be sent to a language model.

## Stage 5 · v0.5 · Long-term trajectory

- [ ] Monthly and yearly review.
- [ ] Keywords and skills per project, marked as inferred.
- [ ] Trend observations across projects.
