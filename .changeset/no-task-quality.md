---
"@orcanaut/cli": minor
---

Task implementation quality is gone. Evals no longer make it, so they no longer pay for it. AI Skill Review stays and says why the score changed. **Breaking:** `orcanaut report` does not print it, `--json` has no `aiSkillReview.quality`, `aiSkillReview.qualitySkipped` and no `reviewBasis` in an estimate, and the project setting `aiSkillReview` is removed.
