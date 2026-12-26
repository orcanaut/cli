---
title: Projects
description: Choose the projects you see, add one, link its repository and change its settings.
---

Projects are in the **top bar**, beside the organization. The project switcher there chooses which projects **Home**, **Skills**,
**Plugins** and **Evals** show: all of them, one, or several.

## Choose projects

- **All projects** shows everything. It is the first row.
- A project's **name** shows only that project.
- The **tick** beside it adds the project to the choice, or takes it out.
- The **gear** at the right opens the project's settings. Your choice stays as it was.

Under a project's name is its repository, or the first thing it still needs, for example *no test command*. An organization
with one project has the switcher too, as the way to its settings.

The choice is in the address (`?project=shop&project=docs`), so a link shows a teammate the same projects. Your browser
remembers your last choice for each organization; opening somebody's link does not change it.

## Getting started

**Home** has the steps from a new organization to the first eval. The first one connects GitHub (admins), which installs the
Orcanaut GitHub App on the repositories you choose, and then opens the default project's settings, where you connect one of them
under **Repository**.

## Add a project

**Add project…** at the end of the switcher (admins) creates a project for a repository the GitHub App reaches; only repositories
that have no project yet are offered. When the plan's projects are reached (Developer: 1, the default project included), the
switcher says so; change the project's repository in its settings instead.

## A project's settings

The gear at the project in the switcher opens them. One form with one **Save**; each save is a new version of the settings. Only admins change them; members see the same
form without **Save**.

- **Name** and **Eval budget (USD)**: the most one eval may spend. Empty means the plan's default.
- **Tests**: the test command.
- **Gate**: how many points Rules followed and Task works may drop and by how much the cost per run may grow. A new project
  starts with 20 points for Rules followed. An empty field is no limit of its own. When the current task pack is too small for the limit, a line says how many tasks it needs. See
  [The gate](/concepts/gate/).
- **All settings as JSON** (folded): every setting, also those without a field, and the earlier versions with who saved
  them and when. The editor suggests keys and values as you type (Ctrl+Space), explains a key on hover and underlines
  what the API would refuse, with the problems listed under it.
- **Repository**: **Connect repository** or **Change repository**, in a dialog of its own. The eval history stays. Under it is
  what the project still needs before an eval, each with a link to fix it, and **Check again**: is the repository readable, are the
  settings valid, is `tests.command` set?

If someone saved a newer version meanwhile, your save is refused and your edit stays, so you can load the newest and
apply it again.

The keys are described in [Projects](/concepts/projects/#settings).
