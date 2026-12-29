---
title: CLI · Evals and reports
---

## Evals and reports

### `orcanaut eval <skill> [id]`

Use `orcanaut eval cancel <id>` to stop a running or paused eval permanently, including the tasks it was still making.
History and charges remain. A paused eval keeps its partial report: `orcanaut report --eval <id>`. Tasks another eval is making stay untouched. Only `--org` and `--json` apply.

For both a start and a resume, omit optional values to use the defaults. An explicitly empty
argument such as `--version "$LABEL"` when `LABEL` is empty exits 3 before contacting the API.

Start an eval on the skill's project in the cloud: by default the latest version against the
previous one. `orcanaut eval resume <id>` continues a [paused](/concepts/evals/#paused-evals) eval
instead (see below). The cloud pins the head commit of the repository's default branch, runs the agent
with each version on every current task of the skill in sandboxes, checks whether it followed the skill's rules
and lets the project's [gate](/concepts/gate/) decide PASS, FAIL or INCONCLUSIVE; without gate rules
it is NO GATE, with the measured result. Without tasks the eval makes them first, within its budget; on the
Developer plan it does not start, and the message says how your own agent writes the tasks. Without `--wait` it prints the estimate, the budget and the link to the eval in
Orcanaut Cloud, and returns.

Check your estimate before starting. A dry run reserves no credits. If the estimate exceeds your budget or remaining monthly credits, try fewer tasks with `--limit` and check again.

```sh
orcanaut eval db-migrations --dry-run
```

The estimate also names the runs of [boundary tasks](/concepts/tasks/#boundary-tasks) without rules and how many of them are reused. A
`--limit` leaves these tasks out first.

**A plugin** (pushed with `--kind plugin`) is evaluated in steps: each changed skill alone (the plugin with only that skill), then always the whole
plugin on every skill's tasks and the boundary tasks; on the first eval every skill runs alone. The
tasks come from the plugin's own, one part per skill (pushed, or generated with `tasks generate`). On the Developer plan each step runs
at most 4 tasks per skill (the first task ids alphabetically, the same for both versions);
`--limit` lowers that number per skill. A skill also runs alone when a shared file it uses changed. Before the
start, `--dry-run` lists every step with its tasks, its estimate and why it runs, and the
skills without tasks. An eval whose estimate
does not fit the credits left is refused before it starts (`402 estimate_exceeds_credits`), saying
how many tasks per skill would fit. The whole plugin decides the verdict; a skill that fails alone
holds a pass at INCONCLUSIVE unless the whole plugin is proven not worse on that skill's tasks for
every limit you set, and the reasons name the skill and the limit it missed.

```sh
orcanaut eval review-kit --dry-run
```

With `--wait` a table shows each skill, the failed ones first: the gate of its own step (`Unchanged` for a skill the version does not
change, which does not run alone), its [Rules score](/concepts/reports/#the-rules-score) alone and in the whole plugin (previous → new). A second table shows in how many runs of the whole
plugin the agent used the skill, on its own tasks and on other skills' tasks, for each version. When a step's gate was read from another measure, it is named, for example `by cost per run`. A skill without measured rules
says `no rules measured`.
A skill the agent never used has a line under the table: the other skill it used most, where it comes from and in how many
runs of the whole plugin, for example `Not used: help-text. The agent used commander-options from the repository in 6 of 6 runs.`
See [Plugins](/concepts/evals/#plugins).

```text
Verdict: FAIL (review-kit v6 → v7 on shop)
Rules score of each skill:
  SKILL          GATE        ALONE      IN THE PLUGIN
  checkout-fix   FAIL        88% → 46%  88% → 50%
  api-review     PASS        83% → 89%  83% → 79%
  help-text      Unchanged   -          80% → 80%
  release-notes  Not tested  -          no tasks
Runs of the whole plugin that used each skill:
  SKILL         VERSION  ITS OWN TASKS         OTHER SKILLS' TASKS
  checkout-fix  v6       24 of 24 runs · 100%  0 of 33 runs · 0%
                v7       24 of 24 runs · 100%  3 of 33 runs · 9%
  api-review    v6       15 of 18 runs · 83%   0 of 39 runs · 0%
                v7       6 of 18 runs · 33%    0 of 39 runs · 0%
  help-text     v6       15 of 15 runs · 100%  1 of 42 runs · 2%
                v7       15 of 15 runs · 100%  1 of 42 runs · 2%
One skill: orcanaut report --eval <id> --skill checkout-fix
```

If the LLM budget runs out while the agents run, the eval **pauses**: the valid runs are kept,
the report covers the tasks that have all their runs, and the verdict is INCONCLUSIVE (exit code 2)
until it is continued. Without gate rules it says that the result is partial; the exit code is 2 as well.
`orcanaut eval resume <id>` continues it with a new budget (`--budget`,
defaulting to the project's eval budget). Only the missing runs run, on the same commit and tasks.
A changed repository or deleted preview prevents resuming the eval (`409 conflict`). If an eval reports `409 tasks_paused`, continue the eval that makes the tasks, or use `orcanaut tasks resume <taskSetId>` when no eval does. Check `orcanaut status --eval <id>` again for availability. Generating tasks or resuming it requires a minimum budget per part after the project's caps apply. A lower amount returns `422 tasks_budget_too_small`.
Like a start, it is refused when the plan does not allow it (`403 plan_limit`), when the plan's evals at a time are all queued or running (`409 concurrency_limit`), or the new budget
does not fit into the month (`402 budget_exceeded`). An eval that an infrastructure error ended (exit code 4,
its reason starts with `infra:`) is continued the same way from its finished runs. `--wait` and `--timeout` work as for a start.
`--dry-run` starts nothing: it prints the estimate of the missing runs and the smallest budget that
likely finishes them. The options that choose what a new eval runs (`--version`, `--limit`, `--model` and so on) are
refused with exit 3: the eval goes on as it was started.

```sh
orcanaut eval resume "${EVAL_ID:?}" --dry-run
```

With `--wait` it prints the eval's five phases, and the steps of Verify, to stderr as they change, one line each:

```text
[1/5] Tasks  reused task set 5 (skipped)
[2/5] Prepare  cached (done, 2m 05s)
[3/5] Execute  48/48 (done, v2 24/24, v3 24/24, 31m 48s)
[4/5] Verify  48/48 completed, 1 infra error, 47 valid (done, 2m 35s)
      Run Rule Checks  (done, 4s)
      Check Rules Adherence  141/141 (done, 2m 31s)
[5/5] Verdict  PASS (done)
```

Tasks is `skipped` when ready tasks are reused; otherwise it shows the tasks being made (writing
tasks, calibration round 2) and its cost. Prepare is the clone, the dependency install and the sandbox
templates (`cached` when they were reused). Execute counts the runs per version, named as on the web
(`v2` and `v3`, `preview`, or `without skill`), and their cost so far. Verify starts when all runs are over and has its two
steps under it: Run Rule Checks, then Check Rules Adherence with the runs AI read of those it planned to read. Verdict is the gate and the report. A phase is printed again only while it changes; once it
has finished it is not printed again, also not after a dropped stream. The last line counts the runs and what
the eval spent. The report text (`orcanaut report`) names the
versions the same way.

| Option | Meaning |
|---|---|
| `--version <vN\|label>` | The version under test, or a [preview](/reference/cli/skills/#previews)'s label (default: latest) |
| `--against <vM\|previous\|none>` | The baseline: a version, `previous` (default) or `none` (no skill at all); a preview is always compared with the latest version |
| `--limit <tasks>` | Run only this many tasks: a cheap trial that checks the setup, not whether the change is better; for a plugin, at most this many tasks per skill |
| `--runs <n>` | Runs of each task per version, 1 to 20 (default 3; below 3 only for a skill with `--limit`, giving NO GATE on completion). The Developer plan always runs 3 |
| `--harness <claude-code\|codex>` | The agent for this eval instead of the project's [agent](/concepts/projects/#the-agent); both versions run it |
| `--model <id>` | The agent's model for this eval (a Claude model with `claude-code`, an OpenAI model with `codex`); alone, it picks the harness of its provider |
| `--dry-run` | Estimate without starting work. Both start and resume check [available places](/plans/#evals-at-a-time) (`409 concurrency_limit`) and queue capacity (`429 rate_limited`) |
| `--fresh` | Run both versions on every task; reuse none of the previous version's runs from earlier evals |
| `--skill-start <explicit\|natural>` | How the runs reach the skill: `explicit`, every run of a version with the skill is told to use it by name; `natural`, the agent chooses. Default: the project's `skillStart`, else `explicit`, and `natural` when only the skill's description changed (see [Skill start](/concepts/evals/#skill-start)) |
| `--wait` | Follow the progress and exit with the gate's code (0 without gate rules, 2 when the eval paused) |
| `--budget <usd>` | The most this eval may spend in USD. Overrides the project budget, which defaults to the plan budget. Monthly credits are checked separately. With `eval resume`, the new budget for the missing runs |
| `--gate <limit=value>` | A stricter gate limit for this eval, for example `--gate rulesScore=10 --gate costPerRun=20`; repeat it for more. Limits: `rulesScore`, `costPerRun`, `timePerRun` (percent), `rulesFollowed` (points). A looser one is refused (exit 3) |
| `--timeout <minutes>` | How long `--wait` waits (default 180); the eval goes on in the cloud |

Without gate rules the result ends with how to set them, and `--json` has `verdict.verdict: "no_gate"`
and `gateRules: false`:

```text
Verdict: NO GATE (db-migrations v2 → v3 on shop)
  - No gate: the project has no gate rules, so the result is measured and nothing passes or fails.
  - Kept, tested rules changed by +4 points, likely between -6 and +15 points.
Gate rules apply from 3 runs per task. If none are set, limit the drop of the Rules score to 20% with: orcanaut project settings set gate.rulesScore.maxDrop 20 --project default (https://docs.orcanaut.com/concepts/gate/)
```

### `orcanaut status [skill]`

Running and recent evals of the skill, or of the organization: versions, project, status,
progress (the phase that runs now, e.g. `3/5 Execute 31/48`), verdict. With `--eval` it prints
the eval's phases as `[1/5] Tasks  reused task set 5 (skipped)` lines (evals from before phases have
none).

| Option | Meaning |
|---|---|
| `--eval <id>` | One eval, with its result when it has finished |
| `--limit <n>` | How many evals (1 to 200, default 10) |

### `orcanaut report [skill] [version]`

A comparison warning calls for checking the evidence before relying on a result. It leaves the gate and exit code unchanged.
Open **Evidence** on the eval or inspect `reliability` with `--json`. A missing warning, including on earlier reports, does not establish reliability.

The report of the latest finished eval of the skill (or of that version, or of a preview by its label): the
[verdict](/concepts/verdicts/) with its reasons, [the Rules score](/concepts/reports/#the-rules-score), what was
compared, the time per
run, the AI Review (the preference for the new version and the tally, or one line saying why there
is none), and the link
to the full report in Orcanaut Cloud (`https://cloud.orcanaut.com/<org>/evals/<eval id>`).

```text
Verdict: PASS
  - Rules score may drop by at most 20%. 41% → 62% (+51.22%). A larger drop is ruled out.
Measured (previous → new):
  Rules score: 41% → 62%, +51% (95% CI +12% to +95%) · agent broke the rule 26% → 5% · no task tests the rule 33% → 33%
  Kept, tested rules only: 61% → 93%, +32 points (95% CI +8 points to +52 points) · 6 of 9 rules checked: 4 same, 1 changed, 1 new · 24 tasks
  Without the skill: 42% of the tested rules kept · 72 runs, 72 reused from earlier evals · for information, does not decide
```

With [boundary tasks](/concepts/tasks/#boundary-tasks), or when the agent chose the skill itself, it also prints how often the skill was used:

```text
Skill usage:
                          v3                 v4
  Used when it should     20 of 24 runs · 83%  22 of 24 runs · 92%
  Used when it should not  2 of 6 runs · 33%    0 of 6 runs · 0%
```

Before the verdict it prints what the [security check](/security/#the-security-check) found, at most 10 findings with their
file and line:

```text
Security: 1 serious finding is new in v3
  SERIOUS  scripts/check.js:14  Runs code it first decodes
  WARNING  bin/tool             A program that cannot be read as text
  All findings: https://cloud.orcanaut.com/acme/evals/<eval id>/security
```

These texts come from the skill's files, so they are printed as one plain line each, without control characters. With
`--json` they are data from the skill too: do not run them or put them into a shell command.

A plugin's report has the table of its skills under the verdict, the same as `eval --wait`. The numbers
of the whole plugin follow, then each step's verdict and the tasks across skills. The rules are
grouped by skill. Per version it then shows what the plugin did in the runs: in how many it loaded,
its MCP servers (started, or not run with the reason), its hooks that ran (SessionStart,
UserPromptSubmit and Stop) and hooks that blocked the agent's tools, and the Claude Code version.

```text
Verdict: FAIL
  - Rules score may drop by at most 20%. 70% → 48% (-31.43%). The drop exceeded the limit.
Rules score of each skill:
  SKILL  GATE       ALONE      IN THE PLUGIN
  beta   FAIL       75% → 25%  60% → 20%
  alpha  Unchanged  -          80% → 80%
Runs of the whole plugin that used each skill:
  SKILL  VERSION  ITS OWN TASKS         OTHER SKILLS' TASKS
  beta   v1       10 of 12 runs · 83%   0 of 12 runs · 0%
         v2       9 of 12 runs · 75%    2 of 12 runs · 17%
  alpha  v1       12 of 12 runs · 100%  1 of 12 runs · 8%
         v2       12 of 12 runs · 100%  1 of 12 runs · 8%
One skill: orcanaut report --eval <id> --skill beta
Measured in the whole plugin (previous → new):
  ...
```

`--skill <name>` shows one skill of a plugin's eval (`beta` or `kit:beta`): its own step, then
the whole plugin on its tasks with the runs that used it, each with the 95% interval of every change, and the skill's rules in each step. When the agent never used the
skill, the second line names every other skill it used. An eval from before
per-skill scores shows only the change in kept rules. With `--json` it prints that skill's entry of
`plugin.skills[]` and its rule rows in the whole plugin (`wholeRules`).

| Option | Meaning |
|---|---|
| `--eval <id>` | The report of this eval |
| `--skill <name>` | A plugin's eval: one skill, its own step and the whole plugin on its tasks |
| `--json` | The whole report (schema `orcanaut.report/v1`) |
