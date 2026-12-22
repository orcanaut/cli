# @orcanaut/cli

The command line client of [Orcanaut Cloud](https://docs.orcanaut.com): evals for coding agents on
your own repository. Push a new version of a skill, run an eval against the previous one in the
cloud and gate pull requests on the verdict. Measure before you merge.

The CLI only talks to the Orcanaut API (`api.orcanaut.com`). Evals run in Orcanaut Cloud: you need
no Docker, Python or model keys on your machine.

## Install

Node.js 22 or later:

```sh
npm install -g @orcanaut/cli
orcanaut --version
```

The command is `orcanaut`. Or without installing: `npx @orcanaut/cli <command>`.

## Sign in

```sh
orcanaut login      # GitHub device flow; the first sign-in creates your organization
orcanaut whoami
```

In CI, set `ORCANAUT_TOKEN` to an API token (`orc_…`) from your organization's settings in
Orcanaut Cloud instead.

## Push a skill

```sh
orcanaut push ./skills/db-migrations --kind skill --project shop
orcanaut skill list
```

`push` uploads the folder (with its `SKILL.md`) as a new version. It never starts an eval.

## Run an eval

```sh
orcanaut eval db-migrations --wait   # the new version against the previous one: v2 → v3
orcanaut report db-migrations
```

With `--wait` the exit code is the verdict: 0 pass, 1 fail, 2 inconclusive or paused, 3 fix
something on your side, 4 infrastructure. That makes `orcanaut eval --wait` a gate in CI. A project
without [gate rules](https://docs.orcanaut.com/concepts/gate/) has no gate: the eval prints NO GATE
with the measured result and exits 0.

## Docs

- [Quickstart](https://docs.orcanaut.com/get-started/quickstart/)
- [Installation](https://docs.orcanaut.com/get-started/installation/)
- [Command reference](https://docs.orcanaut.com/reference/cli/)
- [CI and GitHub Actions](https://docs.orcanaut.com/guides/ci/)
- [Changelog](https://docs.orcanaut.com/changelog/)

## License

[MIT](LICENSE)
