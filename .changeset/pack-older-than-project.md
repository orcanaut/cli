---
"@orcanaut/cli": patch
---

When a task pack is older than the project, `orcanaut eval` says so: a warning at the start when the test command, the install command or dependency files changed since the pack, and after an eval that could not run because of it, a `Next:` line with what to do.
