---
title: Write eval tasks with your agent
description: Let your own coding agent write a skill's or plugin's eval tasks on your machine, check them and push them for verification.
---

Your own coding agent (Claude Code, Codex or another) can write the [eval tasks](/concepts/task-packs/) of a skill or
plugin on your machine, on your own subscription. Orcanaut gives the agent its instructions, checks the result and
verifies it again in its sandbox; writing the tasks costs no credits.

```sh
orcanaut push ./skills/ef-migrations --kind skill            # 1. upload the skill (or --kind plugin)
orcanaut tasks instructions ef-migrations --kind skill        # 2. the document your agent follows
# 3. your agent writes the tasks, then runs:
orcanaut tasks validate .orcanaut/packs/skill/ef-migrations --json
orcanaut tasks push .orcanaut/packs/skill/ef-migrations --confirm-validation
```

This works on every plan. [`--confirm-validation`](/reference/cli/#orcanaut-tasks-push-dir) approves the sandbox time of the
check. Only run code you trust.

## Before you start

- **`AGENTS.md` or `CLAUDE.md`** is at the top of the repository and committed: the agent reads it during an eval.
  Without one, `orcanaut tasks instructions` stops.
- **The commit you are on is pushed to GitHub.** Every task starts from it.
- **The project's test command writes a test report.** `dotnet test`, `pytest`, `vitest` and `node --test` need nothing
  more. For `npm test` or a script, set `tests.command` to the runner itself (for example `npx vitest run`), or let it
  write [a report](/guides/author-a-task-pack/). `orcanaut tasks instructions` warns when it sees none.

## How it works

1. **Upload first.** The tasks are written for a version you uploaded with `orcanaut push <folder> --kind`, so
   Orcanaut knows what the tasks test.
2. **`orcanaut tasks instructions <name> --kind <kind>`**, run in your checkout of the project's repository, prints the
   document for your agent. It names the skill's files (downloaded to a temporary folder), the repository's test
   command, how many tasks to aim for, their folder (`.orcanaut/packs/<kind>/<name>`, where it creates
   `pack.yaml` if missing) and the tasks that are already there.
3. **The agent writes the tasks.** It reads the skill's rules, plans tasks where the rules matter, and builds each one
   in a temporary git worktree (your working tree is never touched): checks of the rules, a reference solution, another
   correct solution built differently, one rule-broken answer per rule and an instruction that does not give the rules away.
4. **`orcanaut tasks validate <folder> --json`** checks the format, matches every instruction against the skill's text
   (no tokens), and runs every task here: its rule checks accept every correct solution and refuse each
   rule-broken answer. The agent fixes what fails. The first time, and when the project's test or
   install command has changed, it stops and shows the commands: run the same command once in your terminal and accept them.
5. **`orcanaut tasks push <folder>`** uploads the tasks. Orcanaut checks every one again in its sandbox before an eval
   may use it; that check bills sandbox time only.

The agent runs commands in the worktree (it builds and runs the tests), so use it only on a repository you trust.

## Add tasks to the ones you have

A push replaces all the skill's tasks for new evals. To keep the tasks you have, start from them. When their folder is not
on your machine, or Orcanaut generated them, get them first:

```sh
orcanaut tasks pull ef-migrations                                        # 1. the current tasks into your checkout
orcanaut tasks instructions ef-migrations --kind skill --target 20       # 2. your agent adds the missing tasks
orcanaut tasks validate .orcanaut/packs/skill/ef-migrations              # 3. every task, on your machine
orcanaut tasks push .orcanaut/packs/skill/ef-migrations --confirm-validation  # 4. replaces the current tasks once verified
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
mkdir -p ~/.claude/skills/orcanaut-pack
orcanaut tasks instructions --bootstrap claude-code > ~/.claude/skills/orcanaut-pack/SKILL.md   # Claude Code
orcanaut tasks instructions --bootstrap codex >> ~/.codex/AGENTS.md                              # Codex
```

Keep these in your user folder, as above, not in a repository you evaluate on: an agent under test would read them.

See the [CLI reference](/reference/cli/#orcanaut-tasks-instructions-name) for every option, and
[Eval task format](/guides/author-a-task-pack/) for the files.
