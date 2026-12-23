---
"@orcanaut/cli": minor
---

Skills are published to the Skill Registry instead of offering one version. While a skill is published, connected agents always get its latest version, so `orcanaut push` says which version they get now. `orcanaut skill list` shows the column SKILL REGISTRY instead of OFFERED; in `--json`, a skill has `published` instead of `offer`, and a push has `registry`.
