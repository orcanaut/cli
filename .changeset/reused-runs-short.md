---
"@orcanaut/cli": patch
---

`orcanaut report` says in one line per source eval how many of the previous version's runs were reused, with the eval's day and address, instead of listing every run. When only a part was reused it names the tasks in short. `--json` still lists each run.
