# Orcanaut CLI

[![CI](https://github.com/orcanaut/cli/actions/workflows/ci.yml/badge.svg)](https://github.com/orcanaut/cli/actions/workflows/ci.yml)

**Evals for coding agents on your own repo: measure whether a change made your agent better or worse.**

`orcanaut` is the command line client for Orcanaut Cloud: push a new version of a skill, run an
eval against the previous one and gate pull requests on the verdict. Evals run in Orcanaut Cloud;
the CLI only talks to the Orcanaut API.

## Documentation

All user documentation is at **https://docs.orcanaut.com**:

- [Quickstart](https://docs.orcanaut.com/get-started/quickstart/)
- [Installation](https://docs.orcanaut.com/get-started/installation/)
- [CLI reference](https://docs.orcanaut.com/reference/cli/): every command, option, exit code and setting
- [CI and GitHub Actions](https://docs.orcanaut.com/guides/ci/)
- [Plans and limits](https://docs.orcanaut.com/plans/)

## This repository

| Path | What |
|---|---|
| `packages/orcanaut` | The `orcanaut` command: API client, commands, tests against a fake API |
| `site/` | The docs site (docs.orcanaut.com), the only place for user docs |
| `docs/` | Developer docs: [architecture](docs/architecture.md) |
| `scripts/` | `pnpm run link` (a local launcher) and the test runner |

Build and test: `pnpm install && pnpm build && pnpm test`. See [CONTRIBUTING.md](CONTRIBUTING.md)
and [AGENTS.md](AGENTS.md); security issues: [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE)
