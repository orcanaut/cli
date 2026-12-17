---
title: Plans and limits
description: Free, Individual, Team and Enterprise; included usage, budgets and what happens when a budget runs out.
---

Plans are per **organization**, not per member. Every plan includes usage: the runs of evals and
task packs (the agent's model tokens and sandbox time). A paid subscription includes usage up to 50%
of its price.

|  | Free | Individual | Team | Enterprise |
|---|---|---|---|---|
| Price | $0 | $20 / month | $100 / month per organization | From $1,000 / month, by scope |
| Usage included per month | $5, per GitHub account | Up to $10 | Up to $50 | By agreement |
| Beyond the included usage | Evals stop until next month | Buy more credits, or use your own Anthropic key | Buy more credits, or use your own Anthropic key | Your own key, your own sandbox infrastructure or VPC |
| Your own Anthropic key | No | Yes | Yes | Yes |
| Projects | 1 | Unlimited | Unlimited | Unlimited |
| Members | 1 | 1 | Up to 20 | Unlimited |
| Eval and report history | 30 days | Unlimited | Unlimited | Unlimited |
| Task packs | Generated, 1 per skill | Several, regenerate, difficulty calibration | As Individual | As Individual |
| Runs per task | 3 | More, if you choose | More, if you choose | More, if you choose |
| Evals at once | 1 | 2 | More | By agreement |
| CI and API tokens | No | Yes | Yes | Yes |
| SSO, audit log, SLA | No | No | No | Yes |

Prices are in US dollars, excluding tax.

**Free usage belongs to your GitHub account**, not to an organization: the $5 a month are shared by
every Free organization you founded, and a GitHub account can found one Free organization.

Included usage renews on the first day of each month; unused usage does not carry over.

To move to a paid plan, write to [info@orcanaut.com](mailto:info@orcanaut.com?subject=Orcanaut%20plan).

## Budgets

Three limits keep spending predictable:

| Budget | Where | What it limits |
|---|---|---|
| **Included usage** | The plan | What the organization can spend per month |
| **Monthly budget** | Settings → Billing | An admin can set a lower monthly limit; never above the included usage |
| **Eval budget** | A project's settings | The most one eval may spend; required before the first eval |

Before an eval or a task pack starts, Orcanaut checks that its budget fits into what is left of
the month. Evals and packs still running count with their whole budget until they finish; finished
ones count with what they actually spent, including canceled ones.

## When a budget runs out

A new eval or pack that does not fit is refused with **HTTP 402**, and nothing is started or
charged:

| Code | Means | What to do |
|---|---|---|
| `budget_required` | The project has no eval budget | Set one in the project's settings, or `orcanaut project settings set evalBudgetUsd 20` |
| `budget_exceeded` | Its budget does not fit into the month | Wait for the renewal date in the message, lower the eval budget or use `--limit`, ask an admin to raise the monthly budget up to the plan's included usage, or move to a larger plan |

The CLI exits with code 3 and prints the message, which says what was spent, what is held by
running evals and when the month renews. The web app shows the same.

A running eval is never stopped because the month ran out; it stops only at its own eval budget.
