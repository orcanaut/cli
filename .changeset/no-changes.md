---
"@orcanaut/cli": minor
---

`orcanaut report` names the tasks marked **NO CHANGES**: the agent changed no file in at least half of the runs of both versions, so the work may already be done. It is information only. In `--json` such a task has `noChanges: true`, and `taskTitles` has the titles of the tasks. Reused tasks are named by their titles too.
