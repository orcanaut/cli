---
"@orcanaut/cli": minor
---

Rules no check can read now count in the Rules score. AI reads the runs for them and must name the lines its answer rests on. `orcanaut report` marks such a rule "by AI" and prints those lines. A required rule can be one of them. Reports from before keep their score and still say "by AI, not counted".
