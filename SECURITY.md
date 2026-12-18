# Security policy

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

Write to [info@orcanaut.com](mailto:info@orcanaut.com?subject=Security), or, if you can see this
repository on GitHub, use [Security → Report a vulnerability](https://github.com/orcanaut/cli/security/advisories/new).
Include what you found, how to reproduce it, the `orcanaut --version` and the impact you expect.

We will acknowledge the report within 5 working days, keep you updated while we work on a fix,
and credit you in the advisory unless you prefer otherwise.

## Scope

This repository is the `orcanaut` command line client (npm package `@orcanaut/cli`). Of special interest:

- the stored token (`credentials.json`) or an `ORCANAUT_TOKEN` reaching output, logs, another
  API address or a pushed skill;
- `push` or `pack push` uploading files it should leave out (`.env`, keys, ignored files);
- text from the server (skill files, diffs, reports, errors) controlling the terminal;
- `pack validate` changing your checkout (it works in a temporary git worktree).

Problems in Orcanaut Cloud itself (sandboxes, evals, the API) go to the same address; see
[Security and data](https://docs.orcanaut.com/security/).

## Supported versions

Until 1.0, only the latest release of `@orcanaut/cli` on npm gets security fixes.
