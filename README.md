# Orcanaut CLI

[![CI](https://github.com/orcanaut/cli/actions/workflows/ci.yml/badge.svg)](https://github.com/orcanaut/cli/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

**Evals for coding agents on your own repo: measure whether a change made your agent better or worse.**

`orcanaut` is the command line client for Orcanaut Cloud. You push a new version of a skill; the
cloud runs the agent with it and with the previous version on tasks from your repository in
sandboxes, checks the work with your tests, and a gate decides pass, fail or inconclusive. The CLI
runs nothing locally (no Docker, no Python, no model keys): it talks to the Orcanaut API
(`https://api.orcanaut.com`) only, and the reports are on the web at `https://cloud.orcanaut.com`.

Docs: **https://docs.orcanaut.com** · Full command reference: [docs/cli.md](docs/cli.md)

## Install

Needs Node.js >= 22. The package is not on npm yet, so build it from source:

```sh
git clone https://github.com/orcanaut/cli.git && cd cli
pnpm install && pnpm build
pnpm run link               # puts an `orcanaut` launcher in ~/.local/bin
```

Once it is published: `npm install -g orcanaut` (or `npx orcanaut <command>`).

## Quick start

```sh
# 1. Sign in with GitHub (device code). The first sign-in creates your organization and selects it.
orcanaut login
orcanaut whoami

# 2. On the web, once: install the Orcanaut GitHub App and create a project for the repository
#    (https://cloud.orcanaut.com/<org>/projects). Then, in a clone of it, run its repo check.
cd ~/src/shop
orcanaut project list
orcanaut project check --wait

# 4. Push a skill folder (SKILL.md at the top) as a new version, assigned to the project.
orcanaut push ./skills/db-migrations --project shop

# 5. Optional: make the task pack first and look at its tasks (the first eval does it otherwise).
orcanaut pack generate --skill db-migrations --wait
orcanaut pack show --skill db-migrations

# 6. Evaluate the latest version against the previous one; each task runs 3 times per version.
orcanaut eval db-migrations --wait            # exit 0 pass, 1 fail, 2 inconclusive
orcanaut eval db-migrations --limit 3 --runs 1   # a cheap trial on three tasks

# 7. Read the report; the full one is at https://cloud.orcanaut.com/<org>/evals/<eval id>.
orcanaut report db-migrations
```

Set the project's eval budget before the first eval, with
`orcanaut project settings set evalBudgetUsd 20 --project shop` or on the web
(`https://cloud.orcanaut.com/<org>/projects/<project>/settings`); without it the API refuses to
start one.

## Commands

| Area | Commands |
|---|---|
| Sign-in | `login`, `logout`, `whoami` |
| Organizations | `org use <org>`, `org list` |
| Projects | `project list`, `project use <name>`, `project check`, `project link [owner/repo]`, `project settings get [key]`, `project settings set <key> <value>`, `project settings unset <key>` |
| Skills | `push <folder>`, `skill list`, `skill assign <skill>`, `skill unassign <skill>`, `skill show <skill>`, `skill diff <skill> <vA> <vB>` |
| Task packs | `pack list`, `pack show`, `pack generate` (all with `--skill <skill>`) |
| Evals | `eval <skill>`, `status [skill]`, `report [skill] [version]` |

The CLI is for working with skills and evals. Organization administration is on the web, in the
organization's settings at `https://cloud.orcanaut.com/<org>/settings`:

| Task | Where |
|---|---|
| Members (invite, change a role, remove) | `https://cloud.orcanaut.com/<org>/settings/members` |
| API tokens (create, revoke) | `https://cloud.orcanaut.com/<org>/settings/tokens` |
| GitHub connection (the Orcanaut GitHub App) | `https://cloud.orcanaut.com/<org>/settings/connections` |
| Billing | `https://cloud.orcanaut.com/<org>/settings/billing` |
| Organization name, monthly budget, default project | `https://cloud.orcanaut.com/<org>/settings` |
| A new project (pick its repository) | `https://cloud.orcanaut.com/<org>/projects` |
| A project's settings (also `orcanaut project settings`) | `https://cloud.orcanaut.com/<org>/projects/<project>/settings` |

Every option, the exit codes and the settings are in [docs/cli.md](docs/cli.md);
`orcanaut <command> --help` prints them too. `--org <org>` and `--json` work with almost every
command.

### Exit codes

| Code | Meaning |
|---|---|
| 0 | Pass, or the command did what it was asked |
| 1 | Fail: the gate found a regression (`eval --wait`) |
| 2 | Inconclusive (`eval --wait`): not enough data to rule out a regression; the verdict word decides, whatever the project's gate policy |
| 3 | Something to fix on your side (sign-in, organization, project, skill, budget, an option, an old client) |
| 4 | Infrastructure: the API cannot be reached or failed, the eval ended in error, a timeout while waiting |

## CI

Create an API token on the web (Settings → API tokens,
`https://cloud.orcanaut.com/<org>/settings/tokens`; one project by default, with `skills:push`,
`evals:start`, `evals:read`), store it as a CI secret and run:

```yaml
jobs:
  skill-eval:
    runs-on: ubuntu-latest
    env:
      ORCANAUT_TOKEN: ${{ secrets.ORCANAUT_TOKEN }}
      ORCANAUT_ORG: acme
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npx orcanaut push ./skills/db-migrations
      - run: npx orcanaut eval db-migrations --wait
```

`eval --wait` exits 1 on a regression, so the job fails the pull request.

## Configuration

`ORCANAUT_TOKEN` (an API token for CI; wins over `orcanaut login`), `ORCANAUT_ORG`,
`ORCANAUT_PROJECT`, `ORCANAUT_API_URL` (default `https://api.orcanaut.com`) and
`ORCANAUT_CONFIG_DIR` (default `~/.config/orcanaut`). The config folder holds the chosen
organization and the sign-in token (mode 0600); nothing is written into your repository. See
[docs/cli.md](docs/cli.md#configuration).

## Repository

| Path | What |
|---|---|
| `packages/orcanaut` | The `orcanaut` command: API client, commands, tests against a fake API |
| `docs/` | CLI reference, installation and architecture |
| `site/` | The docs site (https://docs.orcanaut.com) for Orcanaut Cloud, the web app, the CLI and the API; its CLI reference is copied from `docs/cli.md` |
| `scripts/` | `pnpm run link` (a local launcher), `pnpm run docs:sync` (the site's CLI reference), the test runner |

The evaluation engine (task packs, sandboxes, scoring, the gate, the report format) runs in
Orcanaut Cloud and is not part of this repository.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). Security issues:
[SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE)
