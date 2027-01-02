# @orcanaut/cli

## 0.94.5

### Patch Changes

- b116533: `orcanaut report` now explains when a skill failed to load after the agent was told to use it. It only suggests checking the description when the agent chose the skills itself.

## 0.94.4

### Patch Changes

- 228097a: `orcanaut report --skill` counts changed and removed rules for the selected skill only.

## 0.94.3

### Patch Changes

- 8070342: `orcanaut report --skill` shows the selected skill's previous score and runs when the new version has no clear result.

## 0.94.2

### Patch Changes

- af25619: Show all clear runs without the skill, keep previous rule results when the new version has none, and preserve the direction of small score changes.

## 0.94.1

### Patch Changes

- 8a3c88b: Show only the percentage of runs that kept each rule without the skill in text reports.

## 0.94.0

### Minor Changes

- a0265ba: `orcanaut skill rules` prints a list of more than 20 rules by topic where Orcanaut Cloud gives the rules one. Shorter lists, and lists without topics, look as before.

### Patch Changes

- 22c5e84: `orcanaut report` says how many runs of each version used the skill under test, and leaves out a part of a run's time it has no time for instead of showing "n/a". It also names the agent harness beside its version (Codex or Claude Code), in every report.

## 0.93.0

### Minor Changes

- 1472b1c: `orcanaut push` says when a skill is too large to read, instead of a link to Extract Rules that never comes, and how many documents were not read because nothing in the skill names them. `orcanaut skill rules` says when Extract Rules reached its cost limit for a skill. Docs: an eval runs on the commit its tasks were made on.

## 0.92.0

### Minor Changes

- 1ddef9f: `orcanaut report` shows the change of cost, time and steps per run as the plain change between the two numbers beside it, and writes small amounts with as many decimals as they need. Breaking for `--json`: a report has the numbers in `metrics` (`costPerRun`, `timePerRun`, `stepsPerRun`, `tokensPerRun`, each `previous`, `new` and `change`). `time.effect`, `cost.effect`, `tokens.effect` and `conclusion.alsoProven` are gone, and the `change` of `costPerRun` and `timePerRun` of a plugin's skill is a number in percent.

## 0.91.0

### Minor Changes

- 6875476: `orcanaut eval resume <id> --skip-without-skill` continues an eval without the runs without the skill.

## 0.90.1

### Patch Changes

- f28805c: New generated tasks are a title and a description, without acceptance criteria. `tasks show` goes on printing the criteria of a task that has them.

## 0.90.0

### Minor Changes

- 0786c6e: The Rules score of a version counts every rule tested in it, new rules too, and its change is the score of the new version minus the score of the previous one. The limit for the Rules score reads this change, so a new rule that the agent often breaks can turn the gate to FAIL. `report`, `status` and `eval --wait` show `New and changed rules: 56%, 5 rules` in the place of the new rules, and every rule with a result in both versions has its change. **Breaking** for `--json`: in `result`, `newRules` is now `newAndChanged` (`kept`, `tested`) and `rules.compared` and `rules.notCompared` are gone; in a report's `result`, `newAndChanged` replaces `newRules`, `groups` is new, and `compared`, `notCompared` and `clearTasks` are gone.

## 0.89.0

### Minor Changes

- d53e94a: `report` counts the rules the new version changed and removed in one line under the new rules: `Changed rules: 2, removed rules: 2`. It counts them tested or not, and leaves out a kind that does not exist. `--json` did not change.

## 0.88.0

### Minor Changes

- 09b6502: `report` names the rules the new version added under the score, three at most and the worst first: `New rules in v2: 3`, then `8% (2 of 24)` and the rule's words for each. They take the place of the one share for all of them, "New rules in v2: 36%". "5, 3 tested" means that two have no result. `status`, `eval --wait` and `push --wait` say only how many were tested. `--json` did not change.

## 0.87.0

### Minor Changes

- e89b90b: `report`, `status` and `eval --wait` say how the rules only the new version has are kept: `New rules in v2: 36%`. The line with every other tested rule is gone, because its two numbers could not be compared. With `--json`, `result.newRules` (`kept`, `tested`) takes the place of `result.other`.

## 0.86.0

### Minor Changes

- 4821f0d: `orcanaut report` names the tasks marked **NO CHANGES**: the agent changed no file in at least half of the runs of both versions, so the work may already be done. It is information only. In `--json` such a task has `noChanges: true`, and `taskTitles` has the titles of the tasks. Reused tasks are named by their titles too.

## 0.85.0

### Minor Changes

- 75b84a5: The Rules score and its change now count the same rules, those tested in both versions. `report`, `status` and `eval --wait` show the rest in a line below: `Other tested rules: 85% → 63%`. With `--json`, `result.score` counts the compared rules and `result.other` has the others. In a report, `result.new` and `result.previous` count the compared rules too.

## 0.84.0

### Minor Changes

- 5c88e15: **Breaking:** AI Skill Review is gone from the text of `orcanaut report` and from `--json`, also for evals finished before. The report has **What changed in the skill** instead: each changed line that touches a rule, with the rule and how often the previous and the new version kept it (`skillChanges` in the JSON). `aiSkillReview`, `aiReview` and `aiReviewSkipped` are gone, and the estimate has `listChangesUsd` instead of `reviewUsd`.

## 0.83.0

### Minor Changes

- d1311d3: When the budget for the runs without the skill ran out, `eval --wait`, `status --eval` and `report` say how many were made ("6 of 10 tasks, its budget ran out after 19 of 30 runs").

## 0.82.0

### Minor Changes

- 92e1e54: Task implementation quality is gone. Evals no longer make it, so they no longer pay for it. AI Skill Review stays and says why the score changed. **Breaking:** `orcanaut report` does not print it, `--json` has no `aiSkillReview.quality`, `aiSkillReview.qualitySkipped` and no `reviewBasis` in an estimate, and the project setting `aiSkillReview` is removed.

## 0.81.0

### Minor Changes

- f24a01f: `orcanaut eval --skip-without-skill` starts an eval of two versions without the runs without the skill, and `--dry-run` says what that saves. `orcanaut report` says what the skill does for a rule: `without skill 17%, SKILL HELPS`, `KEPT ANYWAY` or `MOSTLY BROKEN` (`skillEffect` in `--json`).

## 0.80.0

### Minor Changes

- e7d39b5: Nothing is said any more of rules without a task: an eval reads every run for every rule. **Breaking:** `push` and `tasks generate --wait` do not print them, and `--json` has no `withoutTask`, `ruleLinks`, `rules`, `aiRules`, `weakChecks` and `ruleChecks` of tasks.

## 0.79.0

### Minor Changes

- 7cf4457: A report names one more reason why a rule was not tested: **Told in every task**. The text of each task says the rule itself, so no run is read for it.

## 0.78.1

### Patch Changes

- 7d32e2e: `orcanaut report` says how many times each version was better in words, calls the runs without the skill by that name and no longer prints the hash of the environment (it stays in `--json`). With `--limit` the tasks for the rules you changed run first.

## 0.78.0

### Minor Changes

- 295c90b: **Breaking:** a skill has one list of tasks, and generation runs add to it. The CLI no longer speaks of task sets.
  
  - `orcanaut tasks list <skill>` prints the tasks by title, with the ID that `tasks show`, `tasks archive` and `eval --tasks` take. `--archived` prints the archived ones. It listed task sets before and took `--skill`. `--json` is now a list of tasks.
  - New: `orcanaut tasks runs <skill>` prints the generation runs with their state, tasks added, cost, start, and the ID that `tasks cancel` and `tasks resume` take.
  - `orcanaut tasks show <task> --skill <skill>` prints one task. It took `--task` before. Without a task it is gone: use `tasks list` and `tasks runs`.
  - An eval says `reused tasks` instead of `reused task set 5`.

## 0.77.0

### Minor Changes

- f3818c9: `orcanaut report` says that a rule did not come up in any run. Evals now read every run for all rules of the version, whatever its task was written for. Older evals keep their numbers and reasons.

## 0.76.0

### Minor Changes

- 13f206b: **Breaking:** `orcanaut tasks push`, `pull`, `validate` and `spec` are gone, and with them the format of `tasks.yaml`. Tasks come only from Orcanaut's generator: use **Add tasks** in the web app or `orcanaut tasks generate <skill>`, and `orcanaut tasks archive` for the ones you do not want. The tasks you pushed before stay in use. Older versions of the CLI cannot push tasks any more either.

## 0.75.0

### Minor Changes

- aef3b45: **Breaking:** `orcanaut tasks instructions` is gone. Tasks come only from Orcanaut's generator: use **Add tasks** in the web app or `orcanaut tasks generate <skill>`. The tasks you have, also those you once pushed, stay in use.

## 0.74.0

### Minor Changes

- 9446514: `orcanaut tasks archive <task...> --skill <skill>` takes tasks out of use and `orcanaut tasks restore` puts them back. Earlier evals keep them and nothing is deleted; `orcanaut tasks show` lists the archived ones. `orcanaut eval <skill> --tasks <a,b>` runs exactly the tasks you name, also with `--dry-run`.

## 0.73.0

### Minor Changes

- b741565: `orcanaut tasks show` lists the tasks by title, with the ID that `--task` takes beside it. The check result is printed only for tasks that did not pass; difficulty is in `orcanaut tasks show <skill> --task <id>`. `--json` is unchanged.

## 0.72.0

### Minor Changes

- 370e6e6: **Breaking:** nothing decides an eval as a whole any more, so `--json` of `orcanaut eval`, `orcanaut status` and `orcanaut report` has no `verdict`. An eval that paused or could not be measured has `stopped` with its `reasons`; a report has `thresholds`, `skillUse` and `stopped` in its place. The Gate and the exit codes stay as they are. Older versions of the CLI do not say why an eval stopped; update to this one.

## 0.71.0

### Minor Changes

- c96ee5e: `orcanaut report` prints AI Skill Review before the rules and Task implementation quality after them, as the page of an eval does. A criterion in which no pair of runs differs says "no difference".

## 0.70.0

### Minor Changes

- 1efab7e: `orcanaut report` shows the new AI Skill Review: how many rules the change of the skill broke or helped, which change of its text touches them, and in how many pairs of runs each version was better by criterion. Evals from before 30 December 2026 keep their earlier review.
  
  **Breaking:** the project setting `aiReview` is now `aiSkillReview`, and it turns off only the part Task implementation quality. A project that turned it off stays without it. New reports in `--json` have `aiSkillReview` instead of `aiReview`, and an eval's usage in the API names the line `aiSkillReview`. The first version of a skill has no AI Skill Review.

## 0.69.0

### Minor Changes

- 763549d: **Breaking:** no rule is required any more; every rule a task tested counts the same in the Rules score. The API refuses `gate.requiredRules` in a project's settings, and its endpoints for the settings of a skill are gone. `orcanaut tasks spec` no longer mentions required rules, and a push is not refused because of one.

### Patch Changes

- 763549d: `tasks spec` says it: in a run that changed no file, a check that only forbids does not count.
  
  The Skill Registry offers the newest version without a serious finding, so `registryStatus` in `--json` has no `policy` any more.

## 0.68.0

### Minor Changes

- 0cb4e1e: AI Review is now called **AI Skill Review**, in what the commands print and in the docs.
  
  **Breaking for scripts that read the text:** the heading in `orcanaut report`, the row in the estimate of a plugin's eval and the sentences about a paused eval have the new name. `--json` and the setting `aiReview` stay the same.

## 0.67.0

### Minor Changes

- 1d6572c: **Breaking:** an eval has no overall PASS, FAIL or INCONCLUSIVE any more. `orcanaut eval --wait`, `status`, `report` and `push` show the Rules score of both versions and its change in points, the same numbers as the web, and whether the change is proven.
  
  - `eval --wait` exits with 0 when the eval finished, whatever it found. It exits with 4 when the eval could not measure, paused, was canceled or ended in an error. Exit codes 1 and 2 no longer come from an eval, so a CI job that relied on them no longer fails on a worse score.
  - The limits of the project are one line, **Gate**, with PASS or FAIL and each limit under it. They inform and stop nothing. The limit of the Rules score is `gate.rulesScore.maxDropPoints`, in points.
  - In `--json`, read `result` of an eval instead of `verdict`.
  - Removed: `eval --gate`, `skill settings` and `tasks push --calibrate`.
  - `status` shows the progress of a finished eval, and an eval paused in the AI Review shows its Rules score.

## 0.66.0

### Minor Changes

- 6b142ce: `orcanaut tasks generate <skill>` makes eval tasks from your skill and its connected repository. Choose how many with `--count` and how hard with `--complexity`. The estimate is shown before the start, at the limit the set pauses, and `orcanaut tasks resume <id>` goes on. The commands for tasks your own agent writes work as before, but the help no longer lists them.

## 0.65.1

### Patch Changes

- dbd6cfe: The estimate names what Verify and the AI Review cost, and says when a price is a guess because it comes from another model or from other skills. A phase whose cost was not final when it ended is printed once more at the end of the eval. `orcanaut tasks show` leaves out a review nobody made.
- e9a4607: When the eval budget does not cover the runs without the skill, the estimate names a budget that does.

## 0.65.0

### Minor Changes

- cc46d56: A paused or failed eval, and paused tasks, can be continued for 29 days after they stopped. `orcanaut status --eval <id>` and `orcanaut tasks show` say until when.

## 0.64.1

### Patch Changes

- b29ee95: `orcanaut report` prints the differences of an AI Review without an empty line when the review has no summary sentence.

## 0.64.0

### Minor Changes

- 6db5929: `orcanaut push` and `orcanaut validate` warn about how Claude Code starts a skill: a skill that cannot be started by name (`user-invocable: false`), one the agent never picks itself (`disable-model-invocation: true`), and a dollar sign right before a number, as in a price or an `awk` command, which Claude Code replaces by a word of the request. A warning never stops a push.
- 1067c28: How many runs of an eval go at the same time is fixed by the plan: 2 on Developer, 6 on Team and Enterprise.
  
  **Breaking:** the project setting `run.concurrency` is gone. A stored one is not read, `orcanaut project settings get` no longer shows it, and the API refuses to save it.

### Patch Changes

- fc616f1: `orcanaut report` names the days the reused runs were made: the first and the last one.

## 0.63.0

### Minor Changes

- 7779a8e: AI now reads the runs of every eval for the rules no check can read (Check Rules Adherence). No project setting turns it off.
  
  **Breaking:** `orcanaut project settings get` no longer shows `review.checkRulesAdherence`, and the API refuses to save it. In a project that had it off, evals read these rules from now on: they cost more, and the results count in the Rules score and the gate.
- d35559a: A security finding decides nothing in an eval any more. `orcanaut eval --wait` and `orcanaut report` still print what the security check found; the result and the exit code do not depend on it.
  
  **Breaking:** the project setting `gate.security` is gone. A stored one is not read, and the API refuses to save it. `security.gate` is no longer in `orcanaut report --json`.

## 0.62.0

### Minor Changes

- 2d7744d: The AI Review in `orcanaut report` and after `orcanaut eval --wait` tells apart the pairs with no difference, the pairs where AI cannot tell because its two answers disagree, and the pairs that were not compared. It also says how the runs ended and why a pair was not compared.
  
  **Breaking:** in `--json`, `ties` of the AI Review no longer counts the pairs where the two answers disagree. They are in `cannotTell`, and such a pair says `cannot tell` instead of `tie`. Evals from before 30 December 2026 stay as they were.

## 0.61.0

### Minor Changes

- d260cc7: Project settings have fewer keys. Orcanaut now uses fixed values for the tasks to aim for (20), calibration (2 runs), the infrastructure errors an eval may have (10%), the tasks AI Review compares (20) and its own model.
  
  **Breaking:** `orcanaut project settings get` no longer shows `taskSets`, `llm`, `review.limit`, `thresholds.analysis`, `gate.maxInfraErrorRate`, `gate.minSkillUsageTasks` and `gate.cost`, and the API refuses to save them. `orcanaut tasks instructions` aims for 20 tasks unless you pass `--target`; its `--project` option is removed. A first eval no longer imports tasks from a folder of the repository: push them with `orcanaut tasks push`.

## 0.60.0

### Minor Changes

- 8e6b161: - `orcanaut skill rules` marks a rule UNSURE when it may ask for something else than the skill, and says why and which sentence it proposes. INCOMPLETE also names the rules that were not compared with the skill.

## 0.59.0

### Minor Changes

- 7e84dcf: - New: `orcanaut skill rules <skill>` prints the rules of a version with their places, what changed, what the list may lack and the files that were not read.
  - `orcanaut push --wait` says when the rule list is INCOMPLETE, when no rules were found, and which files were NOT READ. `--json` has `rules.incomplete` and `rules.filesNotRead`.

## 0.58.0

### Minor Changes

- 14a5dec: Boundary tasks no longer exist. `orcanaut tasks validate` and `orcanaut tasks push` refuse a task folder with `boundary/`: delete the folder, and for a plugin take `boundary` out of `parts` in `tasks.yaml`. `orcanaut tasks instructions` no longer asks for them, and stops for a version without rules.
  
  `orcanaut eval` and `orcanaut report` no longer show their price or the rows "Used when it should" and "Used when it should not".

## 0.57.0

### Minor Changes

- dd019b2: Orcanaut no longer guesses the rules of a skill. A version keeps the rules of the version before it when its rule files are the same. Otherwise it has none until Extract Rules is done.
  
  - `orcanaut push` says when a version has no rules, and `--wait` says why.
  - Breaking change. In `push --wait --json`, `extractRules.rules.source` is never `estimate`. New: `extractRules.noRules` with the reason, and `rules.unread` with the skills of a plugin that could not be read.

## 0.56.0

### Minor Changes

- febb9c8: The CLI no longer changes project settings. An admin changes them on the web, in Project settings.
  
  **Breaking:** `orcanaut project settings set`, `unset` and `validate` are removed. That includes setting the eval budget (`set evalBudget`). `orcanaut project settings get` still shows the settings, and `orcanaut skill settings` still sets a skill's required rules.

## 0.55.0

### Minor Changes

- f5cc2d8: What finds a skill's rules after a push is called Extract Rules everywhere. This version is needed for Orcanaut Cloud from 29 December 2026.
  
  - `orcanaut push` prints `Extract Rules:` instead of `Analysis:`.
  - Breaking change. In `--json`, `push` has `extractRules` instead of `analysis`, and an eval has `waitsForExtractRules` instead of `waitsForAnalysis`.
  - Breaking change. The project setting `findRules` is now `extractRules`. Saved settings were converted; change the key in your own settings file.

## 0.54.0

### Minor Changes

- 13fdf0e: `tasks.yaml` no longer defines rules, it only refers to the version's rules. `tasks push` names every rule that differs (`rules_mismatch`) and prints the version's rules. `tasks instructions` stops when the version has no rules yet. The fields `quote`, `testable`, `reason`, `removed`, `change` and `from` of a rule in `tasks.yaml` are gone from the format.

## 0.53.0

### Minor Changes

- be21a35: `orcanaut push` checks only the Agent Skills specification. It no longer warns about likely secrets and serious security findings, and `--json` has no `secrets` and `fileCheck`. An eval still reports them.

## 0.52.0

### Minor Changes

- 14862fd: `orcanaut push` sends the name of the folder, so Orcanaut checks it against the skill's `name` too, not only the CLI. Older versions of the CLI can no longer push a skill or plugin.
- 76c3630: `orcanaut validate <folder> --kind skill|plugin` checks a skill or plugin against the Agent Skills specification, as `push` does, without uploading it. It needs a sign-in. Errors end with exit code 1, warnings alone with 0.

## 0.51.2

### Patch Changes

- b04fb02: `orcanaut tasks spec` says when a check in `when` needs `mode: some`: over several files or lines each one has to match, unless one is enough.

## 0.51.1

### Patch Changes

- e46e5d7: `orcanaut report` no longer lists the rule checks AI disagrees with. AI no longer reads runs for rules a check decides, and older reports do not show the list either.

## 0.51.0

### Minor Changes

- 9685fe8: `orcanaut push` says when Find Rules after a push is off for the project, and where to start it. The settings schema knows the switch, `findRules`.
  The settings check no longer takes `review: false`, `review.enabled` and `review.compareSolutions`: use `aiReview: false` to turn the AI Review off.

### Patch Changes

- a900cb1: `orcanaut report` says when AI did not read a rule because the task no longer matches it.

## 0.50.0

### Minor Changes

- 3501267: `orcanaut report` names the rule checks AI disagrees with. AI reads up to 10 runs of an eval against rules a check already decided. It is a hint that a check may be wrong, and it never counts.
- 8e7b3c3: `orcanaut project settings validate --offline` knows `aiReview`, the switch of the AI Review, and refuses `review.model`, which the API no longer takes.
- 0a4c08b: `orcanaut tasks validate` and `orcanaut tasks push` say what to add to a check that only forbids: when the rule applies. A refused `ai: true` says why and what to change. `orcanaut tasks instructions` shows a rule whose kind changed since the version before, as `[testable: yes → trajectory]`.
- e07238b: `orcanaut report` shows the AI Review by criterion, with the new criterion "Follows the skill", and the differences and the caveat of its summary.
- b77c67b: `orcanaut report` says how many runs of a rule timed out, per version. A run that reaches its time limit gives no result for its rules; the counting stays as it was.
- dc7ed9c: `orcanaut report`: when AI read a run twice and the two readings differ, it prints what each one said with its lines.

### Patch Changes

- 1593058: `orcanaut report` says when AI did not read a run because its environment failed.
- 711e7d6: `orcanaut report` says why AI did not read a rule with over 2,000 characters.

## 0.49.0

### Minor Changes

- 7e00aab: `orcanaut tasks generate` is gone: Orcanaut does not make tasks for now, your coding agent writes them (`orcanaut tasks instructions`, then `orcanaut tasks push`). An eval of a skill without tasks is refused and says how to add them.
- 2873edb: `orcanaut report` counts the rule checks in runs a rule does not apply to: the agent did work, and nothing in it is what the check reads. They count neither as kept nor as broken. A run that changed no file still counts as not kept.

## 0.48.0

### Minor Changes

- c054732: An eval has one budget. `review.budget` and `review.maxTokens` are no longer project settings, and a settings file with them is refused. When the eval budget runs out while AI reads or compares the runs, the eval pauses. Resume it to go on from there.

## 0.47.0

### Minor Changes

- 390db3a: Rules no check can read now count in the Rules score. AI reads the runs for them and must name the lines its answer rests on. `orcanaut report` marks such a rule "by AI" and prints those lines. A required rule can be one of them. Reports from before keep their score and still say "by AI, not counted".

## 0.46.0

### Minor Changes

- 53ef421: Rule checks in `task.yaml` can read which files a run changed (`only`, `dependencies: unchanged`) and can be put together: `any`, `none`, and `when` with `then`. `orcanaut tasks spec` shows each with an example.

## 0.45.0

### Minor Changes

- 4dd4258: Rule checks in `task.yaml` can read how the agent worked (`step`): the commands it ran, files it read or changed, questions, and its final message, with how often, the order, and how a command ended. `orcanaut tasks spec` shows each with an example. Step checks in `tasks.yaml` work as before.
- 7711c6f: `orcanaut tasks validate` and `orcanaut tasks push` warn about rule checks that prove little: they pass when the agent changes nothing, only say what must not be there, found nothing to read, or passed in every run without the skill. A check that can never pass fails validation. With `--json` they are in `rulesCheck.checks` and `tasks[].weakChecks`.

### Patch Changes

- 02cbc5b: The README links to our Discord for questions and feedback.

## 0.44.0

### Minor Changes

- 4e01eb6: Rule checks in `task.yaml` can read more than added lines: values in a JSON, YAML or XML file (`at`), every line of the finished file or removed lines (`in`), whether a file exists or changed (`file`), and regular expressions (`op: matches`). `orcanaut tasks spec` shows each with an example. Existing checks work as before.
- 1c6b153: An eval has four phases: Prepare, Execute, Verify and Verdict. The phase Run agents is now Execute, and making the tasks is part of Prepare. The same in `--json`: `phases[].id` is `prepare`, `execute`, `verify` or `verdict`, not `taskSet` or `run`, and `progress.phase` is `execute`, not `run`. The estimate has Verify's part apart from the AI Review (`verifyUsd`).

## 0.43.3

### Patch Changes

- 0661ae6: `tasks instructions` shows the skill's own words under each rule. `report` says "cannot tell", the same word as the web, where a review could not decide about a rule.

## 0.43.2

### Patch Changes

- 98f0dad: `report`, `eval` and the settings schema write the name of the review one way: AI Review.

## 0.43.1

### Patch Changes

- 9c14912: `orcanaut tasks instructions` no longer tells your agent to keep a stored rule list that is empty. It asks for the version's rules instead, and names the withdrawn rule ids that cannot be used again.

## 0.43.0

### Minor Changes

- 4076fff: `push` prints serious security findings in the uploaded files; the exit code stays 0. `report` marks a rule that sends the agent to such a file, and the AI review names lines that are new in the skill.

## 0.42.0

### Minor Changes

- 8281f53: `tasks push` names the rules it archived instead of removing: a rule with eval results is never deleted. `eval cancel` on a paused eval points to its partial report, and `status` and `report` show it without a verdict.

## 0.41.0

### Minor Changes

- bc9faaa: A skill's eval tasks can have boundary tasks in `boundary/<task>/`, where the agent chooses by itself whether to use the skill. Without rules in `task.yaml` the skill should not be used. `tasks validate`, `push`, `pull`, `list`, `show`, `spec` and `instructions` know them, `eval --dry-run` names their runs, and `report` shows **Used when it should** and **Used when it should not** for both versions.

## 0.40.1

### Patch Changes

- 3650967: A simple value in a skill's `metadata` that is not text, such as `version: 1.0` without quotes, is a warning now, not an error. A list or a mapping as a value stays an error.

## 0.40.0

### Minor Changes

- 02d75a2: `orcanaut report` and `eval --wait` show in how many runs of a plugin eval the agent used each skill, on its own tasks and on other skills' tasks, for both versions. This replaces the USED ON column.

## 0.39.0

### Minor Changes

- 04c4f45: Push now checks skills exactly by the Agent Skills specification. New errors: the skill's folder has another name than the skill (before a warning), `allowed-tools` is a list, `license` is not a string. A skill name can have 64 characters. Commas between the tools in `allowed-tools` give a warning.

## 0.38.1

### Patch Changes

- d5701ed: Rewrite the README with the steps from installation to the first eval report.

## 0.38.0

### Minor Changes

- 58434af: Breaking change. Project review settings now use `review.compareSolutions` and `review.checkRulesAdherence`. Update your settings files before pushing them. The CLI reads `checkRulesAdherence`, `ownCheckRulesAdherence`, `aiReview.summarizeReview` and `meta.checkRulesLeakage` from Cloud. Task set details expose `createPurposeBrief`. Usage groups use `findRules`, `checkRulesAdherence` and `aiReview`. Historical AI Review usage stays combined.

## 0.37.0

### Minor Changes

- eb5cd63: Define rule checks in task.yaml. Validation reads task definitions without running repository code. Verify checks the agent's output and reports advisory AI findings. Plugin comparisons run once for the whole plugin. Older task scripts and command options need migration.

## 0.36.0

### Minor Changes

- 1307dfc: Breaking change. Only `tasks.yaml` is accepted at the root of a task folder. Keep `task.yaml` for individual tasks. Back up your work and rename the root manifest before uploading. If two manifests exist, reconcile them first. Upgrade older clients before pulling tasks.

## 0.35.0

### Minor Changes

- cda494d: Use Tasks across CLI, API v2 and agent instructions. New tasks use `.orcanaut/tasks/` and `tasks.yaml`. Each task keeps `task.yaml`. Before editing, move the folder to the new location and rename its root manifest. Keep only one root manifest.
  
  For scripts, update JSON fields to `taskSetId`, `taskSets` and `taskWarnings`. Use `taskSets` in project settings. Local checks need a test command even when Cloud detects one.

## 0.34.2

### Patch Changes

- 45f943c: Explain when commands use or reserve credits and where to preview an eval with `--dry-run`.

## 0.34.1

### Patch Changes

- 3ac2ea6: Clarify eval budgets, Developer runs and offline task validation in help. Walk through verified Tasks before the first eval in the README.

## 0.34.0

### Minor Changes

- 20edf43: `tasks.yaml`: a rule can have `quote`, the skill's own words it comes from. Orcanaut now refuses a push with a new or changed rule the skill does not say, by its `text` or its `quote` (`422 rule_without_source`).

## 0.33.0

### Minor Changes

- a2b2935: **Breaking:** `orcanaut eval re-verify` and its options `--tasks`, `--confirm` and `--max-cost` are removed. The command now exits 3 and starts nothing. The API refuses it from older versions too (`410 gone`).
  
  After you correct the tasks of a skill, start a new eval with `orcanaut eval <skill>`. It runs the agent again and spends new credits, so its result is not the same measurement as a re-verification of saved runs.
  
  Results of earlier re-verifications stay available in `orcanaut status --eval <id>` and `orcanaut report --eval <id>`.

## 0.32.0

### Minor Changes

- 5e6274d: The gate reads the Rules score: `gate.rulesScore.maxDrop` is its largest drop, in percent of the previous version's score, and new projects start with 20. `orcanaut eval --gate rulesScore=10` sets a stricter one for one eval, and `orcanaut report` prints the change of the score with its interval. A project with the older limit in points (`gate.rulesFollowed.maxDrop`) keeps it until you change it.
  
  The eval budget and the limits are set on the project only. `orcanaut skill settings set` takes just `gate.requiredRules`; `evalBudget` and limits end with exit 3, and those saved on a skill before no longer apply.

## 0.31.0

### Minor Changes

- efd168b: `orcanaut report` and `orcanaut eval --wait` lead with the Rules score: the part of the skill's rules that is tested and that the agent kept, with its parts (`Rules score: 72% → 81% · agent broke the rule 28% → 5% · no task tests the rule 0% → 14%`). The number the gate reads is now named `Kept, tested rules only` instead of `Rules followed`. Exit codes, setting keys and the fields of `--json` keep their names. Scripts that read the text output need the new words.
- 41dd13d: Eval tasks hold rule checks only. An eval measures whether the agent kept the skill's rules, and nothing measures the correctness of the task any more.
  
  - `orcanaut tasks validate` and `orcanaut tasks push` need one to three other correct solutions in `alternatives/` for every task, and a rule check that refuses one of them fails the task. Tasks pulled from before need them before the next push. `behavior-broken.patch`, `tests.feature` and test cases of no rule are not read.
  - `orcanaut tasks push` needs `--confirm-validation` for every set of tasks that has changed.
  - `orcanaut eval --gate` takes `rulesFollowed`, `costPerRun` and `timePerRun`; `taskWorks`, `success`, `passHatK`, `floor` and `tokens` are gone, also from the project settings.
  - `orcanaut report` and `orcanaut eval --wait` no longer print the success rate, tokens per verified task and the runs by task of a plugin's skill.

## 0.30.0

### Minor Changes

- 2b5f2f7: `orcanaut report` and `orcanaut eval --wait` say what a number still needs: "needs 1 more task" instead of "not enough tasks", and "no clear change" instead of "no difference shown" and "no change seen". `--json` is unchanged.

## 0.29.1

### Patch Changes

- 155ec87: An eval started right after a push says that it waits for the analysis of the rules: `orcanaut eval`, `orcanaut eval --wait` and `orcanaut status --eval`.

## 0.29.0

### Minor Changes

- 2baf3de: **Breaking:** Use `orcanaut tasks` for local tasks and Cloud verification. Refresh your agent bootstrap instructions.

## 0.28.0

### Minor Changes

- aee0856: The output calls the first phase of an eval `Tasks` and labels numbered sets ("Task set 3 is ready"). The names of the commands (such as `orcanaut tasks push`), flags, JSON fields and `tasks.yaml` stay. A script that reads the texts has to follow the new words.
- 402aa75: `orcanaut push` prints a link to the analysis of the skill's rules, `--wait` waits for it, and `--json` has it as `analysis`.

## 0.27.2

### Patch Changes

- 35db41b: `orcanaut project settings` describes calibration by how often a task passes without the skill. Keys and values stay the same.

## 0.27.1

### Patch Changes

- f8227d7: Texts say what decides an eval: whether the agent followed the skill's rules. Without gate rules, `eval --wait` suggests a limit on Rules followed instead of the success rate. `tasks show` names the column `WITHOUT SKILL`.

## 0.27.0

### Minor Changes

- 7345495: The verdict (PASS, FAIL, INCONCLUSIVE or NO GATE) is now the only rating in the text output. Words such as "Got worse" and "Not worse" are gone.
  
  - `orcanaut eval --wait` and `orcanaut report` start with the verdict and its reasons. The numbers follow, with their intervals.
  - A plugin's table has a GATE column: the gate of each skill that ran alone. A skill the version does not change says Unchanged.
  - The list of `orcanaut status` shows the verdict only. The numbers are in the output of one eval.
  - `--json` is unchanged.

## 0.26.0

### Minor Changes

- 8533b7c: A task's `instruction.md` is now a title (`# …`), a description and an optional list under `## Acceptance criteria`. `tasks validate` and `tasks push` refuse a file that breaks this form, for example one with a title but no description. A file without a title and criteria still works, with a warning. `orcanaut tasks show --skill <skill> --task <id>` prints one task with its description and acceptance criteria.

## 0.25.0

### Minor Changes

- 8bfe9d3: `review.conformance` in the project settings now reads only the rules nothing else can check. `orcanaut report` shows what AI said under the rule, marked as not counted. `review.gate` is no longer a setting, because the AI review never decides.
- 63189c2: `tasks validate` checks a task set the way Orcanaut does. A second correct solution (`alternatives/`) with other names must pass: a rule's test that refuses it refuses the task and says which names it depends on, and a task's own test that refuses it is switched off. A rule's test must not pass on the project without a solution. A test that expects `null`, or that loads the code and runs it, is accepted, also with `expect` of Vitest and Jest and in TypeScript, and the message tells an assertion that is not recognised from a run that broke. Rules about how the agent works can carry a `check` in `tasks.yaml`.
- 5edccc2: `orcanaut report` shows how the agent did without the skill, which rules it keeps without it, which rules are checked by the agent's steps, and rule checks with nothing to check. The estimate names the runs without the skill and their price.

### Patch Changes

- 22b305a: `orcanaut report --skill` says why a skill of a plugin did not pass alone, for example because Rules followed dropped more than its limit.

## 0.24.1

### Patch Changes

- 5828197: A re-verification that reaches its maximum cost says so, with the reason and the command to start again.

## 0.24.0

### Minor Changes

- bc616b1: `orcanaut report` and `orcanaut eval --wait` say which other skill the agent used when it did not use a skill of a plugin, where it comes from and in how many runs, or that it used none. `orcanaut report --skill` names every one. JSON results get `why` and `whyAll`; words, kinds and exit codes stay the same.

## 0.23.0

### Minor Changes

- 2d7f7b0: Every skill and plugin is in a project. `orcanaut push` says which one, also for a preview, and how to move a new skill when you named no project; `orcanaut skill assign` moves it. The command `skill unassign` is removed, because a skill cannot be taken out of its project any more.

## 0.22.0

### Minor Changes

- 103e87d: `orcanaut skill settings get | set | unset`: a skill's or plugin's own eval budget, gate limits and required rules, with where each value was set. `orcanaut eval` takes `--budget` and `--gate taskWorks=10` for one eval; a limit can only be stricter than what applies. Required rules moved from the project settings to the skill (`gate.requiredRules` is no longer a project key), only admins change a project and its settings, and an eval without a budget uses the plan's default.

## 0.21.2

### Patch Changes

- 65ffbcd: A plugin eval's table of skills leads with rules followed, as the web does, with the success rate under it, and says what each result was read from.

## 0.21.1

### Patch Changes

- e8cc620: `orcanaut report` says in one line per source eval how many of the previous version's runs were reused, with the eval's day and address, instead of listing every run. When only a part was reused it names the tasks in short. `--json` still lists each run.

## 0.21.0

### Minor Changes

- 275ab0f: Plugins: `push` shows the shared files, what changed and which skills have no tasks. `eval --dry-run` lists each step with its price and why it runs. `eval --wait` and `report` start with the result of each skill.

## 0.20.1

### Patch Changes

- 4d34ff3: Percent is written without a space, as in the web app: `orcanaut project settings get` prints `gate.costPerRun.maxIncrease  20%` (was `20 %`), and its help and the bundled settings schema's descriptions write it the same way. JSON output, verdict values and exit codes are unchanged; the web app now says PASS as the CLI does.

## 0.20.0

### Minor Changes

- 30911bc: Check alternative solutions in eval tasks and see comparison warnings alongside the gate. Use `eval re-verify` to preview a corrected task set on archived runs. Starting requires explicit cost approval.

## 0.19.1

### Patch Changes

- b3619b2: Report the version the Skill Registry offers after a push, including unchanged uploads, and explain when publication is waiting or off.

## 0.19.0

### Minor Changes

- 14a4745: `orcanaut push` now lints each skill locally before contacting Orcanaut, including previews and unchanged pushes. **Breaking change** — invalid YAML, missing or invalid skill names and descriptions, and invalid metadata or compatibility now stop the push with exit code 3, even with `--name`. Warnings point to missing files, long skills, folder mismatches and generic descriptions. Use `--json` for structured findings on success or failure.

## 0.18.1

### Patch Changes

- 904e49b: Use the uploaded version's rule IDs and text in task set instructions, keep existing manifests untouched, and label fallback text from tasks in reports.

## 0.18.0

### Minor Changes

- ab854f4: Validate Rules followed, Time per run and required rules offline with the updated project settings schema v1. The eval summary now shows success rates from previous to new.

## 0.17.0

### Minor Changes

- 37e3248: Cancel paused evals and standalone eval tasks, resume standalone task sets, and see which task set blocks an eval. Verify distinguishes completed, valid and passed runs from infrastructure errors. Phase times exclude recorded pauses.

## 0.16.4

### Patch Changes

- 43e400c: Follow task set history across pages, isolate each instructions download, and check upload limits while reading files. Keep installation compatible with Node.js 22.0.

## 0.16.3

### Patch Changes

- bf230a9: Show plugin task set status per part, reject invalid rules checks and settings, enforce upload limits locally, bound the entire wait, and preserve the original task set if restoring it fails.

## 0.16.2

### Patch Changes

- c5becb5: Keep an invalid or unreadable `tasks.yaml` intact when preparing task set instructions. Reject explicitly empty eval and resume arguments before contacting the API so empty CI variables cannot select a default version, task count or budget.

## 0.16.1

### Patch Changes

- fb2fc6d: The reused-runs line names the project's agent instead of always saying Claude Code, and an eval stopped because the model provider refused the agent's calls on Orcanaut's side says so, with no `eval resume` hint.

## 0.16.0

### Minor Changes

- 6f7fe5b: Task sets aim for 20 tasks by default (`tasks instructions`, and task sets generated in the cloud), enough for a gate of 20 points. `orcanaut tasks generate --budget <usd>` sets the most a generated task set may cost, within the project's eval budget.
- 6f7fe5b: `orcanaut tasks instructions` says before your agent starts what every task would fail on: it stops when the commit has no `AGENTS.md` or `CLAUDE.md`, and warns when the commit is not pushed or when the test command seems to write no test report. `--json` has the warnings in `warnings`.
- d1011d8: `orcanaut tasks pull <skill>` writes the current task set to your checkout, so your agent can add tasks to it. `orcanaut tasks push` says when nothing changed.
- 9b85a4d: Skills are published to the Skill Registry instead of offering one version. While a skill is published, connected agents always get its latest version, so `orcanaut push` says which version they get now. `orcanaut skill list` shows the column SKILL REGISTRY instead of OFFERED; in `--json`, a skill has `published` instead of `offer`, and a push has `registry`.

### Patch Changes

- d1011d8: `tasks show`, `tasks list` and the help say how your own coding agent writes tasks, the way to get them on the Developer plan. A pushed task set replaces the current one.

## 0.15.0

### Minor Changes

- 944a43b: `orcanaut eval` warns before the start when the gate allows so small a drop that the eval's tasks can hardly pass it, for example "A 5 point limit needs about 75 tasks even when every run passes. This eval has 6." The eval starts anyway. The report says when a change is not proven because two numbers are read side by side. The settings schema says how many tasks a limit needs and that `review.gate` does not count in a plugin's eval.

## 0.14.0

### Minor Changes

- cb6af76: `orcanaut tasks validate` shows the test and install commands of the project's settings and asks before it runs them for the first time on your computer, and again when they change. In CI, or where there is no terminal, pass `--accept-commands`, or your own `--test-command` and `--install-command`. The commands it runs no longer get `ORCANAUT_TOKEN`.

### Patch Changes

- 1eda90b: When a task set is older than the project, `orcanaut eval` says so: a warning at the start when the test command, the install command or dependency files changed since the task set, and after an eval that could not run because of it, a `Next:` line with what to do.
- 30099ab: A request to the API that gets no answer now ends instead of waiting for ever: a read after a minute, tried three times, and a write or upload after five minutes. A progress stream that shows no sign of life for a minute is opened again from the last event, for example after the computer slept.
- 3d3759b: The bundled settings schema says what the gate's data limits do: `maxInfraErrorRate` counts for both versions, and `analysis.minTasks` and `analysis.maxArmImbalance` apply only when set.

## 0.13.0

### Minor Changes

- b7a5915: `orcanaut push` hashes a skill or plugin folder in a new way, the same on every computer: a push from a computer whose language sorts letters in another order (Czech "ch") is no longer refused. The API needs this version for every command and tells an older CLI to update. Versions already uploaded stay as they are, and pushing one of them again still says `unchanged`.
- 5c9a1d3: `orcanaut eval resume <id>` also continues an eval that an infrastructure error ended: its finished runs are kept and only the missing ones run. `eval --wait` says so when such an eval ends.

### Patch Changes

- f5ac407: `eval resume --dry-run` only estimates, as its help says, and prints the smallest budget that likely finishes the eval; options that choose what a new eval runs are refused on a resume (they were ignored before). A wrong `--timeout` of `tasks generate`, `tasks push`, `tasks validate` and `project check` is exit 3 before anything starts. `tasks validate --task` with a task the task set does not have is exit 3 instead of a pass. `whoami` accepts an API token when its organization is set.
- 62d4288: `login` keeps waiting through a dropped connection or a server error instead of ending the sign-in. When the API cannot be reached, the message says why (unknown host, connection refused, certificate). `tasks validate --timeout` ends a hung test command with everything it started. `tasks instructions` keeps the skill's files on Windows. `project check` without `--wait` says where its result is, not how to start another check. A `--timeout` above a week is exit 3.

## 0.12.4

### Patch Changes

- 70d3db9: `eval --wait`, `status` and `report` name the versions as the web does (v3 and v4, preview, or without skill) instead of new and previous; progress counts runs as runs ("2 of 5 runs"), the last line of `eval --wait` shows status, completed runs and usage, and a finished phase is not printed again after a dropped stream. The AI review without a summary says why in plain words, and how many pairs were compared when the budget ran out.
- b7a819c: `tasks show`: a task set written with retired, changed or unknown generation instructions now gives the command that writes it again (`orcanaut tasks instructions <name> --kind <kind>`, then `orcanaut tasks push`). Nothing is written again or spent by itself.

## 0.12.3

### Patch Changes

- 87995da: `orcanaut report`: a version without its own rule list marks its rules `[not known]` and never calls them "same". A rule's text that comes from the previous version's list says so: "(from v3's rule list)". One run reads "(1 run)", not "(1 runs)".

## 0.12.2

### Patch Changes

- a391831: `orcanaut report --eval <id> --skill <name>` names the versions as the eval page does: `v3` and `preview` (or `without skill`), not the report's arm labels (`previous`, the plugin's name).

## 0.12.1

### Patch Changes

- cc574ed: `orcanaut report` names the version (or the preview) in its security lines, not the skill.

## 0.12.0

### Minor Changes

- 62fe13d: `orcanaut report` and `orcanaut eval --wait` print what the security check of an eval found: new serious findings and warnings with their file and line, before the result. `gate.security` is a known setting. A new serious finding makes `eval --wait` exit with 1 in projects that have a gate.

### Patch Changes

- 8f61ed0: `eval resume` says how many runs the eval kept before it paused (the estimate's `keptRuns`), so the price per run is no longer read against runs that will not run again.
- 7fb89be: `orcanaut push` sends the names of the files and folders it leaves out (at most 50, never their content), so an eval's security check can say what it did not see.
- 92d2982: `orcanaut report` of a plugin's eval with 1 run per task: a skill's success rate, rules followed and whole-plugin result that do not pass the stricter limit of the result read "not proven: 1 run per task needs stronger proof", never proven.

## 0.11.1

### Patch Changes

- 93f5454: `orcanaut report`: with 1 run per task a rule that does not pass the stricter limit of the result reads "not proven: 1 run per task needs stronger proof" instead of better or worse, also in `--skill`.

## 0.11.0

### Minor Changes

- 5c67aa3: `orcanaut push --preview` pushes a skill or plugin as a preview for a pull request: it never becomes a version. In a GitHub Actions `pull_request` job it takes the pull request's number and head commit from the job. `orcanaut eval <skill> --version <label>` evaluates a preview against the latest version, and `orcanaut report <skill> <label>` shows its report. A plain `push` in a `pull_request` job warns that it makes a version, and a push whose content was evaluated as a preview shows that result and whether it holds for the new version.
- 269a847: `orcanaut report` and a finished `orcanaut eval --wait` start with the result: is the new version better, worse, not worse, or can the runs not tell, and why. The report shows rule adherence and proven changes in cost and time per run. `orcanaut status` has a RESULT column. The verdict and the exit codes do not change.
  
  A plugin skill's readings say "no change seen" for a change of 0 and "not proven" for a small one instead of "no change", and cost and time read proven only when their 97.5 % interval leaves out 0.
- 6b813f3: `orcanaut push` and `orcanaut push --preview` warn about likely secrets with the file and line, and `orcanaut skill list` shows the version of each skill that is offered.

## 0.10.1

### Patch Changes

- 86514d7: `orcanaut report`: a rate beside its change (rules followed, each rule, success rate) shows the means the change is the difference of, each task weighted alike, so new minus previous is the change shown; reports stored earlier get the same means from their per-task counts. A rule's runs read "83% (6 runs)" instead of "5 of 6", since the share weighs tasks, not checks.

## 0.10.0

### Minor Changes

- 830a6b4: `orcanaut report` shows a plugin's skills with their own step and the whole plugin on their tasks (success rate, rules followed, time and cost per run), rules grouped by skill, and `--skill <name>` for one skill's page with intervals and runs by task. Below 5 tasks cost and time read "not enough tasks". The "Skills used per task" list is gone; each skill's page has its runs by task.

## 0.9.0

### Minor Changes

- 9142bef: `orcanaut eval --skill-start explicit|natural`: the runs are told to use the skill by name (explicit, the default) or choose it themselves. The estimate, `eval --wait` and `orcanaut report` say how the runs reached the skill, and in an explicit eval how many runs did not load it; plugin steps say it per step.

## 0.8.0

### Minor Changes

- 53f83b1: `orcanaut report` prints the rule table after the scores. Each rule of the version's rule list is checked by the hidden tests of the tasks linked to it. For each rule it shows the tasks, both versions, the change in points with its interval, and the result. When the tasks name no rules it prints one line instead.

### Patch Changes

- d4fdd38: The rule table says that removed rules still run their tests and are not part of "followed", and shows an untestable rule's reason in plain words.

## 0.7.0

### Minor Changes

- 8a6eb34: `orcanaut eval --fresh` runs both versions on every task and reuses none of the previous version's runs from earlier evals. The `--dry-run` estimate says how many of the previous version's runs are reused (not paid again), and `orcanaut report` prints a `Reused` line with each source eval, when it started, and its task runs.

## 0.6.2

### Patch Changes

- 2015737: `orcanaut report` says when the new version used the skill or plugin under test in none of its runs (`Not used: …`), also for evals from before 23 Dec 2026; the docs explain the verdict in that case.

## 0.6.1

### Patch Changes

- 4deb4d6: `tasks validate` reads a node --test JUnit report whose failure message holds ">" (written unescaped into an attribute): before, test cases merged and check V4 refused a correct rule-broken answer with "other tests fail too".
- 2c41881: `orcanaut report` for a plugin eval also prints the skills used per task of the whole plugin and, per version, what the plugin did in the runs: loaded, MCP servers started or not run with the reason, hooks that ran or blocked tools, and the Claude Code version.

## 0.6.0

### Minor Changes

- 4a72710: An eval of a project without gate rules is **NO GATE**, not PASS, FAIL or INCONCLUSIVE: `orcanaut eval --wait` prints the measured result, says how to set gate rules and exits 0. `--json` has `verdict.verdict: "no_gate"` and `gateRules: false`. `status` and `report` show it too, also for older evals that ran without rules. An eval that could not be measured still exits non-zero: 2 when it paused (its result is partial), 4 for an error, a cancel or an API failure.
- 38b3d36: `orcanaut eval` on a plugin: the estimate lists the plugin's steps (each changed skill alone, then the whole plugin) and the tasks per skill, `--wait` prints each step's verdict, `orcanaut report` prints the plugin section (each step, each skill alone and in the whole plugin, routing), and `--limit` caps the tasks per skill.
- d3786de: `tasks generate` on a plugin: it lists the task set made for each skill and the verified parts kept. `--wait` follows each part.
- 2816de0: Rules per version. `orcanaut push` says when a new version's rules may have changed (SKILL.md or a file it references differs) and prints the `orcanaut tasks instructions … --version <n>` command for your agent; when the rule files did not change, the previous rule list carries over. `orcanaut tasks instructions` gives the agent the rules Orcanaut stored for the base version, so it marks each rule same, changed (a new id) or new; `tasks push` stores the list and refuses a mapping that leaves a rule out or reuses an id. The task format's `rules` gain `change` and `from`. Needs the generation instructions v3 placeholder `previousRules`.

### Patch Changes

- e795645: `push --kind plugin` says what comes next (task sets, then `orcanaut eval`) instead of "not available yet"; the docs say plugin evals are open.
- 943a656: `orcanaut tasks validate`: a name that the skill uses only in its example code is now a warning that names it, not a failed task (`rulesCheck.warnings` in `--json`). The skill's wording, formats, tags and convention-made names still fail the task.

## 0.5.0

### Minor Changes

- af24bee: `tasks validate` reads TRX as well as JUnit from `/logs/verifier` for check V4, and adds the reporter to a test command that runs `dotnet test` (TRX), `pytest`, `vitest` or `node --test` (JUnit) directly. Without a report a rule still fails, now with how to fix it.

### Patch Changes

- 8ae8138: `tasks validate`: node's case for a whole test file (a file without `test()` calls) counts as a run again, so such a suite passes.
- 2c2032f: `tasks validate`: a test run whose filter matches nothing (every test skipped, or node's case for a whole file) no longer counts as passing. `dotnet test` on Microsoft.Testing.Platform (`global.json` `test.runner`) is left as it is, because `--logger` stops it, and check V4 says which TRX option to add.
- 8dfd529: `tasks validate`: a test run passes only when the command exits 0, also when it wrote a report (a .NET test project that does not build writes no TRX of its own, so the other projects' reports show only passes).

## 0.4.0

### Minor Changes

- 785df25: Write eval tasks with your own coding agent: `orcanaut tasks instructions <name> --kind <skill|plugin>` prints the document your agent follows for an uploaded skill or plugin, and writes `tasks.yaml` to `.orcanaut/tasks/<kind>/<name>`; `--bootstrap claude-code|codex` prints a short file that teaches your agent to start there. The agent writes the tasks, checks them with `tasks validate --json` and uploads them with `tasks push`; no credits. `tasks validate` matches every instruction against the skill's text (no tokens) and checks a plugin's task set part by part; `tasks push` takes the skill from `tasks.yaml` (`--skill` is optional) and pushes a plugin's task set as one task set per part. `tasks show` says when a task set was made with retired or changed generation instructions. This replaces the unreleased `tasks generate --local`.

## 0.3.0

### Minor Changes

- 3578baf: `tasks validate` adds check V4: every task lists the skill's rules it checks (`rules` in task.yaml), each with `rule-broken/<rule>.patch`, the reference solution with that rule broken. With it applied, one of the rule's tests must fail and every other hidden test pass (read from the JUnit report). A task without rules now fails the format. The time V4 adds is printed apart, and `tasks push --wait` shows its share of the verification's cost.
- bc0e38b: `orcanaut push --kind plugin` uploads a plugin (a manifest and its skills) as well as a skill. The CLI checks the folder against the kind, and for a plugin lists what Orcanaut found in it. Evals for plugins are not available yet.
- b30c0f4: `orcanaut push` needs `--kind skill` or `--kind plugin`; without it, push stops with a message before any request. Scripts and CI that run `orcanaut push <folder>` must add `--kind skill`.

### Patch Changes

- e0498a2: The bundled project settings schema names the Developer plan (was Free).

## 0.2.0

### Minor Changes

- 01383c0: Project settings keys were renamed so that no key carries a unit in its name: `orcanaut project settings set evalBudget <usd>` (was `evalBudgetUsd`), `taskSets.budget` and `review.budget` (USD, were `budgetUsd`), `environment.resources.memory` in GB (was `memoryMb`), and every gate rule in percent (`gate.success.maxDrop 5` for 5 points, `gate.costPerRun.maxIncrease 20` for +20 %, was `maxIncreasePct`). `settings get` prints numbers with their unit (USD, GB, percent, points). Unknown keys are rejected, and an old key is refused with the new key named, offline in `settings validate` too. `orcanaut eval resume --budget` sends `budget`. The bundled schema is https://docs.orcanaut.com/schemas/project-settings-v3.json.

### Patch Changes

- 3e21256: Project settings no longer have `questions` (pre-registered questions): the bundled settings schema, `project settings
  validate` and the settings reference refuse the key, as the API does, and point to the gate's limits instead.
- c0ca5e5: Project settings have no shares left: the calibration band (`taskSets.calibration.min`/`max`) and the difficulty mix
  (`taskSets.difficulty`, adding up to 100) are in percent. The
  bundled settings schema and the settings reference show the unit; the API refuses a share there with the percent named.

## 0.1.0

### Minor Changes

- e886547: First public release. `orcanaut` is the command line client of Orcanaut Cloud: push agent skills, run evals of coding agents in the cloud, and read verdicts and reports. The docs are at https://docs.orcanaut.com.
  
  - **Sign-in and projects.** `login` signs in with GitHub (device flow); `whoami` shows who you are and, with an API token, checks the token. `org use|list` chooses the organization (the first sign-in makes one). `project list|check|link` lists projects and links one to a repository; `project use <name>` chooses the project for later project commands, per organization, and without it commands use the organization's default project. `project settings get|set|unset` shows and changes a project's settings (the eval budget, and keys of the settings document such as `taskSets.target`, `taskSets.<skill>.difficulty`, `taskSets.calibration` and `taskSets.budgetUsd`, a generation cap); each change saves a new settings version.
  - **Settings validation.** `project settings validate [file]` checks a settings file (or the project's current settings) against the project settings JSON Schema v1: the API's, or the one bundled with the CLI offline. Unknown keys are errors with the closest valid key. `project settings get` names the schema (`"$schema"`).
  - **Skills.** `push` uploads a skill version. It leaves out `.git/`, `node_modules/`, OS files, `.env` and key files, and what `.gitignore` and `.orcanautignore` leave out, and says what it left out. `skill show|diff` reads skill versions; `skill assign|unassign|list` assigns skills.
  - **Eval tasks.** `tasks list|show|generate` manages eval tasks. `tasks show` says where a task set comes from, whether it is verified, how it was calibrated (the agent without the skill runs each task, 2 runs by default; only tasks it always solves are dropped, tasks it fails stay) and each task's solve rate without the skill, e.g. `67% (2/3)`; for a generated task set it says that the skill's rules were kept hidden from the tasks.
  - **Local eval tasks.** `tasks spec` prints the task format (version 1: layout and JSON Schema), `tasks validate <dir>` checks a task set on your machine (the format, then every task in a temporary worktree of your checkout: it fails without the reference solution and passes with it), and `tasks push <dir> --skill <name>` uploads it. Orcanaut verifies every task in its sandbox before evals use it.
  - **Evals.** `eval [--runs n] [--wait]` starts an eval in the cloud; `--harness <claude-code|codex> --model <id>` runs one eval with another agent than the project's. `eval` and `eval --dry-run` print the estimate (runs, price per run) and warn when it does not fit the budget. `eval resume <id> [--budget <usd>]` continues an eval that paused when its LLM budget ran out; only its missing runs run.
  - **Progress and reports.** `eval --wait`, `status` and `status --eval` show the eval's five phases (`[1/5] Tasks  reused task set 5 (skipped)`, `[3/5] Run agents  31/48`), the agent as harness · model and the sandbox size (`Sandbox: 8 vCPU · 8 GB`). The previous version comes first, then the new one (`v2 → v3`); a first version is compared with the agent without the skill (`without skill → v1`). The Run agents line reads `(previous 15/24, new 16/24)`, and success changes are in points. `report` prints the verdict, the AI review (the preference for the new version and the tally, or one line saying why there is none) and where the runs' time went: per version the mean per run of sandbox setup, model time, tool time and hidden tests, then every run.
  - **Scripts and CI.** `ORCANAUT_TOKEN` and `ORCANAUT_ORG` configure the CLI without an interactive sign-in. Exit codes: 0 pass, 1 fail, 2 inconclusive (also an eval that paused, with `--wait`), 3 fix your setup, 4 infrastructure. Text from the server is printed without terminal escape sequences when the output is a terminal.
  - Organization administration (members, API tokens, the GitHub connection, billing, new projects) is on the web at `https://cloud.orcanaut.com/<org>/settings`.
