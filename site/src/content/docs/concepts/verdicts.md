---
title: Verdicts
description: PASS, FAIL and INCONCLUSIVE, what each one means and what to do next.
---

Every finished eval ends with one verdict. It compares the version under test with the baseline,
task by task, with a confidence interval around every difference, and applies the project's
thresholds (the **gate**).

| Verdict | Means | Exit code of `orcanaut eval --wait` |
|---|---|---|
| **PASS** | The data rules out a drop larger than your thresholds allow (and the success rate meets the floor, if you set one) | 0 |
| **FAIL** | The new version is worse, and the drop is both statistically clear and larger than your thresholds allow; or it changed protected files | 1 |
| **INCONCLUSIVE** | Neither: the difference could be within or beyond your thresholds. There is not enough data to tell | 2 |

An eval can also end **invalid** (exit code 4): too many runs never reached the agent because of an
infrastructure problem, so there is nothing fair to judge. Such runs never count as failures of
the agent.

## What to do next

- **PASS**: ship the change.
- **FAIL**: read *Why* in the report and the tasks that got worse on the **Runs** tab; fix the
  skill and push again.
- **INCONCLUSIVE**: the change is small compared with the noise. Run more runs per task
  (`--runs 5`), add tasks to the pack (`packs.target`), or accept a larger drop in the thresholds if
  that is fine for you.

## The gate

The gate decides with the thresholds of the project (an organization's thresholds are defaults the
project overrides one by one). They are keys of the project settings:

| Key | Meaning |
|---|---|
| `thresholds.gate.success.maxDrop` | The largest acceptable drop in success rate, as a share (`0.05` = 5 percentage points) |
| `thresholds.gate.passHatK.maxDrop` | The same for reliability: the share of tasks where every run passed |
| `thresholds.gate.tokens.maxIncreasePct` | The largest acceptable increase in tokens, in percent |
| `thresholds.gate.floor.successRate` | The lowest acceptable success rate of the version under test (`0.6` = 60%) |
| `thresholds.gate.maxInfraErrorRate` | Above this share of infrastructure errors the eval is invalid (default `0.1`) |

The rules in order:

1. A run that changed protected files makes the eval **FAIL**.
2. Too many infrastructure errors make it **invalid**.
3. A success rate clearly below the floor is **FAIL**.
4. A metric that is clearly worse **and** worse by more than its threshold is **FAIL**.
5. When every metric rules out a drop larger than its threshold, it is **PASS**.
6. Otherwise it is **INCONCLUSIVE**.

Without any threshold there is nothing to decide on, and the report says so.
