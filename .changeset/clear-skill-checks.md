---
"@orcanaut/cli": minor
---

`orcanaut push` now lints each skill locally before contacting Orcanaut, including previews and unchanged pushes. **Breaking change** — invalid YAML, missing or invalid skill names and descriptions, and invalid metadata or compatibility now stop the push with exit code 3, even with `--name`. Warnings point to missing files, long skills, folder mismatches and generic descriptions. Use `--json` for structured findings on success or failure.
