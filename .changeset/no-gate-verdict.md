---
"@orcanaut/cli": minor
---

An eval of a project without gate rules is **NO GATE**, not PASS, FAIL or INCONCLUSIVE: `orcanaut eval --wait` prints the measured result, says how to set gate rules and exits 0. `--json` has `verdict.verdict: "no_gate"` and `gateRules: false`. `status` and `report` show it too, also for older evals that ran without rules. An eval that could not be measured still exits non-zero: 2 when it paused (its result is partial), 4 for an error, a cancel or an API failure.
