# Data format · version 2

Version 1 (automatic spans per git project) is retired; its files remain in
`~/.local/share/daybook/devices/` and `raw/` and are not read any more.

## Where records live

```
<vault>/daybook/
├── 2026-11-18.md               the day note, generated from the records
└── _data/
    ├── tags.json               the activity tags, in menu order
    └── <device-id>/
        ├── device.json         {"id", "name"}: which machine this is
        └── 2026-11.jsonl       this device's records, append-only, one month per file
~/.local/share/daybook/
├── device-id                   this machine's id
└── timer.json                  the running timer (local only)
```

Without a vault, `<vault>/daybook` becomes `~/.local/share/daybook/notes`.

Each device writes only inside its own folder, so syncing two machines never
conflicts. A record belongs to the local calendar day it starts on; a segment
that runs past midnight is split into one record per day.

## Segment

```json
{"v":2,"type":"segment","day":"2026-11-18","start":"2026-11-18T09:00:00Z","end":"2026-11-18T10:15:00Z","kind":"work","activity":"写代码","device":"a1b2c3d4"}
```

`kind` is `work` or `rest`. `activity` is the tag for work, `null` for rest.
Times are UTC; `day` is local. Segments under 30 seconds are not written.

## Mood

```json
{"v":2,"type":"mood","day":"2026-11-18","at":"2026-11-18T20:31:00Z","valence":6,"words":["专注"],"factors":["睡眠"],"device":"a1b2c3d4"}
```

`valence` is 1 (非常不愉快) to 7 (非常愉快). Recording again adds a new line;
the latest one for a day wins.

## The day note

Generated from all devices' records for the day; rewritten whenever a record
of that day is added. YAML front matter (`date`, `work_minutes`,
`rest_minutes`, `mood`, `mood_label`, `mood_words`, `mood_factors`, `tags`)
lets Obsidian queries use it. Hand edits are overwritten.
