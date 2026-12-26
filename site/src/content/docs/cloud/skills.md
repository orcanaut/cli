---
title: Skills page
description: Skills, their versions and eval tasks; start an eval.
---

**Skills** lists the skills with the mark **In Skill Registry** and the latest version, and with their project when several
are in view. Choose the projects in the [top bar](/cloud/projects/) and filter by **Skill Registry**.

## A skill's page

The head has the latest version and the project the skill is evaluated on. **Settings** changes the project (**change**
moves the skill to another; every skill is in one) and has the skill's own eval budget, limits and required rules, each
with a line saying where the value comes from; see [Limits of one skill](/concepts/gate/#limits-of-one-skill). A plugin has the same.

Then four tabs:

- **Evals** of the skill, with **Start eval**: choose the version, the baseline (a version, the previous one or no
  skill) and optionally a task limit for a trial. The dialog says the expected cost before you start.
  **More options** has a budget and stricter limits for this eval.
- **Rules**: each rule of the skill and how often the agent followed it, by version.
- **Tasks**: the skill's current eval tasks on the project, their difficulty and, after calibration,
  how the agent does on each task without the skill. **Add tasks** shows the commands for your own coding agent, which
  writes tasks without credits. On Team and Enterprise, **Generate tasks** or **Regenerate** lets Orcanaut write them
  and says the most it can cost first. Tasks being made show their progress. Under the tasks, **Rules the tasks check**
  shows how many tasks check each rule of the skill, the least covered first: an eval can prove that a rule is followed
  more or less often when 2 or more tasks check it.
- **Versions**: each version with its **Last result** (the gate; it opens the eval with the numbers) and
  when it was pushed and by whom.
  Each opens its version page. While the newest version has no eval, **Eval v5** starts one. **Compare versions** shows
  the diff of two versions.

## Skill Registry

On Team and Enterprise an organization admin can turn on **Enable Skill Registry** in
**Organization settings → Skill Registry**. New organizations start with it off. Orcanaut Cloud has
no control for publishing a skill or taking one out for now; skills published before stay published. The organization's
**Publication policy** applies to all of them.

- **Latest version** (default) offers the newest regular version as soon as anyone pushes it, including CI.
- **Latest passing version** offers the highest version number with a final PASS as the candidate
  on the skill's current project. One PASS qualifies even if a later
  eval of that version fails. Previews and results without a gate never qualify. No eval starts automatically.

If v2 passed, v3 failed and v4 is running, MCP offers v2. Once v4 passes it replaces v2.
Changing project or policy changes which versions qualify. With no qualifying version, agents cannot load
the skill.

Copy the server address or choose **Connect an agent** in Settings → Skill Registry. **Connections** lists
your agents (everyone's for admins) and lets you disconnect them. Turning off the registry stops new
connections, listing and loading while keeping the policy and selections for when you turn it back on.
It does not remove copies agents already loaded.

Every member sees on the **Skills** list which skills are published. A plugin cannot be published.

A push to a published skill that [likely holds a secret](/security/#what-push-uploads), or that agents could not load, is
refused and nothing is stored.

## A plugin's page

**Plugins** has the uploads of kind plugin. A plugin's page has these tabs:

- **Skills**: the skills inside it, with what the last eval found in each, what the latest version changes and how many
  tasks it has. Below them are the plugin's tasks and the tasks across skills, where no skill or a different one
  should be used.
- **Evals** and **Versions**, as on a skill's page.
- **Contents**: shared files, hooks, MCP servers, commands and agents, and which skills use them.

Click a skill to open its own page: its result in each of the plugin's evals, its rules and its tasks. A skill in a plugin
has no versions or evals of its own; they are the plugin's.

Tasks are kept per skill. **Generate tasks** makes them for the skills without any and says the most it costs per skill
and in all; the others keep theirs. A changed skill needs tasks of its own before an eval of the plugin starts.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Compare with previous** opens the diff.

**Analysis** shows how the rules were found after the push: its steps, time and cost, and how many rules are new or changed.
The page follows it while it runs. When it could not run, the page says why, the rules are an estimate, and
**Analyze again** starts it again. [What is sent to a model](/security/#analysis-after-a-push) and
[what it costs](/plans/#what-a-push-costs).

A version pushed before 27 December 2026 keeps its estimate until the next push or **Analyze again**.

On the newest version you can correct the rules it found; the next analysis keeps your change:

- **Edit** changes a rule's wording, until its sentence in the skill changes.
- **Edit → Not a rule** takes it off the list. A [required rule](/concepts/gate/#required-rules) has to be taken off the required rules first.
- **Add rule** adds one that was missed. It has no task yet, so no eval checks it until you add one.

Rules from a `pack.yaml` are changed there.

## A task

Click a task to see it in full: the instruction the agent gets, the difficulty and its rate
without the skill, the Gherkin **Scenarios** of what is checked, the **Test files** themselves, the
test command, and the files the reference solution changes. The agent never sees the tests; members
of the organization do.
