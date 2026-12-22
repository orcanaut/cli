---
"@orcanaut/cli": minor
---

Write task packs with your own coding agent: `orcanaut pack instructions <name> --kind <skill|plugin>` prints the document your agent follows for an uploaded skill or plugin, and writes `pack.yaml` to `.orcanaut/packs/<kind>/<name>`; `--bootstrap claude-code|codex` prints a short file that teaches your agent to start there. The agent writes the tasks, checks them with `pack validate --json` and uploads them with `pack push`; no credits. `pack validate` matches every instruction against the skill's text (no tokens) and checks a plugin's pack part by part; `pack push` takes the skill from `pack.yaml` (`--skill` is optional) and pushes a plugin's pack as one pack per part. `pack show` says when a pack was made with retired or changed generation instructions. This replaces the unreleased `pack generate --local`.
