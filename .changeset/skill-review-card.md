---
"@orcanaut/cli": minor
---

`orcanaut report` shows the new AI Skill Review: how many rules the change of the skill broke or helped, which change of its text touches them, and in how many pairs of runs each version was better by criterion. Evals from before 30 December 2026 keep their earlier review.

**Breaking:** the project setting `aiReview` is now `aiSkillReview`, and it turns off only the part Task implementation quality. A project that turned it off stays without it. New reports in `--json` have `aiSkillReview` instead of `aiReview`, and an eval's usage in the API names the line `aiSkillReview`. The first version of a skill has no AI Skill Review.
