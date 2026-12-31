---
"@orcanaut/cli": minor
---

The Rules score and its change now count the same rules, those tested in both versions. `report`, `status` and `eval --wait` show the rest in a line below: `Other tested rules: 85% → 63%`. With `--json`, `result.score` counts the compared rules and `result.other` has the others. In a report, `result.new` and `result.previous` count the compared rules too.
