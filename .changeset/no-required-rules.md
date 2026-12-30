---
"@orcanaut/cli": minor
---

**Breaking:** no rule is required any more; every rule a task tested counts the same in the Rules score. Orcanaut refuses `gate.requiredRules` in `orcanaut project settings set`, and the API's endpoints for the settings of a skill are gone. `orcanaut tasks spec` no longer mentions required rules, and a push is not refused because of one.
