---
"@orcanaut/cli": minor
---

`orcanaut push` and `orcanaut validate` warn about how Claude Code starts a skill: a skill that cannot be started by name (`user-invocable: false`), one the agent never picks itself (`disable-model-invocation: true`), and a dollar sign right before a number, as in a price or an `awk` command, which Claude Code replaces by a word of the request. A warning never stops a push.
