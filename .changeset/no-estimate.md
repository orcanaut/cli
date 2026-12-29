---
"@orcanaut/cli": minor
---

Orcanaut no longer guesses the rules of a skill. A version keeps the rules of the version before it when its rule files are the same. Otherwise it has none until Extract Rules is done.

- `orcanaut push` says when a version has no rules, and `--wait` says why.
- Breaking change. In `push --wait --json`, `extractRules.rules.source` is never `estimate`. New: `extractRules.noRules` with the reason, and `rules.unread` with the skills of a plugin that could not be read.
