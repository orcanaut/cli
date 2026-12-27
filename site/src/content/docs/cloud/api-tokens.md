---
title: API tokens
description: Tokens for CI and scripts, with a scope and permissions. Cloud only.
---

API tokens let CI and scripts use Orcanaut without a person signing in. **Organization settings → API tokens**
lists them with their label, scope, permissions, who created them, when, and their last use.

Every [plan](/plans/) has API tokens, Developer too, with no limit on how many. What a token starts
counts toward the organization's credits and limits, such as evals at a time.

## Create a token (admins)

1. **Create a token**.
2. Give it a **Label**, a **Scope** (one project, which is the default project at first, or the whole
   organization) and its **Permissions**:

   | Permission | Allows |
   |---|---|
   | `skills:push` | Upload versions and previews, edit rules and start analysis |
   | `evals:start` | Start and read evals and Tasks |
   | `evals:read` | Read evals, Tasks, statistics and reports |

3. Copy the token (`orc_…`). **It is shown once.** Store it as a secret in your CI.

**Revoke** stops a token at once. Members see the list but cannot create or revoke tokens.

Use the token as `ORCANAUT_TOKEN` together with `ORCANAUT_ORG`; see
[CI and GitHub Actions](/guides/ci/), or send it as `Authorization: Bearer orc_…` to the
[API](/api/authentication/).
