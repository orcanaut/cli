---
"@orcanaut/cli": minor
---

Use Tasks across CLI, API v2 and agent instructions. New tasks use `.orcanaut/tasks/` and `tasks.yaml`. Each task keeps `task.yaml`. Existing folders still validate and upload. Before editing, move the folder to the new location and rename its root manifest. Keep only one root manifest.

For scripts, update JSON fields to `taskSetId`, `taskSets` and `taskWarnings`. Use `taskSets` in project settings. Local checks need a test command even when Cloud detects one.
