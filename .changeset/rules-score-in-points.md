---
"@orcanaut/cli": minor
---

**Breaking:** an eval has no overall PASS, FAIL or INCONCLUSIVE any more. `orcanaut eval --wait`, `status`, `report` and `push` show the Rules score of both versions and its change in points, the same numbers as the web, and whether the change is proven.

- `eval --wait` exits with 0 when the eval finished, whatever it found. It exits with 4 when the eval could not measure, paused, was canceled or ended in an error. Exit codes 1 and 2 no longer come from an eval, so a CI job that relied on them no longer fails on a worse score.
- The limits of the project are one line, **Gate**, with PASS or FAIL and each limit under it. They inform and stop nothing. The limit of the Rules score is `gate.rulesScore.maxDropPoints`, in points.
- In `--json`, read `result` of an eval instead of `verdict`.
- Removed: `eval --gate`, `skill settings` and `tasks push --calibrate`.
- `status` shows the progress of a finished eval, and an eval paused in the AI Review shows its Rules score.
