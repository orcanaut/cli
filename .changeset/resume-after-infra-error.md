---
"@orcanaut/cli": minor
---

`orcanaut eval resume <id>` also continues an eval that an infrastructure error ended: its finished runs are kept and only the missing ones run. `eval --wait` says so when such an eval ends.
