---
"@orcanaut/cli": minor
---

`orcanaut report` counts the rule checks in runs a rule does not apply to: the agent did work, and nothing in it is what the check reads. They count neither as kept nor as broken. A run that changed no file still counts as not kept.
