---
"@orcanaut/cli": minor
---

Project settings keys were renamed so that no key carries a unit in its name: `orcanaut project settings set evalBudget 5` (was `evalBudgetUsd`), `packs.budget` and `review.budget` (USD, were `budgetUsd`), `environment.resources.memory` in GB (was `memoryMb`), and every gate rule in percent (`gate.success.maxDrop 5` for 5 points, `gate.costPerRun.maxIncrease 20` for +20 %, was `maxIncreasePct`). `settings get` prints numbers with their unit ($5, 8 GB, 20 %, 5 points). Unknown keys are rejected, and an old key is refused with the new key named, offline in `settings validate` too. `orcanaut eval resume --budget` sends `budget`. The bundled schema is https://docs.orcanaut.com/schemas/project-settings-v1.json.
