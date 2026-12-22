---
title: Write a pack with your agent
description: Let your own coding agent write a skill's or plugin's task pack on your machine, check it and push it, at no credits.
---

Your own coding agent (Claude Code, Codex or another) can write the [task pack](/concepts/task-packs/) of a skill or
plugin on your machine, on your own subscription. Orcanaut gives the agent its instructions, checks the result and
verifies it again in its sandbox; writing the pack costs no credits.

```sh
orcanaut push ./skills/ef-migrations --kind skill            # 1. upload the skill (or --kind plugin)
orcanaut pack instructions ef-migrations --kind skill        # 2. the document your agent follows
# 3. your agent writes the tasks, then runs:
orcanaut pack validate .orcanaut/packs/skill/ef-migrations --json
orcanaut pack push .orcanaut/packs/skill/ef-migrations
```

## How it works

1. **Upload first.** The pack is written against a version you uploaded with `orcanaut push <folder> --kind`, so
   Orcanaut knows what the tasks test.
2. **`orcanaut pack instructions <name> --kind <kind>`**, run in your checkout of the project's repository, prints the
   document for your agent. It names the skill's files (downloaded to a temporary folder), the repository's test
   command, how many tasks to aim for, the pack folder (`.orcanaut/packs/<kind>/<name>`, where it has written
   `pack.yaml`) and what the pack already holds.
3. **The agent writes the tasks.** It reads the skill's rules, plans tasks where the rules matter, and builds each one
   in a temporary git worktree (your working tree is never touched): hidden tests, a reference solution, one
   rule-broken answer per rule and an instruction that does not give the rules away.
4. **`orcanaut pack validate <folder> --json`** checks the format, matches every instruction against the skill's text
   (no tokens), and runs every task here: its tests fail without the solution, pass with it, and each rule-broken
   answer fails only its rule's tests. The agent fixes what fails.
5. **`orcanaut pack push <folder>`** uploads the pack. Orcanaut checks every task again in its sandbox before an eval
   may use it; that check bills sandbox time only.

The agent runs commands in the worktree (it builds and runs the tests), so use it only on a repository you trust.

## A plugin

For a plugin (`--kind plugin`) the pack has one task set per skill of the plugin, in `skills/<skill>/`, which runs that
skill alone, and boundary tasks in `boundary/` for skills whose requests overlap, which run only with the whole
plugin. Orcanaut stores each part as a pack of its own; a part you did not change keeps its pack when you push again.

## A new version

The pack belongs to the skill, not to one version. After you upload a new version, run `orcanaut pack instructions`
again: the document lists the rules and tasks the pack holds, and the agent compares them with the new version. Tasks
of unchanged rules stay as they are, tasks of changed rules are written again, new rules get tasks, and a rule the
version dropped is marked `removed: true` in `pack.yaml`. Every task the agent writes records the version it was
written against (`skillVersion` in `task.yaml`).

## Teach your agent once

`--bootstrap` prints a short file that tells your agent to start with `orcanaut pack instructions` whenever you ask it
for an Orcanaut task pack:

```sh
mkdir -p ~/.claude/skills/orcanaut-pack
orcanaut pack instructions --bootstrap claude-code > ~/.claude/skills/orcanaut-pack/SKILL.md   # Claude Code
orcanaut pack instructions --bootstrap codex >> ~/.codex/AGENTS.md                              # Codex
```

Keep these in your user folder, as above, not in a repository you evaluate on: an agent under test would read them.

See the [CLI reference](/reference/cli/#orcanaut-pack-instructions-name) for every option, and
[Author a task pack locally](/guides/author-a-task-pack/) for the format.
