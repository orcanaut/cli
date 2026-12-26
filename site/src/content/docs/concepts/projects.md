---
title: Projects
description: One GitHub repository and the settings its evals use.
---

A project is **one GitHub repository** plus the settings its evals use. Evals run on the project's
repository at the head of its default branch, and its tests check the agent's work.

## The default project

Every organization starts with a project called `default` without a repository. A skill or plugin
pushed for the first time without a project goes there: every skill is in a project, and an organization always has a default one.
Connect a repository to it in its settings, under **Repository**.
An admin can make another project the default in **Organization settings → General**.

## Creating a project

Admins create projects in Orcanaut Cloud: **Add project** in the [project switcher](/cloud/projects/), then pick a repository the
Orcanaut GitHub App can read (see [Connections](/cloud/connections/)). The CLI lists projects and can
point an existing project at another repository (`orcanaut project link`); its eval history stays.

Every new project, the `default` one too, starts with a [gate](/concepts/gate/): the share of tested rules the agent keeps may drop by at most 20 points.
An admin can change or remove the limit. When the organization has its own limit for the tested rules, the project uses that one.

The `default` project counts towards the plan's projects. On Developer (1 project) it is the only one:
connect your repository to it instead of adding a project.

## What a project needs before an eval

| Setting | What it is |
|---|---|
| Eval budget (`evalBudget`, USD) | Optional: the most **one eval** may spend, not the whole project. Without it the plan's default applies: $9 on Developer, $30 on Team and Enterprise. A [skill can have its own](/concepts/gate/#limits-of-one-skill) |
| `tests.command` | The command that runs the repository's tests. Evals: with a JUnit report in `/logs/verifier/junit.xml` it decides, else the exit code. Eval tasks need a per-test report (JUnit or TRX in `/logs/verifier`, check V4): Orcanaut adds it to `dotnet test`, `pytest`, `vitest` and `node --test`; any other command must write one, and the project check says when it cannot see one. It runs [as an ordinary user, not as root](/guides/author-a-task-pack/#tests-run-without-root) |
| `tests.install` | Optional: the command that installs dependencies before the tests. It runs as an ordinary user, like the tests |
| `tests.build` | Optional: what Orcanaut runs once at the eval's commit to build the repository, so every sandbox (the agent's and the checks') starts with the build done. Default: `tests.command`. Set it to a plain build (for example `dotnet build`) when the tests are slow and a build is enough |

**Check again**, in the project's settings under **Repository** (or `orcanaut project check`) confirms the repository is readable, the
settings are valid and `tests.command` is set, and lists what is missing.

## Settings

Admins change a project's settings; members see them. The settings are a JSON document, saved as a new **version** on every change; each eval
records the version it used, and the history stays in the cloud. The API checks every save against the
[project settings schema v1](/reference/project-settings/): **unknown keys are refused** (HTTP 422,
`settings_invalid`, with the key you probably meant). No key carries a unit in its name: budgets are in US dollars,
memory in GB and gate rules in percent; the reference lists each key's unit. Common keys:

| Key | Meaning |
|---|---|
| `runs` | Runs of each task per version (default 3) |
| `run.concurrency` | How many runs go at once, 1 to 8 (default 6, capped by the plan: Developer 4, Team and Enterprise 8). The two versions' runs are interleaved, so both share the same conditions. Calibration runs use it too |
| `environment.resources` | The size of every sandbox (the agent runs, their checks, task checks and calibration): `cpus` (1 to 8) and `memory` in GB (0.5 to 8). Without it the plan's default applies: Developer 2 vCPU / 4 GB, Team and Enterprise 8 vCPU / 8 GB. A size above the plan's largest (the same values) is refused with HTTP 422; see [Sandbox size](#sandbox-size) |
| `agent` | The agent both versions run: `harness` (`claude-code`) and `model`; see [The agent](#the-agent) |
| `packs.target` | How many tasks Orcanaut generates for a skill (default 20) |
| `packs.difficulty` | The mix of easy, medium and hard tasks, in percent adding up to 100, e.g. `{"easy": 20, "medium": 40, "hard": 40}` |
| `packs.calibration` | How generated tasks are calibrated; see [Eval tasks](/concepts/task-packs/#calibration) |
| `gate` | A new project starts with `rulesFollowed.maxDrop: 20`. Set drops in the kept, tested rules, Task works and Success in points, and increases in time and cost per run in percent. See [The gate](/concepts/gate/#set-it) for examples and inheritance |
| `sandbox.agentHosts` | Extra package registries the agent may reach; see [Security and data](/security/) |

### Sandbox size

Every sandbox of an eval or of making tasks has the same size, both versions alike: the agent runs,
their checks, the task checks and the calibration runs. Paid plans run **8 vCPU and 8 GB**
by default, Developer **2 vCPU and 4 GB**; that is also the largest size each plan allows.

```json
"environment": { "resources": { "cpus": 4, "memory": 8 } }
```

A smaller size costs less per second (sandbox time is priced per vCPU-second and GiB-second), a
larger one usually finishes builds and tests sooner. Saving settings that ask for more than the
plan allows answers **HTTP 422** (`settings_invalid`) with the plan's largest size. An eval shows
the size it ran on: `Sandbox: 8 vCPU · 8 GB` in `orcanaut status --eval` and `orcanaut report`,
and on the eval's page.

### The agent

An eval runs one agent, the same for both versions: **Claude Code** with a Claude
model. The project's `agent` block chooses the model; without it the agent uses `claude-sonnet-5-5`. Other models are
for example `claude-opus-5-6`, `claude-sonnet-5-6` and `claude-haiku-5-5`.

```json
"agent": { "harness": "claude-code", "model": "claude-sonnet-5-5" }
```

One eval can use another model with `orcanaut eval --model`; **Run again** keeps the project's. Orcanaut's own model
(writing eval tasks, calibrating them, the blind review) is Claude too.

Edit them in Orcanaut Cloud with the gear at the project in the [project switcher](/cloud/projects/), or with `orcanaut project settings`. Every
key is in the [project settings reference](/reference/project-settings/); add
`"$schema": "https://docs.orcanaut.com/schemas/project-settings-v1.json"` to a settings file for help in your
editor, and check it with `orcanaut project settings validate <file>`.
