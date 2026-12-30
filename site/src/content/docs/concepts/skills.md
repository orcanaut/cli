---
title: Skills and versions
description: A skill is a folder with SKILL.md; every push of new content is a new version.
---

A **skill** is a folder with `SKILL.md` at the top, in the
Agent Skills format: YAML frontmatter with `name` and `description`, then
the instructions. The folder can hold more files (scripts, references, examples) that the agent
reads when it needs them.

```text
skills/db-migrations/
├── SKILL.md
├── reference.md
└── scripts/check-migration.sh
```

## Versions

`orcanaut push <folder> --kind skill` uploads the folder; `--kind` is required. Every `SKILL.md` must follow the
[Agent Skills specification](https://agentskills.io/specification), or the push is refused, also for a preview. To check a skill without a push, run
[`orcanaut validate`](/reference/cli/skills/#orcanaut-validate-folder). Orcanaut then hashes the content:

- **New content** becomes the next version (`v1`, `v2`, …), with the version before it as its parent.
- **The same content** reuses the version (`unchanged`). With `--project`, the CLI still sends the archive. Without it, a matching precheck can skip the transfer.

Versions never change. In Orcanaut Cloud a version page shows `SKILL.md`, every file, who pushed it
and when; **Compare versions** shows a file-by-file diff (`orcanaut skill diff` in the terminal).
What push uploads and what it leaves out is in [Security and data](/security/#what-push-uploads).

A push never starts an eval. The [Skill Registry](/cloud/skills/#skill-registry) offers a new version to connected agents right away, unless it has a serious security finding. A preview never reaches connected agents.

## Plugins

A **plugin** bundles several skills, and can also carry subagents, commands, hooks and MCP servers.
Push one with `orcanaut push <folder> --kind plugin`: the folder needs a manifest
at `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.cursor-plugin/plugin.json` or `plugin.json` in the root and at least one skill under `skills/<name>/SKILL.md`. Orcanaut checks
the folder against the kind you declared before storing it, refuses one that is the other kind, and
lists what it found. A name keeps its kind. A plugin is evaluated in steps: each changed skill alone, then the whole plugin. The report has the Rules score of each skill (see [Plugins](/concepts/evals/#plugins)).

## Skills and projects

A skill's name is unique in the organization. A skill or plugin is always in **one project**, and its
evals run there:

- `orcanaut push <folder> --kind skill --project <name>` puts it there in the same step. Without `--project` a new skill goes to
  the [default project](/concepts/projects/#the-default-project), and push says which one that is; later pushes leave it where it is.
- `orcanaut skill assign <skill> --project <name>` moves it; earlier evals stay with the
  old project, and the skill's page still shows them. Only an admin can move a skill after its first eval.

The skill's page in Orcanaut Cloud does the same: **Settings**, then **change** under Project.
