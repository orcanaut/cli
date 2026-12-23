---
"@orcanaut/cli": minor
---

`orcanaut pack validate` shows the test and install commands of the project's settings and asks before it runs them for the first time on your computer, and again when they change. In CI, or where there is no terminal, pass `--accept-commands`, or your own `--test-command` and `--install-command`. The commands it runs no longer get `ORCANAUT_TOKEN`.
