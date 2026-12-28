---
"@orcanaut/cli": minor
---

Push now checks skills exactly by the Agent Skills specification. New errors: the skill's folder has another name than the skill (before a warning), `allowed-tools` is a list, `license` is not a string. A skill name can have 64 characters. Commas between the tools in `allowed-tools` give a warning.
