---
title: The gate
description: The two gate rules (success rate and cost per run), how to set them as JSON, and the CI exit codes.
---

The gate turns an eval into a yes or no for CI. Without it, an eval only shows what was measured
and the eval page says **NO GATE**, and `orcanaut eval --wait` exits with `0`. With it, the eval page shows **YOUR GATE · Passed** or
**Not passed**, the rule that decided, and the exit code of `orcanaut eval --wait`.

## The two rules

| Rule | Key | Unit | Meaning |
|---|---|---|---|
| Success rate | `gate.success.maxDrop` | percentage points | The success rate of the new version may drop by at most this many points. `5` = 5 points (71 % → 66 % is −5 points) |
| Cost per run | `gate.costPerRun.maxIncrease` | percent | The cost of one run of the new version may grow by at most this many percent. `20` = 20 % |

Every gate rate is in percent, never a share: `gate.maxInfraErrorRate: 10`, `gate.floor.successRate: 50`,
`gate.passHatK.maxDrop: 10`, `gate.tokens.maxIncrease: 25`. Before 18 Dec 2026 `maxDrop` was a share
(`0.05`) and the increase key was `maxIncreasePct`; the API now refuses `maxIncreasePct` with the new key named, and
saved settings were converted.

Both compare the new version with the previous one **in the same eval**, task by task, with a 95 %
confidence interval around the difference. Cost per run is what the agent's model calls cost at
Orcanaut's LLM proxy, so it needs no setup.

- **Not passed** when a rule is clearly broken: the whole interval is past the limit (for cost, on at
  least 5 tasks).
- **Passed** when every rule rules out a change past its limit.
- **Inconclusive** when an interval spans a limit: there is not enough data to tell. More tasks or
  more runs per task narrow the interval.

A run that changed protected files is always **Not passed**, and an eval where more than 10 % of the
runs never reached the agent (infrastructure errors) is **invalid**.

## Set it

The gate has no form. Add a `"gate"` block to the project's settings JSON (the project's
**Settings → Settings (JSON)** in Orcanaut Cloud, then **Save new version**):

```json
{
  "gate": {
    "success": { "maxDrop": 5 },
    "costPerRun": { "maxIncrease": 20 }
  }
}
```

Either rule alone is fine, and so is a floor alone (`gate.floor.successRate`). `gate.maxInfraErrorRate`
alone is not a gate: it only says when an eval is invalid. Rules of the organization's settings count too. The API checks the block when you save. An eval records the settings
version it ran with, so changing the gate does not change the result of earlier evals.

## Exit codes in CI

`orcanaut eval --wait` exits with the gate's result:

| Exit code | Means |
|---|---|
| `0` | Passed, or **NO GATE**: the project has no gate rules |
| `1` | Not passed |
| `2` | Inconclusive, or the eval paused (with or without gate rules) |

Other codes are not about the gate: `3` something to fix on your side (settings, sign-in), `4` the
eval was invalid or the infrastructure failed. See [CI](/guides/ci/) and [Exit codes](/reference/cli/#exit-codes).
