---
title: Changelog
description: What changed in the Orcanaut CLI.
---

## Unreleased

The first release of the Orcanaut CLI, the command line client of Orcanaut Cloud:

- Sign in with GitHub (`login`, `logout`, `whoami`); the first sign-in creates your organization. `org use` and `org list` switch between organizations.
- `project list` and `project check` show projects and their repo check; `project link` links an existing project to a repository.
- `project use` chooses the project for later commands; `project settings get|set|unset` shows and changes its settings (eval budget, pack size and difficulty, calibration).
- `push` uploads a skill version; `skill list`, `skill assign`, `skill unassign`, `skill show` and `skill diff` work with skills and their versions.
- `pack list`, `pack show` and `pack generate` manage the task packs evals run.
- `eval` starts an eval in the cloud (`--runs`, `--limit`, `--dry-run`, `--wait`); `status` and `report` follow it.
- `ORCANAUT_TOKEN` and `ORCANAUT_ORG` for CI, with exit codes for the gate.
- Organization administration (members, API tokens, the GitHub connection, billing, new projects) is in Orcanaut Cloud, in the organization's settings (`https://cloud.orcanaut.com/<org>/settings`), not in the CLI.
