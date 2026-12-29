---
"@orcanaut/cli": minor
---

The phase Run agents is now Execute, also in `--json` (`phases[].id` and `progress.phase` are `execute`, not `run`). Verify has its two steps under it, Run Rule Checks and Check Rules Adherence, each with its status, time and cost, and how many runs AI read of those planned. The estimate has Verify's part apart from the AI Review (`verifyUsd`).
