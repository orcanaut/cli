---
title: How Orcanaut works
description: What Orcanaut does and the few ideas behind it.
---

Orcanaut runs your coding agent with two versions of a skill on the same tasks from your repository and shows which version works better. The first version of a skill is compared with the agent without the skill.

- In [Orcanaut Cloud](https://cloud.orcanaut.com/), connect GitHub, configure a project and read reports.
- In the CLI, push skills, prepare tasks and start evals. `orcanaut tasks validate` checks the task definitions and their links to the skill's rules. It runs no code from your repository.

Evals run in Cloud. After each agent run, Verify checks the changes and steps the agent made against the skill's rules.

The result is the [Rules score](/concepts/reports/#the-rules-score) of both versions and its change. You can set [limits](/concepts/gate/) for the score, cost and time.

## The pieces

1. **[Organization](/concepts/organizations/).** Your team's space. Your first sign-in creates one.
2. **[Project](/concepts/projects/).** One GitHub repository and its eval settings.
3. **[Skill](/concepts/skills/).** A folder with `SKILL.md`. Each push of new content is a new version.
4. **[Eval tasks](/concepts/tasks/).** Tasks for your repository, each with checks of the
   skill's rules. Written once and reused, so you can compare evals.
5. **[Eval](/concepts/evals/).** One version against a baseline on every task of the skill, several
   runs each, in sandboxes.
6. **[Result](/concepts/reports/#the-rules-score).** The Rules score of both versions, the change and whether it is proven.
7. **[Report](/concepts/reports/).** What was compared, the Rules score, the rules behind it, cost and
   time, task by task.

Next: [First skill eval](/get-started/quickstart/).
