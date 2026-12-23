---
"@orcanaut/cli": minor
---

`orcanaut report` and `orcanaut eval --wait` print what the security check of an eval found: new serious findings and warnings with their file and line, before the result. `gate.security` is a known setting. A new serious finding makes `eval --wait` exit with 1 in projects that have a gate.
