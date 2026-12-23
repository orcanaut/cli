---
"@orcanaut/cli": minor
---

`orcanaut pack instructions` says before your agent starts what every task would fail on: it stops when the commit has no `AGENTS.md` or `CLAUDE.md`, and warns when the commit is not pushed or when the test command seems to write no test report. `--json` has the warnings in `warnings`.
