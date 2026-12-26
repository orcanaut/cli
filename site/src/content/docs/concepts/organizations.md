---
title: Organizations
description: Your team's space in Orcanaut Cloud, created at your first sign-in.
---

An organization holds your projects, skills, evals and members, the GitHub connection, the API
tokens and the plan with its monthly budget. Everything you do in Orcanaut happens inside one.

## Your first organization

You sign in with GitHub; there are no passwords. At your **first sign-in** Orcanaut creates an
organization named after your GitHub login (lowercase; `-2` is added when the name is taken), makes
you its admin and opens it. It starts with one empty project, `default`.

If an admin added your GitHub login to their organization before you signed in for the first
time, you join that organization instead and no organization of your own is created.

## Name and address

The organization's name is part of every address: `cloud.orcanaut.com/<org>/…`, and the CLI uses
it with `--org` or `ORCANAUT_ORG`. An admin can rename it in **Organization settings → General**; the old name
keeps working and no one else can take it.

## Roles

| Role | Can |
|---|---|
| **Admin** | Everything: members, API tokens, GitHub connections, the monthly budget, organization settings, projects and their settings |
| **Member** | Work with skills, eval tasks and evals, and set a skill's eval budget, stricter limits and required rules; see projects, members, tokens and billing without changing them |

An organization always keeps at least one admin who has signed in. See [Members](/cloud/members/).

## More organizations

Create another one from the organization switcher in Orcanaut Cloud's menu (**New organization…**).
Each organization has its own plan and budget; a GitHub account can found one organization on the
Developer plan. See [Plans and limits](/plans/).

In the CLI, `orcanaut org list` shows your organizations and `orcanaut org use <org>` picks the one
later commands use.
