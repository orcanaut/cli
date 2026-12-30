---
"@orcanaut/cli": minor
---

**Breaking:** no rule is required any more; every rule a task tested counts the same in the Rules score. The API refuses `gate.requiredRules` in a project's settings, and its endpoints for the settings of a skill are gone. `orcanaut tasks spec` no longer mentions required rules, and a push is not refused because of one.
