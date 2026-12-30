---
"@orcanaut/cli": minor
---

`orcanaut tasks archive <task...> --skill <skill>` takes tasks out of use and `orcanaut tasks restore` puts them back. Earlier evals keep them and nothing is deleted; `orcanaut tasks show` lists the archived ones. `orcanaut eval <skill> --tasks <a,b>` runs exactly the tasks you name, also with `--dry-run`.
