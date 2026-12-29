---
title: CLI · Eval tasks
---

## Eval tasks

Eval tasks are what an eval gives the agent to do, stored in Orcanaut Cloud per project and skill. Your own agent
writes them. The newest ready set is used for future evals.

On disk, a set of eval tasks is a folder with `tasks.yaml` at the top, which holds
what the tasks have in common.

### `orcanaut tasks list`

The skill's sets of tasks on its project, newest first: number (the current one marked), origin
(`pushed (CLI)` for tasks you wrote and pushed, `repo` for an import, `generated` for older tasks made by Orcanaut), status, whether
it is verified, tasks, commit, hash and when it was made. Both the table and `--json` follow all pages. If the history exceeds 100 pages, the command exits with code 4 without printing a partial list.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill (required) |

### `orcanaut tasks show`

The skill's current tasks: where they come from (pushed from the CLI or
imported), the commit they were made on, when, and that they are verified; a set being made
or verified, with its progress; and a newer set whose verification failed, with every task's
outcome.

`--task <id>` prints one of these tasks instead: its title, its description and its
[acceptance criteria](/guides/task-format/#instructionmd) as a list. A task written before that form has its whole text
as the description. For a plugin the task is found in any part.

For a plugin, `tasks show` displays each part, including verification failures, and `tasks list` shows the part name. A single `--wait` timeout covers all parts, reconnections and the final read. If that read times out, the CLI uses the terminal event.

For tasks pushed with `--calibrate`, `tasks show` prints a `Calibrated:` line (runs per task, cost) and a `WITHOUT SKILL`
column with how often the agent kept each task's rules without the skill, e.g. `67% (2/3)`.

Both arms of an eval get the same task instruction, so an instruction describes only the change wanted, never the skill's
rules: the rule checks do that. Every instruction is checked against the skill's text.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill (required) |
| `--task <id>` | One task in full: its title, description and acceptance criteria |

### `orcanaut tasks cancel <id>`

Permanently stop checking a set of tasks that no eval started, also a paused one. Charges remain. Evals waiting for these tasks need a new start.
For tasks an eval is importing, cancel that eval instead. Find IDs with `orcanaut tasks list --skill <name>`.
Supports `--org` and `--json`.

### `orcanaut tasks resume <id>`

Go on checking a paused set of tasks that no eval started. This spends credits. Use `--budget <usd>` to set the budget
for remaining work (defaults to the project's eval budget). Supports `--org` and `--json`.

### `orcanaut tasks instructions [name]`

Print the document your own coding agent (Claude Code, Codex or another) follows to write eval
tasks **on this machine** for a skill or plugin you uploaded with
[`push`](/reference/cli/skills/#orcanaut-push-folder) (`--kind`). It costs no credits: the agent runs on your machine and
your own subscription. The CLI starts no agent; give the text to yours, or let your agent run the
command itself (see `--bootstrap` and [Write eval tasks with your agent](/guides/write-tasks-with-your-agent/)).

Run it in your checkout of the project's repository. The CLI checks that `name` was uploaded as
`--kind`, downloads the uploaded version's files to a temporary folder (only read by the agent),
reads the default target and fetches generation
instructions (free on every plan; you need to be signed in and online), and creates `tasks.yaml` if missing in
the tasks' folder, `.orcanaut/tasks/<kind>/<name>` by default. Existing files stay untouched. Review
the proposed manifest metadata, especially `skillVersion` and `commit`, before uploading. An unreadable
or invalid manifest stops the command with exit code 3.

The document lists existing tasks and the current version's rules when available. To keep the extracted
list, omit `rules` from `tasks.yaml`. Copy the exact id and text of each checked rule into `task.yaml`
and set `skillVersion` for each task you write. Keep explicit lists and review [their mapping](/guides/write-tasks-with-your-agent/#a-new-version)
before pushing. If the current list is unavailable, the document uses the nearest earlier list when supplied.
For a skill it also asks for 2 [boundary tasks](/guides/task-format/#boundary-tasks) without rules, on top of the target.
A plugin's tasks have one part per skill of the plugin (`skills/<skill>/`) and
`boundary/` for tasks between two skills.

Use a pushed commit. Review the generated files before upload.

| Option | Meaning |
|---|---|
| `--kind <kind>` | `skill` or `plugin`: what `name` was uploaded as (required, unless `--bootstrap`) |
| `--version <vN>` | The uploaded version to write against (default: latest) |
| `--out <dir>` | The folder of the tasks (default: `.orcanaut/tasks/<kind>/<name>` of the repository) |
| `--repo <path>` | Your checkout of the project's repository (default: this folder) |
| `--target <n>` | Total across all parts without the boundary tasks a skill gets on top, 1 to 100 (default: the project's `taskSets.target`, else 20) |
| `--project <name>` | The project that sets the default target |
| `--bootstrap <agent>` | Print instead a short file that teaches your agent to start with this command: `claude-code` (a `SKILL.md`) or `codex` (a section for `AGENTS.md`); works offline |
| `--json` | `{ skill, kind, version, tasksDir, skillDir, commit, target, instructions: { version, sha256 }, warnings, document }` |

### `orcanaut tasks pull <skill>`

Download the current tasks before adding more. This requires read access to the project’s tasks and uses no credits. A later push replaces the active set once verified.

By default, conflicting files cause exit 3 without writes. Symbolic links are refused. Use `--out` for a separate copy. [Upgrade an existing folder](/troubleshooting/#existing-task-folders) before editing.

| Option | Meaning |
|---|---|
| `--out <dir>` | The folder of the tasks (default: `.orcanaut/tasks/<kind>/<name>` at the top of the repository) |
| `--replace` | Delete the content of the folder and take the current tasks instead. It deletes only a folder whose `tasks.yaml` names this skill |
| `--json` | The folder, the numbers of the sets and how many files and tasks it has, as JSON |

### `orcanaut tasks spec`

Print the format of eval tasks (version 1): the folder layout and the JSON Schema of `tasks.yaml` and
`task.yaml`. Works offline. See [Eval task format](/guides/task-format/).

| Option | Meaning |
|---|---|
| `--json` | The JSON Schema only (also at `https://docs.orcanaut.com/schemas/tasks-v1.json`) |

### `orcanaut tasks validate <dir>`

Validate task definitions, rule links and local commits without running project code. The API also checks for leaked rules, except in boundary tasks without rules. Exit 3 means the format or repository needs attention. Exit 1 indicates a failed check.

| Option | Meaning |
|---|---|
| `--skill <skill>` | Check that `tasks.yaml` names this skill |
| `--repo <path>` | Your checkout of the project's repository (default: the current folder) |
| `--task <id...>` | Only these tasks (the bare id, or its path: `boundary/<id>`, for a plugin `skills/<skill>/<id>`); one that is not in the folder is exit 3 |
| `--no-rules-check` | Skip matching the instructions against the skill's text |
| `--no-run` | Skip local commit checks |
| `--json` | Structured errors, task status and rule links |

### `orcanaut tasks push <dir>`

Upload eval tasks you wrote for a skill or plugin (`tasks.yaml`'s `skill`). The CLI checks the format
first; the API checks it again, that `tasks.yaml`'s `kind` is what the name was uploaded as, that
its `repo` is the skill's project, and matches every instruction against the skill's text as
`tasks validate` does. A plugin's tasks are stored as one set per part (each skill, and `boundary`);
a part whose files did not change keeps its current set, and the answer lists it as unchanged. A skill's tasks become
the next set after Cloud checks the rule source and starting commits. The previous set stays available if validation fails.

A rule with eval results that `tasks.yaml` no longer lists is [archived](/cloud/skills/#archived-rules), not deleted, and push names it.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (default: `tasks.yaml`'s `skill`; when given, it must match) |
| `--project <name>` | Make sure the skill runs on this project (else exit 3) |
| `--calibrate` | Also have the agent without the skill run every task to measure how often it keeps the rules anyway (costs tokens; no task is dropped; not on Developer) |
| `--wait` | Follow the verification; exit 0 when verified, 1 when a task failed it, 4 otherwise |
| `--timeout <minutes>` | How long `--wait` waits (default 60) |
| `--json` | The set of tasks as JSON |
