---
"@orcanaut/cli": minor
---

How many runs of an eval go at the same time is fixed by the plan: 2 on Developer, 6 on Team and Enterprise.

**Breaking:** the project setting `run.concurrency` is gone. A stored one is not read, `orcanaut project settings get` no longer shows it, and the API refuses to save it.
