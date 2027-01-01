# 0001 · Project identity is the git remote

Date: 2026-11-14 · Status: superseded by 0005

## Decision

A project is identified by its normalised git remote address
(`host/owner/name`), not by its folder path or name.

## Why

The user works on the same project from several machines, where the folder
path can differ. The remote address is the one thing that is the same
everywhere, so time from every device lands on the same project without any
mapping to maintain.

## Consequences

- Repositories without a remote are device-local until a remote is added.
- Activity outside any repository (browser, papers, notes) is "unassigned" for now. Rules for it come later, once the user's own project habits settle.
- Renaming or moving a remote splits a project's history; a rename map can be added if this happens.
