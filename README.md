# Orcanaut CLI

[![CI](https://github.com/orcanaut/cli/actions/workflows/ci.yml/badge.svg)](https://github.com/orcanaut/cli/actions/workflows/ci.yml)

**Evals for coding agents on your own repo: measure whether a change made your agent better or worse.**

`orcanaut` is the command line client for Orcanaut Cloud: push a new version of a skill, run an
eval against the previous one and gate pull requests on the verdict. Evals run in Orcanaut Cloud;
the CLI only talks to the Orcanaut API.

```sh
npm install -g @orcanaut/cli    # then: orcanaut <command>
npx @orcanaut/cli <command>     # or one-off, without installing
orcanaut login
```

## Documentation

All user documentation is at **https://docs.orcanaut.com**:

- [Quickstart](https://docs.orcanaut.com/get-started/quickstart/)
- [Installation](https://docs.orcanaut.com/get-started/installation/)
- [CLI reference](https://docs.orcanaut.com/reference/cli/): every command, option, exit code and setting
- [CI and GitHub Actions](https://docs.orcanaut.com/guides/ci/)
- [Changelog](https://docs.orcanaut.com/changelog/)
- [Plans and limits](https://docs.orcanaut.com/plans/)

## This repository

| Path | What |
|---|---|
| `packages/orcanaut` | The `@orcanaut/cli` npm package (command `orcanaut`): API client, commands, tests against a fake API, the npm README |
| `site/` | The docs site (docs.orcanaut.com), the only place for user docs |
| `docs/` | Developer docs: [architecture](docs/architecture.md) |
| `scripts/` | `pnpm run link` (a local launcher), the test runner, the tarball check |
| `.changeset/` | Changes not released yet; they become the changelog of the next release |

Build and test: `pnpm install && pnpm build && pnpm test`. See [CONTRIBUTING.md](CONTRIBUTING.md)
(including how releases work) and [AGENTS.md](AGENTS.md); security issues: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
