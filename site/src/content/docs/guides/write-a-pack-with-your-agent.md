---
title: Write a pack with your agent
description: Let your own coding agent write a skill's or plugin's task pack on your machine, check it and push it for verification.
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

On Developer too, `pack instructions` supports [optional validation files](/guides/author-a-task-pack/#optional-validation-files)
with your own solver and reviewer. Local authoring uses your subscription. Uploading these files requires
[`--confirm-validation`](/reference/cli/#orcanaut-pack-push-dir) to approve sandbox charges. Only run code you trust.

## Before you start

- **`AGENTS.md` or `CLAUDE.md`** is at the top of the repository and committed: the agent reads it during an eval.
  Without one, `orcanaut pack instructions` stops.
- **The commit you are on is pushed to GitHub.** Every task starts from it.
- **The project's test command writes a test report.** `dotnet test`, `pytest`, `vitest` and `node --test` need nothing
  more. For `npm test` or a script, set `tests.command` to the runner itself (for example `npx vitest run`), or let it
  write [a report](/guides/author-a-task-pack/). `orcanaut pack instructions` warns when it sees none.

## How it works

1. **Upload first.** The pack is written against a version you uploaded with `orcanaut push <folder> --kind`, so
   Orcanaut knows what the tasks test.
2. **`orcanaut pack instructions <name> --kind <kind>`**, run in your checkout of the project's repository, prints the
   document for your agent. It names the skill's files (downloaded to a temporary folder), the repository's test
   command, how many tasks to aim for, the pack folder (`.orcanaut/packs/<kind>/<name>`, where it creates
   `pack.yaml` if missing) and what the pack already holds.
3. **The agent writes the tasks.** It reads the skill's rules, plans tasks where the rules matter, and builds each one
   in a temporary git worktree (your working tree is never touched): hidden tests, a reference solution, one
   rule-broken answer per rule and an instruction that does not give the rules away.
4. **`orcanaut pack validate <folder> --json`** checks the format, matches every instruction against the skill's text
   (no tokens), and runs every task here: its tests fail without the solution, pass with it, and each rule-broken
   answer fails only its rule's tests. The agent fixes what fails. The first time, and when the project's test or
   install command has changed, it stops and shows the commands: run the same command once in your terminal and accept them.
5. **`orcanaut pack push <folder>`** uploads the pack. Orcanaut checks every task again in its sandbox before an eval
   may use it; that check bills sandbox time only.

The agent runs commands in the worktree (it builds and runs the tests), so use it only on a repository you trust.

## Add tasks to a pack

A push replaces the whole pack for new evals. To keep the tasks you have, start from them. When the pack folder is not
on your machine, or Orcanaut generated the pack, get it first:

```sh
orcanaut pack pull ef-migrations                                        # 1. the current pack into your checkout
orcanaut pack instructions ef-migrations --kind skill --target 20       # 2. your agent adds the missing tasks
orcanaut pack validate .orcanaut/packs/skill/ef-migrations              # 3. every task, on your machine
orcanaut pack push .orcanaut/packs/skill/ef-migrations                  # 4. replaces the pack once it is verified
```

`pack pull` never overwrites your work: when the pack folder has other content, it names the files and writes nothing.
Pull into another folder with `--out`, or take the pack instead of the folder's content with `--replace`. Finished
evals keep their results, and an eval that is running or paused stays on its own pack.

**From 3 tasks to 20.** Three tasks show that everything works, and only a very large difference is proven with them.
[How many tasks a limit needs](/concepts/gate/#how-many-tasks-a-limit-needs) depends on the gate; 20 is a good aim.
Pull the pack, let the agent aim for 20 and push it once: the agent keeps the tasks that are there and writes the
others.

## A plugin

For a plugin (`--kind plugin`) the pack has one task set per skill of the plugin, in `skills/<skill>/`, which runs that
skill alone, and boundary tasks in `boundary/` for skills whose requests overlap, which run only with the whole
plugin. Orcanaut stores each part as a pack of its own; a part you did not change keeps its pack when you push again.

## A new version

Run `orcanaut pack instructions` after pushing a new version. Orcanaut extracts rules on push and can
inherit a list when the rule files stay the same. The document shows the current list and its source when
available. Review the proposed `pack.yaml` metadata before uploading. Existing files stay untouched.

To use the extraction, leave `rules` out of `pack.yaml`. In each new `task.yaml`, set `skillVersion` and
copy the exact id and text of each rule the task checks. A task records coverage. It cannot define or
renumber a rule. Check for gaps even when the rules stayed the same. Plugin ids belong to their skill.
Include `skill` in boundary task rules and use separate tasks if two skills use the same id.

Keep an explicit `pack.yaml` list if you maintain one. Review it against the last explicit list or the current
extraction. If only an earlier list is available, use it as the base. Mark each rule as follows.

- `change: same`: it says what the base's rule with the same id says. Its tasks stay as they are.
- `change: changed` with `from: R3`: it asks for something else now. It gets a new id, and new tasks.
- `change: new`: a new rule, with a new id and tasks.
- `{ id: R5, removed: true }`: a rule of the base the new version no longer has. Its tasks stay.

Keep each id tied to its rule. Review the mapping before `orcanaut pack push`. Orcanaut checks that
you account for each base rule once and that you never assign an old id to a different rule.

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
