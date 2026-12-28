---
title: How Orcanaut works
description: What Orcanaut does and the few ideas behind it.
---

Compare two versions of a skill on the same repository tasks. For the first version, compare against the agent without the skill.

- In [Orcanaut Cloud](https://cloud.orcanaut.com/), connect GitHub, configure a project and read reports.
- In the CLI, push skills, prepare tasks and start evals. Validation can run tests locally. Evals run in Cloud.

The gate checks rule adherence. New projects allow a 20% relative drop in Rules score.

## The pieces

1. **[Organization](/concepts/organizations/).** Your team's space. Your first sign-in creates one.
2. **[Project](/concepts/projects/).** One GitHub repository and its eval settings.
3. **[Skill](/concepts/skills/).** A folder with `SKILL.md`. Each push of new content is a new version.
4. **[Eval tasks](/concepts/tasks/).** Tasks for your repository, each with checks of the
   skill's rules. Made once per project and skill and reused, so evals compare.
5. **[Eval](/concepts/evals/).** One version against a baseline on every task of the skill, several
   runs each, in sandboxes.
6. **[Verdict](/concepts/verdicts/).** PASS, FAIL or INCONCLUSIVE, from the gate's rules; NO GATE without rules.
7. **[Report](/concepts/reports/).** What was compared, why the verdict, the Rules score, cost and
   time, task by task.

Next: [Quickstart](/get-started/quickstart/).
