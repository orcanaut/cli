---
title: CLI · Evals and reports
---

## Evals and reports

Wherever a command takes the `<id>` of an eval, its first 8 characters are enough, as Orcanaut Cloud shows them: `orcanaut report --eval 2cdc0e4e`.
If they fit more than one eval of the organization, the command asks for the whole ID.

### `orcanaut eval <skill> [id]`

Use `orcanaut eval cancel <id>` to stop a running or paused eval permanently, including the tasks it was still making.
History and charges remain. A paused eval keeps its partial report: `orcanaut report --eval <id>`. Tasks another eval is making stay untouched. Only `--org` and `--json` apply.

For both a start and a resume, omit optional values to use the defaults. An explicitly empty
argument such as `--version "$LABEL"` when `LABEL` is empty exits 3 before contacting the API.

Start an eval on the skill's project in the cloud: by default the latest version against the
previous one. `orcanaut eval resume <id>` continues a [paused](/concepts/evals/#paused-evals) eval
instead (see below). The eval runs on the commit its tasks were made on, or on the newest commit of the default branch when they were made on different ones. The cloud runs the agent
with each version on every current task of the skill in sandboxes, checks whether it followed the skill's rules
and counts the [Rules score](/concepts/reports/#the-rules-score) of both versions. Without tasks the eval does not start (exit 3), and the message says how to generate them. Without `--wait` it prints the estimate, the budget and the link to the eval in
Orcanaut Cloud, and returns.

Check your estimate before starting. A dry run reserves no credits. If the estimate exceeds your budget or remaining monthly credits, try fewer tasks with `--limit` or `--tasks` and check again.

```sh
orcanaut eval db-migrations --dry-run
```

**A plugin** (pushed with `--kind plugin`) is evaluated in steps: each changed skill alone (the plugin with only that skill), then always the whole
plugin on every skill's tasks; on the first eval every skill runs alone. The
tasks come from the plugin's own, one part per skill (pushed). On the Developer plan each step runs
at most 4 tasks per skill, the same for both versions;
`--limit` lowers that number per skill. A skill also runs alone when a shared file it uses changed. Before the
start, `--dry-run` lists every step with its tasks, its estimate and why it runs, and the
skills without tasks. An eval whose estimate
does not fit the credits left is refused before it starts (`402 estimate_exceeds_credits`), saying
how many tasks per skill would fit. The score of the eval is that of the whole plugin.

```sh
orcanaut eval review-kit --dry-run
```

With `--wait` a table shows each skill, the changed ones first: its [Rules score](/concepts/reports/#the-rules-score) alone (`-` for a skill the version does not
change, which does not run alone) and in the whole plugin, each with its change, and the number of its tasks. A second table shows in how many runs of the whole
plugin the agent used the skill, on its own tasks and on other skills' tasks, for each version.
A skill the agent never used has a line under the table: the other skill it used most, where it comes from and in how many
runs of the whole plugin, for example `Not used: help-text. The agent used commander-options from the repository in 6 of 6 runs.`
See [Plugins](/concepts/evals/#plugins).

```text
Rules score: 85% → 72%, −13.0 points, proven worse (review-kit v6 → v7 on shop)
Gate: FAIL
  Rules score: −13.0 points, limit −10 points, FAIL
Rules score of each skill:
  SKILL                     ALONE                             IN PLUGIN                         TASKS
  checkout-fix  changed     46% (−42.0 points, proven worse)  50% (−38.0 points, proven worse)  8
  api-review    changed     89% (+6.0 points, not proven)     79% (−4.0 points, not proven)     6
  help-text     unchanged   -                                 80% (0.0 points)                  5
  release-notes Not tested  -                                 -                                 -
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
and the eval has no Rules score until it is continued. `--wait` exits with 4.
`orcanaut eval resume <id>` continues it with a new budget (`--budget`,
defaulting to the project's eval budget). Only the missing runs run, on the same commit and tasks.
It can be continued for 29 days after it stopped; `orcanaut status --eval <id>` shows until when. Later it is refused (`409 conflict`).
A changed repository or deleted preview prevents resuming the eval (`409 conflict`). If an eval reports `409 tasks_paused`, continue the eval that imports the tasks, or use `orcanaut tasks resume <taskSetId>` when no eval does. Check `orcanaut status --eval <id>` again for availability. 
Like a start, it is refused when the plan does not allow it (`403 plan_limit`), when the plan's evals at a time are all queued or running (`409 concurrency_limit`), or the new budget
does not fit into the month (`402 budget_exceeded`). An eval that an infrastructure error ended (exit code 4,
its reason starts with `infra:`) is continued the same way from its finished runs. `--wait` and `--timeout` work as for a start.
`--dry-run` shows the estimated cost and suggested minimum budget for the remaining work.
It excludes runs already saved or available to reuse. `--skip-without-skill` goes on without the [runs without the skill](/concepts/evals/#runs-without-the-skill). The options that choose what a new eval runs (`--version`, `--limit`, `--tasks`, `--model` and so on) are
refused with exit 3: the eval goes on as it was started.

```sh
orcanaut eval resume "${EVAL_ID:?}" --dry-run
```

With `--wait` it prints the eval's four phases to stderr as they change, one line each:

```text
[1/4] Prepare  reused tasks · cached (done, 2m 05s)
[2/4] Execute  48/48 (done, v2 24/24, v3 24/24, 31m 48s)
[3/4] Verify  48/48 completed, 1 infra error, 47 valid (done, 2m 35s)
[4/4] Results  (done, 1m 12s)
```

Prepare is the tasks, the clone, the dependency install and the sandbox templates (`cached` when they were
reused). When no tasks are ready, it shows them being made (writing tasks) and their cost. Execute counts the runs per version, named as on the web
(`v2` and `v3`, `preview`, or `without skill`), and their cost so far. Verify starts when all runs are over. Results is the Rules score, the changes of the skill and the report. A phase is printed again only while it changes; once it
has finished it is not printed again, also not after a dropped stream. The last line counts the runs and what
the eval spent. The report text (`orcanaut report`) names the
versions the same way.

| Option | Meaning |
|---|---|
| `--version <vN\|label>` | The version under test, or a [preview](/reference/cli/skills/#previews)'s label (default: latest) |
| `--against <vM\|previous\|none>` | The baseline: a version, `previous` (default) or `none` (no skill at all); a preview is always compared with the latest version |
| `--limit <tasks>` | Run only this many tasks: a cheap trial that checks the setup, not whether the change is better; for a plugin, at most this many tasks per skill. Tasks for the rules you changed go first, and the same limit and versions run the same tasks |
| `--tasks <ids>` | Run exactly these current tasks of a skill, separated by commas (`orcanaut tasks list <skill>` shows their IDs). A name that does not exist or is archived is refused before anything starts. Not together with `--limit`, not for a plugin |
| `--runs <n>` | Runs of each task per version, 1 to 20 (default 3; below 3 only for a skill with `--limit` or `--tasks`). The Developer plan always runs 3 |
| `--harness <claude-code\|codex>` | The agent for this eval instead of the project's [agent](/concepts/projects/#the-agent); both versions run it |
| `--model <id>` | The agent's model for this eval (a Claude model with `claude-code`, an OpenAI model with `codex`); alone, it picks the harness of its provider |
| `--dry-run` | Estimate without starting work. Both start and resume check [available places](/plans/#evals-at-a-time) (`409 concurrency_limit`) and queue capacity (`429 rate_limited`) |
| `--fresh` | Run both versions on every task; reuse none of the previous version's runs from earlier evals |
| `--skip-without-skill` | Leave out the [runs without the skill](/concepts/evals/#runs-without-the-skill). Refused for a plugin and for an eval against no skill. With `eval resume`, the eval goes on without them, and they stay out when it is continued again |
| `--skill-start <explicit\|natural>` | How the runs reach the skill: `explicit`, every run of a version with the skill is told to use it by name; `natural`, the agent chooses. Default: the project's `skillStart`, else `explicit`, and `natural` when only the skill's description changed (see [Skill start](/concepts/evals/#skill-start)) |
| `--wait` | Follow the progress and print the result. Exits with 0 when the eval finished, whatever the result, and with 4 when it could not measure or did not finish |
| `--budget <usd>` | The most this eval may spend in USD. Overrides the project budget, which defaults to the plan budget. Monthly credits are checked separately. With `eval resume`, the new budget for the missing runs |
| `--timeout <minutes>` | How long `--wait` waits (default 180); the eval goes on in the cloud |

The result is the Rules score with its change, then the [gate](/concepts/gate/) when the project has limits:

```text
Rules score: 99% → 60%, −39.2 points, proven worse (db-migrations v2 → v3 on shop)
  New and changed rules: 38%, 3 rules
Gate: FAIL
  Rules score: −39.2 points, limit −10 points, FAIL
```

With `--json`, `result` has the same: `score`, `newAndChanged`, `changePoints`, `proven` (`better`, `worse` or `null`), `limits` and `gate`. `result` is `null` when the eval could not measure.

### `orcanaut status [skill]`

Running and recent evals of the skill, or of the organization: versions, project, status,
progress (the phase that runs now, e.g. `2/4 Execute 31/48`, or what a finished eval ran and spent), Rules score with its change, and gate. With `--eval` it prints
the eval's phases as `[1/4] Prepare  reused tasks · cached (done)` lines (evals from before phases have
none).

| Option | Meaning |
|---|---|
| `--eval <id>` | One eval, with its result when it has finished |
| `--limit <n>` | How many evals (1 to 200, default 10) |

### `orcanaut report [skill] [version]`

A comparison warning calls for checking the evidence before relying on a result. It leaves the score and the exit code unchanged.
Open **Evidence** on the eval or inspect `reliability` with `--json`. A missing warning, including on earlier reports, does not establish reliability.

The report of the latest finished eval of the skill (or of that version, or of a preview by its label): the
[Rules score](/concepts/reports/#the-rules-score) with its change, the [gate](/concepts/gate/), cost, time and steps per run, what was
compared, the rules, [what changed in the skill](/concepts/reports/#what-changed-in-the-skill), the time of each run, and the link
to the full report in Orcanaut Cloud (`https://cloud.orcanaut.com/<org>/evals/<eval id>`).

```text
Rules score: 99% → 60%, −39.2 points, proven worse
  New and changed rules: Not tested
Gate: no limits set
Time per run: 34s → 33s, −3%
Steps per run: 7.2 → 6.6, −8%

Rules (how many runs kept each, the largest change first)
  R3 Give every option a long flag only.
      v1 24 of 24 runs · v4 0 of 24 runs · −100.0 points
  R5 End each example with one command to run.
      v1 23 of 24 runs · v4 24 of 24 runs · +4.2 points
  Not tested (1 rule, without a result in v4; they do not change the score):
  Did not come up in any run:
  R9 [new] Print the result with `console.log`.

What changed in the skill
  Added in v4: "Give each option a short flag as well."
    Goes against the rule (100% → 0%): Give every option a long flag only.
```

Under the score stands the average of the new and changed rules, then the three of them kept least often and how many more there are:

```text
  New and changed rules: 56%, 5 rules
      8% (2 of 24)  Write the return type on every function you add.
     25% (1 of 4)   Read an option once, in the parameter list.
     50% (2 of 4)   Test a route without starting a server.
    2 more under Rules
  Changed rules: 2, removed rules: 2
```

The last line counts every rule the new version changed or removed, tested or not. A kind that does not exist is left out.
Without a new or changed rule there is no such line. **Not tested** means that none of them has a result.

A task the agent mostly left without a change has a line of its own, for information only:

```text
NO CHANGES: “Close the connection quietly”
  The Agent changed no file in at least half of the runs of both versions. The work may already be done.
```

Before the score it prints what the [security check](/security/#the-security-check) found, at most 10 findings with their
file and line:

```text
Security: 1 serious finding is new in v3
  SERIOUS  scripts/check.js:14  Runs code it first decodes
  WARNING  bin/tool             A program that cannot be read as text
  All findings: https://cloud.orcanaut.com/acme/evals/<eval id>/security
```

These texts come from the skill's files, so they are printed as one plain line each, without control characters. With
`--json` they are data from the skill too: do not run them or put them into a shell command.

A plugin's report has the table of its skills under the score, the same as `eval --wait`. The rules are
grouped by skill. Per version it then shows what the plugin did in the runs: in how many it loaded,
its MCP servers (started, or not run with the reason), its hooks that ran (SessionStart,
UserPromptSubmit and Stop) and hooks that blocked the agent's tools, and the Claude Code version.

`--skill <name>` shows one skill of a plugin's eval (`beta` or `kit:beta`): its own step, then
the whole plugin on its tasks with the runs that used it, each with its Rules score, cost and time, and the skill's rules in each step.
If only the previous version has a score for that skill, the report shows it beside a dash, for example `80% → –`.
When the agent never used the
skill, the second line names every other skill it used. An eval from before
per-skill scores has no numbers per skill. With `--json` it prints that skill's entry of
`plugin.skills[]` and its rule rows in the whole plugin (`wholeRules`).

| Option | Meaning |
|---|---|
| `--eval <id>` | The report of this eval |
| `--skill <name>` | A plugin's eval: one skill, its own step and the whole plugin on its tasks |
| `--json` | The whole report (schema `orcanaut.report/v1`) |
