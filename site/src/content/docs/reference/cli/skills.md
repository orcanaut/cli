---
title: CLI · Skills
---

## Skills

A skill is a folder with `SKILL.md` at the top (the Agent Skills format: `name` and `description`
in the YAML frontmatter). Each new content is a new version with the previous one as its parent.

### `orcanaut push <folder>`

Check the folder, hash it and upload it as a new version (with `--preview`, as a [preview](/reference/cli/skills/#previews)). `--kind` is required: say whether the folder
is a skill or a plugin (without it, push stops before any request). A skill (`--kind skill`) needs
`SKILL.md` at the top. A plugin (`--kind plugin`) needs a manifest (`.claude-plugin/plugin.json`, or `.codex-plugin/`,
`.cursor-plugin/` or a root `plugin.json`) and at least one skill (`skills/<name>/SKILL.md`), each with a
`name` and `description`. The plugin name comes from the manifest. Orcanaut checks the folder against the kind again
before storing it and refuses one that is the other kind; for a plugin the CLI then lists what
Orcanaut found: its skills, agents, commands, hooks, MCP servers, other parts and the files its skills share, what changed since
the version it is compared with, and the skills no task tests yet. A name keeps its kind: a
skill cannot get a plugin version. Identical content reuses the version (`unchanged`). With `--project` the archive is still sent. Without it, a matching precheck can skip the transfer. Symbolic links and special files are refused; at most 20,000 files, 50 MiB
unpacked and 10 MiB compressed. The same upload limits apply to eval tasks.

Push leaves out what does not belong in a skill and says what it left out: `.git/`, `node_modules/`
and other dependency folders, OS files (`.DS_Store`), secrets (`.env`, `.env.*` except
`.env.example`, `.npmrc`, `.pypirc`, `.netrc`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, SSH keys), and everything the folder's
`.gitignore` files (at any level) and an `.orcanautignore` at the top leave out (gitignore syntax;
`!pattern` brings a file back). `SKILL.md` at the top, and a plugin's manifest, are always uploaded. Without `--project` a new skill goes to the organization's default
project (with a project-scoped `ORCANAUT_TOKEN`, to the token's project); in a terminal the CLI offers the project of this folder's git remote instead. Push says which project the skill is in. Push never
starts an eval.

Push does not wait for the skill's rules, unless you add `--wait`. **Extract Rules** finds them in the background after the push: it sends `SKILL.md` and the text
files it names, also through another file, to a model, and the organization pays the cost from its [credits](/plans/#what-a-push-costs). A push never fails or
waits because of credits. [What is sent](/security/#extract-rules-after-a-push) says exactly which files and when none.

Push prints a link to the page where Extract Rules runs. With `--wait` it waits for the end, at most about 10 minutes, and says what was found:

```text
Extract Rules: 17 rules, 1 new, 1 changed, 2 without a task
NOT READ: scripts/check.sh. Only .md and .txt files are read.
```

It also says when the list is INCOMPLETE. See the whole list with [`orcanaut skill rules`](#orcanaut-skill-rules-skill).

When **Extract Rules after a push** is off in the [project settings](/concepts/projects/#rules-after-a-push), no rules are looked for. Push says so and prints the page with the button **Extract Rules**.

When Extract Rules fails, the push does not: the exit code stays 0, a warning says why, and the version has no rules. In `--json`,
`extractRules` has `status` (`queued`, `running`, `done`, `failed`, `skipped` or `off`) and `url`; with `--wait` also `reason`, `costUsd`, `steps` and
`rules` (`source`, `total`, `new`, `changed`, `removed`, `withoutTask`, `unread`, `incomplete`, `filesNotRead`) and `noRules`, the reason why the version has no rules. It is `null` when it was not needed.

When the rule files are unchanged, the version can inherit its parent's list. Run `orcanaut tasks instructions <name> --kind <kind> --version <n>` to check
which rules still need tasks. A version whose rule files changed has no rules until Extract Rules is done.

Push checks only the [Agent Skills specification](#skill-lint). Likely secrets and other [security findings](/security/#the-security-check) are
in the eval of the version.

For a skill selected for the Skill Registry, push reports what MCP offers or why publication is on hold.
An unchanged push can match an older version. Check `registryStatus.publishedVersion` in `--json` for the
version offered at push time (`null` if none). Older clients may call an older passing version the latest.
Upgrade the CLI or check **Published version** on the skill page.
Such a push is refused, and nothing is stored, when a file likely holds a secret or when agents could not load the skill.

| Option | Meaning |
|---|---|
| `--kind <kind>` | Required: `skill` or `plugin` |
| `--name <name>` | Orcanaut name, up to 64 characters (defaults to the name in `SKILL.md` or the plugin manifest) |
| `--project <name>` | Put the skill in this project in the same request |
| `--preview` | Push a preview, not a version (see below) |
| `--wait` | Wait until the skill's rules are found, at most about 10 minutes; the exit code stays that of the push |

#### Skill lint

Before any network request, push checks the files left after ignore rules. Orcanaut checks them again before it stores anything. [`orcanaut validate`](#orcanaut-validate-folder) runs the same check without a push.
This runs even with `--preview`, `--name` or unchanged content. For plugins it checks
each skill, including folders listed in the manifest's `skills`. Lint runs no scripts
or agents, uses no sandbox and costs no credits. It is separate from the security check,
MCP checks, the Rules score and the eval gate.

Errors are breaks of the [Agent Skills specification](https://agentskills.io/specification).
Warnings are our own advice, and one small break: a value in `metadata` that is not text.

**Errors stop the push (exit 3).** Start each `SKILL.md` with a YAML mapping between
two `---` lines. Keep this header within 1 MiB. Remove duplicate keys and check these fields.

- `name` must be a string of 1–64 lowercase letters (a–z) or digits, with single hyphens
  allowed between groups. It must be the same as the name of the skill's folder.
  `--name` changes neither rule.
- `description` must be a nonblank string of up to 1,024 characters.
- Optional `metadata` must map strings to strings. A list or a mapping as a value is an error.
- Optional `compatibility` must be a string of 1–500 characters.
- Optional `license` must be a string.
- Optional `allowed-tools` must be one string with spaces between the tools, not a list.

Other fields are allowed.

**Warnings allow the push.** Put numbers, booleans and dates in `metadata` in quotes,
for example `version: "1.0"`. Keep the file within 500 lines. Separate the tools in
`allowed-tools` with spaces, not commas. Check local Markdown links and script paths such as `python scripts/run.py`
against the files included in the upload. Lint also flags these exact descriptions after
trimming spaces, ignoring case and an optional final period — “a skill”, “this is a skill”,
“test”, “test skill”, “example skill”, “does things” and “helps with tasks”.

Lint also warns about how Claude Code starts a skill:

- `user-invocable: false`: nobody can start the skill by its name. An eval asks the agent to use it instead.
- `disable-model-invocation: true`: the agent never picks the skill itself. With both settings nothing can start it.
- A dollar sign right before a number, as in a price or an `awk` command: Claude Code puts a word of the request
  there. Write a backslash before the dollar sign to keep it. Skills that take arguments (`$ARGUMENTS`,
  `argument-hint` or `arguments`) are not flagged.

`orcanaut push ./tools --kind plugin --preview --json` returns `lint.checked` (skills
checked) and up to 100 entries in `lint.issues`, errors first. Each has a severity,
code, upload-relative path, optional line (starting at 1) and a suggested fix.
On a lint failure stdout includes `ok: false`, `errors` and `lint`. The top-level result
includes local checks. A missing or null result on a stored version or preview means
no result is available.

#### Previews

`--preview` pushes the folder as a preview for a pull request: it never gets a version number and never
becomes the latest version, so a pull request can be evaluated before it is merged. Its label is
`preview-pr<number>-<first 7 characters of the content's SHA-256>` (`preview-<12 characters>`
outside a pull request; a few more characters if two previews would share one). In a GitHub Actions
`pull_request` job push takes the pull request's number and head commit from the job; elsewhere it
works without them. Pushing the same content again in the same pull request is the same preview, with
the newest head commit. Evaluate it with `orcanaut eval <skill> --version <label>`: it is compared with
the latest version when the eval starts (`--against` is refused). A preview is deleted 30 days
after its last push or eval; the reports of its evals stay. `--json` prints the label (`preview.label`).

In a `pull_request` job without `--preview`, push warns that it makes a new version from the pull request.
When a later normal push uploads the same content as an evaluated preview, push shows that eval's
verdict, its date and settings version, and whether it holds for the new version: only when it ran on
the skill's project and was compared with the new version's parent.

### `orcanaut validate <folder>`

Check a skill or plugin against the [Agent Skills specification](https://agentskills.io/specification) without a push. It runs
the [skill lint](#skill-lint) that push runs. For a plugin it checks every skill in it.

```sh
orcanaut validate ./skills/db-migrations --kind skill
```

You must be signed in. In CI, `ORCANAUT_TOKEN` is enough. The files stay on your machine: nothing is uploaded or stored.

| Option | Meaning |
|---|---|
| `--kind <kind>` | Required: `skill` or `plugin` |

| Exit code | Meaning |
|---|---|
| 0 | No errors. There can be warnings |
| 1 | A skill breaks the specification. A push would be refused |
| 3 | Not signed in, no such folder, or a plugin without a manifest or skills |

`--json` prints `ok`, `errors` and `lint`, the same as push prints for a refused folder.

### `orcanaut skill list`

Skills with their latest version, whether they are in the [Skill Registry](/cloud/skills/#skill-registry), and project.

| Option | Meaning |
|---|---|
| `--project <name>` | Only this project's skills |

### `orcanaut skill assign <skill>`

Move a skill or plugin to another project; its evals run there. Every skill is in a project, so it can be moved, not taken
out. Earlier evals stay with the old project, and the skill still shows them. Once it has evals, only an admin can move it.

| Option | Meaning |
|---|---|
| `--project <name>` | The project (required) |

### `orcanaut skill settings get <skill> [key]`

What evals of a skill or plugin run with: the eval budget, every gate limit and the required rules, each with where it was
set (the skill, the project, the organization or the plan's default). With a key, only that value; exit 3 when it is not
set. `--json` has the skill's own `settings`, what is `inherited` and what is `effective`.

```text
KEY                          VALUE     SET IN
gate.rulesScore.maxDrop      20%       project
gate.costPerRun.maxIncrease  50%       organization
gate.requiredRules           R1, R4    skill
```

### `orcanaut skill settings set <skill> <key> <value>`

Set the skill's [required rules](/concepts/gate/#required-rules) (`gate.requiredRules R1,R4`) and save a new version. It is the only setting of a skill or
plugin: an admin sets the eval budget and the limits in the [project's settings](/cloud/projects/#a-projects-settings) on the web, and setting them here ends with exit 3. API tokens cannot
change these settings.

### `orcanaut skill settings unset <skill> <key>`

Remove the required rules (`gate.requiredRules`) and save a new version. Nothing is saved when none are set.

### `orcanaut skill rules <skill>`

The rules of a version: the id, what changed since the version before it, the place in the skill and the text.

```text
RULE  MARK           PLACE           TEXT
R1    SCOPE CHANGED  SKILL.md:8      Back up first.
R4    CHANGED        SKILL.md:9      Never drop a column.
R5    NEW, UNSURE    reference.md:2  Name the table.

UNSURE, compare them with the skill:
  R5: words the skill does not say there: "the table"
    Proposed: Name it.

NOT READ:
  scripts/check.sh. Only .md and .txt files are read.
```

- **SCOPE CHANGED**: the rule's words are the same, but the headings above it, the sentence before its list or the header of its table changed.
- **UNSURE**: the rule may ask for something else than the skill. The command says why and which sentence it proposes. The rule counts like any other.
- **INCOMPLETE**: the list may lack a rule. The command says why.
- **NOT READ**: Extract Rules did not look for rules in this file.

| Option | Meaning |
|---|---|
| `--version <vN>` | The version (`v3`, `3` or `latest`; default `latest`) |

### `orcanaut skill show <skill>`

A version as it was pushed: prints `SKILL.md`, or another file, or the list of files. The text
goes to stdout and the version line to stderr, so it pipes cleanly. Binary files and files over
512 KB are not printed (exit 3).

| Option | Meaning |
|---|---|
| `--version <vN>` | The version (`v3`, `3` or `latest`; default `latest`) |
| `--file <path>` | This file instead of `SKILL.md` (a path inside the skill folder) |
| `--files` | List the version's files with their size |

### `orcanaut skill diff <skill> <vA> <vB>`

Unified diff of every changed file from version `vA` to `vB` (`v3`, `3` or `latest`). A binary
or too large file is named without a diff; the summary (files changed, lines added and removed)
goes to stderr.
