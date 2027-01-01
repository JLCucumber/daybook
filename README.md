# daybook

A small work / rest timer that lives in the GNOME top bar. You tell it what
you are doing; it never watches your windows or input. Once a day it asks how
you feel, and it keeps a daily note in your Obsidian vault.

Status: **v0.2 alpha**, manual timer. See [docs/roadmap.md](docs/roadmap.md).

## How it looks

- **Top bar:** two rows of dots, morning above and afternoon below. One dot is
  30 minutes; a dot still filling is drawn in quarters. Amber is work, sage
  green is rest. When the timer is stopped the dots dim. After 20:00, a small
  ring appears beside them if today's mood is not recorded yet.
- **Menu:** click a tag to start or switch; `+` adds a tag; right-click a tag
  to remove it. "休息" rests, "继续工作" resumes, "停止" stops.
  "今天感觉如何？" opens the mood card; "打开今天的笔记" opens today's note in Obsidian.
- **Mood card:** three steps, as in Apple's State of Mind: how pleasant
  (slider), words for the feeling, what affected it.
- **Rest reminder:** after 50 minutes of work without a rest, a notification
  with "开始休息" and "10 分钟后再提醒".

## Where things are written

```
<vault>/daybook/2026-11-18.md                one note per day (generated)
<vault>/daybook/_data/<device>/2026-11.jsonl  records, one file per device and month
<vault>/daybook/_data/tags.json               your tags
```

The vault is the one Obsidian has open (or used last). Syncing the vault
syncs daybook between machines; each machine writes only its own `_data`
folder, so there are no conflicts. Do not edit the day notes by hand: they are
rewritten from the records.

## Install and uninstall

```
bash scripts/install.sh      # then restart the Shell, as it prints
bash scripts/uninstall.sh    # removes the tool, keeps your records
```

To see what the extension logs: `journalctl -b -o cat /usr/bin/gnome-shell | grep -i daybook`.

## Settings

Optional: `~/.config/daybook/config.json` (restart the Shell after changing it).
The values shown are the defaults.

```json
{
  "vault": "~/path/to/vault",
  "remindAfterMinutes": 50,
  "snoozeMinutes": 10,
  "repeatMinutes": 30,
  "autoCloseAfterHours": 8
}
```

`vault` is only needed if the wrong vault is picked. `remindAfterMinutes: 0`
turns the rest reminder off. `autoCloseAfterHours`: if the timer was left
running while the machine was off or asleep this long, it is stopped at the
moment the machine went to sleep; `0` turns this off.

## Tests

```
npm test
```

This runs the logic and drives `extension.js` against stand-ins for the
GNOME APIs (`tests/sim/`). It does not replace checking on a real session.

## Supported systems

- Ubuntu 24.04, GNOME Shell 46 (development machine)
