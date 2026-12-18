import { test } from "node:test";
import assert from "node:assert/strict";
import { aiReviewText, reportText, timeSplitText } from "./format.js";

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
