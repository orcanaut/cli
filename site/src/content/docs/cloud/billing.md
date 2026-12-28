---
title: Billing
description: What you spent, the plan, the budget and project budgets. Cloud only.
---

**Organization settings → Billing** shows:

- **Used**: what the organization spent since its credits last renewed, and what running evals, task generation and [analyses of pushed versions](/plans/#what-a-push-costs) hold, against the
  monthly budget that applies, and when the credits renew. On Developer, what your Developer organizations spent
  of this month's credits; the Developer plan cannot buy extra credits, so when they are used up new evals and
  generated tasks are refused until the next month or until the organization moves to Team.
- **The plan**, the credits it includes each month and what it allows: projects, members, eval history, eval tasks, runs per task, evals at a time, and CI and API tokens (every plan has them). An action your plan does not allow is greyed out where you would start it, with the reason. See [What each plan allows](/plans/#what-each-plan-allows).
- **Subscription**: the current plan. On Developer, **Upgrade to Team** lets an admin buy Team; on Team,
  **Manage billing** opens invoices, the payment method and cancellation. See
  [Buy, change or cancel Team](/plans/#buy-change-or-cancel-team). Enterprise has Contact us.
- **Monthly budget (USD)**: admins can lower it
  below the plan's included credits, never raise it above. Members see it. An organization that buys extra
  credits can set it above the included credits; the budget counts the spend at cost.
- **Extra credits** (Team, and Enterprise by agreement): the extra credits since the last renewal, the spend beyond the
  included credits.
- **Eval budgets**: each project's eval budget, or the plan's default, with a link to its settings.
