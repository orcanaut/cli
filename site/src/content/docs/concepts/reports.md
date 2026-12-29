---
title: Read a result in Reports
prev:
  label: First skill eval
  link: /get-started/quickstart/
next:
  label: Gate a pull request
  link: /guides/ci/
description: What an eval's report shows, in Orcanaut Cloud, the terminal and as JSON.
---

Every finished eval has a report. It answers three questions: what was compared, what the verdict
is and why, and where the difference comes from.

A warning means the comparison may be unreliable. Open **Evidence** to see affected tasks and limitations.
The gate stays unchanged. After you correct the tasks, start a new eval. It runs the agent again and spends new credits.

## In Orcanaut Cloud

The eval page (`cloud.orcanaut.com/<org>/evals/<eval id>`) is one page. Under its header and
[phases](/cloud/evals/):

- **Result**: the [gate](/concepts/gate/) is the badge beside the title (**PASS**, **FAIL**, **INCONCLUSIVE** or **NO GATE**).
  Under it the [**Rules score**](#the-rules-score) of both versions, the previous first: a bar each and a table of its parts. A row opens the
  list of its rules.
  Then a small table with cost, time and steps per run. A skill whose rules could not be checked says so in the place of the number.
- **What decided**: marked where it stands, for example **gate limit −20% · broken** beside **Rules score**, on the row
  of cost or time or on a required rule. Click the badge to go there.
- **Warnings**, only when they happened: runs that changed files outside the task, broke other tests,
  or ended with an infrastructure error.
- **Rules**: each rule of the skill with the share of its checks that were kept, previous → new.
- **Run evidence**. Open a rule. Under **Runs where the agent followed the rule**, expand a task row if it has run data.
- **Plugins**. Open a skill in the plugin result. Compare its solo step, when measured, with its use in the whole plugin. See how often the agent used it on its own tasks and on other skills' tasks. Open **What loaded in the runs** when available to inspect skill selection. Read the plugin verdict. A solo regression can block PASS unless the full plugin rules out a regression on those tasks.
- **Eval details** (under the title): the gate rules this eval ran with and where each was set, the facts of the eval, its phases
  and **Where the time goes**: the mean per run of each version's sandbox setup, model time (the agent waiting for the LLM),
  tool time (the commands the agent ran, such as a build or the tests) and the checks.
- **AI Review**: a model compares each run of the new version with the same run of the other version, without knowing which is which,
  twice with the order swapped. You see the share of tasks where it preferred the new version, the same by
  criterion, a summary with the main differences, and the reasons for each pair. The criterion **Follows the skill**
  uses the rules of the new version. It never changes the gate. `orcanaut report` shows the same without the reasons. The first version
  of a skill is compared with the same agent **without skill**, and the report names that side so.
  It is paid from the eval budget, like everything else in the eval. When that budget runs out, the
  eval pauses. Its finished runs and AI answers are kept. Resume it with more budget and it goes on
  from there. Turn it off with the switch **AI Review** in Project settings or with `aiReview: false`; the eval page then leaves the section out,
  and AI still [reads the rules no check can read](/concepts/where-ai/). When an eval has no AI Review for another reason, the section says
  why in one line: no task with runs on both sides, the eval is paused, or the review failed (with its error).
- **[Skill usage](#skill-usage)**, under cost, time and steps: how often the agent used the skill when it should, and when it should not.
- **What changed in the skill** lists changed files, starting with `SKILL.md`. Each row shows whether
  the file was added, changed or removed and how many lines were added and removed. The `SKILL.md` row
  also shows how many sections changed. Use **Show all** for longer lists and **Show the whole diff**
  to compare saved versions. When the report compares the same two rule lists, select the counts above
  the files to see the rules. Format checks and changes by section follow the table.

<a id="the-result"></a>

## The Rules score

The part of the skill's rules that is tested and that the agent kept. Its parts make 100%:

| Part | What it means |
|---|---|
| Agent kept the rule | The score |
| Agent broke the rule | A task tests the rule and the agent did not keep it |
| Nothing to check | The agent changed no file. Shown only when it happened |
| No task tests the rule | [Add a task](/guides/write-tasks-with-your-agent/) for it |

Example: a skill has 10 rules a task can test, and 8 of them have one. The agent kept 90% of the checks. The score is 72%
(8 of 10 × 90%), the agent broke 8%, and no task tests 20%.

- Each version is measured against its own rules; the agent without the skill against the new version's.
- Rules no check can read are [read by AI](/concepts/where-ai/#reading-the-runs), and they count. Such a rule is marked **By AI**; open it to see the lines of each run.
  In an eval from before 29 December 2026 they do not count, so compare its score with a newer one with care.
- AI also reads up to 10 runs against rules a check already decided. **AI disagrees** marks a rule where the two differ:
  open it and see if the check is wrong. It never changes the score or the gate.
- Rules neither a check nor AI reads are left out.
- When not every rule of a version is known, as in an older eval, only the tested rules count, and their number stands beside the score.
- For a plugin it covers the rules of all its skills. A skill's own page has the score of that skill.

The gate reads its change against the previous version, in percent: see [The Rules score and the gate](/concepts/gate/#the-rules-score-and-the-gate).

## Skill usage

How often the agent used the skill, only from runs where it chose by itself. Both versions stand side by side, the previous first.

| Row | What it counts |
|---|---|
| Used when it should | Runs of tasks the skill is for: [boundary tasks](/concepts/tasks/#boundary-tasks) with rules, or every task when the eval let the agent choose |
| Used when it should not | Runs of boundary tasks without rules |

Example: `2 of 24 runs · 8%`. A row without such runs is left out. These numbers are information: they do not change the gate or the
verdict. For a plugin, each skill's page shows its use on its own tasks and on other skills' tasks.

## The numbers

The [gate](/concepts/gate/) is the only rating of an eval. The numbers behind it are means over the tasks, with the
change paired by task.

- **Kept, tested rules only**: of all checks of the new version's rules, the share its runs passed. It stands
  at the top of the list of rules. Only the [older limit in points](/concepts/gate/#the-older-limit-in-points) reads it. All current rules count; the report says how many are the same as before, changed and new, and whether a gain also
  holds on the ones that did not change.
- **Without the skill**: how often the same agent keeps the tested rules on the same tasks without the skill. A rule it always
  keeps is marked **kept without it too**: the eval guards it, but it does not show what the skill adds.
- **Nothing to check**: rule checks in runs where the agent changed no file. In the score they
  have a row of their own. The gate counts them as not kept.
- **Not applicable**: the agent did work, and the check found nothing in it to read. These runs count neither as kept nor as
  broken, for either version. A rule that applied to no run is not tested.
- **Timed out**: a run has a time limit. One that reaches it gives no result for its rules, so it counts neither as kept nor as broken,
  and a [required rule](/concepts/gate/#required-rules) without a violation is then **INCONCLUSIVE**.
- **Not read**: AI does not read a rule with over 2,000 characters. Shorten its text.
  It also cannot read a rule when the task no longer matches it. Update the task.

In an eval from before 29 December 2026 the runs a rule did not apply to are in **Nothing to check** and count as not kept.

The [verdict](/concepts/verdicts/) decides the exit code of `orcanaut eval --wait`.
The [gate](/concepts/gate/) can check the tested rules, time, cost and individual required rules.

An eval from before 27 December 2026 that checked no rule shows no Rules score. Its gate stays as it was.

### When a change is proven

Next to a change the report shows its 95% confidence interval: how far the real change can be from the measured one. For
example, +10 points with an interval of −3 to +23 can still mean no change at all. A change is proven when its interval
leaves out 0. Where chance could mislead more easily, Orcanaut asks for stronger proof, and the report says so. The change and
its interval are enough to read most rows; these words stand beside them where they are not:

| The report says | It means | What to do |
|---|---|---|
| **not proven** | The interval leaves out 0, but this number needs stronger proof; the reason stands beside it | See below |
| *numbers read side by side need stronger proof* | Several numbers are read together, so one of them could look changed by chance | Add tasks |
| *1 run per task needs stronger proof* | One run per task on a few tasks is too little to trust | Run the eval again with 3 runs per task |
| **needs 1 more task** | Too few tasks were measured in both versions. A rate or a rule needs at least 2, cost, time and steps at least 5 | Add tasks |

**Tasks help most.** Aim for 20 tasks, and see [how many a limit needs](/concepts/gate/#how-many-tasks-a-limit-needs). With fewer
than 10 tasks, more runs per task hardly help; from 10 tasks on they do too. A finished report keeps the numbers it was
written with.

## In the terminal

```sh
orcanaut report db-migrations          # the latest finished eval of the skill
orcanaut report db-migrations v3       # of that version
orcanaut report --eval <id> --json     # the whole report as JSON
```

The text form starts with the [security check](/security/#the-security-check), then the verdict with its reasons and the two numbers, then where the runs' time went (per
version and per run). The JSON has the schema `orcanaut.report/v1`, the same document Orcanaut
Cloud draws; the two numbers are in `conclusion`, the time split is in `time.byVersion.<version>.split` and in each run's `time`.

## Statistics

Orcanaut never compares single runs. It compares per task, over several runs, and shows a 95% confidence interval with each
difference. A small change on a few tasks is therefore often [INCONCLUSIVE](/concepts/verdicts/):
[add tasks](#when-a-change-is-proven) to find out.

## History

The **Evals** page lists every eval with its gate badge (column **GATE**: PASS, FAIL, INCONCLUSIVE or NO GATE, or the status of an eval without a verdict); **Home** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
