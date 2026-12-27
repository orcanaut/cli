---
"@orcanaut/cli": minor
---

**Breaking:** `orcanaut eval re-verify` and its options `--tasks`, `--confirm` and `--max-cost` are removed. The command now exits 3 and starts nothing. The API refuses it from older versions too (`410 gone`).

After you correct the tasks of a skill, start a new eval with `orcanaut eval <skill>`. It runs the agent again and spends new credits, so its result is not the same measurement as a re-verification of saved runs.

Results of earlier re-verifications stay available in `orcanaut status --eval <id>` and `orcanaut report --eval <id>`.
