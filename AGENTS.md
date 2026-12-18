# AGENTS.md

Guidance for coding agents (and humans) working in this repository.

## What this is

The `orcanaut` CLI: a thin client over the Orcanaut Cloud API (sign-in, choosing an organization,
projects, `push` and skills, task packs, `eval`, `status`, `report`). It is for working with skills
and evals; organization administration (members, API tokens, the GitHub connection, billing, new
projects) is on the web and stays out of the CLI. Evals and task packs run in the cloud; this
repository has no eval engine. pnpm workspace with one package (`packages/orcanaut`), TypeScript
(strict, ESM, `NodeNext`), Node >= 22. See [docs/architecture.md](docs/architecture.md); the commands are in the docs site's CLI reference, `site/src/content/docs/reference/cli.md`.

## Commands

```sh
pnpm install --frozen-lockfile
pnpm build        # must pass
pnpm test         # must pass; no network: tests use a fake API on localhost
pnpm typecheck
```

## Rules

- The contract is the Orcanaut API (`app/docs/api.md` and the OpenAPI of Orcanaut Cloud,
  `api.orcanaut.com`). The CLI keeps no copy of engine code: a report is read as JSON and printed
  defensively.
- A new or changed command or option goes into `site/src/content/docs/reference/cli.md` (a
  ``### `orcanaut …` `` section with every option) in the same change. `src/docs.test.ts` fails
  until it matches the command tree. User docs live only in `site/` (docs.orcanaut.com).
- Tests use `node:test` and `node:assert/strict`, live next to the code as `src/*.test.ts` and run
  from `dist/`. HTTP is tested against `src/test/fake-api.ts`, never the real API. Every behavior
  change comes with a test.
- Keep dependencies minimal (today `commander`, and `yaml` to read task packs); prefer the Node standard library.
- English only in code, comments, CLI messages and docs.
- Never print, log or store secret values except the user's own token in `credentials.json` (0600).
  This repository is public: no internal URLs, project IDs or credentials.
- Conventional Commits; add a changeset (`pnpm changeset`) for user-facing changes.
- Do not edit `dist/` or `pnpm-lock.yaml` by hand.
