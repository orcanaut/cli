---
"@orcanaut/cli": minor
---

`orcanaut report` and `orcanaut eval --wait` lead with the Rules score: the part of the skill's rules that is tested and that the agent kept, with its parts (`Rules score: 72% → 81% · agent broke the rule 28% → 5% · no task tests the rule 0% → 14%`). The number the gate reads is now named `Kept, tested rules only` instead of `Rules followed`. Exit codes, setting keys and the fields of `--json` keep their names. Scripts that read the text output need the new words.
