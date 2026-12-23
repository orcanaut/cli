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

Orcanaut Cloud uses a session cookie instead, set by the GitHub sign-in.

Coding agents that [read the skills in the Skill Registry](/cloud/connect-an-agent/) over MCP sign in with OAuth at their own address,
`https://api.orcanaut.com/mcp/<org>`. Their tokens do not work in this API, and the tokens above do not work there.
A few endpoints, such as the list of connected agents, take only the session of Orcanaut Cloud; the reference says so.

## Permissions of API tokens

An API token can call only endpoints that accept one of its permissions; elsewhere it gets `403`.

| Permission | Endpoints |
|---|---|
| `skills:push` | Uploading skill versions |
| `evals:start` | Starting evals |
| `evals:read` | Reading evals, their events, reports and usage |

A token scoped to a project sees only that project's evals. Administration (members, tokens,
connections, organization settings) is never open to API tokens.

## Access

You must be a member of the organization; for anyone else its addresses answer `404`, not `403`,
so the API does not reveal which organizations exist. Admin-only endpoints say so in the
reference.

## Signing in programmatically

The CLI's device flow is `POST /v1/auth/device` then `POST /v1/auth/device/token` until GitHub
confirms. For automation, prefer an API token: it does not depend on a person and can be revoked on
its own.
