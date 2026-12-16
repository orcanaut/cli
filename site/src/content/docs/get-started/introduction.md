---
title: Introduction
description: What the Orcanaut CLI does and how an eval works.
---

**Evals for coding agents on your own repo: measure whether a change made your agent better or worse.**

The Orcanaut CLI is the command line client for Orcanaut Cloud. You push a new version of a skill; the cloud runs the agent with it and with the previous version on tasks from your repository, checks the work with your tests and lets a gate decide pass, fail or inconclusive. The CLI runs nothing on your machine: no Docker, no Python, no model keys.

## How an eval works

1. **A project per repository.** On the web you install the Orcanaut GitHub App on the repositories you pick and make one of them a project; `orcanaut project link` links an existing project to another repository. See [Projects and skills](/concepts/projects-and-skills/).
2. **Versions of a skill.** `orcanaut push` uploads a skill folder. Each new content is a new version; the same content is the same version.
3. **Task packs.** The cloud generates the tasks from the project's repository and checks each one. See [Task packs](/concepts/task-packs/).
4. **Evals in the cloud.** `orcanaut eval` runs the new version and its baseline on every task of the pack, 3 runs per task by default, in sandboxes. See [Evals](/concepts/evals/).
5. **Statistics, not vibes.** Success rate, pass^k, tokens and time, each with a confidence interval. See [Statistics](/concepts/statistics/).
6. **The gate.** Thresholds set on the project turn the numbers into PASS, FAIL or INCONCLUSIVE, with an exit code for CI. See [The gate](/concepts/gate/).
7. **The report.** `orcanaut report` prints the summary; the full report is on the web at `https://cloud.orcanaut.com`. See [Report card](/concepts/report-card/).

The Orcanaut CLI is open source (Apache-2.0).

Next: [Quickstart](/get-started/quickstart/).
