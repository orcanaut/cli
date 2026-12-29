---
"@orcanaut/cli": minor
---

`orcanaut tasks validate` and `orcanaut tasks push` warn about rule checks that prove little: they pass when the agent changes nothing, only say what must not be there, found nothing to read, or passed in every run without the skill. A check that can never pass fails validation. With `--json` they are in `rulesCheck.checks` and `tasks[].weakChecks`.
