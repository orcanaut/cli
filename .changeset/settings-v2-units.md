---
"@orcanaut/cli": minor
---

Project settings schema v2: no key carries a unit in its name. `orcanaut project settings set evalBudget 5` (was `evalBudgetUsd`), `packs.budget` and `review.budget` (USD), `environment.resources.memory` in GB (was `memoryMb`), and every gate rule in percent (`gate.success.maxDrop 5` for 5 points, `gate.costPerRun.maxIncrease 20` for +20 %). `settings get` prints numbers with their unit ($5, 8 GB, 20 %, 5 points). The old keys are refused with the new key named, offline in `settings validate` too. `orcanaut eval resume --budget` sends `budget`. The bundled schema is https://docs.orcanaut.com/schemas/project-settings-v2.json; v1 stays published. Needs Orcanaut Cloud with settings v2 (live since 18 Dec 2026).
