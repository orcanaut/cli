---
"@orcanaut/cli": patch
---

`pack validate`: node's case for a whole test file (a file without `test()` calls) counts as a run again, so such a suite passes.
