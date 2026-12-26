---
title: Evals page
description: Start evals; every eval, its live progress, result and report.
---

**Evals** lists every eval of the organization, newest first, with versions, project, its result (**Pass**, **Fail**,
**Inconclusive**, **No gate** or **Error**) or, while it is not finished, its status. The numbers are on the eval's page. Filter by gate, project and skill; **Previous** and **Next** turn the pages.

## Start an eval

**Start eval** asks for the skill or plugin, its version, the baseline (a version, the previous one or no skill) and
optionally a task limit for a trial, and says the expected cost before you start. Coming from a skill's page, that
skill and its newest version are already chosen. **More options** has a budget and stricter limits for this eval.
When an eval cannot start, the dialog says why, for example that the skill has no tasks yet.

## An eval's page

One page, top to bottom:

- **Header**: the versions compared ("db-migrations v2 → v3") with the result as a badge, **Run again** (the same
  versions, task limit and runs on the project's current settings; it asks first, because it starts a paid eval),
  **Open in GitHub** (the commit it ran on) and **Cancel** while it runs. Under the title one line: when it started,
  how long it took and what it spent, with **Details** at its end. Details has the gate rules this eval ran with and
  where each was set, the project, agent, tasks, commit, task
  set (and whether this eval made it), settings version, where it was started (Orcanaut Cloud, CLI or CI), the exit
  code for CI, what it spent of its budget, how the skill started, the phases and **Where the time goes** (see
  [Reports](/concepts/reports/)).
- **Phases**, while the eval runs or when it stopped: Tasks, Prepare, Run agents, Verify, Verdict, each with its
  status, what happened, and duration · cost. If the live connection drops, **Reconnect**. A finished eval has its
  phases in Details.
- **When it did not finish**: an eval that failed says why in one line and gives the next step, for example the setting
  to change; the full error is folded under it. When the cause was ours, it says so. A paused eval (its LLM budget ran
  out) says how many runs are done, which are kept and paid for, and has **Continue** with the budget for the rest.
- **Result**: the [gate](/concepts/gate/) is the badge beside the title: **PASS**, **FAIL**, **INCONCLUSIVE**, or **NO GATE**
  when the project has no gate rules, with a link to set them. What decided is marked at its number, rule or finding;
  click the badge to go there. Then the [**Rules score**](/concepts/reports/#the-rules-score) of both versions, the previous first, with a bar
  and a table of its parts, and cost, time and steps per run (see [The numbers](/concepts/reports/#the-numbers)). Color only marks a
  proven change or what decided the gate. The last row is what the
  [security check](/security/#the-security-check) found in the files. A new serious finding is a red block above the
  result instead, with the file and line. Both lead to the **Security** page with every finding, which version has it,
  what was checked and what the skill's scripts did in the recorded runs.
- **Rules**, **Runs by task** (with **Task works**: whether the task's own tests passed), **AI review** (it does not
  change the gate), **Skill usage** and, last, **What changed in the skill**.
  See [Reports](/concepts/reports/).

A section without data is left out, so a running eval shows the header and phases only.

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
