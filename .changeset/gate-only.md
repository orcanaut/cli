---
"@orcanaut/cli": minor
---

The verdict (PASS, FAIL, INCONCLUSIVE or NO GATE) is now the only rating in the text output. Words such as "Got worse" and "Not worse" are gone.

- `orcanaut eval --wait` and `orcanaut report` start with the verdict and its reasons. The numbers follow, with their intervals.
- A plugin's table has a GATE column: the gate of each skill that ran alone. A skill the version does not change says Unchanged.
- The list of `orcanaut status` shows the verdict only. The numbers are in the output of one eval.
- `--json` is unchanged.
