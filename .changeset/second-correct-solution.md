---
"@orcanaut/cli": minor
---

`pack validate` checks a pack the way Orcanaut does. A second correct solution (`alternatives/`) with other names must pass: a rule's test that refuses it refuses the task and says which names it depends on, and a task's own test that refuses it is switched off. A rule's test must not pass on the project without a solution. A test that expects `null`, or that loads the code and runs it, is accepted, also with `expect` of Vitest and Jest and in TypeScript, and the message tells an assertion that is not recognised from a run that broke. Rules about how the agent works can carry a `check` in `pack.yaml`.
