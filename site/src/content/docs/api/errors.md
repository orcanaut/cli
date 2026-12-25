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
| 402 | `budget_required` | The project has no eval budget; see [Plans and limits](/plans/#when-a-budget-runs-out) |
| 402 | `budget_exceeded` | The eval or pack does not fit into what is left of the month's budget; `details` has the plan, `quotaPeriod` (`month`), the budgets, what was spent and held, and `renewsOn`. On Developer, which cannot buy extra credits, new evals and packs are refused until `renewsOn` or until the organization moves to Team |
| 403 | `forbidden` | Not allowed: not an admin, a token without the permission, or a token limited to another project |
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
| 409 | `plugin_not_supported` | The skill is a plugin and this is not available for plugins (importing its pack from the repo, publishing to the Skill Registry). Nothing was started or charged |
| 409 | `registry_full` | The Skill Registry has as many skills as agents can list |
| 409 | `no_version` | The skill to publish has no version yet |
| 409 | `skill_not_assigned` | The skill has no project and there is no default project |
| 409 | `pack_exists` | The skill has a pack already; regenerate to make a new one |
| 409 | `pack_in_progress` | A pack for the skill is being made |
| 409 | `pack_paused` | A pack of the skill paused when its budget ran out; continue it (or the eval that makes it, `details.evalId`) instead of starting another |
| 409 | `concurrency_limit` | The organization already has its plan's evals at a time queued or running (Developer 1, Team 10); `details` has `limit` (`concurrentEvals`), `plan`, `allowed`, `active` and `docsUrl`. Wait for one to finish or cancel one. See [Evals at a time](/plans/#evals-at-a-time) |
| 409 | `eval_not_finished` | The eval has no report yet (a paused eval has one once a task has all its runs) |
| 412 | `precondition_failed` | Someone saved the settings meanwhile (`If-Match`); read them again |
| 413 | `payload_too_large` | The skill is larger than 10 MB compressed or 50 MB unpacked |
| 422 | `pack_budget_too_small` | The pack's budget is below the minimum ($1, or $2 for an eval that makes the pack); `details.minUsd` has it |
| 422 | `settings_invalid` | The project settings are invalid: the message names the first problem (an unknown key with the closest valid one, e.g. `tests.comand: unknown key; did you mean tests.command?`), `details.issues` lists every one (`path`, `message`, `suggestion`). See the [project settings reference](/reference/project-settings/) |
| 422 | `repo_not_in_installation` | The GitHub App is not installed on that repository |
| 422 | `kind_mismatch` | The files are the other kind than declared (`X-Kind`, `orcanaut push --kind`): a plugin manifest without `SKILL.md` declared as a skill, or a folder without a manifest declared as a plugin. The message says which kind to push |
| 422 | `secrets_found` | The skill to publish to the Skill Registry, or the pushed version of a published one, likely holds a secret; `details.secrets` has the file, line and kind, never the value |
| 422 | `mcp_unsupported` | Agents could not get the skill to publish, or the pushed version of a published one; `details.problems` says why. See [Connect an agent](/cloud/connect-an-agent/#what-differs-from-an-eval) |
| 422 | `hash_mismatch` | The uploaded content does not match its `X-Content-SHA256` |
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
