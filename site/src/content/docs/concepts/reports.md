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
  **Not tested** opens the list of the rules without a result.
- **The [gate](/concepts/gate/)** is the badge after the title of the eval.
- **Metrics**: cost, time and steps per run with their change, and Security, under the score in the same card.
- **[Rules](#the-list-of-rules)**: every rule with its result in each version.
- **Warnings**, only when they happened: runs that changed files outside the task, broke other tests,
  or ended with an infrastructure error.
- **Run evidence**. Open a rule. Under **Runs where the agent followed the rule**, expand a task row if it has run data.
- **NO CHANGES** beside a task: the agent changed no file in at least half of the finished runs of both versions, with at least two in each. The work may already be done
  in your repository. It is information only and changes no number.
- **Plugins**. Open a skill in the plugin result. Compare its solo step, when measured, with its use in the whole plugin. See how often the agent used it on its own tasks and on other skills' tasks. Open **What loaded in the runs** when available to inspect skill selection.
- **Eval details** (under the title): the limits this eval ran with and where each was set, the facts of the eval and its phases.
- **[Skill loaded](#skill-loaded)**, when the agent chose the skill by itself: in how many runs it loaded the skill.
- **[What changed in the skill](#what-changed-in-the-skill)** shows the changed lines that touch a rule. Under them it lists changed files, starting with `SKILL.md`. Each row shows whether
  the file was added, changed or removed and how many lines were added and removed. The `SKILL.md` row
  also shows how many sections changed. Use **Show all** for longer lists and **Show the whole diff**
  to compare saved versions. When the report compares the same two rule lists, select the counts above
  the files to see the rules. Format checks and changes by section follow the table.

<a id="the-result"></a>

## The Rules score

How often the agent kept the rules. Every rule counts the same: a rule kept in 21 of its 24 runs has 88%, and the score is the average of the rules.
The score counts the rules that at least 3 tasks tested in both versions. The large number is the new version, with its change beside it. The bar shows two parts, **Agent kept the rule** and **Agent broke the rule**, and a mark on it shows where the previous version was.

- **New rules** count from the next version. A rule that is new in v2 has nothing to be compared with yet; it counts when v3 is compared with v2.
- **Removed rules** do not change the score. The new version does not have them.
- **Rules with fewer tasks** do not change it either. All of them stand in the [list of rules](#the-list-of-rules).
- **When no rule can be compared**, the score counts every tested rule.
- **Not tested** rules do not change the score. The list says why each has no result: it did not come up in any run, no run was read for it,
  its runs gave no clear result, every task tells the rule itself, or it is marked **Cannot be checked**. [Generate tasks](/concepts/tasks/#generate-tasks) to bring up more rules.
- **Cannot be checked** means that nothing in a run can show whether the rule was kept. AI does not read the runs for such a rule. Evals finished before 31 December 2026 keep their results.
- **Rules without a check of their own** are [read by AI](/concepts/where-ai/#reading-the-runs), and they count. Open a rule to see whether AI checked it, and the lines of each run.
- **A plugin** has one score for the rules of all its skills. The page of a skill has the score of that skill.
- **Metrics** stand under the score: cost, time and steps per run and Security, then any warning about the runs.
- **The first version** has only its score, from every tested rule. The agent without the skill stands further down, for information.

### The change

The change is in points: 66% → 72% is +6.0 points. It counts the same rules as the score: those that at least 3 tasks tested in both versions. With fewer, a single task could decide it.

The list of rules says why a rule is not compared, for example **Tested by 1 task, needs 3**.

### The list of rules

With a previous version, the rules stand in groups:

| Group | Rules | In the score |
|---|---|---|
| **New** | Only the new version has them | From the next version, when at least 3 tasks tested them in both |
| **Removed** | Only the previous version has them | No |
| **Changed** | The new version changed their wording | Yes, when at least 3 tasks tested them in both versions |
| **Same** | Both versions have them with the same wording | Yes, when at least 3 tasks tested them in both versions |

- The rules that got worse stand first in each group. In **New** and **Removed** the least kept rule stands first.
- A group shows five rules. **Show all** opens the rest.
- "–" means that the version does not have the rule. **Not tested** means that it has the rule but no result.

### Older evals

Orcanaut counts an older eval in the same way when you open it, so you can compare it with a newer one. Its score can differ from the one you saw before 31 December 2026.
The limits of an eval from before 30 December 2026 get no mark. When its rules were not stored, the page shows the number it stored then. Do not compare that number with a newer score.

## Skill loaded

When the agent chose the skill by itself, the report says in how many runs it loaded the skill. Both versions stand side by
side, the previous first. Example: `20 of 24 → 22 of 24 runs`.

For a plugin, each skill's page shows its use on its own tasks and on other skills' tasks. These numbers do not change the
Rules score.

## What changed in the skill

In an eval against a previous version, a changed line of the skill that touches a rule stands first, with the rule under it:

- **What the line is to the rule**: it goes against the rule, adds, changes or removes it, or it no longer explains the rule.
- **The rule**. Open it to see its runs.
- **How often each version kept the rule**, the previous first, for example `77% → 60%`. These are the numbers of the rules table. For a new rule
  you also see how often the previous version kept it. **–** means that the version has no result for it.

AI finds which line touches which rule. It does not say that the line changed the result: a line can go against a rule that got better.
It never changes the Rules score or the gate. See [where an eval uses AI](/concepts/where-ai/#listing-the-changes).

An eval from before 30 December 2026 does not have these rules under its lines. One from 30 December 2026 may have only some of them.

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

- **Proven better** is green and **proven worse** is red. A change that is **not proven** is grey on the page, and the "?" beside the Rules score says why; the CLI writes "not proven". It can be real, but these runs do not show it.
- The change always stands there when at least one rule was compared, also a grey one.

**Tasks help most.** Aim for 20 tasks, and test each rule in at least 3 of them. With fewer
than 10 tasks, more runs per task hardly help; from 10 tasks on they do too.

## In the terminal

```sh
orcanaut report db-migrations          # the latest finished eval of the skill
orcanaut report db-migrations v3       # of that version
orcanaut report --eval <id> --json     # the whole report as JSON
```

The text form starts with the [security check](/security/#the-security-check), then the Rules score with its change, the gate and cost, time and steps per run, then the rules, what changed in the skill and where the runs' time went (per
version and per run). The JSON has the schema `orcanaut.report/v1`, the same document Orcanaut
Cloud draws; the score and its change are in `result`, the marks of the limits in `limits`, the changed lines with their rules in `skillChanges`, the time split is in `time.byVersion.<version>.split` and in each run's `time`.

## History

The **Evals** page lists every eval with its Rules score, the change and the gate badge, or how the eval stands (Running, Queued, Paused, Canceled, Could not measure); **Home** shows evals and spend
over time. How long reports are kept depends on the [plan](/plans/).
