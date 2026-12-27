---
"@orcanaut/cli": minor
---

The gate reads the Rules score: `gate.rulesScore.maxDrop` is its largest drop, in percent of the previous version's score, and new projects start with 20. `orcanaut eval --gate rulesScore=10` sets a stricter one for one eval, and `orcanaut report` prints the change of the score with its interval. A project with the older limit in points (`gate.rulesFollowed.maxDrop`) keeps it until you change it.

The eval budget and the limits are set on the project only. `orcanaut skill settings set` takes just `gate.requiredRules`; `evalBudget` and limits end with exit 3, and those saved on a skill before no longer apply.
