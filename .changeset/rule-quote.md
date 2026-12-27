---
"@orcanaut/cli": minor
---

`pack.yaml`: a rule can have `quote`, the skill's own words it comes from. Orcanaut now refuses a push with a new or changed rule the skill does not say, by its `text` or its `quote` (`422 rule_without_source`).
