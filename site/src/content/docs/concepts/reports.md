---
title: Reports
description: What an eval's report shows, in the web app, the terminal and as JSON.
---

Every finished eval has a report. It answers three questions: what was compared, what the verdict
is and why, and where the difference comes from.

## In the web app

The eval page (`cloud.orcanaut.com/<org>/evals/<eval id>`) has two tabs.

**Report**

- **Header**: the verdict, the versions compared ("new vs previous"), the project, the commit and
  the task pack.
- **Why**: the gate's reasons in plain sentences, for example "Success rate +6 pp: a drop larger
  than 5 pp is ruled out."
- **Scores**: success rate, reliability (all runs of a task pass), tokens per verified task, time
  and steps, for each version and the difference with its 95% confidence interval. Differences of
  rates are in percentage points (66% → 72% is +6 pp); ratios as a change in percent.
- **What changed**: the skill's files between the two versions and whether the agent used the skill.
- **Environment**: the agent, its model and the sandbox.

**Runs**: every task with the result of each run per version, so you can open the tasks that got
better or worse.

## In the terminal

```sh
orcanaut report db-migrations          # the latest finished eval of the skill
orcanaut report db-migrations v3       # of that version
orcanaut report --eval <id> --json     # the whole report as JSON
```

The JSON has the schema `orcanaut.report/v1`, the same document the web app draws.

## Statistics

Orcanaut never compares single runs. It compares per task, over several runs, and gives each
difference a 95% confidence interval. A difference is called better, not worse, worse or
inconclusive only by where that interval lies. That is why a small change on a few tasks is often
[INCONCLUSIVE](/concepts/verdicts/): more runs or more tasks narrow the interval.

## History

The **Evals** page lists every eval with its verdict; **Stats** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
