---
"@orcanaut/cli": minor
---

`pack validate` reads TRX as well as JUnit from `/logs/verifier` for check V4, and adds the reporter to a test command that runs `dotnet test` (TRX), `pytest`, `vitest` or `node --test` (JUnit) directly. Without a report a rule still fails, now with how to fix it.
