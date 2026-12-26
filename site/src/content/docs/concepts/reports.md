---
title: Reports
description: What an eval's report shows, in Orcanaut Cloud, the terminal and as JSON.
---

Every finished eval has a report. It answers three questions: what was compared, what the verdict
is and why, and where the difference comes from.

A warning means the comparison may be unreliable. Open **Evidence** to see affected tasks and limitations.
The gate stays unchanged. After a test correction, [Re-verify](/reference/cli/#orcanaut-eval-skill-id)
can check eligible archived runs for a separate result. Review and approve the sandbox cost before starting.

## In Orcanaut Cloud

The eval page (`cloud.orcanaut.com/<org>/evals/<eval id>`) is one page. Under its header and
[phases](/cloud/evals/):

- **Result**: is the new version better, worse, not worse, or can the runs not tell (see
  [The result](#the-result); `orcanaut report` also says it in a sentence with the reason): rules followed and task works, previous → new with the change in points
  (66% → 72% is +6 points), cost and time per run when their change is proven, and the
  [gate](/concepts/gate/).
- **Scores**: one table in three groups. **Rules and result**: rules followed (**which rules** leads to each rule), task works, success
  rate with rule tests included, all runs of a task pass, runs that broke other tests. **Cost and effort**: time, cost and steps per run, cost per verified task
  (as a change in percent). **Scope**: runs that changed protected files. Each
  row has both versions (previous, then new), the change with its 95% confidence interval drawn as a bar, and a
  reading. Success rate and all runs pass read **proven drop**, **drop, not proven**,
  **gain, not proven** or **proven gain**; cost, time, steps and rules followed read **proven
  higher**, **higher, not proven**, **lower, not proven** or **proven lower**.
  *Proven* means the interval leaves out 0, whatever the size of the change; numbers read side by side, and small evals with
  1 run per task, need [stronger proof](#when-a-change-is-proven). When it includes 0, the
  direction is named (with *not proven*) only for a measured change of at least 10 points (rates) or
  10% (cost, time, steps); a smaller one reads **not proven**, and a change of 0 **no change seen**. More tasks narrow the interval;
  from 10 tasks on more runs per task narrow it too.
  The reading is shown in Orcanaut Cloud only; the JSON and the text form carry the change and its
  interval.
- **Where the time goes** (in **Details** under the title): the mean per run of each version's sandbox setup, model time (the
  agent waiting for the LLM), tool time (the commands the agent ran, such as a build or the tests)
  and the hidden tests. Each run's own split is in its line when you open a task under **Runs by
  task**.
- **AI review**: a model compares one run of each version per task without knowing which is which,
  twice with the order swapped. The share of tasks where it preferred the new version, by
  criterion, its summary and the reasons for each pair. It never changes the gate. The first version
  of a skill is compared with the same agent **without skill**, and the report names that side so.
  It may use up to `review.maxTokens` tokens (default 1,000,000, about $2 of Sonnet 5.5 for 18
  pairs) and spend at most `review.budget` (USD; default: what those tokens cost, $4 for Sonnet 5.5),
  never more than a fifth of the eval's budget: below a $20 budget a Sonnet 5.5 review gets fewer
  tokens. When it runs out before every pair is judged, a note says how many pairs it judged of how
  many and which limit stopped it. It is turned
  off with `review: false` in the project settings. When an eval has no AI review, the section says
  why in one line: turned off in the settings, no budget, no task with runs on both sides, the
  eval is paused, or the review failed (with its error).
- **Skill usage** (only when the agent chose the skills itself): how often the agent loaded the skill, and the success rate when it did and when
  it did not, per version.
- **Rules**: each rule of the skill with the share of runs that followed it, previous → new.
- **What changed in the skill**: the Agent Skills format checks and the SKILL.md diff by section.

## The result

The rules of the skill decide it. Both numbers are a mean over the tasks, with the change paired by task. The eval page shows the two numbers;
the word from the table below is in the **Result** line of `orcanaut report`.

- **Rules followed**: of all checks of the new version's rules, the share its runs passed. All its current rules
  count; the report says how many are the same as before, changed and new, and whether a gain also holds on
  the ones that did not change.
- **Task works**: the share of runs where the task's own hidden tests passed, rule tests left out. When no
  rule was tested it is the same as the success rate. It is information: a skill is judged by its rules. Set
  `gate.taskWorks` when a drop must fail your gate. When no rule was checked, Task works decides the result.
- **Without the skill**: how often the same agent follows the rules on the same tasks without the skill. A rule it always
  keeps is marked **kept without it too**: the eval guards it, but it does not show what the skill adds.
- **Nothing to check**: rule checks where the run never got as far as the rule. They count as not kept.

| Result | When |
|---|---|
| **Worse** | Rules followed is proven worse |
| **Better** | Rules followed is proven better |
| **Not worse** | Nothing is proven, and rules followed rules out a drop larger than your gate allows |
| **Cannot tell** | Anything else, with the reason: too few tasks, tasks too easy or too hard, stronger proof needed, a wide interval, or the skill was not used |

The [verdict](/concepts/verdicts/) decides the exit code of `orcanaut eval --wait`.
The [gate](/concepts/gate/) can check Rules followed, Task works, success rate (including rule tests),
time, cost and individual required rules. An eval can be better and still not pass your gate.

An older report gets its result when it is opened. When its test results are no longer
there, it shows **Task success rate**, rule tests included, instead of task works, and says so.

### When a change is proven

The interval shown is the 95% confidence interval. A change is proven when that interval leaves out 0, with three
stricter cases, so that two identical versions rarely look different:

- **From 10 tasks**, in an eval that checks rules, rules followed and task works are read side by side, so each needs its
  97.5% interval to leave out 0. The same holds for the two rates of a plugin's skills. Otherwise they read
  *not proven: numbers read side by side need stronger proof*.
- With **1 run per task and fewer than 10 tasks** rules followed, task works and each rule of the **Rules** table need the 99.5% interval to leave out 0, and so
  do the success rate and rules followed of each skill of a plugin. Otherwise they read
  *not proven: 1 run per task needs stronger proof*. Run the eval again with 3 runs per task.
  Reports from before this change keep that limit whatever their number of tasks.
- **Cost, time and steps** are read side by side, so each needs its 97.5% interval to leave out 0, on at least 5 tasks.

In simulations two identical versions were called better or worse in about 5% of evals or fewer. Fewer than 2 tasks never
read better or worse.

### How wide the interval is

The interval says how far the real change can be from the measured one. How it is made depends on the number of tasks:

- **Fewer than 10 tasks**: too few to know how much tasks differ, so the interval is wide on purpose, and more runs per
  task hardly change it.
- **10 tasks or more**: the interval follows how much the change really differed from task to task. Tasks that agree give a
  narrow interval, tasks that disagree a wide one, and more runs per task narrow it.

It never gets narrower than the number of tasks allows, even when every run passes: ±34 points with 10 tasks, ±18 with 20,
±9 with 40 and ±5 with 76. When a pack grows from 9 to 10 tasks the interval stays about as wide (±33 and ±34 points for
typical tasks with 3 runs); from there every added task narrows it. A finished report keeps the numbers it was written with.

## In the terminal

```sh
orcanaut report db-migrations          # the latest finished eval of the skill
orcanaut report db-migrations v3       # of that version
orcanaut report --eval <id> --json     # the whole report as JSON
```

The text form starts with the [security check](/security/#the-security-check), then the result and its two numbers, then prints the verdict, the success rate, tokens and where the runs' time went (per
version and per run). The JSON has the schema `orcanaut.report/v1`, the same document Orcanaut
Cloud draws; the result is in `conclusion`, the time split is in `time.byVersion.<version>.split` and in each run's `time`.

## Statistics

Orcanaut never compares single runs. It compares per task, over several runs, and gives each
difference a 95% confidence interval. A difference is called proven only when
that interval leaves out 0 ([stricter](#when-a-change-is-proven) for numbers read side by side, and with 1 run per task on fewer than 10 tasks). That is why a small change on a few tasks is often
[INCONCLUSIVE](/concepts/verdicts/): more tasks narrow the interval, and [from 10 tasks on](#how-wide-the-interval-is) more runs per task do too.

## History

The **Evals** page lists every eval with its gate badge (column **GATE**: PASS, FAIL, INCONCLUSIVE or NO GATE, or the status of an eval without a verdict); **Home** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
