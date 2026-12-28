# Orcanaut CLI

[![CI](https://github.com/orcanaut/cli/actions/workflows/ci.yml/badge.svg)](https://github.com/orcanaut/cli/actions/workflows/ci.yml)

**Evals for coding agents on your own repo: measure whether a change made your agent better or worse.**

`orcanaut` is the command line client for Orcanaut Cloud: push a new version of a skill, run an
eval against the previous one and gate pull requests on the verdict. Evals run in Orcanaut Cloud;
local task validation runs your project code.

Use Node.js 22+ and [connect a trusted repository](https://docs.orcanaut.com/get-started/quickstart/) to the **default** project as an admin.
Start from the pushed default branch with tests, a tracked root `AGENTS.md` or `CLAUDE.md` and `skills/db-migrations/SKILL.md`.
Cloud looks for one supported test runner. For local `tasks instructions` and `tasks validate`, pass `--test-command` if the project has no saved command.

```sh
npm install -g @orcanaut/cli
orcanaut login
orcanaut whoami
```

Check the organization. On Developer, push the skill, write Tasks with your own agent, validate locally, then push and verify Tasks before estimating or starting an eval. Follow the [first skill eval](https://docs.orcanaut.com/get-started/quickstart/) for commands and a preview.

For [CI](https://docs.orcanaut.com/guides/ci/), set `ORCANAUT_ORG` and store `ORCANAUT_TOKEN` as a secret. Exit 0 includes NO GATE. Require a completed PASS to approve a change.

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
