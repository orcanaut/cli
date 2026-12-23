---
title: Examples
description: Every CLI command in use, task by task.
---

Every option is in the [command reference](/reference/cli/). All commands accept `--org <org>`;
most accept `--json` for scripts.

## Sign-in and organizations

```sh
orcanaut login                    # GitHub device flow; selects your organization
orcanaut login --no-browser       # print the link instead of opening it
orcanaut whoami                   # who you are and the organization in use
orcanaut org list                 # your organizations and roles
orcanaut org use acme             # use acme for later commands
orcanaut logout                   # revoke and delete the stored token
```

## Projects

```sh
orcanaut project list                          # projects, repositories, latest checks
orcanaut project use shop                      # use shop for later project commands
orcanaut project check --wait                  # check this folder's project; exit 3 if something is missing
orcanaut project link acme/shop --project default   # link the default project to a repository
orcanaut project settings get                  # every setting as key = value
orcanaut project settings get packs.target     # one value
orcanaut project settings set evalBudget 5  # the eval budget, in USD
orcanaut project settings set tests.command "npx vitest run"
orcanaut project settings set packs.calibration '{"runs":3,"max":70}'
orcanaut project settings unset packs.target   # back to the default
```

## Skills

```sh
orcanaut push ./skills/db-migrations --kind skill    # new version (or "unchanged")
orcanaut push ./skills/db-migrations --kind skill --project shop  # and assign it to shop
orcanaut skill list --project shop                   # skills of one project
orcanaut skill assign db-migrations --project shop   # move it to shop
orcanaut skill unassign db-migrations                # runs on the default project
orcanaut skill show db-migrations                    # SKILL.md of the latest version
orcanaut skill show db-migrations --version v2 --files
orcanaut skill show db-migrations --file scripts/check.sh
orcanaut skill diff db-migrations v2 v3              # unified diff of every changed file
```

## Task packs

```sh
orcanaut pack instructions db-migrations --kind skill        # what your own agent follows to write tasks, no credits
orcanaut pack push .orcanaut/packs/skill/db-migrations       # send them; new evals use them once verified
orcanaut pack pull db-migrations                             # the current pack into your checkout, to add tasks
orcanaut pack generate --skill db-migrations --wait          # let Orcanaut write them (Team and Enterprise)
orcanaut pack show --skill db-migrations                     # its tasks and solve rates
orcanaut pack list --skill db-migrations                     # every pack, the current one marked
orcanaut pack generate --skill db-migrations --regenerate    # a new pack; the old one stays until it is ready
```

## Evals and reports

```sh
orcanaut eval db-migrations --dry-run              # estimate only
orcanaut eval db-migrations --wait                 # latest vs previous; exit code = verdict
orcanaut eval db-migrations --version v3 --against v1 --wait
orcanaut eval db-migrations --against none --wait  # against no skill at all
orcanaut eval db-migrations --runs 5 --wait        # more runs per task, narrower intervals from 10 tasks on (Team and Enterprise)
orcanaut eval db-migrations --limit 3 --wait       # a cheap trial of the setup
orcanaut status                                    # running and recent evals
orcanaut status --eval <id>                        # one eval with its phases
orcanaut report db-migrations                      # the latest finished eval
orcanaut report --eval <id> --json > report.json   # the whole report
```
