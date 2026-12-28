---
"@orcanaut/cli": minor
---

`tasks push` names the rules it archived instead of removing: a rule with eval results is never deleted. `eval cancel` on a paused eval points to its partial report, and `status` and `report` show it without a verdict.
