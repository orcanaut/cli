---
title: The gate
description: The gate rules (success rate, cost per run and the security check), how to set them as JSON, and the CI exit codes.
---

The gate turns an eval into a yes or no for CI. Without it, an eval only shows what was measured
and the eval page says **NO GATE**, and `orcanaut eval --wait` exits with `0`. With it, the eval page shows **YOUR GATE** with **Success**,
**Fail** or **Inconclusive** and the rule that decided. Its **Details** have the exit code of `orcanaut eval --wait`. The CLI and
the API say PASS where the web app says SUCCESS.

## Success rate and cost per run

| Rule | Key | Unit | Meaning |
|---|---|---|---|
| Success rate | `gate.success.maxDrop` | percentage points | The success rate of the new version may drop by at most this many points. `20` = 20 points (90 % → 70 % is −20 points) |
| Cost per run | `gate.costPerRun.maxIncrease` | percent | The cost of one run of the new version may grow by at most this many percent. `20` = 20 % |

Every gate rate is in percent, never a share: `gate.maxInfraErrorRate: 10`, `gate.floor.successRate: 50`,
`gate.passHatK.maxDrop: 10`, `gate.tokens.maxIncrease: 25`.

Both compare the new version with the previous one **in the same eval**, task by task, with a 95 %
confidence interval around the difference. Cost per run is what the agent's model calls cost at
Orcanaut's LLM proxy, so it needs no setup.

- **Fail** when a rule is clearly broken: the whole interval is past the limit (for cost, on at
  least 5 tasks).
- **Success** when every rule was measured and rules out a change past its limit (for cost and tokens, on at least
  5 tasks).
- **Inconclusive** when an interval spans a limit: there is not enough data to tell. More tasks narrow the interval;
  [from 10 tasks on](/concepts/reports/#how-wide-the-interval-is) more runs per task do too.
- **Inconclusive** also when a rule could not be measured, whatever the other rules say: for example a rule about a
  change without a previous version, or cost and tokens on fewer than 5 tasks. The reasons name the rule.

Only the rules you set count. A skill without a previous version has no hidden limit: set `gate.floor.successRate` to
ask for a least success rate.

### How many tasks a limit needs

A small limit needs many tasks. These numbers are for the best case, when every run of both versions passes; when some
runs fail you need more:

| `gate.success.maxDrop` | Tasks needed |
|---|---|
| `5` | about 75 |
| `10` | 38 |
| `20` | 18 |

Start with `20`: a new pack aims for 20 tasks. For a smaller limit, [add tasks](/guides/write-a-pack-with-your-agent/) first.

With fewer tasks the gate can hardly be **Success**. Orcanaut says so under the project's settings, in the estimate and at the
start of an eval, for example "A 5 point limit needs about 75 tasks even when every run passes. This eval has 6." It is a
warning: the eval starts and the gate decides as before. Add tasks (`packs.target`) or allow a larger drop.

## Rules followed

`review.gate.minConformance` asks for a least share of rules the AI rules check finds followed. The rules check does not run in a
plugin's eval, so there this limit does not count, and the gate's reasons say so. As the only rule of the
project it means **no gate** for a plugin's eval.

## A new serious security finding

Every eval also runs the [security check](/security/#the-security-check) on the files of the new version and of
the previous one. `gate.security` says what a **new serious** finding does:

| Value | Meaning |
|---|---|
| `"fail"` | The gate is **Fail** (exit code `1`), with `security: 3 new serious findings` first in the reasons. This is the default once the project has any other gate rule. It can also be the only rule |
| `"report"` | The finding is only shown |

- A serious finding the previous version also had, a warning or a note never fails the gate.
- Without a previous version every finding is new.
- An admin can [accept a finding](/cloud/evals/#accept-a-serious-finding) with a reason. The gate is then decided again,
  and no run is repeated. A CI job that already ended keeps its exit code.
- When the check did not finish or read only a part of the files, the reasons say so and the other rules decide. If it
  is the only rule, the result is **Inconclusive**.
- In a project without gate rules nothing fails, and the eval page still shows the finding first.

## Broken evals

A run that changed protected files is always **Fail**. An eval is **invalid** (exit code `4`) when more than 10 % of the
runs of either version, the new one or the one it is compared with, ended in an infrastructure error;
`gate.maxInfraErrorRate` sets another limit.

Two more limits are checked only when you set them, under `thresholds.analysis`:

| Key | Effect |
|---|---|
| `minTasks` | With gate rules, fewer tasks with a scored run in both versions make the result **Inconclusive**, also when a rule is broken. Without gate rules it is only a warning |
| `maxArmImbalance` | A larger difference between the versions in the share of runs without an infrastructure error, in percentage points, makes the eval **invalid** |

`thresholds.analysis.maxInfraErrorRate` works as `gate.maxInfraErrorRate`; with both set the lower one applies.

## Set it

In Orcanaut Cloud, open the project's **Settings** and fill the two fields under **Gate**: how many points the success
rate may drop, and by how many percent the cost per run may grow. Leave a field empty for no limit, then **Save**.

Every rule, also those without a field, is in the `"gate"` block of the settings (**All settings as JSON** on the same
page, or [`orcanaut project settings`](/reference/cli/)):

```json
{
  "gate": {
    "success": { "maxDrop": 20 },
    "costPerRun": { "maxIncrease": 20 },
    "security": "fail"
  }
}
```

Any rule alone is fine, and so is a floor alone (`gate.floor.successRate`). `gate.maxInfraErrorRate`
alone is not a gate: it only says when an eval is invalid. Rules of the organization's settings count too. The API checks the block when you save. An eval records the settings
version it ran with, so changing the gate does not change the result of earlier evals.

## Exit codes in CI

`orcanaut eval --wait` exits with the gate's result:

| Exit code | Means |
|---|---|
| `0` | Success, or **NO GATE**: the project has no gate rules |
| `1` | Fail |
| `2` | Inconclusive, or the eval paused (with or without gate rules) |

Other codes are not about the gate: `3` something to fix on your side (settings, sign-in), `4` the
eval was invalid or the infrastructure failed. See [CI](/guides/ci/) and [Exit codes](/reference/cli/#exit-codes).
