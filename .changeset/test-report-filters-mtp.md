---
"@orcanaut/cli": patch
---

`pack validate`: a test run whose filter matches nothing (every test skipped, or node's case for a whole file) no longer counts as passing. `dotnet test` on Microsoft.Testing.Platform (`global.json` `test.runner`) is left as it is, because `--logger` stops it, and check V4 says which TRX option to add.
