---
title: API overview
description: The Orcanaut API at api.orcanaut.com, used by Orcanaut Cloud, the CLI and your own tools.
---

Everything Orcanaut Cloud and the CLI do goes through the Orcanaut API, and you can call it too: to
start evals from your own tooling, export reports or build dashboards.

- **Base URL**: `https://api.orcanaut.com`, every path starts with `/v1`.
- **Format**: JSON, except skill tarballs (`application/gzip`) and live progress
  (`text/event-stream`, server-sent events).
- **Addresses**: organizations, projects and skills by name
  (`/v1/orgs/acme/projects/shop`); evals, packs, checks and tokens by id.
- **Lists**: cursor pagination with `?cursor=&limit=`, answers `{ "items": [...], "nextCursor": "…" }`.
- **Idempotency**: send `Idempotency-Key` when you upload a version or start an eval; a retry with
  the same key and body returns the first answer for 24 hours.
- **Client header**: the CLI sends `Orcanaut-Client: cli/<version>`.

```sh
curl -s https://api.orcanaut.com/v1/orgs/acme/evals?limit=5 \
  -H "Authorization: Bearer $ORCANAUT_TOKEN"
```

| Page | What is there |
|---|---|
| [Authentication](/api/authentication/) | User tokens, API tokens, permissions |
| [Errors](/api/errors/) | The error format and every error code |
| [API reference](/api/reference/) | Every endpoint with parameters, bodies and answers |

The reference is generated from the API's OpenAPI document; download it as
[orcanaut-api.yaml](/openapi/orcanaut-api.yaml).
