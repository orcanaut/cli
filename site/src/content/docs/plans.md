---
title: Plans and limits
description: Developer, Team and Enterprise; included credits, budgets and what happens when a budget runs out.
---

Plans are per **organization**, not per member. Every plan includes **credits**, a dollar amount each month, that pays for the runs of evals and task packs: the model tokens and the agent runs (their sandbox time, at the sandbox provider's
price per vCPU-second and GiB-second), at what they cost in dollars. An eval's cost shows the two as separate lines. Credits
are always a dollar amount, never a separate unit.

**Orcanaut is open on the Developer plan.** Sign in with GitHub and you get a Developer organization.
Team and Enterprise are **coming soon**: until then no organization can move to them.
For Enterprise, [contact us](mailto:info@orcanaut.com?subject=Orcanaut%20Enterprise).

| What | Developer | Team | Enterprise |
|---|---|---|---|
| Availability | Available now | Coming soon | Coming soon |

**Pricing: coming soon.**

| What | Developer | Team | Enterprise |
|---|---|---|---|
| Price and included credits | Free, credits included | Pricing: coming soon | Pricing: coming soon |
| How included credits work | Each month | Each month | By agreement |
| Beyond the included credits | No extra credits: new evals and task packs wait for the next month, or move to Team | Buy extra credits, billed at model cost plus 6 % | By agreement: extra credits at model cost plus 6 %, your own model API key or your own sandbox infrastructure, set up with you |
| Your own model API key (BYOK) | No | No | On request, set up with you |
| Projects | 1 | Unlimited | Unlimited |
| Members, invitations included | 1 | Up to 20 | Unlimited |
| Eval and report history | 30 days | Unlimited | Unlimited |
| Task packs | Generated, 1 per skill, default difficulty | Several, regenerate, difficulty and calibration options | As Team |
| Runs per task | 3 | 3 by default, or your choice | 3 by default, or your choice |
| Runs at once in an eval | 4 | 8 | 8 |
| Sandbox size (default and largest) | 2 vCPU, 4 GB | 8 vCPU, 8 GB | 8 vCPU, 8 GB |
| Evals at a time | 1 | 10 | Unlimited |
| CI and API tokens | Yes | Yes | Yes |
| [Skill Registry for your agents](/cloud/connect-an-agent/) (MCP) | No | Yes | Yes |
| SSO | No | No | On request, set up with you |
| Audit log, SLA | No | No | Yes |

Included credits renew on the first day of each month (UTC); unused credits do not carry over. An eval or a task pack
uses the credits of the month in which it starts; one you continue later uses that month's credits for the rest.

**Extra credits are billed at model cost plus 6 %.** Included credits are used at cost; only the
spend beyond them is billed as extra credits, at what the runs cost plus 6 %, up to the monthly
budget an admin sets. Team buys them through its subscription; on Enterprise they are part of the
agreement. With your own model API key (Enterprise), the model tokens go on your account and carry
no markup. What an eval costs is always shown in dollars, at cost.

**Developer credits belong to your GitHub account**, not to an organization: each month's credits
are shared by every Developer organization you founded (deleted ones too), and a GitHub account can
found one Developer organization. The Developer plan cannot buy extra credits: when the month's
credits are used up, new evals and task packs are refused until the credits renew on the first of
the next month, or until the organization moves to Team.

**SSO and your own model API key are Enterprise only.** Developer and Team sign in with
GitHub and run on Orcanaut's model access; neither SSO nor your own key is available on them. On
Enterprise both are set up with you on request; [contact us](mailto:info@orcanaut.com?subject=Orcanaut%20Enterprise).

Paid plans are not available yet, so a plan cannot be changed in Orcanaut Cloud, the CLI or the
API: `PATCH /v1/orgs/{org}` with another `plan` answers **HTTP 403** with the code
`plan_not_available`. Organizations already on a paid plan keep it. In the API the Developer plan
is `plan.name` `free` (its `plan.title` is `Developer`).

## What each plan allows

The Orcanaut API checks these limits on every request, so they apply the same in Orcanaut Cloud,
the CLI and CI:

| Limit | Developer | Team | Enterprise | What is refused |
|---|---|---|---|---|
| `projects` | 1 | No limit | No limit | Adding a project. Connecting your project to another repository in its settings is allowed |
| `members` | 1 | 20 | No limit | Adding a member. Members who have not signed in yet (pending) count |
| `historyDays` | 30 | All | All | Evals older than 30 days are left out of eval lists; opening one, its report, events or usage is refused; the statistics on Home cover at most 30 days |
| `packsPerSkill` | 1 | No limit | No limit | A new task pack for a skill that has one, on any project. A pack that failed or was canceled does not count |
| `packRegeneration` | No | Yes | Yes | Regenerating a skill's pack |
| `packCalibration` | No | Yes | Yes | Saving project settings that add or change `packs.difficulty` or `packs.calibration` (also per skill). Developer packs are generated with the default difficulty and calibration |
| `runsPerTask` | 3 | Your choice | Your choice | An eval with `runs` other than 3, and project settings that set another `runs`. A Developer eval always runs each task 3 times |
| `runsAtOnce` | 4 | 8 | 8 | Nothing: `run.concurrency` above it is lowered to it |
| `sandboxMax` | 2 vCPU, 4096 MB | 8 vCPU, 8192 MB | 8 vCPU, 8192 MB | Saving project settings whose `environment.resources` asks for more (HTTP 422, see below). Without `environment.resources` every sandbox gets this size (`sandboxDefault`, the same values) |
| `concurrentEvals` | 1 | 10 | No limit | Starting (or continuing) an eval while the organization already has this many queued or running (HTTP 409 `concurrency_limit`, see below). Finished, failed, canceled and paused evals free their place |
| `apiTokens` | Yes | Yes | Yes | Nothing: every plan has CI and API tokens. What a token starts counts toward the limits above and the credits |

**Nothing is taken away.** When a plan's limit is lower than what an organization already has (for
example after moving to Developer), the projects, members, invitations, task packs and settings
stay and keep working; only new ones are refused. Evals and reports older than the history are not
deleted: they show again on a plan with longer history.

A refused action answers **HTTP 403** with the code `plan_limit`. The message names the limit and
the plan and links to this page (on Developer it says that paid plans are coming soon); `details` has the limit's name (the first column above), the
`plan`, what it allows (`allowed`), what the organization has (`used`, where it applies) and
`docsUrl`:

```json
{
  "error": {
    "code": "plan_limit",
    "message": "acme has 1 project; only 1 project is allowed on the Developer plan. Connect the repository to an existing project in its settings instead. Paid plans (Team and Enterprise) are coming soon: https://docs.orcanaut.com/plans/#what-each-plan-allows",
    "details": { "limit": "projects", "plan": "free", "allowed": 1, "used": 1, "docsUrl": "https://docs.orcanaut.com/plans/#what-each-plan-allows" }
  }
}
```

A sandbox size above the plan's largest is a settings error instead: **HTTP 422** with the code
`settings_invalid`, the message names the size asked for, the plan's largest and (on Developer) this
page, and `details` has `limit: "sandboxMax"`, the `plan` and `allowed` (`{ cpus, memoryMb }`, the sandbox size in MB as the API reports it; settings write `memory` in GB).
Settings saved on a larger plan keep working; their sandboxes run at the plan's largest size.

### Evals at a time

An eval holds one of the plan's places while it is queued or running; when it finishes, fails, is
canceled or pauses (its budget ran out), the place is free again. Starting or continuing an eval
while all places are taken answers **HTTP 409** with the code `concurrency_limit`, and nothing is
started or charged. Two starts at the same moment cannot both take the last place. Wait for an
eval to finish, or cancel one, then start again; an estimate (`--dry-run`) is not refused.

```json
{
  "error": {
    "code": "concurrency_limit",
    "message": "The Developer plan runs one eval at a time. Wait for the running eval to finish (or cancel it), then start again. Paid plans (Team and Enterprise) are coming soon: https://docs.orcanaut.com/plans/#what-each-plan-allows",
    "details": { "limit": "concurrentEvals", "plan": "free", "allowed": 1, "active": 1, "docsUrl": "https://docs.orcanaut.com/plans/#what-each-plan-allows" }
  }
}
```

On a paid plan the message says "Your Team plan runs up to 10 evals at a time, and 10 are
queued or running." `GET /v1/orgs/{org}` returns `activeEvals`, the evals queued or running now.

The CLI prints the message and exits with code 3. Orcanaut Cloud greys out an action the plan does not
allow and says why; **Settings → Billing** lists what your plan allows. `GET /v1/orgs/{org}` returns
the same limits as `plan.limits`.

## Budgets

Three limits keep spending predictable:

| Budget | Where | What it limits |
|---|---|---|
| **Included credits** | The plan | What the organization can spend each month (on Developer, shared by the founder's Developer organizations) |
| **Budget** | Settings → Billing | An admin can set another monthly limit. Without extra credits it is never above the included credits; with them (Team, and Enterprise by agreement) it can be |
| **Eval budget** | A project's settings | The most one eval may spend; required before the first eval |

Before an eval or a task pack starts, Orcanaut checks that its budget fits into what is left of
the month. Evals and packs still running count with their whole budget until they finish; finished
ones count with what they actually spent, including canceled and paused ones.

## When a budget runs out

A new eval or pack that does not fit is refused with **HTTP 402**, and nothing is started or
charged:

| Code | Means | What to do |
|---|---|---|
| `budget_required` | The project has no eval budget | Set one in the project's settings, or `orcanaut project settings set evalBudget 5` |
| `budget_exceeded` | Its budget does not fit into what is left of the month | Lower the eval budget or use `--limit`, ask an admin to raise the budget up to the plan's included credits, or wait for the renewal date in the message. Developer cannot buy extra credits: new evals and packs are refused until the credits renew, or until the organization moves to Team |

The CLI exits with code 3 and prints the message, which says what was spent, what is held by
running evals, what is left and when the month renews.
Orcanaut Cloud shows the same.

A running eval is never stopped because the month's credits ran out; it stops only at its own eval budget.
Then it **pauses** and keeps its finished runs, and you can continue it with a new budget (see
[Paused evals](/concepts/evals/#paused-evals)). Continuing is checked like a start: the new budget
must fit into the month (`402`), and the plan must allow it (`403`).
