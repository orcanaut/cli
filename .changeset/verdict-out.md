---
"@orcanaut/cli": minor
---

**Breaking:** nothing decides an eval as a whole any more, so `--json` of `orcanaut eval`, `orcanaut status` and `orcanaut report` has no `verdict`. An eval that paused or could not be measured has `stopped` with its `reasons`; a report has `thresholds`, `skillUse` and `stopped` in its place. The Gate and the exit codes stay as they are. Older versions of the CLI do not say why an eval stopped; update to this one.
