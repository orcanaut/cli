import { test } from "node:test";
import assert from "node:assert/strict";
import { stepsPair, timePair, usdPair } from "./pairs.js";

test("the two numbers are written so that the change beside them follows from them", () => {
  assert.deepEqual(usdPair(0.07, 0.1), ["$0.07", "$0.10"]);
  assert.deepEqual(usdPair(0.03722, 0.03409), ["$0.037", "$0.034"]);
  assert.deepEqual(usdPair(0.01182, 0.01229), ["$0.0118", "$0.0123"]);
  assert.deepEqual(timePair(149_000, 134_600), ["2m 29s", "2m 15s"]);
  assert.deepEqual(timePair(10_200, 10_400), ["10.2s", "10.4s"]);
  assert.deepEqual(timePair(70_400, 69_600), ["1m 10.4s", "1m 09.6s"]);
  assert.deepEqual(stepsPair(16.407, 16.296), ["16.4", "16.3"]);
  assert.deepEqual(stepsPair(2.04, 2.01), ["2.04", "2.01"]);
});

test("under half a percent, equal or with one number missing: the shortest way", () => {
  assert.deepEqual(usdPair(0.03722, 0.03721), ["$0.04", "$0.04"]);
  assert.deepEqual(usdPair(0, 0.012), ["$0.00", "$0.01"]);
  assert.deepEqual(usdPair(null, 0.012), ["n/a", "$0.01"]);
  assert.deepEqual(timePair(60_000, 60_000), ["1m 00s", "1m 00s"]);
});
