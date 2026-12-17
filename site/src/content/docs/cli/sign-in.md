---
title: Sign in
description: Sign in with GitHub, choose the organization and project, or use an API token.
---

## Sign in with GitHub

```sh
orcanaut login
```

The CLI prints a one-time code and opens `https://github.com/login/device`; enter the code there
and approve. `--no-browser` only prints the link. The CLI stores its token (`orc_u_…`) in
`credentials.json` in its config folder, readable only by you.

Your first sign-in creates your organization, and `login` selects it. Check with:

```sh
orcanaut whoami
```

`orcanaut logout` revokes the token on the server and deletes it locally.

## Choose the organization

```sh
orcanaut org list            # your organizations; * marks the one in use
orcanaut org use acme        # use acme from now on
orcanaut skill list --org other-org   # one command in another organization
```

The order: `--org`, then `ORCANAUT_ORG`, then `org use`.

## Choose the project

Project commands find the project in this order: `--project`, `ORCANAUT_PROJECT`,
`orcanaut project use <name>` (stored per organization), and finally the project whose repository
is this folder's `git remote origin`.

## In CI: an API token

In CI there is nobody to enter a code. Create an [API token](/cloud/api-tokens/) in Orcanaut Cloud and
set two variables:

```sh
export ORCANAUT_TOKEN=orc_…     # wins over orcanaut login
export ORCANAUT_ORG=acme        # required with an API token
orcanaut whoami                 # checks the token with the API
```

A revoked or expired token makes every command exit 3. See [CI and GitHub Actions](/guides/ci/).
