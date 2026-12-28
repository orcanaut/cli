---
"@orcanaut/cli": patch
---

A simple value in a skill's `metadata` that is not text, such as `version: 1.0` without quotes, is a warning now, not an error. A list or a mapping as a value stays an error.
