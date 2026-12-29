---
"@orcanaut/cli": minor
---

An eval has four phases: Prepare, Execute, Verify and Verdict. The phase Run agents is now Execute, and making the tasks is part of Prepare. The same in `--json`: `phases[].id` is `prepare`, `execute`, `verify` or `verdict`, not `taskSet` or `run`, and `progress.phase` is `execute`, not `run`. The estimate has Verify's part apart from the AI Review (`verifyUsd`).
