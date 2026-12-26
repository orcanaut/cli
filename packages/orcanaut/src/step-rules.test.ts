import { test } from "node:test";
import assert from "node:assert/strict";
import { stepRuleProblems, stepRuleShape } from "./step-rules.js";

const R5 = { id: "R5", text: "Run the tests after the last change", testable: "trajectory",
  check: { kind: "command", pattern: "npm (run )?test|vitest", afterLastEdit: true },
  steps: { kept: [["edit src/a.ts", "run npm test"], ["edit lib/b.ts", "run npx vitest run lib"]], broken: ["run npm test", "edit src/a.ts"] } };

test("a rule checked by steps: its records prove it; a pattern that knows one way only, or cannot see the breach, is refused", () => {
  assert.deepEqual(stepRuleProblems(R5), []);
  assert.deepEqual(stepRuleProblems({ id: "R1", testable: "yes" }), []);
  assert.match(stepRuleProblems({ ...R5, check: { ...R5.check, pattern: "npm test" } }).join(), /R5: steps\.kept 2 comes out broken, not kept/);
  assert.match(stepRuleProblems({ ...R5, check: { kind: "command", pattern: "npm test|vitest" } }).join(), /steps\.broken comes out kept, not broken/);
  assert.match(stepRuleProblems({ ...R5, check: { ...R5.check, pattern: "(" } }).join(), /not a regular expression/);
  assert.match(stepRuleProblems({ id: "R6", check: { kind: "read", pattern: "CLAUDE\\.md" }, steps: { kept: [["read CLAUDE.md"], ["read a/CLAUDE.md"]], broken: ["read x"] } }).join(), /without reading it/);
});

test("a rule checked by steps: the shape is checked without running the pattern", () => {
  assert.match(stepRuleShape({ ...R5, check: { kind: "edited", pattern: "x" } }).join(), /check needs a kind/);
  assert.match(stepRuleShape({ ...R5, check: { kind: "command", pattern: "x".repeat(201) } }).join(), /at most 200 characters/);
  assert.match(stepRuleShape({ ...R5, steps: undefined }).join(), /steps needs kept/);
  assert.match(stepRuleShape({ ...R5, steps: { kept: [["run a"], ["run a"]], broken: ["run b"] } }).join(), /two different records/);
  assert.match(stepRuleShape({ ...R5, steps: { kept: [["npm test"], ["run b"]], broken: ["run b"] } }).join(), /steps needs kept/);
  assert.deepEqual(stepRuleShape({ ...R5, check: { kind: "command", pattern: "(" } }), []);
});
