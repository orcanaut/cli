---
"@orcanaut/cli": minor
---

`orcanaut report` and a finished `orcanaut eval --wait` start with the result: is the new version better, worse, not worse, or can the runs not tell, and why. The report then shows the two numbers it rests on, rules followed and Task works (the runs where the task's own tests passed, rule tests left out), and cost and time per run when their change is proven. `orcanaut status` has a RESULT column. The verdict and the exit codes do not change.

A plugin skill's readings say "no change seen" for a change of 0 and "not proven" for a small one instead of "no change", and cost and time read proven only when their 97.5 % interval leaves out 0.
