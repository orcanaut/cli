---
title: CLI reference
description: Every command, option, exit code and setting of the Orcanaut CLI.
---

Every command talks to the Orcanaut API (`https://api.orcanaut.com`); evals never run on your machine. Only
[`tasks validate`](#orcanaut-tasks-validate-dir) runs your project's install and test commands there.
`orcanaut <command> --help` prints the same options. `--org <org>` works with every command except
`login` and `logout`, before or after the command name; `--json` prints the API's answer as JSON on
stdout (messages and progress always go to stderr).

## Sign-in and organizations

### `orcanaut login`

Sign in with GitHub through the device flow: the CLI prints a one-time code and opens
`https://github.com/login/device`; enter the code there. The user token (`orc_u_…`) is stored in
`credentials.json` in the config folder, mode 0600. Your first sign-in creates an organization
named after your GitHub login; when no organization is chosen, `login` selects the API's default,
so you need no `org use`.

| Option | Meaning |
|---|---|
| `--no-browser` | Print the link only; do not open the browser |

### `orcanaut logout`

Revoke the token on the server and delete it locally. API tokens (`ORCANAUT_TOKEN`) are revoked in
Orcanaut Cloud.

### `orcanaut whoami`

Who is signed in, your organizations and the one in use (marked `(default)` when it is the API's
default). With an API token: that it is one and the organization from `--org` or `ORCANAUT_ORG`;
the token is checked with the API first, so a revoked or expired token exits 3.

### `orcanaut org use <org>`

Choose the organization for later commands (stored in `config.json`). `--org` and `ORCANAUT_ORG`
win over it.

### `orcanaut org list`

Your organizations with your role; `*` marks the one in use.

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
that the project's settings are valid and that `tests.command` is set, and lists what an eval still
needs (`tests.command`, `evalBudget`). It prints each step and what is missing; exit 0 when all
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
a dotted key with its value, numbers with their unit from the schema (`$5`, `8 GB`, `20%`, `5 points`), with the settings version and the settings' JSON Schema on stderr. With a
key, only that value (text as is, anything else as JSON); exit 3 when it is not set.

| Option | Meaning |
|---|---|
| `--project <name>` | The project (default: as for `project check`) |

### `orcanaut project settings set <key> <value>`

Set one key and save the settings as a new version (the history stays in the cloud). The value is
read as JSON when it parses (`12`, `true`, `{"runs":5}`), else as text. The save sends
`If-Match` with the version it read: when someone saved meanwhile it is refused (exit 3); run it
again. `evalBudget` (or `budget`) sets the eval budget in US dollars instead: the
most one eval may spend. Only admins change a project's settings (exit 3 for a member). Keys carry no unit in their names; a key with one, such as `packs.budgetUsd`, is refused (exit 3) with the key to use.

The API checks every save against the [project settings schema v1](/reference/project-settings/): an
unknown key is refused (exit 3) with the key you probably meant. Every key is in the
[project settings reference](/reference/project-settings/); the common ones:

| Key | Meaning |
|---|---|
| `evalBudget` | The project's eval budget (at least $0.0001, or `null` to clear it, so the plan's default applies) |
| `packs.target`, `packs.<skill>.target` | How many tasks Orcanaut generates for a skill (default 20) |
| `packs.difficulty`, `packs.<skill>.difficulty` | The mix of difficulties of generated tasks, in percent adding up to 100, e.g. `{"easy":20,"medium":40,"hard":40}` |
| `packs.calibration`, `packs.<skill>.calibration` | Calibration of generated tasks: `runs` without the skill per task (0 or `false` turns it off), the band `min` and `max` (percent) of runs that pass without the skill, `rounds` of replacements (default `{"runs":2,"min":20,"max":80,"rounds":1}`; only tasks above `max` are dropped) |
| `packs.budget` | Generation and calibration per part (default $30), capped by `evalBudget` and any lower `--budget` |
| `environment.resources.memory` | Memory of every sandbox, GB (0.5 to 8; the plan's cap applies) |
| `gate.rulesFollowed.maxDrop`, `gate.taskWorks.maxDrop`, `gate.success.maxDrop` | Maximum drop in points for the checks of current rules, the task's own tests, or both together |
| `gate.timePerRun.maxIncrease`, `gate.costPerRun.maxIncrease` | Maximum increase per run in percent |
| `packs.<skill>.dir` | A folder of the repository to import the skill's eval tasks from |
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
closest valid key. The schema is the API's (`GET /v1/schemas/project-settings`, no sign-in needed), or
the one bundled with this CLI version with `--offline` or when the API cannot be reached. Exit 0 when
valid, 3 when not; `--json` prints `{ valid, source, schema, issues }`.

The CLI also checks calibration percentages and their order, and that difficulty percentages add up to 100. Offline validation uses the rules bundled with the installed version.

For help in your editor, put `"$schema": "https://docs.orcanaut.com/schemas/project-settings-v1.json"`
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

## Organization administration (in Orcanaut Cloud)

The CLI is for working with skills and evals. The organization is administered in Orcanaut Cloud, in its
settings; the CLI has no commands for it:

| Task | Where |
|---|---|
| Members: invite by GitHub login, change a role, remove | `https://cloud.orcanaut.com/<org>/settings/members` |
| API tokens: create, revoke | `https://cloud.orcanaut.com/<org>/settings/tokens` |
| GitHub connection (the Orcanaut GitHub App) | `https://cloud.orcanaut.com/<org>/settings/connections` |
| Billing | `https://cloud.orcanaut.com/<org>/settings/billing` |
| Organization name, monthly budget, default project | `https://cloud.orcanaut.com/<org>/settings` |
| A new project | `https://cloud.orcanaut.com/<org>/projects` |
| A project's settings (also `orcanaut project settings`) | `https://cloud.orcanaut.com/<org>/projects/<project>/settings` |

## Skills

A skill is a folder with `SKILL.md` at the top (the Agent Skills format: `name` and `description`
in the YAML frontmatter). Each new content is a new version with the previous one as its parent.

### `orcanaut push <folder>`

Check the folder, hash it and upload it as a new version (with `--preview`, as a [preview](#previews)). `--kind` is required: say whether the folder
is a skill or a plugin (without it, push stops before any request). A skill (`--kind skill`) needs
`SKILL.md` at the top. A plugin (`--kind plugin`) needs a manifest (`.claude-plugin/plugin.json`, or `.codex-plugin/`,
`.cursor-plugin/` or a root `plugin.json`) and at least one skill (`skills/<name>/SKILL.md`), each with a
`name` and `description`. The plugin name comes from the manifest. Orcanaut checks the folder against the kind again
before storing it and refuses one that is the other kind; for a plugin the CLI then lists what
Orcanaut found: its skills, agents, commands, hooks, MCP servers, other parts and the files its skills share, what changed since
the version it is compared with, and the skills no task tests yet. A name keeps its kind: a
skill cannot get a plugin version. Content that is already a
version uploads nothing (`unchanged`). Symbolic links and special files are refused; at most 20,000 files, 50 MiB
unpacked and 10 MiB compressed. The same upload limits apply to eval tasks.

Push leaves out what does not belong in a skill and says what it left out: `.git/`, `node_modules/`
and other dependency folders, OS files (`.DS_Store`), secrets (`.env`, `.env.*` except
`.env.example`, `.npmrc`, `.pypirc`, `.netrc`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, SSH keys), and everything the folder's
`.gitignore` files (at any level) and an `.orcanautignore` at the top leave out (gitignore syntax;
`!pattern` brings a file back). `SKILL.md` at the top, and a plugin's manifest, are always uploaded. Without `--project` a new skill goes to the organization's default
project (with a project-scoped `ORCANAUT_TOKEN`, to the token's project); in a terminal the CLI offers the project of this folder's git remote instead. Push says which project the skill is in. Push never
starts an eval.

Push does not wait for the skill's rules, unless you add `--wait`. Orcanaut finds them in the background after the push: it sends `SKILL.md` and the text
files it names to a model, and the organization pays the cost from its [credits](/plans/#what-a-push-costs). A push never fails or
waits because of credits. [What is sent](/security/#analysis-after-a-push) says exactly which files and when none.

Push prints a link to the page where the analysis runs. With `--wait` it waits for the end, at most about 10 minutes, and says what was found:

```text
Analysis: 17 rules, 1 new, 1 changed, 2 without a task ($0.01)
```

An analysis that fails does not fail the push: the exit code stays 0, a warning says why, and the rules are an estimate. In `--json`,
`analysis` has `status` (`queued`, `running`, `done`, `failed` or `skipped`) and `url`; with `--wait` also `reason`, `costUsd`, `steps` and
`rules` (`source`, `total`, `new`, `changed`, `removed`, `withoutTask`). It is `null` when no analysis was needed.

When the rule files are unchanged, the version can inherit its parent's list. Run `orcanaut tasks instructions <name> --kind <kind> --version <n>` to check
which rules still need tasks. Push flags new or revised rules that need tasks. If only an earlier list
is available, push can ask you to update the mapping.

Push warns when a file likely holds a secret (known key formats), with the file and line, never the value. The version is
stored, but it cannot be published to the [Skill Registry](/cloud/skills/#skill-registry). Replace the key: every member can read that version.

For a skill selected for the Skill Registry, push reports what MCP offers or why publication is on hold.
An unchanged push can match an older version. Check `registryStatus.publishedVersion` in `--json` for the
version offered at push time (`null` if none). Older clients may call an older passing version the latest.
Upgrade the CLI or check **Published version** on the skill page.
Such a push is refused, and nothing is stored, when a file likely holds a secret or when agents could not load the skill.

| Option | Meaning |
|---|---|
| `--kind <kind>` | Required: `skill` or `plugin` |
| `--name <name>` | Orcanaut name, up to 63 characters (defaults to the name in `SKILL.md` or the plugin manifest) |
| `--project <name>` | Put the skill in this project in the same request |
| `--preview` | Push a preview, not a version (see below) |
| `--wait` | Wait until the skill's rules are found, at most about 10 minutes; the exit code stays that of the push |

#### Skill lint

Before sign-in or any network request, push checks the files left after ignore rules.
This runs even with `--preview`, `--name` or unchanged content. For plugins it checks
each skill, including folders listed in the manifest's `skills`. Lint runs no scripts
or agents, uses no sandbox and costs no credits. It is separate from secret scanning,
MCP checks, the Rules score and the eval gate.

**Errors stop the push (exit 3).** Start each `SKILL.md` with a YAML mapping between
two `---` lines. Keep this header within 1 MiB. Remove duplicate keys and check these fields.

- `name` must be a string of 1–64 lowercase letters (a–z) or digits, with single hyphens
  allowed between groups. For a 64-character name, pass a shorter Orcanaut name with
  `--name`. The name in the file must still be valid.
- `description` must be a nonblank string of up to 1,024 characters.
- Optional `metadata` must map strings to strings. Quote numbers and booleans.
- Optional `compatibility` must be a nonblank string of up to 500 characters.

**Warnings allow the push.** Match the folder to the skill name and keep the file
within 500 lines. Check local Markdown links and script paths such as `python scripts/run.py`
against the files included in the upload. Lint also flags these exact descriptions after
trimming spaces, ignoring case and an optional final period — “a skill”, “this is a skill”,
“test”, “test skill”, “example skill”, “does things” and “helps with tasks”.

`orcanaut push ./tools --kind plugin --preview --json` returns `lint.checked` (skills
checked) and up to 100 entries in `lint.issues`, errors first. Each has a severity,
code, upload-relative path, optional line (starting at 1) and a suggested fix.
On a lint failure stdout includes `ok: false`, `errors` and `lint`. The top-level result
includes local checks. A missing or null result on a stored version or preview means
no result is available.

#### Previews

`--preview` pushes the folder as a preview for a pull request: it never gets a version number and never
becomes the latest version, so a pull request can be evaluated before it is merged. Its label is
`preview-pr<number>-<first 7 characters of the content's SHA-256>` (`preview-<12 characters>`
outside a pull request; a few more characters if two previews would share one). In a GitHub Actions
`pull_request` job push takes the pull request's number and head commit from the job; elsewhere it
works without them. Pushing the same content again in the same pull request is the same preview, with
the newest head commit. Evaluate it with `orcanaut eval <skill> --version <label>`: it is compared with
the latest version when the eval starts (`--against` is refused). A preview is deleted 30 days
after its last push or eval; the reports of its evals stay. `--json` prints the label (`preview.label`).

In a `pull_request` job without `--preview`, push warns that it makes a new version from the pull request.
When a later normal push uploads the same content as an evaluated preview, push shows that eval's
verdict, its date and settings version, and whether it holds for the new version: only when it ran on
the skill's project and was compared with the new version's parent.

### `orcanaut skill list`

Skills with their latest version, whether they are in the [Skill Registry](/cloud/skills/#skill-registry), and project.

| Option | Meaning |
|---|---|
| `--project <name>` | Only this project's skills |

### `orcanaut skill assign <skill>`

Move a skill or plugin to another project; its evals run there. Every skill is in a project, so it can be moved, not taken
out. Earlier evals stay with the old project. Once it has evals, or a limit looser than its project's, only an admin moves it.

| Option | Meaning |
|---|---|
| `--project <name>` | The project (required) |

### `orcanaut skill settings get <skill> [key]`

What evals of a skill or plugin run with: the eval budget, every gate limit and the required rules, each with where it was
set (the skill, the project, the organization or the plan's default) and, for a limit looser than the project's, the admin
who loosened it. With a key, only that value; exit 3 when it is not set. `--json` has the skill's own `settings`, what is
`inherited` and what is `effective`. See [Limits of one skill](/concepts/gate/#limits-of-one-skill).

```text
KEY                          VALUE      SET IN
evalBudget                   $12.00     skill
gate.taskWorks.maxDrop       10 points  skill
gate.costPerRun.maxIncrease  50%        skill, loosened by ana
gate.requiredRules           R1, R4     skill
```

### `orcanaut skill settings set <skill> <key> <value>`

Set one key of the skill's own settings and save them as a new version. Keys: `evalBudget` (USD), the limits
`gate.rulesFollowed.maxDrop`, `gate.taskWorks.maxDrop`, `gate.success.maxDrop`, `gate.passHatK.maxDrop` (points),
`gate.costPerRun.maxIncrease`, `gate.timePerRun.maxIncrease`, `gate.tokens.maxIncrease`, `gate.floor.successRate` (percent),
and `gate.requiredRules` (rule IDs, `R1,R4`). A limit looser than the project's needs an admin (exit 3). API tokens cannot
change these settings.

### `orcanaut skill settings unset <skill> <key>`

Remove one key, so the project's value applies again, and save a new version. Nothing is saved when it is not set.

### `orcanaut skill show <skill>`

A version as it was pushed: prints `SKILL.md`, or another file, or the list of files. The text
goes to stdout and the version line to stderr, so it pipes cleanly. Binary files and files over
512 KB are not printed (exit 3).

| Option | Meaning |
|---|---|
| `--version <vN>` | The version (`v3`, `3` or `latest`; default `latest`) |
| `--file <path>` | This file instead of `SKILL.md` (a path inside the skill folder) |
| `--files` | List the version's files with their size |

### `orcanaut skill diff <skill> <vA> <vB>`

Unified diff of every changed file from version `vA` to `vB` (`v3`, `3` or `latest`). A binary
or too large file is named without a diff; the summary (files changed, lines added and removed)
goes to stderr.

## Eval tasks

Eval tasks are what an eval gives the agent to do, stored in Orcanaut Cloud per project and skill. Your own agent
writes them, or the cloud generates them from the project's repository, and Orcanaut checks every task (its tests fail
without the reference solution and pass with it). They are stored as numbered sets: the current set is the newest ready
one, and evals on the same set compare.

The commands say pack: on disk, a set of eval tasks is a folder with `pack.yaml` at the top, which holds
what the tasks have in common.

### `orcanaut tasks list`

The skill's sets of tasks on its project, newest first: number (the current one marked), origin
(`generated`, `repo` for an import, `pushed (CLI)` for tasks you wrote and pushed), status, whether
it is verified, tasks, commit, hash and when it was made. Both the table and `--json` follow all pages. If the history exceeds 100 pages, the command exits with code 4 without printing a partial list.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill (required) |

### `orcanaut tasks show`

The skill's current tasks: where they come from (generated by Orcanaut, imported, or
pushed from the CLI), the commit they were made on, when, and that they are verified; a set being made
or verified, with its progress; and a newer set whose verification failed, with every task's
outcome.

`--task <id>` prints one of these tasks instead: its title, its description and its
[acceptance criteria](/guides/author-a-task-pack/#instructionmd) as a list. A task written before that form has its whole text
as the description. For a plugin the task is found in any part.

For a plugin, `tasks show` displays each part, including verification failures, and `tasks list` shows the part name. A single `--wait` timeout covers all parts, reconnections and the final read. If that read times out, the CLI uses the terminal event.

Generated tasks are calibrated in the cloud, within the budget for each part (default $30, reduced by any lower
`packs.budget`, `evalBudget` or `--budget`). During calibration, the agent without the skill runs every task up to a few times (2 by default,
stopping early once a task has failed), and tasks whose rules it keeps anyway (in more than 80% of the runs by default) are
dropped and replaced, while the others stay: that is where the skill can help. For such tasks
`tasks show` prints a `Calibrated:` line (runs per task, how many tasks were dropped and why, rounds
of replacements, cost)
and a `WITHOUT SKILL` column with how often each task passed without the skill, e.g. `67% (2/3)`.

Both arms of an eval get the same task instruction, so a generated task's instruction describes
only the change wanted, never the skill's rules: the rule checks do that. Every instruction is
checked against the skill's text, and a task that still gives a rule away is not used.
`tasks show` prints a `Rules hidden from the tasks:` line for them, with how many drafts were
rewritten and tasks removed.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill (required) |
| `--task <id>` | One task in full: its title, description and acceptance criteria |

### `orcanaut tasks cancel <id>`

Permanently stop making a set of tasks that no eval started, also a paused one. Charges remain. Evals waiting for these tasks need a new start.
For tasks an eval is making, cancel that eval instead. Find IDs with `orcanaut tasks list --skill <name>`.
Supports `--org` and `--json`.

### `orcanaut tasks resume <id>`

Go on making a paused set of tasks that no eval started, from the tasks it saved. This spends credits. Use `--budget <usd>` to set the budget
for remaining work (defaults to the project's eval budget). Supports `--org` and `--json`.

### `orcanaut tasks generate`

Make eval tasks in the cloud, on Team and Enterprise (on the Developer plan your own agent writes the tasks). The first
eval of a skill does this on its own when there are no tasks;
run it yourself to see the tasks before an eval. It is refused when the skill has tasks already,
unless `--regenerate`. To write them on your own machine with your own coding agent instead, see
[`tasks instructions`](#orcanaut-tasks-instructions-name).

For a plugin, it makes one set of tasks per skill of the plugin's newest version. Each set is a
part of the plugin's tasks. A skill whose part is verified keeps it, unless `--regenerate`. Each skill gets its own budget. Boundary
tasks (where no skill, or another one, should be used) are not generated; write them with `tasks instructions` and
`tasks push`. `--wait` follows each part.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (required) |
| `--regenerate` | Make new tasks although there are some; the current ones stay until the new ones are ready |
| `--budget <usd>` | The most the tasks may cost (a plugin: the tasks of each skill). The default cap is the lowest of $30, the project's `packs.budget` and its eval budget. Generation needs at least $1 per part. When it runs out, making them pauses and keeps the finished tasks |
| `--wait` | Follow the progress; exit 0 when the tasks are ready, 4 otherwise |
| `--timeout <minutes>` | How long `--wait` waits (default 240) |

### `orcanaut tasks instructions [name]`

Print the document your own coding agent (Claude Code, Codex or another) follows to write eval
tasks **on this machine** for a skill or plugin you uploaded with
[`push`](#orcanaut-push-folder) (`--kind`). It costs no credits: the agent runs on your machine and
your own subscription. The CLI starts no agent; give the text to yours, or let your agent run the
command itself (see `--bootstrap` and [Write eval tasks with your agent](/guides/write-a-pack-with-your-agent/)).

Run it in your checkout of the project's repository. The CLI checks that `name` was uploaded as
`--kind`, downloads the uploaded version's files to a temporary folder (only read by the agent),
reads the project's test command and number of tasks from its settings, fetches Orcanaut's generation
instructions (free on every plan; you need to be signed in and online), and creates `pack.yaml` if missing in
the tasks' folder, `.orcanaut/packs/<kind>/<name>` by default. Existing files stay untouched. Review
the proposed manifest metadata, especially `skillVersion` and `commit`, before uploading. An unreadable
or invalid manifest stops the command with exit code 3.

The document lists existing tasks and the current version's rules when available. To keep the extracted
list, omit `rules` from `pack.yaml`. Copy the exact id and text of each checked rule into `task.yaml`
and set `skillVersion` for each task you write. Keep explicit lists and review [their mapping](/guides/write-a-pack-with-your-agent/#a-new-version)
before pushing. If the current list is unavailable, the document uses the nearest earlier list when supplied.
A plugin's tasks have one part per skill of the plugin (`skills/<skill>/`) and
`boundary/` for tasks between two skills.

Before anything is written the command checks what every task would fail on. It exits 3 when the commit
you are on has no `AGENTS.md` or `CLAUDE.md` at the top, and it warns when that commit is on no remote
branch or when the test command seems to write no test report (for example `npm test`).

The document then tells the agent to build every task in a temporary git worktree (your working
tree is never touched), to run [`tasks validate --json`](#orcanaut-tasks-validate-dir) and fix what
it reports, and to upload the pack with [`tasks push`](#orcanaut-tasks-push-dir). The agent runs
commands in the worktree (it builds and runs the tests), so use it only on a repository you trust.

| Option | Meaning |
|---|---|
| `--kind <kind>` | `skill` or `plugin`: what `name` was uploaded as (required, unless `--bootstrap`) |
| `--version <vN>` | The uploaded version to write against (default: latest) |
| `--out <dir>` | The folder of the tasks (default: `.orcanaut/packs/<kind>/<name>` of the repository) |
| `--repo <path>` | Your checkout of the project's repository (default: this folder) |
| `--target <n>` | Tasks to aim for, 1 to 100 (default: the project's `packs.target`, else 20) |
| `--test-command <cmd>` | The test command (default: the project's `tests.command`); its per-test report (JUnit or TRX) must land in `/logs/verifier`; Orcanaut adds the reporter to `dotnet test`, `pytest`, `vitest` and `node --test` |
| `--install-command <cmd>` | The install command (default: the project's `tests.install`) |
| `--project <name>` | The project whose settings give the commands and the size (default: the skill's project) |
| `--bootstrap <agent>` | Print instead a short file that teaches your agent to start with this command: `claude-code` (a `SKILL.md`) or `codex` (a section for `AGENTS.md`); works offline |
| `--json` | `{ skill, kind, version, packDir, skillDir, commit, target, instructions: { version, sha256 }, warnings, document }` |

### `orcanaut tasks pull <skill>`

Write the current tasks of a skill or plugin, the ones new evals run, to their folder in this checkout, so that your
agent can add more. Then run [`tasks instructions`](#orcanaut-tasks-instructions-name), check with
[`tasks validate`](#orcanaut-tasks-validate-dir) and push with [`tasks push`](#orcanaut-tasks-push-dir). A push replaces
all the tasks, so pull first when they are not on your machine. It costs no credits and works with all eval tasks,
also those Orcanaut generated. It needs the same permission as reading the tasks, and a token of one project
reads only that project's tasks.

Local work is never overwritten: when the folder has other content, the command names the files, writes nothing and
exits 3. The command writes only inside that folder and refuses symbolic links.

| Option | Meaning |
|---|---|
| `--out <dir>` | The folder of the tasks (default: `.orcanaut/packs/<kind>/<name>` at the top of the repository) |
| `--replace` | Delete the content of the folder and take the current tasks instead. It deletes only a folder whose `pack.yaml` names this skill |
| `--json` | The folder, the numbers of the sets and how many files and tasks it has, as JSON |

### `orcanaut tasks spec`

Print the format of eval tasks (version 1): the folder layout and the JSON Schema of `pack.yaml` and
`task.yaml`. Works offline. See [Eval task format](/guides/author-a-task-pack/).

| Option | Meaning |
|---|---|
| `--json` | The JSON Schema only (also at `https://docs.orcanaut.com/schemas/task-pack-v1.json`) |

### `orcanaut tasks validate <dir>`

Use only trusted repositories and tasks. A temporary worktree runs code on your machine.
To inspect unfamiliar tasks without running their tests or contacting the API, use `--no-run --no-rules-check`.

[Optional validation files](/guides/author-a-task-pack/#optional-validation-files) enable extra checks.
These tasks use the full test command without `testArgs`. Local results include `tasks[].validation`.
They follow the same rules as Orcanaut's check after a push. `off` lists the task's own tests that refuse a second correct
solution and are switched off. A missing or uncertain review stays visible even when local tests pass.
Basic tasks retain their existing checks.

Check eval tasks on your machine, with no Docker. First the format (every problem named by file, exit
3; an `instruction.md` without a title is only a warning, also in `warnings` of `--json`). Then every task's instruction is matched against the text of the uploaded skill (its names,
distinctive tokens, formats and rule phrases; a token or format your repository already has at the
task's starting commit does not count): an instruction that gives a rule away fails its task. A plain
name that the skill uses only in its example code (`HouseNumber` in an example migration) is only a
warning that names it, since the task may well ask to build exactly that. This
match runs in the API and costs no tokens; offline or signed out it is skipped with a warning, and
Orcanaut runs it again on push. A request rejected for an invalid `kind` or missing version exits with code 3.
The CLI checks YAML sizes before parsing (256 KiB for `pack.yaml`, 64 KiB per `task.yaml`, 2 MiB combined across up to 200 plugin parts). Then, for every task, in a temporary git worktree of your checkout (your working tree is never
touched): the install command, the task's hidden tests copied in, the test command (with the task's
`testArgs`) must **fail** at `baseCommit`; then `solution.patch` is applied and the whole suite must
**pass**; then, for each rule in the task's `rules` (check V4), the worktree is reset, the tests copied
in again and `rule-broken/<rule>.patch` applied: the test command (with `testArgs`) must write a test
report (JUnit `junit.xml` or TRX `*.trx` in `/logs/verifier`; the reporter is added to `dotnet test`, `pytest`,
`vitest` and `node --test`, right after the runner) in which at least one of the rule's tests fails and every other passes. A task without rules
fails. One line per task (`PASS` or `FAIL` with why) and the logs folder. The test and install
commands come from the project's settings (`tests.command`, `tests.install`; the project of
`pack.yaml`'s `repo`), or from `--test-command`.

Commands from the project's settings run on your computer, so the CLI shows them and asks before the first run, and
again when one has changed. It keeps what you accepted in `config.json`. Without a terminal (CI, a coding agent) it stops
with exit 3 until you have accepted them in a terminal, or you pass `--accept-commands`. Your own `--test-command` and
`--install-command` are never asked about. The commands do not get `ORCANAUT_TOKEN`.

`tasks validate` also warns when a starting commit is not pushed
to GitHub, and refuses one without `AGENTS.md` or `CLAUDE.md`.

Exit codes: 0 every task passes, 1 a task fails the check, 3 the format, the repository or the
commands need fixing.

| Option | Meaning |
|---|---|
| `--skill <skill>` | Check that `pack.yaml` names this skill |
| `--repo <path>` | Your checkout of the project's repository (default: the current folder) |
| `--test-command <cmd>` | The test command (default: the project's `tests.command`); `/logs/verifier` in it becomes a folder of the check, where the JUnit (`junit.xml`) or TRX (`*.trx`) report is read; `dotnet test`, `pytest`, `vitest` and `node --test` get the reporter added |
| `--install-command <cmd>` | The install command (default: the project's `tests.install`) |
| `--project <name>` | The project whose settings give the commands |
| `--accept-commands` | Run the project's commands without asking, this once (for CI); nothing is remembered |
| `--task <id...>` | Only these tasks (for a plugin, `skills/<skill>/<id>` or the bare id); one that is not in the folder is exit 3 |
| `--no-rules-check` | Skip matching the instructions against the skill's text |
| `--no-run` | Check the format and the instructions only; run no tests |
| `--timeout <minutes>` | How long one command may run (default 15); then it is ended with everything it started |
| `--json` | `{ ok, errors, tasks: [{ id, status, reason, seconds, logs, ruleBroken: { rules, seconds } }], ruleBroken: { tasks, rules, seconds, totalSeconds }, rulesCheck: { status, reason, leaks }, logs }` |

### `orcanaut tasks push <dir>`

Upload eval tasks you wrote for a skill or plugin (`pack.yaml`'s `skill`). The CLI checks the format
first; the API checks it again, that `pack.yaml`'s `kind` is what the name was uploaded as, that
its `repo` is the skill's project, and matches every instruction against the skill's text as
`tasks validate` does. A plugin's tasks are stored as one set per part (each skill, and `boundary`);
a part whose files did not change keeps its current set, and the answer lists it as unchanged. A skill's tasks
without a change stay too, and nothing is checked again (with `--calibrate` it is). Otherwise the tasks become the skill's
next set, **unverified**: Orcanaut checks every task again in the project's sandbox (fails without
the reference solution, passes with it, each rule-broken answer fails only its rule's tests; tests
without network). Then it replaces the current one for new evals. While it is checked, evals of the skill
refuse to start (`pack_unverified`). When it fails, `tasks show` lists every task's outcome, evals go on using the set
before it, and you push the fixed tasks again. The check bills sandbox time only, no model tokens; with `--wait`
the line of a verified set also shows what the rule-broken answers took (rules, seconds, dollars).

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (default: `pack.yaml`'s `skill`; when given, it must match) |
| `--project <name>` | Make sure the skill runs on this project (else exit 3) |
| `--confirm-validation` | Required for tasks with optional validation files. Approve additional sandbox time. Verification reserves $1 per changed part, or uses the budget for tasks up to $30 per part with `--calibrate`. Validation adds no model calls |
| `--calibrate` | Also have the agent without the skill run every task to measure how often it keeps the rules anyway (costs tokens; no task is dropped; not on Developer) |
| `--wait` | Follow the verification; exit 0 when verified, 1 when a task failed it, 4 otherwise |
| `--timeout <minutes>` | How long `--wait` waits (default 60) |
| `--json` | The set of tasks as JSON |

## Evals and reports

### `orcanaut eval <skill> [id]`

**Re-verify archived runs.** Use `orcanaut eval re-verify <eval-id> --tasks <id>` to check compatibility and preview the cost.
Find the ID of a newer verified set of tasks with `orcanaut tasks list --skill <skill>`.
Only completed skill version evals with a complete archive are eligible. Plugin and preview evals are unsupported.
Incompatible tasks or a missing archive stop the request. No agents run.

- `--tasks <id>` selects the set with the corrected tasks. The default preview returns `quote` and `reverify.maxCostUsd` with `--json`.
- `--confirm <quote>` and `--max-cost <usd>` together authorize sandbox charges. Use the values from the preview after reviewing the price. If the quote changes, preview again.
- `--wait` follows the new eval and returns its gate exit code. Use `orcanaut status --eval <new-id>` and `orcanaut report --eval <new-id>` for the separate result. The original report, gate and baseline stay unchanged. You can cancel a re-verification. Resume is unavailable.

The estimate comes from how long the tests took in the original eval. The maximum is at most five times the estimate and at least $0.50, or the eval budget when that is lower. If the eval budget is below the estimate, raise it first. A re-verification that reaches the maximum stops, keeps the tasks it has finished and exits 2 with `--wait`. The original eval stays unchanged. A new preview with the same tasks starts from the beginning and is priced by the test times measured before the stop.

For a further correction, start from the original eval. If the same correction already exists, the CLI exits 3 and points to its eval ID (`error.details.evalId` with `--json`).

On the web, open **Re-verify** on the original eval and select **Check compatibility** before approving the cost.

Use `orcanaut eval cancel <id>` to stop a running or paused eval permanently, including the tasks it was still making.
History and charges remain. Tasks another eval is making stay untouched. Only `--org` and `--json` apply.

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

The estimate counts the runs (tasks × runs × 2 versions) at the price of a run, taken from earlier
runs of the skill on the project (else of the organization, else a cautious default), plus the
tasks when the eval makes them first. When it is above the eval's budget or what is left of the
month, it prints a warning with how many tasks likely fit; use `--limit` for fewer.

```text
Estimate: $7.20 for 48 runs (8 tasks x 3 runs x 2 versions) at about $0.15 a run (from earlier runs of this skill on this project); budget $5.00
Warning: The estimate ($7.20) is above this eval's budget ($5.00). About 5 of the 8 tasks fit: use a task limit of 5, or raise the budget.
```

**A plugin** (pushed with `--kind plugin`) is evaluated in steps: each changed skill alone (the plugin with only that skill), then always the whole
plugin on every skill's tasks and the boundary tasks; on the first eval every skill runs alone. The
tasks come from the plugin's own, one part per skill (pushed, or generated with `tasks generate`). On the Developer plan each step runs
at most 4 tasks per skill (the first task ids alphabetically, the same for both versions);
`--limit` lowers that number per skill. A skill also runs alone when a shared file it uses changed. Before the
start, `--dry-run` lists every step with its tasks, its part of the price and why it runs, and the
skills without tasks. An eval whose estimate
does not fit the credits left is refused before it starts (`402 estimate_exceeds_credits`), saying
how many tasks per skill would fit. The whole plugin decides the verdict; a skill that fails alone
holds a pass at INCONCLUSIVE unless the whole plugin is proven not worse on that skill's tasks for
every limit you set, and the reasons name the skill and the limit it missed.

```text
  checkout-fix alone   8 tasks  $2.88  changed
  api-review alone     6 tasks  $2.16  uses shared/style.md, which changed
  whole plugin        21 tasks  $7.56  decides the result
Estimate: $12.60 for 210 runs (35 tasks x 3 runs x 2 versions) at about $0.06 a run (from earlier runs of this skill on this project); budget $20.00
Not tested: release-notes (no tasks)
```

With `--wait` a table shows each skill, the failed ones first: the gate of its own step (`Unchanged` for a skill the version does not
change, which does not run alone), its [Rules score](/concepts/reports/#the-rules-score) alone and in the whole plugin (previous → new), and on how many of its tasks the
agent used it. When a step's gate was read from the success rate, the runs that passed the rule checks and the task's own tests, it is under the
rules; another measure is named, for example `by cost per run`. Without measured rules the table has the success rate only.
A skill the agent never used has a line under the table: the other skill it used most, where it comes from and in how many
runs of the whole plugin, for example `Not used: help-text. The agent used commander-options from the repository in 6 of 6 runs.`
See [Plugins](/concepts/evals/#plugins).

```text
Verdict: FAIL (review-kit v6 → v7 on shop)
Rules score of each skill:
  SKILL          GATE        ALONE      IN THE PLUGIN  USED ON
  checkout-fix   FAIL        88% → 46%  88% → 50%      8 of 8 tasks
  api-review     PASS        83% → 89%  83% → 79%      2 of 6 tasks
  help-text      Unchanged   -          80% → 80%      5 of 5 tasks
  release-notes  Not tested  -          no tasks       -
One skill: orcanaut report --eval <id> --skill checkout-fix
```

If the LLM budget runs out while the agents run, the eval **pauses**: the valid runs are kept,
the report covers the tasks that have all their runs, and the verdict is INCONCLUSIVE (exit code 2)
until it is continued. Without gate rules it says that the result is partial; the exit code is 2 as well.
`orcanaut eval resume <id>` continues it with a new budget (`--budget`,
at least $0.0001, defaulting to the skill's or the project's eval budget). Only the missing runs run, on the same commit and tasks.
A changed repository or deleted preview prevents resuming the eval (`409 conflict`). If an eval reports `409 pack_paused`, continue the eval that makes the tasks, or use `orcanaut tasks resume <packId>` when no eval does. Check `orcanaut status --eval <id>` again for availability. Generating tasks or resuming it requires at least $1 per part after the project's caps apply. A lower amount returns `422 pack_budget_too_small`.
Like a start, it is refused when the plan does not allow it (`403 plan_limit`), when the plan's evals at a time are all queued or running (`409 concurrency_limit`), or the new budget
does not fit into the month (`402 budget_exceeded`). An eval that an infrastructure error ended (exit code 4,
its reason starts with `infra:`) is continued the same way from its finished runs. `--wait` and `--timeout` work as for a start.
`--dry-run` starts nothing: it prints the estimate of the missing runs and the smallest budget that
likely finishes them. The options that choose what a new eval runs (`--version`, `--limit`, `--model` and so on) are
refused with exit 3: the eval goes on as it was started.

```sh
orcanaut eval resume 4f1c2d9e --budget 3 --wait
```

With `--wait` it prints the eval's five phases to stderr as they change, one line each:

```text
[1/5] Tasks  reused task set 5 (skipped)
[2/5] Prepare  cached (done, 2m 05s)
[3/5] Run agents  31/48 (v2 15/24, v3 16/24, $1.20)
[4/5] Verify  31/48 completed, 1 infra error, 30 valid, 20 passed
[5/5] Verdict  PASS (done)
```

Tasks is `skipped` when ready tasks are reused; otherwise it shows the tasks being made (writing
tasks, calibration round 2) and its cost. Prepare is the clone, the dependency install and the sandbox
templates (`cached` when they were reused). Run agents counts the runs per version, named as on the web
(`v2` and `v3`, `preview`, or `without skill`), and their cost so far, Verify the runs that were checked
and how many passed everything, Verdict the gate and the report. A phase is printed again only while it changes; once it
has finished it is not printed again, also not after a dropped stream. The last line counts the runs and what
the eval spent: `status: done, 12 of 12 runs, $1.32 spent`. The report text (`orcanaut report`) names the
versions the same way.

| Option | Meaning |
|---|---|
| `--version <vN\|label>` | The version under test, or a [preview](#previews)'s label (default: latest) |
| `--against <vM\|previous\|none>` | The baseline: a version, `previous` (default) or `none` (no skill at all); a preview is always compared with the latest version |
| `--limit <tasks>` | Run only this many tasks: a cheap trial that checks the setup, not whether the change is better; for a plugin, at most this many tasks per skill |
| `--runs <n>` | Runs of each task per version, 1 to 20 (default 3; below 3 only together with `--limit`). The Developer plan always runs 3 |
| `--harness <claude-code\|codex>` | The agent for this eval instead of the project's [agent](/concepts/projects/#the-agent); both versions run it |
| `--model <id>` | The agent's model for this eval (a Claude model with `claude-code`, an OpenAI model with `codex`); alone, it picks the harness of its provider |
| `--dry-run` | Estimate without starting work. Both start and resume check [available places](/plans/#evals-at-a-time) (`409 concurrency_limit`) and queue capacity (`429 rate_limited`) |
| `--fresh` | Run both versions on every task; reuse none of the previous version's runs from earlier evals |
| `--skill-start <explicit\|natural>` | How the runs reach the skill: `explicit`, every run of a version with the skill is told to use it by name; `natural`, the agent chooses. Default: the project's `skillStart`, else `explicit`, and `natural` when only the skill's description changed (see [Skill start](/concepts/evals/#skill-start)) |
| `--wait` | Follow the progress and exit with the gate's code (0 without gate rules, 2 when the eval paused) |
| `--budget <usd>` | The most this eval may spend, at least $0.0001 (default: the skill's eval budget, else the project's, else the plan's). With `eval resume`, the new budget for the missing runs |
| `--gate <limit=value>` | A stricter gate limit for this eval, for example `--gate taskWorks=10 --gate costPerRun=20`; repeat it for more. Limits: `rulesFollowed`, `taskWorks`, `success`, `passHatK` (points), `costPerRun`, `timePerRun`, `tokens`, `floor` (percent). A looser one is refused (exit 3) |
| `--timeout <minutes>` | How long `--wait` waits (default 180); the eval goes on in the cloud |

Without gate rules the result ends with how to set them, and `--json` has `verdict.verdict: "no_gate"`
and `gateRules: false`:

```text
Verdict: NO GATE (db-migrations v2 → v3 on shop)
  - No gate: the project has no gate rules, so the result is measured and nothing passes or fails.
  - Success rate changed by +4 points, likely between -6 and +15 points.
Gate rules apply from 3 runs per task. If none are set, limit the drop in kept, tested rules to 20 points with: orcanaut project settings set gate.rulesFollowed.maxDrop 20 --project shop (https://docs.orcanaut.com/concepts/gate/)
```

### `orcanaut status [skill]`

Running and recent evals of the skill, or of the organization: versions, project, status,
progress (the phase that runs now, e.g. `3/5 Run agents 31/48`), verdict. With `--eval` it prints
the eval's phases as `[1/5] Tasks  reused task set 5 (skipped)` lines (evals from before phases have
none).

| Option | Meaning |
|---|---|
| `--eval <id>` | One eval, with its result when it has finished |
| `--limit <n>` | How many evals (1 to 200, default 10) |

### `orcanaut report [skill] [version]`

A comparison warning calls for checking the evidence before relying on a result. It leaves the gate and exit code unchanged.
Open **Evidence** on the eval or inspect `reliability` with `--json`. A missing warning, including on earlier reports, does not establish reliability.
The **Rules score** and **Task works** remain separate.

The report of the latest finished eval of the skill (or of that version, or of a preview by its label): the
[verdict](/concepts/verdicts/) with its reasons, [the Rules score, the number the gate reads and Task works](/concepts/reports/#the-rules-score), what was
compared, success rate and tokens per verified task for each version, the time per
run, the AI review (the preference for the new version and the tally, or one line saying why there
is none), and the link
to the full report in Orcanaut Cloud (`https://cloud.orcanaut.com/<org>/evals/<eval id>`).

```text
Verdict: PASS
  - Kept, tested rules only: may drop by at most 20 points. 61% → 93%. A larger drop is ruled out.
Measured (previous → new):
  Rules score: 41% → 62% · agent broke the rule 26% → 5% · no task tests the rule 33% → 33%
  Kept, tested rules only: 61% → 93%, +32 points (95% CI +8 points to +52 points) · 6 of 9 rules checked: 4 same, 1 changed, 1 new · 24 tasks
  Task works: 54% → 54%, 0 points (95% CI −26 points to +26 points) · the task's own tests passed, rule tests left out, for information, does not decide · 24 tasks
  Without the skill: 42% of the tested rules kept · 72 runs, 72 reused from earlier evals · for information, does not decide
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
  - Kept, tested rules only: may drop by at most 20 points. 70% → 48%. The drop exceeded the limit.
Rules score of each skill:
  SKILL  GATE       ALONE      IN THE PLUGIN  USED ON
  beta   FAIL       75% → 25%  60% → 20%      3 of 4 tasks
  alpha  Unchanged  -          80% → 80%      4 of 4 tasks
One skill: orcanaut report --eval <id> --skill beta
Measured in the whole plugin (previous → new):
  ...
```

`--skill <name>` shows one skill of a plugin's eval (`beta` or `kit:beta`): its own step, then
the whole plugin on its tasks, each with the 95% interval of every change, the
runs by task (passed/runs per version), and the skill's rules in each step. When the agent never used the
skill, the second line names every other skill it used. An eval from before
per-skill scores shows only the success changes. With `--json` it prints that skill's entry of
`plugin.skills[]` and its rule rows in the whole plugin (`wholeRules`).

| Option | Meaning |
|---|---|
| `--eval <id>` | The report of this eval |
| `--skill <name>` | A plugin's eval: one skill, its own step and the whole plugin on its tasks |
| `--json` | The whole report (schema `orcanaut.report/v1`) |

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Pass, or no gate (no applicable [gate rules](/concepts/gate/) or a completed limited trial with fewer than 3 runs per task), or the command did what it was asked |
| 1 | Fail (`eval --wait`), including a verified violation of a required rule |
| 2 | Inconclusive (`eval --wait`): not enough data to rule out a regression, or the eval paused before it finished measuring (with or without gate rules); the verdict word decides, whatever the project's gate policy |
| 3 | Something to fix on your side: not signed in, no organization or project, an unknown skill, a project without a repository or budget, a bad option, a client too old for the API, a repo check that found something missing |
| 4 | Infrastructure: the API cannot be reached or failed, the eval or the making of tasks ended in error or was canceled, a timeout while waiting |

## Configuration

| Setting | Meaning |
|---|---|
| `ORCANAUT_TOKEN` | API token (`orc_…`) for CI; wins over `orcanaut login` |
| `ORCANAUT_ORG` | Organization (like `--org`); required with an API token |
| `ORCANAUT_PROJECT` | Project for the `project` commands (like `--project`; wins over `project use`) |
| `ORCANAUT_API_URL` | API address (default `https://api.orcanaut.com`) |
| `ORCANAUT_CONFIG_DIR` | Config folder (default `$XDG_CONFIG_HOME/orcanaut`, else `~/.config/orcanaut`; `%APPDATA%\orcanaut` on Windows) |

The config folder holds `config.json` (the organization from `login` or `org use`, the project
from `project use`, the project commands you accepted for `tasks validate`) and
`credentials.json` (the token, mode 0600). Nothing is written into your repository. Every request
sends `Orcanaut-Client: cli/<version>`; when the API needs a newer client it answers
`426 client_too_old` and the CLI says which version to install.

## CI

Create an API token in Orcanaut Cloud: Settings → API tokens
(`https://cloud.orcanaut.com/<org>/settings/tokens`, admins). Its value is shown once. A token
belongs to one project by default and carries permissions: `skills:push` to push, `evals:start`
and `evals:read` to run and follow evals. Store it as a CI secret and set the organization:

```yaml
jobs:
  skill-eval:
    runs-on: ubuntu-latest
    env:
      ORCANAUT_TOKEN: ${{ secrets.ORCANAUT_TOKEN }}
      ORCANAUT_ORG: acme
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: |
          set -o pipefail
          label=$(npx @orcanaut/cli push ./skills/db-migrations --kind skill --preview --json | jq -r .preview.label)
          npx @orcanaut/cli eval db-migrations --version "$label" --wait
```

`--preview` keeps the pull request's content out of the skill's version numbers. With gate rules, `eval --wait`
exits 1 on a regression, so the job fails. The whole workflow, with the report and the push from `main`, is in
[CI and GitHub Actions](/guides/ci/).
