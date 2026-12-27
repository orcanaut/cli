---
"@orcanaut/cli": minor
---

Eval tasks hold rule checks only. An eval measures whether the agent kept the skill's rules, and nothing measures the correctness of the task any more.

- `orcanaut tasks validate` and `orcanaut tasks push` need one to three other correct solutions in `alternatives/` for every task, and a rule check that refuses one of them fails the task. Tasks pulled from before need them before the next push. `behavior-broken.patch`, `tests.feature` and test cases of no rule are not read.
- `orcanaut tasks push` needs `--confirm-validation` for every set of tasks that has changed.
- `orcanaut eval --gate` takes `rulesFollowed`, `costPerRun` and `timePerRun`; `taskWorks`, `success`, `passHatK`, `floor` and `tokens` are gone, also from the project settings.
- `orcanaut report` and `orcanaut eval --wait` no longer print Task works, the success rate, tokens per verified task and the runs by task of a plugin's skill.
