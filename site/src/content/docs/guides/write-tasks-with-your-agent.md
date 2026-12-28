---
title: Write eval tasks with your agent
description: Let your own coding agent write a skill's or plugin's eval tasks on your machine, check them and push them for verification.
---

Use your coding agent and its subscription to write [eval tasks](/concepts/tasks/) locally.

## Before you start

- [Connect the repository and install the CLI](/get-started/quickstart/). Use only a trusted checkout.
- Push your commit to GitHub. Include `AGENTS.md` or `CLAUDE.md` at the root.
- Upload the skill or plugin first. Rule analysis uses credits per changed skill.
- [Pull existing Tasks](#add-tasks-to-the-ones-you-have) before editing. Verified Tasks replace the active set for future evals.

## How it works

1. Run `orcanaut tasks instructions <name> --kind <kind>` in the checkout. Without a saved `tests.command`, add [`--test-command`](/troubleshooting/#test-commands-and-reports) here and during validation.
2. Give the output to your agent. It builds cases in temporary worktrees and writes files under `.orcanaut/tasks/<kind>/<name>`.
3. Review the files and commands. Run `orcanaut tasks validate <folder> --json` locally. Approve trusted commands in your terminal when prompted.
4. Fix failures. Rule checks must accept the reference and alternative patches and reject the corresponding rule violations.
5. Run `orcanaut tasks push <folder> --confirm-validation --wait` only after review. Cloud verification reserves credits per changed part without calibration and charges for sandbox use.

## Add tasks to the ones you have

This example uses Node tests. Substitute your test command. If the tasks are already on disk, skip the pull.

```sh
orcanaut tasks pull ef-migrations
orcanaut tasks instructions ef-migrations \
  --kind skill --target 20 \
  --test-command "node --test"
```

Ask your agent to add the missing cases. Review changes, then validate locally.

```sh
dir=.orcanaut/tasks/skill/ef-migrations
orcanaut tasks validate "$dir" \
  --test-command "node --test"
```

After validation passes, approve the verification cost and replacement.

```sh
orcanaut tasks push "$dir" \
  --confirm-validation --wait
```

`tasks pull` never overwrites your work: when the folder has other content, it names the files and writes nothing.
Tasks from before 27 December 2026 have no `alternatives/`; your agent adds them before you push. Pull into another folder with `--out`, or take the current tasks instead of the folder's content with `--replace`. Finished
evals keep their results, and an eval that is running or paused stays on the tasks it started with.

**From 3 tasks to 20.** Three tasks show that everything works, and only a very large difference is proven with them.
[How many tasks a limit needs](/concepts/gate/#how-many-tasks-a-limit-needs) depends on the gate; 20 is a good aim.
Pull the tasks, let the agent aim for 20 and push once: the agent keeps the tasks that are there and writes the
others.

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
