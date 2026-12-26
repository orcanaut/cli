---
"@orcanaut/cli": minor
---

**Breaking:** the command `orcanaut pack` is now `orcanaut tasks`, with the same subcommands (`orcanaut tasks push`, `orcanaut tasks show`, …), and `orcanaut eval re-verify` takes `--tasks <id>` instead of `--pack <id>`. The old names stop with an error that gives the new one. `pack.yaml`, the folder `.orcanaut/packs/`, the settings keys `packs.*` and the JSON output stay. If you taught your agent with `--bootstrap`, run it again: `orcanaut tasks instructions --bootstrap claude-code > ~/.claude/skills/orcanaut-pack/SKILL.md`; for Codex, replace the section in `~/.codex/AGENTS.md`.
