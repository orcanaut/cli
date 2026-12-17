# Contributing to Orcanaut CLI

Thanks for helping. Bug reports, fixes, docs and new features are all welcome. For a larger
change, open an issue first so we can agree on the approach before you write the code.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

You need Node.js >= 22 and pnpm (the version is pinned in `package.json`; `corepack enable` picks it
up). The tests need no network: they run the CLI against a fake API on localhost.

```sh
pnpm install
pnpm build        # tsc in every package
pnpm test         # node --test
pnpm typecheck
pnpm run link     # optional: an `orcanaut` launcher in ~/.local/bin that runs your build
```

To try a build against a local API: `ORCANAUT_API_URL=http://localhost:8787 orcanaut whoami`.

## Repository layout

| Path | What |
|---|---|
| `packages/orcanaut` | The `orcanaut` command: API client, commands, tests |
| `docs/` | Architecture (developer docs); user docs are only in `site/` |
| `site/` | The docs site (https://docs.orcanaut.com), the only place for user docs; the CLI reference is `site/src/content/docs/reference/cli.md` |
| `scripts/` | `link` and the test runner |

Read [docs/architecture.md](docs/architecture.md) first. The CLI is a client of the Orcanaut API;
the eval engine lives in Orcanaut Cloud.

## Making a change

- Branch from `main`; keep one topic per pull request. Rebase instead of merging `main` into your branch to keep history linear (the commit check skips merge commits).
- Add or update tests next to the code (`src/*.test.ts`, `node:test`). A bug fix comes with a test
  that fails without it.
- Keep code, comments, messages and docs in English.
- A command or option change updates the CLI reference (`site/src/content/docs/reference/cli.md`)
  in the same pull request (`pnpm test` checks it against the command tree). User docs go only to
  `site/`, never to `docs/` or the README.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for every commit (CI checks it): `feat(push): ...`,
  `fix(eval): ...`, `docs: ...`, `chore: ...`.
- If the change affects users of a published package, add a changeset:

  ```sh
  pnpm changeset
  ```

  Pick the packages and the bump (patch, minor, major) and describe the change for the changelog.
  Docs-only and internal changes need no changeset.

## Pull requests

- Fill in the pull request template: what changed, why, and how you tested it.
- CI (`pnpm install`, `pnpm build`, `pnpm test`) must pass.
- A maintainer reviews every pull request; address the comments or explain why not.
- Never commit secrets or tokens.

## Releases

Maintainers release with [changesets](https://github.com/changesets/changesets):
`pnpm changeset version` bumps versions and writes the changelogs, `pnpm release` builds and
publishes to npm.

## License

By contributing you agree that your contributions are licensed under the
[Apache License 2.0](LICENSE).
