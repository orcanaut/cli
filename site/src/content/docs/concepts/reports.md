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
  reading: **difference** when the interval leaves out 0, **no proven difference** when it does
  not.
- **AI review**: a model compares one run of each version per task without knowing which is which,
  twice with the order swapped. The share of tasks where it preferred the new version, by
  criterion, its summary and the reasons for each pair. It never changes the gate.
- **Skill usage**: how often the agent loaded the skill, and the success rate when it did and when
  it did not, per version.
- **What changed in the skill**: the Agent Skills format checks and the SKILL.md diff by section.

## In the terminal

```sh
orcanaut report db-migrations          # the latest finished eval of the skill
orcanaut report db-migrations v3       # of that version
orcanaut report --eval <id> --json     # the whole report as JSON
```

The JSON has the schema `orcanaut.report/v1`, the same document Orcanaut Cloud draws.

## Statistics

Orcanaut never compares single runs. It compares per task, over several runs, and gives each
difference a 95% confidence interval. A difference is called a difference only when
that interval leaves out 0. That is why a small change on a few tasks is often
[INCONCLUSIVE](/concepts/verdicts/): more runs or more tasks narrow the interval.

## History

The **Evals** page lists every eval with its verdict; **Stats** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
