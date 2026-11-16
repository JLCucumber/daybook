# 0004 · How a window is attributed to a project (stage 1 rules)

Date: 2026-11-15 · Status: accepted, expected to be refined

## Decision

Every 5 seconds the extension looks at the focused window's title and app
class and applies these rules in order:

1. **A path in the title.** Terminals show the working directory
   (`user@host: ~/Projects/daybook`). The path is matched against the known
   repositories; the deepest repository containing it wins.
2. **A folder name in the title.** Editors show the workspace folder
   (`file.py - daybook - Visual Studio Code`). A title segment equal to a
   known repository's folder name matches that repository. Text in square
   brackets such as `[SSH: host]` is ignored, so a remote window counts
   towards the local repository of the same name.
3. **Otherwise the time is unassigned.**

Rule 2 is never applied to browsers, because a page title can contain any
word.

Known repositories come from a scan of the home folder (depth 6, skipping
hidden folders and common build and environment folders). The scan runs in a
separate process at start, every six hours, and when a terminal sits in a
folder that is in no known repository.

## Why

It needs nothing from the user, reads nothing but window titles, and covers
the two places where project work is unambiguous: terminals (including agent
sessions) and editors. Everything in the Shell process stays non-blocking.

## Known limits

- Browser, PDF and note-taking time is unassigned.
- Two repositories with the same folder name: the one closest to home wins.
- A terminal whose title does not show the working directory is unassigned.
- The 5 seconds in which a switch is noticed are counted to the previous project.
- Reading without touching the keyboard or pointer for 3 minutes counts as away.

The raw log (`raw/`) keeps app and title for every focus change, so better
rules can later be re-applied to past data.
