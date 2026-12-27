---
title: API overview
description: The Orcanaut API at api.orcanaut.com, used by Orcanaut Cloud, the CLI and your own tools.
---

Everything Orcanaut Cloud and the CLI do goes through the Orcanaut API, and you can call it too: to
start evals from your own tooling, export reports or build dashboards.

- **Base URL**: `https://api.orcanaut.com/v1`; every path starts with the API version `/v1`
  (see [Versions](#versions)).
- **Format**: JSON, except skill tarballs (`application/gzip`) and live progress
  (`text/event-stream`, server-sent events).
- **Addresses**: organizations, projects and skills by name
  (`/v1/orgs/acme/projects/shop`); evals, packs (sets of eval tasks), checks and tokens by id.
- **Lists**: cursor pagination with `?cursor=&limit=`, answers `{ "items": [...], "nextCursor": "…" }`. Use an integer for `limit` to avoid `400 validation_failed`.
- **Project updates**: sending `{}` to `PATCH /v1/orgs/{org}/projects/{project}` returns the project unchanged. To clear its budget, send `{"evalBudget": null}`.
- **Idempotency**: use a fresh `Idempotency-Key` for each logical request when you upload a version or start an eval; a retry with
  the same key and body returns the first answer for 24 hours. An eval keeps that protection
  longer while it is queued, building, running or paused.
- **Client header**: the CLI sends `Orcanaut-Client: cli/<version>` and
  `User-Agent: orcanaut-cli/<version>`.

Start with a read-only request. Set `ORCANAUT_ORG` to your organization and supply `ORCANAUT_TOKEN` securely with `evals:read`. [Estimate an eval](/api/reference/operations/orgsorgskillsskillevals/post/) only after verifying Tasks.

```sh
base=https://api.orcanaut.com/v1
curl -fsS -X GET "$base/orgs/${ORCANAUT_ORG:?}/evals?limit=5" \
  -H "Authorization: Bearer ${ORCANAUT_TOKEN:?}"
```

## Reading results

The [Rules score](/concepts/reports/#the-rules-score) includes coverage when measured over all rules. Keeping 90% of checks with 10 of 12 rules tested gives 75%, versus 90% with 10 of 10. The gate also considers uncertainty. Older `rulesFollowed` limits use percentage points for tested rules only.

`LastResult`, `LatestEval` and `ValidationSummary` can include `rulesFollowed`, how well the agent kept the
measured rules. Its scores are shares from 0 to 1: a change of 0.05 means five
percentage points. Treat missing or null values as unavailable.

## Versions

The API is versioned in the path; the current version is **v1** (`https://api.orcanaut.com/v1/…`).
The CLI and the API are released separately, so the version is what keeps your tools and older CLIs
working when the API changes.

- **Within v1** the API only grows: new endpoints, new optional fields, new values in lists of
  states or codes. Write clients that ignore fields they do not know.
- **A breaking change** (a field removed or renamed, a different meaning, a required parameter)
  comes as **v2** under `/v2`, next to `/v1`. v1 keeps answering; before it is retired it is
  announced here and its answers carry a `Deprecation` header (and `Sunset` with the date).
- **Paths without a version** (`https://api.orcanaut.com/orgs`) are not part of the API and answer
  `404`. Only the liveness check `/health` is outside `/v1`.
- **Old CLIs**: when a CLI is too old for the API, every call answers `426 client_too_old` with the
  minimum version in `details`, and the CLI tells you to update it
  (`npm install -g @orcanaut/cli@latest`).

| Page | What is there |
|---|---|
| [Authentication](/api/authentication/) | User tokens, API tokens, permissions |
| [Errors](/api/errors/) | The error format and every error code |
| [API reference](/api/reference/) | Every endpoint with parameters, bodies and answers |

The reference is generated from the API's OpenAPI document; download it as
[orcanaut-api.yaml](/openapi/orcanaut-api.yaml).
