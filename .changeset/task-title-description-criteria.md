---
"@orcanaut/cli": minor
---

A task's `instruction.md` is now a title (`# …`), a description and an optional list under `## Acceptance criteria`. `pack validate` and `pack push` refuse a file that breaks this form, for example one with a title but no description. A file without a title and criteria still works, with a warning. `orcanaut pack show --skill <skill> --task <id>` prints one task with its description and acceptance criteria.
