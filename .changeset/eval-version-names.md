---
"@orcanaut/cli": patch
---

`eval --wait`, `status` and `report` name the versions as the web does (v3 and v4, preview, or without skill) instead of new and previous; progress counts runs as runs ("2 of 5 runs"), the last line of `eval --wait` is `status: done, 12 of 12 runs, $1.32 spent`, and a finished phase is not printed again after a dropped stream. The AI review without a summary says why in plain words, and how many pairs were compared when the budget ran out.
