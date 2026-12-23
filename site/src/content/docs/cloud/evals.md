---
title: Evals page
description: Every eval, its live progress, verdict and report.
---

**Evals** lists every eval of the organization, newest first, with versions, project, status and
verdict. Filter by status, project and skill; **Show older** pages back.

## An eval's page

One page, top to bottom:

- **Header**: the versions compared ("db-migrations v2 → v3"), **Run again** (the same versions, task
  limit and runs on the project's current settings; it asks first, because it starts a paid eval),
  **Open in GitHub** (the commit it ran on) and **Cancel eval** while it runs. Under the title:
  project, agent and model, tasks × runs × versions, commit, task pack (and whether this eval made
  it), settings version, when and where it was started (Orcanaut Cloud, CLI or CI), how long it took and what it
  spent of its budget.
- **Phases**: Task pack, Prepare, Run agents, Verify, Verdict, each with its status, what happened,
  and duration · cost. While the eval runs a line under them says what happens now; if the live
  connection drops, **Reconnect**. A paused eval (its LLM budget ran out) has **Continue** here.
- **Result**: is the new version better, worse, not worse, or can the runs not tell, why, and the two numbers behind it:
  rules followed and task works, with the change in points (see [The result](/concepts/reports/#the-result)).
  Color only marks a proven change. Under it the [gate](/concepts/gate/): **YOUR GATE · Passed** or
  **Not passed**, the rule that decided and the CI exit code; or **NO GATE** when the project has no
  gate rules, with a link to set them.
- **Scores**, **AI review**, **Skill usage** and **What changed in the skill**. See
  [Reports](/concepts/reports/).

A section without data is left out, so a running eval shows the header and phases only. An eval
that failed or was canceled shows its reasons under **Verdict**.

`orcanaut eval` and `orcanaut report` print the link to this page.
