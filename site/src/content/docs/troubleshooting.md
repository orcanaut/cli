---
title: Find an error or fix a test command
description: Troubleshoot CLI exit codes, HTTP errors, paused evals and missing Tasks.
---

Use [API error codes](/api/errors/) and [CLI exits](/reference/cli/#exit-codes) to choose the next step. A CLI exit can represent several HTTP errors.

## Cannot sign in or find a project

For 401 or exit 3, check `orcanaut whoami` and the organization. An environment token overrides login. Never print it. For 403 check [permissions](/api/authentication/) and `plan_limit`. For 404 check membership and the exact project name. Developer starts with `default`.

## No verified Tasks

For `409 tasks_unverified` or `403 plan_limit` on automatic generation, run `orcanaut tasks show --skill db-migrations`. Wait for verification or [fix and upload Tasks](/guides/write-tasks-with-your-agent/). Inspect `details.issues` or `details.errors` on a 422.

## Existing task folders

Older folders still validate and upload. Before editing, move the folder to `.orcanaut/tasks/<kind>/<name>` and rename its root manifest to `tasks.yaml`. Keep the individual `task.yaml` files.

If two root manifests exist, back up both and reconcile them first. Keep only one root manifest. To compare with Cloud safely, pull into a separate empty folder with `--out`.

## rule_without_source

For `422 rule_without_source`, read `details.errors`. Check every active rule against the uploaded version, including unchanged rules. Correct the exact [quote](/guides/task-format/#the-format) or restore the source and push a new version. Keep each ID tied to one meaning.

## Budget and budget_exceeded

For `402 budget_exceeded`, check reservations and [monthly credits](/plans/#when-a-budget-runs-out). Wait for renewal or choose a budget that fits. Check the estimate again with `--dry-run`.

## Paused vs failed

For exit 2, inspect `orcanaut status db-migrations`. A paused eval can cost more to continue. A finished INCONCLUSIVE needs [evidence](/concepts/reports/). Exit 1 means FAIL. For exit 4 or HTTP 429, check the exact eval ID before retrying and respect `Retry-After`. A client timeout leaves cloud work running.

## Re-verify migration

The re-verify command was removed. Old API calls can return `410 gone`. Read historical reports as stored. After correcting Tasks, verify them and estimate a **new paid eval**. [Read the result](/concepts/reports/) under its new ID.

## Test commands and reports

### Missing test command

Cloud detection does not save `tests.command`. Pass the same
`--test-command` to `tasks instructions` and `tasks validate`, for example `--test-command "npx vitest run"`.
If you need dependencies, also pass `--install-command` to both (for example `--install-command "npm ci"` with a package lock).
Review these commands before running them locally. To check only the format offline, use `tasks validate` with `--no-run --no-rules-check`.

### Cloud finds no runner or more than one

Check the pushed commit. Cloud looks at root files for Vitest or a direct
`node --test` script in package.json, pytest configuration or dependencies, or a single .NET solution or project.
If detection cannot pick one, or you need a custom install, ask an admin to open the project gear → **All settings as JSON** →
**Settings (JSON)**. Merge `tests.command` and, if needed, `tests.install` into the existing [settings](/reference/project-settings/).
Choose **Save**. A local flag does not configure Cloud.

### No test report

Rule checks need individual results to measure adherence to rules. They do not establish whether the task was solved.
Run `node --test`, `npx vitest run`, `pytest` or `dotnet test` directly so Orcanaut can add the reporter.
For wrappers such as `npm test`, write JUnit to `/logs/verifier/junit.xml` or TRX to `/logs/verifier/*.trx`.
See [report options for .NET](/guides/task-format/). Under **Repository**, **Check again** checks access,
settings and any saved command for report support. Run local validation again to check actual results before uploading.
