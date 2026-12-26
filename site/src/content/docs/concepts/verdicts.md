---
title: Verdicts
description: PASS, FAIL, INCONCLUSIVE and NO GATE, what each one means and what to do next.
---

Every finished eval ends with one verdict. It compares the version under test with the baseline,
task by task, with a confidence interval around every difference, and applies the project's
limits (the **gate**), first of all on how well the agent follows the skill's rules. It is the only rating of an eval: next to it stand the
[numbers](/concepts/reports/#the-numbers) that decided and their limits.

| Verdict | Means | Exit code of `orcanaut eval --wait` |
|---|---|---|
| **PASS** | Every rule you set was measured and proven: the data rules out a change larger than it allows (and the success rate meets the floor, if you set one) | 0 |
| **FAIL** | The new version clearly exceeds a limit, breaks a [required rule](/concepts/gate/#required-rules), changes protected files or fails the [security check](/concepts/gate/#a-new-serious-security-finding) | 1 |
| **INCONCLUSIVE** | Neither: at least one rule is not proven, or could not be measured. The reasons say which and why | 2 |
| **NO GATE** | No rules apply, including on a limited trial with fewer than 3 runs per task | 0 |

Orcanaut Cloud and the CLI show the same words; the column of an evals list is **GATE**. The verdict values in the API, the reports and JUnit are `pass`, `fail`, `inconclusive` and `no_gate`, with the same exit codes.

An eval can also end **invalid** (exit code 4): too many runs never reached the agent because of an
infrastructure problem, so there is nothing fair to judge. Such runs never count as failures of
the agent. A [paused](/concepts/evals/#paused-evals) eval did not finish measuring: its result is
partial and the exit code is 2, with or without gate rules.

## What to do next

- **PASS**: ship the change.
- **FAIL**: read which rule decided under the result and the **Scores**; fix the
  skill and push again. For a security finding, read the file and line it names first.
- **INCONCLUSIVE**: read the reason first. When a rule could not be measured (for example no tests for a required rule,
  or fewer than 5 tasks for cost or tokens), more runs do not help: add tasks, or remove the rule.
  Otherwise the change is small compared with the noise. Add tasks to the pack (`packs.target`; see
  [how many a limit needs](/concepts/gate/#how-many-tasks-a-limit-needs)), run more runs per task from 10 tasks on
  (`--runs 5`, on Team and Enterprise; a Developer eval always runs 3), or allow a larger change in the
  [gate](/concepts/gate/) if that is fine for you.
- **NO GATE**: a new project has a limit from the start, so this one's was removed, the project is older, or the eval was a
  trial. Read the measured change, and set [gate rules](/concepts/gate/#set-it) if CI should
  fail on a regression.

## When the skill was not used

If the new version did not use the skill (or, in a plugin's eval, any skill of the plugin) in any
of its runs, the eval says nothing about it, whatever the numbers. The reasons say so and name
every other skill the agent used, for example "The agent used commander-options from the repository in 6 of 9 runs.",
or "The agent used no skill." A skill comes "from the repository" when it is one of the tested repository's own, and
"from the same plugin" when the plugin has it. The report counts the runs; it does not say that one skill replaced
the other. Evals from before 23 December 2026 did not store it, so they say only that the skill was not used. Check the skill's description (the agent picks a skill by
it) and whether the tasks need the skill; more runs or tasks will not help.

- A result that would **PASS** is **INCONCLUSIVE** (exit code 2) with that reason first.
- **FAIL** stays **FAIL**: not being used is no excuse for a proven regression. The reason is a note.
- **NO GATE** keeps its measured change with the reason beside it.
- Used in only some runs: a note says in how many; the verdict does not change.

Runs whose trajectory could not be read are not counted, so they never make a skill "not used".

## The gate

The [gate](/concepts/gate/) checks the limits and required rules that apply to the target.
A completed trial with fewer than three runs per task returns **NO GATE**.
For a full evaluation with gate rules, the following checks decide the verdict.

1. A run that changed protected files makes the eval **FAIL**.
2. Too many infrastructure errors on either side make it **invalid**.
3. A verified violation of a required rule makes it **FAIL**, even if the sample is too small
   to compare rates. A failed statistical limit or security check also makes it **FAIL**.
4. When every applicable check passes, it is **PASS**.
5. Otherwise it is **INCONCLUSIVE**, with reasons for the checks that could not be proven.
