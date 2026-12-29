---
"@orcanaut/cli": minor
---

`tasks.yaml` no longer defines rules, it only refers to the version's rules. `tasks push` names every rule that differs (`rules_mismatch`) and prints the version's rules. `tasks instructions` stops when the version has no rules yet. The fields `quote`, `testable`, `reason`, `removed`, `change` and `from` of a rule in `tasks.yaml` are gone from the format.
