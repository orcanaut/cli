---
title: Reports
description: What an eval's report shows, in Orcanaut Cloud, the terminal and as JSON.
---

Every finished eval has a report. It answers three questions: what was compared, what the verdict
is and why, and where the difference comes from.

## In Orcanaut Cloud

The eval page (`cloud.orcanaut.com/<org>/evals/<eval id>`) is one page. Under its header and
[phases](/cloud/evals/):

- **Result**: is the new version better, worse, not worse, or can the runs not tell (see
  [The result](#the-result); `orcanaut report` also says it in a sentence with the reason): rules followed and task works, previous → new with the change in points
  (66 % → 72 % is +6 points), cost and time per run when their change is proven, and the
  [gate](/concepts/gate/).
- **Scores**: one table in three groups. **Rules and result**: rules followed (**which rules** leads to each rule), task works, success
  rate with rule tests included, all runs of a task pass, runs that broke other tests. **Cost and effort**: time, cost and steps per run, cost per verified task
  (as a change in percent). **Scope**: runs that changed protected files. Each
  row has both versions (previous, then new), the change with its 95 % confidence interval drawn as a bar, and a
  reading. Success rate and all runs pass read **proven drop**, **drop, not proven**,
  **gain, not proven** or **proven gain**; cost, time, steps and rules followed read **proven
  higher**, **higher, not proven**, **lower, not proven** or **proven lower**.
  *Proven* means the interval leaves out 0, whatever the size of the change; cost, time and steps, and evals with
  1 run per task, need [stronger proof](#when-a-change-is-proven). When it includes 0, the
  direction is named (with *not proven*) only for a measured change of at least 10 points (rates) or
  10 % (cost, time, steps); a smaller one reads **not proven**, and a change of 0 **no change seen**. More tasks narrow the interval;
  from 3 runs per task on, more runs help little, because the interval counts tasks.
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

Two numbers decide it, each a mean over the tasks, with the change paired by task. The eval page shows the two numbers;
the word from the table below is in the **Result** line of `orcanaut report`.

- **Rules followed**: of all checks of the new version's rules, the share its runs passed. All its current rules
  count; the report says how many are the same as before, changed and new, and whether a gain also holds on
  the ones that did not change.
- **Task works**: the share of runs where the task's own hidden tests passed, rule tests left out. When no
  rule was tested it is the same as the success rate.

| Result | When |
|---|---|
| **Worse** | Task works is proven worse, whatever the rules say; or rules followed is proven worse |
| **Better** | Either number is proven better and neither is proven worse. The sentence says at what |
| **Not worse** | Nothing is proven better, the gate has a success limit, and both numbers rule out a larger drop |
| **Cannot tell** | Anything else, with the reason: too few tasks, tasks too easy or too hard, 1 run per task, a wide interval, or the skill was not used |

The result is not the [verdict](/concepts/verdicts/): the gate and the exit code of `orcanaut eval --wait` read the full
success rate, rule tests included, and cost. An eval can be better and still not pass your gate.

An older report gets its result when it is opened. When its test results are no longer
there, it shows **Task success rate**, rule tests included, instead of task works, and says so.

### When a change is proven

The interval shown is the 95 % confidence interval. A change is proven when that interval leaves out 0, with two
stricter cases, so that two identical versions rarely look different:

- With **1 run per task** rules followed, task works and each rule of the **Rules** table need the 99.5 % interval to leave out 0, and so
  do the success rate and rules followed of each skill of a plugin. Otherwise they read
  *not proven: 1 run per task needs stronger proof*. Run the eval again with 3 runs per task.
- **Cost, time and steps** are read side by side, so each needs its 97.5 % interval to leave out 0, on at least 5 tasks.

In simulations two identical versions were called better or worse in at most 1.5 % of evals. Fewer than 2 tasks never
read better or worse.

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
that interval leaves out 0 ([stricter](#when-a-change-is-proven) with 1 run per task, and for cost and time). That is why a small change on a few tasks is often
[INCONCLUSIVE](/concepts/verdicts/): more tasks narrow the interval; from 3 runs per task on, more runs help little,
because the success interval is paired by task.

## History

The **Evals** page lists every eval with its gate badge (column **GATE**: SUCCESS, FAIL, INCONCLUSIVE or NO GATE, or the status of an eval without a verdict); **Home** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
