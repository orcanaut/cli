---
title: Changelog
description: What changed in the Orcanaut CLI.
---

## Unreleased

The first release of the Orcanaut CLI, the command line client of Orcanaut Cloud:

- Sign in with GitHub (`login`, `logout`, `whoami`); the first sign-in creates your organization. `org use` and `org list` switch between organizations.
- Members by GitHub login: `member list`, `member add`, `member role`, `member remove`.
- `connect github` installs the Orcanaut GitHub App; `project add`, `project list`, `project check` and `project repo set` manage projects.
- `push` uploads a skill version; `skill list`, `skill assign`, `skill unassign`, `skill show` and `skill diff` work with skills and their versions.
- `pack list`, `pack show` and `pack generate` manage the task packs evals run.
- `eval` starts an eval in the cloud (`--runs`, `--limit`, `--dry-run`, `--wait`); `status` and `report` follow it.
- `ORCANAUT_TOKEN` and `ORCANAUT_ORG` for CI, with exit codes for the gate.
