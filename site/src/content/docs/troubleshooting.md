---
title: Troubleshooting
description: Troubleshoot CLI exit codes, HTTP errors, paused evals and missing Tasks.
---

Use [API error codes](/api/errors/) and [CLI exits](/reference/cli/#exit-codes) to choose the next step. A CLI exit can represent several HTTP errors.

## Cannot sign in or find a project

For 401 or exit 3, check `orcanaut whoami` and the organization. An environment token overrides login. Never print it. For 403 check [permissions](/api/authentication/) and `plan_limit`. For 404 check membership and the exact project name. Developer starts with `default`.

## No verified Tasks

For `409 tasks_required`, [write and push tasks](/guides/write-tasks-with-your-agent/) first. For `409 tasks_unverified`, run `orcanaut tasks show --skill db-migrations`. Wait for verification or [fix and upload Tasks](/guides/write-tasks-with-your-agent/). Inspect `details.issues` or `details.errors` on a 422.

## Existing task folders

The root manifest must be `tasks.yaml`. Keep one `task.yaml` per task. Upgrade the CLI before pulling or uploading.

Back up local work first. If your manifest has another name, rename it yourself. If both files exist, reconcile them before continuing. To compare safely, pull into a separate empty folder with `--out`.

## rules_mismatch and rules_missing

- `422 rules_mismatch`: `tasks.yaml` names a rule the version does not have, or with other words. Copy the id and text from the list that push prints, or leave `rules` out.
- `409 rules_missing`: the version has no rules, and the message says why. Usually: start **Extract Rules** on its page, then push the tasks again.

## Budget and budget_exceeded

For `402 budget_exceeded`, check reservations and [monthly credits](/plans/#when-a-budget-runs-out). Wait for renewal or choose a budget that fits. Check the estimate again with `--dry-run`.

## Paused vs failed

Exit 1 means that a check of your skill or tasks failed. For exit 4, inspect `orcanaut status db-migrations`: the eval could not measure or did not finish. A paused eval can cost more to continue. For exit 4 or HTTP 429, check the exact eval ID before retrying and respect `Retry-After`. A client timeout leaves cloud work running.

## Re-verify migration

The re-verify command was removed. Old API calls can return `410 gone`. Read historical reports as stored. After correcting Tasks, verify them and estimate a **new paid eval**. [Read the result](/concepts/reports/) under its new ID.

## Missing evidence

Check the path and line selector against the changed lines. If an older set uses scripts, preserve it and create a new set using [rule checks](/guides/task-format/#rule-checks).
