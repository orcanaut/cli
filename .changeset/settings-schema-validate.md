---
"@orcanaut/cli": minor
---

`orcanaut project settings validate [file]` checks a settings file (or the project's current settings) against the project settings JSON Schema v1: the API's, or the one bundled with the CLI offline. Unknown keys are errors with the closest valid key. `project settings get` names the schema (`"$schema"`).
