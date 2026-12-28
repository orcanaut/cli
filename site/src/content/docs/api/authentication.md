---
title: Authentication
description: User tokens, API tokens and their permissions.
---

Send a token in the `Authorization` header:

```http
Authorization: Bearer orc_…
```

| Token | Starts with | Where it comes from | Acts as |
|---|---|---|---|
| **User token** | `orc_u_` | `orcanaut login` (GitHub device flow) | You, in every organization you belong to |
| **API token** | `orc_` | Orcanaut Cloud, [Settings → API tokens](/cloud/api-tokens/) | Itself: one organization, one project or all, only its permissions |

Keep browser sessions in Cloud. Never copy a session cookie into scripts. In examples, supply the indicated Bearer token securely and use URL-encoded path values.

## Permissions of API tokens

An API token can call only endpoints that accept one of its permissions; elsewhere it gets `403`.

| Permission | Endpoints |
|---|---|
| `skills:push` | Uploading versions and previews, editing rules and starting analysis |
| `evals:start` | Starting, resuming and canceling evals and Tasks, plus read access to both |
| `evals:read` | Reading evals, their events, reports, per-eval usage, Tasks and statistics |

Any of the three permissions allows basic project and skill reads. Some details, including settings, require a user token. Connected agents require the Cloud browser session.

A token scoped to a project sees only that project's evals. Administration (members, tokens,
connections, organization settings) is never open to API tokens.

## Access

You must be a member of the organization; for anyone else its addresses answer `404`, not `403`,
so the API does not reveal which organizations exist. Admin-only endpoints say so in the
reference.

## Signing in programmatically

The CLI's device flow is `POST /v2/auth/device` then `POST /v2/auth/device/token` until GitHub
confirms. For automation, prefer an API token: it does not depend on a person and can be revoked on
its own.
