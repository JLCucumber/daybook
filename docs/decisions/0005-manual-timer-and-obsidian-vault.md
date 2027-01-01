# 0005 · Manual timer, records in the Obsidian vault

Date: 2026-11-17 · Status: accepted · Supersedes 0001, 0003 and 0004

## Decision

daybook no longer watches windows or input. The user starts work by
clicking an activity tag, and rests or stops with buttons. Records and a
daily Markdown note are written to `daybook/` in the user's Obsidian vault,
which is how devices sync.

## Why

After a day with the automatic version the user found project attribution
from window titles more than they wanted, and preferred to say what they are
doing. Their vault is already synced between machines, so it replaces the
separate private data repository planned in 0003.

## Consequences

- No repository scan, no window titles, no idle detection.
- A forgotten timer is stopped automatically only after a long sleep (8 hours by default), at the moment the machine went to sleep.
- daybook writes only inside `<vault>/daybook/`.
