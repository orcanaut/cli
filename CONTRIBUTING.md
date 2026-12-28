# Contributing to Orcanaut CLI

Thanks for helping. Bug reports, fixes, docs and new features are all welcome. For a larger
change, open an issue first so we can agree on the approach before you write the code.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

You need Node.js >= 22 and pnpm (the version is pinned in `package.json`; `corepack enable` picks it
up). The tests need no network: they run the CLI against a fake API on localhost.

```sh
pnpm install
pnpm build        # the package as published: no tests, no source maps
pnpm lint         # knip (unused files, dependencies, exports), publint, the tarball's files
pnpm typecheck
pnpm test         # builds with the tests, then node --test
pnpm pack:check   # npm pack --dry-run: what would be published
pnpm run link     # optional: an `orcanaut` launcher in ~/.local/bin that runs your build
```

To try a build against a local API: `ORCANAUT_API_URL=http://localhost:8787 orcanaut whoami`.

## Repository layout

| Path | What |
|---|---|
| `packages/orcanaut` | The `@orcanaut/cli` npm package, command `orcanaut`: API client, commands, tests against a fake API, the npm README |
| `docs/` | Architecture (developer docs); user docs are only in `site/` |
| `site/` | The docs site (https://docs.orcanaut.com), the only place for user docs; the CLI reference is `site/src/content/docs/reference/cli.md` |
| `scripts/` | `link`, the test runner, `clean` and `check-package` (the tarball check) |
| `.changeset/` | Changesets: changes not released yet |

Read [docs/architecture.md](docs/architecture.md) first. The CLI is a client of the Orcanaut API;
the eval engine lives in Orcanaut Cloud. The rules for code, wording and docs are in [AGENTS.md](AGENTS.md).

## Making a change

- Branch from `main`; keep one topic per pull request. Rebase instead of merging `main` into your branch to keep history linear (the commit check skips merge commits).
- Add or update tests next to the code (`src/*.test.ts`, `node:test`). A bug fix comes with a test
  that fails without it.
- Keep code, comments, messages and docs in English.
- A command or option change updates the CLI reference (`site/src/content/docs/reference/cli.md`)
  in the same pull request (`pnpm test` checks it against the command tree). User docs go only to
  `site/`, never to `docs/`; the README has only the steps to the first eval and links.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for every commit (CI checks it): `feat(push): ...`,
  `fix(eval): ...`, `docs: ...`, `chore: ...`.
- If the change affects users of a published package, add a changeset:

  ```sh
  pnpm changeset
  ```

  Pick the packages and the bump (patch, minor, major) and describe the change for the changelog.
  Docs-only and internal changes need no changeset, except a change to `packages/orcanaut/README.md`:
  npmjs.com shows it only after a release, so add a patch changeset. Keep its text the same as in the root `README.md`.

## Pull requests

- Fill in the pull request template: what changed, why, and how you tested it.
- CI (`pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm pack:check` on Node 22 and 24) must pass.
- A maintainer reviews every pull request; address the comments or explain why not.
- Never commit secrets or tokens.
- Report a security problem privately, as [SECURITY.md](SECURITY.md) says, not in a pull request or issue.

## Releases

Releases are automated with [changesets](https://github.com/changesets/changesets) and
`.github/workflows/release.yml`; nobody publishes from a laptop.

1. Each user-facing pull request adds a changeset (`pnpm changeset`): the bump (patch, minor, major)
   and one paragraph for the changelog. Before 1.0 a breaking change is a minor bump.
2. On every push to `main` with pending changesets, the workflow opens or updates the pull request
   **chore: version packages**: it bumps `packages/orcanaut/package.json` and writes
   `packages/orcanaut/CHANGELOG.md` from the changesets (`pnpm version-packages`).
3. Merging that pull request publishes: when the version in `packages/orcanaut/package.json` is not on
   npm yet, the `package` job builds, tests and packs it and the `publish` job runs `npm publish` on that
   tarball of `@orcanaut/cli`, pushes the git tag
   `@orcanaut/cli@<version>` and creates a GitHub release from that version's changelog section. The docs
   site's [changelog](https://docs.orcanaut.com/changelog/) is generated from the same files.
4. With both the tag and GitHub release present, the workflow skips publishing. A later run on
   main can repair missing metadata for the current version. It builds the tagged commit or the
   version bump and compares its files with npm before creating missing metadata. A mismatch fails
   the job. Recovery of an existing npm version skips the publish command.

The docs pin a released version in `site/src/content/docs/guides/ci.mdx` and `get-started/installation.md`. Nothing
updates it automatically: after a release that changes the commands or JSON fields used there, set the new version by hand.

The version pull request is opened with the repository secret `RELEASE_PR_TOKEN` (the enterprise
does not let Actions' own token open pull requests); without it the workflow only leaves a notice,
and a maintainer runs `pnpm version-packages` and opens that pull request by hand.

Publishing runs only when the repository variable `NPM_PUBLISH_ENABLED` is `true`. It uses npm
trusted publishing (GitHub OIDC; no npm token is stored) from the `publish` job of `release.yml` in
the GitHub environment `npm`. On npmjs.com the package `@orcanaut/cli` (npm organization
`orcanaut`) has a trusted publisher: GitHub Actions, organization or user `orcanaut`, repository
`cli`, workflow filename `release.yml`, environment `npm`. No npm token is used or stored.
The job publishes with the npm CLI (npm >= 11.5.1 does the OIDC exchange); npm adds provenance on its own when the repository is public.

## License

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE).
