---
"@orcanaut/cli": patch
---

Project settings no longer have `questions` (pre-registered questions): the bundled settings schema, `project settings
validate` and the settings reference refuse the key, as the API does, and point to the gate's limits instead.
