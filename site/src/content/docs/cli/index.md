---
title: CLI overview
description: What the Orcanaut CLI does, how to install it and where everything is documented.
---

The Orcanaut CLI (`orcanaut`) is the command line client of Orcanaut Cloud: push skills, run
evals, follow them and read reports, from a terminal or in CI. Evals run in Orcanaut Cloud, so it
needs no Docker, no Python and no model keys, only Node.js 22 or later. The one command that runs your project's
code on your machine is `orcanaut tasks validate`, which runs the tests of eval tasks you wrote. The [npm package `@orcanaut/cli`](https://www.npmjs.com/package/@orcanaut/cli) is MIT licensed.

Use Node.js 22+ and [connect a trusted repository](https://docs.orcanaut.com/get-started/quickstart/) to the **default** project as an admin.
Start from the pushed default branch with tests, a tracked root `AGENTS.md` or `CLAUDE.md` and `skills/db-migrations/SKILL.md`.
Cloud looks for one supported test runner. For local `tasks instructions` and `tasks validate`, pass `--test-command` if the project has no saved command.

```sh
npm install -g @orcanaut/cli
orcanaut login
orcanaut whoami
```

Check the organization. On Developer, push the skill, write Tasks with your own agent, validate locally, then push and verify Tasks before estimating or starting an eval. Follow the [first skill eval](https://docs.orcanaut.com/get-started/quickstart/) for commands and a preview.

For [CI](https://docs.orcanaut.com/guides/ci/), set `ORCANAUT_ORG` and store `ORCANAUT_TOKEN` as a secret. Exit 0 includes NO GATE. Require a completed PASS to approve a change.

| Page | What is there |
|---|---|
| [Installation](/get-started/installation/) | Install and update |
| [Sign in](/cli/sign-in/) | `login`, organizations, API tokens |
| [Command reference](/reference/cli/) | Every command with its options |
| [Examples](/cli/examples/) | Common tasks, command by command |
| [Exit codes](/reference/cli/#exit-codes) | 0 to 4, for scripts and CI |
| [Configuration](/reference/cli/#configuration) | Environment variables and files |
| [CI and GitHub Actions](/guides/ci/) | Gate pull requests |

`orcanaut --help` and `orcanaut <command> --help` print the same options.

Members, API tokens, GitHub connections, billing and new projects are managed in the
[Orcanaut Cloud](/cloud/), not in the CLI.
