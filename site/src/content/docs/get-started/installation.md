---
title: Installation
description: Install the Orcanaut CLI and sign in.
---

The CLI needs only Node.js 22 or later. Evals run in Orcanaut Cloud, so there is nothing else to install.

## From source

The package is not on npm yet:

```sh
git clone https://github.com/orcanaut/cli.git && cd cli
pnpm install && pnpm build
pnpm run link               # an `orcanaut` launcher in ~/.local/bin
```

Once it is published: `npm install -g orcanaut`, or `npx orcanaut <command>`.

## Sign in

```sh
orcanaut login
```

The CLI prints a one-time code; enter it at github.com/login/device. The token is stored in `~/.config/orcanaut/credentials.json`, readable only by you. More in [Sign in](/cli/sign-in/). In CI use an API token instead: see [CI and GitHub Actions](/guides/ci/).

## Updating

When the API needs a newer client, every command says which version to install. Update with `npm install -g orcanaut@latest`, or pull and rebuild from source.
