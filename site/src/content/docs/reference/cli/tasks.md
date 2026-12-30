---
title: CLI · Eval tasks
---

## Eval tasks

Eval tasks are what an eval gives the agent to do, stored in Orcanaut Cloud per project and skill. Orcanaut
generates them. A skill has one list of tasks, and each generation run adds to it. New evals run the tasks in the list.

### `orcanaut tasks generate <skill>`

Write new tasks in Cloud and add them to the skill's tasks. This uses credits. The CLI prints the estimate, then starts. When the
estimate is above the credits left, nothing starts (exit 3). See [Generate tasks](/concepts/tasks/#generate-tasks).

`--wait` prints the four steps, then the rules left without a task. It exits 0 when the tasks are ready and 4 otherwise.
For a plugin one `--timeout` covers all its skills. Without `--wait`, follow the run with `orcanaut tasks runs <skill>`.

| Option | Meaning |
|---|---|
| `--count <n>` | How many tasks, 1 to 50 (default 20) |
| `--complexity <level>` | `simple`, `medium` (default) or `complex` |
| `--part <skill>` | For a plugin, the skill to write tasks for (default: every skill without tasks) |
| `--budget <usd>` | The most it may cost (default: the upper end of the estimate). For a plugin, for all its skills together |
| `--dry-run` | Only the estimate; starts nothing |
| `--wait` | Follow the steps until the tasks are ready |
| `--timeout <minutes>` | How long `--wait` waits (default 240) |
| `--json` | The generation run as JSON; with `--dry-run` the estimate |

### `orcanaut tasks list <skill>`

The skill's tasks by title. Each has the ID that `tasks show`, `tasks archive` and `eval --tasks` take. A plugin's tasks also have their
skill, and skills without tasks are named under the table.

```text
3 tasks of db-migrations on project shop:
TITLE                 ID
Add a column          add-column
Rename a table        rename-table
Backfill old orders   backfill-orders
```

| Option | Meaning |
|---|---|
| `--archived` | The archived tasks instead, with the ID that `tasks restore` takes and when each was archived |
| `--json` | A list with `id`, `title` and `part` (a plugin's skill, else `null`) of each task. With `--archived` also `archivedAt` |

### `orcanaut tasks runs <skill>`

The skill's generation runs, newest first: state, how many tasks each added, cost, start, and the ID that `tasks cancel` and `tasks resume` take.
The state is `running`, `paused`, `failed`, `cancelled` or `done`. `18 of 20` means the run added fewer tasks than you asked for.

Under the table you see the steps of a run that works, and why a paused run stopped with the command that continues it. If there
are more than 100 pages, the command exits with code 4 without printing a partial list. Supports `--org` and `--json`.

### `orcanaut tasks show <task>`

One task in full: its title, its difficulty, its description and its acceptance criteria. A task written before that form
has its whole text as the description. A plugin's task is found in any of its skills.

The task never tells the agent a rule of the skill: both versions get the same text.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (required) |

Supports `--org` and `--json`.

### `orcanaut tasks archive <task...>`

Take one or more tasks out of use. Your next evals run without them. Earlier evals keep them, and nothing is deleted.
The change works at once, without credits. At least one task has to stay.

```sh
orcanaut tasks archive add-index rename-column --skill db-migrations
```

A generation run that is running or paused would bring the tasks back, so the command refuses until it is done or canceled (exit 3).

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (required) |
| `--part <skill>` | For a plugin, the skill the tasks belong to. Needed only when two of its skills have a task of the same name |

Supports `--org` and `--json`.

### `orcanaut tasks restore <task...>`

Put archived tasks back into use, without credits. `orcanaut tasks list <skill> --archived` shows their IDs.

| Option | Meaning |
|---|---|
| `--skill <skill>` | The skill or plugin (required) |
| `--part <skill>` | For a plugin, the skill the tasks belong to, as in `tasks archive` |

Supports `--org` and `--json`.

### `orcanaut tasks cancel <id>`

Permanently stop a generation run that no eval started, also a paused one. Charges remain. Evals waiting for its tasks need a new start.
When an eval started the run, cancel that eval instead. Find IDs with `orcanaut tasks runs <skill>`.
Supports `--org` and `--json`.

### `orcanaut tasks resume <id>`

Go on with a paused generation run that no eval started, for 29 days after it paused. Finished tasks stay and are not paid again. The rest spends credits.

| Option | Meaning |
|---|---|
| `--budget <usd>` | The most the rest may cost |
| `--dry-run` | Only the estimate of the rest; nothing goes on |

Supports `--org` and `--json`.
