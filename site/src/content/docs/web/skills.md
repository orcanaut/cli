---
title: Skills page
description: Skills, their versions and task packs; start an eval.
---

**Skills** lists the skills with their project and latest version. Filter by project, or by
**Not assigned**.

## A skill's page

- **Project**: assign the skill to a project or unassign it (it then runs on the default project).
- **Start eval**: choose the version, the baseline (a version, the previous one or no skill) and
  optionally a task limit for a trial. **Estimate** shows the expected cost without starting.
- **Task pack**: the current pack on the project with its tasks, difficulty and, after calibration,
  each task's solve rate without the skill. **Generate pack** or **Regenerate**. A pack being made
  shows its progress.
- **Versions**: each opens its version page. **Compare versions** shows the diff of two versions.
- **Evals** of the skill.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Compare with previous** opens the diff.

## A task

Click a task in the pack to see it in full: the instruction the agent gets, the difficulty and solve
rate, the Gherkin **Scenarios** of what the hidden tests check, the **Test files** themselves, the
test command, and the files the reference solution changes. The agent never sees the tests; members
of the organization do.
