---
title: Projects
description: One GitHub repository and the settings its evals use.
---

A project is **one GitHub repository** plus the settings its evals use. Evals run on the project's
repository at the head of its default branch, and its tests check the agent's work.

## The default project

Every organization starts with a project called `default` without a repository. A skill pushed
without a project goes there, and a skill without a project runs its evals there. Link a
repository to it from **Projects** (the **Use** button next to a repository) or from its settings.
An admin can make another project the default in **Settings → General**.

## Creating a project

Projects are created in Orcanaut Cloud: **Projects → Add project**, then pick a repository the
Orcanaut GitHub App can read (see [Connections](/cloud/connections/)). The CLI lists projects and can
point an existing project at another repository (`orcanaut project link`); its eval history stays.

## What a project needs before an eval

| Setting | What it is |
|---|---|
| Eval budget (`evalBudgetUsd`) | The most one eval may spend, in US dollars. Without it no eval or pack starts |
| `tests.command` | The command that runs the repository's tests. It may write JUnit XML to `/logs/verifier/junit.xml`; without that file the exit code decides |
| `tests.install` | Optional: the command that installs dependencies before the tests |

**Check repository** (or `orcanaut project check`) confirms the repository is readable, the
settings are valid and `tests.command` is set, and lists what is missing.

## Settings

The project's settings are a JSON document, saved as a new **version** on every change; each eval
records the version it used, and the history stays in the cloud. Common keys:

| Key | Meaning |
|---|---|
| `runs` | Runs of each task per version (default 3) |
| `agent.model` | The model of the agent (the agent is Claude Code) |
| `packs.target` | Tasks in a generated pack (default 10) |
| `packs.difficulty` | The mix of easy, medium and hard tasks |
| `packs.calibration` | How packs are calibrated; see [Task packs](/concepts/task-packs/#calibration) |
| `gate` | The gate rules: `success.maxDrop` and `costPerRun.maxIncreasePct`; see [The gate](/concepts/gate/) |
| `sandbox.agentHosts` | Extra package registries the agent may reach; see [Security and data](/security/) |

Edit them in the project's **Settings** in Orcanaut Cloud, or with `orcanaut project settings`. The
full list is in the [CLI reference](/reference/cli/#orcanaut-project-settings-set-key-value).
