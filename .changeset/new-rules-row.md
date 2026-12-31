---
"@orcanaut/cli": minor
---

`report`, `status` and `eval --wait` say how the rules only the new version has are kept: `New rules in v2: 36%`. The line with every other tested rule is gone, because its two numbers could not be compared. With `--json`, `result.newRules` (`kept`, `tested`) takes the place of `result.other`.
