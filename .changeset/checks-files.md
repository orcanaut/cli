---
"@orcanaut/cli": minor
---

Rule checks in `task.yaml` can read more than added lines: values in a JSON, YAML or XML file (`at`), every line of the finished file or removed lines (`in`), whether a file exists or changed (`file`), and regular expressions (`op: matches`). `orcanaut tasks spec` shows each with an example. Existing checks work as before.
