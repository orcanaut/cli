---
"@orcanaut/cli": minor
---

`orcanaut push` says when Find Rules after a push is off for the project, and where to start it. The settings schema knows the switch, `findRules`.
The settings check no longer takes `review: false`, `review.enabled` and `review.compareSolutions`: use `aiReview: false` to turn the AI Review off.
