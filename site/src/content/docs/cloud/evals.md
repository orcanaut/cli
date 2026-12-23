---
title: Evals page
description: Every eval, its live progress, verdict and report.
---

**Evals** lists every eval of the organization, newest first, with versions, project and the gate's
verdict, or the status of an eval that has none. Filter by status, project and skill; **Previous** and **Next** turn the pages.

## An eval's page

One page, top to bottom:

- **Header**: the versions compared ("db-migrations v2 → v3"), **Run again** (the same versions, task
  limit and runs on the project's current settings; it asks first, because it starts a paid eval),
  **Open in GitHub** (the commit it ran on) and **Cancel eval** while it runs. Under the title one
  line: when it started, how long it took and what it spent, with **Details** at its end. Details opens
  **Eval details**: project, agent and model, tasks × runs × versions, commit, task pack (and whether this
  eval made it), settings version, where it was started (Orcanaut Cloud, CLI or CI), the exit code for CI, what it
  spent of its budget, and **Where the time goes** (see [Reports](/concepts/reports/)).
- **Phases**: Task pack, Prepare, Run agents, Verify, Verdict, each with its status, what happened,
  and duration · cost. While the eval runs a line under them says what happens now; if the live
  connection drops, **Reconnect**. A paused eval (its LLM budget ran out) has **Continue** here, with what it spent of its budget.
- **Security**: what the [security check](/security/#the-security-check) found in the files. A new serious finding is a red
  block with the file and line; anything else is one line. The link opens the **Security** page with every
  finding, which version has it, what was checked and what the skill's scripts did in the recorded
  runs.
- **Result**: two numbers, rules followed and task works, with the change in points and its interval (see
  [The result](/concepts/reports/#the-result)). Color only marks a proven change. Under it the
  [gate](/concepts/gate/): **YOUR GATE** with **Success**, **Fail** or **Inconclusive** and the rule that decided;
  or **NO GATE** when the project has no gate rules, with a link to set them.
- **Scores**, **AI review** (how the review works is behind the **?** next to its heading; it does not
  change the gate), **Runs by task**, **Skill usage**, **Rules** and, last, **What changed in the skill**.
  See [Reports](/concepts/reports/).

A section without data is left out, so a running eval shows the header and phases only. An eval
that failed or was canceled shows its reasons under **Verdict**.

`orcanaut eval` and `orcanaut report` print the link to this page.

## Accept a serious finding

A serious finding can be meant to be there, for example in a test file. On the eval's **Security** page an admin
chooses **Accept** and gives a reason. The finding stays on the page with who accepted it, when and why, and it no longer
fails the [gate](/concepts/gate/#a-new-serious-security-finding).

- It covers that one finding while its file stays the same. When the file changes, the finding is open again.
- The gate of the skill's finished evals with this finding is decided again from their stored results. No run is
  repeated and nothing is charged.
- **Withdraw** opens it again. Both are in the organization's history.

Members cannot accept a finding, and an [API token](/cloud/api-tokens/) never can, so a CI job cannot approve itself.
