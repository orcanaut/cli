---
"@orcanaut/cli": minor
---

What finds a skill's rules after a push is called Extract Rules everywhere. This version is needed for Orcanaut Cloud from 29 December 2026.

- `orcanaut push` prints `Extract Rules:` instead of `Analysis:`.
- Breaking change. In `--json`, `push` has `extractRules` instead of `analysis`, and an eval has `waitsForExtractRules` instead of `waitsForAnalysis`.
- Breaking change. The project setting `findRules` is now `extractRules`. Saved settings were converted; change the key in your own settings file.
