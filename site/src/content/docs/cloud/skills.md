---
title: Skills page
description: Skills, their versions, rules and eval tasks.
---

Open **Instructions → Skills** or **Plugins**. Filter by project in the top bar.
**In Skill Registry** marks published skills.

## A skill's page

Open a skill for its latest version, **Changes since** and **Files**. Use **Settings** for its project and [required rules](/concepts/gate/#required-rules).

Three boxes show where the skill stands:

- **Latest eval**: the versions it compared and its result. Open the result to see the [gate](/concepts/gate/) reason. Use **Last completed** when available or **All evals** for history. For a first run, follow [Start an eval](/cloud/evals/#start-an-eval).
- **Tasks**: how many there are, and **All tasks**, where you add more. When new tasks fail their check, evals stay
  on the current ones.
- **Versions**: how many there are, and **All versions**.

Below it is **Rules**: every rule of the newest version, with how often it was kept in the last version with a result
and in the newest one. The lowest result comes first. Click **RULE** or a version above the list to sort by it, and click again to
turn the order round. Open a rule for its ID, tasks, source and earlier versions.

| Result | It means |
|---|---|
| **Broken** | A required rule was not kept in every run |
| **Better**, **Worse** | The change is [proven](/concepts/reports/#when-a-change-is-proven) |
| **No clear change** | The eval did not prove a change |
| **Needs 1 more task**, **Needs 2 tasks** | A rule needs at least 2 tasks to get a result |
| **Cannot be tested** | No task can check it. It still counts in "12 of 14 tested" |

### Versions

Choose **All versions** to see what each version changed, its last result, which opens its eval, and who pushed it. **CURRENT** marks the newest.
**Compare versions** opens the diff of two versions. **Previews** are below them.

Open a version, then its rules, to see the rules it had and how often each was kept. Rules you removed later are there too.

### Tasks

Choose **All tasks**. Check difficulty and, after calibration, results without the skill.

With a connected repository, choose **Add tasks**. The dialog shows CLI commands for your agent. [Validate locally and approve verification](/guides/write-tasks-with-your-agent/#how-it-works) before replacing the current tasks. If verification fails, the current tasks stay active.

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

**A version with a serious [security finding](/security/#the-security-check) is held back.** Agents get the newest version the
policy allows without one, or no version. To release it, push a fixed version, or have an admin
[accept the finding](/cloud/evals/#accept-a-serious-finding). **Held back** in **Organization settings → Skill Registry** lists these versions and what agents
get instead.

Copy the server address or choose **Connect an agent** in **Organization settings → Skill Registry → Distribution**. **Connections** lists
your agents (everyone's for admins) and lets you disconnect them. Turning off the registry stops new
connections, listing and loading while keeping the policy and selections for when you turn it back on.
It does not remove copies agents already loaded.

Every member sees on the **Skills** list which skills are published. A plugin cannot be published.

A push to a published skill that [likely holds a secret](/security/#what-push-uploads), or that agents could not load, is
refused and nothing is stored.

## A plugin's page

**Plugins** has the uploads of kind plugin. A plugin's page is like a skill's, with **Skills** in place of the rules: what the
newest version changes in each skill, its tasks, how many of its rules were tested and its result on its own.
**Tasks** also counts the tasks across skills, where no skill or a different one should be used. **All versions** lists previous uploads. **Add tasks**, under **All tasks**, shows CLI commands for the entire plugin, including its boundary tasks.
**Contents**, beside **Skills**, has the shared files, hooks, MCP servers, commands and agents, and which skills use them.

Click a skill to open its own page: its latest result, its tasks and its rules. **All results** has its results in the plugin's evals. A skill in a plugin
has no versions or evals of its own; they are the plugin's.

Tasks are kept per skill. A changed skill needs tasks of its own before an eval of the plugin starts.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Changes since v1** opens the diff,
and a changed rule shows its wording before. After an eval, each rule shows how often it was kept.

**Analysis** shows how the rules were found after the push: its steps, time and cost, and how many rules are new or changed.
The page follows it while it runs. When it could not run, the page says why, the rules are an estimate, and
**Analyze again** starts it again. [What is sent to a model](/security/#analysis-after-a-push) and
[what it costs](/plans/#what-a-push-costs).

A version pushed before 27 December 2026 keeps its estimate until the next push or **Analyze again**.

Each rule links to the words of this version that say it, such as `SKILL.md:11–12`; the link opens the file with those lines
marked. **NO SOURCE** means the skill has no words that match the rule, for example because an older `tasks.yaml` words it differently. The
rule still counts, and results do not change. To give it a place, add the skill's words as
[`quote` in `tasks.yaml`](/guides/write-tasks-with-your-agent/#a-new-version).

On the newest version you can correct the rules it found; the next analysis keeps your change:

- **Edit** changes a rule's wording, until its sentence in the skill changes.
- **Edit → Not a rule** takes it off the list. A rule with eval results is [archived](#archived-rules) instead. A [required rule](/concepts/gate/#required-rules) has to be taken off the required rules first.
- **Add rule** adds one that was missed. The skill must say it: when your wording differs, copy the skill's words into **Words in the skill**. It has no task yet, so no eval checks it until you add one.

Rules from a `tasks.yaml` are changed there.

### Archived rules

A rule with eval results is never deleted. When you take it off the list, **Analyze again** no longer finds it, or a pushed
`tasks.yaml` leaves it out, it is **Archived**: new evals, the Rules score and coverage skip it, and its results stay in the
rule history. Open the rule and choose **Restore** to bring it back.

New wording keeps the rule's results. The rule shows **Tested as** with the earlier words.

## A task

Open a task to read the instruction and linked rules. Verify records evidence after the agent finishes.
