---
title: Write eval tasks with your agent
description: Let your own coding agent write a skill's or plugin's eval tasks on your machine, check them and push them for verification.
---

Use your coding agent and its subscription to write [eval tasks](/concepts/tasks/) locally.

## Before you start

- [Connect the repository and install the CLI](/get-started/quickstart/). Use only a trusted checkout.
- Push the starting commit to GitHub.
- Upload the skill or plugin first. Rule analysis uses credits per changed skill.
- [Pull existing Tasks](#add-tasks-to-the-ones-you-have) before editing. Verified Tasks replace the active set for future evals.

## How it works

1. In **Add tasks**, copy the instructions command and run it in the connected repository.
2. Give its output to your coding agent. Ask it to write the manifest, tickets and checks in the [task format](/guides/task-format/).
3. Review the exact rule links and validate the definitions. Upload the set when ready.

## When the skill should not be used

For a skill, the instructions also ask your agent for 2 boundary tasks on top of the target. With a target of 20 you get 20
tasks and 2 boundary tasks.

A boundary task has no rules. Its request sounds like work for the skill but is not. In the eval the agent chooses by itself, so
the report can say how often it used the skill where it should not. The number is a recommendation: a set without boundary
tasks is valid. See [Boundary tasks](/guides/task-format/#boundary-tasks).

## Add tasks to the ones you have

Pull an existing set before editing. For a new set, start with the instructions command.

```sh
orcanaut tasks pull notes
orcanaut tasks instructions notes --kind skill
orcanaut tasks validate .orcanaut/tasks/skill/notes
orcanaut tasks push .orcanaut/tasks/skill/notes --wait
```

Keep legacy files separately. Recreate checks from the exact rule text. Only Verify evaluates agent output.

## A plugin

For a plugin (`--kind plugin`) there is one set of tasks per skill of the plugin, in `skills/<skill>/`, which runs that
skill alone, and boundary tasks in `boundary/` for skills whose requests overlap, which run only with the whole
plugin. Orcanaut stores each part as a set of its own; a part you did not change keeps its set when you push again.

## A new version

Run `orcanaut tasks instructions` after pushing a new version. Orcanaut extracts rules on push and can
inherit a list when the rule files stay the same. The document shows the current list and its source when
available. Review the proposed `tasks.yaml` metadata before uploading. Existing files stay untouched.

To use the extraction, leave `rules` out of `tasks.yaml`. In each new `task.yaml`, set `skillVersion` and
copy the exact id and text of each rule the task checks. A task records coverage. It cannot define or
renumber a rule. Check for gaps even when the rules stayed the same. Plugin ids belong to their skill.
Include `skill` in boundary task rules and use separate tasks if two skills use the same id.

Keep an explicit `tasks.yaml` list if you maintain one. Review it against the last explicit list or the current
extraction. If only an earlier list is available, use it as the base. Mark each rule as follows.

- `change: same`: it says what the base's rule with the same id says. Its tasks stay as they are.
- `change: changed` with `from: R3`: it asks for something else now. It gets a new id, and new tasks.
- `change: new`: a new rule, with a new id and tasks.
- `{ id: R5, removed: true }`: a rule of the base the new version no longer has. Its tasks stay.

Every rule must stand in the target version of its skill, including rules marked `same` and IDs already in use. When `text` words it differently, add `quote` with the skill's own words, from
`SKILL.md` or a file it names:

```yaml
rules:
  - id: R6
    change: new
    text: Every foreign key gets an index
    quote: Always add an index for a foreign key in the same migration.
```

Keep each id tied to its rule. Review the mapping before `orcanaut tasks push`. Orcanaut checks that
you account for each base rule once and that you never assign an old id to a different rule.

## Teach your agent once

`--bootstrap` prints a short file that tells your agent to start with `orcanaut tasks instructions` whenever you ask it
for Orcanaut eval tasks:

```sh
mkdir -p ~/.claude/skills/orcanaut-tasks
orcanaut tasks instructions --bootstrap claude-code > ~/.claude/skills/orcanaut-tasks/SKILL.md   # Claude Code
orcanaut tasks instructions --bootstrap codex >> ~/.codex/AGENTS.md                              # Codex
```

Keep these in your user folder, as above, not in a repository you evaluate on: an agent under test would read them.

See the [CLI reference](/reference/cli/tasks/#orcanaut-tasks-instructions-name) for every option, and
[Eval task format](/guides/task-format/) for the files.
