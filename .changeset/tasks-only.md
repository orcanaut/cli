---
"@orcanaut/cli": minor
---

Breaking change. Only `tasks.yaml` is accepted at the root of a task folder. Keep `task.yaml` for individual tasks. Back up your work and rename the root manifest before uploading. If two manifests exist, reconcile them first. Upgrade older clients before pulling tasks.
