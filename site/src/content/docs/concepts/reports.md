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
  *Proven* means the runs are enough to trust the change, *not proven* that it can still be chance; a change too small to
  name a direction reads **not proven**, and a change of 0 **no change seen**. See
  [when a change is proven](#when-a-change-is-proven) for what to do about each.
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

Next to a change the report shows its 95% confidence interval: how far the real change can be from the measured one. For
example, +10 points with an interval of −3 to +23 can still mean no change at all. A change is proven when its interval
leaves out 0. Where chance could mislead more easily, Orcanaut asks for stronger proof, and the report says so.

| The report says | It means | What to do |
|---|---|---|
| **proven** (better, worse, higher, lower, gain, drop) | The runs are enough to trust the direction of the change | Act on it |
| **gain, not proven**, **drop, not proven** and the like | A change was measured, but it can be chance | Add tasks |
| **not proven** | The measured change is small, and it can be chance | Add tasks if a small change matters to you |
| **no change seen** | Both versions measured the same. This does not prove that they are equal | Nothing, or add tasks |
| *numbers read side by side need stronger proof* | Several numbers are read together, so one of them could look changed by chance | Add tasks |
| *1 run per task needs stronger proof* | One run per task on a few tasks is too little to trust | Run the eval again with 3 runs per task |
| **not enough tasks** | Too few tasks were measured in both versions. A rate or a rule needs at least 2, cost, time and steps at least 5 | Add tasks |

**Tasks help most.** Aim for 20 tasks, and see [how many a limit needs](/concepts/gate/#how-many-tasks-a-limit-needs). With fewer
than 10 tasks, more runs per task hardly help; from 10 tasks on they do too. A finished report keeps the numbers it was
written with.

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

Orcanaut never compares single runs. It compares per task, over several runs, and shows a 95% confidence interval with each
difference. A small change on a few tasks is therefore often [INCONCLUSIVE](/concepts/verdicts/):
[add tasks](#when-a-change-is-proven) to find out.

## History

The **Evals** page lists every eval with its gate badge (column **GATE**: PASS, FAIL, INCONCLUSIVE or NO GATE, or the status of an eval without a verdict); **Home** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
