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

Under a project's name is its repository, or the first thing it still needs, for example *no repository*. An organization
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

Open the project gear in the top bar. Admins can save changes. Members can view settings.

- **Repository**. Connect or change the repository. History stays available. **Check repository** or **Check again** verifies access and settings without running tests. [Runner detection](/troubleshooting/#test-commands-and-reports)
- **General**. Set the name and eval budget. A blank budget uses the plan default.
- **Gate**. New projects allow a 20% relative drop in Rules score. Cost and time limits start off. [Gate rules](/concepts/gate/)
- **All settings as JSON**. Edit **Settings (JSON)** or open **History**. Press Ctrl+Space for suggestions. Choose **Save** to create a settings version.

If someone saved a newer version meanwhile, your save is refused and your edit stays, so you can load the newest and
apply it again.

The keys are described in [Projects](/concepts/projects/#settings).
