import { test } from "node:test";
import assert from "node:assert/strict";
import { alternativeResult, chosenNames, introducedNames, negativeRunProblem, sharedNames, unsolvedProblem } from "./answer-check.js";
import { reportCases } from "./test-report.js";

const rules = [{ id: "R1" }];
const xml = (c: Record<string, string | null>) => `<testsuite>${Object.entries(c).map(([n, f]) => `<testcase name="${n}">${f === null ? "" : `<failure message="${f}"/>`}</testcase>`).join("")}</testsuite>`;
const cases = (c: Record<string, string | null>) => reportCases(xml(c));
const patch = (file: string, lines: string[], created = true) => `diff --git a/${file} b/${file}\n--- ${created ? "/dev/null" : "a/" + file}\n+++ b/${file}\n@@ -0,0 +1 @@\n${lines.map((l) => "+" + l).join("\n")}\n`;

test("the project without a solution: a rule its tests read as kept is refused; broken, nothing to check and no case are not kept", () => {
  assert.match(unsolvedProblem(cases({ Convention_R1_a: null }), rules)!, /rule R1: its tests pass on the project without a solution.*nothing to check/);
  for (const c of [{ Convention_R1_a: "x" }, { Convention_R1_a: "nothing to check: no route" }, { other: null }, { Convention_R1_a: null, Convention_R1_b: "nothing to check" }] as Record<string, string | null>[]) assert.equal(unsolvedProblem(cases(c), rules), null);
});

test("names a solution introduces: files and exported or public declarations, not locals", () => {
  assert.deepEqual(introducedNames(patch("src/holds.ts", ["export function placeHold(id) {", "  const total = 1;", "export const HOLD_LIMIT = 3;"])), ["holds.ts", "placeHold", "HOLD_LIMIT"]);
  assert.deepEqual(introducedNames(patch("Api/HoldStore.cs", ["public sealed class HoldStore {", "  public async Task<int> CountAsync(int id) {", "  var local = 1;"])), ["HoldStore.cs", "HoldStore", "CountAsync"]);
  const solution = patch("src/holds.ts", ["export function placeHold() {}", "export function listed() {}"]);
  const chosen = chosenNames({ solution, tests: "import { placeHold, listed } from '../src/holds.js'", instruction: "Add `listed`.", inProject: () => false });
  assert.deepEqual(chosen, ["holds.ts", "placeHold"]);
  assert.deepEqual(chosenNames({ solution, tests: "import { placeHold } from '../src/holds.js'", instruction: "", inProject: (n) => n === "holds.ts" }), ["placeHold"]);
  assert.deepEqual(sharedNames(chosen, patch("lib/reserve.ts", ["export function placeHold() {}"])), ["placeHold"]);
  for (const tests of ["test('holds of the shop', x)", "const url = `/items/${id}/holds`", "get('/items/1/holds')"]) assert.deepEqual(chosenNames({ solution, tests, instruction: "", inProject: () => false }), []);
  for (const tests of ["import x from '@/items/holds'", "vi.mock('../src/holds')", "readFileSync('src/holds.ts')", "await import(`../src/holds.js`)"]) assert.deepEqual(chosenNames({ solution, tests, instruction: "", inProject: () => false }), ["holds.ts"], tests);
});

test("a second correct solution: a rule's test that refuses it refuses the task and says what it depends on; a task's own test is switched off", () => {
  const run = (c: Record<string, string | null>, o: object = {}) => alternativeResult({ file: "alternatives/b.patch", ok: Object.values(c).every((x) => x === null), cases: cases(c), sameCases: true, rules, missing: [], log: "x.log", ...o });
  assert.deepEqual(run({ Convention_R1_a: null, works: null }), { off: [] });
  assert.deepEqual(run({ Convention_R1_a: null, works: "expected items.x", other: null }), { off: ["works"] });
  const refused = run({ Convention_R1_a: "expected items.unavailable", works: null }, { missing: ["placeHold"] });
  assert.match(refused.problem!, /rule R1: Convention_R1_a refuses alternatives\/b\.patch.*\("expected items\.unavailable"\)\. The tests use "placeHold", which only the reference solution has and the instruction does not name/);
  assert.match(run({ Convention_R1_a: "nothing to check: no hold" }).problem!, /rule R1/);
  assert.match(run({ x: null }, { sameCases: false, missing: ["holds"] }).problem!, /other test cases ran.*"holds"/);
  assert.match(run({}).problem!, /no test ran/);
  assert.match(run({ works: null }, { ok: false }).problem!, /failed although no test did/);
});

test("the broken behavior: a run error, a broken rule and tests that do not see it are told apart", () => {
  const run = (c: Record<string, string | null>, o: object = {}) => negativeRunProblem({ file: "behavior-broken.patch", ok: false, cases: cases(c), sameCases: true, rules, off: [], log: "x.log", ...o });
  assert.equal(run({ Convention_R1_a: null, works: "1 != 2" }), null);
  assert.match(run({})!.problem, /no test ran/);
  assert.match(run({ works: "x" }, { sameCases: false })!.problem, /other test cases ran/);
  assert.match(run({ Convention_R1_a: "x", works: "x" })!.problem, /breaks a rule too: Convention_R1_a/);
  assert.equal(run({ Convention_R1_a: null, works: null })!.unseen, true);
  assert.equal(run({ Convention_R1_a: null, works: "x" }, { off: ["works"] })!.unseen, true);
});
