---
title: Examples
description: Every CLI command in use, task by task.
---

These are separate recipes. [Install and sign in](/get-started/installation/) first. Examples using `shop` assume an existing project of that name. On Developer use `default`. Before running an eval, [verify Tasks](/get-started/quickstart/) and check the cost with `--dry-run`. Upload analysis and evals can spend credits.

[All commands and options](/reference/cli/) are grouped by command.

## Sign-in and organizations

Check your account before switching to an organization you belong to.

```sh
orcanaut whoami
orcanaut org list
```

## Projects

Check the connected repository and show the project's settings. An admin changes them on the web.

```sh
orcanaut project list
orcanaut project check --wait
orcanaut project settings get
```

## Skills

Check a skill before you push it. Nothing is uploaded.

```sh
orcanaut validate ./skills/db-migrations --kind skill
```

To upload to an existing project named `shop`, allow for Extract Rules, which uses credits per changed skill.

```sh
orcanaut push ./skills/db-migrations \
  --kind skill --project shop --wait
```

Compare two versions that already exist.

```sh
orcanaut skill diff db-migrations v2 v3
```

## Eval tasks

[Review the prerequisites](/guides/write-tasks-with-your-agent/#before-you-start) before adding Tasks. Pull the current files to keep existing checks.

```sh
orcanaut tasks show --skill db-migrations
orcanaut tasks pull db-migrations
```

## Evals and reports

Estimate the cost for three tasks. On Developer each runs three times per version.

```sh
orcanaut eval db-migrations --limit 3 --dry-run
```

[Start the eval](/guides/test-a-skill/) if the cost fits. To save one report, set `EVAL_ID` to the finished eval’s ID. This overwrites `report.json`.

```sh
orcanaut report --eval "${EVAL_ID:?}" \
  --json > report.json
```
