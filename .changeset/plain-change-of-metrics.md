---
"@orcanaut/cli": minor
---

`orcanaut report` shows the change of cost, time and steps per run as the plain change between the two numbers beside it, and writes small amounts with as many decimals as they need. Breaking for `--json`: a report has the numbers in `metrics` (`costPerRun`, `timePerRun`, `stepsPerRun`, `tokensPerRun`, each `previous`, `new` and `change`). `time.effect`, `cost.effect`, `tokens.effect` and `conclusion.alsoProven` are gone, and the `change` of `costPerRun` and `timePerRun` of a plugin's skill is a number in percent.
