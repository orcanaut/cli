---
"@orcanaut/cli": minor
---

Breaking change. Project review settings now use `review.compareSolutions` and `review.checkRulesAdherence`. Update your settings files before pushing them. The CLI reads `checkRulesAdherence`, `ownCheckRulesAdherence`, `aiReview.summarizeReview` and `meta.checkRulesLeakage` from Cloud. Task set details expose `createPurposeBrief`. Usage groups use `findRules`, `checkRulesAdherence` and `aiReview`. Historical AI Review usage stays combined.
