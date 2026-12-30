---
title: Where an eval uses AI
description: The three places where AI takes part in an eval, what it decides in each, and how to turn it off.
---

Your agent runs the tasks. Around it, Orcanaut uses AI in three places. Everything else, the checks, the counting and the gate, is code.

| Place | What AI decides | Does it count? |
|---|---|---|
| Finding the rules | Which rules a skill has | Yes. The Rules score stands on this list |
| Generating tasks | The work of each task and the rules it brings up | Yes. Every version gets the same tasks |
| Reading the runs | Whether the agent kept a rule no check can read | Yes, in the Rules score and the gate |
| AI Review | Which version's change it prefers | No. It only informs |

<div class="eval-flow">
<p><strong>Before the eval</strong><span><a href="#finding-the-rules" data-ai><b>AI</b> Finding the rules</a><a href="/concepts/tasks/#generate-tasks" data-ai><b>AI</b> Generating tasks</a></span></p>
<p><strong>1. Prepare</strong><span><a href="/concepts/evals/#phases">Repository and sandboxes</a></span></p>
<p><strong>2. Execute</strong><span><a href="/concepts/evals/#phases">Your agent works on every task with each version</a></span></p>
<p><strong>3. Verify</strong><span><a href="/concepts/tasks/#what-a-task-is">Rule checks</a><a href="#reading-the-runs" data-ai><b>AI</b> Reading the runs</a></span></p>
<p><strong>4. Verdict</strong><span><a href="/concepts/reports/#the-rules-score">Rules score</a> → <a href="/concepts/gate/">The gate: PASS, FAIL or INCONCLUSIVE</a><a href="#ai-review" data-informs>AI Review, only informs</a></span></p>
</div>

## Finding the rules

When a push changes the rule files of a skill, AI reads them and lists the rules. Every rule points to its place in the skill, so you can see the words it comes from.
AI does not say whether a rule was kept.

The list is a proposal. On the page of the version you can reword a rule, take one out or add one that AI missed.

## Reading the runs

A check in a task decides a rule whenever a check can. Some rules no check can read, for example "Explain why you chose the library".
For a task with such a rule, AI reads each run and gives one answer for the rule:

| Answer | Counts? |
|---|---|
| **kept** | Yes |
| **broken** | Yes, when both steps below agree |
| **n/a**: the rule did not apply to the run | No |
| **cannot tell** | No |

It works in two steps:

1. **Evaluate Rules** reads the run for all its rules: the skill, the task, the whole change and every step of the agent.
2. **Confirm Broken** asks again about every rule that came out broken, without the first answer. When the two differ, the result is **cannot tell**.
   A [required rule](/concepts/gate/#required-rules) is always asked again.

- Kept and broken must name the lines of the run they rest on. Open the rule in the report to see them.
- AI is not told which version it reads.
- AI reads every task with such rules, within the eval budget.

How these answers reach the gate is in [The Rules score and the gate](/concepts/gate/#the-rules-score-and-the-gate).

## AI Review

AI compares the changes the two versions made in the same task and says which it prefers and why. It is not told which version is which. It compares the first 20 tasks.
Each pair is compared twice, in reverse order. AI answers each criterion on its own, and correctness and safety decide first which version it prefers. When the two answers disagree or AI is not sure, the result is cannot tell. Values that look like secrets are hidden from it.
It never changes the Rules score or the gate. See [Read a result](/concepts/reports/#in-orcanaut-cloud).

## Turn it off

| To turn off | Do this | What happens |
|---|---|---|
| AI Review | Switch off **AI Review** in Project settings | The eval has no AI Review. Nothing else changes |
| Finding the rules | Switch off **Extract Rules after a push** in Project settings | A version with changed rule files has no rules, and the gate is INCONCLUSIVE until you click **Extract Rules** on the page of the version |

Both are in the [project's settings](/cloud/projects/#a-projects-settings), and an admin changes them. Reading the runs cannot be turned off: without it, rules no check can read would have no result.
