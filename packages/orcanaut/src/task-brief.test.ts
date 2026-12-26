import { test } from "node:test";
import assert from "node:assert/strict";
import { readTaskBrief, taskBriefCheck, TASK_BRIEF_FORM } from "./task-brief.js";

test("a task's text: title, description and acceptance criteria", () => {
  const r = readTaskBrief("# Late orders\r\n\r\nReport them.\r\n\r\n## Acceptance criteria\r\n\r\n- One\r\n- [ ] Two,\r\n  still two\r\n");
  assert.deepEqual(r, { brief: { title: "Late orders", description: "Report them.", criteria: ["One", "Two,\nstill two"] }, problems: [], old: false });
  assert.deepEqual(readTaskBrief("# T\n\nDo it.").brief.criteria, []);
  assert.deepEqual(readTaskBrief("# T\n\n```\n## Acceptance criteria\n```\n").brief.criteria, [], "a heading in a code block is text");
  assert.deepEqual(readTaskBrief(TASK_BRIEF_FORM).problems, []);
});

test("a broken form is an error in words; a text from before it only a warning", () => {
  for (const [text, why] of [
    ["# T", /no description/], ["#\n\nDo it.", /no title/], ["Do it.\n\n## Acceptance criteria\n\n- a", /no title/],
    ["# T\n\nDo it.\n\n## Acceptance criteria", /is empty/], ["# T\n\nDo it.\n\n## Acceptance criteria\n\nIt works.", /is not a list/],
    ["# T\n\nDo it.\n\n## Acceptance criteria\n\n- a\n\n## Acceptance criteria\n\n- b", /more than once/], [`# ${"x".repeat(201)}\n\nDo it.`, /at most 200/],
  ] as const) {
    const c = taskBriefCheck(text);
    assert.equal(c.errors.length, 1, text);
    assert.match(c.errors[0]!, why);
  }
  const old = taskBriefCheck("Do it.\n\n- like this");
  assert.deepEqual(old.errors, []);
  assert.match(old.warnings[0]!, /shown whole as the description/);
});
