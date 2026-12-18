---
"orcanaut": minor
---

Author task packs locally: `orcanaut pack spec` prints the pack format (version 1: layout and JSON Schema),
`orcanaut pack validate <dir>` checks a pack on your machine (the format, then every task in a temporary worktree of
your checkout: fails without the reference solution, passes with it), and `orcanaut pack push <dir> --skill <name>`
uploads it; Orcanaut verifies every task in its sandbox before evals use it. `pack show` and `pack list` show where a
pack comes from and whether it is verified.
