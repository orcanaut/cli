---
"@orcanaut/cli": minor
---

**Breaking:** `orcanaut tasks push`, `pull`, `validate` and `spec` are gone, and with them the format of `tasks.yaml`. Tasks come only from Orcanaut's generator: use **Add tasks** in the web app or `orcanaut tasks generate <skill>`, and `orcanaut tasks archive` for the ones you do not want. The tasks you pushed before stay in use. Older versions of the CLI cannot push tasks any more either.
