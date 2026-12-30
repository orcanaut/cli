---
title: Write eval tasks with your agent
description: Let your own coding agent write a skill's or plugin's eval tasks on your machine, check them and push them for verification.
pagefind: false
prev: false
next: false
head:
  - tag: meta
    attrs: { name: robots, content: noindex }
---

Use your coding agent and its subscription to write [eval tasks](/concepts/tasks/) locally.

## Before you start

- [Connect the repository and install the CLI](/get-started/quickstart/). Use only a trusted checkout.
- Push the starting commit to GitHub.
- Upload the skill or plugin first. Extract Rules uses credits per changed skill.
- [Pull existing Tasks](#add-tasks-to-the-ones-you-have) before editing. Verified Tasks replace the active set for future evals.

## How it works

1. In **Add tasks**, copy the instructions command and run it in the connected repository.
2. Give its output to your coding agent. Ask it to write the manifest, tickets and checks in the [task format](/guides/task-format/).
3. Review the exact rule links and validate the definitions. Upload the set when ready.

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

For a plugin (`--kind plugin`) there is one set of tasks per skill of the plugin, in `skills/<skill>/`.
Orcanaut stores each skill's tasks as a set of its own. A skill whose tasks you did not change keeps its set when you push again.

## A new version

Run `orcanaut tasks instructions` again after you push a new version. The document lists the rules of that version, with
the words of the skill they come from. Existing files stay untouched. Review the proposed `tasks.yaml` metadata before uploading.

- In each new `task.yaml`, set `skillVersion` and copy the exact id and text of each rule the task checks.
- Add tasks for new and changed rules. A changed rule has a new id. Tasks of the other rules stay as they are.
- Leave `rules` out of `tasks.yaml`. If it names rules, each needs an id and words from the version's list.
- In a plugin, an id belongs to its skill.

The rules come only from the skill's text. To change a rule, change the skill and push it.

## Teach your agent once

`--bootstrap` prints a short file that tells your agent to start with `orcanaut tasks instructions` whenever you ask it
for Orcanaut eval tasks:

```sh
mkdir -p ~/.claude/skills/orcanaut-tasks
orcanaut tasks instructions --bootstrap claude-code > ~/.claude/skills/orcanaut-tasks/SKILL.md   # Claude Code
orcanaut tasks instructions --bootstrap codex >> ~/.codex/AGENTS.md                              # Codex
```

Keep these in your user folder, as above, not in a repository you evaluate on: an agent under test would read them.

See the CLI reference (`orcanaut tasks instructions --help`) for every option, and
[Eval task format](/guides/task-format/) for the files.
