---
"@orcanaut/cli": minor
---

`orcanaut skill settings get | set | unset`: a skill's or plugin's own eval budget, gate limits and required rules, with where each value was set. `orcanaut eval` takes `--budget` and `--gate taskWorks=10` for one eval; a limit can only be stricter than what applies. Required rules moved from the project settings to the skill (`gate.requiredRules` is no longer a project key), only admins change a project and its settings, and an eval without a budget uses the plan's default.
