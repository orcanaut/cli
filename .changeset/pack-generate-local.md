---
"@orcanaut/cli": minor
---

`pack generate --local` generates and validates a task pack on your machine with your own agent (Claude Code), in a temporary worktree of your checkout: no Docker, no credits. The generator's instructions are fetched from Orcanaut's API (free on every plan) and their version is recorded in `pack.yaml` (`generator`). Each task gets rule tests and a rule-broken answer per rule and is checked like `pack validate` (V1, V2, V4) plus a rules leak check with your agent as the judge; failing tasks go back to the agent with the reason. `pack show` says when a pack was made with retired or changed instructions.
