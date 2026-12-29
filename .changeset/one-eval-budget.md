---
"@orcanaut/cli": minor
---

An eval has one budget. `review.budget` and `review.maxTokens` are no longer project settings, and a settings file with them is refused. When the eval budget runs out while AI reads or compares the runs, the eval pauses. Resume it to go on from there.
