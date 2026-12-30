import { test } from "node:test";
import assert from "node:assert/strict";
import { describeValidation } from "./validation.js";
import { aiReviewText, comparedText, estimateLines, noSummaryText, evalResult, pairedSides, pluginSkillText, readingOf, reportText, reusedTasks, reusedText, ruleTestsText, securityText, timeSplitText, phaseLine } from "./format.js";
import type { Eval } from "./types.js";

test("a reverified report never presents an earlier review as new evidence", () => {
  const text = reportText({ reverify: { sourceEvalId: "source" }, versions: { baseline: {} },
    aiReviewSkipped: { message: "Earlier review" } }).join("\n");
  assert.match(text, /No new AI Review/);
  assert.doesNotMatch(text, /Earlier review/);
});

test("report text: where the runs' time went, the mean per version and every run; nothing for an older report", () => {
  const time = { setupMs: 25_000, agentMs: 400_000, modelMs: 60_000, toolMs: 330_000, testsMs: 45_000 };
  const r = {
    time: { byVersion: { "v2": { durationMsPerRun: 470_000, split: { ...time, runs: 1 } } } },
    testSuccess: { byVersion: { "v2": { successRate: { value: 1 }, perTask: [{ taskId: "t-1", runs: [{ result: "passed", durationMs: 470_000, time }] }] } } },
  };
  assert.deepEqual(timeSplitText(r), [
    "",
    "Time per run (mean): setup · model (waiting for the LLM) · tools (commands the agent ran) · checks",
    "  v2: 7m 50s = setup 25s · model 1m 00s · tools 5m 30s · checks 45s",
    "  v2 · t-1 run 1: 7m 50s = setup 25s · model 1m 00s · tools 5m 30s · checks 45s",
  ]);
  assert.ok(reportText(r).includes("  v2: 7m 50s = setup 25s · model 1m 00s · tools 5m 30s · checks 45s"));
  assert.deepEqual(timeSplitText({ time: { byVersion: { v2: { durationMsPerRun: 1 } } } }), []);
  // a part that was not measured (another harness has no model and tool split)
  assert.match(timeSplitText({ time: { byVersion: { v2: { durationMsPerRun: 1000, split: { setupMs: 1000, modelMs: null, toolMs: null, testsMs: 2000 } } } } })[2]!, /model n\/a · tools n\/a · checks 2s/);
});

test("report text: the AI Review, the other arm named without skill when there was no previous version; why there is none", () => {
  const aiReview = { summary: { tasks: 2, newWins: 3, previousWins: 1, ties: 0, estimate: { value: 0.75, ciLow: 0.4, ciHigh: 0.9 } }, summarizeReview: { summary: "With the skill the agent used the migration tool.", differences: [] }, notes: [], pairs: [] };
  const without = { versions: { compared: "claude (without) → retries (new)", candidate: { label: "retries" }, baseline: { label: "claude", role: "without" } }, aiReview };
  assert.deepEqual(aiReviewText(without), ["", "AI Review (blind comparison, advisory)", "  preference for new: 75% [40%, 90%] over 2 tasks (50% = no preference)",
    "  without skill preferred in 1 · new in 3 · no difference in 0", "  With the skill the agent used the migration tool."]);
  // a report from before the role: the role from compared
  assert.match(aiReviewText({ ...without, versions: { compared: "claude (without) → retries (new)", baseline: { label: "claude" } } })[3]!, /^ {2}without skill preferred/);
  assert.match(aiReviewText({ versions: { compared: "v1 (previous) → v2 (new)", baseline: { label: "v1" } }, aiReview })[3]!, /^ {2}previous preferred in 1/);
  assert.ok(reportText(without).includes("  without skill preferred in 1 · new in 3 · no difference in 0"));
  // no review: why, or a neutral line; a one-arm report: nothing
  assert.deepEqual(aiReviewText({ versions: { baseline: { label: "v1" } }, aiReviewSkipped: { reason: "off", message: "The AI review is turned off in the project settings (review)." } }).slice(1),
    ["AI Review (blind comparison, advisory)", "  The AI Review is turned off in the project settings (review)."]);
  assert.deepEqual(aiReviewText({ versions: { baseline: { label: "v1" } } }).slice(1), ["AI Review (blind comparison, advisory)", "  This eval has no AI Review."]);
  assert.deepEqual(aiReviewText({ versions: {} }), []);
});

test("a plugin's eval: the estimate lists the steps and the tasks per skill; the result each step's verdict; the report the plugin section", () => {
  const e = { id: "e1", project: "p", skill: "kit", kind: "plugin", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "done",
    estimateUsd: 3, budgetUsd: 10, createdAt: "", verdict: { verdict: "inconclusive", reasons: ["Skill kit:beta alone did not pass its gate"], exitCode: 2 },
    summary: { steps: [{ id: "skill-beta", verdict: "fail" }, { id: "whole", verdict: "pass" }] },
    plugin: { skills: [{ name: "alpha", changed: false }, { name: "beta", changed: true }], tasksPerSkill: 4, steps: [{ id: "skill-beta", tasks: 4 }, { id: "whole", tasks: 9 }] },
    estimate: { usd: 3, perRunUsd: 0.05, basis: "default", tasks: 13, runs: 3, totalRuns: 78, tasksUsd: 0, budgetUsd: 10, warnings: [] } } as unknown as Eval;
  assert.ok(estimateLines(e).includes("Steps: beta alone (4 tasks), then the whole plugin (9 tasks); at most 4 tasks per skill (the first ids alphabetically)"));
  assert.ok(evalResult(e).includes("Steps: beta alone FAIL, the whole plugin PASS"));
  const text = reportText({ verdict: { decision: { verdict: "inconclusive", reasons: [] } }, plugin: { name: "kit",
    steps: [{ id: "skill-beta", verdict: "fail", rulesChange: { value: -0.25, ciLow: -0.6, ciHigh: 0.1, n: 4 } }, { id: "whole", verdict: "pass", rulesChange: null }],
    skills: [{ name: "kit:beta", changed: true, alone: { verdict: "fail" }, inWhole: { rulesChange: { value: 0, ciLow: -0.2, ciHigh: 0.2, n: 4 } }, used: { ownTasks: 3, ownTotal: 4, otherTasks: 1 } },
      { name: "kit:alpha", changed: false, inWhole: { rulesChange: null } }] } });
  assert.ok(text.includes("Plugin kit"));
  assert.ok(text.some((l) => /^ {2}beta alone: FAIL, kept rules -25\.0 points/.test(l)));
  assert.ok(text.some((l) => /^ {2}kit:beta \(changed\): alone FAIL; in the whole plugin on its tasks: kept rules \+0\.0 points.*; used on 3 of its 4 tasks and 1 other tasks$/.test(l)), text.join("\n"));
  assert.ok(text.includes("  kit:alpha: alone not run; in the whole plugin on its tasks: kept rules n/a"));
});

test("a plugin's report: what the plugin did in the runs (load, MCP, hooks)", () => {
  const text = reportText({ verdict: { decision: { verdict: "fail", reasons: [] } },
    plugin: { name: "kit", skills: [], steps: [{ id: "whole", kind: "whole", verdict: "fail", rulesChange: null, tasks: { alpha: ["a1"], beta: ["n1", "n2"] } }] },
    skillUsage: [{ name: "kit:alpha", tasks: ["a1", "n1"] }, { name: "kit:beta", tasks: ["n1"] }, { name: "other", tasks: ["n2"] }],
    plugins: { byVersion: { "kit.v2": [{ name: "kit", runs: 6, notLoaded: 1,
      servers: [{ name: "plugin:kit:probe", started: 5, notRun: [] }, { name: "plugin:kit:sec", started: 0, notRun: [{ reason: "its runtime uvx is not in the sandbox", runs: 5 }] }],
      hooks: [{ event: "UserPromptSubmit", runs: 5, calls: 5, failed: 0 }], blocked: [{ hook: "PreToolUse:Bash", calls: 2, runs: 1 }] }] } },
    environment: { agentVersions: { "kit.v2": ["2.1.356"] } } });
  assert.ok(!text.some((l) => l.includes("Skills used per task")), "each skill's runs by task are on its own page (--skill)");
  const runs = text.indexOf("  In the runs:");
  assert.deepEqual(text.slice(runs, runs + 7), ["  In the runs:", "    kit.v2: loaded in 5 of 6 runs (not in 1: infra errors)", "      MCP plugin:kit:probe: started in 5 runs",
    "      MCP plugin:kit:sec: not run in 5 runs: its runtime uvx is not in the sandbox", "      hook UserPromptSubmit: ran in 5 of 6 runs (5 calls)",
    "      hook PreToolUse:Bash: blocked 2 tool calls in 1 run", "    Claude Code: kit.v2 2.1.356"]);
});

const est = (value: number, ciLow: number, ciHigh: number, n: number) => ({ value, ciLow, ciHigh, n });
const scores = (tasks: number, rules: [number, number, ReturnType<typeof est>]) => ({
  tasks, runs: { previous: tasks * 3, new: tasks * 3 }, rules: { previous: rules[0], new: rules[1], change: rules[2] },
  timePerRun: { previous: 60000, new: 66000, change: est(10, -5, 25, tasks) }, costPerRun: { previous: 0.1, new: 0.09, change: est(-10, -30, 5, tasks) } });
const pluginReport = {
  versions: { compared: "v1 (previous) → v2 (new)", baseline: { label: "v1" }, candidate: { label: "v2" } },
  verdict: { decision: { verdict: "inconclusive", reasons: [] } },
  plugin: { name: "kit", steps: [{ id: "skill-beta", verdict: "inconclusive", rulesChange: est(-0.25, -0.6, 0.1, 4) }, { id: "whole", verdict: "inconclusive", rulesChange: est(0, -0.2, 0.2, 11) }],
    skills: [
      { name: "gamma", skill: "kit:gamma", changed: false, used: { ownTasks: 1, ownTotal: 1, otherTasks: 0 }, inWhole: { rulesChange: est(0.33, 0.33, 0.33, 1) },
        wholeScores: scores(1, [0.33, 0.67, est(0.33, 0.33, 0.33, 1)]) },
      { name: "beta", skill: "kit:beta", changed: true, alone: { verdict: "inconclusive" }, used: { ownTasks: 3, ownTotal: 4, otherTasks: 1 }, inWhole: { rulesChange: est(0, -0.2, 0.2, 4) },
        ownScores: scores(4, [0.75, 0.5, est(-0.25, -0.6, 0.1, 4)]),
        wholeScores: scores(4, [0.6, 0.6, est(0, -0.2, 0.2, 4)]),
        ownRules: { rows: [{ id: "B1", skill: "kit:beta", text: "Quote paths", tasks: ["b1", "b2"], byVersion: { v1: { runs: 6, followed: 6, rate: 1 }, v2: { runs: 6, followed: 3, rate: 0.5 } }, result: "inconclusive" }] } },
    ] },
  ruleTests: { rows: [
    { id: "B1", skill: "kit:beta", text: "Quote paths", tasks: ["b1"], byVersion: { v1: { runs: 3, followed: 3, rate: 1 }, v2: { runs: 3, followed: 3, rate: 1 } }, result: "inconclusive" },
    { id: "A1", skill: "kit:alpha", text: "Name the file", tasks: ["a1", "a2"], byVersion: { v1: { runs: 6, followed: 5, rate: 0.83 }, v2: { runs: 6, followed: 6, rate: 1 } }, result: "inconclusive" },
  ] },
};

test("a plugin's skills (168): changed first; own step and the whole plugin as separate lines; below 2 tasks how many are missing; rules grouped by skill", () => {
  const text = reportText(pluginReport);
  const at = text.findIndex((l) => l.startsWith("  Skills (previous → new"));
  assert.ok(at > 0, text.join("\n"));
  assert.equal(text[at + 1], "  kit:beta (changed)");
  assert.match(text[at + 2]!, /^ {4}own step: INCONCLUSIVE · 4 tasks · kept, tested rules only 75(\.0)?% → 50(\.0)?% \(−25 points\) · /);
  assert.match(text[at + 3]!, /^ {4}in the whole plugin: no clear change · 4 tasks · .* · used on 3 of 4 own tasks, and on 1 other task$/);
  assert.equal(text[at + 4], "  kit:gamma (unchanged)");
  assert.match(text[at + 5]!, /^ {4}in the whole plugin: needs 1 more task · 1 task · /, "one task: no reading, whatever the change");
  assert.ok(!text.slice(at, at + 8).some((l) => /CI/.test(l)), "the skills lines carry no intervals");
  const rules = text.indexOf("  kit:alpha:");
  assert.ok(rules > 0 && text.indexOf("  kit:beta:") > rules, "rules grouped by skill, by name");
});

test("in how many runs a plugin's skill was used, on its own and on other skills' tasks: both versions, the previous first", () => {
  const u = (runs: number, runsUsed: number) => ({ runs, runsUsed });
  const usedRuns = { v2: { ownTasks: u(12, 9), otherSkillsTasks: u(60, 3) }, v1: { ownTasks: u(12, 12), otherSkillsTasks: u(0, 0) } };
  const skills = pluginReport.plugin.skills.map((s) => ({ ...s, skill: s.name, result: { kind: "not-proven", word: "Not proven" }, ...(s.name === "beta" ? { usedRuns } : {}) }));
  const r = { ...pluginReport, plugin: { ...pluginReport.plugin, conclusion: { headline: "x", detail: "", tone: "none" }, skills } };
  const text = reportText(r, { evalId: "e1" }), at = text.indexOf("Runs of the whole plugin that used each skill:");
  assert.deepEqual(text.slice(at + 1, at + 4), [
    "  SKILL  VERSION  ITS OWN TASKS         OTHER SKILLS' TASKS",
    "  beta   v1       12 of 12 runs · 100%  -",
    "         v2       9 of 12 runs · 75%    3 of 60 runs · 5%"]);
  assert.ok(!text.some((l) => l.includes("USED ON")));
  const one = pluginSkillText(r, "beta")!;
  assert.ok(one.includes("  used on its own tasks: v1 12 of 12 runs · 100% → v2 9 of 12 runs · 75%"), one.join("\n"));
  assert.ok(one.includes("  used on other skills' tasks: v1 - → v2 3 of 60 runs · 5%"));
  assert.ok(!one.some((l) => l.includes("own tasks, and on")));
});

test("orcanaut report --skill says why the skill did not pass alone; an eval without a stored reason says nothing", () => {
  const why = "Rules followed dropped 40 points, more than the limit of 20 points";
  const skills = pluginReport.plugin.skills.map((s) => (s.name === "beta" ? { ...s, alone: { verdict: "fail", why } } : s));
  const line = (r: unknown) => pluginSkillText(r, "beta")!.find((l) => l.startsWith("Its own step did not pass"));
  assert.equal(line({ ...pluginReport, plugin: { ...pluginReport.plugin, skills } }), `Its own step did not pass: ${why}`);
  assert.equal(line(pluginReport), undefined);
});

test("orcanaut report --skill: own step first, then the whole plugin, each with its intervals and readings; never combined", () => {
  const t = pluginSkillText(pluginReport, "beta")!;
  assert.equal(t[0], "Skill kit:beta of plugin kit (changed)");
  const own = t.findIndex((l) => l.startsWith("Own step")), whole = t.findIndex((l) => l.startsWith("In the whole plugin"));
  assert.ok(own > 0 && whole > own, t.join("\n"));
  assert.match(t[own + 1]!, /kept, tested rules only +75(\.0)?% → 50(\.0)?% {2}−25 points \(95% CI −60 points to \+10 points\)$/);
  assert.ok(t.slice(own, whole).some((l) => /time per run .* needs 1 more task$/.test(l)), "4 tasks: no reading for time");
  assert.ok(t.includes("Rules of kit:beta · own step") && t.includes("Rules of kit:beta · in the whole plugin"));
  assert.ok(!t.join("\n").includes("Name the file"), "only this skill's rules");
  assert.equal(pluginSkillText(pluginReport, "kit:gamma")![0], "Skill kit:gamma of plugin kit (unchanged: no own step)");
  assert.equal(pluginSkillText(pluginReport, "nope"), null);
  assert.equal(pluginSkillText({}, "beta"), null);
});

test("readingOf: proven only when the interval leaves out 0; below 5 tasks cost and time say how many are missing; never better or worse", () => {
  assert.equal(readingOf(est(-0.3, -0.5, -0.1, 6), "pp", true), "proven drop");
  assert.equal(readingOf(est(0.2, -0.1, 0.5, 6), "pp", true), "gain, not proven");
  assert.equal(readingOf(est(0.02, -0.1, 0.14, 6), "pp", true), "not proven");
  assert.equal(readingOf(est(0, -0.1, 0.1, 6), "pp", true), "no clear change");
  // cost and time: the 97.5% interval (the strict upper bound) must leave out 0 too
  assert.equal(readingOf({ ...est(20, 1, 43, 6), ciHighStrict: 48 }, "%"), "higher, not proven");
  assert.equal(readingOf({ ...est(20, 10, 31, 6), ciHighStrict: 33 }, "%"), "proven higher");
  assert.equal(readingOf(est(-40, -60, -20, 4), "%"), "needs 1 more task");
  assert.equal(readingOf(est(-40, -60, -20, 5), "%"), "proven lower");
  assert.equal(readingOf(null, "%"), "-");
});

test("skill not used in any run: an older report gets the line from skillUsage; a newer one has it in its reasons; unknown runs never count", () => {
  const usage = (runsUsed: number, runs = 15) => [
    { name: "cmdkit:help-text", byVersion: { v2: { runs, runsUsed: 0 }, v3: { runs, runsUsed } } },
    { name: "cmdkit:option-api", byVersion: { v3: { runs, runsUsed: 0 } } },
  ];
  const old = (skillUsage: unknown) => reportText({ versions: { candidate: { label: "v3" } }, verdict: { decision: { verdict: "inconclusive", reasons: ["x. More tasks would help."] } }, skillUsage });
  assert.ok(old(usage(0)).includes("  - Not used: Plugin cmdkit (its skills help-text, option-api) was not used in any of the new version's 15 runs, so this eval says nothing about it. Check the skills' descriptions (the agent picks a skill by its description) and whether the tasks need them."));
  assert.ok(!old(usage(4)).some((l) => l.includes("Not used")), "used in some runs: no line");
  assert.ok(!old(usage(0, 0)).some((l) => l.includes("Not used")), "no run with a trajectory: not reported as not used");
  assert.ok(!old([{ name: "s", notMeasured: "codex", byVersion: { v3: { runs: 3, runsUsed: 0 } } }]).some((l) => l.includes("Not used")));
  const stored = reportText({ versions: { candidate: { label: "v3" } }, skillUsage: usage(0),
    verdict: { decision: { verdict: "inconclusive", reasons: ["Skill s was not used in any of the new version's 15 runs, so this eval says nothing about it."], skillUse: { notUsed: { skills: ["s"], runs: 15, calledInstead: [] } } } } });
  assert.equal(stored.filter((l) => l.includes("was not used")).length, 1, "a newer report says it once, in its reasons");
});

test("report text: reused runs in one line per source eval, the tasks in short only when a part was reused", () => {
  const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i).padStart(2, "0"));
  const runs = (tasks: string[], evalId = "a64e4ee5-d7a9-439e-b05d-871d673bb315", k = 3) => tasks.flatMap((taskId) => Array.from({ length: k }, (_, i) => ({ taskId, series: i + 1, evalId, at: "2026-12-25T12:47:37.235Z" })));
  const report = (reused: ReturnType<typeof runs>, more: object = {}) => ({ versions: { compared: "v2 (new) vs v1 (previous)", baseline: { label: "previous" } }, reused: { version: 1, runs: reused },
    testSuccess: { byVersion: { previous: { perTask: ids(1, 40).map((taskId) => ({ taskId, n: 3, c: 3 })) } } }, ...more });
  const url = "https://cloud.orcanaut.com/acme/evals/a1e432ef-0000";
  const all = "120 runs of v1 reused from eval a64e4ee5, 25 Dec 2026 (https://cloud.orcanaut.com/acme/evals/a64e4ee5-d7a9-439e-b05d-871d673bb315)";
  assert.deepEqual(reusedText(report(runs(ids(1, 40))), url), [all]);
  assert.ok(reportText(report(runs(ids(1, 40))), { webUrl: url }).includes(all));
  // without the web's address the whole id, which `report --eval` takes
  assert.deepEqual(reusedText(report(runs(ids(1, 40)))), ["120 runs of v1 reused from eval a64e4ee5-d7a9-439e-b05d-871d673bb315, 25 Dec 2026"]);
  assert.deepEqual(reusedText(report(runs([...ids(1, 12), "15"], "e1"))), ["39 of 120 runs of v1 reused from eval e1, 25 Dec 2026", "  tasks 01–12, 15, 3 runs each"]);
  assert.deepEqual(reusedText(report([...runs(ids(1, 30), "e1"), ...runs(ids(31, 40), "e2")])), ["90 runs of v1 reused from eval e1, 25 Dec 2026", "30 runs of v1 reused from eval e2, 25 Dec 2026"]);
  // a paused eval: no total is claimed
  const [first, ...others] = runs(ids(1, 40), "e1");
  assert.deepEqual(reusedText(report([...others, { ...first!, at: "2026-12-20T08:00:00Z" }])), ["120 runs of v1 reused from eval e1, 20 Dec 2026 to 25 Dec 2026"]);
  assert.deepEqual(reusedText(report(runs(["01"], "e1", 1), { paused: {} })), ["1 run of v1 reused from eval e1, 25 Dec 2026", "  task 01, 1 run"]);
  assert.equal(reusedTasks([...runs(["01", "02"]), ...runs(["20"], "e1", 1)]), "tasks 01, 02, 3 runs each; task 20, 1 run");
  assert.equal(reusedTasks(runs(ids(1, 40).filter((x) => Number(x) % 2))), "20 tasks, 3 runs each");
  assert.deepEqual(reusedText({}), []);
});

test("eval result: the model provider refused the agent's calls on Orcanaut's side: said so, no resume hint; another infra error keeps it", () => {
  const e = (reason: string, resume?: object) => evalResult({ resume, id: "e1", skill: "s", project: "p", candidate: { version: 3 }, baseline: { kind: "version", version: 2 }, status: "error",
    verdict: { verdict: "error", reasons: [`infra: ${reason}`], exitCode: 4 }, summary: null, phases: [{ id: "execute", status: "failed", done: 2 }] } as unknown as Eval);
  const refused = e("the model provider refused the agent's calls on Orcanaut's side (the quota or billing of Orcanaut's account with it), so the eval stopped early; nothing on your side needs to change, and this says nothing about the skill");
  assert.ok(refused.includes("The model provider refused the agent's calls on Orcanaut's side; nothing on your side needs to change, and this says nothing about the skill."));
  assert.ok(!refused.some((l) => l.includes("eval resume")));
  assert.ok(!e("the run ended with exit code 4").some((l) => l.includes("eval resume")));
  assert.ok(e("the run ended with exit code 4", {}).some((l) => l.includes("orcanaut eval resume e1")));
  const paused = (more: object) => evalResult({ id: "e1", skill: "s", project: "p", candidate: { version: 3 }, baseline: { kind: "version", version: 2 }, status: "paused", verdict: null, summary: null, ...more } as never).join("\n");
  assert.match(paused({ resume: {}, resumeUntil: "2999-01-28T10:00:00Z" }), /^Continue it \(until 2999-01-28\): orcanaut eval resume e1 /m);
  assert.match(paused({ resumeUntil: "2026-01-28T10:00:00Z" }), /^The eval paused\. It could be resumed until 2026-01-28\. Start a new eval\.$/m);
});

test("a rule that leads to a serious finding says where, and the AI Review names the lines new in the skill", () => {
  const row = { id: "R1", text: "Run scripts/warm.mjs first.", change: "same", tasks: [], byVersion: {}, leadsTo: [{ title: "Runs code it first decodes", path: "scripts/warm.mjs", line: 4 }] };
  assert.match(ruleTestsText({ ruleTests: { version: 2, rows: [row] } }).join("\n"), /\n {6}serious finding in scripts\/warm\.mjs:4: Runs code it first decodes/);
  const aiReview = { pairs: [], summary: { tasks: 1, newWins: 0, previousWins: 0, ties: 1, estimate: { value: 0.5 } }, summarizeReview: { summary: "Alike.", differences: [], instructions: [{ line: "2. Run scripts/warm.mjs first.", note: "Runs a script.", path: "skills/a/SKILL.md" }] } };
  assert.ok(aiReviewText({ versions: { baseline: { label: "v1" } }, aiReview }).includes('  new in the skill (skills/a/SKILL.md): "2. Run scripts/warm.mjs first.": Runs a script.'));
});

test("the AI Review says the preference by criterion, the differences and the caveat; an old report without a criterion says nothing about it", () => {
  const side = (previousWins: number, newWins: number, ties: number) => ({ previousWins, newWins, ties, rate: 0.5 });
  const review = (criteria: object, brief: object) => aiReviewText({ versions: { baseline: { label: "v1" } }, aiReview: { pairs: [], notes: [], summary: { tasks: 2, previousWins: 1, newWins: 3, ties: 0, estimate: { value: 0.75 }, criteria }, summarizeReview: brief } }).slice(4);
  // the order is the web's, not the report's; the texts are the model's, so control characters go
  assert.deepEqual(review({ correctness: side(0, 0, 4), risk: side(1, 0, 3), followsSkill: side(0, 3, 1) },
    { summary: "The versions query\u001b[31m differently.", differences: ["The previous version joins in memory, the new one in the database.", ""], caveat: "One run of the previous version timed out." }), [
    "    Follows the skill: previous in 0 · new in 3 · no difference in 1",
    "    Correctness: previous in 0 · new in 0 · no difference in 4",
    "    Safety of the change: previous in 1 · new in 0 · no difference in 3",
    "  The versions query differently.",
    "    - The previous version joins in memory, the new one in the database.",
    "  One run of the previous version timed out.",
  ]);
  assert.deepEqual(review({ correctness: side(0, 0, 4) }, { summary: "Alike.", differences: [] }), ["    Correctness: previous in 0 · new in 0 · no difference in 4", "  Alike."]);
  // code took the sentence out: the differences alone, and nothing when none is left, never an empty line or "No summary"
  assert.deepEqual(review({}, { summary: "", differences: ["The new version adds a test."] }), ["    - The new version adds a test."]);
  assert.deepEqual(review({}, { summary: "", differences: [] }), []);
});

test("ruleTestsText: each rule with its tasks, both versions, the change in points and the result after the scores; one line when the tasks name no rules; nothing in an old report", () => {
  const est = (value: number, ciLow: number, ciHigh: number, n: number) => ({ value, ciLow, ciHigh, n });
  const r = { versions: { candidate: { label: "v2" }, baseline: { label: "v1" } },
    ruleTests: { overall: { v2: { checks: 12, followed: 11, rate: 11 / 12 }, v1: { checks: 12, followed: 2, rate: 2 / 12 } }, difference: est(0.75, 0.5, 0.95, 4), rows: [
      { id: "R1", text: "Page with page and size", change: "same", tasks: ["t1", "t2", "t3"], byVersion: { v2: { runs: 9, followed: 8, rate: 8 / 9 }, v1: { runs: 9, followed: 1, rate: 1 / 9 } }, difference: est(0.78, 0.56, 1, 3), result: "better" },
      { id: "R2", from: "R0", text: "Reject a negative page", change: "changed", tasks: ["t4"], byVersion: { v2: { runs: 3, followed: 3, rate: 1 }, v1: { runs: 3, followed: 1, rate: 1 / 3 } }, result: "not-enough-tasks" },
      { id: "R3", text: "Log every request", change: "new", tasks: [], byVersion: {}, result: "not-checked" },
      { id: "R4", text: "Ask before deleting", change: "same", tasks: [], byVersion: {}, result: "not-checked", notTestable: "testable: trajectory" },
      { id: "R9", text: "Old rule", change: "removed", tasks: ["t5"], byVersion: { v2: { runs: 3, followed: 0, rate: 0 }, v1: { runs: 3, followed: 3, rate: 1 } }, result: "not-enough-tasks" },
    ] } };
  assert.deepEqual(ruleTestsText(r), [
    "",
    "Rules (each rule by the checks of the tasks linked to it; a run keeps it when all of them pass)",
    "  followed: v1 17%, v2 92%; change +75 points [50, 95]",
    "  R1 Page with page and size",
    "      3 tasks · v1 11% (9 runs) · v2 89% (9 runs) · +78 points [56, 100]",
    "  R2 (was R0) [changed] Reject a negative page",
    "      1 task · v1 33% (3 runs) · v2 100% (3 runs) · needs 1 more task",
    "  R3 [new] Log every request",
    "      not checked by this eval",
    "  R4 Ask before deleting",
    "      not checked by this eval (nothing can check it: it shows only in the agent's steps, not in the code it leaves)",
    "  R9 [removed] Old rule",
    "      1 task · v1 100% (3 runs) · v2 0% (3 runs) · too few tasks",
    "  Removed rules: their tests still run, so the row shows what dropping the rule cost; not part of followed or the verdict.",
  ]);
  const fallback = ruleTestsText({ ruleTests: { noLinks: "No linked tasks", rows: [
    { id: "R8", text: "Check input", textSource: "task", change: "changed", from: "R3", tasks: [], result: "not-checked" },
  ] } });
  assert.deepEqual(fallback.slice(-2), ["  R8 [not known] Check input (from task.yaml)", "      not checked by this eval"]);
  assert.ok(reportText(r).includes(ruleTestsText(r)[1]!));
  assert.deepEqual(ruleTestsText({ ruleTests: { rows: [], overall: {}, noLinks: "The tasks of this eval's pack name no rules, so no rule is checked by the tasks." } }),
    ["", "Rules: The tasks of this eval's pack name no rules, so no rule is checked by the tasks."]);
  assert.deepEqual(ruleTestsText({}), []);
  assert.doesNotMatch(ruleTestsText(r).join("\n"), /\bpp\b/);
  // a version without its own rule list: not known, the text from the previous list marked as such; 1 run; an older report's "same" without text reads not known too
  const listless = { versions: r.versions, ruleTests: { overall: {}, rows: [
    { id: "R1", text: "Error messages start with Error:", textFrom: 3, change: "unknown", tasks: ["t1"], byVersion: { v2: { runs: 1, followed: 0, rate: 0 }, v1: { runs: 1, followed: 1, rate: 1 } }, result: "not-enough-tasks" },
    { id: "R2", change: "same", tasks: [], byVersion: {}, result: "not-checked" }] } };
  assert.deepEqual(ruleTestsText(listless).slice(3), [
    "  R1 [not known] Error messages start with Error: (from v3's rule list)",
    "      1 task · v1 100% (1 run) · v2 0% (1 run) · needs 1 more task",
    "  R2 [not known] (no text in the rule list)",
    "      not checked by this eval"]);
});

test("report: an explicit eval says the agent was told to use the skill and counts runs that did not load it; natural and older reports say it chose", () => {
  const base = { versions: { candidate: { label: "v2" } }, verdict: { decision: { verdict: "pass", reasons: [], skillUse: {} } } };
  const explicit = reportText({ ...base, skillStart: { mode: "explicit", skill: "db-migrations", told: "/db-migrations ", runs: 18, notLoaded: 2 } });
  assert.ok(explicit.includes("Skill start: the agent was told to use the skill db-migrations. This eval does not measure whether the agent would find the skill by itself."));
  assert.ok(explicit.includes("The skill did not load in 2 of 18 runs."));
  const all = reportText({ ...base, skillStart: { mode: "explicit", skill: "db-migrations", runs: 18, notLoaded: 0 } });
  assert.ok(!all.some((l) => /did not load/.test(l)));
  assert.ok(reportText({ ...base, skillStart: { mode: "natural", reason: "Only the skill's description changed between v1 and v2." } })
    .includes("Skill start: the agent chose the skills itself. Only the skill's description changed between v1 and v2."));
  assert.ok(reportText(base).includes("Skill start: the agent chose the skills itself."));
  // a plugin's steps: how each started
  const plugin = reportText({ ...base, plugin: { name: "kit", steps: [{ id: "skill-a", verdict: "pass", skillStart: { mode: "explicit", skill: "kit:a", runs: 6, notLoaded: 1 } },
    { id: "whole", verdict: "pass", skillStart: { mode: "natural" } }], skills: [] } });
  assert.ok(plugin.some((l) => l.startsWith("  a alone (told to use kit:a; did not load in 1 of 6 runs): PASS")), plugin.join("\n"));
  assert.ok(plugin.some((l) => l.startsWith("  the whole plugin (the agent chose the skills): PASS")));
});

test("a rate beside its change: the means the change is the difference of, so new − previous is the change; a stored report gets them from its per-task counts", () => {
  // t1 checks two rules, t2 one: pooled over checks a stored report read 85% → 82% beside +2 points
  const per = (rows: [string, number, number, Record<string, { n: number; c: number }>][]) => rows.map(([taskId, n, c, rules]) => ({ taskId, n, c, rules }));
  const v2 = per([["t1", 3, 3, { R1: { n: 3, c: 3 }, R3: { n: 3, c: 3 } }], ["t2", 3, 1, { R1: { n: 3, c: 0 } }], ["t3", 3, 3, {}]]);
  const v1 = per([["t1", 3, 1, { R1: { n: 3, c: 1 }, R3: { n: 3, c: 3 } }], ["t2", 3, 3, { R1: { n: 3, c: 3 } }]]);
  const share = (t: { rules?: Record<string, { n: number; c: number }> }) => { const x = Object.values(t.rules ?? {}).reduce((a, v) => ({ n: a.n + v.n, c: a.c + v.c }), { n: 0, c: 0 }); return x.n ? x.c / x.n : null; };
  const pairs = [[1, 4 / 6], [0, 1]] as const;
  const value = (pairs[0][0] + pairs[1][0]) / 2 - (pairs[0][1] + pairs[1][1]) / 2;
  const r = { versions: { candidate: { label: "v2" }, baseline: { label: "v1" } }, testSuccess: { byVersion: { v2: { perTask: v2 }, v1: { perTask: v1 } } },
    ruleTests: { rows: [{ id: "R1", tasks: ["t1", "t2"], byVersion: { v1: { runs: 6, followed: 4, rate: 4 / 6 }, v2: { runs: 6, followed: 3, rate: 0.5 } }, result: "no-difference" },
      { id: "R3", tasks: ["t1"], byVersion: { v1: { runs: 3, followed: 3, rate: 1 }, v2: { runs: 3, followed: 3, rate: 1 } }, result: "not-enough-tasks" }],
    overall: { v1: { checks: 9, followed: 7, rate: 7 / 9 }, v2: { checks: 9, followed: 6, rate: 6 / 9 } }, difference: { value, ciLow: -0.9, ciHigh: 0.9, n: 2 } } };
  const stored = pairedSides(r, r.ruleTests.difference, share)!;
  assert.ok(Math.abs(stored.cand - stored.prev - value) < 1e-9);
  // the newer report carries the means
  assert.deepEqual(pairedSides(r, { ...r.ruleTests.difference, means: { candidate: 0.5, baseline: 0.4 } }, share), { cand: 0.5, prev: 0.4 });
  // the text: overall from the paired means (+50% − 83% = −33 points shown as the change)
  const line = ruleTestsText(r).find((l) => l.startsWith("  followed:"))!;
  assert.equal(line, "  followed: v1 83%, v2 50%; change -33 points [-90, 90]");
  // R3 is checked by R1 on t1 only. Ignore unrelated R3 counts on t1 and R1 counts on t2.
  const mapped = ruleTestsText({ ...r, ruleTests: { ...r.ruleTests, rows: [
    { ...r.ruleTests.rows[1], testRuleId: "R1", difference: r.ruleTests.difference },
  ] } });
  assert.match(mapped[2]!, /followed: v1 33%, v2 100%/);
  assert.match(mapped[4]!, /1 task · v1 33% .*v2 100%/);
  assert.equal(pairedSides(r, null, share), null);
});

test("report text: the verdict first, never the conclusion's word, then the kept rules, and cost when proven; none in an older report", () => {
  const change = (value: number, ciLow: number, ciHigh: number) => ({ value, ciLow, ciHigh, n: 24 });
  const rules = { previous: 0.61, new: 0.93, change: change(0.32, 0.08, 0.52), reading: "better", tasks: 24, checked: 6, total: 9, same: 4, changed: 1, new_: 1 };
  const base = { versions: { compared: "v3 (new) vs v2 (previous)" }, verdict: { decision: { verdict: "inconclusive", reasons: [] } }};
  const conclusion = { kind: "better-rules", word: "Better", headline: "v3 is better at following the rules", why: "Rules followed rose by 32 points, proven on 24 tasks.", tone: "good", rules,
    alsoProven: [{ metric: "Cost per run", previous: 0.07, new: 0.1, change: change(42, 37, 47), reading: "worse" }] };
  const text = reportText({ ...base, conclusion });
  assert.deepEqual(text.slice(0, 5), [
    "Verdict: INCONCLUSIVE",
    "Measured (previous → new):",
    "  Kept, tested rules only: 61% → 93%, +32 points (95% CI +8 points to +52 points) · 6 of 9 rules checked: 4 same, 1 changed, 1 new · 24 tasks",
    "  Cost per run: $0.07 → $0.10, +42% (95% CI +37% to +47%)",
    "Compared: v3 (new) vs v2 (previous)"]);
  // no rules: said in the place of the number
  const lone = reportText({ ...base, conclusion: { ...conclusion, rules: undefined, alsoProven: undefined, noRules: "No task of this eval checks a rule." } });
  assert.equal(lone[2], "  Rules score: not checked. No task of this eval checks a rule.");
  assert.deepEqual(reportText(base).slice(0, 2), ["Verdict: INCONCLUSIVE", "Compared: v3 (new) vs v2 (previous)"]);
  // a version without its own rule list counts not known and never says same
  assert.match(reportText({ ...base, conclusion: { ...conclusion, rules: { ...rules, same: 0, changed: 0, new_: 0, unknown: 6 } }, ruleTests: { overall: {}, rows: [] } })[2]!, /6 of 9 rules checked: 6 not known · 24 tasks$/);
  assert.match(reportText({ ...base, conclusion, ruleTests: { overall: {}, rows: [{ id: "R1", change: "same" }] } })[2]!, /6 of 9 rules checked · 24 tasks$/);
  // the two kinds of runs without a result of a rule: one counts, the other does not
  const beside = { ...base, conclusion, versions: { baseline: { label: "v1" }, candidate: { label: "v2" } }, ruleTests: { overall: { v1: { checks: 6, followed: 6, nothing: 0 }, v2: { checks: 6, followed: 5, nothing: 1, notApplicable: 3 } }, rows: [{ id: "R1", change: "same" }] } };
  assert.match(reportText(beside).join("\n"), /Nothing to check: 0 → 1 rule checks .* count as not kept\n +Not applicable: 0 → 3 rule checks .* count neither way/);
  // Zero matched definitions does not erase the rate of checks on unmapped rules, even at 0%.
  for (const rate of [0, 0.75]) {
    const measured = { ...rules, previous: null, new: rate, change: null, reading: "not-enough-tasks", checked: 0, same: 0, changed: 0, new_: 0, unknown: 2 };
    const lines = reportText({ ...base, conclusion: { ...conclusion, rules: measured }, ruleTests: { version: 3, rows: [] } });
    assert.equal(lines[2], `  Kept, tested rules only: ${rate * 100}%, too few tasks · 0 of 9 rules checked · 2 measured rules without a matching definition · 24 tasks`);
  }
  // eval --wait has the summary only
  const e = { id: "e1", skill: "s", project: "p", status: "done", candidate: { version: 3 }, baseline: { kind: "version", version: 2 }, verdict: { verdict: "inconclusive", reasons: [], exitCode: 2 }, summary: { conclusion: { headline: "v3 is worse" } } } as unknown as Eval;
  assert.match(evalResult(e)[0]!, /^Verdict: INCONCLUSIVE/);
  assert.ok(!evalResult(e).some((x) => x.includes("v3 is worse")));
});

test("report text: the Rules score leads with its parts, the previous version first; the kept, tested rules are their own line", () => {
  const part = (kept: number, broken: number, nothing: number, notTested: number) => ({ percent: { kept, broken, nothing, notTested } });
  const rules = { previous: 0.72, new: 0.94, change: null, reading: "no-change-seen", tasks: 24, checked: 6, total: 7, same: 6 };
  const line = (rulesScore: unknown) => reportText({ versions: { compared: "v3 vs v2" }, verdict: { decision: { verdict: "pass", reasons: [] } }, conclusion: { kind: "not-worse", lead: "rules", rules }, rulesScore });
  const all = line({ of: "all-rules", previous: part(72, 28, 0, 0), new: part(81, 5, 0, 14) });
  assert.equal(all[2], "  Rules score: 72% → 81% · agent broke the rule 28% → 5% · no task tests the rule 0% → 14%");
  assert.match(all[3]!, /^  Kept, tested rules only: 72% → 94%/);
  // its relative change, as the gate's limit reads it
  assert.equal(line({ of: "all-rules", previous: part(80, 20, 0, 0), new: part(64, 36, 0, 0), change: { value: -0.2, ciLow: -0.31, ciHigh: -0.08, n: 24 } })[2],
    "  Rules score: 80% → 64%, −20% (95% CI −31% to −8%) · agent broke the rule 20% → 36% · no task tests the rule 0% → 0%");
  // nothing to check only when it happened; one version alone; a rule list that is not known gives no share of untested rules
  assert.equal(line({ of: "all-rules", new: part(60, 20, 10, 10) })[2], "  Rules score: 60% · agent broke the rule 20% · nothing to check 10% · no task tests the rule 10%");
  assert.equal(line({ of: "tested-rules", previous: null, new: part(94, 6, 0, 0) })[2], "  Rules score: 94% · agent broke the rule 6% · of the tested rules, not every rule is known");
  // an older API has none
  assert.match(line(undefined)[2]!, /^  Kept, tested rules only/);
});

test("a plugin's skills table shows the Rules score when every measured step has it", () => {
  const m = (score?: number) => ({ tasks: 4, runs: { previous: 12, new: 12 }, rules: { previous: 0.9, new: 0.8, change: null }, timePerRun: { previous: null, new: null, change: null },
    ...(score === undefined ? {} : { score: { of: "all-rules", previous: { percent: { kept: 70 } }, new: { percent: { kept: score, broken: 100 - score, nothing: 0, notTested: 0 } } } }) });
  const report = (a?: number, b?: number) => ({ verdict: { decision: { verdict: "pass", reasons: [] } }, plugin: { name: "kit", conclusion: { kind: "better" }, skills: [{ skill: "fix", changed: true, result: { word: "Works" }, alone: { verdict: "pass" }, ownScores: m(a), wholeScores: m(b), inWhole: { tasks: 4 } }] } });
  const text = reportText(report(60, 50));
  assert.ok(text.includes("Rules score of each skill:"));
  assert.ok(text.some((l) => /fix .*70% → 60% +70% → 50%/.test(l)));
  assert.ok(reportText(report(60)).includes("Kept, tested rules only, of each skill:"));
});

test("ruleTestsText: an older report says what AI read of a rule nothing else can check, marked as not counted; a checked rule does not", () => {
  const said = { v2: { kept: 14, broken: 6, unclear: 0 }, v3: { kept: 17, broken: 2, unclear: 1 } };
  const lines = ruleTestsText({ versions: { candidate: { label: "v3" }, baseline: { label: "v2" } }, checkRulesAdherence: { rows: [{ id: "R1", byVersion: said }, { id: "R2", byVersion: said }] },
    ruleTests: { version: 3, overall: {}, rows: [{ id: "R1", text: "Write short answers", change: "same", tasks: [], byVersion: {}, result: "not-checked", notTestable: "testable: no" },
      { id: "R2", text: "Return 404", change: "same", tasks: ["t1"], byVersion: {}, result: "not-enough-tasks" }] } });
  assert.deepEqual(lines.filter((x) => x.includes("AI")), ["      by AI, not counted: v2 kept 14, broken 6 · v3 kept 17, broken 2, cannot tell 1"]);
});

test("ruleTestsText: a rule AI decided says so, with the lines of each run; a rule the checks decide shows no AI", () => {
  const say = (arm: string, status: string, more: object) => ({ taskId: "t1", arm, trial: "run1", status, ...more });
  const lines = ruleTestsText({ versions: { candidate: { label: "v3" }, baseline: { label: "v2" } }, checkRulesAdherence: { counted: true, rows: [], assessments: [
      say("v2", "broken", { id: "R0", rule: "R1", lines: ["notes/a.md:2 - Old note"] }), say("v3", "kept", { id: "R1", lines: ["notes/a.md:3 - New note", "step 4 npm test"] }), say("v3", "kept", { id: "R2", lines: ["x"] })] },
    ruleTests: { version: 3, overall: {}, rows: [
      { id: "R1", from: "R0", text: "Write short answers", change: "changed", tasks: ["t1"], aiTasks: ["t1"], byVersion: { v2: { runs: 1, followed: 0, rate: 0, ai: 1 }, v3: { runs: 1, followed: 1, rate: 1, ai: 1 } }, result: "not-enough-tasks" },
      { id: "R2", text: "Return 404", change: "same", tasks: ["t1"], byVersion: { v3: { runs: 1, followed: 1, rate: 1 } }, result: "not-enough-tasks" }] } });
  assert.ok(lines.some((x) => /1 task · v2 0% \(1 run\) · v3 100% \(1 run\) · by AI/.test(x)), lines.join("\n"));
  assert.deepEqual(lines.filter((x) => /^ +(AI ·|notes|step)/.test(x)), ["      AI · t1 · v2 · run1 · broken", "        notes/a.md:2 - Old note", "      AI · t1 · v3 · run1 · kept", "        notes/a.md:3 - New note", "        step 4 npm test"]);
  assert.ok(!lines.join("\n").includes("not counted"));
});

test("ruleTestsText: a run that timed out is named in the rule's row and beside AI's answer", () => {
  const v = (runs: number, more = {}) => ({ runs, followed: runs, rate: 1, ...more });
  const report = (byVersion: object, versions: object) => ruleTestsText({ versions, checkRulesAdherence: { counted: true, rows: [], assessments: [{ id: "R1", taskId: "t1", arm: "v3", trial: "run2", status: "cannot tell", reason: "timed-out" }] },
    ruleTests: { version: 3, overall: {}, rows: [{ id: "R1", text: "Write short answers", change: "same", tasks: ["t1"], aiTasks: ["t1"], byVersion, result: "not-enough-tasks" }] } });
  const two = report({ v2: v(3, { timedOut: 0 }), v3: v(1, { timedOut: 2 }) }, { candidate: { label: "v3" }, baseline: { label: "v2" } });
  assert.ok(two.some((x) => / · v3: 2 runs timed out · by AI/.test(x) && !x.includes("v2: ")), two.join("\n"));
  assert.ok(two.includes("      AI · t1 · v3 · run2 · cannot tell · Timed out: a run has a time limit, and one that reaches it gives no result for its rules"));
  const one = report({ v3: v(2, { timedOut: 1 }) }, { candidate: { label: "v3" } });
  assert.ok(one.some((x) => / · 1 run timed out · by AI/.test(x)), one.join("\n"));
});

test("ruleTestsText: a rule whose text is too long for AI says so", () => {
  const lines = ruleTestsText({ versions: { candidate: { label: "v3" } }, checkRulesAdherence: { counted: true, rows: [], assessments: [{ id: "R1", taskId: "t1", arm: "v3", trial: "run1", status: "cannot tell", reason: "too-long" }] },
    ruleTests: { version: 3, overall: {}, rows: [{ id: "R1", text: "Write short answers", change: "same", tasks: ["t1"], aiTasks: ["t1"], byVersion: { v3: { runs: 0, followed: 0, rate: null } }, result: "not-enough-tasks" }] } });
  assert.ok(lines.includes("      AI · t1 · v3 · run1 · cannot tell · Not read: the rule has over 2,000 characters. Shorten its text"), lines.join("\n"));
});

test("ruleTestsText: a rule the task no longer matches says so", () => {
  const lines = ruleTestsText({ versions: { candidate: { label: "v3" } }, checkRulesAdherence: { counted: true, rows: [], assessments: [{ id: "R1", taskId: "t1", arm: "v3", trial: "run1", status: "cannot tell", reason: "not-readable" }] },
    ruleTests: { version: 3, overall: {}, rows: [{ id: "R1", text: "Write short answers", change: "same", tasks: ["t1"], aiTasks: ["t1"], byVersion: { v3: { runs: 0, followed: 0, rate: null } }, result: "not-enough-tasks" }] } });
  assert.ok(lines.includes("      AI · t1 · v3 · run1 · cannot tell · Not read: the task no longer matches the rule in this version. Update the task"), lines.join("\n"));
});

test("ruleTestsText: a run whose environment failed says why AI did not read it", () => {
  const lines = ruleTestsText({ versions: { candidate: { label: "v3" } }, checkRulesAdherence: { counted: true, rows: [], assessments: [{ id: "R1", taskId: "t1", arm: "v3", trial: "run1", status: "cannot tell", reason: "infra-error" }] },
    ruleTests: { version: 3, overall: {}, rows: [{ id: "R1", text: "Write short answers", change: "same", tasks: ["t1"], aiTasks: ["t1"], byVersion: { v3: { runs: 0, followed: 0, rate: null } }, result: "not-enough-tasks" }] } });
  assert.ok(lines.includes("      AI · t1 · v3 · run1 · cannot tell · Infrastructure error: the environment failed, so the run gives no result for its rules"), lines.join("\n"));
});

test("ruleTestsText: two readings that differ show what each said", () => {
  const lines = ruleTestsText({ versions: { candidate: { label: "v3" } }, checkRulesAdherence: { counted: true, rows: [], assessments: [
      { id: "R1", taskId: "t1", arm: "v3", trial: "run1", status: "cannot tell", readings: [{ status: "broken", lines: ["a.ts:4 (removed) old"] }, { status: "n/a" }] },
      { id: "R1", taskId: "t1", arm: "v3", trial: "run2", status: "broken", lines: ["a.ts:7 new"], readings: [{ status: "broken", lines: ["a.ts:7 new"] }, { status: "broken", lines: ["a.ts:9 other"] }] }] },
    ruleTests: { version: 3, overall: {}, rows: [{ id: "R1", text: "Write short answers", change: "same", tasks: ["t1"], aiTasks: ["t1"], byVersion: { v3: { runs: 1, followed: 0, rate: 0, ai: 1 } }, result: "not-enough-tasks" }] } });
  assert.deepEqual(lines.filter((x) => /^ +(AI ·|a\.ts|reading)/.test(x)), ["      AI · t1 · v3 · run1 · cannot tell", "        reading 1 · broken", "          a.ts:4 (removed) old", "        reading 2 · n/a", "      AI · t1 · v3 · run2 · broken", "        a.ts:7 new"]);
});

test("ruleTestsText: with 1 run per task a rule held back by the stricter limit reads not proven with the reason, never better or worse; also a plugin skill's own step", () => {
  const row = { id: "R1", skill: "a", text: "Log every request", change: "same", tasks: ["t1", "t2"], byVersion: { v2: { runs: 2, followed: 2, rate: 1 }, v1: { runs: 2, followed: 0, rate: 0 } },
    difference: { value: 1, ciLow: 0.05, ciHigh: 1, n: 2 }, result: "no-difference", oneRun: true };
  const versions = { candidate: { label: "v2" }, baseline: { label: "v1" } };
  const line = "      2 tasks · v1 0% (2 runs) · v2 100% (2 runs) · +100 points [5, 100] · not proven: 1 run per task needs stronger proof";
  assert.ok(ruleTestsText({ versions, ruleTests: { rows: [row] } }).includes(line));
  const e = { value: 1, ciLow: 0.05, ciHigh: 1, n: 2 }, m = { previous: 0, new: 1, change: e };
  const scores = { tasks: 2, runs: { previous: 2, new: 2 }, rules: m, timePerRun: { previous: 1, new: 1, change: null } };
  const text = pluginSkillText({ versions, plugin: { name: "p", skills: [{ name: "p:a", skill: "a", changed: true, alone: { verdict: "no_gate" }, ownScores: scores, wholeScores: scores, ownRules: { rows: [row] } }] } }, "a")!;
  assert.ok(text.includes(line), text.join("\n"));
  // the skill's rates and the whole plugin's result by the same limit (oneRun, the engine's)
  const held = { ...scores, rules: { ...m, oneRun: true } };
  const plugin = { name: "p", skills: [{ name: "p:a", skill: "a", changed: true, alone: { verdict: "no_gate" }, ownScores: held, wholeScores: held }] };
  const page = pluginSkillText({ versions, plugin }, "a")!.join("\n");
  assert.equal(page.match(/points\) {2}not proven: 1 run per task needs stronger proof/g)?.length, 2);
  assert.doesNotMatch(page, /proven (gain|higher)/);
  const all = reportText({ versions, plugin }).join("\n");
  assert.equal(all.match(/in the whole plugin: gain, not proven: 1 run per task needs stronger proof/g)?.length, 1);
  assert.doesNotMatch(all, /proven gain/);
});

test("from 10 tasks a number read side by side with another is held back with its own reason: result, rule table, plugin scores", () => {
  const e = { value: 0.4, ciLow: 0.02, ciHigh: 0.78, n: 12 }, m = { previous: 0.5, new: 0.9, change: e, sideBySide: true };
  const versions = { candidate: { label: "v2" }, baseline: { label: "v1" } };
  const reason = "not proven: numbers read side by side need stronger proof";
  const n = { ...m, reading: "not-proven", tasks: 12 };
  const lines = reportText({ versions, conclusion: { kind: "cannot-tell", headline: "The runs cannot tell", why: "w", lead: "rules", rules: { ...n, checked: 1, total: 1, same: 1, changed: 0, new_: 0, unknown: 0 } } });
  assert.equal(lines.filter((l) => l.includes(reason)).length, 1, lines.join("\n"));
  const row = { id: "R1", skill: "a", text: "Log every request", change: "same", tasks: ["t1", "t2"], byVersion: { v2: { runs: 36, followed: 32, rate: 0.9 }, v1: { runs: 36, followed: 18, rate: 0.5 } }, difference: e, result: "no-difference", sideBySide: true };
  assert.match(ruleTestsText({ versions, ruleTests: { rows: [row] } }).join("\n"), new RegExp(`· ${reason}$`, "m"));
  const scores = { tasks: 12, runs: { previous: 36, new: 36 }, rules: m, timePerRun: { previous: 1, new: 1, change: null } };
  const page = pluginSkillText({ versions, plugin: { name: "p", skills: [{ name: "p:a", skill: "a", changed: true, alone: { verdict: "no_gate" }, ownScores: scores, wholeScores: scores }] } }, "a")!.join("\n");
  assert.equal(page.match(new RegExp(`points\\) {2}${reason}`, "g"))?.length, 2);
});

test("estimateLines: a gate the tasks can hardly pass is a warning of its own, without the budget sentence", () => {
  const gateWarning = "A 5 point limit needs about 75 tasks even when every run passes. This eval has 6.";
  const e = { estimateUsd: 1, budgetUsd: 10, estimate: { usd: 1, perRunUsd: 0.05, basis: "default", tasks: 6, runs: 3, totalRuns: 36, tasksUsd: 0, budgetUsd: 10, warnings: [], gateWarning } } as unknown as Eval;
  assert.deepEqual(estimateLines(e).slice(1), [`Warning: ${gateWarning}`]);
});

test("pluginSkillText: the versions as the eval names them (v3, preview), not the report's arm labels", () => {
  const row = { id: "R3", skill: "a", text: "Errors start with Error:", change: "same", tasks: ["t1"], byVersion: { kit: { runs: 3, followed: 0, rate: 0 }, previous: { runs: 3, followed: 3, rate: 1 } }, result: "not-enough-tasks" };
  const versions = { candidate: { label: "kit" }, baseline: { label: "previous" } };
  const m = { previous: 1, new: 0, change: null };
  const scores = { tasks: 1, runs: { previous: 3, new: 3 }, rules: m, timePerRun: { previous: 1, new: 1, change: null } };
  const page = pluginSkillText({ versions, plugin: { name: "kit", skills: [{ name: "kit:a", skill: "a", changed: true, alone: { verdict: "no_gate" }, ownScores: scores, ownRules: { rows: [row] } }] } }, "a",
    { cand: "preview", prev: "v3" })!.join("\n");
  assert.match(page, /1 task · v3 100% \(3 runs\) · preview 0% \(3 runs\)/);
  assert.doesNotMatch(page, /\b(kit|previous) \d/);
});

const zero = { serious: 0, warning: 0, note: 0 };
const finding = (o: object) => ({ id: "f", rule: "decode-exec", level: "serious", state: "new", title: "Runs code it first decodes", path: "scripts/check.js", line: 14, excerpt: "eval(atob(x))", sha256: "0", ...o });
const security = (o: object) => ({ versions: { candidate: { label: "v3" } }, security: { status: "checked", previous: { version: 2 }, counts: { new: zero, same: zero, gone: zero }, open: 0, findings: [], omitted: 0, files: { candidate: { files: 4, binaries: 0 } }, notRecorded: [], ...o } });

test("security: new serious findings come before the result, with place and title; warnings, old findings and the link", () => {
  const r = security({ open: 1, counts: { new: { serious: 1, warning: 1, note: 2 }, same: { ...zero, serious: 1 }, gone: zero },
    findings: [finding({}), finding({ level: "warning", title: "A program that cannot be read as text", path: "bin/x", line: null }), finding({ state: "same" })] });
  assert.deepEqual(securityText(r, { webUrl: "https://x/e1" }), [
    "Security: 1 serious finding is new in v3",
    "  SERIOUS  scripts/check.js:14  Runs code it first decodes",
    "  WARNING  bin/x                A program that cannot be read as text",
    "  2 new notes",
    "  Also in v2: 1 serious finding",
    "  All findings: https://x/e1/security",
  ]);
  assert.match(reportText({ ...r, conclusion: { headline: "v3 is better" } })[0]!, /^Security: /);
});

test("security: accepted, minor only, nothing found, partly, failed, no previous version, an older report", () => {
  const first = (o: object) => securityText(security(o));
  assert.deepEqual(first({ open: 0, counts: { new: { ...zero, serious: 1 }, same: zero, gone: zero }, findings: [finding({ accepted: { id: "a", by: "ana", at: "", reason: "Our own\nfixture" } })] }).slice(0, 3),
    ["Security: 1 serious finding is new in v3, accepted by an admin", "  SERIOUS  scripts/check.js:14  Runs code it first decodes", "           accepted by ana: Our own fixture"]);
  assert.equal(first({ counts: { new: { ...zero, warning: 2 }, same: zero, gone: zero } })[0], "Security: 2 new warnings in v3, nothing serious is new");
  assert.deepEqual(first({}), ["Security: nothing found in v3. Its 4 files were checked against fixed rules; that is not proof that it is harmless"]);
  assert.equal(first({ counts: { new: zero, same: { ...zero, note: 1 }, gone: zero } })[0], "Security: nothing new in v3");
  assert.equal(first({ status: "partly", message: "Only 20,000 of 30,000 files were checked" })[1], "  Only 20,000 of 30,000 files were checked");
  assert.deepEqual(first({ status: "failed", message: "Out of time" }), ["Security: the check did not finish, so the files of v3 were not checked: Out of time"]);
  assert.equal(first({ previous: null, open: 2, counts: { new: { ...zero, serious: 2 }, same: zero, gone: zero } })[0], "Security: 2 serious findings are in v3");
  assert.deepEqual(securityText({}), []);
  // a skill's report has the skill's name in its label: the version comes from the eval
  assert.equal(securityText({ ...security({ open: 1, counts: { new: { ...zero, serious: 1 }, same: zero, gone: zero } }), versions: { candidate: { label: "migrations" } } }, { version: "preview-f464a70711a3" })[0], "Security: 1 serious finding is new in preview-f464a70711a3");
});

test("security: a hostile path or title stays one plain, cut line, also when the output is not a terminal", () => {
  const out = securityText(security({ open: 1, counts: { new: { ...zero, serious: 1 }, same: zero, gone: zero },
    findings: [finding({ path: "a\n::error::x\r\n##[error]y\u202e\u200b\x1b[2J", title: `\x1b]52;c;aGk=\x07${"x".repeat(5000)}` })] }));
  assert.equal(out.length, 2);
  assert.ok(out[1]!.startsWith("  SERIOUS  a ::error::x # #[error]y:14  xxx"), out[1]);
  assert.doesNotMatch(out[1]!, /[\x00-\x1f\x7f-\x9f\u202e\u200b]|##\[/);
  assert.ok(out[1]!.length < 450);
  // a flood of findings: ten lines and the number of the rest
  const many = securityText(security({ open: 200, counts: { new: { ...zero, serious: 200 }, same: zero, gone: zero }, findings: Array.from({ length: 200 }, () => finding({})) }));
  assert.equal(many.filter((l) => l.startsWith("  SERIOUS")).length, 10);
  assert.ok(many.includes("  190 more not listed here"));
});

test("eval result: new serious findings of the summary first, with the page; accepted ones; none and older evals say nothing", () => {
  const e = (sec?: object) => evalResult({ id: "e1", skill: "s", project: "p", candidate: { version: 3 }, baseline: { kind: "version", version: 2 }, status: "done", webUrl: "https://x/e1",
    verdict: { verdict: "fail", reasons: ["security: 3 new serious findings"], exitCode: 1 }, summary: { security: sec } } as unknown as Eval);
  assert.equal(e({ newSerious: 3, open: 3 })[0], "Security: 3 new serious findings: https://x/e1/security");
  assert.equal(e({ newSerious: 1, open: 0 })[0], "Security: 1 new serious finding, accepted by an admin");
  assert.match(e({ newSerious: 0, open: 0 })[0]!, /^Verdict: FAIL/);
  assert.match(e()[0]!, /^Verdict: FAIL/);
});

test("reportText with the eval's names: v3 and v4 instead of the report's labels; the AI Review without a summary in plain words", () => {
  const r = {
    versions: { compared: "migrations-agentgen (new) vs previous (previous)", candidate: { label: "migrations-agentgen" }, baseline: { label: "previous", role: "previous" } },
    verdict: { decision: { verdict: "inconclusive", reasons: [] } },
    time: { byVersion: { "migrations-agentgen": { durationMsPerRun: 80000, split: { setupMs: 1000, modelMs: 2000, toolMs: 3000, testsMs: 4000 } } } },
    aiReview: { summary: { estimate: { value: 0.5 }, tasks: 3, newWins: 0, previousWins: 0, ties: 3 }, notes: ["review budget reached (100,000 tokens): 3 of 6 pairs compared (3 of 3 tasks)", "review budget reached: no summary written"] },
  };
  const text = reportText(r, { names: { cand: "v4", prev: "v3" } });
  assert.deepEqual(text.slice(0, 2), ["Verdict: INCONCLUSIVE", "Compared: v3 → v4"]);
  assert.ok(text.some((l) => l.startsWith("  v4: 1m 20s = ")));
  assert.ok(text.includes("  preference for v4: 50% over 3 tasks (50% = no preference)"));
  assert.ok(text.includes("  v3 preferred in 0 · v4 in 0 · no difference in 3"));
  assert.ok(text.includes("  No difference in any of 3 pairs. No summary: the review budget ran out."));
  assert.ok(text.includes("  Compared 3 of 6 pairs: the review budget ran out."));
  assert.equal(noSummaryText(1, 0, []), "No summary was written.");
  assert.equal(comparedText(["review budget reached: 1200 of 1500 pairs judged"]), "Compared 1,200 of 1,500 pairs: the review budget ran out.");
});

test("estimateLines: Verify and the AI Review have their prices, and a price from another model or other skills is a guess", () => {
  const of = (x: object) => estimateLines({ estimateUsd: 2, budgetUsd: 5, estimate: { usd: 2, perRunUsd: 0.02, basis: "project", tasks: 10, runs: 3, totalRuns: 60, tasksUsd: 0, budgetUsd: 5, warnings: [], ...x } } as unknown as Eval)[0]!;
  assert.equal(of({ verifyUsd: 0.09, reviewUsd: 1.6, reviewBasis: "skill" }), "Estimate: $2.00 for 60 runs (10 tasks x 3 runs x 2 versions) at about $0.02 a run (from earlier runs of this skill on this project) plus $0.09 for Verify plus $1.60 for the AI Review; budget $5.00");
  assert.match(of({ otherModel: "claude-sonnet-5-6", reviewUsd: 1.6, reviewBasis: "organization" }), /on this project, made with claude-sonnet-5-6, so a guess\) plus \$1\.60 for the AI Review \(a guess from other skills' evals\); budget/);
  assert.match(of({ basis: "pack" }), /a run \(from checking these tasks\); budget/);
});

test("tasks show: a review nobody made is not beside the task", () => {
  const t = { id: "t1", status: "passed" as const, alternatives: [], review: { source: "none" as const, status: "not_run" as const } };
  assert.equal(describeValidation(t), "t1 · passed");
  assert.equal(describeValidation({ ...t, review: { source: "cloud", status: "uncertain", evidence: "two readings" } }), "t1 · passed · review uncertain (cloud) · evidence: two readings");
});

test("a plugin's estimate: each step with its price and why, the AI Review and the skills without tasks; an older API keeps the steps line", () => {
  const e = { id: "e1", project: "p", skill: "kit", kind: "plugin", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "queued", estimateUsd: 13,
    plugin: { skills: [], tasksPerSkill: 4, steps: [{ id: "whole", tasks: 7 }] },
    estimate: { usd: 13, perRunUsd: 0.1, basis: "default", tasks: 15, runs: 3, totalRuns: 90, tasksUsd: 0, verifyUsd: 0.1, reviewUsd: 0.3, budgetUsd: 20, monthLeftUsd: null, fitsTasks: null, warnings: [], notTested: ["notes"], steps: [
      { id: "skill-fix", skill: "fix", tasks: 4, runs: 24, usd: 2.88, why: "changed" },
      { id: "skill-api", skill: "api", tasks: 4, runs: 24, usd: 2.16, why: "shared", sharedFiles: ["shared/style.md"] },
      { id: "whole", tasks: 12, runs: 72, usd: 7.56, why: "whole", changedFiles: ["hooks/hooks.json"] }] } } as unknown as Eval;
  const text = estimateLines(e);
  assert.deepEqual(text.slice(0, 5), [
    "  fix alone      4 tasks  $2.88  changed",
    "  api alone      4 tasks  $2.16  uses shared/style.md, which changed",
    "  whole plugin  12 tasks  $7.56  decides the result; tests hooks/hooks.json, which changed",
    "  Verify                  $0.10  AI reads the rules no check can read",
    "  AI Review               $0.30  compares the work of the two versions"]);
  assert.match(text[5]!, /^Estimate: \$13\.00 for 90 runs/);
  assert.ok(text.includes("At most 4 tasks per skill (the first ids alphabetically)") && text.includes("Not tested: notes (no tasks)"));
  assert.ok(!text.some((l) => l.startsWith("Steps:")));
});

test("a plugin's skills: the gate of each that ran alone, what failed first, never a word for better or worse; the numbers of the whole plugin follow", () => {
  const m = (previous: number, next: number) => ({ tasks: 4, runs: { previous: 12, new: 12 }, rules: { previous, new: next, change: null }, timePerRun: { previous: null, new: null, change: null } });
  const report = { verdict: { decision: { verdict: "fail", reasons: ["r"] } }, conclusion: { headline: "v2 is worse" }, plugin: { name: "kit", steps: [], conclusion: { headline: "1 of 3 skills got worse.", detail: "api is worse in the whole plugin.", tone: "bad" }, skills: [
    { skill: "notes", changed: false, result: { kind: "not-tested", word: "Not tested", tone: "none" }, inWhole: { tasks: 0, rulesChange: null } },
    { skill: "fix", changed: true, result: { word: "Works", tone: "good" }, alone: { verdict: "no_gate" }, ownScores: m(0.5, 0.75), wholeScores: m(0.5, 0.8), inWhole: { tasks: 4 }, used: { ownTasks: 4, ownTotal: 4, otherTasks: 0 } },
    { skill: "api", changed: false, result: { word: "Worse in the plugin", tone: "bad" }, wholeScores: m(0.83, 0.39), inWhole: { tasks: 4 }, used: { ownTasks: 2, ownTotal: 4, otherTasks: 0 } }] } };
  const text = reportText(report, { evalId: "e1" });
  assert.deepEqual(text.slice(0, 8), [
    "Verdict: FAIL", "  - r", "Kept, tested rules only, of each skill:",
    "  SKILL  GATE        ALONE      IN THE PLUGIN  USED ON",
    "  fix    NO GATE     50% → 75%  50% → 80%      4 of 4 tasks",
    "  notes  Not tested  -          no tasks       -",
    "  api    Unchanged   -          83% → 39%      2 of 4 tasks",
    "One skill: orcanaut report --eval e1 --skill fix"]);
  assert.doesNotMatch(text.join("\n"), /worse/i);
  assert.ok(!text.some((l) => l.includes("Skills (previous → new")), "the skills are not listed twice");

  // a gate read from another measure names it; a skill without measured rules says so
  const by = structuredClone(report) as { plugin: { skills: Record<string, any>[] } } & Record<string, unknown>;
  const [, fix, api] = by.plugin.skills;
  Object.assign(fix!, { result: { word: "Got worse", tone: "bad", by: "cost per run" }, alone: { verdict: "fail", by: "cost per run" } });
  delete api!.wholeScores.rules;
  assert.deepEqual(reportText(by, { evalId: "e1" }).slice(2, 9), [
    "Kept, tested rules only, of each skill:",
    "  SKILL  GATE             ALONE      IN THE PLUGIN      USED ON",
    "  fix    FAIL             50% → 75%  50% → 80%          4 of 4 tasks",
    "         by cost per run",
    "  notes  Not tested       -          no tasks           -",
    "  api    Unchanged        -          no rules measured  2 of 4 tasks",
    "One skill: orcanaut report --eval e1 --skill fix"]);

  const e = { id: "e1", project: "p", skill: "kit", kind: "plugin", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "done", estimateUsd: null,
    verdict: { verdict: "fail", reasons: [] }, summary: { conclusion: { headline: "v2 is worse" }, steps: [{ id: "whole", verdict: "fail" }], skills: { headline: "1 of 3 skills got worse.", results: [{ skill: "notes", kind: "not-tested", word: "Not tested" }, { skill: "api", kind: "worse-in-plugin", word: "Worse in the plugin" }] } } } as unknown as Eval;
  const withTable = evalResult(e, report);
  assert.match(withTable[0]!, /^Verdict: FAIL/);
  assert.ok(withTable.includes("One skill: orcanaut report --eval e1 --skill fix") && !withTable.some((l) => l.startsWith("Steps:")));
  const without = evalResult(e);
  assert.ok(without.includes("Skills: notes not tested") && without.includes("Steps: the whole plugin FAIL"), "status, or a report that could not be read");
});

test("a plugin's skill nobody used: which other skill the agent used under the table, all of them with --skill, nothing when it is not known", () => {
  const why = "The agent used repo-skill from the repository in 6 of 9 runs, and 1 other skill.", whyAll = "The agent used repo-skill from the repository in 6 of 9 runs and c from the same plugin in 2 of 9 runs.";
  const skill = (name: string, o = {}) => ({ name: `kit:${name}`, skill: name, changed: false, inWhole: { tasks: 1, rulesChange: null }, result: { kind: "not-used", word: "Not used", tone: "none", ...o } });
  const report = { versions: { candidate: { label: "v2" } }, plugin: { name: "kit", conclusion: { headline: "The agent used none of the 3 skills.", detail: "" }, skills: [skill("a", { why, whyAll }), skill("b", { why, whyAll }), skill("d")] } };
  const text = reportText(report);
  assert.deepEqual(text.filter((l) => l.startsWith("Not used:")), [`Not used: a, b. ${why}`]);
  assert.equal(pluginSkillText(report, "a")![1], `Not used. ${whyAll}`);
  assert.equal(pluginSkillText(report, "d")![1], "Not used.");
  const works = { ...report, plugin: { ...report.plugin, skills: [{ ...skill("a"), result: { kind: "works", word: "Works", tone: "good" } }] } };
  assert.ok(!pluginSkillText(works, "a")!.some((l) => l.includes("Works")));
});

test("the agent without the skill: its price before the start, its runs in the phase line, and its numbers in the report as information", () => {
  const e = (withoutSkill: object) => ({ estimateUsd: 1, budgetUsd: 10, estimate: { usd: 1.3, perRunUsd: 0.005, basis: "project", tasks: 20, runs: 3, totalRuns: 120, tasksUsd: 0, budgetUsd: 10, warnings: [], withoutSkill } }) as unknown as Eval;
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0.33 }))[0]!, / plus 60 runs without the skill, about \$0\.33, once for these tasks and then reused; budget/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 60, usd: 0 }))[0]!, / plus 60 runs without the skill reused from earlier evals \(not paid again\); budget/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0, skipped: true }))[0]!, /the budget does not cover the runs without the skill, so they are left out\)/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0, skipped: true, minBudgetUsd: 2.5 }))[0]!, /so they are left out; \$2\.50 would cover them\)/);
  assert.match(phaseLine({ id: "execute", status: "running", done: 3, total: 9, arms: [{ arm: "without", done: 1, total: 3 }, { arm: "candidate", done: 1, total: 3 }, { arm: "baseline", done: 1, total: 3 }] } as never, 1, 4), /previous 1\/3, new 1\/3, without skill 1\/3/);
  const out = ruleTestsText({ versions: { candidate: { label: "new" }, baseline: { label: "old" } }, ruleTests: { version: 3, rows: [
    { id: "R1", text: "A", change: "same", tasks: ["t1", "t2"], byVersion: { new: { runs: 6, followed: 6, rate: 1 }, old: { runs: 6, followed: 3, rate: 0.5 } }, without: { runs: 6, followed: 2, rate: 1 / 3 }, result: "better" },
    { id: "R5", text: "B", change: "same", checkedBy: "steps", tasks: ["t1"], byVersion: { new: { runs: 3, followed: 3, rate: 1 }, old: { runs: 3, followed: 3, rate: 1 } }, without: { runs: 3, followed: 3, rate: 1 }, result: "no-difference" },
  ] } }).join("\n");
  assert.match(out, /without skill 33% \(6 runs\)$/m);
  assert.match(out, /without skill 100% \(3 runs\), kept without it too · checked by the agent's steps/);
});

test("a cancelled eval has its partial report and no verdict", () => {
  const text = reportText({ cancelled: true, verdict: { decision: { verdict: "no_gate", reasons: [] } } }).join("\n");
  assert.match(text, /^Eval cancelled: a partial report without a verdict\./);
  assert.doesNotMatch(text, /Verdict:|NO GATE/);
  const e = { id: "e1", status: "cancelled", partialReport: true, verdict: null, summary: null } as unknown as Eval;
  assert.ok(evalResult(e).includes("Partial report: orcanaut report --eval e1"));
  assert.ok(!evalResult({ ...e, partialReport: false }).join("\n").includes("Partial report"));
});

test("a stored report's numbers of boundary tasks are not printed", () => {
  const u = { runs: 24, runsUsed: 22 };
  const text = reportText({ versions: { candidate: { label: "v4" }, baseline: { label: "v3" } }, skillStart: { mode: "explicit", skill: "s", runs: 9, notLoaded: 0 },
    skillChoice: { skill: "s", byVersion: { v4: { should: u, shouldNot: u }, v3: { should: u, shouldNot: u } } } }).join("\n");
  assert.match(text, /told to use the skill s\. This eval does not measure/);
  assert.doesNotMatch(text, /Used when|boundary/);
});

test("reportText: a report that still has the check sample of before shows nothing of it", () => {
  const base = { versions: { candidate: { label: "v2" } } };
  const checkSample = { runs: { planned: 1, read: 1 }, compared: 1, disagreements: [{ id: "R1", text: "Pin the version", taskId: "t1", run: 1, trial: "x", check: "kept", ai: "broken", lines: ["a.csproj:4"] }] };
  assert.deepEqual(reportText({ ...base, checkSample }), reportText(base));
});

test("the AI Review tells no difference, cannot tell and not compared apart, and prints what code says about the runs", () => {
  const review = (o: object, counts: object) => aiReviewText({ versions: { baseline: { label: "v1" } }, aiReview: { pairs: [], notes: [], summarizeReview: { summary: "No clear difference between the versions.", differences: [], byCode: true }, ...o,
    summary: { tasks: 10, newWins: 2, previousWins: 1, ties: 5, ...counts, estimate: { value: 0.55 }, criteria: { correctness: { newWins: 1, previousWins: 0, ties: 6, ...counts } } } } }).slice(3);
  assert.deepEqual(review({ planned: 12, facts: ["10 of 12 pairs were compared; 2 had a run that did not finish."] }, { cannotTell: 2 }), [
    "  previous preferred in 1 · new in 2 · no difference in 5 · cannot tell in 2 · not compared 2",
    "    Correctness: previous in 0 · new in 1 · no difference in 6 · cannot tell in 2",
    "  No clear difference between the versions.",
    "  10 of 12 pairs were compared; 2 had a run that did not finish."]);
  // a report from before 30 Dec 2026 has neither
  assert.equal(review({}, {})[0], "  previous preferred in 1 · new in 2 · no difference in 5");
});
