---
title: Skills page
description: Skills, their versions and task packs; start an eval.
---

**Skills** lists the skills with their project, the mark **In Skill Registry** and the latest version.
Filter by project (or **Not assigned**) and by **Skill Registry**.

## A skill's page

The head has the project the skill is evaluated on (**change** assigns another; without one it runs on the default
project) and **Publish to Skill Registry**, see [below](#skill-registry). Then three tabs:

- **Evals** of the skill, with **Start eval**: choose the version, the baseline (a version, the previous one or no
  skill) and optionally a task limit for a trial. The dialog says the expected cost before you start.
- **Task pack**: the current pack on the project with its tasks, difficulty and, after calibration,
  each task's solve rate without the skill. **Add tasks** shows the commands for your own coding agent, which
  writes tasks without credits. On Team and Enterprise, **Generate pack** or **Regenerate** lets Orcanaut write them
  and says the most it can cost first. A pack being made shows its progress. Under the tasks, **Rules it checks**
  shows how many tasks check each rule of the skill, the least covered first: an eval can say that a rule got better
  or worse when 2 or more tasks check it.
- **Versions**: each version with its **last eval** (the result and **Task works** of both versions) and who pushed it.
  Each opens its version page. While the newest version has no eval, **Eval v5** starts one. **Compare versions** shows
  the diff of two versions.

## Skill Registry

An admin ticks **Publish to Skill Registry** on a skill's page. While it is ticked, the agents that people in the
organization [connected](/cloud/connect-an-agent/) get this skill, **always in its latest version**. Connecting agents is
part of the Team and Enterprise plans.

- **A push reaches people at once**, whoever pushes, also a CI job with an API token. Evaluate a change as a
  [preview](/reference/cli/#previews) first: a preview never reaches anybody.
- **To go back**, push a corrected version, or untick the skill. Pushing the files of an older version again makes no
  new version, so agents keep the latest one.
- **Unticking** takes the skill away: connected agents no longer find it or load it.

Every member sees whether a skill is published, by whom and since when. Only admins can tick or untick, and an API token
never can. A plugin cannot be published.

A skill whose latest version [likely holds a secret](/security/#what-push-uploads) cannot be published. Once it is
published, a push with a likely secret, or one that
[agents could not load](/cloud/connect-an-agent/#what-differs-from-an-eval), is refused and nothing is stored.

## A plugin's page

**Plugins** has the uploads of kind plugin. A plugin's page has the tabs of a skill's page and **Skills**, the skills
inside it. Its tasks are kept per skill, so its **Task pack** tab has a row for each: how many tasks it has, or none yet.
**Generate pack** makes tasks for the skills without any and says the most it costs per skill and in all; the others keep
theirs. A changed skill needs tasks of its own before an eval of the plugin starts.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Compare with previous** opens the diff.

## A task

Click a task in the pack to see it in full: the instruction the agent gets, the difficulty and solve
rate, the Gherkin **Scenarios** of what the hidden tests check, the **Test files** themselves, the
test command, and the files the reference solution changes. The agent never sees the tests; members
of the organization do.
