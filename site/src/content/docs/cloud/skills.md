---
title: Skills page
description: Skills, their versions, rules and eval tasks.
---

Open **Instructions → Skills** or **Plugins**. Filter by project in the top bar.

## A skill's page

Open a skill for its latest version, **Changes since** and **Files**. Use **Settings** for its project.

Three boxes show where the skill stands:

- **Latest eval**: the versions it compared and its [Rules score](/concepts/reports/#the-rules-score) with the change and the [gate](/concepts/gate/) badge. Use **Last completed** when available or **All evals** for history. For a first run, follow [Start an eval](/cloud/evals/#start-an-eval).
- **Tasks**: how many there are, and **All tasks**, where you add more. When new tasks fail their check, evals stay
  on the current ones.
- **Versions**: how many there are, and **All versions**.

Below them are the rules of the newest version, for example **Rules in v4**. After an eval of that version they are in two lists:

- **Tested**: how often each rule was kept in the last version with a result and in the newest one. The lowest result comes
  first. The link opens the eval the numbers come from. Click **RULE** or a version above the list to sort by it, and click again to turn the order round.
- **Not tested**: the rules without a result, and why. They are not in the score.

Before the first eval there is one list. Open a rule for its ID, source and earlier versions.

| Result | It means |
|---|---|
| **Better**, **Worse** | The change is [proven](/concepts/reports/#when-a-change-is-proven) |
| **No clear change** | The eval did not prove a change |
| **Did not come up in any run** | No run of the eval had to do with the rule |
| **Told in every task** | The text of each task says the rule itself, so keeping it shows nothing of the skill |
| **No task** | No task tests the rule |
| **Cannot be checked** | No task can check it |
| **No task** | Only in evals from before 31 December 2026: no task was written for the rule |
| **Cannot be checked** | Nothing in a run can show whether the rule was kept |
