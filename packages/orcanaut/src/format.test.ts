import { test } from "node:test";
import assert from "node:assert/strict";
import { reportText, timeSplitText } from "./format.js";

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
