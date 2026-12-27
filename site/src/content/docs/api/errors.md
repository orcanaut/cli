---
title: Errors
description: The error format of the Orcanaut API and every error code.
---

Every error has the same shape:

```json
{
  "error": {
    "code": "budget_exceeded",
    "message": "The eval ($20) would take acme over its monthly budget of $50 …",
    "details": { "plan": "team", "monthlyBudgetUsd": 50, "spentUsd": 41.2, "renewsOn": "2027-01-01" }
  }
}
```

`code` is stable: branch on it. `message` is an English sentence for people and may change.
`details` is there for some codes.

## Codes

| Status | Code | Means |
|---|---|---|
| 400 | `bad_request` | The request is malformed |
| 400 | `validation_failed` | A field is missing or invalid; the message names it |
| 400 | `invalid_state` | The Orcanaut Cloud sign-in link expired, was used, or was started in another browser |
| 400 | `authorization_pending` | Device sign-in: the code was not entered on GitHub yet; poll again |
| 400 | `slow_down` | Device sign-in: poll less often (`details.interval`) |
| 400 | `expired_token` | Device sign-in: the code expired or was used; start again |
| 400 | `access_denied` | Device sign-in: the user declined on GitHub |
| 401 | `unauthenticated` | No token or session, or it expired or was revoked |
| 402 | `budget_exceeded` | The eval or the task generation does not fit into what is left of the month's budget; `details` has the plan, `quotaPeriod` (`month`), the budgets, what was spent and held, and `renewsOn`. On Developer, which cannot buy extra credits, new evals and generated tasks are refused until `renewsOn` or until the organization moves to Team |
| 403 | `forbidden` | Not allowed: not an admin (a project's settings, a skill's limit looser than the project's, moving a skill that has evals), a token without the permission, or a token limited to another project |
| 403 | `free_org_limit` | This GitHub account already founded a Developer organization |
| 403 | `plan_limit` | The organization's plan does not allow this new action; `details` has `limit`, `plan`, `allowed`, `used` and `docsUrl`. See [What each plan allows](/plans/#what-each-plan-allows) |
| 403 | `plan_not_available` | Another plan was asked for (`PATCH /v1/orgs/{org}` with `plan`); paid plans are coming soon. `details` has `plan`, `requested` and `docsUrl` |
| 404 | `not_found` | It does not exist, or you are not a member of its organization |
| 409 | `conflict` | It conflicts with the current state (a name taken, the last admin) |
| 409 | `idempotency_conflict` | The `Idempotency-Key` was used with a different body |
| 409 | `github_not_connected` | The organization has no GitHub connection |
| 409 | `repo_required` | The project has no repository yet |
| 409 | `repo_unavailable` | The GitHub App cannot read the project's repository |
| 409 | `connection_lost` | The project's GitHub connection was removed |
| 409 | `kind_conflict` | The name is a skill and the upload a plugin, or the other way; `details.kind` has the stored kind. Push it under another name |
| 409 | `plugin_not_supported` | The skill is a plugin and this is not available for plugins (importing its tasks from the repo). Nothing was started or charged |
| 409 | `project_required` | A skill or plugin is always in a project: move it to another one (`PUT …/skills/{skill}/project`), it cannot be taken out |
| 409 | `pack_exists` | The skill has tasks already; regenerate to make new ones |
| 409 | `pack_in_progress` | Tasks for the skill are being made |
| 409 | `pack_paused` | Making the skill's tasks paused when the budget ran out; continue it (or the eval that makes them, `details.evalId`) instead of starting another |
| 409 | `concurrency_limit` | The organization already has its plan's evals at a time queued or running (Developer 1, Team 10); `details` has `limit` (`concurrentEvals`), `plan`, `allowed`, `active` and `docsUrl`. Wait for one to finish or cancel one. See [Evals at a time](/plans/#evals-at-a-time) |
| 409 | `eval_not_finished` | The eval has no report yet (a paused eval has one once a task has all its runs) |
| 410 | `gone` | This operation was removed. Nothing was started or charged; the message says what to use instead |
| 412 | `precondition_failed` | Someone saved the settings meanwhile (`If-Match`); read them again |
| 413 | `payload_too_large` | The skill is larger than 10 MB compressed or 50 MB unpacked |
| 422 | `pack_budget_too_small` | The budget for tasks is below the minimum ($1, or $2 for an eval that makes its tasks first); `details.minUsd` has it |
| 422 | `rule_without_source` | A rule has no verified source in this version. Check inherited rules and edits too. Copy the skill's exact words into `quote` in `pack.yaml` or restore the original passage. For a task push, `details.errors` lists the affected rules |
| 422 | `settings_invalid` | The project settings are invalid: the message names the first problem (an unknown key with the closest valid one, e.g. `tests.comand: unknown key; did you mean tests.command?`), `details.issues` lists every one (`path`, `message`, `suggestion`). See the [project settings reference](/reference/project-settings/) |
| 422 | `repo_not_in_installation` | The GitHub App is not installed on that repository |
| 422 | `kind_mismatch` | The files are the other kind than declared (`X-Kind`, `orcanaut push --kind`): a plugin manifest without `SKILL.md` declared as a skill, or a folder without a manifest declared as a plugin. The message says which kind to push |
| 422 | `hash_mismatch` | The uploaded content does not match its `X-Content-SHA256` |
| 422 | `limit_not_stricter` | An eval's `gate` asks for a limit looser than what applies, or for one that does not apply; `details` names the limit. See [One place for the limits](/concepts/gate/#one-place-for-the-limits) |
| 426 | `client_too_old` | The CLI is too old; `details` has the minimum version |
| 428 | `precondition_required` | Saving settings needs `If-Match` with the version you read |
| 429 | `rate_limited` | Too many requests; wait `Retry-After` seconds |
| 500 | `internal` | Something failed on our side; try again |
| 502 | `github_unavailable` | GitHub did not answer; try again |

## In the CLI

The CLI prints the message and exits **3** for anything you can fix (4xx), and **4** for
`rate_limited`, `internal`, `github_unavailable` and other server errors. See
[exit codes](/reference/cli/#exit-codes).

## Rate limits

Requests are limited per client address per minute: 20 for sign-in, 600 for the rest of the API.
An organization can have at most 20 evals queued. Starting or resuming an eval with `dryRun: true`
also checks this queue limit and the [plan’s concurrency limit](/plans/#evals-at-a-time).
One caller can follow at most 10 eval
streams at once. Over a limit the API answers `429 rate_limited` with `Retry-After`.
