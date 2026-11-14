# 0003 · Sync through a private git repository, raw titles stay local

Date: 2026-11-14 · Status: accepted (sync itself is built in stage 2)

## Decision

Records are shared between devices through a private git repository owned by
the user. Each device appends only to files in its own folder. Only spans
(project, start, end, device) are synced; the raw log of window titles stays
on the machine that recorded it.

## Why

The user already keeps code and notes in sync across machines with git, so
this adds no new service or account. Per-device append-only files cannot
conflict on merge. Window titles can contain private detail and are not needed
to answer "how long, on which project".

## Consequences

- The code repository and the data repository are separate, so the code can be shared without the records.
- Summaries that need more than spans (stage 4) must work from git commits or from the local raw log of the machine they run on.
- Whether a device's records may leave that device is the user's decision per device.
