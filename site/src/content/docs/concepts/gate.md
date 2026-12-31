---
title: The gate
description: Your project's limits for the Rules score, cost and time per run. They inform and stop nothing.
---

The gate is your project's limits for the [Rules score](/concepts/reports/#the-rules-score), cost and time per run. It informs and stops
nothing: an eval that passed a limit still finishes, and `orcanaut eval --wait` still exits with 0.

| Limit | Setting | What it says |
|---|---|---|
| Rules score | `gate.rulesScore.maxDropPoints` | How many points the score may drop. With `10`, 80% may drop to 70% |
| Cost per run | `gate.costPerRun.maxIncrease` | How much more a run may cost, in percent. With `20`, a run may cost a fifth more |
| Time per run | `gate.timePerRun.maxIncrease` | How much longer a run may take, in percent |

A new project starts with one limit: the Rules score may drop by at most 10 points.

## PASS and FAIL

Each limit compares the change the eval shows with your number. Exactly at the limit is **PASS**. **FAIL** means that a limit was passed;
one is enough for the whole gate.

- On the eval's page the badge stands after the title, because it judges the whole eval. Beside **FAIL** stand the limits that were broken, for example "Cost per run". Click the badge to see each limit. The lists of skills, plugins and evals show the same badge.
- `orcanaut report` prints it in one line, with the limits under it:

```text
Rules score: 99% → 60%, −39.2 points, proven worse
Gate: FAIL
  Rules score: −39.2 points, limit −10 points, FAIL
  Cost per run: −3%, limit +20%, PASS
```

A project without limits has **NO GATE** on the eval's page and `Gate: no limits set` in the CLI.

A limit gives no mark when there is nothing to compare: a first version, no rule tested in one of the versions, or an eval that is not finished.

The limit for the Rules score reads the [change of the score](/concepts/reports/#the-change), with new and removed rules in it. So a new rule that the agent often breaks can turn the gate to FAIL.

The gate reads the change as it was measured. It does not ask whether the change is [proven](/concepts/reports/#when-a-change-is-proven); that
stands beside the score. A FAIL beside a change that is not proven says: look at it, and add tasks to know more.

[Security findings](/security/#the-security-check) are not a part of the gate. The eval's page and `orcanaut report` show them on their own.

## Set it

An admin opens the project's settings (the gear at the project in the top bar) and finds **Gate**. Switch on a limit and set its number.
A limit of the organization is on already; the project can set its own number over it.

Every skill and plugin of the project uses the same limits. An eval keeps the limits it started with: a later change never touches it.
An eval that ran with a limit of the Rules score in percent, from before 30 December 2026, gets no mark for it.

## In CI

The result of an eval never fails a job. `orcanaut eval --wait` exits with 0 when the eval finished, and with an error only when it could not
measure or did not finish. See [Exit codes](/reference/cli/#exit-codes) and [CI](/guides/ci/).
