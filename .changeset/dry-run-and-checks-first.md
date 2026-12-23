---
"@orcanaut/cli": patch
---

`eval resume --dry-run` only estimates, as its help says, and prints the smallest budget that likely finishes the eval; options that choose what a new eval runs are refused on a resume (they were ignored before). A wrong `--timeout` of `pack generate`, `pack push`, `pack validate` and `project check` is exit 3 before anything starts. `pack validate --task` with a task the pack does not have is exit 3 instead of a pass. `whoami` accepts an API token when its organization is set.
