---
title: Skills page
description: Skills, their versions, rules and eval tasks.
---

Open **Instructions → Skills** or **Plugins**. Filter by project in the top bar.

## A skill's page

Open a skill for its latest version, **Changes since** and **Files**. Use **Settings** for its project.

Three boxes show where the skill stands:

- **Latest eval**: the versions it compared and its [Rules score](/concepts/reports/#the-rules-score) with the change and the [gate](/concepts/gate/) badge. Use **Last completed** when available or **All evals** for history. For a first run, follow [Start an eval](/cloud/evals/#start-an-eval).
- **Tasks**: how many there are, and **All tasks**, where you add more. When new tasks fail their check, evals stay
  on the current ones.
- **Versions**: how many there are, and **All versions**.

Below them are the rules of the newest version, for example **Rules in v4**. After an eval of that version they are in two lists:

- **Tested**: how often each rule was kept in the last version with a result and in the newest one. The lowest result comes
  first. The link opens the eval the numbers come from. Click **RULE** or a version above the list to sort by it, and click again to turn the order round.
- **Not tested**: the rules without a result, and why. They are not in the score.

Before the first eval there is one list. Open a rule for its ID, source and earlier versions.

| Result | It means |
|---|---|
| **Better**, **Worse** | The change is [proven](/concepts/reports/#when-a-change-is-proven) |
| **No clear change** | The eval did not prove a change |
| **Did not come up in any run** | No run of the eval had to do with the rule |
| **Told in every task** | The text of each task says the rule itself, so keeping it shows nothing of the skill |
| **No task** | Only in evals from before 31 December 2026: no task was written for the rule |
| **Cannot be checked** | Nothing in a run can show whether the rule was kept, so AI does not read the runs for it |

### Versions

Choose **All versions** to see what each version changed, its last result, which opens its eval, and who pushed it. **CURRENT** marks the newest.
**Compare versions** opens the diff of two versions. **Previews** are below them.

Open a version, then its rules, to see the rules it had and how often each was kept. Rules you removed later are there too.

### Tasks

Choose **All tasks** to read them.

With a connected repository, choose **Add tasks**. Choose how many and how complex, and check the estimate. [Orcanaut writes them](/concepts/tasks/#generate-tasks) and adds them to the current ones.

## Skill Registry

On Team and Enterprise an organization admin can turn on **Enable Skill Registry** in
**Organization settings → Skill Registry**. New organizations start with it off. Orcanaut Cloud has
no control for publishing a skill or taking one out for now; skills published before stay published.

Agents get the newest version as soon as anyone pushes it, including CI. No eval is needed, and no result of an eval
holds a version back. Previews are never offered.

**A version with a serious [security finding](/security/#the-security-check) is held back.** Agents get the newest
version without one, or no version. To release it, push a fixed version, or have an admin
[accept the finding](/cloud/evals/#accept-a-serious-finding). **Held back** in **Organization settings → Skill Registry** lists these versions and what agents
get instead.

Copy the server address or choose **Connect an agent** in **Organization settings → Skill Registry → Distribution**. **Connections** lists
your agents (everyone's for admins) and lets you disconnect them. Turning off the registry stops new
connections, listing and loading while keeping the selections for when you turn it back on.
It does not remove copies agents already loaded.

Every member sees on the **Skills** list which skills are published. A plugin cannot be published.

A push to a published skill that [likely holds a secret](/security/#what-push-uploads), or that agents could not load, is
refused and nothing is stored.

## A plugin's page

**Plugins** has the uploads of kind plugin. A plugin's page is like a skill's, with **Skills** in place of the rules: what the
newest version changes in each skill, its tasks, how many of its rules were tested and its result on its own.
**All versions** lists previous uploads. **Add tasks**, under **All tasks**, shows CLI commands for the entire plugin.
**Contents**, beside **Skills**, has the shared files, hooks, MCP servers, commands and agents, and which skills use them.

Click a skill to open its own page: its latest result, its tasks and its rules. **All results** has its results in the plugin's evals. A skill in a plugin
has no versions or evals of its own; they are the plugin's.

Tasks are kept per skill. A changed skill needs tasks of its own before an eval of the plugin starts.

## A version

The version as it was pushed: `SKILL.md` with its name and description, every file in a viewer,
the SHA-256, who pushed it and when, and its parent. **Changes since v1** opens the diff,
and a changed rule shows its wording before. After an eval, each rule shows how often it was kept.

**Extract Rules** shows how the rules were found after the push: its steps, time and cost, and how many rules are new or changed.
The page follows it while it runs. Until it is done, the version has no rules. When it could not run, the page says why, and
**Extract Rules again** starts it again. [What is sent to a model](/security/#extract-rules-after-a-push) and
[what it costs](/plans/#what-a-push-costs).

A version pushed before 27 December 2026 can have no rules. Click **Extract Rules** or push again.

Each rule links to the words of this version that say it, such as `SKILL.md:11–12`; the link opens the file with those lines
marked. **NO SOURCE** means the skill has no words that match the rule. The rule still counts, and results do not change.

After the rules are found, each new or changed one is compared with its words in the skill, and its sentence is corrected when it says
something else. **UNSURE** means the rule may still ask for something else than the skill. Click it to see why. The rule counts like any other.
The mark goes away when you change those words in the skill and push, or when **Extract Rules again** finds nothing wrong.

Each file shows how many rules it holds, or **NOT READ** with the reason. Extract Rules reads `SKILL.md` and the `.md` and `.txt` files it leads to.
To have another such file read, name it in `SKILL.md` and push again. An open file shows its rules beside the lines.
The link **2 files not read** beside the rules counts the documents that may hold rules but that neither `SKILL.md` nor a file it leads to names.
All files it reads may have 200 kB together. A larger skill gets no rules, and the page and `orcanaut push` say so.

**INCOMPLETE** means the list may lack a rule. Click it to see why. When it says that Extract Rules reached its cost limit,
the rules found so far stay and count.
`orcanaut skill rules <skill>` prints the same list in the terminal.

Nobody edits the list by hand. To change, add or remove a rule, change the skill's text and push it. When only the sentence of a rule is wrong,
**Extract Rules again** compares every rule with the skill and can correct it.

### Rules by topic

When a skill has more than 20 rules, Orcanaut puts them into at most ten topics, such as **Error handling** or **File names**, so you can read a long list part by part.
A rule no topic fits stands under **Other**. A topic only sorts the list: it changes no rule and no score.

The page of the skill shows each topic in one row with the number of its rules and how often the newest version kept them, the least kept topic first. Click it to see its rules.
An eval [divides its list too](/concepts/reports/#the-list-of-rules), each group on its own, so the number of a topic can differ there.

A version gets its topics when its rules are found after a push. One pushed before 2 January 2027 has none, and its list looks as before. The next push that changes the rules gives them topics.

### Archived rules

A rule with eval results is never deleted. When **Extract Rules again** no longer finds it, it is **Archived**: new evals, the Rules
the score skips it, and its results stay in the rule history. It comes back when a later version says it again.

New wording keeps the rule's results. The rule shows **Tested as** with the earlier words.

## A task

Open a task to read the instruction and linked rules. Verify records evidence after the agent finishes.
