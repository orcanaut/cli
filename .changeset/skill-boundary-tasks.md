---
"@orcanaut/cli": minor
---

A skill's eval tasks can have boundary tasks in `boundary/<task>/`, where the agent chooses by itself whether to use the skill. Without rules in `task.yaml` the skill should not be used. `tasks validate`, `push`, `pull`, `list`, `show`, `spec` and `instructions` know them, `eval --dry-run` names their runs, and `report` shows **Used when it should** and **Used when it should not** for both versions.
