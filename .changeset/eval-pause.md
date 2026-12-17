---
"orcanaut": minor
---

`orcanaut eval resume <id> [--budget <usd>]` continues an eval that paused when its LLM budget ran out; only its missing runs run. A paused eval is exit code 2 (inconclusive) with `--wait`. `eval` and `eval --dry-run` print the estimate's runs, price per run and warnings when it does not fit the budget.
