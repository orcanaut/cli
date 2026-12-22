---
"@orcanaut/cli": minor
---

`pack validate` adds check V4: every task lists the skill's rules it checks (`rules` in task.yaml), each with `rule-broken/<rule>.patch`, the reference solution with that rule broken. With it applied, one of the rule's tests must fail and every other hidden test pass (read from the JUnit report). A task without rules now fails the format. The time V4 adds is printed apart, and `pack push --wait` shows its share of the verification's cost.
