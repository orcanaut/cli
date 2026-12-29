---
"@orcanaut/cli": minor
---

Project settings have fewer keys. Orcanaut now uses fixed values for the tasks to aim for (20), calibration (2 runs), the infrastructure errors an eval may have (10%), the tasks AI Review compares (20) and its own model.

**Breaking:** `orcanaut project settings get` no longer shows `taskSets`, `llm`, `review.limit`, `thresholds.analysis`, `gate.maxInfraErrorRate`, `gate.minSkillUsageTasks` and `gate.cost`, and the API refuses to save them. `orcanaut tasks instructions` aims for 20 tasks unless you pass `--target`; its `--project` option is removed. A first eval no longer imports tasks from a folder of the repository: push them with `orcanaut tasks push`.
