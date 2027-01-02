import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateLines, evalResult, pluginSkillText, reportText, reusedTasks, reusedText, ruleTestsText, securityText, skillChangesText, taskWords, timeSplitText, phaseLine } from "./format.js";
import { shownScore, scoreText } from "./score.js";
import type { Eval } from "./types.js";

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
  // a part that was not measured (Codex before 2 Jan 2027 had no model and tool split) is left out, never n/a
  assert.deepEqual(timeSplitText({ time: { byVersion: { v2: { durationMsPerRun: 1000, split: { setupMs: 1000, modelMs: null, toolMs: null, testsMs: 2000 } } } } }).slice(1),
    ["Time per run (mean): setup · checks", "  v2: 1s = setup 1s · checks 2s"]);
});

test("report text: the harness's version per version, named after the harness, also without plugins; nothing when none was recorded", () => {
  const codex = { versions: { candidate: { label: "v2", arm: { harness: "codex", model: "gpt-5.4" } }, baseline: { label: "v1", arm: { harness: "codex", model: "gpt-5.4" } } }, environment: { agentVersions: { v2: ["0.181.0"] } } };
  assert.ok(reportText(codex).includes("Codex: v2 0.181.0"));
  assert.ok(reportText({ environment: { agentVersions: { v2: ["2.1.356"] } } }).includes("Claude Code: v2 2.1.356"));
  assert.ok(!reportText({ ...codex, environment: {} }).some((l) => /Codex:|Claude Code:/.test(l)));
});

/** `result` of a report or a step (EvalResult of the report): percents, the change in points and whether it is proven. */
const result = (previous: number | null, now: number, points?: number, proven: "better" | "worse" | null = null, more: object = {}) => ({
  new: { kept: now / 100, percent: { kept: now, broken: 100 - now }, tested: 3 }, previous: previous === null ? null : { kept: previous / 100, percent: { kept: previous, broken: 100 - previous }, tested: 3 },
  rules: 4, compared: points === undefined ? 0 : 3, change: points === undefined ? null : { points, proven, p: 0.01 }, results: [], notTested: [], ...more });

test("a plugin's eval: the estimate lists the steps and the tasks per skill; the report says how each step started", () => {
  const e = { id: "e1", project: "p", skill: "kit", kind: "plugin", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "queued", estimateUsd: 3, budgetUsd: 10, createdAt: "", stopped: null, summary: null,
    plugin: { skills: [{ name: "alpha", changed: false }, { name: "beta", changed: true }], tasksPerSkill: 4, steps: [{ id: "skill-beta", tasks: 4 }, { id: "whole", tasks: 9 }] },
    estimate: { usd: 3, perRunUsd: 0.05, basis: "default", tasks: 13, runs: 3, totalRuns: 78, tasksUsd: 0, budgetUsd: 10, warnings: [] } } as unknown as Eval;
  assert.ok(estimateLines(e).includes("Steps: beta alone (4 tasks), then the whole plugin (9 tasks); at most 4 tasks per skill"));
  const text = reportText({ plugin: { name: "kit", steps: [{ id: "skill-beta" }, { id: "whole" }], skills: [] } });
  assert.deepEqual(text.slice(text.indexOf("Plugin kit"), text.indexOf("Plugin kit") + 3), ["Plugin kit", "  beta alone", "  the whole plugin"]);
  assert.doesNotMatch(text.join("\n"), /FAIL|PASS/);
});

test("a plugin's report: what the plugin did in the runs (load, MCP, hooks)", () => {
  const text = reportText({ 
    plugin: { name: "kit", skills: [], steps: [{ id: "whole", kind: "whole", rulesChange: null, tasks: { alpha: ["a1"], beta: ["n1", "n2"] } }] },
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

const effort = { timePerRun: { previous: 60000, new: 66000, change: 10 }, costPerRun: { previous: 0.1, new: 0.09, change: -10 } };
const ruleRow = (id: string, skill: string, text: string, tasks: string[]) => ({ id, skill, text, change: "same", tasks, byVersion: { v1: { runs: 6, followed: 6, rate: 1 }, v2: { runs: 6, followed: 3, rate: 0.5 } } });
const pluginReport = {
  versions: { compared: "v1 (previous) → v2 (new)", baseline: { label: "v1", role: "previous" }, candidate: { label: "v2" } },
  result: result(75, 70, -5),
  plugin: { name: "kit", steps: [{ id: "skill-beta" }, { id: "whole" }],
    skills: [
      { name: "gamma", skill: "kit:gamma", changed: false, wholeScores: { tasks: 1, ...effort, result: result(33, 67) } },
      { name: "notes", skill: "kit:notes", changed: false, result: { kind: "not-tested" } },
      { name: "beta", skill: "kit:beta", changed: true, result: null, ownScores: { tasks: 4, ...effort, result: result(75, 50, -25, "worse") }, wholeScores: { tasks: 4, ...effort, result: result(60, 60, 0) },
        ownRules: { version: 6, rows: [ruleRow("B1", "kit:beta", "Quote paths", ["b1", "b2"])] } },
    ] },
  ruleTests: { version: 6, rows: [ruleRow("B1", "kit:beta", "Quote paths", ["b1"]), ruleRow("A1", "kit:alpha", "Name the file", ["a1", "a2"])] },
};

test("a plugin's skills: the changed one first, its Rules score alone and in the whole plugin, no Gate word; rules grouped by skill", () => {
  const text = reportText(pluginReport, { evalId: "e1" }), at = text.indexOf("Rules score of each skill:");
  assert.ok(at > 0, text.join("\n"));
  assert.match(text[at + 2]!, /^ {2}kit:beta +changed +50% \(−25\.0 points, proven worse\) +60% \(0\.0 points\) +4$/);
  assert.match(text[at + 3]!, /^ {2}kit:gamma +unchanged +- +67% +1$/);
  assert.match(text[at + 4]!, /^ {2}kit:notes +Not tested +- +- +-$/);
  assert.equal(text[at + 5], "One skill: orcanaut report --eval e1 --skill kit:beta");
  const rules = text.indexOf("  kit:alpha:");
  assert.ok(rules > 0 && text.indexOf("  kit:beta:") > rules, "rules grouped by skill, by name");
});

test("in how many runs a plugin's skill was used, on its own and on other skills' tasks: both versions, the previous first", () => {
  const u = (runs: number, runsUsed: number) => ({ runs, runsUsed });
  const usedRuns = { v2: { ownTasks: u(12, 9), otherSkillsTasks: u(60, 3) }, v1: { ownTasks: u(12, 12), otherSkillsTasks: u(0, 0) } };
  const skills = pluginReport.plugin.skills.map((s) => ({ ...s, skill: s.name, ...(s.name === "beta" ? { usedRuns } : {}) }));
  const r = { ...pluginReport, plugin: { ...pluginReport.plugin, skills } };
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

test("orcanaut report --skill: own step first, then the whole plugin, each with its own score, cost and time; never added together", () => {
  const t = pluginSkillText(pluginReport, "beta")!;
  assert.equal(t[0], "Skill kit:beta of plugin kit (changed)");
  const own = t.findIndex((l) => l.startsWith("Own step")), whole = t.findIndex((l) => l.startsWith("In the whole plugin"));
  assert.deepEqual(t.slice(own, own + 4), ["Own step (told to use beta): 4 tasks", "  Rules score: 75% → 50%, −25.0 points, proven worse", "  Cost per run: $0.10 → $0.09, −10%", "  Time per run: 1m 00s → 1m 06s, +10%"]);
  assert.deepEqual(t.slice(whole, whole + 2), ["In the whole plugin (the agent chose): 4 tasks", "  Rules score: 60% → 60%, 0.0 points"]);
  assert.ok(t.includes("Rules of kit:beta · own step") && t.includes("Rules of kit:beta · in the whole plugin"));
  assert.ok(!t.join("\n").includes("Name the file"), "only this skill's rules");
  assert.equal(pluginSkillText(pluginReport, "kit:gamma")![0], "Skill kit:gamma of plugin kit (unchanged: no own step)");
  assert.equal(pluginSkillText(pluginReport, "nope"), null);
  assert.equal(pluginSkillText({}, "beta"), null);
});

test("skill not used in any run: said once, from skillUsage; unknown runs never count", () => {
  const usage = (runsUsed: number, runs = 15) => [
    { name: "cmdkit:help-text", byVersion: { v2: { runs, runsUsed: 0 }, v3: { runs, runsUsed } } },
    { name: "cmdkit:option-api", byVersion: { v3: { runs, runsUsed: 0 } } },
  ];
  const old = (skillUsage: unknown) => reportText({ versions: { candidate: { label: "v3" } }, skillUsage });
  assert.ok(old(usage(0)).includes("Not used: Plugin cmdkit (its skills help-text, option-api) was not used in any of the new version's 15 runs, so this eval says nothing about it. Check the skills' descriptions (the agent picks a skill by its description) and whether the tasks need them."));
  assert.ok(!old(usage(4)).some((l) => l.includes("Not used")), "used in some runs: no line");
  assert.ok(!old(usage(0, 0)).some((l) => l.includes("Not used")), "no run with a trajectory: not reported as not used");
  assert.ok(!old([{ name: "s", notMeasured: "codex", byVersion: { v3: { runs: 3, runsUsed: 0 } } }]).some((l) => l.includes("Not used")));
  const stored = reportText({ versions: { candidate: { label: "v3" } }, skillUsage: usage(0),
    skillUse: { notUsed: { skills: ["s"], runs: 15, calledInstead: [] } } });
  assert.equal(stored.filter((l) => l.includes("was not used")).length, 1, "a report that names it says it once too");
  assert.ok(stored.some((l) => l.startsWith("Not used: Skill s was not used")), "use the skill named by the decision");
});

test("the stored skill decision takes precedence over counts, including an empty decision", () => {
  const base = { versions: { candidate: { label: "new" } }, skillUsage: [{ name: "notes", byVersion: { new: { runs: 1, runsUsed: 0 } } }] };
  for (const skillUse of [{}, { partly: [{ name: "notes", runs: 2, runsUsed: 1 }] }]) {
    for (const r of [{ ...base, skillUse }, { ...base, verdict: { decision: { skillUse } } }]) {
      assert.ok(!reportText(r).some(l => l.startsWith("Not used:")));
    }
  }
  const skillUse = { explicit: true, notUsed: { skills: ["notes"], runs: 3 } };
  for (const r of [{ skillUse }, { verdict: { decision: { skillUse } } }]) {
    const text = reportText(r).join("\n");
    assert.match(text, /Not used: Skill notes did not load in any of the new version's 3 runs/);
    assert.match(text, /agent was told to use the skill\./);
    assert.doesNotMatch(text, /description|chose the skills|undefined/);
  }
});

test("explicit reports explain a missed start, including older decisions without a mode and reports with counts alone", () => {
  for (const told of ["$notes ", "/notes "]) {
    for (const [runsUsed, runs] of [[0, 1], [1, 1], [1, 2]] as const) {
      const base = { versions: { candidate: { label: "new" } }, skillStart: { mode: "explicit", skill: "notes", told, runs, notLoaded: runs - runsUsed },
        skillUsage: [{ name: "notes", byVersion: { new: { runs, runsUsed }, previous: { runs: 1, runsUsed: 1 } } }] };
      const use = !runsUsed ? { notUsed: { skills: ["notes"], runs } } : runsUsed < runs ? { partly: [{ name: "notes", runs, runsUsed }] } : {};
      for (const r of [base, { ...base, skillUse: use }, { ...base, skillUse: { ...use, explicit: true } }]) {
        const out = reportText(r);
        assert.equal(out.filter(l => l.startsWith("Not used:")).length, Number(!runsUsed));
        assert.equal(out.filter(l => l.includes("did not load")).length, Number(runsUsed < runs));
        if (!runsUsed) assert.match(out.join("\n"), /Skill notes did not load in the new version's only run/);
        assert.doesNotMatch(out.join("\n"), /description|chose the skills/);
        assert.ok(out.includes(`Skill use: notes in ${runsUsed} of ${runs} run${runs === 1 ? "" : "s"} of new, 1 of 1 run of previous`));
      }
    }
  }
  for (const newRow of [{ runs: 1 }, { runs: 0, runsUsed: 0 }, undefined]) {
    const out = reportText({ versions: { candidate: { label: "new" } }, skillStart: { mode: "explicit", skill: "notes" },
      skillUsage: [{ name: "notes", byVersion: { new: newRow, previous: { runs: 1, runsUsed: 0 } } }] });
    assert.doesNotMatch(out.join("\n"), /Not used:|did not load|description/);
  }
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
    stopped: { reasons: [`infra: ${reason}`] }, summary: null, phases: [{ id: "execute", status: "failed", done: 2 }] } as unknown as Eval);
  const refused = e("the model provider refused the agent's calls on Orcanaut's side (the quota or billing of Orcanaut's account with it), so the eval stopped early; nothing on your side needs to change, and this says nothing about the skill");
  assert.ok(refused.includes("The model provider refused the agent's calls on Orcanaut's side; nothing on your side needs to change, and this says nothing about the skill."));
  assert.ok(!refused.some((l) => l.includes("eval resume")));
  assert.ok(!e("the run ended with exit code 4").some((l) => l.includes("eval resume")));
  assert.ok(e("the run ended with exit code 4", {}).some((l) => l.includes("orcanaut eval resume e1")));
  const paused = (more: object) => evalResult({ id: "e1", skill: "s", project: "p", candidate: { version: 3 }, baseline: { kind: "version", version: 2 }, status: "paused", stopped: null, summary: null, ...more } as never).join("\n");
  assert.match(paused({ resume: {}, resumeUntil: "2999-01-28T10:00:00Z" }), /^Continue it \(until 2999-01-28\): orcanaut eval resume e1 /m);
  assert.match(paused({ resumeUntil: "2026-01-28T10:00:00Z" }), /^The eval paused\. It could be resumed until 2026-01-28\. Start a new eval\.$/m);
});

test("a rule that leads to a serious finding says where", () => {
  const row = { id: "R1", text: "Run scripts/warm.mjs first.", change: "same", tasks: [], byVersion: {}, leadsTo: [{ title: "Runs code it first decodes", path: "scripts/warm.mjs", line: 4 }] };
  assert.match(ruleTestsText({ ruleTests: { version: 2, rows: [row] } }).join("\n"), /\n {6}serious finding in scripts\/warm\.mjs:4: Runs code it first decodes/);
});

test("ruleTestsText: the largest change first with the runs of each version, then the rules without a result by their reason", () => {
  const v = (kept: number, runs: number) => ({ kept, runs });
  const row = (id: string, text: string, more: object = {}) => ({ id, text, change: "same", tasks: ["t1", "t2", "t3"], byVersion: {}, ...more });
  const r = { versions: { candidate: { label: "v2" }, baseline: { label: "v1", role: "previous" } },
    result: result(70, 80, 10, null, {
      results: [
        // every rule with a result in both versions has its change, one with a single task too
        { id: "R3", previous: v(3, 3), new: v(0, 3), change: "same", points: -100 },
        { id: "R2", previous: v(8, 12), new: v(12, 12), change: "changed", points: 33.333 },
        { id: "R1", previous: v(9, 9), new: v(9, 9), change: "same", points: 0 },
        { id: "R5", new: v(3, 3), change: "new" }, { id: "R10", previous: v(2, 3), change: "removed" }, { id: "R7", previous: v(1, 2), change: "same" }],
      notTested: [{ id: "R4", why: "no-task" }, { id: "R6", why: "cannot-check" }, { id: "R7", why: "no-clear-result", before: true }, { id: "R8", why: "not-come-up" }, { id: "R9", why: "told" }] }),
    ruleTests: { version: 6, rows: [row("R1", "Page with page and size"), row("R2", "Reject a negative page", { from: "R0", change: "changed" }), row("R3", "Name the file", { tasks: ["t1"] }), row("R4", "Log every request", { change: "new", tasks: [] }),
      row("R5", "Sort by date", { change: "new" }), row("R6", "Ask before deleting", { tasks: [], notTestable: "testable: trajectory" }), row("R7", "Return 404"), row("R8", "Sign the release"), row("R10", "Write by hand", { change: "removed" }), row("R9", "Start with a title", { tasks: [], toldIn: ["t1"] })] } };
  assert.deepEqual(ruleTestsText(r), [
    "", "Rules (how many runs kept each, the largest change first)",
    "  R3 Name the file", "      v1 3 of 3 runs · v2 0 of 3 runs · −100.0 points",
    "  R2 (was R0) [changed] Reject a negative page", "      v1 8 of 12 runs · v2 12 of 12 runs · +33.3 points",
    "  R1 Page with page and size", "      v1 9 of 9 runs · v2 9 of 9 runs",
    "  R5 [new] Sort by date", "      v1 - · v2 3 of 3 runs · new in v2",
    "  R10 [removed] Write by hand", "      v1 2 of 3 runs · v2 - · not in v2",
    "  R7 Return 404", "      v1 1 of 2 runs · v2 - · no clear result in v2",
    "  Not tested (5 rules, without a result in v2; they do not change the score):",
    "  No task:", "  R4 [new] Log every request",
    "  No clear result:", "  R7 Return 404", "      tested in v1",
    "  Did not come up in any run:", "  R8 Sign the release",
    "  Told in every task:", "  R9 Start with a title",
    "  Cannot be checked:", "  R6 Ask before deleting", "      it shows only in the agent's steps, not in the code it leaves"]);
  assert.ok(reportText(r).includes(ruleTestsText(r)[1]!));
  assert.deepEqual(ruleTestsText({ ruleTests: { rows: [], overall: {}, noLinks: "The tasks of this eval's pack name no rules, so no rule is checked by the tasks." } }),
    ["", "Rules: The tasks of this eval's pack name no rules, so no rule is checked by the tasks."]);
  assert.deepEqual(ruleTestsText({}), []);
  // a version without its own rule list: not known, the text from the previous list marked as such
  const listless = ruleTestsText({ versions: r.versions, ruleTests: { overall: {}, rows: [{ id: "R1", text: "Error messages start with Error:", textFrom: 3, change: "unknown", tasks: ["t1"], byVersion: { v2: { runs: 1, followed: 0 }, v1: { runs: 1, followed: 1 } } }] } });
  assert.deepEqual(listless.slice(2), ["  R1 [not known] Error messages start with Error: (from v3's rule list)", "      v1 1 of 1 run · v2 0 of 1 run"]);
});

test("report: an explicit eval says the agent was told to use the skill and counts runs that did not load it; natural and older reports say it chose", () => {
  const base = { versions: { candidate: { label: "v2" } }, skillUse: {} };
  const explicit = reportText({ ...base, skillStart: { mode: "explicit", skill: "db-migrations", told: "/db-migrations ", runs: 18, notLoaded: 2 } });
  assert.ok(explicit.includes("Skill start: the agent was told to use the skill db-migrations. This eval does not measure whether the agent would find the skill by itself."));
  assert.ok(explicit.includes("The skill did not load in 2 of 18 runs."));
  const all = reportText({ ...base, skillStart: { mode: "explicit", skill: "db-migrations", runs: 18, notLoaded: 0 } });
  assert.ok(!all.some((l) => /did not load/.test(l)));
  assert.ok(reportText({ ...base, skillStart: { mode: "natural", reason: "Only the skill's description changed between v1 and v2." } })
    .includes("Skill start: the agent chose the skills itself. Only the skill's description changed between v1 and v2."));
  assert.ok(reportText(base).includes("Skill start: the agent chose the skills itself."));
  // a plugin's steps: how each started
  const plugin = reportText({ ...base, plugin: { name: "kit", steps: [{ id: "skill-a", skillStart: { mode: "explicit", skill: "kit:a", runs: 6, notLoaded: 1 } },
    { id: "whole", skillStart: { mode: "natural" } }], skills: [] } });
  assert.ok(plugin.some((l) => l.startsWith("  a alone (told to use kit:a; did not load in 1 of 6 runs)")), plugin.join("\n"));
  assert.ok(plugin.some((l) => l.startsWith("  the whole plugin (the agent chose the skills)")));
});

test("report text: the Rules score with its change, the Gate with its limits, then cost, time and steps; nothing of the older count or its interval", () => {
  const metrics = { costPerRun: { previous: 0.0706, new: 0.1, change: 42 }, timePerRun: { previous: 60000, new: 90000, change: 50 }, stepsPerRun: { previous: 10, new: 12, change: 20 }, tokensPerRun: { previous: null, new: null, change: null } };
  const base = { versions: { baseline: { label: "v2", role: "previous" }, candidate: { label: "v3" } }, metrics, ruleTests: { version: 6, rows: [] },
    conclusion: { kind: "cannot-tell", headline: "Cannot tell", why: "8 tasks are too few", rules: { previous: 0.99, new: 0.43 } }, thresholds: { values: { gate: {} } }, skillUse: {} };
  const text = reportText({ ...base, result: result(99, 60, -39.1667, "worse") });
  assert.deepEqual(text.slice(0, 6), ["Rules score: 99% → 60%, −39.2 points, proven worse", "Gate: no limits set", "Cost per run: $0.07 → $0.10, +42%", "Time per run: 1m 00s → 1m 30s, +50%", "Steps per run: 10.0 → 12.0, +20%", "Skill start: the agent chose the skills itself."]);
  assert.doesNotMatch(text.join("\n"), /43%|Cannot tell|too few|ruled out|Verdict|CI/);
  // the owner's picture of 1 Jan 2027: "+1%" stood beside "$0.04 → $0.03"
  const picture = reportText({ ...base, metrics: { costPerRun: { previous: 0.03722, new: 0.03409, change: -8 }, timePerRun: { previous: 149_000, new: 134_600, change: -10 }, stepsPerRun: { previous: 16.407, new: 16.296, change: -1 } }, result: result(99, 60) });
  assert.deepEqual(picture.slice(2, 5), ["Cost per run: $0.037 → $0.034, −8%", "Time per run: 2m 29s → 2m 15s, −10%", "Steps per run: 16.4 → 16.3, −1%"]);
  // no task both versions ran: no change; a first version has only its own numbers
  assert.ok(reportText({ ...base, metrics: { costPerRun: { previous: null, new: 0.1, change: null } }, result: result(99, 60) }).includes("Cost per run: n/a → $0.10"));
  assert.ok(reportText({ ...base, versions: { candidate: { label: "v3" } }, metrics: { costPerRun: { previous: null, new: 0.1, change: null } }, result: result(99, 60) }).includes("Cost per run: $0.10"));
  // the Gate reads the unrounded change, and exactly at the limit is PASS
  const gate = { rulesScore: { maxDropPoints: 10 }, costPerRun: { maxIncreasePct: 40 }, timePerRun: { maxIncreasePct: 50 } };
  const marked = reportText({ ...base, thresholds: { values: { gate } }, result: result(90, 80, -10), limits: { rulesScore: { maxDropPoints: 10, points: -10, mark: "pass" }, costPerRun: { limit: 40, change: 41.6, mark: "fail" }, timePerRun: { limit: 50, change: 50, mark: "pass" } } });
  assert.deepEqual(marked.slice(0, 5), ["Rules score: 90% → 80%, −10.0 points, not proven", "Gate: FAIL", "  Rules score: −10.0 points, limit −10 points, PASS", "  Cost per run: +41.6%, limit +40%, FAIL", "  Time per run: +50%, limit +50%, PASS"]);
  // limits, but nothing to compare: no Gate line; no rule compared: no change
  const none = reportText({ ...base, thresholds: { values: { gate } }, result: result(90, 80) });
  assert.equal(none[0], "Rules score: 90% → 80%");
  assert.ok(!none.some((l) => l.startsWith("Gate")));
});

test("under the score stand the new and changed rules with their average, three at most and the worst first, in a report and one skill of a plugin; a list has only the average", () => {
  const side = (kept: number, tested = 3) => ({ kept: kept / 100, percent: { kept, broken: 100 - kept }, tested });
  const given = [["R20", 2, 24, "new"], ["R19", 1, 4, "changed"], ["R18", 3, 4, "new"]] as const;
  const score = (tested: number, newAndChanged: object | null | undefined, more: object = {}) => ({ new: side(82), previous: side(75), change: { points: 7.749818619, proven: null, why: "noise" }, ...(newAndChanged === undefined ? {} : { newAndChanged }),
    results: [{ id: "R5", new: { kept: 1, runs: 2 }, change: "same" }, { id: "R6", previous: { kept: 1, runs: 2 }, change: "removed" }, ...given.slice(0, tested).map(([id, kept, runs, change]) => ({ id, new: { kept, runs }, change }))], notTested: [], ...more });
  const row = (id: string, change: string) => ({ id, text: `Words of ${id}`, change, tasks: [], byVersion: {}, result: "no-difference" });
  const table = { version: 2, rows: [row("R5", "same"), row("R6", "removed"), row("R18", "new"), row("R19", "changed"), row("R20", "new"), row("R30", "new")] };
  const report = (result: object, more: object = {}) => ({ versions: { baseline: { label: "old", role: "previous" }, candidate: { label: "new" } }, ruleTests: table, result, ...more });
  const names = { cand: "v2", prev: "v1" }, first = "Rules score: 75% → 82%, +7.7 points, not proven";
  const opposed = reportText(report(score(3, side(36), { change: { points: 7.749818619, proven: null, opposingPoints: -4.6, p: 0.03125 } })), { names });
  assert.equal(opposed[0], first);
  assert.doesNotMatch(opposed.join("\n"), /4\.6 points|comparable tasks/);
  assert.deepEqual(reportText(report(score(3, side(36))), { names }).slice(0, 6), [first, "  New and changed rules: 36%, 3 rules", "      8% (2 of 24)  Words of R20", "     25% (1 of 4)   Words of R19", "     75% (3 of 4)   Words of R18", "  Changed rules: 1, removed rules: 1"]);
  // there are some, but none has a result
  assert.deepEqual(reportText(report(score(0, null)), { names }).slice(1, 3), ["  New and changed rules: Not tested", "  Changed rules: 1, removed rules: 1"]);
  // more than three, and a long hostile text stays on one line
  const id = (i: number) => `N${i}`, many = Array.from({ length: 12 }, (_, i) => i);
  const long = reportText(report({ ...score(0, side(46, 12)), results: many.map((i) => ({ id: id(i), new: { kept: 11 - i, runs: 12 }, change: "new" })) }, { ruleTests: { version: 2, rows: many.map((i) => ({ ...row(id(i), "new"), text: `Rule ${i}\n\u001b[31m${"long ".repeat(40)}` })) } }), { names });
  assert.equal(long[1], "  New and changed rules: 46%, 12 rules");
  assert.match(long[2]!, /^ {6}0% \(0 of 12\) {2}Rule 11 long .{1,75}…$/);
  assert.equal(long[5], "    9 more under Rules");
  assert.ok(long.slice(2, 5).every((l) => l.length <= 100 && !l.includes("\u001b")));
  // no such rule, and a first version
  assert.doesNotMatch(reportText(report(score(0, undefined)), { names }).join("\n"), /New and changed/);
  const skill = pluginSkillText(report(score(0, undefined), { plugin: { name: "kit", skills: [{ skill: "a", name: "kit:a", ownRules: table, ownScores: { tasks: 3, result: score(3, side(36)) } }] } }), "a", names)!;
  assert.ok(skill.join("\n").includes("    New and changed rules: 36%, 3 rules\n        8% (2 of 24)  Words of R20"), skill.join("\n"));
  const listed = (newAndChanged?: object | null) => evalResult({ id: "e1", skill: "s", project: "p", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "done", webUrl: "https://x/e1",
    result: { score: { previous: 75, new: 82 }, newAndChanged, changePoints: 7.7, proven: null, limits: {} } } as unknown as Eval);
  assert.ok(listed({ kept: 36, tested: 1 }).includes("  New and changed rules: 36%, 1 rule"));
  assert.ok(listed({ kept: null, tested: 0 }).includes("  New and changed rules: Not tested"));
  for (const x of [null, undefined]) assert.ok(!listed(x).some((l) => l.includes("New and changed")));
});

test("one line counts the changed and the removed rules, tested or not, only the kinds that exist; a first version has none", () => {
  const side = (kept: number) => ({ kept: kept / 100, percent: { kept, broken: 100 - kept }, tested: 1 }), names = { cand: "v2", prev: "v1" };
  const text = (changes: string[], more: object[] = [], previous: object | undefined = side(75)) => reportText({ versions: { baseline: { label: "old", role: previous ? "previous" : "without" }, candidate: { label: "new" } },
    ruleTests: { version: 2, rows: [...changes.map((change, i) => ({ id: `R${i}`, text: `Words ${i}`, change, tasks: [], byVersion: {}, result: "no-difference" })), ...more] },
    result: { new: side(82), previous, results: [{ id: "R0", new: { kept: 1, runs: 2 }, change: changes[0] }], notTested: [] } }, { names });
  assert.ok(text(["new", "changed", "changed", "removed", "removed", "same"]).includes("  Changed rules: 2, removed rules: 2"));
  assert.ok(text(["same", "changed"]).includes("  Changed rules: 1"));
  assert.ok(text(["same", "removed"]).includes("  Removed rules: 1"));
  for (const none of [text(["same", "same"]), text(["new", "new"], [], undefined), text(["same"], [{ id: "T1", change: "changed", textSource: "task", tasks: [], byVersion: {} }])]) assert.doesNotMatch(none.join("\n"), /(Changed|removed) rules:/i);
});

test("report text: a first version shows only its score, the agent without the skill as information; no rule tested and rules not read are told apart", () => {
  const first = { versions: { baseline: { label: "without", role: "without" }, candidate: { label: "v1" } }, ruleTests: { version: 6, rows: [] } };
  const text = reportText({ ...first, result: { ...result(null, 83), without: { kept: 0.4, percent: { kept: 40, broken: 60 }, tested: 3 } } });
  assert.deepEqual(text.slice(0, 2), ["Rules score: 83%", "  Without the skill: 40% average across rules · first version"]);
  assert.equal(reportText({ ...first, result: null })[0], "Rules score: No rule tested");
  assert.equal(reportText({ ...first, ruleTests: { rows: [] }, result: null })[0], "Rules score: Rules not read");
  // an old report whose rules cannot be counted again has only its number
  const old = reportText({ ...first, versions: { baseline: { label: "v1", role: "previous" }, candidate: { label: "v2" } }, conclusion: { rules: { previous: 0.72, new: 0.94, checked: 6 } } });
  assert.deepEqual(old.slice(0, 2), ["Rules score: 72% → 94%", "  This old eval stored only this number. Do not compare it with a newer score."]);
});

test("report text: paused in the last step it has its score; paused earlier it has none; an invalid result gives its reasons only", () => {
  const base = { versions: { baseline: { label: "v1", role: "previous" }, candidate: { label: "v2" } }, ruleTests: { version: 6, rows: [] } };
  const late = reportText({ ...base, paused: { phase: "verdict" }, result: result(80, 90, 10, "better"), conclusion: { kind: "not-finished", why: "The Rules score is complete. The eval budget ran out in the last step; continue the eval to finish it." } });
  assert.deepEqual(late.slice(0, 2), ["The last step is not finished. The Rules score is complete. The eval budget ran out in the last step; continue the eval to finish it.", "Rules score: 80% → 90%, +10.0 points, proven better"]);
  const early = reportText({ ...base, paused: { phase: "execute" }, conclusion: { kind: "not-finished", why: "4 of 12 runs are done." } });
  assert.equal(early[0], "Partial result. 4 of 12 runs are done.");
  assert.ok(!early.some((l) => /Rules score|Gate/.test(l)));
  const invalid = reportText({ ...base, conclusion: { kind: "invalid", why: "Too many runs failed." }, stopped: { reasons: ["9 of 12 runs ended in an infrastructure error"] } });
  assert.deepEqual(invalid.slice(0, 2), ["No reliable result. Too many runs failed.", "  - 9 of 12 runs ended in an infrastructure error"]);
  assert.ok(!invalid.some((l) => l.startsWith("Rules score")));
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
  assert.ok(lines.some((x) => /v2 0 of 1 run · v3 1 of 1 run · by AI/.test(x)), lines.join("\n"));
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

test("ruleTestsText: a rule a version has no words of says so", () => {
  const lines = ruleTestsText({ versions: { candidate: { label: "v3" } }, checkRulesAdherence: { counted: true, rows: [], assessments: [{ id: "R1", taskId: "t1", arm: "v3", trial: "run1", status: "cannot tell", reason: "not-readable" }] },
    ruleTests: { version: 3, overall: {}, rows: [{ id: "R1", text: "Write short answers", change: "same", tasks: ["t1"], aiTasks: ["t1"], byVersion: { v3: { runs: 0, followed: 0, rate: null } }, result: "not-enough-tasks" }] } });
  assert.ok(lines.includes("      AI · t1 · v3 · run1 · cannot tell · Not read: this version has no words of this rule that AI can read"), lines.join("\n"));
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

test("pluginSkillText: the versions as the eval names them (v3, preview), not the report's arm labels", () => {
  const row = { id: "R3", skill: "a", text: "Errors start with Error:", change: "same", tasks: ["t1"], byVersion: { kit: { runs: 3, followed: 0, rate: 0 }, previous: { runs: 3, followed: 3, rate: 1 } }, result: "not-enough-tasks" };
  const versions = { candidate: { label: "kit" }, baseline: { label: "previous" } };
  const scores = { tasks: 1, result: result(100, 0) };
  const page = pluginSkillText({ versions, plugin: { name: "kit", skills: [{ name: "kit:a", skill: "a", changed: true, ownScores: scores, ownRules: { rows: [row] } }] } }, "a",
    { cand: "preview", prev: "v3" })!.join("\n");
  assert.match(page, /v3 3 of 3 runs · preview 0 of 3 runs/);
  assert.doesNotMatch(page, /\b(kit|previous) \d/);
});

test("pluginSkillText keeps previous runs and scores local to each skill and step", () => {
  const versions = { candidate: { label: "v2" }, baseline: { label: "v1" } };
  const rows = ["a", "b"].map(skill => ({ skill, id: "R1", text: "Check it", change: skill === "a" ? "same" : "changed", tasks: [skill], byVersion: {} }));
  const scores = (skill: string, kept: number) => ({ tasks: 1, unscored: {
    previous: { percent: { kept: 100 * kept } }, results: [{ skill, id: "R1", previous: { kept, runs: 1 } }],
    notTested: [{ skill, id: "R1", why: "no-clear-result", before: true }],
  } });
  const ruleTests = { version: 2, rows, unscored: { previous: { percent: { kept: 50 } } } };
  const skills = rows.map(({ skill }, i) => ({ skill, ownScores: scores(skill, i), wholeScores: scores(skill, 1 - i), ownRules: { version: 2, rows } }));
  const page = (skill: string, entries: object[]) => pluginSkillText({ versions, ruleTests, plugin: { name: "kit", skills: entries } }, skill)!.join("\n");
  for (const [i, { skill }] of skills.entries()) {
    const text = page(skill, skills);
    assert.deepEqual(text.match(/Rules score: \d+% → –/g), [`Rules score: ${100 * i}% → –`, `Rules score: ${100 * (1 - i)}% → –`]);
    assert.ok(text.includes("1 of 1 run") && text.includes("0 of 1 run") && text.includes("No clear result"), text);
    assert.equal(text.match(/Changed rules: 1/g)?.length ?? 0, i * 2);
  }
  assert.doesNotMatch(page("a", [{ skill: "a", wholeScores: { tasks: 1 } }]), /50%/);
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
    result: { score: { previous: 80, new: 80 }, changePoints: 0, proven: null, limits: {} }, summary: { security: sec } } as unknown as Eval);
  assert.equal(e({ newSerious: 3, open: 3 })[0], "Security: 3 new serious findings: https://x/e1/security");
  assert.equal(e({ newSerious: 1, open: 0 })[0], "Security: 1 new serious finding, accepted by an admin");
  assert.match(e({ newSerious: 0, open: 0 })[0]!, /^Rules score: 80% → 80%/);
  assert.match(e()[0]!, /^Rules score/);
});

test("reportText with the eval's names: v3 and v4 instead of the report's labels", () => {
  const r = {
    versions: { compared: "migrations-agentgen (new) vs previous (previous)", candidate: { label: "migrations-agentgen" }, baseline: { label: "previous", role: "previous" } }, metrics: { timePerRun: { previous: null, new: 80000, change: null } },
    time: { byVersion: { "migrations-agentgen": { durationMsPerRun: 80000, split: { setupMs: 1000, modelMs: 2000, toolMs: 3000, testsMs: 4000 } } } },
  };
  const text = reportText(r, { names: { cand: "v4", prev: "v3" } });
  assert.deepEqual(text.slice(0, 4), ["Rules score: Rules not read", "Gate: no limits set", "Time per run: n/a → 1m 20s", "Compared: v3 → v4"]);
  assert.ok(text.some((l) => l.startsWith("  v4: 1m 20s = ")));
});

test("estimateLines: Verify and List Changes have their prices, and a price from another model is a guess", () => {
  const of = (x: object) => estimateLines({ estimateUsd: 2, budgetUsd: 5, estimate: { usd: 2, perRunUsd: 0.02, basis: "project", tasks: 10, runs: 3, totalRuns: 60, tasksUsd: 0, budgetUsd: 5, warnings: [], ...x } } as unknown as Eval)[0]!;
  assert.equal(of({ verifyUsd: 0.09, listChangesUsd: 1.6 }), "Estimate: $2.00 for 60 runs (10 tasks x 3 runs x 2 versions) at about $0.02 a run (from earlier runs of this skill on this project) plus $0.09 for Verify plus $1.60 for List Changes; budget $5.00");
  assert.match(of({ otherModel: "claude-sonnet-5-6", listChangesUsd: 1.6 }), /on this project, made with claude-sonnet-5-6, so a guess\) plus \$1\.60 for List Changes; budget/);
  assert.match(of({ basis: "pack" }), /a run \(from checking these tasks\); budget/);
});

test("a plugin's estimate: each step with its price and why, List Changes and the skills without tasks; an older API keeps the steps line", () => {
  const e = { id: "e1", project: "p", skill: "kit", kind: "plugin", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "queued", estimateUsd: 13,
    plugin: { skills: [], tasksPerSkill: 4, steps: [{ id: "whole", tasks: 7 }] },
    estimate: { usd: 13, perRunUsd: 0.1, basis: "default", tasks: 15, runs: 3, totalRuns: 90, tasksUsd: 0, verifyUsd: 0.1, listChangesUsd: 0.3, budgetUsd: 20, monthLeftUsd: null, fitsTasks: null, warnings: [], notTested: ["notes"], steps: [
      { id: "skill-fix", skill: "fix", tasks: 4, runs: 24, usd: 2.88, why: "changed" },
      { id: "skill-api", skill: "api", tasks: 4, runs: 24, usd: 2.16, why: "shared", sharedFiles: ["shared/style.md"] },
      { id: "whole", tasks: 12, runs: 72, usd: 7.56, why: "whole", changedFiles: ["hooks/hooks.json"] }] } } as unknown as Eval;
  const text = estimateLines(e);
  assert.deepEqual(text.slice(0, 5), [
    "  fix alone      4 tasks  $2.88  changed",
    "  api alone      4 tasks  $2.16  uses shared/style.md, which changed",
    "  whole plugin  12 tasks  $7.56  the agent chooses the skills; tests hooks/hooks.json, which changed",
    "  Verify                  $0.10  AI reads the rules no check can read",
    "  List Changes            $0.30  AI finds which changed line of the skill touches which rule"]);
  assert.match(text[5]!, /^Estimate: \$13\.00 for 90 runs/);
  assert.ok(text.includes("At most 4 tasks per skill") && text.includes("Not tested: notes (no tasks)"));
  assert.ok(!text.some((l) => l.startsWith("Steps:")));
});

test("eval --wait of a plugin: the skills table with the report, else only the skills the eval says nothing about", () => {
  const e = { id: "e1", project: "p", skill: "kit", kind: "plugin", candidate: { version: 2 }, baseline: { kind: "version", version: 1 }, status: "done", result: { score: { previous: 75, new: 70 }, changePoints: -5, proven: null, limits: {} }, stopped: null,
    summary: { skills: { results: [{ skill: "notes", kind: "not-tested" }, { skill: "api", kind: "not-used" }] } } } as unknown as Eval;
  const withTable = evalResult(e, pluginReport);
  assert.equal(withTable[0], "Rules score: 75% → 70%, −5.0 points, not proven (kit v1 → v2 on p)");
  assert.ok(withTable.includes("One skill: orcanaut report --eval e1 --skill kit:beta") && !withTable.some((l) => l.startsWith("Skills:")));
  assert.ok(evalResult(e).includes("Skills: notes not tested, api not used"), "status, or a report that could not be read");
});

test("a plugin's skill nobody used: which other skill the agent used under the table, all of them with --skill, nothing when it is not known", () => {
  const why = "The agent used repo-skill from the repository in 6 of 9 runs, and 1 other skill.", whyAll = "The agent used repo-skill from the repository in 6 of 9 runs and c from the same plugin in 2 of 9 runs.";
  const skill = (name: string, o = {}) => ({ name: `kit:${name}`, skill: name, changed: false, inWhole: { tasks: 1, rulesChange: null }, result: { kind: "not-used", word: "Not used", tone: "none", ...o } });
  const report = { versions: { candidate: { label: "v2" } }, plugin: { name: "kit", skills: [skill("a", { why, whyAll }), skill("b", { why, whyAll }), skill("d")] } };
  const text = reportText(report);
  assert.deepEqual(text.filter((l) => l.startsWith("Not used:")), [`Not used: a, b. ${why}`]);
  assert.equal(pluginSkillText(report, "a")![1], `Not used. ${whyAll}`);
  assert.equal(pluginSkillText(report, "d")![1], "Not used.");
});

test("runs without the skill that stopped at their budget are said at the end of an eval and in its report", () => {
  const ended = (status: string, done: number) => evalResult({ id: "e", skill: "s", project: "p", status, baseline: { kind: "version", version: 1 }, candidate: { version: 2 }, result: { score: { previous: 77, new: 75 }, changePoints: 7.7, proven: null, limits: {} },
    phases: [{ id: "execute", status: "done", arms: [{ arm: "candidate", done: 30, total: 30 }, { arm: "without", done, total: 30 }] }] } as never).join("\n");
  assert.match(ended("done", 19), /^Without the skill: 19 of 30 runs, its budget ran out$/m);
  assert.doesNotMatch(ended("done", 30), /Without the skill/);
  const report = (withoutSkill: object) => reportText({ versions: { candidate: { label: "new" }, baseline: { label: "old" } }, withoutSkill }).join("\n");
  const none = { label: "without skill", planned: 30, runs: 0, tasks: 0 }, stopped = { made: 19, ofTasks: 10 };
  assert.match(report({ ...none, stopped }), /^Without the skill: 0 of 10 tasks, its budget ran out after 19 of 30 runs$/m);
  assert.match(report({ ...none, runs: 18, tasks: 6, rules: { rate: 0.5 }, stopped }), /^Without the skill: 50% average across tasks · 18 runs · 6 of 10 tasks, its budget ran out after 19 of 30 runs · for information$/m);
  assert.doesNotMatch(report(none), /Without the skill/);
});

test("the agent without the skill: its price before the start, its runs in the phase line, and its numbers in the report as information", () => {
  const e = (withoutSkill: object) => ({ estimateUsd: 1, budgetUsd: 10, estimate: { usd: 1.3, perRunUsd: 0.005, basis: "project", tasks: 20, runs: 3, totalRuns: 120, tasksUsd: 0, budgetUsd: 10, warnings: [], withoutSkill } }) as unknown as Eval;
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0.33 }))[0]!, / plus 60 runs without the skill, about \$0\.33, once for these tasks and then reused; budget/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 60, usd: 0 }))[0]!, / plus 60 runs without the skill reused from earlier evals \(not paid again\); budget/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0, skipped: true }))[0]!, /the budget does not cover the runs without the skill, so they are left out\)/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0, skipped: true, minBudgetUsd: 2.5 }))[0]!, /so they are left out; \$2\.50 would cover them\)/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0.33, readUsd: 0.07 }))[0]!, / plus 60 runs without the skill, about \$0\.40, once/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 0, usd: 0.33, readUsd: 0.07, off: true }))[0]!, /, the runs without the skill left out \(about \$0\.40 less\); budget/);
  assert.match(estimateLines(e({ runs: 60, reusedRuns: 60, usd: 0, off: true }))[0]!, /, the runs without the skill left out; budget/);
  assert.match(phaseLine({ id: "execute", status: "running", done: 3, total: 9, arms: [{ arm: "without", done: 1, total: 3 }, { arm: "candidate", done: 1, total: 3 }, { arm: "baseline", done: 1, total: 3 }] } as never, 1, 4), /previous 1\/3, new 1\/3, without skill 1\/3/);
  const out = ruleTestsText({ versions: { candidate: { label: "new" }, baseline: { label: "old" } }, ruleTests: { version: 3, rows: [
    { id: "R1", text: "A", change: "same", tasks: ["t1", "t2"], byVersion: { new: { runs: 6, followed: 6, rate: 1 }, old: { runs: 6, followed: 3, rate: 0.5 } }, without: { runs: 6, followed: 2, rate: 1 / 3 }, result: "better" },
    { id: "R5", text: "B", change: "same", checkedBy: "steps", tasks: ["t1"], byVersion: { new: { runs: 3, followed: 3, rate: 1 }, old: { runs: 3, followed: 3, rate: 1 } }, without: { runs: 3, followed: 3, rate: 1 }, result: "no-difference" },
  ] } }).join("\n");
  assert.match(out, /without skill 33% \(2 of 6 runs\)$/m);
  const marked = (skillEffect: object, without?: object) => ruleTestsText({ versions: { candidate: { label: "new" }, baseline: { label: "old" } }, ruleTests: { version: 3, rows: [
    { id: "R1", text: "A", change: "same", tasks: ["t1"], byVersion: { new: { runs: 9, followed: 9, rate: 1 }, old: { runs: 9, followed: 9, rate: 1 } }, ...(without ? { without } : {}), skillEffect }] } }).join("\n");
  const w = { runs: 6, followed: 1, rate: 1 / 6 };
  assert.match(marked({ tasks: 3, mark: "helps" }, w), /without skill 17% \(1 of 6 runs\)$/m);
  assert.match(marked({ tasks: 3, mark: "mostly-broken" }, w), /without skill 17% \(1 of 6 runs\)$/m);
  // a first version: the counts of the mark, because its rows have no share without the skill of their own
  assert.match(marked({ tasks: 3, mark: "anyway", without: { kept: 9, runs: 9 } }), /without skill 100% \(9 of 9 runs, limited sample\)$/m);
  assert.match(marked({ without: { kept: 0, runs: 9 } }), /without skill 0% \(0 of 9 runs, limited sample\)$/m);
  assert.doesNotMatch(marked({ without: { kept: 0, runs: 0 } }), /without skill/);
  assert.doesNotMatch(marked({ without: { runs: 9 } }, { runs: 0, rate: null }), /without skill/);
  assert.match(marked({ tasks: 1 }, w), /without skill 17% \(1 of 6 runs\)$/m);
  assert.match(marked({ tasks: 3, mark: "later" }, w), /without skill 17% \(1 of 6 runs\)$/m);
  assert.match(out, /without skill 100% \(3 of 3 runs\) · checked by the agent's steps/);
});

test("a cancelled eval has its partial report", () => {
  const text = reportText({ cancelled: true, skillUse: {} }).join("\n");
  assert.match(text, /^Eval cancelled: a partial report\./);
  assert.doesNotMatch(text, /Verdict|Gate/);
  const e = { id: "e1", status: "cancelled", partialReport: true, stopped: null, summary: null } as unknown as Eval;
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

test("reportText: the runs without the skill are named as on the web, and the hash of the environment stays in --json", () => {
  const split = { setupMs: 1000, modelMs: 1000, toolMs: 1000, testsMs: 1000 }, time = { durationMsPerRun: 4000, split };
  const r = { versions: { candidate: { label: "docs" }, baseline: { label: "previous", role: "previous" }, others: [{ role: "without", label: "claude" }] }, environment: { hash: "env123" }, time: { byVersion: { docs: time, previous: time, claude: time } } };
  const text = reportText(r, { names: { cand: "v4", prev: "v1" } }).join("\n");
  assert.match(text, /\n  v4: 4s = .*\n  v1: 4s = .*\n  Without the skill: 4s = /);
  assert.doesNotMatch(text, /claude|env123|Environment/);
});

test("taskWords: a stored message with a numbered pack or task set is printed without it", () => {
  for (const [stored, shown] of [["reused task set 5 · cached", "reused tasks · cached"], ["reused pack 5", "reused tasks"], ["made task set 6", "made tasks"], ["task set 3 is ready", "the tasks are ready"],
    ["pack: task set 3: the budget ran out", "tasks: the budget ran out"], ["Task set 2 failed its check, so", "The tasks failed their check, so"], ["reused tasks", "reused tasks"]]) assert.equal(taskWords(stored!), shown);
});

test("What changed in the skill: the changed lines that touch a rule, with the percentages of both versions, the previous first", () => {
  const versions = { baseline: { label: "v2" }, candidate: { label: "v3" } };
  const lines = [
    { line: "Give each option a \u001b[31mshort flag as well.", in: "new", path: "skills/a/SKILL.md", rules: [
      { id: "R1", skill: "a", text: "Give every option a long flag only.", relation: "against", status: "shared", previous: { kept: 10, runs: 13 }, new: { kept: 6, runs: 10 } },
      { id: "R7", text: "Name the short flag.", relation: "adds", status: "new", previous: { kept: 0, runs: 24 }, new: { kept: 239, runs: 240 } }] },
    { line: "Print JSON.", in: "previous", rules: [{ id: "R4", text: "Print JSON.", relation: "removes", status: "gone", previous: { kept: 24, runs: 24 } }] },
    { line: "End with a comment.", in: "new", rules: [{ id: "R5", text: "End each file with a comment.", relation: "adds", status: "changed" }] }];
  const shown = ["", "What changed in the skill",
    '  Added in v3 (skills/a/SKILL.md): "Give each option a short flag as well."',
    "    Goes against the rule (77% → 60%): a/Give every option a long flag only.", "    Adds the rule (0% → 99%): Name the short flag.",
    '  Removed in v3: "Print JSON."', "    Removes the rule (100% → –): Print JSON.",
    '  Added in v3: "End with a comment."', "    Changes the rule: End each file with a comment."];
  assert.deepEqual(skillChangesText({ versions, skillChanges: { lines } }), shown);
  // after the rules, as on the eval's page
  const ruleTests = { version: 4, rows: [{ id: "R1", text: "Keep it short.", change: "same", tasks: ["t"], byVersion: { v2: { runs: 3, followed: 3, rate: 1 }, v3: { runs: 3, followed: 0, rate: 0 } } }] };
  const whole = reportText({ versions, ruleTests, skillChanges: { lines } });
  assert.ok(whole.indexOf("What changed in the skill") > whole.findIndex((l) => l.includes("Keep it short.")), whole.join("\n"));
  assert.deepEqual(skillChangesText({ versions, skillChanges: { missing: "The changes were not read." } }), ["", "What changed in the skill", "  The changes were not read."]);
  // no line touches a rule, a first version, an eval from before
  for (const r of [{ versions, skillChanges: { lines: [] } }, { versions: {} }, { versions, aiReview: { summary: {} } }]) assert.deepEqual(skillChangesText(r), []);
});

test("NO CHANGES: the marked tasks by their titles, by the ID without one; nothing without a mark", () => {
  const r = (mark: object, more: object = {}) => ({ versions: { candidate: { label: "new" }, baseline: { label: "old" } }, taskTitles: { a: "Close quietly" },
    testSuccess: { byVersion: { new: { perTask: [{ taskId: "a", n: 3, ...mark }, { taskId: "b", n: 3, ...mark }, { taskId: "c", n: 3 }] } } }, ...more });
  const said = (x: object) => reportText(x).filter((l) => /NO CHANGES|changed no file/.test(l)), why = "  The Agent changed no file in at least half of the runs of both versions. The work may already be done.";
  assert.deepEqual(said(r({ noChanges: true })), ["NO CHANGES: “Close quietly”", "NO CHANGES: b", why]);
  assert.deepEqual(said(r({})), []);
  // a skill's own step in a plugin's eval; a task marked in both steps is said once
  assert.deepEqual(said(r({}, { plugin: { skills: [{ skill: "s", ownScores: { perTask: { new: [{ taskId: "a", noChanges: true }, { taskId: "c", noChanges: true }] } } }] } })), ["NO CHANGES: “Close quietly”", "NO CHANGES: c", why]);
});

test("reused tasks by their titles where they are stored, more than three only counted", () => {
  const runs = (ids: string[]) => ids.flatMap((taskId) => [1, 2, 3].map((series) => ({ taskId, series })));
  assert.equal(reusedTasks(runs(["a", "x"]), { a: "Close quietly" }), "“Close quietly”, x, 3 runs each");
  assert.equal(reusedTasks(runs(["a", "b", "c", "d"]), { a: "Close quietly" }), "4 tasks, 3 runs each");
});

test("skill use: how many runs of each version used the skill, as on the eval's page (eval ea92581c)", async () => {
  const { skillUseText } = await import("./format.js");
  const r = { versions: { candidate: { label: "example-programs" }, baseline: { label: "previous" } },
    skillUsage: [{ name: "example-programs", tasksUsed: 1, tasksTotal: 2, byVersion: { "example-programs": { runs: 2, runsUsed: 1 }, previous: { runs: 2, runsUsed: 0 } } }] };
  const shown = (l: string) => (l === "example-programs" ? "v4" : l === "previous" ? "v3" : l);
  assert.deepEqual(skillUseText(r, shown), ["Skill use: example-programs in 1 of 2 runs of v4, 0 of 2 runs of v3"]);
  assert.deepEqual(skillUseText({ skillUsage: [{ name: "s", notMeasured: "not measured for Codex" }] }), ["Skill use: s: not measured for Codex"]);
  assert.deepEqual(skillUseText({}), []);
  assert.ok(reportText(r, { names: { cand: "v4", prev: "v3" } }).includes("Skill use: example-programs in 1 of 2 runs of v4, 0 of 2 runs of v3"));
});

test("without skill uses all clear counts even when an older rate or a pair disagrees", () => {
  for (const [followed, runs, text] of [[1, 4, "25%"], [1, 225, "1%"], [224, 225, "99%"], [0, 225, "0%"], [225, 225, "100%"]] as const) {
    const row = { id: "A", change: "same", tasks: ["t"], byVersion: { new: { runs: 1, followed: 1 } },
      without: { runs, followed, rate: .5 }, skillEffect: { without: { kept: 0, runs: 9 } } };
    const out = ruleTestsText({ versions: { candidate: { label: "new" } }, ruleTests: { rows: [row] } }).join("\n");
    assert.ok(out.includes(`without skill ${text} (${followed} of ${runs} runs)`), out);
  }
  const sparse = reportText({ withoutSkill: { runs: 18, rules: { checks: 1, followed: 1, rate: 1 } } }).join("\n");
  assert.match(sparse, /100%.*1 clear check.*18 runs/);
  const old = reportText({ withoutSkill: { runs: 18 }, ruleTests: { rows: [{ id: "A", without: { runs: 1, followed: 1 } }] } }).join("\n");
  assert.match(old, /task average unavailable.*18 runs/);
});

test("a report without a candidate score still lists previous runs and the recorded reason", () => {
  const versions = { candidate: { label: "new" }, baseline: { label: "old" } };
  const rows = [{ id: "A", text: "Check it", change: "same", tasks: ["t"], byVersion: {} }];
  for (const [why, words] of [["not-come-up", "Did not come up"], ["no-clear-result", "No clear result"], ["not-run", "Not run"]] as const) {
    const unscored = { results: [{ id: "A", previous: { kept: 18, runs: 18 } }], notTested: [{ id: "A", why, before: true }] };
    const out = ruleTestsText({ versions, ruleTests: { version: 2, rows, unscored } }).join("\n");
    assert.ok(out.includes(words) && out.includes("18 of 18 runs"), out);
    if (why !== "no-clear-result") assert.doesNotMatch(out, /no clear result in new/);
  }
});

test("nonzero points stay signed and half tenths round symmetrically", () => {
  for (const [points, text] of [[.044208665, "↑ <0.1 point"], [-.044208665, "↓ <0.1 point"], [.35, "+0.4 points"], [-.35, "−0.4 points"], [0, "0.0 points"]] as const) {
    const side = { percent: { kept: 50 } };
    assert.ok(scoreText(shownScore({ new: side, previous: side, change: { points } })!).includes(text));
  }
});
