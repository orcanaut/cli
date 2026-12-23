---
title: Skills page
description: Skills, their versions and task packs; start an eval.
---

**Skills** lists the skills with their project, the version that is offered and the latest version.
Filter by project (or **Not assigned**) and by **Offered**.

## A skill's page

- **Project**: assign the skill to a project or unassign it (it then runs on the default project).
- **Start eval**: choose the version, the baseline (a version, the previous one or no skill) and
  optionally a task limit for a trial. **Estimate** shows the expected cost without starting.
- **Task pack**: the current pack on the project with its tasks, difficulty and, after calibration,
  each task's solve rate without the skill. **Generate pack** or **Regenerate**. A pack being made
  shows its progress.
- **Versions**: each opens its version page. **Compare versions** shows the diff of two versions. One
  version can be marked as **offered**: see [Offer a version](#offer-a-version).
- **Evals** of the skill.

## Offer a version

An admin picks the version of a skill that the organization offers. It is a mark with a history: it installs
nothing, and pushing a new version does not change it.

On the **Versions** tab, choose **Offer a version**. You see what changed since the version offered now and the
version's last eval. The eval is not required; if it failed, you confirm once more. To go back, offer the older
version. **Withdraw** stops offering the skill and asks for a reason. Every member sees which version is offered
and, below the versions, who changed it and when.

A version that [likely holds a secret](/security/#what-push-uploads), a plugin and a preview cannot be offered,
and an API token can never offer anything.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Compare with previous** opens the diff.

## A task

Click a task in the pack to see it in full: the instruction the agent gets, the difficulty and solve
rate, the Gherkin **Scenarios** of what the hidden tests check, the **Test files** themselves, the
test command, and the files the reference solution changes. The agent never sees the tests; members
of the organization do.
