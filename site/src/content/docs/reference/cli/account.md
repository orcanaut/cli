---
title: CLI · Sign-in and organizations
---

## Sign-in and organizations

### `orcanaut login`

Sign in with GitHub through the device flow: the CLI prints a one-time code and opens
`https://github.com/login/device`; enter the code there. The user token (`orc_u_…`) is stored in
`credentials.json` in the config folder, mode 0600. Your first sign-in creates an organization
named after your GitHub login; when no organization is chosen, `login` selects the API's default,
so you need no `org use`.

| Option | Meaning |
|---|---|
| `--no-browser` | Print the link only; do not open the browser |

### `orcanaut logout`

Revoke the token on the server and delete it locally. API tokens (`ORCANAUT_TOKEN`) are revoked in
Orcanaut Cloud.

### `orcanaut whoami`

Who is signed in, your organizations and the one in use (marked `(default)` when it is the API's
default). With an API token: that it is one and the organization from `--org` or `ORCANAUT_ORG`;
the token is checked with the API first, so a revoked or expired token exits 3.

### `orcanaut org use <org>`

Choose the organization for later commands (stored in `config.json`). `--org` and `ORCANAUT_ORG`
win over it.

### `orcanaut org list`

Your organizations with your role; `*` marks the one in use.
