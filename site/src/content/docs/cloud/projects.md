---
title: Projects page
description: Add projects, link repositories, check them and change their settings.
---

**Projects** lists the organization's projects with their repository, whether they are ready for evals, eval budget and
latest check. The default project is marked.

## Getting started

**Home** has the steps from a new organization to the first eval. While no project has a repository, **Projects** shows
the first one too:

1. **Connect GitHub** (admins) installs the Orcanaut GitHub App on the repositories you choose.
2. **Open project settings** opens the default project's settings, where you connect one of them under **Repository**.

## Add a project

**Add project** (admins) creates a project for a repository the GitHub App reaches; only repositories that
have no project yet are offered. It is not shown during the setup above. When the plan's projects
are reached (Developer: 1, the default project included), a note says to change a project's repository
in its settings instead.

## A project's page

- Repository, branch, eval budget and settings version.
- **Overview**: **Ready for evals**, the list of what the project still needs before an eval, each with a link to fix it.
  **Check repository** is there: is the repository readable, are the settings valid, is `tests.command` set? Then evals,
  results and spend by skill; the newest evals.
- **Skills**, **Evals** and **Settings**.

## A project's settings

One form with one **Save**; each save is a new version of the settings. Only admins change them; members see the same
form without **Save**.

- **Name** and **Eval budget (USD)**: the most one eval may spend. Empty means the plan's default.
- **Tests**: the test command.
- **Gate**: how many points the success rate may drop and by how much the cost per run may grow. An empty field is no
  limit. When the current task pack is too small for the limit, a line says how many tasks it needs. See
  [The gate](/concepts/gate/).
- **All settings as JSON** (folded): every setting, also those without a field, and the earlier versions with who saved
  them and when. The editor suggests keys and values as you type (Ctrl+Space), explains a key on hover and underlines
  what the API would refuse, with the problems listed under it.
- **Repository**: **Connect repository** or **Change repository**, in a dialog of its own. The eval history stays.

If someone saved a newer version meanwhile, your save is refused and your edit stays, so you can load the newest and
apply it again.

The keys are described in [Projects](/concepts/projects/#settings).
