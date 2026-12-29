---
"@orcanaut/cli": minor
---

- New: `orcanaut skill rules <skill>` prints the rules of a version with their places, what changed, what the list may lack and the files that were not read.
- `orcanaut push --wait` says when the rule list is INCOMPLETE, when no rules were found, and which files were NOT READ. `--json` has `rules.incomplete` and `rules.filesNotRead`.
