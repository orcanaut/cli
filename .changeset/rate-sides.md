---
"@orcanaut/cli": patch
---

`orcanaut report`: a rate beside its change (rules followed, each rule, success rate) shows the means the change is the difference of, each task weighted alike, so new minus previous is the change shown; reports stored earlier get the same means from their per-task counts. A rule's runs read "83% (6 runs)" instead of "5 of 6", since the share weighs tasks, not checks.
