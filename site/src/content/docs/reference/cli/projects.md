---
title: CLI · Projects
---

## Projects

A project is one test repository with its settings (eval budget, thresholds of the gate, the
agent). Every organization starts with a project `default` without a repository. Projects are
created in Orcanaut Cloud, where you pick the repository the Orcanaut GitHub App can see
(`https://cloud.orcanaut.com/<org>/projects`); the CLI lists them, runs their repo check and links
an existing project to a repository.

### `orcanaut project list`

Projects with their repository, repository status, latest check and eval budget. The default
project is marked; a project without a repository shows `-`.

### `orcanaut project check`

Run the repo check again: it checks that the GitHub App can read the repository's default branch,
validates settings and checks report support for a saved command. Both `tests.command` and `evalBudget`
are optional. The check does not run tests or detect a runner. It prints each step and what is missing; exit 0 when all
is well, 3 when something is missing, 4 when the check could not run.

| Option | Meaning |
|---|---|
| `--project <name>` | The project (default: `ORCANAUT_PROJECT`, else `project use`, else the project of this folder's `git remote origin`) |
| `--wait` | Wait for the result and print it; without it the check's result is in `project list` and in the project's settings |
| `--timeout <minutes>` | How long `--wait` waits (default 15) |

### `orcanaut project link [owner/repo]`

Link an existing project to a repository (the default project starts without one) or point it at
another; its eval history stays and a new repo check is queued. The repository is this folder's
`git remote origin` on GitHub unless named. The Orcanaut GitHub App must see it: install the app in
Orcanaut Cloud (`https://cloud.orcanaut.com/<org>/settings/connections`).

| Option | Meaning |
|---|---|
| `--project <name>` | The project (required, or `ORCANAUT_PROJECT` or `project use`) |

### `orcanaut project use <name>`

Choose the project for later project commands in the organization in use (stored per organization
in `config.json`), like `org use` for the organization. `--project` and `ORCANAUT_PROJECT` win over
it; without any of them, project commands use the project of this folder's `git remote origin`.

### `orcanaut project settings get [key]`

The project's settings: its eval budget (`evalBudget`) and every key of its settings document as
a dotted key with its value, numbers with their unit from the schema (`4 GB`, `20%`, `5 points`), with the settings version and the settings' JSON Schema on stderr. With a
key, only that value (text as is, anything else as JSON); exit 3 when it is not set.

| Option | Meaning |
|---|---|
| `--project <name>` | The project (default: as for `project check`) |

### `orcanaut project settings set <key> <value>`

Set one key and save the settings as a new version (the history stays in the cloud). The value is
read as JSON when it parses (`12`, `true`, `{"runs":5}`), else as text. The save sends
`If-Match` with the version it read: when someone saved meanwhile it is refused (exit 3); run it
again. `evalBudget` (or `budget`) sets the eval budget in US dollars instead: the
most one eval may spend. Only admins change a project's settings (exit 3 for a member). Keys carry no unit in their names; a key with one, such as `taskSets.budgetUsd`, is refused (exit 3) with the key to use.

The API checks every save against the [project settings schema v1](/reference/project-settings/): an
unknown key is refused (exit 3) with the key you probably meant. Every key is in the
[project settings reference](/reference/project-settings/); the common ones:

| Key | Meaning |
|---|---|
| `evalBudget` | The project's eval budget (USD, or `null` to clear it, so the plan's default applies) |
| `taskSets.target`, `taskSets.<skill>.target` | How many tasks Orcanaut generates for a skill (default 20) |
| `taskSets.difficulty`, `taskSets.<skill>.difficulty` | The mix of difficulties of generated tasks, in percent adding up to 100, e.g. `{"easy":20,"medium":40,"hard":40}` |
| `taskSets.calibration`, `taskSets.<skill>.calibration` | Calibration of generated tasks: `runs` without the skill per task (0 or `false` turns it off), the band `min` and `max` (percent) of runs that keep the rules without the skill, `rounds` of replacements (default `{"runs":2,"min":20,"max":80,"rounds":1}`; only tasks above `max` are dropped) |
| `taskSets.budget` | Generation and calibration per part in USD, capped by `evalBudget` and any lower `--budget` |
| `environment.resources.memory` | Memory of every sandbox, GB (0.5 to 8; the plan's cap applies) |
| `gate.rulesScore.maxDrop` | Maximum drop of the Rules score, in percent of the previous version's |
| `gate.rulesFollowed.maxDrop` | The older limit: maximum drop of the kept, tested rules, in points |
| `gate.timePerRun.maxIncrease`, `gate.costPerRun.maxIncrease` | Maximum increase per run in percent |
| `taskSets.<skill>.dir` | A folder of the repository to import the skill's eval tasks from |
| `runs` | Runs of each task per version |
| `thresholds.…` | The gate's thresholds |
| `agent.model`, `tests.command`, `tests.install`, `environment.…` | The agent, the repository's test commands and the sandbox |

| Option | Meaning |
|---|---|
| `--project <name>` | The project (default: as for `project check`) |

### `orcanaut project settings validate [file]`

Check a settings document against the [project settings schema](/reference/project-settings/) before
saving it: a JSON file, or without one the project's current settings (useful after the schema became
strict: keys saved earlier that are no longer accepted show up here). Unknown keys are errors, with the
closest valid key. The schema is the API's (`GET /v2/schemas/project-settings`, no sign-in needed), or
the one bundled with this CLI version with `--offline` or when the API cannot be reached. Exit 0 when
valid, 3 when not; `--json` prints `{ valid, source, schema, issues }`.

The CLI also checks calibration percentages and their order, and that difficulty percentages add up to 100. Offline validation uses the rules bundled with the installed version.

For help in your editor, put `"$schema": "https://docs.orcanaut.com/schemas/project-settings-v3.json"`
at the top of the file; the API accepts the key.

| Option | Meaning |
|---|---|
| `--project <name>` | The project whose settings to check when no file is given (default: as for `project check`) |
| `--offline` | Use the schema bundled with this CLI version, not the API's |

### `orcanaut project settings unset <key>`

Remove one key and save a new settings version (nothing is saved when it is not set). `unset
evalBudget` clears the eval budget.

| Option | Meaning |
|---|---|
| `--project <name>` | The project (default: as for `project check`) |
