---
title: Skills page
description: Skills, their versions, rules and eval tasks.
---

**Skills** lists the skills with the mark **In Skill Registry** and the latest version, and with their project when several
are in view. Choose the projects in the [top bar](/cloud/projects/) to narrow the list. **In Skill Registry** marks published skills.

## A skill's page

The head has the latest version, who pushed it and when, **Changes since** the version before it and **Files**. The
project is in the bar above. **Settings** changes the project (**change**
moves the skill to another; every skill is in one) and has the skill's
[required rules](/concepts/gate/#required-rules). The eval budget and the limits are the project's. A plugin has the same.

The page is about the newest version, from top to bottom:

- **Latest eval**: the two versions compared, the older first, and the [gate](/concepts/gate/). Click the gate to open the
  eval, which says why. While an eval waits or runs, or when it failed, **Last completed** leads to the last finished one, with
  its own versions. **All evals** opens the skill's history. With no eval yet, **Go to Evals** is where you
  [start one](/cloud/evals/#start-an-eval). A highlighted button is the next step.
- **Rules**: each rule, how many tasks check it and its result in the last eval. Rules that got worse, are new or changed, or
  have too few tasks come first. Open a rule to see its ID, its tasks and where the skill says it.

  | Result | It means |
  |---|---|
  | **Broken** | A required rule was not kept in every run |
  | **Better**, **Worse** | The change is [proven](/concepts/reports/#when-a-change-is-proven) |
  | **No clear change** | The eval did not prove a change |
  | **Needs 1 more task**, **Needs 2 tasks** | A rule needs at least 2 tasks to get a result |
  | **Cannot be tested** | No task can check it. It still counts in "12 of 14 tested" |

- **Tasks**: how many there are, and **Add tasks**. When new tasks fail their check, evals stay
  on the current ones.
- **Versions**: what each one changed, its last result, which opens its eval, and who pushed it; **CURRENT** marks the newest. With more than three versions, **Compare versions** opens the diff of two versions. **Previews** are below them.

Under **Tasks**, open the task count (for example **All 3 tasks**) when available. From version 2, **Results by version** appears when rule history exists or may be available.

### Tasks

The Tasks page has the skill's current eval tasks on the project, their difficulty and, after calibration,
how the agent does on each task without the skill. With a connected repository, **Add tasks** shows the CLI commands for your own coding agent, which
writes tasks locally on your subscription, and the command that pushes them. When new tasks fail their check, the page says why for
each task and which set evals stay on.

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

**Plugins** has the uploads of kind plugin. A plugin's page is like a skill's, with **Skills** in place of the rules: what the
newest version changes in each skill, its tasks, how many of its rules were tested and its result on its own.
**Tasks** is the same as on a skill and also counts the tasks across skills, where no skill or a different one should be used. **Versions** lists previous uploads. With more than three versions, use **Compare versions**. **Add tasks** shows CLI commands for the entire plugin, including its boundary tasks.
**Contents**, beside **Skills**, has the shared files, hooks, MCP servers, commands and agents, and which skills use them.

Click a skill to open its own page: its result, its rules and its earlier results in the plugin's evals. A skill in a plugin
has no versions or evals of its own; they are the plugin's.

Tasks are kept per skill. A changed skill needs tasks of its own before an eval of the plugin starts.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Changes since v1** opens the diff,
and a changed rule shows its wording before.

**Analysis** shows how the rules were found after the push: its steps, time and cost, and how many rules are new or changed.
The page follows it while it runs. When it could not run, the page says why, the rules are an estimate, and
**Analyze again** starts it again. [What is sent to a model](/security/#analysis-after-a-push) and
[what it costs](/plans/#what-a-push-costs).

A version pushed before 27 December 2026 keeps its estimate until the next push or **Analyze again**.

Each rule links to the words of this version that say it, such as `SKILL.md:11–12`; the link opens the file with those lines
marked. **NO SOURCE** means the skill has no words that match the rule, for example because an older `pack.yaml` words it differently. The
rule still counts, and results do not change. To give it a place, add the skill's words as
[`quote` in `pack.yaml`](/guides/write-a-pack-with-your-agent/#a-new-version).

On the newest version you can correct the rules it found; the next analysis keeps your change:

- **Edit** changes a rule's wording, until its sentence in the skill changes.
- **Edit → Not a rule** takes it off the list. A [required rule](/concepts/gate/#required-rules) has to be taken off the required rules first.
- **Add rule** adds one that was missed. The skill must say it: when your wording differs, copy the skill's words into **Words in the skill**. It has no task yet, so no eval checks it until you add one.

Rules from a `pack.yaml` are changed there.

## A task

Click a task to see it in full: the instruction the agent gets, the difficulty and its rate
without the skill, the **Rule checks** with one row per rule (click one for its code), the
test command, and the files the reference solution changes. The agent never sees the checks; members
of the organization do.
