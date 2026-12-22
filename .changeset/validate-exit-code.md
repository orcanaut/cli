---
"@orcanaut/cli": patch
---

`pack validate`: a test run passes only when the command exits 0, also when it wrote a report (a .NET test project that does not build writes no TRX of its own, so the other projects' reports show only passes).
