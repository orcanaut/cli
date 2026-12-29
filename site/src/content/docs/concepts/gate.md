---
title: The gate
description: Set limits on the skill's rules, time and cost, require specific rules, and read the CI exit codes.
---

The gate decides whether CI should accept a change. `orcanaut eval --wait` prints the
verdict and the reasons that led to it. `orcanaut report` shows those reasons again.
The web app, the CLI and the API use the same words: **PASS**, **FAIL** and **INCONCLUSIVE**.
When no rule applies, the eval reports **NO GATE** and the command exits with `0`.

**A new project starts with one limit**: the Rules score may drop by at most 20% of the previous version's. With it, a new serious
[security finding](#a-new-serious-security-finding) fails the eval too. An admin can [change or remove it](#set-it).
Projects created before 27 December 2026 keep the settings they had.

## Limits on changes

Each comparison runs both sides on the same tasks. Read the numbers **previous → new**.
For a first version, the comparison is **without skill → v1**. The same agent runs the tasks
without the skill, so a first version can still be checked for a drop.

| Measure | Setting | What it checks |
|---|---|---|
| Rules score | `gate.rulesScore.maxDrop` | The share of the skill's rules that is tested and that the agent kept. Start with this one |
| Time per run | `gate.timePerRun.maxIncrease` | How much longer a run may take |
| Cost per run | `gate.costPerRun.maxIncrease` | How much more a run's model calls may cost at Orcanaut's LLM proxy |

Every limit is in **percent of the previous version's value**. With `20`, a score of 80% may drop to 64%; exactly 64% is still allowed.
A change from 50 seconds → 60 seconds is a 20% increase.

The gate accounts for chance: it uses the [confidence interval](/concepts/reports/#when-a-change-is-proven) of the change,
not only the measured value.

- A drop fails when it is larger than the limit and the drop is proven.
  The check passes when the runs rule out a drop larger than the limit.
  The score needs at least two tasks measured on both sides.
  It is inconclusive when the previous score is 0%, or when the full rule list of either version is not known.
  When no rule was checked in both versions, that check is inconclusive: add a task that checks one of the rules.
  It is also inconclusive when more than 10% of the rule checks did not run.
- Time and cost need at least five tasks measured on both sides. The check fails when the runs show
  an increase above the limit and passes when they rule one out.
- Otherwise the check is inconclusive. The reasons say what could not be measured or ruled out.

**PASS needs a Rules score limit, an older `rulesFollowed` limit or a [required rule](#required-rules).** Limits on time, cost and security alone can only fail an eval.

### How many tasks a limit needs

A small limit needs many tasks. These numbers are for the best case, when both versions keep every rule; when some
are broken you need more:

| `gate.rulesScore.maxDrop` | Tasks needed |
|---|---|
| `5` | about 75 |
| `10` | 38 |
| `20` | 18 |

Start with `20`: 20 is also the number of tasks your coding agent aims for. For a smaller limit, [add tasks](/guides/write-tasks-with-your-agent/) first.

With fewer tasks the gate can hardly be **Pass**. Orcanaut says so under the project's settings, in the estimate and at the
start of an eval, for example "A 5% limit needs about 75 tasks even when every run keeps every rule. This eval has 6." It is a
warning: the eval starts and the gate decides as before. Add tasks or allow a larger drop.

## The Rules score and the gate

The gate reads the [Rules score](/concepts/reports/#the-rules-score), the number at the top of an eval. A rule no task tests lowers it,
so the score can drop although the agent kept every tested rule.

Example: a skill has 10 rules, all tested, and the agent keeps 90% of the checks: the score is 90%. The next version adds 2 rules
without a task and is kept as before: the score is 75% (10 of 12 rules tested × 90%), a drop of 17%. Add tasks for the new rules to bring it back.

The AI Review never decides. In a plugin eval it compares the versions once, for the whole plugin.

Some rules no check can read. In the Verify phase, an AI model reads the runs for these rules (Check Rules Adherence).
Its **kept** and **broken** count in the Rules score like a rule check, so the gate reads them too. AI must name the lines of the run
its answer rests on. An answer without them, **n/a** and **cannot tell** do not count. AI never decides a rule that a check reads.

- **Every broken needs a second reading that agrees.** Otherwise the result is **cannot tell**.
- **Half of the runs must have a clear answer.** A rule counts as tested in a version when at least half of its planned runs are kept or broken.
  When that is so in only one of the two versions, the rule is left out of both, so the versions are compared on the same rules.
- **Too many missing readings make the gate INCONCLUSIVE**: more than 10% of the readings of a version.

AI has 5 to 15 minutes to read the runs, more when there are more of them. A run it did not reach
does not count, and the report says how many runs it read.

AI can be wrong. Open the rule in the report to see the lines. [Where an eval uses AI](/concepts/where-ai/) shows every place. This is on by default. Turn it off with `review.checkRulesAdherence: false`;
these rules then count as having no task.

## Required rules

Require a rule when even one verified violation must fail the check. Required rules belong to one
skill or plugin: open its page, choose **Settings** and **Add rule**, or run
`orcanaut skill settings set db-migrations gate.requiredRules R1,R4`. Every member can change them, and the
saved versions remain available through the API. Use the exact rule ID from the skill's report; for a plugin, from the whole plugin's report.
If two rows share an ID, that ID is ambiguous. The check looks at the new
version alone, so a violation can fail it even if the previous version did worse.

- **FAIL** if a checked run breaks the required rule.
- **INCONCLUSIVE** if the ID is missing or ambiguous, the rule was removed or cannot be tested,
  or some scored runs on the linked tasks lack evidence.
- The check passes only with evidence that every scored run on the linked tasks followed the rule.
- **A rule only AI can read** fails with one **broken** that a second reading confirmed. AI reads every run of a required rule twice, and an answer counts
  only when both readings agree. When fewer than half of the new runs have a clear answer, the check is **INCONCLUSIVE**.
- A run the rule [does not apply to](/concepts/reports/) counts neither way. When it applied to no new run, the check is **INCONCLUSIVE**.
- **A file that must stay as it is.** When a rule of the skill says so, a task can check it with [`file: unchanged`](/guides/task-format/#rule-checks).
  A run that changes the file breaks the rule.

A verified violation still fails a valid, completed eval when the sample is too small
for statistical comparisons. An inconclusive check does not cancel a failure.

## A new serious security finding

Every eval also runs the [security check](/security/#the-security-check) on the files of the new version and of
the previous one. `gate.security` says what a **new serious** finding does:

| Value | Meaning |
|---|---|
| `"fail"` | The gate is **Fail** (exit code `1`), with `security: 3 new serious findings` first in the reasons. This is the default once the project has any other gate rule, so a new project has it from the start. It can also be the only rule |
| `"report"` | The finding is only shown |

- A serious finding the previous version also had, a warning or a note never fails the gate.
- Without a previous version every finding is new.
- An admin can [accept a finding](/cloud/evals/#accept-a-serious-finding) with a reason. The gate is then decided again,
  and no run is repeated. A CI job that already ended keeps its exit code.
- When the check did not finish or read only a part of the files, the reasons say so and the other rules decide. If it
  is the only rule, the result is **Inconclusive**.
- In a project without gate rules nothing fails, and the eval page still shows the finding first.

## Broken evals

An eval is **invalid** (exit code `4`) when more than 10% of the
runs of either version, the new one or the one it is compared with, ended in an infrastructure error;
`gate.maxInfraErrorRate` sets another limit.

Two more limits are checked only when you set them, under `thresholds.analysis`:

| Key | Effect |
|---|---|
| `minTasks` | Too few tasks with scored runs on both sides make statistical checks inconclusive. A verified required rule violation still fails. Without gate rules this is only a warning |
| `maxArmImbalance` | A larger difference between the versions in the share of runs without an infrastructure error, in percentage points, makes the eval **invalid** |

`thresholds.analysis.maxInfraErrorRate` works as `gate.maxInfraErrorRate`; with both set the lower one applies.

## Set it

An admin opens the project's settings (the gear at the project in the top bar) and finds **Gate**. Switch on a limit for the
Rules score, cost per run or time per run and set its percent, and choose how to handle security findings. A limit of the
organization is on already; the project can set its own number over it.

You can also edit the settings as JSON or use
[`orcanaut project settings`](/reference/cli/). For example, to hold the rules and
limit slowdowns:

```json
{
  "gate": {
    "rulesScore": { "maxDrop": 20 },
    "timePerRun": { "maxIncrease": 20 }
  }
}
```

Check the file with `orcanaut project settings validate settings.json --offline`.

Settings apply one rule at a time. The project's `gate` overrides its older `thresholds.gate`,
which overrides the organization's settings. Omitted entries inherit their values.
`gate.maxInfraErrorRate` alone only sets the limit for an invalid eval.
An eval keeps the settings version it ran with.

### One place for the limits

The eval budget and the limits are the project's; every skill and plugin in it uses them. A skill or plugin has only its own
[required rules](#required-rules). A budget or a limit saved on a skill before 27 December 2026 no longer applies.

To tighten a limit for **one eval**, choose **Start eval → More options**. In the CLI, preview it with `orcanaut eval db-migrations --gate rulesScore=5 --dry-run`. Use `--budget` to override the budget. A looser limit is refused, for admins too.

**Eval details** on the eval's page says which limits it ran with. A later change never touches an eval that
already started. Once a skill has evals, only an admin moves it to another project.

### The older limit in points

`gate.rulesFollowed.maxDrop` limits the drop in **Kept, tested rules only**, in points, and ignores rules without a task. A project that has it keeps it:
its number is never turned into percent. To switch, choose **Use Rules score instead** in the project's settings and save, or run:

```sh
orcanaut project settings set gate.rulesScore.maxDrop 20
orcanaut project settings unset gate.rulesFollowed.maxDrop
```

With both set, both apply.

### In a report

`orcanaut report --json` returns the recorded thresholds under `verdict.thresholds.values.gate`
when present. A 20% drop appears as a share (`maxDrop: 0.2`), and a 20% time limit
as `timePerRun.maxIncreasePct: 20`. In **settings**, write `maxDrop: 20` and
`timePerRun.maxIncrease: 20`.

On plans with flexible runs, a skill trial (`--limit` with `--runs 1` or `--runs 2`) checks the setup.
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
