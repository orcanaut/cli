---
"@orcanaut/cli": minor
---

AI now reads the runs of every eval for the rules no check can read (Check Rules Adherence). No project setting turns it off.

**Breaking:** `orcanaut project settings get` no longer shows `review.checkRulesAdherence`, and the API refuses to save it. In a project that had it off, evals read these rules from now on: they cost more, and the results count in the Rules score and the gate.
