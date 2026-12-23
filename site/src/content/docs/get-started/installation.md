---
title: Installation
description: Install the Orcanaut CLI from npm, sign in, pin and update its version.
---

The CLI is the npm package [`@orcanaut/cli`](https://www.npmjs.com/package/@orcanaut/cli); the command it
installs is `orcanaut`. It needs only
Node.js 22 or later: evals run in Orcanaut Cloud, so there is no Docker, Python or model key to
install.

## Install

Install it globally:

```sh
npm install -g @orcanaut/cli
orcanaut --version
```

After a global install, run commands as `orcanaut <command>`.

Or run it without installing; `npx` downloads the package on first use:

```sh
npx @orcanaut/cli --help
npx @orcanaut/cli push ./skills/db-migrations --kind skill
```

pnpm, Yarn and Bun work too: `pnpm add -g @orcanaut/cli`, `yarn global add @orcanaut/cli`,
`bun add -g @orcanaut/cli`.

To use it in one repository only, add it as a dev dependency (`npm install -D @orcanaut/cli`) and run
`npx orcanaut …` there (npx finds the installed `orcanaut` command); everyone on the team then gets the same version.

## Sign in

```sh
orcanaut login
```

The CLI prints a one-time code; enter it at github.com/login/device. The token is stored in `~/.config/orcanaut/credentials.json`, readable only by you. More in [Sign in](/cli/sign-in/). In CI use an API token instead: see [CI and GitHub Actions](/guides/ci/).

## Versions

The CLI follows [semantic versioning](https://semver.org/). Before 1.0, a minor release (0.1 to
0.2) may change commands or output; a patch release only fixes things. Every release is listed in
the [changelog](/changelog/).

- `orcanaut --version` prints the installed version.
- `npm view @orcanaut/cli@latest version` prints the latest published one.
- Pin a version where it matters, for example in CI: `npx @orcanaut/cli@<version> eval db-migrations --wait`,
  or an exact version in your `devDependencies`.

## Updating

```sh
npm install -g @orcanaut/cli@latest
```

`npx @orcanaut/cli` uses the latest version unless you pin one. When the API needs a newer client, every
command fails with exit code 3 and says which version to install.

## Uninstall

```sh
npm uninstall -g @orcanaut/cli
rm -rf ~/.config/orcanaut    # optional: your settings and stored token
```

Run `orcanaut logout` first to revoke the stored token.
