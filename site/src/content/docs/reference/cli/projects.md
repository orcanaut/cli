---
title: CLI · Projects
---

## Projects

A project is one test repository with its settings (eval budget, thresholds of the gate, the
agent). Every organization starts with a project `default` without a repository. Projects are
created in Orcanaut Cloud, where you pick the repository the Orcanaut GitHub App can see
(`https://cloud.orcanaut.com/<org>/projects`); the CLI lists them, runs their repo check and links
an existing project to a repository.

### `orcanaut project list`

Projects with their repository, repository status, latest check and eval budget. The default
project is marked; a project without a repository shows `-`.

### `orcanaut project check`

Run the repo check again: it checks that the GitHub App can read the repository's default branch,
and validates settings. Exit 3 reports missing settings. Exit 4 indicates the check could not run.

| Option | Meaning |
|---|---|
| `--project <name>` | The project (default: `ORCANAUT_PROJECT`, else `project use`, else the project of this folder's `git remote origin`) |
| `--wait` | Wait for the result and print it; without it the check's result is in `project list` and in the project's settings |
| `--timeout <minutes>` | How long `--wait` waits (default 15) |

### `orcanaut project link [owner/repo]`

Link an existing project to a repository (the default project starts without one) or point it at
another; its eval history stays and a new repo check is queued. The repository is this folder's
`git remote origin` on GitHub unless named. The Orcanaut GitHub App must see it: install the app in
Orcanaut Cloud (`https://cloud.orcanaut.com/<org>/settings/connections`).

| Option | Meaning |
|---|---|
| `--project <name>` | The project (required, or `ORCANAUT_PROJECT` or `project use`) |

### `orcanaut project use <name>`

Choose the project for later project commands in the organization in use (stored per organization
in `config.json`), like `org use` for the organization. `--project` and `ORCANAUT_PROJECT` win over
it; without any of them, project commands use the project of this folder's `git remote origin`.

### `orcanaut project settings get [key]`

Show the project's settings: its eval budget (`evalBudget`) and every key of its settings document as
a dotted key with its value, numbers with their unit from the schema (`4 GB`, `20%`, `5 points`), with the settings version and the page to change them on stderr. With a
key, only that value (text as is, anything else as JSON); exit 3 when it is not set. The keys are in the [project settings reference](/reference/project-settings/).

The CLI only shows the settings. An admin changes them [on the web](/cloud/projects/#a-projects-settings).

| Option | Meaning |
|---|---|
| `--project <name>` | The project (default: as for `project check`) |
