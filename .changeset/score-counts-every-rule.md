---
"@orcanaut/cli": minor
---

The Rules score of a version counts every rule tested in it, new rules too, and its change is the score of the new version minus the score of the previous one. The limit for the Rules score reads this change, so a new rule that the agent often breaks can turn the gate to FAIL. `report`, `status` and `eval --wait` show `New and changed rules: 56%, 5 rules` in the place of the new rules, and every rule with a result in both versions has its change. **Breaking** for `--json`: in `result`, `newRules` is now `newAndChanged` (`kept`, `tested`) and `rules.compared` and `rules.notCompared` are gone; in a report's `result`, `newAndChanged` replaces `newRules`, `groups` is new, and `compared`, `notCompared` and `clearTasks` are gone.
