---
title: API overview
description: The Orcanaut API at api.orcanaut.com, used by Orcanaut Cloud, the CLI and your own tools.
---

Everything Orcanaut Cloud and the CLI do goes through the Orcanaut API, and you can call it too: to
start evals from your own tooling, export reports or build dashboards.

- **Base URL**: `https://api.orcanaut.com/v2`; every path starts with the API version `/v2`
  (see [Versions](#versions)).
- **Format**: JSON, except skill tarballs (`application/gzip`) and live progress
  (`text/event-stream`, server-sent events).
- **Addresses**: organizations, projects and skills by name
  (`/v2/orgs/acme/projects/shop`); evals, generation runs, checks and tokens by id.
- **Lists**: cursor pagination with `?cursor=&limit=`, answers `{ "items": [...], "nextCursor": "…" }`. Use an integer for `limit` to avoid `400 validation_failed`.
- **Project updates**: sending `{}` to `PATCH /v2/orgs/{org}/projects/{project}` returns the project unchanged. To clear its budget, send `{"evalBudget": null}`.
- **Idempotency**: use a fresh `Idempotency-Key` for each logical request when you upload a version or start an eval; a retry with
  the same key and body returns the first answer for 24 hours. An eval keeps that protection
  longer while it is queued, building, running or paused.
- **Client header**: the CLI sends `Orcanaut-Client: cli/<version>` and
  `User-Agent: orcanaut-cli/<version>`.

Start with a read-only request. Set `ORCANAUT_ORG` to your organization and supply `ORCANAUT_TOKEN` securely with `evals:read`. [Estimate an eval](/api/reference/operations/orgsorgskillsskillevals/post/) only after verifying Tasks.

```sh
base=https://api.orcanaut.com/v2
curl -fsS -X GET "$base/orgs/${ORCANAUT_ORG:?}/evals?limit=5" \
  -H "Authorization: Bearer ${ORCANAUT_TOKEN:?}"
```

## Reading results

The [Rules score](/concepts/reports/#the-rules-score) of a version counts every rule tested in it, each the same. `result` of an eval has the score, its change in points (the new version minus the previous one), the average of the new and changed rules (`newAndChanged`), whether the change is proven, and the marks of the limits.

`LastResult`, `LatestEval` and `ValidationSummary` can include `rulesFollowed`, how well the agent kept the
measured rules. Its scores are shares from 0 to 1: a change of 0.05 means five
percentage points. Treat missing or null values as unavailable.

## Versions

Use **v2** for new clients. To continue or cancel a generation run, pass its `id` as `taskSetId` in the path. Pass a task’s `id` as `taskId`: `taskSetId` is then the `id` of `current` in the answer with the skill’s tasks.
Use the same API version for a complete workflow. Existing v1 clients can still access their data.

Ignore unfamiliar optional fields. If the API returns `426 client_too_old`, check `details.minimum` and update with `npm install -g @orcanaut/cli@latest`.

| Page | What is there |
|---|---|
| [Authentication](/api/authentication/) | User tokens, API tokens, permissions |
| [Errors](/api/errors/) | The error format and common error codes |
| [API reference](/api/reference/) | Every endpoint with parameters, bodies and answers |

The reference is generated from the API's OpenAPI document; download it as
[orcanaut-api.yaml](/openapi/orcanaut-api.yaml).
