---
title: Where an eval uses AI
description: The three places where AI takes part in an eval, what it decides in each, and how to turn it off.
---

Your agent runs the tasks. Around it, Orcanaut uses AI in three places. Everything else, the checks, the counting and the [gate](/concepts/gate/), is code.

| Place | What AI decides | Does it count? |
|---|---|---|
| Finding the rules | Which rules a skill has | Yes. The Rules score stands on this list |
| Generating tasks | The work of each task and the rules it brings up | Yes. Every version gets the same tasks |
| Reading the runs | Whether the agent kept a rule that no check decides | Yes, in the Rules score |
| AI Skill Review | Which change of the skill touches which rule, and which version did a task better | No. It only informs |

<div class="eval-flow">
<p><strong>Before the eval</strong><span><a href="#finding-the-rules" data-ai><b>AI</b> Finding the rules</a><a href="/concepts/tasks/#generate-tasks" data-ai><b>AI</b> Generating tasks</a></span></p>
<p><strong>1. Prepare</strong><span><a href="/concepts/evals/#phases">Repository and sandboxes</a></span></p>
<p><strong>2. Execute</strong><span><a href="/concepts/evals/#phases">Your agent works on every task with each version</a></span></p>
<p><strong>3. Verify</strong><span><a href="/concepts/tasks/#what-a-task-is">Rule checks</a><a href="#reading-the-runs" data-ai><b>AI</b> Reading the runs</a></span></p>
<p><strong>4. Results</strong><span><a href="/concepts/reports/#the-rules-score">Rules score</a><a href="#ai-skill-review" data-informs>AI Skill Review, only informs</a></span></p>
</div>

## Finding the rules

When a push changes the rule files of a skill, AI reads them and lists the rules. Every rule points to its place in the skill, so you can see the words it comes from.
AI does not say whether a rule was kept.

The list is a proposal. On the page of the version you can reword a rule, take one out or add one that AI missed.

## Reading the runs

A rule check decides a rule where there is one. Most rules have none, for example "Explain why you chose the library".
AI reads each run for every rule of the version, whatever its task was written for, and gives one answer for each rule.
It leaves out the rules marked **Cannot be checked** and those the task's own text tells.

| Answer | Counts? |
|---|---|
| **kept** | Yes |
| **broken** | Yes, when both steps below agree |
| **n/a**: the rule did not apply to the run | No |
| **cannot tell** | No |

It works in two steps:

1. **Evaluate Rules** reads the run for all its rules: the skill, the task, the whole change and every step of the agent.
2. **Confirm Broken** asks again about every rule that came out broken, without the first answer. When the two differ, the result is **cannot tell**.

- Kept and broken must name the lines of the run they rest on. Open the rule in the report to see them.
- AI is not told which version it reads.
- A rule the text of a task tells is not read in the runs of that task: the agent would keep it without the skill too.
- AI reads every run, within the eval budget. In a plugin it reads a run for the rules of the skill its task belongs to.

Orcanaut does not read a run it cannot reach in the time it has: at least 5 minutes, more with more runs and rules. Such a run does not count, and the report says how many were read.
AI can be wrong. Open the rule in the report to see the lines its answer rests on.

## AI Skill Review

An eval against a previous version uses AI in two steps:

- Before the runs, AI reads how the skill's text changed and says which rules each change touches. It does not know the results.
- After the runs, AI compares what the two versions did in the same task, without knowing which is which. It says for each criterion which one is better, or that there is no difference. It compares the first 20 tasks. Values that look like secrets are hidden from it.

Code puts the heading and **Why the score changed** together from the results of the rules.
The comparison is the section **Task implementation quality** of the report.
Neither changes the Rules score or the gate. See [AI Skill Review](/concepts/reports/#ai-skill-review) and [Task implementation quality](/concepts/reports/#task-implementation-quality).

## Turn it off

| To turn off | Do this | What happens |
|---|---|---|
| Comparing how the tasks were done | Switch off **Task implementation quality** in Project settings | The report has no section Task implementation quality. AI Skill Review stays |
| Finding the rules | Switch off **Extract Rules after a push** in Project settings | A version with changed rule files has no rules, and an eval has no Rules score until you click **Extract Rules** on the page of the version |

Both are in the [project's settings](/cloud/projects/#a-projects-settings), and an admin changes them. Reading the runs cannot be turned off: without it, rules no check can read would have no result.
