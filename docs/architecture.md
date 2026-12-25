# Architecture

`orcanaut` is a client of the Orcanaut API. Everything that evaluates an agent (task packs,
sandboxes, running the agents, scoring, the gate, the report) runs in Orcanaut Cloud; the CLI signs
in, sends skill versions, starts evals and reads their state and reports. Organization
administration (members, API tokens, the GitHub connection, billing, creating projects) is on the
web (`https://cloud.orcanaut.com/<org>/settings`) and not in the CLI, although the API has those
endpoints.

## Principles

- **No eval engine.** No Docker, Python or model keys; no agent runs on your machine. The
  dependencies are `commander` and `yaml` (task packs). Push lints the upload in memory. `pack validate` runs
  a pack's tests in a temporary git worktree of your checkout before you push the pack.
- **Nothing in the repository.** The CLI reads the current folder's `git remote origin` to find the
  project, and writes only to its config folder (`~/.config/orcanaut`).
- **The API is the contract.** Requests and responses follow the Orcanaut OpenAPI contract;
  errors are `{ "error": { "code", "message", "details" } }` and the CLI prints the message as is.
  The report (`orcanaut.report/v1`) is read as JSON: `report --json` passes it through, the text
  output picks the fields it knows and ignores the rest.

## Modules (`packages/orcanaut/src`)

| File | What |
|---|---|
| `index.ts` | Entry point: process I/O, then `main` |
| `cli.ts` | The command tree (commander): commands, options, `--org`/`--json`, exit codes |
| `context.ts` | Shared per command: config, token, API client, organization and project choice |
| `api.ts` | HTTP client: headers, errors, retries, pagination, server-sent events with resume |
| `errors.ts` | Exit codes and how a failure reaches the user |
| `follow.ts` | Waiting for an eval or a pack: its events until it ends, progress on stderr |
| `args.ts` | Option values: minutes, versions, counts |
| `config.ts` | Config folder, `config.json`, `credentials.json` (0600), token precedence |
| `skill.ts` | Skill folder: `SKILL.md` frontmatter, content hash, `.tar.gz` |
| `skill-lint.ts` | Static skill validation against the files selected for upload |
| `ignore.ts` | What `push` leaves out: `.git/`, `node_modules/`, OS files, `.env` and keys, `.gitignore` and `.orcanautignore` |
| `pack-format.ts` | The task pack format (version 1): layout, JSON Schema, `pack spec` |
| `pack-check.ts` | `pack validate`: every task in a temporary worktree, without and with its reference solution |
| `pack-instructions.ts` | `pack instructions`: the document the user's own agent follows to write a pack |
| `test-report.ts` | The per-test report (JUnit or TRX) `pack validate` reads |
| `settings-schema.ts`, `settings-schema-bundled.ts` | `project settings validate`: the settings' JSON Schema and a small validator |
| `git.ts` | `owner/repo` of the GitHub remote |
| `pull-request.ts` | The pull request a GitHub Actions job runs for (previews) |
| `format.ts` | Tables, verdicts and the text form of a report |
| `types.ts` | The API objects the CLI reads (only the fields it uses) |
| `commands/*.ts` | One file per area: account (sign-in, organizations), projects, skills, packs, evals |
| `test/fake-api.ts` | The fake API the tests run against |
| `docs.test.ts` | The docs against the command tree: the site's CLI reference and every `orcanaut …` in the docs |

## Requests

- Every request sends `Orcanaut-Client: cli/<version>`; `426 client_too_old` becomes a message with
  the minimum version.
- Authentication: `Authorization: Bearer <token>`. `ORCANAUT_TOKEN` (an API token `orc_…` for CI)
  wins over the token from `orcanaut login` (`orc_u_…`). The stored token is used only for the API
  address it came from.
- `GET`s are retried on network errors and 502/503/504. `push` and `eval` send an
  `Idempotency-Key` (a random UUID per command) and are retried the same way with the same key, so
  a retry never makes a second version or a second eval.
- Lists follow `nextCursor` until the end (`project list`, `skill list`).

## Push

`push` refuses symbolic links and special files. It lints each uploaded `SKILL.md` after ignore rules,
before any request. A skill name allows 64 characters, the API object name allows 63.
The CLI checks shared public examples in `src/test/lint-fixtures.json` and adds folder checks when
it knows the real folder. It hashes sorted, length-prefixed paths and contents with SHA-256. It asks `…/versions/precheck` first and uploads nothing when the content is already
a version. Otherwise it sends a gzipped POSIX tar (pax headers for long paths, mtime 0) with
`X-Content-SHA256`; the server unpacks it, hashes it again and refuses a mismatch.

## Waiting for an eval or a pack

`eval --wait` and `pack generate --wait` read `GET …/evals/:id/events` or `…/packs/:id/events`
(server-sent events: `status`, `progress`, `done`). A dropped stream is opened again with
`Last-Event-ID`, with backoff, up to 8 failures in a row. On `done` the CLI reads the eval or pack
once more. An eval exits with the verdict's `exitCode` (0, 1, 2), or 4 when it ended in error or
was canceled; a pack exits 0 when it is ready, else 4. `--timeout` (180 minutes for an eval, 120
for a pack) stops waiting, not the work in the cloud. `project check --wait` polls
every 3 seconds instead.

## API paths

| Command | Requests |
|---|---|
| `login` | `POST /v1/auth/device`, `POST /v1/auth/device/token` (polled), `GET /v1/me` |
| `logout` | `POST /v1/auth/logout` |
| `whoami`, `org list` | `GET /v1/me` |
| `org use` | `GET /v1/orgs/:org` |
| `project list` | `GET /v1/orgs/:org/projects` (`?repo=` finds the project of the git remote) |
| `project check` | `POST …/projects/:project/checks`, `GET …/checks/:checkId` |
| `project link` | `PUT …/projects/:project/repo` |
| `project use` | `GET …/projects/:project` |
| `project settings get`, `set`, `unset` | `GET`, `PATCH …/projects/:project` (eval budget); `GET`, `PUT …/projects/:project/settings` (`If-Match`) |
| `project settings validate` | `GET /v1/schemas/project-settings` (without sign-in; the bundled schema with `--offline`) |
| `push` | `POST …/skills/:skill/versions/precheck`, `POST …/skills/:skill/versions`, `GET …/skills/:skill`, `PUT …/skills/:skill/project` |
| `push --preview` | `POST …/skills/:skill/previews` |
| `skill list`, `assign`, `unassign` | `GET /v1/orgs/:org/skills`, `PUT`, `DELETE …/skills/:skill/project` |
| `skill show`, `skill diff` | `GET …/versions/:version/files`, `…/versions/:version/file?path=`, `…/skills/:skill/diff?from=&to=` |
| `pack list`, `show`, `generate` | `GET …/skills/:skill/packs`, `GET …/skills/:skill/pack`, `POST …/skills/:skill/packs`, `GET /v1/orgs/:org/packs/:packId[/events]` |
| `pack instructions` | `GET /v1/generation-instructions`, `GET …/versions/:version` with its files and rules, `GET …/projects/:project/settings` |
| `pack validate` | Local, except `POST …/skills/:skill/rules-check` |
| `pack push` | `POST …/skills/:skill/packs/push` (`pack spec` is local) |
| `eval` | `POST …/skills/:skill/evals`, `GET /v1/orgs/:org/evals/:evalId[/events]` |
| `eval resume` | `POST …/evals/:evalId/resume` |
| `status` | `GET /v1/orgs/:org/evals`, `GET …/skills/:skill/evals`, `GET …/evals/:evalId` |
| `report` | `GET …/skills/:skill/evals?status=done`, `GET …/evals/:evalId/report` |

`…` is `/v1/orgs/:org`. The API reference is at https://docs.orcanaut.com/api/.

## Package and release

`packages/orcanaut` is published to npm as `@orcanaut/cli`. `pnpm build` (`tsconfig.build.json`) emits
only the CLI's JavaScript; `pnpm test` builds again with the tests and source maps. The tarball has
`dist/**/*.js`, `README.md`, `LICENSE` and `package.json`, checked by `scripts/check-package.mjs`
(`pnpm lint`). Releases: changesets and `.github/workflows/release.yml`, see CONTRIBUTING.md.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Pass, no gate rules (`no_gate`), or the command did what it was asked |
| 1 | Fail (`eval --wait`) |
| 2 | Inconclusive or paused (`eval --wait`) |
| 3 | Fix something on your side: any 4xx from the API, local checks (no `SKILL.md`, bad name), a repo check that found something missing |
| 4 | Infrastructure: network, 5xx, 429, an eval that ended in error or was canceled, a timeout |
