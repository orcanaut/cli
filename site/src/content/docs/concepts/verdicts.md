---
title: Verdicts
description: PASS, FAIL, INCONCLUSIVE and NO GATE, what each one means and what to do next.
---

Every finished eval ends with one verdict. It compares the version under test with the baseline,
task by task, with a confidence interval around every difference, and applies the project's
thresholds (the **gate**). Whether the new version is better or worse is the report's
[result](/concepts/reports/#the-result), a separate reading with no effect on the exit code.

| Verdict | Means | Exit code of `orcanaut eval --wait` |
|---|---|---|
| **PASS** | The data rules out a drop larger than your thresholds allow (and the success rate meets the floor, if you set one) | 0 |
| **FAIL** | The new version is worse, and the drop is both statistically clear and larger than your thresholds allow; or it changed protected files; or it has a new serious [security finding](/concepts/gate/#a-new-serious-security-finding) | 1 |
| **INCONCLUSIVE** | Neither: the difference could be within or beyond your thresholds. There is not enough data to tell | 2 |
| **NO GATE** | The project has no gate rules: the result is measured, and nothing passes or fails | 0 |

In Orcanaut Cloud the badge of **PASS** reads **SUCCESS**; the column of an evals list is **GATE**. The verdict values in the API, the reports, JUnit and the CLI stay `pass`, `fail`, `inconclusive` and `no_gate`, with the same exit codes.

An eval can also end **invalid** (exit code 4): too many runs never reached the agent because of an
infrastructure problem, so there is nothing fair to judge. Such runs never count as failures of
the agent. A [paused](/concepts/evals/#paused-evals) eval did not finish measuring: its result is
partial and the exit code is 2, with or without gate rules.

## What to do next

- **PASS**: ship the change.
- **FAIL**: read which rule decided under the result and the **Scores**; fix the
  skill and push again. For a security finding, read the file and line it names first.
- **INCONCLUSIVE**: the change is small compared with the noise. Run more runs per task
  (`--runs 5`), add tasks to the pack (`packs.target`), or allow a larger change in the
  [gate](/concepts/gate/) if that is fine for you.
- **NO GATE**: read the measured change, and set [gate rules](/concepts/gate/#set-it) if CI should
  fail on a regression.

## When the skill was not used

If the new version did not use the skill (or, in a plugin's eval, any skill of the plugin) in any
of its runs, the eval says nothing about it, whatever the numbers. The reasons say so and name the
skill the agent called instead, if any. Check the skill's description (the agent picks a skill by
it) and whether the tasks need the skill; more runs or tasks will not help.

- A result that would **PASS** is **INCONCLUSIVE** (exit code 2) with that reason first.
- **FAIL** stays **FAIL**: not being used is no excuse for a proven regression. The reason is a note.
- **NO GATE** keeps its measured change with the reason beside it.
- Used in only some runs: a note says in how many; the verdict does not change.

Runs whose trajectory could not be read are not counted, so they never make a skill "not used";
neither does a harness that does not record skill use (Codex). `orcanaut report` prints the same
line for an eval from before 23 Dec 2026 as `Not used: …`; its stored verdict stays as it was.

## The gate

The verdict comes from the project's [gate](/concepts/gate/): success rate may drop by at most N
points, cost per run may grow by at most N %. Without gate rules the verdict is **NO GATE**, also
for older evals that ran without them. With gate rules, in order:

1. A run that changed protected files makes the eval **FAIL**.
2. Too many infrastructure errors make it **invalid**.
3. A rule that is clearly broken (the whole interval past its limit) is **FAIL**.
4. When every rule rules out a change past its limit, it is **PASS**.
5. Otherwise it is **INCONCLUSIVE**.
