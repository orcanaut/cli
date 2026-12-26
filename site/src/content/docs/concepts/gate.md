---
title: The gate
description: Set limits on test results, time and cost, require specific rules, and read the CI exit codes.
---

The gate decides whether CI should accept a change. `orcanaut eval --wait` prints the
verdict and the reasons that led to it. `orcanaut report` shows those reasons again.
The web app, the CLI and the API use the same words: **PASS**, **FAIL** and **INCONCLUSIVE**.
When no rule applies, the eval reports **NO GATE** and the command exits with `0`.

## Limits on changes

Each comparison runs both sides on the same tasks. Read the numbers **previous → new**.
For a first version, the comparison is **without skill → v1**. The same agent runs the tasks
without the skill, so a first version can still be checked for a drop.

| Measure | Setting | What it checks |
|---|---|---|
| Success rate | `gate.success.maxDrop` | Runs passing every hidden test, including rule tests |
| Rules followed | `gate.rulesFollowed.maxDrop` | Checks of current rules that passed their tests |
| Task works | `gate.taskWorks.maxDrop` | Runs passing the task's own tests, excluding rule tests |
| Time per run | `gate.timePerRun.maxIncrease` | How much longer a run may take |
| Cost per run | `gate.costPerRun.maxIncrease` | How much more a run's model calls may cost at Orcanaut's LLM proxy |

Use **points** (0 to 100) for these drops. A change from 90% → 80% is a drop of 10 points.
Use a positive **percent** for increases. A change from 50 seconds → 60 seconds is a 20% increase.

The gate uses the [interval around the paired change](/concepts/reports/#how-wide-the-interval-is)
to account for uncertainty.

- A drop fails when it exceeds the limit and the stricter interval lies entirely below zero.
  The check passes when the lower end of the ordinary interval rules out a larger drop.
  Rules followed and Task works need at least two tasks measured on both sides.
  When no rule was checked, or more than 10% of the rule checks did not run, the Rules followed check is inconclusive.
  Without separate task test results, the success rate cannot stand in for Task works.
- Time and cost need at least five tasks measured on both sides. The check fails if
  the whole interval is above the limit and passes if its upper end is at or below it.
- Otherwise the check is inconclusive. The reasons say what could not be measured or ruled out.

To require a minimum success rate regardless of the comparison, set `gate.floor.successRate`.

### How many tasks a limit needs

A small limit needs many tasks. These numbers are for the best case, when every run of both versions passes; when some
runs fail you need more:

| `gate.success.maxDrop` | Tasks needed |
|---|---|
| `5` | about 75 |
| `10` | 38 |
| `20` | 18 |

Start with `20`: a new pack aims for 20 tasks. For a smaller limit, [add tasks](/guides/write-a-pack-with-your-agent/) first.

With fewer tasks the gate can hardly be **Pass**. Orcanaut says so under the project's settings, in the estimate and at the
start of an eval, for example "A 5 point limit needs about 75 tasks even when every run passes. This eval has 6." It is a
warning: the eval starts and the gate decides as before. Add tasks (`packs.target`) or allow a larger drop.

## Rules followed

A task can pass its own tests and break a rule. That run counts toward **Task works**,
counts against the **success rate**, and lowers **Rules followed** if the broken rule is current.
The optional AI rules check has its own setting, `review.gate.minConformance`.
Plugins skip that AI check. If it is the only rule, a plugin eval has **NO GATE**.

## Required rules

Require a rule when even one verified violation must fail the check. Required rules belong to one
skill or plugin: open its page, choose **Settings** and **Add rule**, or run
`orcanaut skill settings set db-migrations gate.requiredRules R1,R4`. Every member can change them, and the
history stays. Use the exact rule ID from the skill's report; for a plugin, from the whole plugin's report.
If two rows share an ID, that ID is ambiguous. The check looks at the new
version alone, so a violation can fail it even if the previous version did worse.

- **FAIL** if a checked run breaks the required rule.
- **INCONCLUSIVE** if the ID is missing or ambiguous, the rule was removed or cannot be tested,
  or some scored runs on the linked tasks lack evidence.
- The check passes only with evidence that every scored run on the linked tasks followed the rule.

A verified violation still fails a valid, completed eval when the sample is too small
for statistical comparisons. An inconclusive check does not cancel a failure.

## A new serious security finding

Every eval also runs the [security check](/security/#the-security-check) on the files of the new version and of
the previous one. `gate.security` says what a **new serious** finding does:

| Value | Meaning |
|---|---|
| `"fail"` | The gate is **Fail** (exit code `1`), with `security: 3 new serious findings` first in the reasons. This is the default once the project has any other gate rule. It can also be the only rule |
| `"report"` | The finding is only shown |

- A serious finding the previous version also had, a warning or a note never fails the gate.
- Without a previous version every finding is new.
- An admin can [accept a finding](/cloud/evals/#accept-a-serious-finding) with a reason. The gate is then decided again,
  and no run is repeated. A CI job that already ended keeps its exit code.
- When the check did not finish or read only a part of the files, the reasons say so and the other rules decide. If it
  is the only rule, the result is **Inconclusive**.
- In a project without gate rules nothing fails, and the eval page still shows the finding first.

## Broken evals

A run that changed protected files is always **Fail**. An eval is **invalid** (exit code `4`) when more than 10% of the
runs of either version, the new one or the one it is compared with, ended in an infrastructure error;
`gate.maxInfraErrorRate` sets another limit.

Two more limits are checked only when you set them, under `thresholds.analysis`:

| Key | Effect |
|---|---|
| `minTasks` | Too few tasks with scored runs on both sides make statistical checks inconclusive. A verified required rule violation still fails. Without gate rules this is only a warning |
| `maxArmImbalance` | A larger difference between the versions in the share of runs without an infrastructure error, in percentage points, makes the eval **invalid** |

`thresholds.analysis.maxInfraErrorRate` works as `gate.maxInfraErrorRate`; with both set the lower one applies.

## Set it

An admin opens the project's settings (the gear at the project in the top bar) and finds **Gate**. Set limits for Rules followed,
Task works and cost, and choose how to handle security findings.
Expand **Advanced limits** for time, success rate, reliability and tokens. Clear a limit
to inherit the value shown below it.

You can also edit the settings as JSON or use
[`orcanaut project settings`](/reference/cli/). For example, to protect task results and
limit slowdowns:

```json
{
  "gate": {
    "rulesFollowed": { "maxDrop": 10 },
    "taskWorks": { "maxDrop": 5 },
    "timePerRun": { "maxIncrease": 20 }
  }
}
```

Check the file with `orcanaut project settings validate settings.json --offline`.

Settings apply one rule at a time. The project's `gate` overrides its older `thresholds.gate`,
which overrides the organization's settings. Omitted entries inherit their values.
`gate.maxInfraErrorRate` alone only sets the limit for an invalid eval.
An eval keeps the settings version it ran with.

### Limits of one skill

A skill or plugin can have its own eval budget and limits, under **Settings** on its page or with
[`orcanaut skill settings`](/reference/cli/#orcanaut-skill-settings-set-skill-key-value). What it leaves out is the project's.

- **Limits**: every member can make a limit stricter than the project's. Only an admin can make it looser; their name then
  shows on the skill and in the result. When the project's limit becomes the stricter one, it applies.
- **Eval budget**: every member can set it, also above the project's.
- **One eval**: **Start eval → More options**, or `orcanaut eval --budget 12 --gate taskWorks=5`, sets a budget and stricter
  limits for that eval. A looser limit is refused, for admins too.
- A plugin's settings apply to its evals. The skills inside it have none of their own.

The result says where each value was set, under **Gate rules for this eval**. A later change never touches an eval that
already started. Once a skill has evals, only an admin moves it to another project.

### In a report

`orcanaut report --json` returns the recorded thresholds under `verdict.thresholds.values.gate`
when present. A 10 point drop appears as a share (`maxDrop: 0.1`), and a 20% time limit
as `timePerRun.maxIncreasePct: 20`. In **settings**, write `maxDrop: 10` and
`timePerRun.maxIncrease: 20`.

A limited trial (`--limit` with `--runs 1` or `--runs 2`) checks the setup.
A completed trial returns **NO GATE** even with configured rules. Pauses and
infrastructure failures keep their usual exit codes.

## Exit codes in CI

`orcanaut eval --wait` exits with the gate's result:

| Exit code | Means |
|---|---|
| `0` | Pass, or **NO GATE** for a trial or when no rules apply |
| `1` | Fail |
| `2` | Inconclusive, or the eval paused (with or without gate rules) |

Other codes are not about the gate: `3` something to fix on your side (settings, sign-in), `4` the
eval was invalid or the infrastructure failed. See [CI](/guides/ci/) and [Exit codes](/reference/cli/#exit-codes).
