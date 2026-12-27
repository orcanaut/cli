---
title: How Orcanaut works
description: What Orcanaut does and the few ideas behind it.
---

Orcanaut tells you whether a change to your coding agent made it better or worse **on your own
repository**. You change a skill (the instructions and files your agent reads), push the new
version, and Orcanaut Cloud runs the agent with the new version and with the previous one on the
same tasks. Every run is checked for the rules of the skill, and a gate turns the numbers into a verdict: PASS, FAIL or
INCONCLUSIVE. A new project starts with one limit: the Rules score may drop by at most 20%.

You use Orcanaut in two places:

- **Orcanaut Cloud** at [cloud.orcanaut.com](https://cloud.orcanaut.com/): sign in, connect GitHub,
  set up the default project, start evals, read reports, and administer the organization (members, API
  tokens, connections, billing).
- **The CLI** (`orcanaut`): push skills, write and verify Tasks, start and follow evals, and gate pull requests in CI. Evals
  run in Orcanaut Cloud, never on your machine; only `orcanaut tasks validate` runs your project's tests locally.

## The pieces

1. **[Organization](/concepts/organizations/).** Your team's space. Your first sign-in creates one.
2. **[Project](/concepts/projects/).** One GitHub repository and its eval settings.
3. **[Skill](/concepts/skills/).** A folder with `SKILL.md`. Each push of new content is a new version.
4. **[Eval tasks](/concepts/task-packs/).** Tasks for your repository, each with checks of the
   skill's rules. Made once per project and skill and reused, so evals compare.
5. **[Eval](/concepts/evals/).** One version against a baseline on every task of the skill, several
   runs each, in sandboxes.
6. **[Verdict](/concepts/verdicts/).** PASS, FAIL or INCONCLUSIVE, from the gate's rules; NO GATE without rules.
7. **[Report](/concepts/reports/).** What was compared, why the verdict, the Rules score, cost and
   time, task by task.

Next: [Quickstart](/get-started/quickstart/).
