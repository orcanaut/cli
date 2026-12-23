---
title: Security and data
description: What Orcanaut reads, what the sandboxes can reach, and what push uploads.
---

## Your repositories

Orcanaut reads repositories through the Orcanaut GitHub App, with **read-only** access to contents
and metadata of the repositories you choose when you install it. It never writes to them. You can
change or remove that access on GitHub at any time. See [Connections](/cloud/connections/).

## Signing in

Sign-in is only through GitHub. Orcanaut never sees your GitHub password; the CLI never sees a
GitHub token, only its own Orcanaut token. API tokens are shown once, can be limited to one project
and to the permissions they need, and can be revoked at once. See [API tokens](/cloud/api-tokens/).

## The sandboxes

Every run of the agent happens in its own isolated sandbox with a copy of the repository at the
pinned commit. Nothing runs on your machines.

| While | The sandbox can reach |
|---|---|
| **The agent works** | Orcanaut's LLM proxy (the agent's only way to a model) and the npm and PyPI registries. A project can allow a few more public package registries with `sandbox.agentHosts` (for example `proxy.golang.org`, `crates.io`, `rubygems.org`, `repo1.maven.org`, `api.nuget.org`) |
| **The hidden tests run** | Nothing: **no network** |

The agent cannot use model-side tools that reach the internet (web search, web fetch, remote code
execution or MCP servers). Each eval has its own model key with its eval budget as the limit; it is
revoked when the eval ends or is canceled.

The hidden tests are never shown to the agent. Members of your organization can read them on the
task's page.

## What push uploads

`orcanaut push <folder> --kind skill` uploads the skill folder (or `--kind plugin`, the plugin folder), and only that. Before uploading, it leaves out
what does not belong in a skill and lists what it left out:

| Left out | Patterns |
|---|---|
| Version control | `.git/`, `.hg/`, `.svn/` |
| Dependencies | `node_modules/`, `.venv/`, `venv/`, `__pycache__/` |
| OS files | `.DS_Store`, `Thumbs.db`, `desktop.ini` |
| Secrets | `.env`, `.env.*` (except `.env.example`, `.env.sample`, `.env.template`), `.npmrc`, `.pypirc`, `.netrc`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519` |
| Your rules | Everything the folder's `.gitignore` files (at any level) leave out |
| Your rules for Orcanaut | Everything an `.orcanautignore` at the top of the folder leaves out |

`.orcanautignore` uses the gitignore syntax; a later rule wins, and `!pattern` brings a file back:

```gitignore title=".orcanautignore"
fixtures/large/
*.log
!keep.log
```

The names of what was left out go to Orcanaut with the upload (at most 50, never the content), because nobody can check
a file that was not uploaded.

`SKILL.md` at the top is always uploaded. Symbolic links and special files are refused. A version
is at most 10 MB compressed and 50 MB unpacked.

Orcanaut looks for likely secrets in the uploaded files: private keys, and keys of AWS, GitHub, GitLab, Anthropic,
OpenAI, Google, Stripe, Slack, npm and Orcanaut in their known formats. Push warns with the file and line, never the
value, and such a version cannot be offered. Passwords and other formats are not found.

## The security check

Every eval looks at the files of the new version and of the previous one with fixed rules, and at the commands the
agent ran. The check never runs, imports or downloads anything from the skill, and no model reads it for the check. The
eval's page shows the result above everything else, with the file and the line of each finding.

| Level | Meaning | Examples |
|---|---|---|
| **Serious** | Code or an order that a good skill has no reason for | Code that decodes text and runs it; a `SKILL.md` header that orders a command at once; a mark of a published attack |
| **Warning** | Good skills do it too, but a person should look | A script that is downloaded and run; a program that cannot be read as text; a path where credentials are kept |
| **Note** | For information | An outside address in code |

A new serious finding fails the [gate](/concepts/gate/#a-new-serious-security-finding) of a project that has one. The
check does not say whether a version is better or worse.

What it does not do:

- **A version with no eval is not checked.** There is no check at push and none when a version is offered.
- It does not record what a script does when it runs: the processes it starts, the addresses it tries and the files it
  writes. The eval's page lists these as not recorded.
- It cannot see what `push` left out, such as `node_modules/`. The page lists those names.
- Finding nothing is not proof that a skill is harmless. Read a skill you did not write before you use it.

## Your data in Orcanaut

Skill versions, task packs, eval results and reports are stored in Orcanaut Cloud for your
organization and visible only to its members (and to API tokens with access). How long eval and
report history is kept depends on the [plan](/plans/).

Report a security problem to [info@orcanaut.com](mailto:info@orcanaut.com?subject=Security).
