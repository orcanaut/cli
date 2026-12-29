import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
import { assertChecks } from "./change-check.js";
import { PACK_LAYOUT } from "./pack-format.js";

const wrong = (c: object) => { try { assertChecks([{ id: "R1", checks: [c] }]); return ""; } catch (e) { return (e as Error).message; } };

test("every example of tasks spec is a valid check; what is not one is named", () => {
  const examples = PACK_LAYOUT.split("\n").filter((l) => /^ {6}- \{ (?:path|step|only|dependencies):/.test(l)).map((l) => (parse(l.trim()) as object[])[0]!);
  assert.equal(examples.length, 16);
  examples.push(...(parse(/\n( {6}- any:[\s\S]*?)\n\n/.exec(PACK_LAYOUT)![1]!) as object[]));
  assert.equal(examples.length, 19);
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
  const ok = { path: "a", op: "equals", value: "x" };
  assert.match(wrong({ all: [ok] }), /use all inside any, none or when/);
  assert.match(wrong({ any: [ok, { path: "a" }] }), /any 2: Supply op/);
  assert.match(wrong({ any: [ok], path: "a" }), /any stands alone/);
  assert.match(wrong({ when: ok }), /when needs then/);
  assert.match(wrong({ when: ok, then: null }), /then is a list/);
  assert.match(wrong({ any: [{ when: ok, then: [ok] }] }), /when cannot be used inside/);
  assert.match(wrong({ any: [{ all: [{ none: [ok] }] }] }), /only one inside another/);
  assert.match(wrong({ any: Array(17).fill(ok) }), /At most 16 checks/);
  assert.match(wrong({ only: ["../a"] }), /only is a list/);
  assert.match(wrong({ dependencies: "same" }), /dependencies is unchanged/);
});
