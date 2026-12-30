---
title: Evals page
description: Start evals; every eval, its live progress, result and report.
---

Find an eval under **Evals**. Use the project switcher, **Status** and **Skill or plugin** to narrow the list.

## Start an eval

1. Choose **Start eval**. If tasks are missing, [add tasks](/cloud/skills/#tasks) first.
2. Check the skill or plugin, version and baseline. A link from a skill may preselect it.
3. For a trial, limit the tasks. Open **More options** for the budget.
4. Review the estimate. Starting reserves credits and charges for use.

## An eval's page

Open the eval from the list or follow the link from `orcanaut eval` or `orcanaut report`. Available actions depend on its state.

- **Running**. Check phases and progress. Use **Reconnect** if the stream drops or **Cancel** to stop.
- **Paused**. Review completed runs and the remaining budget before **Continue**.
- **Failed to finish**. Expand the error and follow the suggested fix.
- **Finished**. Read the Rules score and its change. Open a rule and expand a task under **Runs where the agent followed the rule** if available. For plugins, compare solo and whole-plugin results. [Read a result](/concepts/reports/#in-orcanaut-cloud).

Open **Eval details** for settings, gate limits, phases and timing.
**Run again** starts another paid eval after confirmation using current project settings.

## Accept a serious finding

A serious finding can be meant to be there, for example in a test file. On the eval's **Security** page an admin
chooses **Accept** and gives a reason. The finding stays on the page with who accepted it, when and why.
Agents can then get the version from the [Skill Registry](/cloud/skills/#skill-registry).

- It covers that one finding while its file stays the same. When the file changes, the finding is open again.
- The result of an eval does not change, no run is repeated and nothing is charged.
- **Withdraw** opens it again. Both are in the organization's history.

Members cannot accept a finding, and an [API token](/cloud/api-tokens/) never can, so a CI job cannot approve itself.
