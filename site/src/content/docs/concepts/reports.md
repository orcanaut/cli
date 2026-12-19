---
title: Reports
description: What an eval's report shows, in Orcanaut Cloud, the terminal and as JSON.
---

Every finished eval has a report. It answers three questions: what was compared, what the verdict
is and why, and where the difference comes from.

## In Orcanaut Cloud

The eval page (`cloud.orcanaut.com/<org>/evals/<eval id>`) is one page. Under its header and
[phases](/cloud/evals/):

- **Task success rate**: previous → new and the change in points (66 % → 72 % is +6 points), with
  the [gate](/concepts/gate/) under it.
- **Scores**: one table in three groups. **Result**: success rate, all runs of a task pass, runs
  that broke other tests. **Cost and effort**: time, cost and steps per run, cost per verified task
  (as a change in percent). **Rules and scope**: rules followed (open **which rules** for each rule,
  where it stands and how often each version followed it) and runs outside the task's scope. Each
  row has both versions (previous, then new), the change with its 95 % confidence interval drawn as a bar, and a
  reading. Success rate and all runs pass read **proven drop**, **drop, not proven**, **no change**,
  **gain, not proven** or **proven gain**; cost, time, steps and rules followed read **proven
  higher**, **higher, not proven**, **no change**, **lower, not proven** or **proven lower**.
  *Proven* means the interval leaves out 0, whatever the size of the change. When it includes 0, the
  direction is named (with *not proven*) only for a measured change of at least 10 points (rates) or
  10 % (cost, time, steps); a smaller one reads **no change**. More tasks narrow the interval; more runs per task help
  little, because the interval counts tasks.
  The reading is shown in Orcanaut Cloud only; the JSON and the text form carry the change and its
  interval.
- **Where the time goes**: the mean per run of each version's sandbox setup, model time (the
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
- **Skill usage**: how often the agent loaded the skill, and the success rate when it did and when
  it did not, per version.
- **What changed in the skill**: the Agent Skills format checks and the SKILL.md diff by section.

## In the terminal

```sh
orcanaut report db-migrations          # the latest finished eval of the skill
orcanaut report db-migrations v3       # of that version
orcanaut report --eval <id> --json     # the whole report as JSON
```

The text form prints the verdict, the success rate, tokens and where the runs' time went (per
version and per run). The JSON has the schema `orcanaut.report/v1`, the same document Orcanaut
Cloud draws; the time split is in `time.byVersion.<version>.split` and in each run's `time`.

## Statistics

Orcanaut never compares single runs. It compares per task, over several runs, and gives each
difference a 95% confidence interval. A difference is called proven only when
that interval leaves out 0. That is why a small change on a few tasks is often
[INCONCLUSIVE](/concepts/verdicts/): more tasks narrow the interval; more runs per task help little,
because the success interval is paired by task.

## History

The **Evals** page lists every eval with its verdict; **Stats** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
