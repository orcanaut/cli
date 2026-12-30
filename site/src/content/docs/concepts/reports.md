---
title: Read a result in Reports
prev:
  label: First skill eval
  link: /get-started/quickstart/
next:
  label: CI and GitHub Actions
  link: /guides/ci/
description: What an eval's report shows, in Orcanaut Cloud, the terminal and as JSON.
---

Every finished eval has a report. It says how well the agent followed the rules of each version, what changed and which rules changed it.

A warning means the comparison may be unreliable. Open **Evidence** to see affected tasks and limitations.
After you correct the tasks, start a new eval. It runs the agent again and spends new credits.

## In Orcanaut Cloud

The eval page (`cloud.orcanaut.com/<org>/evals/<eval id>`) is one page. Under its header and
[phases](/cloud/evals/):

- **[Rules score](#the-rules-score)**: how often the agent kept the rules of each version, the previous first, and the change between them.
  The [gate](/concepts/gate/) is the badge at its end. Under it stand the rules that changed, the largest change first, with the runs that kept them.
  **Not tested** opens the list of the rules without a result.
- **Cost, time and steps per run**, with their change.
- **Warnings**, only when they happened: runs that changed files outside the task, broke other tests,
  or ended with an infrastructure error.
- **Run evidence**. Open a rule. Under **Runs where the agent followed the rule**, expand a task row if it has run data.
- **Plugins**. Open a skill in the plugin result. Compare its solo step, when measured, with its use in the whole plugin. See how often the agent used it on its own tasks and on other skills' tasks. Open **What loaded in the runs** when available to inspect skill selection.
- **Eval details** (under the title): the limits this eval ran with and where each was set, the facts of the eval and its phases.
- **AI Skill Review**: a model compares each run of the new version with the same run of the other version, without knowing which is which,
  twice with the order swapped. It answers each criterion on its own, and correctness and safety decide first which version it prefers.
  You see the share of tasks where it preferred the new version, the same by
  criterion, a summary with the main differences, and the reasons for each pair. **No difference** means that no criterion favors a version,
  **cannot tell** that the two answers disagree or AI is not sure, and **not compared** that one of the runs is missing. When AI cannot tell in more than
  a third of the pairs, no version is called better. In evals from before 30 December 2026, no difference also counts the pairs where the answers disagree. The criterion **Follows the skill**
  holds each version to its own rules; in evals from before 30 December 2026, both to the rules of the new version. It never changes the Rules score or the gate. `orcanaut report` shows the same without the reasons. The first version
  of a skill is compared with the same agent **without skill**, and the report names that side so.
  It is paid from the eval budget, like everything else in the eval. When that budget runs out, the
  eval pauses. Its finished runs and AI answers are kept. Resume it with more budget and it goes on
  from there. Turn it off with the switch **AI Skill Review** in Project settings or with `aiReview: false`; the eval page then leaves the section out,
  and AI still [reads the rules no check can read](/concepts/where-ai/). When an eval has no AI Skill Review for another reason, the section says
  why in one line: no task with runs on both sides, the eval is paused, or the review failed (with its error).
- **[Skill loaded](#skill-loaded)**, when the agent chose the skill by itself: in how many runs it loaded the skill.
- **What changed in the skill** lists changed files, starting with `SKILL.md`. Each row shows whether
  the file was added, changed or removed and how many lines were added and removed. The `SKILL.md` row
  also shows how many sections changed. Use **Show all** for longer lists and **Show the whole diff**
  to compare saved versions. When the report compares the same two rule lists, select the counts above
  the files to see the rules. Format checks and changes by section follow the table.

<a id="the-result"></a>

## The Rules score

How often the agent kept the rules a task tested. Every tested rule counts the same: a rule kept in 21 of its 24 runs has 88%, and the score
is the average of the rules. The bar shows two parts, **Agent kept the rule** and **Agent broke the rule**.

- **Not tested** rules do not change the score. The list says why each has no result: no task tests it, its tasks did not run, it did not apply in any run,
  its runs gave no clear result, or it cannot be checked. [Generate tasks](/concepts/tasks/#generate-tasks) to test more rules.
- **Rules no check can read** are [read by AI](/concepts/where-ai/#reading-the-runs), and they count. Such a rule is marked **By AI**; open it to see the lines of each run.
- **A plugin** has one score for the rules of all its skills. The page of a skill has the score of that skill.
- **The first version** has only its score. The agent without the skill stands further down, for information.

### The change

The change is in points: 66% → 72% is +6.0 points. The change counts only rules that at least 3 tasks tested in both versions. With fewer, a single task could decide it.
So the change can differ from the difference of the two scores: a new rule changes the score of its version, but there is nothing to compare it with.

The table of rules says why a rule is not compared, for example **New in v4** or **Tested by 1 task, needs 3**.

### Older evals

Orcanaut counts an eval from before 30 December 2026 in the same way when you open it, so you can compare it with a newer one.
Its limits get no mark. When its rules were not stored, the page shows the number it stored then. Do not compare that number with a newer score.

## Skill loaded

When the agent chose the skill by itself, the report says in how many runs it loaded the skill. Both versions stand side by
side, the previous first. Example: `20 of 24 → 22 of 24 runs`.

For a plugin, each skill's page shows its use on its own tasks and on other skills' tasks. These numbers do not change the
Rules score.

## The numbers

- **Without the skill**: how often the same agent keeps the tested rules on the same tasks without the skill. A rule it always
  keeps is marked **kept without it too**: the eval guards it, but it does not show what the skill adds.
- **Nothing to check**: rule checks in runs where the agent changed no file. They count as not kept. A check that only forbids does not count there, unless the agent took the forbidden step.
- **Not applicable**: the agent did work, and the check found nothing in it to read. These runs count neither as kept nor as
  broken, for either version. A rule that applied to no run is not tested.
- **Timed out**: a run has a time limit. One that reaches it gives no result for its rules, so it counts neither as kept nor as broken.
- **Not read**: AI does not read a rule with over 2,000 characters. Shorten its text.
  It also cannot read a rule when the task no longer matches it. Update the task.

In an eval from before 29 December 2026 the runs a rule did not apply to are in **Nothing to check** and count as not kept.

**No rule tested** in the place of the score means that no task tested a rule: [generate tasks](/concepts/tasks/#generate-tasks). **Rules not read** means that
the rules of the version are not known: open the page of the version and choose **Extract Rules**.

### When a change is proven

A few runs can differ by chance. Orcanaut calls a change **proven** when chance is an unlikely reason for it. It compares the versions task by task, never single runs.

- **Proven better** is green and **proven worse** is red. A change that is **not proven** is grey: it can be real, but these runs do not show it.
- The change always stands there when at least one rule was compared, also a grey one.

**Tasks help most.** Aim for 20 tasks, and test each rule in at least 3 of them. With fewer
than 10 tasks, more runs per task hardly help; from 10 tasks on they do too.

## In the terminal

```sh
orcanaut report db-migrations          # the latest finished eval of the skill
orcanaut report db-migrations v3       # of that version
orcanaut report --eval <id> --json     # the whole report as JSON
```

The text form starts with the [security check](/security/#the-security-check), then the Rules score with its change, the gate and cost, time and steps per run, then the rules and where the runs' time went (per
version and per run). The JSON has the schema `orcanaut.report/v1`, the same document Orcanaut
Cloud draws; the score and its change are in `result`, the marks of the limits in `limits`, the time split is in `time.byVersion.<version>.split` and in each run's `time`.

## History

The **Evals** page lists every eval with its Rules score, the change and the gate badge, or how the eval stands (Running, Queued, Paused, Canceled, Could not measure); **Home** shows evals and spend
over time. How long reports are kept depends on the [plan](/plans/).
