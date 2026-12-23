import { test } from "node:test";
import assert from "node:assert/strict";
import { aiReviewText, estimateLines, evalResult, reportText, reusedText, timeSplitText } from "./format.js";
import type { Eval } from "./types.js";

test("report text: where the runs' time went, the mean per version and every run; nothing for an older report", () => {
  const time = { setupMs: 25_000, agentMs: 400_000, modelMs: 60_000, toolMs: 330_000, testsMs: 45_000 };
  const r = {
    time: { byVersion: { "v2": { durationMsPerRun: 470_000, split: { ...time, runs: 1 } } } },
    testSuccess: { byVersion: { "v2": { successRate: { value: 1 }, perTask: [{ taskId: "t-1", runs: [{ result: "passed", durationMs: 470_000, time }] }] } } },
  };
  assert.deepEqual(timeSplitText(r), [
    "",
    "Time per run (mean): setup · model (waiting for the LLM) · tools (commands the agent ran) · hidden tests",
    "  v2: 7m 50s = setup 25s · model 1m 00s · tools 5m 30s · hidden tests 45s",
    "  v2 · t-1 run 1: 7m 50s = setup 25s · model 1m 00s · tools 5m 30s · hidden tests 45s",
  ]);
  assert.ok(reportText(r).includes("  v2: 7m 50s = setup 25s · model 1m 00s · tools 5m 30s · hidden tests 45s"));
  assert.deepEqual(timeSplitText({ time: { byVersion: { v2: { durationMsPerRun: 1 } } } }), []);
  // a part that was not measured (another harness has no model and tool split)
  assert.match(timeSplitText({ time: { byVersion: { v2: { durationMsPerRun: 1000, split: { setupMs: 1000, modelMs: null, toolMs: null, testsMs: 2000 } } } } })[2]!, /model n\/a · tools n\/a · hidden tests 2s/);
});

test("report text: the AI review, the other arm named without skill when there was no previous version; why there is none", () => {
  const aiReview = { summary: { tasks: 2, newWins: 3, previousWins: 1, ties: 0, estimate: { value: 0.75, ciLow: 0.4, ciHigh: 0.9 } }, brief: { summary: "With the skill the agent used the migration tool.", differences: [] }, notes: [], pairs: [] };
  const without = { versions: { compared: "claude (without) → retries (new)", candidate: { label: "retries" }, baseline: { label: "claude", role: "without" } }, aiReview };
  assert.deepEqual(aiReviewText(without), ["", "AI review (blind comparison, advisory)", "  preference for new: 75% [40%, 90%] over 2 tasks (50% = no preference)",
    "  without skill preferred in 1 · new in 3 · tie in 0", "  With the skill the agent used the migration tool."]);
  // a report from before the role: the role from compared
  assert.match(aiReviewText({ ...without, versions: { compared: "claude (without) → retries (new)", baseline: { label: "claude" } } })[3]!, /^ {2}without skill preferred/);
  assert.match(aiReviewText({ versions: { compared: "v1 (previous) → v2 (new)", baseline: { label: "v1" } }, aiReview })[3]!, /^ {2}previous preferred in 1/);
  assert.ok(reportText(without).includes("  without skill preferred in 1 · new in 3 · tie in 0"));
  // no review: why, or a neutral line; a one-arm report: nothing
  assert.deepEqual(aiReviewText({ versions: { baseline: { label: "v1" } }, aiReviewSkipped: { reason: "off", message: "The AI review is turned off in the project settings (review)." } }).slice(1),
    ["AI review (blind comparison, advisory)", "  The AI review is turned off in the project settings (review)."]);
  assert.deepEqual(aiReviewText({ versions: { baseline: { label: "v1" } } }).slice(1), ["AI review (blind comparison, advisory)", "  This eval has no AI review."]);
  assert.deepEqual(aiReviewText({ versions: {} }), []);
});

test("a plugin's eval: the estimate lists the steps and the tasks per skill; the result each step's verdict; the report the plugin section", () => {
  const e = { id: "e1", project: "p", skill: "kit", kind: "plugin", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "done",
    estimateUsd: 3, budgetUsd: 10, createdAt: "", verdict: { verdict: "inconclusive", reasons: ["Skill kit:beta alone did not pass its gate"], exitCode: 2 },
    summary: { steps: [{ id: "skill-beta", verdict: "fail" }, { id: "whole", verdict: "pass" }] },
    plugin: { skills: [{ name: "alpha", changed: false }, { name: "beta", changed: true }], tasksPerSkill: 4, steps: [{ id: "skill-beta", tasks: 4 }, { id: "whole", tasks: 9 }] },
    estimate: { usd: 3, perRunUsd: 0.05, basis: "default", tasks: 13, runs: 3, totalRuns: 78, packUsd: 0, budgetUsd: 10, warnings: [] } } as unknown as Eval;
  assert.ok(estimateLines(e).includes("Steps: beta alone (4 tasks), then the whole plugin (9 tasks); at most 4 tasks per skill (the first ids alphabetically)"));
  assert.ok(evalResult(e).includes("Steps: beta alone FAIL, the whole plugin PASS"));
  const text = reportText({ verdict: { decision: { verdict: "inconclusive", reasons: [] } }, plugin: { name: "kit",
    steps: [{ id: "skill-beta", verdict: "fail", successDelta: { value: -0.25, ciLow: -0.6, ciHigh: 0.1, n: 4 } }, { id: "whole", verdict: "pass", successDelta: null }],
    skills: [{ name: "kit:beta", changed: true, alone: { verdict: "fail" }, inWhole: { successDelta: { value: 0, ciLow: -0.2, ciHigh: 0.2, n: 4 } }, used: { ownTasks: 3, ownTotal: 4, otherTasks: 1 } },
      { name: "kit:alpha", changed: false, inWhole: { successDelta: null } }] } });
  assert.ok(text.includes("Plugin kit"));
  assert.ok(text.some((l) => /^ {2}beta alone: FAIL, success -25\.0 points/.test(l)));
  assert.ok(text.some((l) => /^ {2}kit:beta \(changed\): alone FAIL; in the whole plugin on its tasks \+0\.0 points.*; used on 3 of its 4 tasks and 1 other tasks$/.test(l)), text.join("\n"));
  assert.ok(text.includes("  kit:alpha: alone not run; in the whole plugin on its tasks n/a"));
});

test("a plugin's report: skills used per task (with its task set) and what the plugin did in the runs (load, MCP, hooks)", () => {
  const text = reportText({ verdict: { decision: { verdict: "fail", reasons: [] } },
    plugin: { name: "kit", skills: [], steps: [{ id: "whole", kind: "whole", verdict: "fail", successDelta: null, tasks: { alpha: ["a1"], boundary: ["n1", "n2"] } }] },
    skillUsage: [{ name: "kit:alpha", tasks: ["a1", "n1"] }, { name: "kit:beta", tasks: ["n1"] }, { name: "other", tasks: ["n2"] }],
    plugins: { byVersion: { "kit.v2": [{ name: "kit", runs: 6, notLoaded: 1,
      servers: [{ name: "plugin:kit:probe", started: 5, notRun: [] }, { name: "plugin:kit:sec", started: 0, notRun: [{ reason: "its runtime uvx is not in the sandbox", runs: 5 }] }],
      hooks: [{ event: "UserPromptSubmit", runs: 5, calls: 5, failed: 0 }], blocked: [{ hook: "PreToolUse:Bash", calls: 2, runs: 1 }] }] } },
    environment: { agentVersions: { "kit.v2": ["2.1.356"] } } });
  const at = text.indexOf("  Skills used per task (new version):");
  assert.deepEqual(text.slice(at, at + 4), ["  Skills used per task (new version):", "    a1 [alpha]: alpha", "    n1 [boundary]: alpha, beta", "    n2 [boundary]: none"]);
  const runs = text.indexOf("  In the runs:");
  assert.deepEqual(text.slice(runs, runs + 7), ["  In the runs:", "    kit.v2: loaded in 5 of 6 runs (not in 1: infra errors)", "      MCP plugin:kit:probe: started in 5 runs",
    "      MCP plugin:kit:sec: not run in 5 runs: its runtime uvx is not in the sandbox", "      hook UserPromptSubmit: ran in 5 of 6 runs (5 calls)",
    "      hook PreToolUse:Bash: blocked 2 tool calls in 1 run", "    Claude Code: kit.v2 2.1.356"]);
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

test("report text: the previous version's runs reused from earlier evals, per eval with when it started; nothing without", () => {
  const r = { versions: { compared: "v3 (new) vs v2 (previous)" }, reused: { version: 2, runs: [
    { taskId: "t1", series: 1, evalId: "e-old", at: "2026-12-22T10:00:00.000Z" }, { taskId: "t2", series: 1, evalId: "e-old", at: "2026-12-22T10:00:00.000Z" }] } };
  assert.deepEqual(reusedText(r), [
    "Reused: 2 runs of v2 not run again, from an earlier eval (same tasks, model, Claude Code version, template and sandbox)",
    "  e-old (started 2026-12-22T10:00:00.000Z): t1 run 1, t2 run 1",
  ]);
  assert.deepEqual(reportText(r).slice(0, 2), ["Compared: v3 (new) vs v2 (previous)", reusedText(r)[0]]);
  assert.deepEqual(reusedText({}), []);
});
