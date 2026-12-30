---
title: CLI overview
description: What the Orcanaut CLI does, how to install it and where everything is documented.
---

The Orcanaut CLI (`orcanaut`) is the command line client of Orcanaut Cloud: push skills, run
evals, follow them and read reports, from a terminal or in CI. Evals run in Orcanaut Cloud, so it
needs only Node.js 22 or later. Task validation runs no project code.

Use Node.js 22+ and [connect a trusted repository](https://docs.orcanaut.com/get-started/quickstart/) to the **default** project as an admin.
Start from the pushed default branch with `skills/db-migrations/SKILL.md`.
Task validation checks definitions. Verify evaluates changed lines and recorded steps after each agent run.

```sh
npm install -g @orcanaut/cli
orcanaut login
orcanaut whoami
```

Check the organization. On Developer, push the skill, write Tasks with your own agent, validate locally, then push and verify Tasks before estimating or starting an eval. Follow the [first skill eval](https://docs.orcanaut.com/get-started/quickstart/) for commands and a preview.

For [CI](https://docs.orcanaut.com/guides/ci/), set `ORCANAUT_ORG` and store `ORCANAUT_TOKEN` as a secret. `eval --wait` exits with 0 when the eval finished, whatever its result.

| Page | What is there |
|---|---|
| [Installation](/get-started/installation/) | Install and update |
| [Sign in](/cli/sign-in/) | `login`, organizations, API tokens |
| [Command reference](/reference/cli/) | Every command with its options |
| [Examples](/cli/examples/) | Common tasks, command by command |
| [Exit codes](/reference/cli/#exit-codes) | 0 to 4, for scripts and CI |
| [Configuration](/reference/cli/#configuration) | Environment variables and files |
| [CI and GitHub Actions](/guides/ci/) | Run an eval on every pull request |

`orcanaut --help` and `orcanaut <command> --help` print the same options.

Members, API tokens, GitHub connections, billing and new projects are managed in the
[Orcanaut Cloud](/cloud/), not in the CLI.
