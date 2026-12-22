---
title: Verdicts
description: PASS, FAIL, INCONCLUSIVE and NO GATE, what each one means and what to do next.
---

Every finished eval ends with one verdict. It compares the version under test with the baseline,
task by task, with a confidence interval around every difference, and applies the project's
thresholds (the **gate**).

| Verdict | Means | Exit code of `orcanaut eval --wait` |
|---|---|---|
| **PASS** | The data rules out a drop larger than your thresholds allow (and the success rate meets the floor, if you set one) | 0 |
| **FAIL** | The new version is worse, and the drop is both statistically clear and larger than your thresholds allow; or it changed protected files | 1 |
| **INCONCLUSIVE** | Neither: the difference could be within or beyond your thresholds. There is not enough data to tell | 2 |
| **NO GATE** | The project has no gate rules: the result is measured, and nothing passes or fails | 0 |

An eval can also end **invalid** (exit code 4): too many runs never reached the agent because of an
infrastructure problem, so there is nothing fair to judge. Such runs never count as failures of
the agent. A [paused](/concepts/evals/#paused-evals) eval did not finish measuring: its result is
partial and the exit code is 2, with or without gate rules.

## What to do next

- **PASS**: ship the change.
- **FAIL**: read which rule decided under the success rate and the **Scores**; fix the
  skill and push again.
- **INCONCLUSIVE**: the change is small compared with the noise. Run more runs per task
  (`--runs 5`), add tasks to the pack (`packs.target`), or allow a larger change in the
  [gate](/concepts/gate/) if that is fine for you.
- **NO GATE**: read the measured change, and set [gate rules](/concepts/gate/#set-it) if CI should
  fail on a regression.

## The gate

The verdict comes from the project's [gate](/concepts/gate/): success rate may drop by at most N
points, cost per run may grow by at most N %. Without gate rules the verdict is **NO GATE**, also
for older evals that ran without them. With gate rules, in order:

1. A run that changed protected files makes the eval **FAIL**.
2. Too many infrastructure errors make it **invalid**.
3. A rule that is clearly broken (the whole interval past its limit) is **FAIL**.
4. When every rule rules out a change past its limit, it is **PASS**.
5. Otherwise it is **INCONCLUSIVE**.
