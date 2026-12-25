---
"@orcanaut/cli": patch
---

Percent is written without a space, as in the web app: `orcanaut project settings get` prints `gate.costPerRun.maxIncrease  20%` (was `20 %`), and its help and the bundled settings schema's descriptions write it the same way. JSON output, verdict values and exit codes are unchanged; the web app now says PASS as the CLI does.
