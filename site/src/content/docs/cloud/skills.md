---
title: Skills page
description: Skills, their versions and task packs; start an eval.
---

**Skills** lists the skills with the mark **In Skill Registry** and the latest version, and with their project when several
are in view. Choose the projects in the [top bar](/cloud/projects/) and filter by **Skill Registry**.

## A skill's page

**Settings** in the head opens the skill's own eval budget, limits and required rules, each with a line saying where the
value comes from; see [Limits of one skill](/concepts/gate/#limits-of-one-skill). A plugin has the same.

The head also has the project the skill is evaluated on (**change** moves it to
another; every skill is in one) and **Publish to Skill Registry**, see [below](#skill-registry). Then three tabs:

- **Evals** of the skill, with **Start eval**: choose the version, the baseline (a version, the previous one or no
  skill) and optionally a task limit for a trial. The dialog says the expected cost before you start.
  **More options** has a budget and stricter limits for this eval.
- **Task pack**: the current pack on the project with its tasks, difficulty and, after calibration,
  how the agent does on each task without the skill. **Add tasks** shows the commands for your own coding agent, which
  writes tasks without credits. On Team and Enterprise, **Generate pack** or **Regenerate** lets Orcanaut write them
  and says the most it can cost first. A pack being made shows its progress. Under the tasks, **Rules it checks**
  shows how many tasks check each rule of the skill, the least covered first: an eval can say that a rule got better
  or worse when 2 or more tasks check it.
- **Versions**: each version with its **Last result** (the gate, and **Rules followed** or **Task works** of both versions) and
  when it was pushed and by whom.
  Each opens its version page. While the newest version has no eval, **Eval v5** starts one. **Compare versions** shows
  the diff of two versions.

## Skill Registry

On Team and Enterprise an organization admin can turn on **Enable Skill Registry** in
**Organization settings → Skill Registry**. New organizations start with it off. An admin selects skills with
**Publish to Skill Registry** on each skill page. The organization's **Publication policy** applies to all of them.

- **Latest version** (default) offers the newest regular version as soon as anyone pushes it, including CI.
- **Latest passing version** offers the highest version number with a final PASS as the candidate
  on the skill's current project . One PASS qualifies even if a later
  eval of that version fails. Previews and results without a gate never qualify. No eval starts automatically.

If v2 passed, v3 failed and v4 is running, MCP offers v2. Once v4 passes it replaces v2.
Changing project or policy changes which versions qualify. With no qualifying version, agents cannot load
the skill. Compare **Published version** with **Latest version** on its page to see what is waiting and why.

Copy the server address or choose **Connect an agent** in Settings → Skill Registry. **Connections** lists
your agents (everyone's for admins) and lets you disconnect them. Turning off the registry stops new
connections, listing and loading while keeping the policy and selections for when you turn it back on.
Unticking a skill removes it from MCP. Neither action removes copies agents already loaded.

Every member sees whether a skill is published, by whom and since when. Only admins can tick or untick, and an API token
never can. A plugin cannot be published.

A skill whose latest version [likely holds a secret](/security/#what-push-uploads) cannot be published. Once it is
published, a push with a likely secret, or one that agents could not load, is refused and nothing is stored.

## A plugin's page

**Plugins** has the uploads of kind plugin. A plugin's page has these tabs:

- **Skills**: the skills inside it, with what the last eval found in each, what the latest version changes and how many
  tasks it has. Below them are the plugin's task pack and the tasks across skills, where no skill or a different one
  should be used.
- **Evals** and **Versions**, as on a skill's page.
- **Contents**: shared files, hooks, MCP servers, commands and agents, and which skills use them.

Click a skill to open its own page: its result in each of the plugin's evals, its rules and its tasks. A skill in a plugin
has no versions or evals of its own; they are the plugin's.

Tasks are kept per skill. **Generate pack** makes tasks for the skills without any and says the most it costs per skill
and in all; the others keep theirs. A changed skill needs tasks of its own before an eval of the plugin starts.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Compare with previous** opens the diff.

## A task

Click a task in the pack to see it in full: the instruction the agent gets, the difficulty and solve
rate, the Gherkin **Scenarios** of what the hidden tests check, the **Test files** themselves, the
test command, and the files the reference solution changes. The agent never sees the tests; members
of the organization do.
