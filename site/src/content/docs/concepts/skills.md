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

`orcanaut push <folder> --kind skill` uploads the folder; `--kind` is required. The CLI first [checks the skill locally](/reference/cli/#skill-lint), even for a preview. Orcanaut hashes its content:

- **New content** becomes the next version (`v1`, `v2`, …), with the version before it as its parent.
- **The same content** is the same version; nothing is uploaded and the CLI says `unchanged`.

Versions never change. In Orcanaut Cloud a version page shows `SKILL.md`, every file, who pushed it
and when; **Compare versions** shows a file-by-file diff (`orcanaut skill diff` in the terminal).
What push uploads and what it leaves out is in [Security and data](/security/#what-push-uploads).

A push never starts an eval. The [Skill Registry](/cloud/skills/#skill-registry) can offer new versions immediately or wait for a passing eval. A preview never reaches connected agents.

## Plugins

A **plugin** bundles several skills, and can also carry subagents, commands, hooks and MCP servers.
Push one with `orcanaut push <folder> --kind plugin`: the folder needs a manifest
(`.claude-plugin/plugin.json`) and at least one skill under `skills/<name>/SKILL.md`. Orcanaut checks
the folder against the kind you declared before storing it, refuses one that is the other kind, and
lists what it found. A name keeps its kind. A plugin is evaluated in steps: each changed skill alone, then the whole plugin. The report says for each skill whether it got worse (see [Plugins](/concepts/evals/#plugins)).

## Skills and projects

A skill's name is unique in the organization. A skill belongs to **at most one project**, and its
evals run there:

- `orcanaut push <folder> --kind skill --project <name>` assigns it in the same step.
- `orcanaut skill assign <skill> --project <name>` assigns or moves it; earlier evals stay with the
  old project.
- A skill without a project runs its evals on the [default project](/concepts/projects/#the-default-project).

The skill's page in Orcanaut Cloud does the same with its project selector.
