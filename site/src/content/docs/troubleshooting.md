---
title: Find an error
description: Troubleshoot CLI exit codes, HTTP errors, paused evals and missing Tasks.
---

Use [API error codes](/api/errors/) and [CLI exits](/reference/cli/#exit-codes) to choose the next step. A CLI exit can represent several HTTP errors.

## Cannot sign in or find a project

For 401 or exit 3, check `orcanaut whoami` and the organization. An environment token overrides login. Never print it. For 403 check [permissions](/api/authentication/) and `plan_limit`. For 404 check membership and the exact project name. Developer starts with `default`.

## No verified Tasks

For `409 pack_unverified` or `403 plan_limit` on automatic generation, run `orcanaut tasks show --skill db-migrations`. Wait for verification or [fix and upload Tasks](/guides/write-a-pack-with-your-agent/). Inspect `details.issues` or `details.errors` on a 422.

## rule_without_source

For `422 rule_without_source`, read `details.errors`. Check every active rule against the uploaded version, including unchanged rules. Correct the exact [quote](/guides/author-a-task-pack/#the-format) or restore the source and push a new version. Keep each ID tied to one meaning.

## Budget and budget_exceeded

For `402 budget_exceeded`, check reservations and [monthly credits](/plans/#when-a-budget-runs-out). Wait for renewal or choose a budget that fits. Check the estimate again with `--dry-run`.

## Paused vs failed

For exit 2, inspect `orcanaut status db-migrations`. A paused eval can cost more to continue. A finished INCONCLUSIVE needs [evidence](/concepts/reports/). Exit 1 means FAIL. For exit 4 or HTTP 429, check the exact eval ID before retrying and respect `Retry-After`. A client timeout leaves cloud work running.

## Re-verify migration

The re-verify command was removed. Old API calls can return `410 gone`. Read historical reports as stored. After correcting Tasks, verify them and estimate a **new paid eval**. [Read the result](/concepts/reports/) under its new ID.
