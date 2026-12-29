---
title: Plans and limits
description: Developer, Team and Enterprise; included credits, budgets and what happens when a budget runs out.
---

Each organization has a plan. Check [Billing](/cloud/billing/) for available credits, current reservations and usage. Extract Rules, task verification and evals can spend credits. Use `orcanaut eval db-migrations --dry-run` for an estimate before starting an eval.

Sign in with GitHub and you get a Developer organization. To move it to Team, an admin opens
**Organization settings → Billing → Subscription** and chooses **Upgrade to Team**; the price is shown there
and in the checkout. For Enterprise, [contact us](mailto:info@orcanaut.com?subject=Orcanaut%20Enterprise).

| What | Developer | Team | Enterprise |
|---|---|---|---|
| How to get it | Sign in with GitHub | Buy it in Billing | [Contact us](mailto:info@orcanaut.com?subject=Orcanaut%20Enterprise) |
| How included credits work | Each month | Each month | By agreement |
| Beyond the included credits | No extra credits: new evals wait for the next month, or move to Team | Extra credits by subscription | By agreement: extra credits, your own model API key or your own sandbox infrastructure, set up with you |
| Your own model API key (BYOK) | No | No | On request, set up with you |
| Projects | 1 | Unlimited | Unlimited |
| Members, invitations included | 1 | Up to 20 | Unlimited |
| Eval and report history | 30 days | Unlimited | Unlimited |
| Eval tasks | Written by your own coding agent, without credits; one set in use per skill, a push replaces it | The same, with calibration | As Team |
| Plugin tasks per skill per step | Up to 4 | No plan cap | No plan cap |
| Runs per task | 3 | 3 by default, or your choice | 3 by default, or your choice |
| Runs at once in an eval | 4 | 8 | 8 |
| Sandbox size (default and largest) | 2 vCPU, 4 GB | 8 vCPU, 8 GB | 8 vCPU, 8 GB |
| Evals at a time | 1 | 10 | Unlimited |
| CI and API tokens | Yes | Yes | Yes |
| SSO | No | No | On request, set up with you |
| Audit log, SLA | No | No | Yes |

Included credits renew each month; unused credits do not carry over. On Team, they renew on the day the
subscription does: a plan bought on 4 February renews on 4 March. In a shorter month, it is the last day of that month.
On Developer and Enterprise, they renew on the first day of each month (UTC).

An eval uses the credits of the month in which it starts; one you continue later uses
that month's credits for the rest.

### What a push costs

When rules change, Extract Rules reserves credits for each affected skill. Unused credits are released afterward. Without enough credits, the push still works. Run **Extract Rules again** when credits renew. Check remaining credits before you start an eval.

**Developer credits belong to your GitHub account**, not to an organization: each month's credits
are shared by every Developer organization you founded (deleted ones too), and a GitHub account can
found one Developer organization. The Developer plan cannot buy extra credits: when the month's
credits are used up, new evals are refused until the credits renew on the first of
the next month, or until the organization moves to Team.

**SSO and your own model API key are Enterprise only.** Developer and Team sign in with
GitHub and run on Orcanaut's model access; neither SSO nor your own key is available on them. On
Enterprise both are set up with you on request; [contact us](mailto:info@orcanaut.com?subject=Orcanaut%20Enterprise).

### Buy, change or cancel Team

An admin does all of it in **Organization settings → Billing → Subscription**:

- **Upgrade to Team** opens the checkout, where you enter the card, the billing address and a tax ID. The
  organization is on Team as soon as the payment goes through. You pay for a whole month from the day
  of purchase; the plan then renews on the same day of each month.
- **Manage billing** opens the customer portal with invoices, the payment method and cancellation.
- **Move to Developer** in Change plan cancels the subscription at the end of the paid month. Until then
  everything on Team keeps working.
- After a failed payment the organization stays on Team for 7 days, without extra credits. Pay the invoice in
  Manage billing to keep the plan; otherwise it moves to Developer.

The CLI and the API do not change a plan: `PATCH /v2/orgs/{org}` with another `plan` answers
**HTTP 403** with the code `plan_not_available`. In the API the Developer plan is `plan.name` `free` (its
`plan.title` is `Developer`).

## What each plan allows

The Orcanaut API checks these limits on every request, so they apply the same in Orcanaut Cloud,
the CLI and CI:

| Limit | Developer | Team | Enterprise | What is refused |
|---|---|---|---|---|
| `projects` | 1 | No limit | No limit | Adding a project. Connecting your project to another repository in its settings is allowed |
| `members` | 1 | 20 | No limit | Adding a member. Members who have not signed in yet (pending) count |
| `historyDays` | 30 | All | All | Evals older than 30 days are left out of eval lists; opening one, its report, events or usage is refused; the statistics on Home cover at most 30 days |
| `taskSetsPerSkill` | 1 | No limit | No limit | Nothing: pushed tasks replace the current ones for new evals, once they are verified. Finished evals keep their results |
| `taskCalibration` | No | Yes | Yes | Saving project settings that add or change `taskSets.difficulty` or `taskSets.calibration` (also per skill). |
| `pluginTasksPerSkill` | 4 | No cap | No cap | Developer limits each plugin step to four tasks per skill. Plugins need at least three runs per task on every plan. |
| `runsPerTask` | 3 | Your choice | Your choice | An eval with `runs` other than 3, and project settings that set another `runs`. A Developer eval always runs each task 3 times |
| `runsAtOnce` | 4 | 8 | 8 | Nothing: `run.concurrency` above it is lowered to it |
| `sandboxMax` | 2 vCPU, 4096 MB | 8 vCPU, 8192 MB | 8 vCPU, 8192 MB | Saving project settings whose `environment.resources` asks for more (HTTP 422, see below). Without `environment.resources` every sandbox gets this size (`sandboxDefault`, the same values) |
| `concurrentEvals` | 1 | 10 | No limit | Starting (or continuing) an eval while the organization already has this many queued or running (HTTP 409 `concurrency_limit`, see below). Finished, failed, canceled and paused evals free their place |
| `apiTokens` | Yes | Yes | Yes | Nothing: every plan has CI and API tokens. What a token starts counts toward the limits above and the credits |

**Nothing is taken away.** When a plan's limit is lower than what an organization already has (for
example after moving to Developer), the projects, members, invitations, eval tasks and settings
stay and keep working; only new ones are refused. Evals and reports older than the history are not
deleted: they show again on a plan with longer history.

A refused action answers **HTTP 403** with the code `plan_limit`. The message names the limit and
the plan and links to this page, and on Developer also to the Billing page where an admin upgrades to Team; `details` has the limit's name (the first column above), the
`plan`, what it allows (`allowed`), what the organization has (`used`, where it applies),
`docsUrl` and, on Developer, `billingUrl`:

```json
{
  "error": {
    "code": "plan_limit",
    "message": "acme has 1 project; only 1 project is allowed on the Developer plan. Connect the repository to an existing project in its settings instead. Plans: https://docs.orcanaut.com/plans/#what-each-plan-allows. To upgrade to Team, open Billing: https://cloud.orcanaut.com/acme/settings/billing/subscription",
    "details": { "limit": "projects", "plan": "free", "allowed": 1, "used": 1, "docsUrl": "https://docs.orcanaut.com/plans/#what-each-plan-allows", "billingUrl": "https://cloud.orcanaut.com/acme/settings/billing/subscription" }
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
eval to finish, or cancel one, then start again. Both `eval --dry-run` and `eval resume --dry-run`
check the same limits without reserving a place. A full queue (20 waiting evals) returns
`429 rate_limited`, even for an estimate.

```json
{
  "error": {
    "code": "concurrency_limit",
    "message": "The Developer plan runs one eval at a time. Wait for the running eval to finish (or cancel it), then start again. Plans: https://docs.orcanaut.com/plans/#what-each-plan-allows. To upgrade to Team, open Billing: https://cloud.orcanaut.com/acme/settings/billing/subscription",
    "details": { "limit": "concurrentEvals", "plan": "free", "allowed": 1, "active": 1, "docsUrl": "https://docs.orcanaut.com/plans/#what-each-plan-allows", "billingUrl": "https://cloud.orcanaut.com/acme/settings/billing/subscription" }
  }
}
```

On a paid plan the message says "Your Team plan runs up to 10 evals at a time, and 10 are
queued or running." `GET /v2/orgs/{org}` returns `activeEvals`, the evals queued or running now.

The CLI prints the message and exits with code 3. Orcanaut Cloud greys out an action the plan does not
allow and says why; **Organization settings → Billing** lists what your plan allows. `GET /v2/orgs/{org}` returns
the same limits as `plan.limits`.

## Budgets

Three limits keep spending predictable:

| Budget | Where | What it limits |
|---|---|---|
| **Included credits** | The plan | What the organization can spend each month (on Developer, shared by the founder's Developer organizations) |
| **Budget** | Settings → Billing | An admin can set another monthly limit. Without extra credits it is never above the included credits; with them (Team, and Enterprise by agreement) it can be |
| **Eval budget** | A project's settings (admins) | The most one eval may spend. Without one the plan's default applies |

Before an eval starts, Orcanaut checks that the budget fits into what is left of
the month. Evals and task checks still running count with their whole budget until they finish; finished
ones count with what they actually spent, including canceled and paused ones.

## When a budget runs out

A new eval that does not fit is refused with **HTTP 402**, and nothing is started or
charged:

| Code | Means | What to do |
|---|---|---|
| `budget_exceeded` | Its budget does not fit into what is left of the month | Lower the eval budget or use `--limit`, ask an admin to raise the budget (up to the included credits; above them on Team, which buys extra credits), or wait for the renewal date in the message. Developer cannot buy extra credits: new evals are refused until the credits renew, or until the organization moves to Team |

The CLI exits with code 3 and prints the message, which says what was spent, what is held by
running evals, what is left and when the month renews.
Orcanaut Cloud shows the same.

A running eval is never stopped because the month's credits ran out; it stops only at its own eval budget.
Then it **pauses** and keeps its finished runs, and you can continue it with a new budget (see
[Paused evals](/concepts/evals/#paused-evals)). Continuing is checked like a start: the new budget
must fit into the month (`402`), and the plan must allow it (`403`).
