---
title: CLI · Eval tasks
---

## Eval tasks

Eval tasks are what an eval gives the agent to do, stored in Orcanaut Cloud per project and skill. Orcanaut
generates them. The newest ready set is used for future evals.

### `orcanaut tasks generate <skill>`

Write new tasks in Cloud and add them to the skill's tasks. This uses credits. The CLI prints the estimate, then starts. When the
estimate is above the credits left, nothing starts (exit 3). See [Generate tasks](/concepts/tasks/#generate-tasks).

`--wait` prints the four steps, then the rules left without a task. It exits 0 when the tasks are ready and 4 otherwise.

| Option | Meaning |
|---|---|
| `--count <n>` | How many tasks, 1 to 50 (default 20) |
| `--complexity <level>` | `simple`, `medium` (default) or `complex` |
| `--part <skill>` | For a plugin, the skill to write tasks for (default: every skill without tasks) |
| `--budget <usd>` | The most it may cost (default: the upper end of the estimate). For a plugin, for all its skills together |
| `--dry-run` | Only the estimate; starts nothing |
| `--wait` | Follow the steps until the tasks are ready |
| `--timeout <minutes>` | How long `--wait` waits (default 240) |
| `--json` | The set of tasks as JSON; with `--dry-run` the estimate |

### `orcanaut tasks list`

The skill's sets of tasks on its project, newest first: number (the current one marked), origin
(`generated` by Orcanaut, `pushed (CLI)` or `repo` for an import), status, whether
it is verified, tasks, commit, hash and when it was made. Both the table and `--json` follow all pages. If the history exceeds 100 pages, the command exits with code 4 without printing a partial list.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill (required) |

### `orcanaut tasks show`

The skill's current tasks: where they come from, the commit they were made on, when, and the rules without a task; a set being made, with its steps; and the archived tasks. The tasks are listed by title,
each with the ID that `--task` takes. A task that did not pass its check has a line with the reason.

`--task <id>` prints one of these tasks instead: its title, its difficulty, its description and its
acceptance criteria as a list. A task written before that form has its whole text
as the description. For a plugin the task is found in any part.

For a plugin, `tasks show` displays each part, including verification failures, and `tasks list` shows the part name. A single `--wait` timeout covers all parts, reconnections and the final read. If that read times out, the CLI uses the terminal event.

Both arms of an eval get the same task instruction, so an instruction describes only the change wanted, never the skill's
rules: the rule checks do that. Every instruction is checked against the skill's text.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill (required) |
| `--task <id>` | One task in full: its title, description and acceptance criteria |

### `orcanaut tasks archive <task...>`

Take one or more tasks out of use. Your next evals run without them. Earlier evals and sets keep them, and nothing is deleted.
The change makes a new set of tasks at once, without credits. At least one task has to stay.

```sh
orcanaut tasks archive add-index rename-column --skill db-migrations
```

A set that is still being made or is paused would bring the tasks back, so the command refuses until it is ready or canceled (exit 3).

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (required) |
| `--part <skill>` | For a plugin, the skill the tasks belong to. Needed only when two of its skills have a task of the same name |

Supports `--org` and `--json`.

### `orcanaut tasks restore <task...>`

Put archived tasks back into use, also as a new set and without credits.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (required) |
| `--part <skill>` | For a plugin, the skill the tasks belong to, as in `tasks archive` |

Supports `--org` and `--json`.

### `orcanaut tasks cancel <id>`

Permanently stop making a set of tasks that no eval started, also a paused one. Charges remain. Evals waiting for these tasks need a new start.
For tasks an eval is importing, cancel that eval instead. Find IDs with `orcanaut tasks list --skill <name>`.
Supports `--org` and `--json`.

### `orcanaut tasks resume <id>`

Go on making a paused set of tasks that no eval started, for 29 days after it paused. Finished tasks stay and are not paid again. The rest spends credits.

| Option | Meaning |
|---|---|
| `--budget <usd>` | The most the rest may cost |
| `--dry-run` | Only the estimate of the rest; nothing goes on |

Supports `--org` and `--json`.
