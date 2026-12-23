---
"@orcanaut/cli": minor
---

`orcanaut eval --fresh` runs both versions on every task and reuses none of the previous version's runs from earlier evals. The `--dry-run` estimate says how many of the previous version's runs are reused (not paid again), and `orcanaut report` prints a `Reused` line with each source eval, when it started, and its task runs.
