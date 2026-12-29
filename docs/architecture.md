# Architecture

`orcanaut` is a client of the Orcanaut API. Everything that evaluates an agent (eval tasks,
sandboxes, running the agents, scoring, the gate, the report) runs in Orcanaut Cloud; the CLI signs
in, sends skill versions, starts evals and reads their state and reports. Organization
administration (members, API tokens, the GitHub connection, billing, creating projects) is on the
web (`https://cloud.orcanaut.com/<org>/settings`) and not in the CLI, although the API has those
endpoints.

## Principles

- **No eval engine.** No Docker, Python or model keys; no agent runs on your machine. The
  dependencies are `commander` and `yaml` (eval tasks). Push lints the upload in memory.
- **No project code runs locally.** `tasks validate` checks the task definitions, their links to the
  skill's rules and the starting commits. Whether the agent kept the rules is measured in the cloud, in
  Verify, after each agent run.
- **Few local writes.** The CLI reads the current folder's `git remote origin` to find the project and
  keeps its state in its config folder (`~/.config/orcanaut`). Only `tasks instructions` and `tasks pull`
  write into the repository, by default under `.orcanaut/tasks/`.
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
| `follow.ts` | Waiting for an eval or a task set: its events until it ends, progress on stderr |
| `args.ts` | Option values: minutes, versions, counts |
| `config.ts` | Config folder, `config.json`, `credentials.json` (0600), token precedence |
| `skill.ts` | Skill folder: `SKILL.md` frontmatter, content hash, `.tar.gz` |
| `skill-lint.ts` | Static skill validation against the files selected for upload |
| `ignore.ts` | What `push` leaves out: `.git/`, `node_modules/`, OS files, `.env` and keys, `.gitignore` and `.orcanautignore` |
| `pack-format.ts` | The task format (version 1): layout, JSON Schema, `tasks spec` |
| `change-check.ts` | The checks of a rule in `task.yaml`: their shape and limits |
| `step-rules.ts` | Rules about how the agent works: their check in `tasks.yaml`, tried on the author's own records |
| `task-brief.ts` | The form of `instruction.md`: title, description, acceptance criteria |
| `pack-check.ts` | Reads a folder of tasks and checks its definitions and starting commits, for `tasks validate` and `tasks push` |
| `pack-pull.ts` | `tasks pull`: the current tasks written to the checkout |
| `pack-instructions.ts` | `tasks instructions`: the document the user's own agent follows to write eval tasks |
| `validation.ts` | How the validation stored with a task set is printed |
| `answer-check.ts`, `test-report.ts` | Left from the older task format; no command uses them |
| `settings-schema.ts`, `settings-schema-bundled.ts` | `project settings validate`: the settings' JSON Schema and a small validator |
| `git.ts` | `owner/repo` of the GitHub remote |
| `pull-request.ts` | The pull request a GitHub Actions job runs for (previews) |
| `format.ts` | Tables, verdicts and the text form of a report |
| `types.ts` | The API objects the CLI reads (only the fields it uses) |
| `commands/*.ts` | One file per area: account (sign-in, organizations), projects, skills, skill settings, packs (`tasks …`), evals |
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
before any request. An error is a break of the [Agent Skills specification](https://agentskills.io/specification),
our own advice is a warning. The cases in `src/test/agent-skills/` and `src/test/lint-fixtures.json` are the same
in Orcanaut Cloud. Push sends the folder's own name in `X-Folder` (URI-encoded), so the API compares it with the skill's name too.
`validate` runs the same lint without a push; it only asks the API whether the sign-in is valid.
Push hashes sorted, length-prefixed paths and contents with SHA-256. Without `--project` it asks `…/versions/precheck` first and uploads nothing when the content is already
a version. Otherwise it sends a gzipped POSIX tar (pax headers for long paths, mtime 0) with
`X-Content-SHA256`; the server unpacks it, hashes it again and refuses a mismatch.

## Waiting for an eval or a task set

`eval --wait` and `tasks push --wait` read `GET …/evals/:id/events` or
`…/task-sets/:id/events` (server-sent events: `status`, `progress`, `done`). A dropped stream is opened
again with `Last-Event-ID`, with backoff, up to 8 failures in a row. On `done` the CLI reads the eval or
task set once more.

An eval exits by its verdict (0, 1, 2), with 2 when it paused, or 4 when it ended in error or was
canceled. A task set exits 0 when it is ready, else 4; `tasks push` exits 1 when a task failed the check.
`--timeout` (180 minutes for an eval, 60 for `tasks push`) stops waiting, not
the work in the cloud.

`project check` and `push --wait` poll every 3 seconds instead, for at most 15 (`--timeout`) and 10 minutes.

## API paths

| Command | Requests |
|---|---|
| `login` | `POST /v2/auth/device`, `POST /v2/auth/device/token` (polled), `GET /v2/me` |
| `logout` | `POST /v2/auth/logout` |
| `whoami`, `org list` | `GET /v2/me` |
| `org use` | `GET /v2/orgs/:org` |
| `project list` | `GET /v2/orgs/:org/projects` (`?repo=` finds the project of the git remote) |
| `project check` | `POST …/projects/:project/checks`, `GET …/checks/:checkId` |
| `project link` | `PUT …/projects/:project/repo` |
| `project use` | `GET …/projects/:project` |
| `project settings get`, `set`, `unset` | `GET`, `PATCH …/projects/:project` (eval budget); `GET`, `PUT …/projects/:project/settings` (`If-Match`) |
| `project settings validate` | `GET /v2/schemas/project-settings` (without sign-in; the bundled schema with `--offline`) |
| `push` | `POST …/skills/:skill/versions/precheck`, `POST …/skills/:skill/versions`, `GET …/skills/:skill`, `PUT …/skills/:skill/project`; with `--wait` `GET …/versions/:version/analysis` |
| `push --preview` | `POST …/skills/:skill/previews` |
| `skill list`, `assign` | `GET /v2/orgs/:org/skills`, `PUT …/skills/:skill/project` |
| `skill settings get`, `set`, `unset` | `GET`, `PUT …/skills/:skill/settings` (`If-Match`) |
| `skill show`, `skill diff` | `GET …/versions/:version/files`, `…/versions/:version/file?path=`, `…/skills/:skill/diff?from=&to=` |
| `tasks list` | `GET …/skills/:skill/task-sets` |
| `tasks show` | `GET …/skills/:skill/tasks`, `GET …/task-sets/:taskSetId/tasks/:task` |
| `tasks cancel`, `resume` | `POST …/task-sets/:taskSetId/cancel`, `/resume` |
| `tasks pull` | `GET …/skills/:skill/tasks/files` |
| `tasks instructions` | `GET /v2/generation-instructions`, `GET …/versions/:version` with its files and rules, `GET …/projects/:project/settings` |
| `tasks validate` | Local, except `POST …/skills/:skill/rules-check` |
| `tasks push` | `POST …/skills/:skill/task-sets/push`, `GET …/task-sets/:taskSetId[/events]` (`tasks spec` is local) |
| `eval` | `POST …/skills/:skill/evals`, `GET /v2/orgs/:org/evals/:evalId[/events]` |
| `eval cancel`, `resume` | `POST …/evals/:evalId/cancel`, `/resume` |
| `status` | `GET /v2/orgs/:org/evals`, `GET …/skills/:skill/evals`, `GET …/evals/:evalId` |
| `report` | `GET …/skills/:skill/evals?status=done`, `GET …/evals/:evalId/report` |

`…` is `/v2/orgs/:org`. The API reference is at https://docs.orcanaut.com/api/.

## Package and release

`packages/orcanaut` is published to npm as `@orcanaut/cli`. `pnpm build` (`tsconfig.build.json`) emits
only the CLI's JavaScript; `pnpm test` builds again with the tests and source maps. The tarball has
`dist/**/*.js`, `README.md`, `LICENSE` and `package.json`, checked by `scripts/check-package.mjs`
(`pnpm lint`). Releases: changesets and `.github/workflows/release.yml`, see CONTRIBUTING.md.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Pass, no gate rules (`no_gate`), or the command did what it was asked |
| 1 | Fail (`eval --wait`), a skill that breaks the specification (`validate`), or a task failed its check (`tasks validate`, `tasks push --wait`) |
| 2 | Inconclusive or paused (`eval --wait`) |
| 3 | Fix something on your side: any 4xx from the API except 429, local checks (no `SKILL.md`, bad name), a repo check that found something missing |
| 4 | Infrastructure: network, 5xx, 429, an eval that ended in error or was canceled, a timeout |
