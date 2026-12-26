// What the failing assertion of a hidden test proves: that the code ran and its value was compared, or only that its text
// was read. A copy of Orcanaut Cloud's engine/packages/core/src/behavior.ts, so that `tasks validate` says the same.
import { tsPlugin } from "@sveltejs/acorn-typescript";
import { Parser, type AnyNode, type CallExpression } from "acorn";
import type { Validation } from "./validation.js";

type Evidence = Validation["behavior"];
interface Source { path: string; text: string }
const Typed = Parser.extend(tsPlugin()), TypedJsx = Parser.extend(tsPlugin({ jsx: true }));
const read = /\b(?:readFile(?:Sync)?|readTextFile(?:Sync)?|ReadAll(?:Text|Lines|Bytes)(?:Async)?|read_text|read_bytes|readString|open)\s*\(/i;
/** In JavaScript open() is any API's own function (a dialog, a shop), not a file read. */
const reads = new RegExp(read.source.replace("|open)", ")"), "i");
const syntax = /\b(?:GetSyntaxTree|ParseText|inspect\.getsource|SyntaxFactory|GetRoot|GetSourceText)\b|\.toString\(\)\s*\.includes\(/i;
const parseData = /\b(?:JSON\.parse|json\.loads?|JsonSerializer\.Deserialize|JsonDocument\.Parse)\b/;

function nodes(root: AnyNode) {
  const all: AnyNode[] = [root];
  for (const n of all) for (const value of Object.values(n)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (child && typeof child === "object" && typeof child.type === "string" && typeof child.start === "number") all.push(child);
    }
  }
  return all;
}

// JUnit often identifies the assertion inside a helper, including when a
// single test also performs incidental source checks. The frames of the task's
// own test files, innermost first.
function frames(body: string, files: readonly Source[]) {
  const text = body.replaceAll("\\", "/"), found = new Map<number, { file: Source; offset: number; end: number }>();
  for (const file of [...files].sort((a, b) => b.path.length - a.path.length)) {
    for (let at = text.indexOf(file.path + ":"); at >= 0; at = text.indexOf(file.path + ":", at + 1)) {
      const end = at + file.path.length, m = /^:(\d+):(\d+)/.exec(text.slice(end));
      if (!m || found.has(end) || /[\w.-]/.test(text[at - 1] ?? "")) continue;
      const lines = file.text.split("\n"), line = Number(m[1]), col = Number(m[2]);
      if (line < 1 || line > lines.length || col < 1 || col > lines[line-1]!.length + 1) continue;
      found.set(end, { file, end, offset: lines.slice(0, line-1).reduce((n, s) => n + s.length + 1, col-1) });
    }
  }
  return [...found.values()].sort((a, b) => a.end - b.end);
}

const assertion = /^(?:assert(?:\.(?:ok|match|doesNotMatch|(?:not)?(?:deep)?(?:strict)?equal|throws|rejects))?|ok|eq|strictEqual|deepStrictEqual)$/i;
/** Code that runs what it is given: the module or value it returns is no longer the source it was made from. */
const executes = (n: AnyNode, text: (n: { start: number; end: number }) => string) => n.type === "ImportExpression"
  || n.type === "CallExpression" && /^(?:(?:[\w$]+\.)*(?:runInThisContext|runInNewContext|runInContext)|eval)$/.test(text(n.callee))
  || (n.type === "NewExpression" || n.type === "CallExpression") && /^(?:[\w$]+\.)?(?:Function|Script|SourceTextModule)$/.test(text(n.callee));
/** expect(actual).matcher(expected) of Vitest and Jest, with .not, .resolves and .rejects in between. */
function expectation(c: CallExpression) {
  let at: AnyNode = c.callee, not = false, matcher = "";
  while (at.type === "MemberExpression" && !at.computed && at.property.type === "Identifier") {
    if (!matcher) matcher = at.property.name;
    else if (at.property.name === "not") not = true;
    else if (at.property.name !== "resolves" && at.property.name !== "rejects") return;
    at = at.object;
  }
  if (matcher && at.type === "CallExpression" && at.callee.type === "Identifier" && at.callee.name === "expect" && at.arguments[0]) return { actual: at.arguments[0], matcher, not };
}
/** Matchers that say a value is there, of a type or of a length, not which one it is. */
const PRESENCE = /^(?:toBeDefined|toBeUndefined|toBeTypeOf|toBeInstanceOf|toBeOneOf|toHaveLength|toSatisfy)$/;
const inspection = /\.(?:includes|match|test|indexOf|search|startsWith|endsWith)\s*\(/;

/** One test file: judge says what the assertions of the test (or the one at the offset) prove. tainted: parameters that hold source text. */
function javascript({ path, text: source }: Source, name: string | undefined, offset: number | undefined, tainted: readonly string[] = [], seen: readonly number[] = []) {
  let tree;
  try { tree = (/\.tsx$/i.test(path) ? TypedJsx : /\.[cm]?ts$/i.test(path) ? Typed : Parser).parse(source, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true, locations: true }); }
  catch { return; }
  const all = nodes(tree);
  const calls = all.filter((n): n is CallExpression => n.type === "CallExpression");
  const text = (n: { start: number; end: number }) => source.slice(n.start, n.end);
  const declarations = calls.filter(c => /^(?:it|test)$/.test(text(c.callee)));
  const named = declarations.filter(c => {
    const title = c.arguments[0];
    if (!title) return false;
    if (title.type === "Literal") return title.value === name;
    return name !== undefined && text(title).slice(1).startsWith(name);
  });

  // the same title in two groups: the one the failure is in
  const tests = named.length > 1 && seen.length ? named.filter(c => seen.some(at => c.start <= at && c.end > at)) : named;
  if (name !== undefined && tests.length !== 1) return;
  const test = tests[0];
  // Track simple aliases and wrappers. Parsing a file makes it data, but
  // parsing alone, truthiness and schema checks do not prove any outcome.
  function testsInOtherCase(n: AnyNode) {
    return declarations.some(c => c !== test && c.start < n.start && c.end >= n.end);
  }
  // The source text an expression still holds: without what it only passes to an executing call. A module made by
  // quoting the source (JSON.stringify) is that text again, not its code.
  const runs = all.filter(n => executes(n, text) && !/\bJSON\.stringify\b/.test(text(n)));
  const strings = all.filter(n => n.type === "Literal" && typeof n.value === "string");
  // names: also without string literals, whose words are no variables ('src/path.ts' does not use src)
  const held = (n: { start: number; end: number }, names = false) => {
    let out = "", at = n.start;
    for (const r of (names ? [...runs, ...strings] : runs).filter(r => r.start >= n.start && r.end <= n.end).sort((a, b) => a.start - b.start)) {
      if (r.start < at) continue;
      out += source.slice(at, r.start) + (r.type === "Literal" ? '""' : "loaded()");
      at = r.end;
    }
    return out + source.slice(at, n.end);
  };
  // What a function returns, in any of its branches, not in the functions inside it.
  const returned = (f: AnyNode, body: AnyNode, names: boolean) => {
    if (body.type !== "BlockStatement") return held(body, names);
    const inner = all.filter(n => n !== f && /Function/.test(n.type) && n.start >= body.start && n.end <= body.end);
    return all.flatMap(n => n.type === "ReturnStatement" && n.argument && n.start >= body.start && n.end <= body.end
      && !inner.some(i => i.start <= n.start && i.end >= n.end) ? [held(n.argument, names)] : []).join(" ");
  };
  const raw = new Set<string>(tainted), modules = new Set<string>(), parsed = new Set<string>(), shape = new Set<string>();
  const uses = (expr: string, set: Set<string>) => expr.match(/[\w$]+/g)?.some(id => set.has(id));
  const shapeOnly = (expr: string) => /\b(?:typeof|instanceof|Object\.(?:keys|hasOwn)|Array\.isArray|hasOwnProperty|Number\.isInteger|Boolean)\b|\.length\b|\bin\s+\w+/.test(expr)
    && !/[<>]=?\s*(?:Math\.|\w+\.)/.test(expr);
  // Visit initializer expressions before the functions returning their values.
  for (const n of all.sort((a,b) => a.end - b.end)) {
    if (n.type !== "VariableDeclarator" && n.type !== "AssignmentExpression" && n.type !== "FunctionDeclaration") continue;
    if (testsInOtherCase(n)) continue;
    const target = n.type === "AssignmentExpression" ? n.left : n.id;
    const value = n.type === "AssignmentExpression" ? n.right : n.type === "FunctionDeclaration" ? n.body : n.init;
    if (target?.type !== "Identifier" || !value) continue;
    // A loader can read a checksum or fixture and still return a callable
    // API. Only the returned expression can propagate raw source text.
    const of = (names: boolean) => n.type === "FunctionDeclaration" ? returned(n, n.body, names)
      : value.type === "ArrowFunctionExpression" || value.type === "FunctionExpression" ? returned(value, value.body, names) : held(value, names);
    const expr = of(false), ids = of(true);
    if (/\bloaded\(\)/.test(expr) || uses(ids, modules)) modules.add(target.name);
    if (shapeOnly(expr)) shape.add(target.name);
    if (parseData.test(expr)) parsed.add(target.name);
    else if (reads.test(expr) || syntax.test(expr) || uses(ids, raw)) raw.add(target.name);
  }
  // A raw fixture can be passed to a computation. Inspecting its
  // spelling, or comparing its literal contents, is not that computation.
  const isSource = (input: AnyNode) => {
    const expr = text(input);
    return !parseData.test(expr) && (reads.test(expr) || !!uses(held(input, true), raw)) && (input.type !== "CallExpression" || input.callee.type !== "Identifier" ||
      raw.has(input.callee.name) || inspection.test(expr) || reads.test(text(input.callee) + "("));
  };
  // The parameters of a helper that the call at the offset gives the source to.
  const called = (at: number, helper: { file: Source; offset: number }) => {
    const call = calls.filter(c => c.start <= at && c.end > at && !assertion.test(text(c.callee))).sort((a, b) => a.end - a.start - (b.end - b.start))[0];
    const given = call?.arguments.flatMap((a, i) => isSource(a) ? [i] : []) ?? [];
    return given.length ? parameters(helper.file, helper.offset, given) : [];
  };
  const judge = (): Evidence => {
  const checks = calls.filter(c => (assertion.test(text(c.callee)) || expectation(c)) &&
    (offset === undefined ? !!test && c.start >= test.start && c.end <= test.end : c.start <= offset && c.end > offset));
  if (!checks.length) return "unknown";
  let outcome: Evidence = "unknown";
  for (const c of checks) {
    const expected = expectation(c);
    // toBeTruthy is assert.ok; the other matchers compare like assert.equal
    const fn = !expected ? text(c.callee) : /^toBe(?:Truthy|Falsy)$/.test(expected.matcher) ? "ok" : expected.not ? "notEqual" : "equal";
    const args = expected ? [expected.actual, ...c.arguments] : c.arguments;
    const actual = args[0] && text(args[0]);
    if (!actual) continue;
    const inputs = /equal|^eq$/i.test(fn) ? args.slice(0, 2) : args.slice(0, 1);
    for (const input of inputs) {
      const expr = text(input);
      if (syntax.test(expr)) return "text_only";
      // the source of a loaded function, read back from the module
      if (uses(expr, modules) && /(?:^|[^\w$.])(?:[\w$]+\.)*[\w$]+\.toString\(\)|\bString\(\s*[\w$.]+\s*\)/.test(expr)) return "text_only";
      if (isSource(input)) return "text_only";
    }
    if (expected && (PRESENCE.test(expected.matcher) || expected.not && expected.matcher === "toBeNull" || expected.matcher === "toHaveProperty" && args.length < 3)) continue;
    if (inputs.some(input => shapeOnly(text(input)) || shape.has(text(input)))) continue;
    if (/^(?:assert|ok|assert\.ok)$/i.test(fn)) {
      // that a value is there says nothing about it; that it is null is a value
      if (/!==?\s*(?:null|undefined)\b|(?<![=!])==\s*(?:null|undefined)\b|===\s*undefined\b/.test(actual)) continue;
      if (/^[\w$.?]+$/.test(actual) || /^JSON\.parse\(.*\)$/.test(actual)) continue;
      if (inspection.test(actual) && !uses(actual, parsed)) return "text_only";
      if (!/[<>=]|\w+\s*\(/.test(actual)) continue;
    } else if (/match/i.test(fn)) return "unknown"; // a text that is not the source, as far as this can tell
    else if (/equal|^eq$/i.test(fn)) {
      const value = args[1] ? text(args[1]) : expected ? "matcher" : "";
      if (!value || /^(?:undefined|['"](?:string|object|number|boolean)['"])$/.test(value)) continue;
      // null and NaN are results like any other; only "is not null" is no value
      if (/^(?:null|NaN)$/.test(value) && /not/i.test(fn)) continue;
    }
    outcome = "executed";
  }
  return outcome;
  };
  return { judge, called };
}

/** The names of the given parameters of the function around an offset. */
function parameters(file: Source, offset: number, given: readonly number[]): string[] {
  let tree;
  try { tree = (/\.tsx$/i.test(file.path) ? TypedJsx : /\.[cm]?ts$/i.test(file.path) ? Typed : Parser).parse(file.text, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true, locations: true }); }
  catch { return []; }
  const f = nodes(tree).filter(n => "params" in n && Array.isArray(n.params) && n.start <= offset && n.end > offset).sort((a, b) => a.end - a.start - (b.end - b.start))[0];
  const params = f && "params" in f ? f.params as AnyNode[] : [];
  return given.flatMap(i => { const p = params[i]; return p ? file.text.slice(p.start, p.end).match(/^[\w$]+/) ?? [] : []; });
}

/** What the failing assertion of a test proves. others: the task's other test files, whose helpers may hold it. */
export function assertionEvidence(source: string, name: string, path: string, failure: string, others: readonly Source[] = []): Evidence {
  if (/\b(?:test|it)\s*\(\s*['"`]/.test(source)) {
    const own = { path, text: source }, at = frames(failure, [own, ...others.filter(o => o.path !== path && /\.[cm]?[jt]sx?$/i.test(o.path))]);
    const [inner, outer] = at, first = at.find(f => f.file === own);
    const seen = at.flatMap(f => f.file === own ? [f.offset] : []), test = javascript(own, name, first?.offset, [], seen);
    if (!test) return "unknown";
    if (!inner) return test.judge();
    // in a helper: its parameters are the source where the caller gives it the source
    const tainted = outer?.file === own ? test.called(outer.offset, inner) : [];
    return javascript(inner.file, inner.file === own ? name : undefined, inner.offset, tainted, seen)?.judge() ?? "unknown";
  }
  const start = source.indexOf(name);
  const body = source.slice(start + name.length).split(/\[(?:Fact|Theory|Test)\b|\b(?:it|test)\s*\(\s*['"\x60]|\bdef\s+test_|@Test\b/)[0]!;
  if (syntax.test(body)) return "text_only";
  if (read.test(body) || read.test(source.slice(0,start))) {
    if (/\b(?:Contains|Regex|Matches|IndexOf|includes|match|find|search)\b/.test(body) || read.test(body) && !parseData.test(body)) return "text_only";
    if (!/\b(?:Assert\.\w+|assert)\b[^;\n]*\w+\.\w+\(/.test(body)) return "unknown";
  }
  return "executed";
}
