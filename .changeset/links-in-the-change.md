---
"@orcanaut/cli": minor
---

**Breaking:** AI Skill Review is gone from the text of `orcanaut report` and from `--json`, also for evals finished before. The report has **What changed in the skill** instead: each changed line that touches a rule, with the rule and how often the previous and the new version kept it (`skillChanges` in the JSON). `aiSkillReview`, `aiReview` and `aiReviewSkipped` are gone, and the estimate has `listChangesUsd` instead of `reviewUsd`.
