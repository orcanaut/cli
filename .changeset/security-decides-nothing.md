---
"@orcanaut/cli": minor
---

A security finding decides nothing in an eval any more. `orcanaut eval --wait` and `orcanaut report` still print what the security check found; the result and the exit code do not depend on it.

**Breaking:** the project setting `gate.security` is gone. A stored one is not read, and the API refuses to save it. `security.gate` is no longer in `orcanaut report --json`.
