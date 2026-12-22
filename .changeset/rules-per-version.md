---
"@orcanaut/cli": minor
---

Rules per version. `orcanaut push` says when a new version's rules may have changed (SKILL.md or a file it references differs) and prints the `orcanaut pack instructions … --version <n>` command for your agent; when the rule files did not change, the previous rule list carries over. `orcanaut pack instructions` gives the agent the rules Orcanaut stored for the base version, so it marks each rule same, changed (a new id) or new; `pack push` stores the list and refuses a mapping that leaves a rule out or reuses an id. The pack format's `rules` gain `change` and `from`. Needs the generation instructions v3 placeholder `previousRules`.
