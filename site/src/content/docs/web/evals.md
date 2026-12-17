---
title: Evals page
description: Every eval, its live progress, verdict and report.
---

**Evals** lists every eval of the organization, newest first, with versions, project, status and
verdict. Filter by status, project and skill; **Show older** pages back.

## An eval's page

- **Facts**: project, settings version, commit, the task pack (and whether this eval made it),
  runs per task, budget and spend.
- **Phases**: Task pack, Prepare, Run agents, Verify, Verdict, each with its status, time and cost.
  They update live while the eval runs; if the live connection drops, **Reconnect**.
- **Cancel eval** while it runs.
- When it ends: the [verdict](/concepts/verdicts/) next to the title and the exit code the CLI
  would return.
- When it is done: the **Report** and **Runs** tabs. See [Reports](/concepts/reports/).

`orcanaut eval` and `orcanaut report` print the link to this page.
