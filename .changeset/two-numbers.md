---
"@orcanaut/cli": minor
---

The AI Review in `orcanaut report` and after `orcanaut eval --wait` tells apart the pairs with no difference, the pairs where AI cannot tell because its two answers disagree, and the pairs that were not compared. It also says how the runs ended and why a pair was not compared.

**Breaking:** in `--json`, `ties` of the AI Review no longer counts the pairs where the two answers disagree. They are in `cannotTell`, and such a pair says `cannot tell` instead of `tie`. Evals from before 30 December 2026 stay as they were.
