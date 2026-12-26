// The same cases as Orcanaut Cloud's check of a pack: both must give the same result.
import { test } from "node:test";
import assert from "node:assert/strict";
import { assertionEvidence } from "./behavior.js";

test("the failing assertion must check a value or execute a contract", () => {
  const assess = (code: string) => assertionEvidence(
    `const fs = require("node:fs"); const raw = fs.readFileSync("input", "utf8");
    const result = JSON.parse(raw); test("charges", () => { ${code} });`, "charges", "suite", "");
  assert.equal(assess("assert.deepEqual(result.total, 81)"), "executed");
  assert.equal(assess("assert.equal(calculate(raw), 81)"), "executed");
  assert.equal(assess("assert.equal(require('node:path').basename('path'),raw)"), "text_only");
  assert.equal(assess("assert.equal(true,raw.includes('return'))"), "text_only");
  assert.equal(assess("assert.match(raw, /return/)"), "text_only");
  for (const shape of ["assert.ok(result)", "assert.ok(result != null)", "assert.equal(true, Array.isArray(result))", "assert.ok(JSON.parse(raw))", "assert.ok(Array.isArray(result))",
    "assert.deepEqual(Object.keys(result), ['total'])", "assert.equal(typeof result.total, 'number')",
    "assert.ok('total' in result)", "const isArray = Array.isArray(result); assert.ok(isArray)", "JSON.parse(raw)"]) {
    assert.equal(assess(shape), "unknown", shape);
  }
  assert.equal(assess("const text=raw; assert.ok(text.includes('return'))"), "text_only");
});

test("qualified constants and payload spelling are not a functional contract", () => {
  const test = (body: string) => assertionEvidence(`[Fact] public void Emits() { ${body} }`, "Emits", "Checks.cs", "");
  assert.equal(test('var text = File.ReadAllText(input); Assert.Contains("new {", text);'), "text_only");
  assert.equal(test('Assert.Matches("Events.Sent", File.ReadAllText(input));'), "text_only");
  assert.equal(test("Assert.Equal(7, Publisher.Send().EventId);"), "executed");
});

test("an expected null is a value; that something is not null, or undefined, is not", () => {
  const assess = (code: string) => assertionEvidence(`const api=require('./api'); test("answers", () => { ${code} });`, "answers", "suite", "");
  for (const ok of ["assert.strictEqual(api.current(), null)", "assert.equal(null, api.current())", "assert.deepEqual(api.current(), null)", "assert.ok(api.current() === null)", "assert.equal(api.rate('x'), NaN)"]) assert.equal(assess(ok), "executed", ok);
  for (const no of ["assert.notEqual(api.current(), null)", "assert.notStrictEqual(api.current(), null)", "assert.ok(api.current() !== null)", "assert.ok(api.current() == null)", "assert.equal(api.current(), undefined)", "assert.ok(api.current() === undefined)"]) assert.equal(assess(no), "unknown", no);
  // null compared with the text of the source stays a source check
  assert.equal(assess("const src=require('fs').readFileSync('a.js','utf8'); assert.equal(src.match(/x/), null)"), "text_only");
  assert.equal(assess("const src=require('fs').readFileSync('a.js','utf8'); assert.ok(src.match(/x/) === null)"), "text_only");
});

test("a test that reads the code, converts it and runs it is executed; one that only reads it, even through a module, is not", () => {
  const load = `import {readFileSync} from "node:fs"; import {stripTypeScriptTypes} from "node:module"; import vm from "node:vm";
    const src = readFileSync("src/path.ts","utf8"); const js = stripTypeScriptTypes(src);`;
  const assess = (setup: string, code: string) => assertionEvidence(`${load}\n${setup}\ntest("paths", async () => { ${code} });`, "paths", "suite", "");
  const url = "const url = 'data:text/javascript;base64,' + Buffer.from(js).toString('base64');";
  for (const [setup, code] of [
    [url, "const api = await import(url); assert.equal(api.normalize('/a'), 'a')"],
    [`${url} const api = await import(url);`, "const got = api.normalize('/a'); assert.equal(got, 'a')"],
    [`${url} const load = async () => { const m = await import(url); return m; };`, "const api = await load(); assert.equal(api.normalize('/a'), 'a')"],
    ["async function load(f) { const s = readFileSync(f,'utf8'); return import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(s))); }", "const api = await load('src/path.ts'); assert.equal(api.normalize('/a'), 'a')"],
    ["const normalize = vm.runInNewContext(js + '; normalize');", "assert.equal(normalize('/a'), 'a')"],
    ["const normalize = new Function(js + '; return normalize')();", "assert.equal(normalize('/a'), 'a')"],
  ] as const) assert.equal(assess(setup, code), "executed", setup + code);
  for (const [setup, code] of [
    ["", "assert.equal(js, 'x')"],
    ["", "assert.ok(js.includes('normalize'))"],
    ["const load = (f) => { const s = readFileSync(f,'utf8'); return s; };", "const s = load('src/path.ts'); assert.equal(s, 'x')"],
    ["function load(f) { if (f) { return readFileSync(f,'utf8'); } return ''; }", "const s = load('src/path.ts'); assert.equal(s, 'x')"],
    [`${url} const api = await import(url);`, "assert.equal(js.length > 3 && js, 'x')"],
    [`${url} const api = await import(url);`, "assert.match(api.normalize.toString(), /replace/)"],
    [`${url} const api = await import(url);`, "assert.equal(api.normalize.toString(), 'x')"],
    [`${url} const api = await import(url);`, "assert.equal(String(api.normalize), 'x')"],
    ["const api = await import('data:text/javascript,export default ' + JSON.stringify(src));", "assert.equal(api.default, 'x')"],
  ] as const) assert.equal(assess(setup, code), "text_only", setup + code);
});

test("expect of Vitest and Jest, in TypeScript and in a helper file", () => {
  const helper = { path: "test/support.ts", text: `import { expect } from "vitest";
export function refused(res: { status: number }): void {
  expect(res.status, "status").toBeGreaterThanOrEqual(400);
}
export function same(a: string, b: string) {
  expect(a).toBe(b);
}
` };
  const assess = (code: string, failure = "", more = "") => assertionEvidence(`import { api } from "../src/api"; import { refused, same } from "./support";
const src: string = readFileSync("src/api.ts", "utf8"); ${more}
describe("one", () => { it("answers", async (): Promise<void> => {
${code}
}); });
describe("two", () => { it("${more ? "answers" : "other"}", () => {}); });`, "answers", "test/api.test.ts", failure, [helper]);
  for (const ok of ["expect(api.get(1)).toEqual({ id: 1 } as Item)", "expect(api.get(1)).toBeNull()", "expect((await api.get(1)).code).not.toBe(3)", "await expect(api.get(1)).resolves.toMatchObject({ id: 1 })",
    "expect(api.message()).toMatch(/late/)", "expect(api.list()).toContain('a')", "expect(() => api.get(0)).toThrow('id')", "expect(api.open()).toBeTruthy()"]) assert.equal(assess(ok), "executed", ok);
  for (const no of ["expect(api.get(1)).toBeDefined()", "expect(api.get(1)).not.toBeNull()", "expect(api.get(1)).toBe(undefined)", "expect(typeof api.get(1)).toBe('object')", "expect(api.list()).toHaveLength(2)", "expect(api.get(1)).toHaveProperty('id')", "expect(api.list).toBeInstanceOf(Function)"]) assert.equal(assess(no), "unknown", no);
  for (const no of ["expect(src).toContain('x')", "expect(src).toMatch(/x/)", "expect(src.includes('x')).toBe(true)", "expect(readFileSync('a','utf8')).toBe('x')"]) assert.equal(assess(no), "text_only", no);
  // the failing assertion is in the helper; what the test gives it decides
  const at = (line: number, col: number) => `\n \u276f refused test/support.ts:${line}:${col}\n \u276f test/api.test.ts:4:1`;
  assert.equal(assess("refused(await api.get(1))", at(3, 33)), "executed");
  assert.equal(assess("same(api.name(), 'x')", at(6, 13)), "executed");
  assert.equal(assess("same(src, 'x')", at(6, 13)), "text_only");
  assert.equal(assess("same(src.slice(2), 'x')", at(6, 13)), "text_only");
  // the same title in two groups: the one the failure is in
  assert.equal(assess("expect(api.get(1)).toBe(2)", "test/api.test.ts:4:20", "const n = 1;"), "executed");
  assert.equal(assess("expect(api.get(1)).toBe(2)", "", "const n = 1;"), "unknown");
});
