---
"@orcanaut/cli": minor
---

**Breaking:** a skill has one list of tasks, and generation runs add to it. The CLI no longer speaks of task sets.

- `orcanaut tasks list <skill>` prints the tasks by title, with the ID that `tasks show`, `tasks archive` and `eval --tasks` take. `--archived` prints the archived ones. It listed task sets before and took `--skill`. `--json` is now a list of tasks.
- New: `orcanaut tasks runs <skill>` prints the generation runs with their state, tasks added, cost, start, and the ID that `tasks cancel` and `tasks resume` take.
- `orcanaut tasks show <task> --skill <skill>` prints one task. It took `--task` before. Without a task it is gone: use `tasks list` and `tasks runs`.
- An eval says `reused tasks` instead of `reused task set 5`.
