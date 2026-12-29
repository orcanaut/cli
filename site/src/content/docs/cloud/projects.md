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

- **Repository**. Connect a repository and check access and settings.
- **General**. Set the name.
- **Agent**. Choose the harness, the model and how the skill is selected.
- **Rules**. Switch **Extract Rules after a push** on or off.
- **Evals**. Set the eval budget, the runs per task and at once, how many tasks AI reads, and switch **Check Rules Adherence** and **AI Review**. A blank field uses the default.
- **Gate**. New projects allow a 20% relative drop in Rules score. Cost and time limits start off. The limits for infrastructure errors are here too. [Gate rules](/concepts/gate/)
- **Environment**. Set the base image, the sandbox size, the install and build commands and the hosts the agent may reach.
- **Eval tasks**. Set the budget, the number of tasks and the calibration, for all skills or for one.
- **History**. See who saved each version and when.

Choose **Save** to create a settings version. A value the API refuses is explained at its field.

The CLI does not change settings. `orcanaut project settings get` shows them.

If someone saved a newer version meanwhile, your save is refused and your edit stays, so you can load the newest and
apply it again.

The keys are described in [Projects](/concepts/projects/#settings).
