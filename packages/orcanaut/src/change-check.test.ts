import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
import { assertChecks } from "./change-check.js";
import { PACK_LAYOUT } from "./pack-format.js";

const wrong = (c: object) => { try { assertChecks([{ id: "R1", checks: [c] }]); return ""; } catch (e) { return (e as Error).message; } };

test("every example of tasks spec is a valid check; what is not one is named", () => {
  const examples = PACK_LAYOUT.split("\n").filter((l) => /^ +- \{ (?:path|step):/.test(l)).map((l) => (parse(l.trim()) as object[])[0]!);
  assert.equal(examples.length, 13);
  for (const c of examples) assert.equal(wrong(c), "", JSON.stringify(c));
  assert.equal(wrong({ path: "a", op: "equals", value: "x", where: "y", mode: "some" }), "");
  assert.equal(wrong({ path: "a", op: "like", value: "x" }), "R1: invalid check 1. op is not valid.");
  assert.match(wrong({ path: "a", lines: 1 }), /unknown field lines/);
  assert.match(wrong({ path: "a", op: "equals" }), /Supply op with value, file or at/);
  assert.match(wrong({ step: "walk" }), /step is not valid/);
  assert.match(wrong({ step: "edit", after: { step: "edit", min: 2 } }), /after is not valid/);
  assert.match(wrong({ step: "edit", path: "a" }), /path cannot be used with step/);
  assert.match(wrong({ path: "../a", file: "exists" }), /at most one \*/);
  assert.match(wrong({ path: "a.json", at: "b", count: -1 }), /count is not valid/);
});
