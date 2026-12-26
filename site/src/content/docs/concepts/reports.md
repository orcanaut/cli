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

- **Result**: the [gate](/concepts/gate/) is the badge beside the title (**PASS**, **FAIL**, **INCONCLUSIVE** or **NO GATE**).
  Under it the [**Rules score**](#the-rules-score) of both versions, the previous first: a bar each and a table of its parts. A row opens the
  list of its rules.
  Then a small table with cost, time and steps per run. A skill whose rules could not be checked says so in the place of the number.
- **What decided**: marked where it stands, for example **gate limit −20 points · broken** beside **Kept, tested rules only**, on the row
  of cost or time, on a required rule or at the head of Runs by task. Click the badge to go there.
- **Warnings**, only when they happened: runs that changed protected files or files outside the task, broke other tests,
  or ended with an infrastructure error.
- **Rules**: each rule of the skill with the share of its checks that were kept, previous → new.
- **Runs by task**: per task how many runs passed the task's own tests (**Task works**) and how many rule checks they kept.
  The total of Task works is in the head of the section. Open a task to see each run.
- **Details** (under the title): the gate rules this eval ran with and where each was set, the facts of the eval, its phases
  and **Where the time goes**: the mean per run of each version's sandbox setup, model time (the agent waiting for the LLM),
  tool time (the commands the agent ran, such as a build or the tests) and the checks.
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
- **What changed in the skill**: the Agent Skills format checks and the SKILL.md diff by section.

## The Rules score

The part of the skill's rules that is tested and that the agent kept. Its parts make 100%:

| Part | What it means |
|---|---|
| Agent kept the rule | The score |
| Agent broke the rule | A task tests the rule and the agent did not keep it |
| Nothing to check | The run never got as far as the rule. Shown only when it happened |
| No task tests the rule | [Add a task](/guides/write-a-pack-with-your-agent/) for it |

Example: a skill has 10 rules a task can test, and 8 of them have one. The agent kept 90% of the checks. The score is 72%
(8 of 10 × 90%), the agent broke 8%, and no task tests 20%.

- Each version is measured against its own rules; the agent without the skill against the new version's.
- Rules nothing can check are left out.
- When not every rule of a version is known, as in an older eval, only the tested rules count, and their number stands beside the score.
- For a plugin it covers the rules of all its skills. A skill's own page has the score of that skill.

It does not decide: see [The Rules score and the gate](/concepts/gate/#the-rules-score-and-the-gate).

## The numbers

The [gate](/concepts/gate/) is the only rating of an eval. The numbers behind it are means over the tasks, with the
change paired by task.

- **Kept, tested rules only**: of all checks of the new version's rules, the share its runs passed. This is the number the
  gate reads, with its change and interval. It stands at the top of the list of rules, and under the score when its limit
  decided. All current rules count; the report says how many are the same as before, changed and new, and whether a gain also
  holds on the ones that did not change.
- **Task works**: the share of runs where the task's own tests passed, without the rule checks. When no
  rule was checked it is the same as the success rate. You read it in **Runs by task**: a skill is judged by its rules. Set
  `gate.taskWorks` when a drop must fail your gate.
- **Without the skill**: how often the same agent keeps the tested rules on the same tasks without the skill. A rule it always
  keeps is marked **kept without it too**: the eval guards it, but it does not show what the skill adds.
- **Nothing to check**: rule checks where the run never got as far as the rule. In the score they
  have a row of their own. The gate counts them as not kept.

The [verdict](/concepts/verdicts/) decides the exit code of `orcanaut eval --wait`.
The [gate](/concepts/gate/) can check the tested rules, Task works, success rate (including rule tests),
time, cost and individual required rules.

When an older report is opened and its test results are no longer
there, **Runs by task** shows whether all tests passed, rule tests included, instead of task works, and says so.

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

The text form starts with the [security check](/security/#the-security-check), then the verdict with its reasons and the two numbers, then the success rate, tokens and where the runs' time went (per
version and per run). The JSON has the schema `orcanaut.report/v1`, the same document Orcanaut
Cloud draws; the two numbers are in `conclusion`, the time split is in `time.byVersion.<version>.split` and in each run's `time`.

## Statistics

Orcanaut never compares single runs. It compares per task, over several runs, and shows a 95% confidence interval with each
difference. A small change on a few tasks is therefore often [INCONCLUSIVE](/concepts/verdicts/):
[add tasks](#when-a-change-is-proven) to find out.

## History

The **Evals** page lists every eval with its gate badge (column **GATE**: PASS, FAIL, INCONCLUSIVE or NO GATE, or the status of an eval without a verdict); **Home** shows evals, verdicts and spend
over time. How long reports are kept depends on the [plan](/plans/).
