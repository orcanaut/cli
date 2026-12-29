---
"@orcanaut/cli": minor
---

The CLI no longer changes project settings. An admin changes them on the web, in Project settings.

**Breaking:** `orcanaut project settings set`, `unset` and `validate` are removed. That includes setting the eval budget (`set evalBudget`). `orcanaut project settings get` still shows the settings, and `orcanaut skill settings` still sets a skill's required rules.
