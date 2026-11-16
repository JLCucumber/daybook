# Data format · version 1

This is the part of the project that is fixed earliest and changed least.
Any change needs a new decision record and a bumped `v`.

## Where records live

```
~/.local/share/daybook/
├── devices/
│   └── <device-id>/
│       ├── device.json          this device's id and name
│       └── spans/
│           └── 2026-11.jsonl    one file per month, append-only
├── raw/                         local only, never synced
│   └── 2026-11.jsonl            app and window title per focus change
├── device-id                    local only: which folder in devices/ is this machine
└── state.json                   local only: the spans currently open
```

`devices/` is what stage 2 syncs. Each device writes only inside its own
folder, so merging two devices is a union of files and never conflicts.

## Span

A span is one continuous stretch of active time attributed to one project.
One JSON object per line:

```json
{"v":1,"start":"2026-11-14T09:06:12Z","end":"2026-11-14T09:48:03Z","tz":"Europe/London","project":"github.com/owner/daybook","device":"a1b2c3d4"}
```

| Field | Meaning |
|---|---|
| `v` | Format version, `1`. |
| `start`, `end` | UTC, ISO 8601, to the second. |
| `tz` | IANA time zone of the device when the span was recorded. Day boundaries are computed in this zone. |
| `project` | Project identity (below), or `null` for unassigned time. |
| `device` | The device id from `device.json`. |

## Project identity

- A repository with a remote: the normalised remote address, `host/owner/name`, lower case, without scheme, user or `.git`. `git@github.com:Owner/Daybook.git` becomes `github.com/owner/daybook`.
- A repository without a remote: `local:<device-id>:<folder-name>`. It becomes a shared project once a remote is added.
- No repository: `null`.

The folder path is never part of the identity, because it differs between
machines.

## When a span closes

- Focus moves to a window belonging to a different project.
- The user is idle (no input) for longer than the idle threshold. The span ends at the last input.
- The screen locks, the session ends or the machine suspends.

A span is appended when it closes. While it is open it is kept in
`state.json` and refreshed every minute, so after a crash the open span is
closed at its last refresh and nothing longer than a minute is lost.

## What is not stored

Totals, per-day figures and reminders are computed from spans when needed.
Storing them would create a second source of truth.

## Raw log

`raw/` keeps app class and window title per focus change, one JSON object per
line: `{"v":1,"start":"…","end":"…","app":"Code","title":"…"}`. It exists so attribution rules can be improved and re-applied to past
data. It stays on the machine.
