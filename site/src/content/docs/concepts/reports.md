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
- **[AI Skill Review](#ai-skill-review)**: what the change of the skill did to its rules. It never changes the Rules score or the gate.
- **[Task implementation quality](#task-implementation-quality)**: how well each version did the tasks. It never changes them either.
- **[Skill loaded](#skill-loaded)**, when the agent chose the skill by itself: in how many runs it loaded the skill.
- **What changed in the skill** lists changed files, starting with `SKILL.md`. Each row shows whether
  the file was added, changed or removed and how many lines were added and removed. The `SKILL.md` row
  also shows how many sections changed. Use **Show all** for longer lists and **Show the whole diff**
  to compare saved versions. When the report compares the same two rule lists, select the counts above
  the files to see the rules. Format checks and changes by section follow the table.

<a id="the-result"></a>

## The Rules score

How often the agent kept the rules that came up in the runs. Every tested rule counts the same: a rule kept in 21 of its 24 runs has 88%, and the score
is the average of the rules. The bar shows two parts, **Agent kept the rule** and **Agent broke the rule**.

- **Not tested** rules do not change the score. The list says why each has no result: it did not come up in any run, no run was read for it,
  its runs gave no clear result, every task tells the rule itself, or it is marked **Cannot be checked**. [Generate tasks](/concepts/tasks/#generate-tasks) to bring up more rules.
- **Cannot be checked** means that nothing in a run can show whether the rule was kept. AI does not read the runs for such a rule. Evals finished before 31 December 2026 keep their results.
- **Rules without a check of their own** are [read by AI](/concepts/where-ai/#reading-the-runs), and they count. Such a rule is marked **By AI**; open it to see the lines of each run.
- **A plugin** has one score for the rules of all its skills. The page of a skill has the score of that skill.
- **The first version** has only its score. The agent without the skill stands further down, for information.

### The change

The change is in points: 66% → 72% is +6.0 points. The change counts only rules that at least 3 tasks tested in both versions. With fewer, a single task could decide it.
So the change can differ from the difference of the two scores: a new rule changes the score of its version, but there is nothing to compare it with.

The table of rules says why a rule is not compared, for example **New in v4** or **Tested by 1 task, needs 3**.

### Older evals

Orcanaut counts an eval from before 30 December 2026 in the same way when you open it, so you can compare it with a newer one.
Its limits get no mark. When its rules were not stored, the page shows the number it stored then. Do not compare that number with a newer score.

## AI Skill Review

Beside the Rules score, an eval against a previous version says what the change of the skill did. The first version of a skill has no AI Skill Review.

- **The heading** says how many rules the change broke or helped. A rule counts when its difference is larger than chance gives.
- **Why the score changed** lists the changes of the skill's text that touch those rules, each with its rule. Open a rule to see its runs.
  For a rule that is new, you see how often each version kept it. When no rule got better or worse, the list is **What changed in the skill**.

AI Skill Review never changes the Rules score or the gate. See [where an eval uses AI](/concepts/where-ai/#ai-skill-review).

Evals from before 30 December 2026 keep their earlier review: which version AI preferred, by criterion, with a summary.

## Task implementation quality

Under the rules, an eval against a previous version says how well both versions did the tasks. AI compares each run of the new version with a run of the previous version
on the same task, on three criteria: **Does what the task asks**, **Safe change** and **No unrelated changes**.

- The number at each end of a bar says in how many pairs that version was better. Grey is no difference.
- **No difference** in place of the bar means that no pair differs.
- **Cannot tell** appears only when AI could not decide a pair.
- **Notes by task** has the reasons.

It never changes the Rules score or the gate, and it does not say which version is better as a whole. AI can be wrong, so read the notes before you act on a number.

It is paid from the eval budget. When that budget runs out, the eval pauses and keeps what is finished. Resume it with more budget and it goes on from there.
To leave it out, switch off **Task implementation quality** in Project settings (`aiSkillReview: false`). AI Skill Review stays.

## Skill loaded

When the agent chose the skill by itself, the report says in how many runs it loaded the skill. Both versions stand side by
side, the previous first. Example: `20 of 24 → 22 of 24 runs`.

For a plugin, each skill's page shows its use on its own tasks and on other skills' tasks. These numbers do not change the
Rules score.

## The numbers

- **Without the skill**: how often the same agent keeps the tested rules on the same tasks without the skill. Each rule
  has its own number, and can have a mark that says [what the skill does for it](/concepts/evals/#what-the-skill-does-for-a-rule).
- **Nothing to check**: rule checks in runs where the agent changed no file. They count as not kept. A check that only forbids does not count there, unless the agent took the forbidden step.
- **Not applicable**: the agent did work, and the check found nothing in it to read. These runs count neither as kept nor as
  broken, for either version. A rule that applied to no run is not tested.
- **Timed out**: a run has a time limit. One that reaches it gives no result for its rules, so it counts neither as kept nor as broken.
- **Not read**: AI does not read a rule with over 2,000 characters. Shorten its text.
  It also cannot read a rule of which the version has no words.

An eval from before 31 December 2026 read a run only for the rules of its task. It keeps its numbers, and a rule in it can say **No task** or **Did not apply in any run**.

In an eval from before 29 December 2026 the runs a rule did not apply to are in **Nothing to check** and count as not kept.

**No rule tested** in the place of the score means that no rule came up in a run: [generate tasks](/concepts/tasks/#generate-tasks). **Rules not read** means that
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
