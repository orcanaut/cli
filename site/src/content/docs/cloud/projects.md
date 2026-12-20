---
title: Projects page
description: Add projects, link repositories, check them and change their settings.
---

**Projects** lists the organization's projects with their repository, state, eval budget and
latest check. The default project is marked.

## Getting started

While no project has a repository, the page shows the setup:

1. **Connect GitHub** (admins) installs the Orcanaut GitHub App on the repositories you choose.
2. Each repository the app reaches gets a **Use** button that links it to the default project.

## Add a project

**Add project** creates a project for a repository the GitHub App reaches; only repositories that
have no project yet are offered. It is not shown during the setup above. When the plan's projects
are reached (Developer: 1, the default project included), a note says to change a project's repository
in its settings instead.

## A project's page

- Repository, branch, state, eval budget and settings version.
- **Check repository**: is the repository readable, are the settings valid, is `tests.command`
  set? The latest check and what is missing.
- The project's skills, its newest evals and stats by skill.

## A project's settings

- **Name** and **Eval budget (USD)**.
- **Repository**: **Connect repository** or **Change repository**. The eval history stays.
- **Settings (JSON)**: **Edit settings**, then **Save new version**. If someone saved a newer
  version meanwhile, your save is refused and your edit stays, so you can load the newest and
  apply it again. Under the field, **Gate rules** shows the `"gate"` block to add and links to
  [The gate](/concepts/gate/).
  The editor suggests keys and values as you type (Ctrl+Space), explains a key on hover and
  underlines what the API would refuse (an unknown key, with the key you probably meant; a wrong value), listing the
  problems under it before you save.
- The settings history: every version with who saved it and when.

The keys are described in [Projects](/concepts/projects/#settings).
